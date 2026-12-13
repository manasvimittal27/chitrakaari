"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { PersonaSummary } from "@/lib/kits/persona";
import {
  applyToKit,
  fitFrom,
  getSetting,
  type LabSettings,
  setSetting,
  settingsFrom,
  settingsJson,
  SLIDERS,
} from "@/lib/lab/settings";
import { prepare, type Prepared, render, withOverrides } from "@/lib/rekha/engine";
import { runIntake } from "@/lib/rekha/intake/client";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { getKit, loadTemplate, offeredWith, onlyStyle, PERSONAS } from "@/lib/rekha/kits";
import { fnv1aString } from "@/lib/rekha/math/hash";
import type { PersonaTemplate } from "@/lib/kits/persona";
import type { StyleKit } from "@/lib/rekha/style/kit";

type Tile =
  | { name: string; state: "loading" }
  | { name: string; state: "rejected"; reason: string }
  | { name: string; state: "ready"; prep: Prepared; photoUrl: string; ms: number };

type Output = { svg: string; ms: number } | { error: string };

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const GROUPS = [...new Set(SLIDERS.map((s) => s.group))];

/**
 * Developer tuning lab: every photo in /fixtures runs through the real intake (face check) and
 * Rekha on this machine, and every outline re-renders as the sliders move. Nothing is uploaded.
 */
export function TuningLab() {
  const kit: StyleKit = useMemo(() => getKit(onlyStyle() ?? "kamalini") ?? getKit("classic")!, []);
  const personas = useMemo<PersonaSummary[]>(
    () => PERSONAS.filter((p) => offeredWith(p, kit)),
    [kit],
  );
  const [personaSlug, setPersonaSlug] = useState<string | null>(personas[0]?.slug ?? null);
  const persona = personas.find((p) => p.slug === personaSlug) ?? null;
  const [settings, setSettings] = useState<LabSettings>(() =>
    settingsFrom(kit, persona?.fit, kit.defaults.caricature),
  );
  const [tiles, setTiles] = useState<Tile[] | null>(null);
  const [loaded, setLoaded] = useState<{ slug: string; template: PersonaTemplate } | null>(null);
  const template = loaded && loaded.slug === personaSlug ? loaded.template : null;
  const [outputs, setOutputs] = useState<Record<string, Output>>({});
  const [copied, setCopied] = useState(false);
  const urls = useRef<string[]>([]);

  // Load every fixture and run the face check once (sequentially: one intake worker).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/lab/fixtures", { cache: "no-store" });
      const { fixtures } = (await res.json()) as { fixtures: string[] };
      if (cancelled) return;
      setTiles(fixtures.map((name) => ({ name, state: "loading" })));
      for (const name of fixtures) {
        const blob = await (await fetch(`/lab/fixtures/${encodeURIComponent(name)}`)).blob();
        const out = await runIntake(blob);
        if (cancelled) return;
        let tile: Tile;
        if (!out.ok) {
          tile = { name, state: "rejected", reason: out.reason };
        } else {
          const a = out.analysis;
          const photoUrl = URL.createObjectURL(a.image);
          urls.current.push(photoUrl);
          tile = {
            name,
            state: "ready",
            ms: a.ms,
            photoUrl,
            prep: prepare({
              landmarks: a.landmarks,
              image: { width: a.width, height: a.height },
              mask: decodeMask(a.mask),
              crop: a.suggestedCrop,
              kit,
              persona: null,
              seed: fnv1aString(`lab:${name}:${kit.slug}`),
            }),
          };
        }
        setTiles((prev) => prev?.map((t) => (t.name === name ? tile : t)) ?? null);
      }
    })().catch((e: unknown) => console.warn("[lab]", e));
    const toRevoke = urls.current;
    return () => {
      cancelled = true;
      for (const u of toRevoke) URL.revokeObjectURL(u);
    };
  }, [kit]);

  useEffect(() => {
    let cancelled = false;
    if (!persona) return;
    loadTemplate(persona, kit.slug)
      .then((t) => {
        if (!cancelled) setLoaded({ slug: persona.slug, template: t });
      })
      .catch((e: unknown) => console.warn("[lab] template", e));
    return () => {
      cancelled = true;
    };
  }, [persona, kit.slug]);

  // Re-render every ready tile after the sliders settle.
  useEffect(() => {
    if (!tiles) return;
    const timer = setTimeout(() => {
      const edited = applyToKit(kit, settings);
      const p =
        persona && template
          ? { slug: persona.slug, hair: persona.hair, fit: fitFrom(settings), template }
          : null;
      const next: Record<string, Output> = {};
      for (const t of tiles) {
        if (t.state !== "ready") continue;
        try {
          const t0 = performance.now();
          const out = render(withOverrides(t.prep, { kit: edited, persona: p }), {
            caricature: settings.caricature,
            detail: 0,
            eyes: settings.eyes,
          });
          next[t.name] = { svg: out.svg, ms: Math.round(performance.now() - t0) };
        } catch (e) {
          next[t.name] = { error: e instanceof Error ? e.message : String(e) };
        }
      }
      setOutputs(next);
    }, 120);
    return () => clearTimeout(timer);
  }, [tiles, settings, persona, template, kit]);

  const choosePersona = (slug: string | null) => {
    setPersonaSlug(slug);
    const p = personas.find((x) => x.slug === slug);
    setSettings((s) => ({ ...s, fit: settingsFrom(kit, p?.fit).fit }));
  };

  const copy = async () => {
    const json = JSON.stringify(settingsJson(kit, settings, personaSlug), null, 2);
    await navigator.clipboard.writeText(json).catch(() => console.info(json));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <aside className="flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:w-80 lg:overflow-y-auto">
        <div className="flex flex-wrap gap-2">
          <Button onClick={copy} data-testid="lab-copy">
            {copied ? "Copied" : "Copy settings as JSON"}
          </Button>
          <Button
            variant="outline"
            onClick={() => setSettings(settingsFrom(kit, persona?.fit, kit.defaults.caricature))}
          >
            Reset
          </Button>
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-semibold">Template</legend>
          <select
            className="h-11 rounded-md border border-input bg-transparent px-2"
            value={personaSlug ?? ""}
            onChange={(e) => choosePersona(e.target.value || null)}
            data-testid="lab-template"
          >
            {personas.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
            <option value="">Portrait only</option>
          </select>
        </fieldset>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-semibold">Eyes</legend>
          <select
            className="h-11 rounded-md border border-input bg-transparent px-2"
            value={settings.eyes}
            onChange={(e) =>
              setSettings((s) => ({ ...s, eyes: e.target.value === "closed" ? "closed" : "photo" }))
            }
          >
            <option value="photo">As in photo</option>
            <option value="closed">Dreamy closed</option>
          </select>
        </fieldset>
        {GROUPS.map((g) => (
          <fieldset key={g} className="flex flex-col gap-2">
            <legend className="text-sm font-semibold">{g}</legend>
            {SLIDERS.filter((s) => s.group === g).map((s) => {
              const v = getSetting(settings, s.key);
              const id = `lab-${s.key.replace(".", "-")}`;
              return (
                <div key={s.key} className="grid grid-cols-[1fr_auto] items-center gap-x-2">
                  <label htmlFor={id} className="text-sm capitalize">
                    {s.label}
                  </label>
                  <output htmlFor={id} className="text-xs text-muted-foreground tabular-nums">
                    {Number(v.toFixed(3))}
                  </output>
                  <input
                    id={id}
                    data-testid={id}
                    type="range"
                    className="col-span-2 h-6"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={v}
                    onChange={(e) =>
                      setSettings((x) => setSetting(x, s.key, Number(e.target.value)))
                    }
                  />
                </div>
              );
            })}
          </fieldset>
        ))}
      </aside>

      <section className="min-w-0 flex-1" aria-label="Fixtures">
        {tiles === null ? (
          <p>Loading fixtures…</p>
        ) : tiles.length === 0 ? (
          <p data-testid="lab-empty">
            No photos yet. Put JPEG, PNG, WebP or HEIC files in <code>/fixtures</code> (gitignored,
            never committed) and reload.
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {tiles.map((t) => {
              const out = outputs[t.name];
              return (
                <li key={t.name} className="rounded-lg border p-2" data-testid="lab-tile">
                  <p className="mb-2 truncate text-sm font-medium">{t.name}</p>
                  {t.state === "loading" && <p className="text-sm">Checking the face…</p>}
                  {t.state === "rejected" && (
                    <p className="text-sm text-destructive">Face check said: {t.reason}</p>
                  )}
                  {t.state === "ready" && (
                    <div className="grid grid-cols-2 gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- local blob URL */}
                      <img src={t.photoUrl} alt="" className="aspect-[4/5] w-full object-cover" />
                      {out && "svg" in out ? (
                        /* eslint-disable-next-line @next/next/no-img-element -- generated SVG */
                        <img
                          src={svgUrl(out.svg)}
                          alt={`Outline of ${t.name}`}
                          className="aspect-[4/5] w-full"
                          style={{ background: kit.backgroundColor }}
                          data-testid="lab-outline"
                        />
                      ) : (
                        <p className="text-sm">{out && "error" in out ? out.error : "Drawing…"}</p>
                      )}
                      <p className="col-span-2 text-xs text-muted-foreground">
                        intake {t.ms} ms{out && "ms" in out ? ` · render ${out.ms} ms` : ""}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
