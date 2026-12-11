"use client";

import { useId, useState } from "react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { createClient } from "@/lib/supabase/client";
import { confirmEmailLink, linkGoogle, startEmailLink } from "@/lib/supabase/link-identity";
import { messages } from "@/messages/en";

import { inputClass, Notice } from "./field";

const t = messages.send.account;

/**
 * Upgrades the anonymous account before payment (same user id, so the painting, gift and payment
 * stay theirs): Google via linkIdentity, or email + 6-digit code.
 */
export function AccountStep({ returnTo, onLinked }: { returnTo: string; onLinked: () => void }) {
  const emailId = useId();
  const codeId = useId();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function google() {
    setBusy(true);
    setError(null);
    const { error: err } = await linkGoogle(createClient(), returnTo);
    if (err) {
      setBusy(false);
      setError(err.message.toLowerCase().includes("already") ? t.errors.taken : t.errors.failed);
    }
    // Success navigates away to Google and back to /auth/callback → returnTo.
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (!z.email().safeParse(email.trim()).success) {
      setError(t.errors.email);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await startEmailLink(createClient(), email);
      if (err) {
        setError(/already|registered|exists/i.test(err.message) ? t.errors.taken : t.errors.failed);
      } else {
        setStage("code");
      }
    } catch {
      setError(t.errors.failed);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError(t.errors.code);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await confirmEmailLink(createClient(), email, code);
      if (err) {
        setError(t.errors.code);
      } else {
        trackEvent("account_linked", { method: "email" });
        onLinked();
      }
    } catch {
      setError(t.errors.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="account-heading">
      <h2 id="account-heading" className="font-display text-2xl">
        {t.heading}
      </h2>
      <p className="text-muted-foreground">{t.why}</p>

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        disabled={busy}
        onClick={() => void google()}
      >
        {t.google}
      </Button>

      {stage === "email" ? (
        <form className="flex flex-col gap-2" onSubmit={(e) => void sendCode(e)} noValidate>
          <label htmlFor={emailId} className="font-medium">
            {t.emailLabel}
          </label>
          <input
            id={emailId}
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t.emailPlaceholder}
            className={inputClass}
            data-testid="link-email"
          />
          <Button type="submit" size="lg" disabled={busy} className="w-full">
            {busy ? t.working : t.sendCode}
          </Button>
        </form>
      ) : (
        <form className="flex flex-col gap-2" onSubmit={(e) => void verify(e)} noValidate>
          <label htmlFor={codeId} className="font-medium">
            {t.codeLabel}
          </label>
          <p className="text-sm text-muted-foreground">{t.codeHint(email)}</p>
          <input
            id={codeId}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className={`${inputClass} tracking-[0.4em]`}
            data-testid="link-code"
          />
          <Button type="submit" size="lg" disabled={busy} className="w-full">
            {busy ? t.working : t.verify}
          </Button>
          <Button type="button" variant="link" onClick={() => setStage("email")}>
            {t.changeEmail}
          </Button>
        </form>
      )}

      {error ? <Notice tone="error">{error}</Notice> : null}
    </section>
  );
}
