"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { currentDeviceClass } from "@/lib/rekha/intake/device";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { clearCurrentIntake, type IntakeRecord, loadIntake } from "@/lib/rekha/intake/store";
import { styleCredit } from "@/lib/kits/label";
import type { PersonaSummary } from "@/lib/kits/persona";
import type { EyeStyle } from "@/lib/rekha/features/face-extras";
import {
  defaultKit,
  getKit,
  isOffered,
  loadTemplate,
  offeredWith,
  onlyStyle,
  PERSONAS,
  personasFor,
} from "@/lib/rekha/kits";
import type { PersonaInput } from "@/lib/rekha/persona/compose";
import { saveOutline } from "@/lib/rekha/store";
import type { StyleKit } from "@/lib/rekha/style/kit";
import { OutlineWorkerClient } from "@/lib/rekha/worker/client";
import type { PrepareRequest } from "@/lib/rekha/worker/protocol";
import { messages } from "@/messages/en";

import { EyesToggle } from "./eyes-toggle";
import { LabelledSlider } from "./labelled-slider";
import { PersonaGrid } from "./persona-grid";

/**
 * ?style= picks an offered kit (or the house style, for Phase 2 links); anything else is the only
 * offered style when there is one, else the house style.
 */
function kitFromParam(slug: string | null): StyleKit {
  const k = slug ? getKit(slug) : null;
  if (k && ((!k.hidden && isOffered(k.slug)) || k === defaultKit())) return k;
  const only = onlyStyle();
  return (only && getKit(only)) || defaultKit();
}

async function personaInput(
  slug: string | null,
  kit: StyleKit,
  list: readonly PersonaSummary[],
): Promise<PersonaInput | null> {
  const p = slug ? list.find((x) => x.slug === slug) : null;
  if (!p || !offeredWith(p, kit)) return null;
  return { slug: p.slug, hair: p.hair, fit: p.fit, template: await loadTemplate(p, kit.slug) };
}

const t = messages.outline;
type RenderOptions = { caricature: number; detail: number; eyes?: EyeStyle };
type Phase = "loading" | "missing" | "ready" | "saving" | "error";

/**
 * Outline review: draws the Rekha outline on the device and re-renders live as the controls move.
 * Nothing is sent anywhere: "Use this" keeps the outline in IndexedDB on this phone.
 */
export function OutlineReview({
  artworkId,
  kit: publishedKit = null,
  personas: personaList = PERSONAS,
}: {
  artworkId: string;
  /** The published kit for ?style= (server-resolved); null falls back to the bundled copy. */
  kit?: StyleKit | null;
  /** Published personas (server-resolved). */
  personas?: readonly PersonaSummary[];
}) {
  const router = useRouter();
  const search = useSearchParams();
  const debug = search.get("debug") === "1";
  // The style is fixed for this page: "Try another style" goes back to the picker.
  const [kit] = useState(() => publishedKit ?? kitFromParam(search.get("style")));
  // A templates-only kit always draws into a template: the first offered one unless ?persona=.
  const [personaSlug, setPersonaSlug] = useState<string | null>(
    () =>
      search.get("persona") ??
      (kit.templatesOnly ? (personasFor(null, kit.slug, personaList)[0]?.slug ?? null) : null),
  );
  const [relationship, setRelationship] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const baseReq = useRef<Omit<PrepareRequest, "persona"> | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [svg, setSvg] = useState<string | null>(null);
  const [options, setOptions] = useState<RenderOptions>(() =>
    kit.faceExtras ? { ...kit.defaults, eyes: kit.faceExtras.eyeStyle } : kit.defaults,
  );
  const [timing, setTiming] = useState<{ prepare?: number; render?: number; first?: number }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const worker = useRef<OutlineWorkerClient | null>(null);
  const intake = useRef<IntakeRecord | null>(null);
  const firstMs = useRef(0);
  const slidersUsed = useRef(new Set<string>());

  useEffect(() => {
    const started = performance.now();
    const w = new OutlineWorkerClient();
    worker.current = w;
    let cancelled = false;
    (async () => {
      const rec = await loadIntake(artworkId).catch(() => null);
      if (cancelled) return;
      if (!rec?.analysis) {
        setPhase("missing");
        return;
      }
      intake.current = rec;
      setRelationship(rec.subject?.relationship ?? null);
      const a = rec.analysis;
      baseReq.current = {
        artworkId,
        kitSlug: kit.slug,
        kit,
        landmarks: a.landmarks,
        image: { width: a.width, height: a.height },
        mask: decodeMask(a.mask),
        crop: rec.crop ?? a.suggestedCrop,
        photo: a.image,
      };
      // An unknown or unavailable persona (offline, removed) falls back to portrait only.
      const persona = await personaInput(personaSlug, kit, personaList).catch(() => null);
      if (cancelled) return;
      if (!persona && personaSlug) setPersonaSlug(null);
      const prepareMs = await w.prepare({ ...baseReq.current, persona });
      const res = await w.render(artworkId, options);
      if (cancelled || !res) return;
      firstMs.current = Math.round(performance.now() - started);
      setSvg(res.svg);
      setTiming({ prepare: prepareMs, render: res.ms, first: firstMs.current });
      setPhase("ready");
      // Warm the scene templates (small, immutable, cached by the service worker) so trying a
      // scene later works without a connection.
      for (const p of personasFor(rec.subject?.relationship ?? null, kit.slug, personaList)) {
        void loadTemplate(p, kit.slug).catch(() => {});
      }
      trackEvent("outline_rendered", { ms: firstMs.current, device_class: currentDeviceClass() });
    })().catch(() => !cancelled && setPhase("error"));
    return () => {
      cancelled = true;
      w.terminate();
    };
    // personaSlug is read once here; later changes go through choosePersona
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artworkId, kit]);

  const personas = useMemo(
    () => personasFor(relationship, kit.slug, personaList),
    [relationship, kit.slug, personaList],
  );

  async function choosePersona(slug: string | null) {
    const w = worker.current;
    if (!w || !baseReq.current) return;
    const previous = personaSlug;
    setPersonaSlug(slug);
    setSwitching(true);
    const params = new URLSearchParams(search.toString());
    params.set("style", kit.slug);
    if (slug) params.set("persona", slug);
    else params.delete("persona");
    // history API, not router.replace: no server round trip, so this works offline too
    window.history.replaceState(null, "", `?${params.toString()}`);
    trackEvent("persona_selected", { style: kit.slug, persona: slug ?? "portrait" });
    try {
      const persona = await personaInput(slug, kit, personaList);
      await w.prepare({ ...baseReq.current, persona });
      const res = await w.render(artworkId, options);
      if (res) {
        setSvg(res.svg);
        setTiming((s) => ({ ...s, render: res.ms }));
      }
    } catch {
      // Template not reachable (offline before it was cached): keep the previous drawing.
      setPersonaSlug(previous);
      setNotice(t.sceneUnavailable);
    } finally {
      setSwitching(false);
    }
  }

  const url = useMemo(
    () => (svg ? URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })) : null),
    [svg],
  );
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  async function change(next: RenderOptions, slider: "caricature" | "detail" | "eyes") {
    setOptions(next);
    if (slider === "eyes" && next.eyes) trackEvent("outline_eyes_changed", { eyes: next.eyes });
    else if (slider !== "eyes" && !slidersUsed.current.has(slider)) {
      slidersUsed.current.add(slider);
      trackEvent("outline_slider_used", { slider });
    }
    const res = await worker.current?.render(artworkId, next).catch(() => null);
    if (res) {
      setSvg(res.svg);
      setTiming((s) => ({ ...s, render: res.ms }));
    }
  }

  async function accept() {
    if (!worker.current) return;
    setPhase("saving");
    try {
      const final = await worker.current.finalise(artworkId, options);
      await saveOutline({
        artworkId,
        svg: final.svg,
        linePng: final.linePng,
        regionsRle: final.regionsRle,
        regionsJson: final.regionsJson,
        options: final.options,
        engineVersion: final.engineVersion,
        acceptedAt: Date.now(),
        uploaded: false,
      });
      trackEvent("outline_accepted", {
        style: kit.slug,
        persona: final.regionsJson.persona ?? "portrait",
        caricature: final.options.caricature,
        detail: final.options.detail,
      });
      router.push(`/studio/${artworkId}`);
    } catch {
      setPhase("error");
    }
  }

  async function startAgain() {
    trackEvent("outline_restarted", {});
    await clearCurrentIntake().catch(() => {});
    router.push("/create");
  }

  if (phase === "missing") {
    return (
      <div className="flex flex-col gap-4" role="alert">
        <p>{t.missing}</p>
        <Button className="min-h-11" onClick={() => router.push("/create")}>
          {t.startAgain}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm font-medium text-muted-foreground" data-testid="outline-style">
        {kit.ownStyle ? styleCredit(kit).label : t.styleBadge(styleCredit(kit).label)}
      </p>
      <div
        className="relative aspect-[4/5] w-full overflow-hidden rounded-xl border"
        // the kit's ground: Warli's rice-white lines need their ochre wall
        style={{ background: kit.backgroundColor }}
        aria-busy={phase === "loading" || switching}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- local blob URL of an on-device SVG
          <img
            src={url}
            alt={t.alt}
            className="size-full"
            data-testid="outline-image"
            draggable={false}
          />
        ) : (
          <div className="flex size-full items-center justify-center p-6 text-center text-muted-foreground">
            {phase === "error" ? t.failed : t.drawing}
          </div>
        )}
      </div>
      <p className="text-muted-foreground" aria-live="polite">
        {phase === "saving" ? t.saving : phase === "ready" ? t.ready : null}
      </p>
      {phase === "error" && (
        <Button variant="outline" className="min-h-11" onClick={() => location.reload()}>
          {t.retry}
        </Button>
      )}
      <LabelledSlider
        label={t.likeness}
        hint={t.likenessHint}
        value={options.caricature}
        min={1}
        max={1.6}
        step={0.05}
        valueText={`${Math.round((options.caricature - 1) * 100)}%`}
        onChange={(v) => void change({ ...options, caricature: v }, "caricature")}
        testId="slider-likeness"
      />
      {kit.faceExtras && options.eyes && (
        <EyesToggle
          value={options.eyes}
          disabled={phase !== "ready" || switching}
          onChange={(v) => void change({ ...options, eyes: v }, "eyes")}
        />
      )}
      {/* the detail layer traces the photo's clothes, so scenes leave it out */}
      {!personaSlug && (
        <LabelledSlider
          label={t.detail}
          hint={t.detailHint}
          value={options.detail}
          min={0}
          max={1}
          step={0.1}
          valueText={options.detail === 0 ? t.off : `${Math.round(options.detail * 100)}%`}
          onChange={(v) => void change({ ...options, detail: v }, "detail")}
          testId="slider-detail"
        />
      )}
      <PersonaGrid
        templatesOnly={kit.templatesOnly}
        personas={personas}
        kitSlug={kit.slug}
        value={personaSlug}
        disabled={phase !== "ready" || switching}
        onChange={(slug) => void choosePersona(slug)}
      />
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
      <div className="flex flex-col gap-3">
        <Button
          className="min-h-11"
          disabled={phase !== "ready" || switching}
          onClick={() => void accept()}
        >
          {t.useThis}
        </Button>
        {!onlyStyle() && (
          <Button
            variant="outline"
            className="min-h-11"
            disabled={phase === "saving"}
            onClick={() => router.push(`/create/${artworkId}/style`)}
            data-testid="try-another-style"
          >
            {t.tryAnother}
          </Button>
        )}
        <Button
          variant="ghost"
          className="min-h-11"
          disabled={phase === "saving"}
          onClick={() => void startAgain()}
        >
          {t.startAgain}
        </Button>
      </div>
      {debug && (
        <p className="font-mono text-xs text-muted-foreground" data-testid="outline-debug">
          prepare {timing.prepare} ms · render {timing.render} ms · first {timing.first} ms
        </p>
      )}
    </div>
  );
}
