"use client";

import { Camera, Check, ImageIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { type IntakeOutcome, runIntake } from "@/lib/rekha/intake/client";
import { ACCEPT_ATTRIBUTE } from "@/lib/rekha/intake/image";
import type { IntakeAnalysis, IntakeStage } from "@/lib/rekha/intake/protocol";
import { messages } from "@/messages/en";

import { StepSkeleton } from "./step-skeleton";

const t = messages.create.photo;

type State =
  | { kind: "idle" }
  | { kind: "working"; stage: IntakeStage; slow: boolean }
  | { kind: "rejected"; reason: Extract<IntakeOutcome, { ok: false }>["reason"] };

export function PhotoStep({
  onBack,
  onAnalysed,
}: {
  onBack: () => void;
  onAnalysed: (analysis: IntakeAnalysis) => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });

  async function handleFile(file: File | undefined, source: "camera" | "gallery") {
    if (!file) return;
    trackEvent("photo_selected", { source });
    setState({ kind: "working", stage: "decoding", slow: false });
    const outcome = await runIntake(file, {
      onStage: (stage) => setState((s) => (s.kind === "working" ? { ...s, stage } : s)),
      onSlow: ({ deviceClass }) => {
        trackEvent("intake_slow", { device_class: deviceClass });
        setState((s) => (s.kind === "working" ? { ...s, slow: true } : s));
      },
    });
    if (outcome.ok) {
      trackEvent("intake_completed", {
        ms: outcome.analysis.ms,
        device_class: outcome.deviceClass,
        delegate: outcome.analysis.delegate,
      });
      onAnalysed(outcome.analysis);
    } else {
      trackEvent("photo_rejected", { reason: outcome.reason });
      setState({ kind: "rejected", reason: outcome.reason });
    }
  }

  const inputs = (
    <>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="camera-input"
        onChange={(e) => {
          void handleFile(e.target.files?.[0], "camera");
          e.target.value = "";
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="gallery-input"
        onChange={(e) => {
          void handleFile(e.target.files?.[0], "gallery");
          e.target.value = "";
        }}
      />
    </>
  );

  if (state.kind === "working") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-3xl leading-tight">{t.reading}</h1>
        <StepSkeleton label={t.stages[state.stage]} />
        {state.slow ? (
          <p role="status" className="rounded-xl bg-secondary p-4 text-secondary-foreground">
            {t.slow}
          </p>
        ) : null}
      </div>
    );
  }

  if (state.kind === "rejected") {
    const r = messages.create.rejected[state.reason];
    return (
      <div className="flex flex-col gap-6">
        <div
          role="alert"
          data-testid="intake-rejected"
          className="flex flex-col gap-2 rounded-2xl bg-secondary p-5"
        >
          <h1 className="font-display text-2xl leading-tight text-secondary-foreground">
            {r.title}
          </h1>
          <p className="text-secondary-foreground">{r.fix}</p>
        </div>
        {inputs}
        <Button size="lg" className="w-full" onClick={() => galleryRef.current?.click()}>
          <ImageIcon aria-hidden="true" />
          {t.tryAnother}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() => cameraRef.current?.click()}
        >
          <Camera aria-hidden="true" />
          {t.camera}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl leading-tight">{t.heading}</h1>
        <p className="text-muted-foreground">{t.lead}</p>
      </div>

      <section
        aria-labelledby="photo-guide"
        className="rounded-2xl border bg-card p-4"
        data-testid="photo-guide"
      >
        <h2 id="photo-guide" className="font-medium">
          {t.guide.title}
        </h2>
        <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
          {t.guide.items.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="rounded-2xl bg-secondary p-4 text-secondary-foreground">{t.privacy}</p>

      {inputs}
      <div className="flex flex-col gap-3">
        <Button size="lg" className="w-full" onClick={() => galleryRef.current?.click()}>
          <ImageIcon aria-hidden="true" />
          {t.gallery}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() => cameraRef.current?.click()}
        >
          <Camera aria-hidden="true" />
          {t.camera}
        </Button>
        <p className="text-center text-sm text-muted-foreground">{t.formats}</p>
      </div>

      <Button variant="ghost" className="self-start" onClick={onBack}>
        {messages.create.back}
      </Button>
    </div>
  );
}
