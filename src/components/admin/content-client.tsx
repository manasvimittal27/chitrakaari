"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  loadVersionForPreview,
  publishVersion,
  setContentActive,
} from "@/app/admin/content/actions";
import { Button } from "@/components/ui/button";
import { allLocalSubjects } from "@/lib/likeness/local";
import { renderOutline } from "@/lib/rekha/engine";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { defaultKit, listedKits } from "@/lib/rekha/kits";
import type { StyleKit } from "@/lib/rekha/style/kit";
import { messages } from "@/messages/en";

const t = messages.admin.content;
type Kind = "kit" | "persona";

export function ActiveToggle({
  kind,
  slug,
  active,
}: {
  kind: Kind;
  slug: string;
  active: boolean;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="outline"
      size="sm"
      className="min-h-11"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setContentActive({ kind, slug, active: !active });
          router.refresh();
        })
      }
    >
      {active ? t.deactivate : t.activate}
    </Button>
  );
}

export function NewSlugForm({ kind }: { kind: Kind }) {
  const router = useRouter();
  const [slug, setSlug] = useState("");
  const valid = /^[a-z0-9-]{2,40}$/.test(slug);
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) router.push(`/admin/${kind}s/${slug}`);
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        {t.newSlug}
        <input
          value={slug}
          onChange={(e) => setSlug(e.currentTarget.value.toLowerCase())}
          className="h-11 rounded-lg border px-3"
          pattern="[a-z0-9-]{2,40}"
        />
      </label>
      <Button type="submit" className="min-h-11" disabled={!valid}>
        {t.create}
      </Button>
    </form>
  );
}

export function DraftEditor({
  kind,
  slug,
  initial,
}: {
  kind: Kind;
  slug: string;
  initial: string;
}) {
  const router = useRouter();
  const [json, setJson] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    { ok: true; version: string } | { ok: false; errors: string[] } | null
  >(null);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setResult(null);
        const form = new FormData(e.currentTarget);
        form.set("kind", kind);
        form.set("slug", slug);
        form.set("json", json);
        const res = await fetch("/api/admin/content", { method: "POST", body: form })
          .then(
            (r) =>
              r.json() as Promise<{ ok: true; version: string } | { ok: false; errors: string[] }>,
          )
          .catch(() => ({ ok: false as const, errors: ["network error"] }));
        setResult(res);
        setBusy(false);
        if (res.ok) router.refresh();
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t.jsonLabel(kind)}</span>
        <textarea
          value={json}
          onChange={(e) => setJson(e.currentTarget.value)}
          rows={18}
          spellCheck={false}
          className="rounded-lg border p-2 font-mono text-xs"
          data-testid="content-json"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t.filesLabel}</span>
        <input type="file" name="files" multiple accept=".svg,.webp,.json" className="min-h-11" />
        <span className="text-sm text-muted-foreground">{t.filesHint}</span>
      </label>
      <Button type="submit" className="min-h-11" disabled={busy}>
        {busy ? t.saving : t.save}
      </Button>
      <div aria-live="polite">
        {result?.ok && <p data-testid="draft-saved">{t.saved(result.version)}</p>}
        {result && !result.ok && (
          <div role="alert" className="text-destructive">
            <p>{t.failed}</p>
            <ul className="list-disc pl-5 text-sm">
              {result.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </form>
  );
}

export function PublishButton({
  kind,
  slug,
  version,
}: {
  kind: Kind;
  slug: string;
  version: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      className="min-h-11"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await publishVersion({ kind, slug, version });
          router.refresh();
        })
      }
    >
      {t.publish}
    </Button>
  );
}

/**
 * Draws the version against the consented likeness subjects kept on this device (the photos
 * never leave it). Runs Rekha on the main thread: an admin tool, a handful of faces.
 */
export function VersionPreview({
  kind,
  slug,
  version,
}: {
  kind: Kind;
  slug: string;
  version: string;
}) {
  const [svgs, setSvgs] = useState<string[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [kitSlug, setKitSlug] = useState(listedKits()[0]?.slug ?? "classic");
  async function run() {
    setNote(null);
    const v = await loadVersionForPreview({ kind, slug, version });
    const subjects = await allLocalSubjects().catch(() => []);
    if (!v) return;
    if (!subjects.length) {
      setNote(t.noSubjects);
      setSvgs([]);
      return;
    }
    const kit: StyleKit =
      v.kind === "kit" ? v.kit : (listedKits().find((k) => k.slug === kitSlug) ?? defaultKit());
    const out = subjects.slice(0, 12).map((s) => {
      const a = s.analysis;
      const persona =
        v.kind === "persona"
          ? {
              slug,
              hair: v.hair,
              template: v.templates[kit.slug] ?? v.templates.default!,
            }
          : null;
      return renderOutline({
        landmarks: a.landmarks,
        image: { width: a.width, height: a.height },
        mask: decodeMask(a.mask),
        crop: a.suggestedCrop,
        kit,
        persona,
        options: { caricature: kit.defaults.caricature, detail: 0 },
        seed: 1,
      }).svg;
    });
    setSvgs(out);
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        {kind === "persona" && (
          <label className="flex flex-col gap-1 text-sm">
            {t.previewPersonaKit}
            <select
              value={kitSlug}
              onChange={(e) => setKitSlug(e.currentTarget.value)}
              className="h-11 rounded-lg border px-2"
            >
              {listedKits().map((k) => (
                <option key={k.slug} value={k.slug}>
                  {k.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button variant="outline" size="sm" className="min-h-11" onClick={() => void run()}>
          {t.preview}
        </Button>
      </div>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      {svgs && svgs.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {svgs.map((s, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- on-device SVG
            <img
              key={i}
              alt=""
              className="aspect-[4/5] w-full rounded border"
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
