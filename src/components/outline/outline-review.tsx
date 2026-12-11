"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { currentDeviceClass } from "@/lib/rekha/intake/device";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { clearCurrentIntake, type IntakeRecord, loadIntake } from "@/lib/rekha/intake/store";
import { defaultKit } from "@/lib/rekha/kits";
import { saveOutline } from "@/lib/rekha/store";
import { logOutlineRun, uploadOutline } from "@/lib/rekha/upload";
import { OutlineWorkerClient } from "@/lib/rekha/worker/client";
import { createClient } from "@/lib/supabase/client";
import { messages } from "@/messages/en";

import { LabelledSlider } from "./labelled-slider";

const classicKit = defaultKit();

const t = messages.outline;
type Phase = "loading" | "missing" | "ready" | "saving" | "error";

/**
 * Outline review: draws the Rekha outline on the device and re-renders live as the sliders move.
 * Nothing is sent anywhere until "Use this".
 */
export function OutlineReview({ artworkId }: { artworkId: string }) {
  const router = useRouter();
  const debug = useSearchParams().get("debug") === "1";
  const [phase, setPhase] = useState<Phase>("loading");
  const [svg, setSvg] = useState<string | null>(null);
  const [options, setOptions] = useState(classicKit.defaults);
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
      const a = rec.analysis;
      const prepareMs = await w.prepare({
        artworkId,
        kitSlug: classicKit.slug,
        landmarks: a.landmarks,
        image: { width: a.width, height: a.height },
        mask: decodeMask(a.mask),
        crop: rec.crop ?? a.suggestedCrop,
        photo: a.image,
      });
      const res = await w.render(artworkId, classicKit.defaults);
      if (cancelled || !res) return;
      firstMs.current = Math.round(performance.now() - started);
      setSvg(res.svg);
      setTiming({ prepare: prepareMs, render: res.ms, first: firstMs.current });
      setPhase("ready");
      trackEvent("outline_rendered", { ms: firstMs.current, device_class: currentDeviceClass() });
    })().catch(() => !cancelled && setPhase("error"));
    return () => {
      cancelled = true;
      w.terminate();
    };
  }, [artworkId]);

  const url = useMemo(
    () => (svg ? URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })) : null),
    [svg],
  );
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  async function change(next: typeof options, slider: "caricature" | "detail") {
    setOptions(next);
    if (!slidersUsed.current.has(slider)) {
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
        style: classicKit.slug,
        persona: "portrait",
        caricature: final.options.caricature,
        detail: final.options.detail,
      });
      try {
        await uploadOutline(createClient(), {
          artworkId,
          outline: final,
          durationMs: firstMs.current,
          deviceClass: currentDeviceClass(),
        });
        await saveOutline({
          artworkId,
          svg: final.svg,
          linePng: final.linePng,
          regionsRle: final.regionsRle,
          regionsJson: final.regionsJson,
          options: final.options,
          engineVersion: final.engineVersion,
          acceptedAt: Date.now(),
          uploaded: true,
        });
      } catch {
        setNotice(t.uploadFailed);
      }
      router.push(`/studio/${artworkId}`);
    } catch {
      setPhase("error");
    }
  }

  async function startAgain() {
    trackEvent("outline_restarted", {});
    void logOutlineRun(createClient(), {
      artworkId,
      outline: { engineVersion: "1.0.0", options },
      durationMs: firstMs.current,
      deviceClass: currentDeviceClass(),
      accepted: false,
    }).catch(() => {});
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
      <div
        className="relative aspect-[4/5] w-full overflow-hidden rounded-xl border bg-[#FBF7EF]"
        aria-busy={phase === "loading"}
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
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
      <div className="flex flex-col gap-3">
        <Button className="min-h-11" disabled={phase !== "ready"} onClick={() => void accept()}>
          {t.useThis}
        </Button>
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
