"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import type { IntakeRecord } from "@/lib/rekha/intake/store";
import { messages } from "@/messages/en";

const t = messages.create.consent;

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
  const { permission, adult } = record.consent;
  const both = permission && adult;

  function submit() {
    if (!both) {
      setError(t.required);
      return;
    }
    if (!record.analysis || !record.subject) return;
    setError(null);
    trackEvent("consent_given", {});
    // Nothing is sent: the consent stays with the photo on this phone and is recorded on the
    // server only if the painting is sent as a gift (src/lib/send/prepare.ts).
    onSubmitted(record.artworkId);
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

      <Button type="submit" size="lg" className="w-full" disabled={!both}>
        {t.submit}
      </Button>
      <Button type="button" variant="ghost" className="self-start" onClick={onBack}>
        {messages.create.back}
      </Button>
    </form>
  );
}
