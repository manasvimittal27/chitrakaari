"use client";

import { useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import type { IntakeRecord } from "@/lib/rekha/intake/store";
import { CONSENT_VERSION, type CreateArtworkDraftInput } from "@/lib/validation/intake";
import { messages } from "@/messages/en";

import { createArtworkDraft } from "../actions";

const t = messages.create.consent;

/** Build the metadata-only draft. Nothing here can carry pixels. */
export function draftPayload(record: IntakeRecord): CreateArtworkDraftInput | null {
  const a = record.analysis;
  if (!a || !record.subject) return null;
  return {
    artworkId: record.artworkId,
    subjectName: record.subject.name,
    relationship: record.subject.relationship,
    photo: {
      width: a.width,
      height: a.height,
      faceBox: {
        x: round4(a.faceBox.x),
        y: round4(a.faceBox.y),
        w: round4(a.faceBox.w),
        h: round4(a.faceBox.h),
      },
      quality: { ...a.quality, faceCount: 1 },
    },
    consent: { permission: true, adult: true, version: CONSENT_VERSION },
  };
}

function round4(n: number) {
  return Math.round(n * 10000) / 10000;
}

export function ConsentStep({
  record,
  onBack,
  onConsentChange,
  onSubmitted,
}: {
  record: IntakeRecord;
  onBack: () => void;
  onConsentChange: (consent: IntakeRecord["consent"]) => void;
  onSubmitted: (artworkId: string) => void;
}) {
  const permissionId = useId();
  const adultId = useId();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { permission, adult } = record.consent;
  const both = permission && adult;

  function submit() {
    if (!both) {
      setError(t.required);
      return;
    }
    const payload = draftPayload(record);
    if (!payload) return;
    setError(null);
    trackEvent("consent_given", {});
    startTransition(async () => {
      const res = await createArtworkDraft(payload).catch(() => null);
      if (res?.ok) onSubmitted(res.artworkId);
      else setError(res?.error === "rate_limited" ? t.rateLimited : t.failed);
    });
  }

  const box =
    "mt-0.5 size-6 shrink-0 accent-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";
  const row =
    "flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-4";

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h1 className="font-display text-3xl leading-tight">{t.heading}</h1>

      <label htmlFor={permissionId} className={row}>
        <input
          id={permissionId}
          type="checkbox"
          required
          className={box}
          checked={permission}
          onChange={(e) => onConsentChange({ permission: e.target.checked, adult })}
        />
        <span>{t.permission}</span>
      </label>
      <label htmlFor={adultId} className={row}>
        <input
          id={adultId}
          type="checkbox"
          required
          className={box}
          checked={adult}
          onChange={(e) => onConsentChange({ permission, adult: e.target.checked })}
        />
        <span>{t.adult}</span>
      </label>

      <p className="rounded-2xl bg-secondary p-4 text-secondary-foreground">{t.privacy}</p>

      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" className="w-full" disabled={!both || pending}>
        {pending ? t.submitting : t.submit}
      </Button>
      <Button type="button" variant="ghost" className="self-start" onClick={onBack}>
        {messages.create.back}
      </Button>
    </form>
  );
}
