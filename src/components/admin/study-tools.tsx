"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { addSubject, createTestLinks, endStudy, recordRenders } from "@/app/admin/likeness/actions";
import { Button } from "@/components/ui/button";
import { localSubjects, saveLocalSubject, wipeLocalStudy } from "@/lib/likeness/local";
import { renderAndUpload } from "@/lib/likeness/render";
import { canonicalMesh, meanFace } from "@/lib/likeness/shape";
import { runIntake } from "@/lib/rekha/intake/client";
import { createClient } from "@/lib/supabase/client";
import { messages } from "@/messages/en";

const t = messages.admin.likeness;

export interface SubjectRow {
  id: string;
  label: string;
  bands: string;
  consent: string;
  renders: number;
  deleted: boolean;
  token: string | null;
  answers: number;
  hits: number;
}

const input = "h-11 rounded-lg border border-input bg-background px-3";

/** Client half of the study page: consent + photo intake on this device, outlines, links, end. */
export function StudyTools({
  studyId,
  open,
  subjects,
}: {
  studyId: string;
  open: boolean;
  subjects: SubjectRow[];
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [local, setLocal] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void localSubjects(studyId)
      .then((l) => setLocal(new Set(l.map((s) => s.subjectId))))
      .catch(() => {});
  }, [studyId, subjects]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t.failed);
    } finally {
      setBusy(null);
    }
  }

  async function addAndRender(form: HTMLFormElement) {
    const f = new FormData(form);
    const file = f.get("photo");
    if (!(file instanceof File) || !file.size) throw new Error(t.failed);
    const res = await addSubject({
      studyId,
      label: String(f.get("label") ?? ""),
      genderBand: String(f.get("gender") ?? ""),
      ageBand: String(f.get("age") ?? ""),
      consentVersion: String(f.get("version") ?? ""),
      consentCollectedBy: String(f.get("collectedBy") ?? ""),
      consentMethod: String(f.get("method") ?? ""),
      consentGivenAt: String(f.get("givenOn") ?? ""),
      statements: t.statements.map((_, i) => f.get(`s${i}`) === "on"),
    });
    if (!res.ok) throw new Error(t.failed);
    const intake = await runIntake(file);
    if (!intake.ok) throw new Error(`Photo rejected on this device: ${intake.reason}`);
    await saveLocalSubject({
      subjectId: res.id,
      studyId,
      analysis: intake.analysis,
      addedAt: Date.now(),
    });
    const rec = await recordRenders(
      await renderAndUpload(supabase, { studyId, subjectId: res.id, analysis: intake.analysis }),
    );
    if (!rec.ok) throw new Error(t.failed);
    form.reset();
  }

  async function regenerate(subjectId: string) {
    const s = (await localSubjects(studyId)).find((x) => x.subjectId === subjectId);
    if (!s) throw new Error(t.notOnDevice);
    const rec = await recordRenders(
      await renderAndUpload(supabase, { studyId, subjectId, analysis: s.analysis }),
    );
    if (!rec.ok) throw new Error(t.failed);
  }

  async function downloadMeanFace() {
    const all = await localSubjects(studyId);
    const meshes = all.map((s) =>
      canonicalMesh(s.analysis.landmarks, s.analysis.width, s.analysis.height),
    );
    const blob = new Blob([JSON.stringify(meanFace(meshes), null, 1)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mean-face.v1.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function end() {
    if (!window.confirm(t.endConfirm)) return;
    const r = await endStudy({ studyId });
    if (!r.ok) throw new Error(t.failed);
    await wipeLocalStudy(studyId);
    setNotice(t.ended);
  }

  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <>
      <section aria-labelledby="subjects" className="flex flex-col gap-2">
        <h2 id="subjects" className="text-xl font-medium">
          {t.subjects}
        </h2>
        <ul className="flex flex-col gap-2" data-testid="subjects">
          {subjects.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-4 py-2"
            >
              <span className="font-medium">{s.label}</span>
              <span className="text-sm text-muted-foreground">{s.bands}</span>
              <span className="text-sm text-muted-foreground">{s.consent}</span>
              <span className="text-sm">{t.outlines(s.renders)}</span>
              <span className="text-sm tabular-nums">
                {s.answers ? `${s.hits}/${s.answers}` : ""}
              </span>
              {!local.has(s.id) && !s.deleted && (
                <span className="text-sm text-muted-foreground">{t.notOnDevice}</span>
              )}
              {open && local.has(s.id) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => void run(`re-${s.id}`, () => regenerate(s.id))}
                >
                  {t.regenerate}
                </Button>
              )}
              {s.token && (
                <span className="flex w-full items-center gap-2">
                  <code className="truncate text-sm">{`${origin}/likeness/t/${s.token}`}</code>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void navigator.clipboard?.writeText(`${origin}/likeness/t/${s.token}`)
                    }
                  >
                    {t.copy}
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {open && (
        <section aria-labelledby="add" className="flex flex-col gap-3">
          <h2 id="add" className="text-xl font-medium">
            {t.addSubject}
          </h2>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              void run("add", () => addAndRender(form));
            }}
          >
            <label className="flex flex-col gap-1">
              <span>{t.label}</span>
              <input name="label" required pattern="[A-Za-z0-9_\-]{1,16}" className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span>{t.gender}</span>
              <select name="gender" required className={input}>
                <option value="female">female</option>
                <option value="male">male</option>
                <option value="other">other</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span>{t.age}</span>
              <select name="age" required className={input}>
                {["18-29", "30-44", "45-59", "60+"].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span>{t.consentVersion}</span>
              <input
                name="version"
                required
                maxLength={40}
                defaultValue="likeness-2026-12-v1"
                className={input}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>{t.collectedBy}</span>
              <input name="collectedBy" required maxLength={80} className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span>{t.method}</span>
              <select name="method" required className={input}>
                <option value="in_person_signed">in person, signed</option>
                <option value="in_person_verbal">in person, verbal</option>
                <option value="written_digital">written, digital</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span>{t.givenOn}</span>
              <input name="givenOn" type="date" required className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span>{t.photo}</span>
              <input name="photo" type="file" accept="image/*" required className="min-h-11" />
            </label>
            <fieldset className="flex flex-col gap-2 sm:col-span-2">
              {t.statements.map((s, i) => (
                <label key={s} className="flex min-h-11 items-start gap-3">
                  <input type="checkbox" name={`s${i}`} required className="mt-1 size-5" />
                  <span>{s}</span>
                </label>
              ))}
            </fieldset>
            <Button type="submit" disabled={!!busy} className="sm:col-span-2">
              {busy === "add" ? t.working : t.add}
            </Button>
          </form>
        </section>
      )}

      {open && (
        <section aria-labelledby="links" className="flex flex-col gap-2">
          <h2 id="links" className="text-xl font-medium">
            {t.links}
          </h2>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const promptLabel = String(new FormData(e.currentTarget).get("prompt") ?? "");
              void run("links", async () => {
                const r = await createTestLinks({ studyId, promptLabel });
                if (!r.ok) throw new Error(t.failed);
              });
            }}
          >
            <label className="flex flex-1 flex-col gap-1">
              <span>{t.promptLabel}</span>
              <input
                name="prompt"
                required
                maxLength={40}
                defaultValue="your friend"
                className={input}
              />
            </label>
            <Button type="submit" disabled={!!busy}>
              {t.makeLinks}
            </Button>
          </form>
        </section>
      )}

      <section className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={!!busy || local.size === 0}
          onClick={() => void run("mean", downloadMeanFace)}
        >
          {t.meanFace}
        </Button>
        {open && (
          <Button variant="outline" disabled={!!busy} onClick={() => void run("end", end)}>
            {t.endStudy}
          </Button>
        )}
        <p className="w-full text-sm text-muted-foreground">{t.meanFaceHint}</p>
      </section>

      <p aria-live="polite" role="status">
        {busy ? t.working : notice}
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
