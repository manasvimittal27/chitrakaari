"use server";

import { randomBytes } from "node:crypto";

import { likenessRenderPath } from "@/lib/likeness/paths";
import { audit } from "@/lib/kits/server";
import { requireAdmin } from "@/lib/likeness/guard";
import {
  addSubjectSchema,
  createLinksSchema,
  createStudySchema,
  recordRendersSchema,
  studyIdSchema,
} from "@/lib/likeness/schemas";
import { createAdminClient } from "@/lib/supabase/admin";

type Result<T = object> =
  ({ ok: true } & T) | { ok: false; error: "forbidden" | "invalid" | "failed" };

const LINK_DAYS = 30;

async function openStudy(studyId: string) {
  const { data } = await createAdminClient()
    .from("likeness_studies")
    .select("id, status")
    .eq("id", studyId)
    .maybeSingle();
  return data?.status === "open" ? data : null;
}

export async function createStudy(input: unknown): Promise<Result<{ id: string }>> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "forbidden" };
  const p = createStudySchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const { data, error } = await createAdminClient()
    .from("likeness_studies")
    .insert({ name: p.data.name, created_by: admin.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "failed" };
  await audit(admin.id, "likeness.create_study", "likeness", data.id);
  return { ok: true, id: data.id };
}

/** Consent first: the subject row (with its consent record) exists before any photo is used. */
export async function addSubject(input: unknown): Promise<Result<{ id: string }>> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "forbidden" };
  const p = addSubjectSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  if (!(await openStudy(p.data.studyId))) return { ok: false, error: "invalid" };
  const s = p.data;
  const { data, error } = await createAdminClient()
    .from("likeness_subjects")
    .insert({
      study_id: s.studyId,
      label: s.label,
      gender_band: s.genderBand,
      age_band: s.ageBand,
      consent_given_at: new Date(`${s.consentGivenAt}T12:00:00Z`).toISOString(),
      consent_version: s.consentVersion,
      consent_collected_by: s.consentCollectedBy,
      consent_method: s.consentMethod,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "failed" };
  await audit(admin.id, "likeness.add_subject", "likeness", s.studyId, { subject: data.id });
  return { ok: true, id: data.id };
}

/** Records outlines the admin's browser already uploaded to its own folder (paths are derived here). */
export async function recordRenders(input: unknown): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "forbidden" };
  const p = recordRendersSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const { studyId, subjectId, engineVersion, renders } = p.data;
  if (!(await openStudy(studyId))) return { ok: false, error: "invalid" };
  const db = createAdminClient();
  const { data: subject } = await db
    .from("likeness_subjects")
    .select("id")
    .eq("id", subjectId)
    .eq("study_id", studyId)
    .maybeSingle();
  if (!subject) return { ok: false, error: "invalid" };
  const { error } = await db.from("likeness_renders").upsert(
    renders.map((r) => ({
      subject_id: subjectId,
      caricature_factor: r.factor,
      engine_version: engineVersion,
      outline_path: likenessRenderPath(admin.id, studyId, subjectId, r.factor),
      shape: r.shape,
    })),
    { onConflict: "subject_id,caricature_factor" },
  );
  if (error) return { ok: false, error: "failed" };
  await audit(admin.id, "likeness.record_renders", "likeness", studyId, { subject: subjectId });
  return { ok: true };
}

/** One link per subject that has outlines and no link yet. */
export async function createTestLinks(input: unknown): Promise<Result<{ created: number }>> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "forbidden" };
  const p = createLinksSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  if (!(await openStudy(p.data.studyId))) return { ok: false, error: "invalid" };
  const db = createAdminClient();
  const { data: subjects } = await db
    .from("likeness_subjects")
    .select("id, likeness_renders(id), likeness_tests(id)")
    .eq("study_id", p.data.studyId)
    .is("outlines_deleted_at", null);
  const rows = (subjects ?? [])
    .filter((s) => s.likeness_renders.length > 0 && s.likeness_tests.length === 0)
    .map((s) => ({
      study_id: p.data.studyId,
      subject_id: s.id,
      token: randomBytes(24).toString("base64url"),
      prompt_label: p.data.promptLabel,
      expires_at: new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString(),
    }));
  if (!rows.length) return { ok: true, created: 0 };
  const { error } = await db.from("likeness_tests").insert(rows);
  if (error) return { ok: false, error: "failed" };
  await audit(admin.id, "likeness.create_links", "likeness", p.data.studyId, {
    created: rows.length,
  });
  return { ok: true, created: rows.length };
}

/**
 * Ends the study: deletes every outline file, marks the subjects, closes the study and expires
 * its links. Consent records and anonymous answers stay as the audit trail. (Photos were never
 * on the server; the admin's browser wipes its copies after this succeeds.)
 */
export async function endStudy(input: unknown): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "forbidden" };
  const p = studyIdSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const db = createAdminClient();
  const { data: renders } = await db
    .from("likeness_renders")
    .select("outline_path, likeness_subjects!inner(study_id)")
    .eq("likeness_subjects.study_id", p.data.studyId);
  const paths = (renders ?? []).map((r) => r.outline_path);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await db.storage.from("outlines").remove(paths.slice(i, i + 100));
    if (error) return { ok: false, error: "failed" };
  }
  const now = new Date().toISOString();
  const { data: subjects } = await db
    .from("likeness_subjects")
    .select("id")
    .eq("study_id", p.data.studyId);
  const ids = (subjects ?? []).map((s) => s.id);
  if (ids.length) {
    await db.from("likeness_renders").delete().in("subject_id", ids);
    await db.from("likeness_subjects").update({ outlines_deleted_at: now }).in("id", ids);
  }
  await db.from("likeness_tests").update({ expires_at: now }).eq("study_id", p.data.studyId);
  const { error } = await db
    .from("likeness_studies")
    .update({ status: "closed", closed_at: now })
    .eq("id", p.data.studyId);
  if (error) return { ok: false, error: "failed" };
  await audit(admin.id, "likeness.end_study", "likeness", p.data.studyId, { files: paths.length });
  return { ok: true };
}
