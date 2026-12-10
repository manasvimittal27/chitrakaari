"use server";

import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";

import {
  arrangeChoices,
  type Candidate,
  pickFactor,
  pickLookalikes,
  usableFactors,
} from "@/lib/likeness/assign";
import { answerSchema, tokenSchema } from "@/lib/likeness/schemas";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { fnv1aString } from "@/lib/rekha/math/hash";
import { createAdminClient, type AdminClient } from "@/lib/supabase/admin";

/**
 * Public likeness test. No sign-in and no analytics: a random cookie id (hashed with the study
 * id) stops the same browser answering twice, and a per-IP-hash limit stops floods.
 * The respondent never learns which subject or render is real; images are sent inline.
 */
const COOKIE = "lk_rid";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export type StartResult =
  | { ok: true; prompt: string; images: string[]; answered: boolean }
  | { ok: false; error: "unavailable" | "limited" | "failed" };

async function respondentId() {
  const jar = await cookies();
  let rid = jar.get(COOKIE)?.value;
  if (!rid || !/^[A-Za-z0-9_-]{22,64}$/.test(rid)) {
    rid = randomBytes(24).toString("base64url");
    jar.set(COOKIE, rid, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/likeness",
      maxAge: 180 * 86_400,
    });
  }
  return rid;
}

async function limited(db: AdminClient) {
  const h = await headers();
  const ip =
    (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const r = await consumeRateLimit(db, `likeness:${sha256(ip)}`, RATE_LIMITS.likenessRespondent);
  return !r.allowed;
}

async function liveTest(db: AdminClient, token: string) {
  const { data: test } = await db
    .from("likeness_tests")
    .select("id, study_id, subject_id, prompt_label, expires_at, likeness_studies!inner(status)")
    .eq("token", token)
    .maybeSingle();
  if (!test || test.likeness_studies.status !== "open" || new Date(test.expires_at) < new Date())
    return null;
  return test;
}

async function svgDataUrls(db: AdminClient, ids: string[]) {
  const { data: renders } = await db
    .from("likeness_renders")
    .select("id, outline_path")
    .in("id", ids);
  const byId = new Map((renders ?? []).map((r) => [r.id, r.outline_path]));
  return Promise.all(
    ids.map(async (id) => {
      const path = byId.get(id);
      if (!path) throw new Error("render missing");
      const { data, error } = await db.storage.from("outlines").download(path);
      if (error || !data) throw new Error("download failed");
      return `data:image/svg+xml;base64,${Buffer.from(await data.arrayBuffer()).toString("base64")}`;
    }),
  );
}

export async function startLikeness(rawToken: unknown): Promise<StartResult> {
  const token = tokenSchema.safeParse(rawToken);
  if (!token.success) return { ok: false, error: "unavailable" };
  const db = createAdminClient();
  try {
    if (await limited(db)) return { ok: false, error: "limited" };
    const test = await liveTest(db, token.data);
    if (!test) return { ok: false, error: "unavailable" };
    const respondent = sha256(`${await respondentId()}:${test.study_id}`);

    const { data: existing } = await db
      .from("likeness_answers")
      .select("choices, chosen_index")
      .eq("test_id", test.id)
      .eq("respondent_hash", respondent)
      .maybeSingle();
    if (existing) {
      return {
        ok: true,
        prompt: test.prompt_label,
        images: existing.chosen_index === null ? await svgDataUrls(db, existing.choices) : [],
        answered: existing.chosen_index !== null,
      };
    }

    const { data: subjects } = await db
      .from("likeness_subjects")
      .select("id, gender_band, age_band, likeness_renders(id, caricature_factor, shape)")
      .eq("study_id", test.study_id)
      .is("outlines_deleted_at", null);
    const cands: Candidate[] = (subjects ?? []).map((s) => ({
      subjectId: s.id,
      genderBand: s.gender_band,
      ageBand: s.age_band,
      renders: new Map(
        s.likeness_renders.map((r) => [
          Number(r.caricature_factor),
          { id: r.id, shape: Array.isArray(r.shape) ? (r.shape as number[]) : [] },
        ]),
      ),
    }));
    const subject = cands.find((c) => c.subjectId === test.subject_id);
    if (!subject) return { ok: false, error: "unavailable" };
    const others = cands.filter((c) => c !== subject);
    const factors = usableFactors(subject, others);
    const { data: prior } = await db
      .from("likeness_answers")
      .select("caricature_factor")
      .eq("test_id", test.id);
    const counts = new Map<number, number>();
    for (const a of prior ?? [])
      counts.set(Number(a.caricature_factor), (counts.get(Number(a.caricature_factor)) ?? 0) + 1);
    const factor = pickFactor(factors, counts);
    if (factor === null) return { ok: false, error: "unavailable" };
    const real = subject.renders.get(factor)!.id;
    const { choices, correctIndex } = arrangeChoices(
      real,
      pickLookalikes(subject, others, factor),
      fnv1aString(`${respondent}:${test.id}`),
    );
    const { error } = await db.from("likeness_answers").insert({
      test_id: test.id,
      caricature_factor: factor,
      choices,
      correct_index: correctIndex,
      respondent_hash: respondent,
    });
    if (error) return { ok: false, error: "failed" };
    return {
      ok: true,
      prompt: test.prompt_label,
      images: await svgDataUrls(db, choices),
      answered: false,
    };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export async function answerLikeness(
  input: unknown,
): Promise<{ ok: true } | { ok: false; error: "unavailable" | "limited" | "failed" }> {
  const p = answerSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "unavailable" };
  const db = createAdminClient();
  try {
    if (await limited(db)) return { ok: false, error: "limited" };
    const test = await liveTest(db, p.data.token);
    if (!test) return { ok: false, error: "unavailable" };
    const respondent = sha256(`${await respondentId()}:${test.study_id}`);
    const { data, error } = await db
      .from("likeness_answers")
      .update({ chosen_index: p.data.index, answered_at: new Date().toISOString() })
      .eq("test_id", test.id)
      .eq("respondent_hash", respondent)
      .is("chosen_index", null)
      .select("id");
    if (error) return { ok: false, error: "failed" };
    return data?.length ? { ok: true } : { ok: false, error: "unavailable" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
