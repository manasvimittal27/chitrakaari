import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { StudyTools, type SubjectRow } from "@/components/admin/study-tools";
import { gatePassed } from "@/lib/likeness/assign";
import { requireAdmin } from "@/lib/likeness/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { messages } from "@/messages/en";

const t = messages.admin.likeness;
export const metadata: Metadata = { title: t.title };

export default function StudyPage({ params }: PageProps<"/admin/likeness/[studyId]">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Study params={params} />
    </Suspense>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

async function Study({ params }: { params: Promise<{ studyId: string }> }) {
  if (!(await requireAdmin())) notFound();
  const id = z.uuid().safeParse((await params).studyId);
  if (!id.success) notFound();
  const db = createAdminClient();
  const { data: study } = await db
    .from("likeness_studies")
    .select("id, name, status")
    .eq("id", id.data)
    .maybeSingle();
  if (!study) notFound();
  const [{ data: subjects }, { data: rates }, { data: answers }] = await Promise.all([
    db
      .from("likeness_subjects")
      .select(
        "id, label, gender_band, age_band, consent_given_at, consent_method, outlines_deleted_at, likeness_renders(id), likeness_tests(token, prompt_label)",
      )
      .eq("study_id", study.id)
      .order("label"),
    db.rpc("likeness_hit_rates", { p_study_id: study.id }),
    db
      .from("likeness_answers")
      .select("is_correct, likeness_tests!inner(study_id, subject_id)")
      .eq("likeness_tests.study_id", study.id)
      .not("chosen_index", "is", null),
  ]);
  const perSubject = new Map<string, { n: number; hits: number }>();
  for (const a of answers ?? []) {
    const k = a.likeness_tests.subject_id;
    const v = perSubject.get(k) ?? { n: 0, hits: 0 };
    v.n++;
    if (a.is_correct) v.hits++;
    perSubject.set(k, v);
  }
  const rows: SubjectRow[] = (subjects ?? []).map((s) => ({
    id: s.id,
    label: s.label,
    bands: `${s.gender_band}, ${s.age_band}`,
    consent: `${s.consent_given_at.slice(0, 10)} · ${s.consent_method.replaceAll("_", " ")}`,
    renders: s.likeness_renders.length,
    deleted: !!s.outlines_deleted_at,
    token: s.likeness_tests[0]?.token ?? null,
    answers: perSubject.get(s.id)?.n ?? 0,
    hits: perSubject.get(s.id)?.hits ?? 0,
  }));
  const rateRows = (rates ?? []).map((r) => ({
    factor: Number(r.caricature_factor),
    answers: r.answers,
    rate: Number(r.rate),
    low: Number(r.ci_low),
    high: Number(r.ci_high),
  }));
  const passed = gatePassed(rateRows);
  return (
    <>
      <h1 className="font-display text-3xl">{study.name}</h1>
      <p className="text-muted-foreground">{t.intro}</p>

      <section aria-labelledby="results" className="flex flex-col gap-2">
        <h2 id="results" className="text-xl font-medium">
          {t.results}
        </h2>
        <p className={passed ? "text-green-800" : "text-muted-foreground"} data-testid="gate">
          {passed ? t.gatePass : t.gatePending}
        </p>
        <table className="w-full text-left tabular-nums" data-testid="hit-rates">
          <thead>
            <tr className="border-b">
              <th className="py-2">{t.factor}</th>
              <th>{t.answers}</th>
              <th>{t.hitRate}</th>
              <th>{t.interval}</th>
            </tr>
          </thead>
          <tbody>
            {rateRows.map((r) => (
              <tr key={r.factor} className="border-b">
                <td className="py-2">{r.factor.toFixed(2)}</td>
                <td>{r.answers}</td>
                <td>{pct(r.rate)}</td>
                <td>
                  {pct(r.low)} – {pct(r.high)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <StudyTools studyId={study.id} open={study.status === "open"} subjects={rows} />
    </>
  );
}
