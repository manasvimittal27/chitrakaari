"use client";

import { useEffect, useRef, useState } from "react";

import { startPayment } from "@/app/(app)/send/actions";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { openCheckout } from "@/lib/payments/checkout-client";
import { SITE } from "@/lib/site";
import { messages } from "@/messages/en";

import { Notice } from "./field";

const t = messages.send.pay;
const BRAND = "#a33a22";
const POLL_MS = 2000;
const POLL_FOR_MS = 60_000;

type Phase =
  | "idle"
  | "checking"
  | "opening"
  | "confirming"
  | "still_confirming"
  | "failed"
  | "dismissed"
  | "blocked"
  | "unavailable"
  | "error";

/**
 * Safety check → createOrder (server, idempotent) → Razorpay Checkout → /api/payments/verify
 * (signature only) → "Confirming…" while polling the gift status. Only the webhook (or
 * reconciliation) turns the gift paid; this page just waits to see it.
 */
export function PayStep({
  giftId,
  recipientName,
  priceLabel,
  testMode,
  onEdit,
  onPaid,
  onNeedsAccount,
  initiallyAwaiting,
}: {
  giftId: string;
  recipientName: string;
  priceLabel: string;
  testMode: boolean;
  onEdit: () => void;
  onPaid: (shareSlug: string) => void;
  onNeedsAccount: () => void;
  initiallyAwaiting: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const pollStop = useRef<(() => void) | null>(null);

  useEffect(() => () => pollStop.current?.(), []);

  // Returning to an awaiting gift (e.g. after a reload mid-payment): check quietly once.
  useEffect(() => {
    if (!initiallyAwaiting) return;
    void fetchStatus().then((s) => {
      if (s?.shareSlug) onPaid(s.shareSlug);
    });
  }, [initiallyAwaiting]); // eslint-disable-line react-hooks/exhaustive-deps

  async function fetchStatus(): Promise<{ status: string; shareSlug: string | null } | null> {
    const res = await fetch(`/api/gifts/${giftId}/status`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return null;
    return (await res.json()) as { status: string; shareSlug: string | null };
  }

  function pollUntilPaid() {
    const started = Date.now();
    let stopped = false;
    pollStop.current = () => {
      stopped = true;
    };
    const tick = async () => {
      if (stopped) return;
      const s = await fetchStatus();
      if (s?.shareSlug) {
        onPaid(s.shareSlug);
        return;
      }
      if (Date.now() - started > POLL_FOR_MS) setPhase("still_confirming");
      // Keep checking slowly after the first minute (reconciliation may land later).
      setTimeout(() => void tick(), Date.now() - started > POLL_FOR_MS ? 15_000 : POLL_MS);
    };
    void tick();
  }

  async function pay() {
    setPhase("checking");
    const check = await fetch(`/api/gifts/${giftId}/safety-check`, { method: "POST" }).catch(
      () => null,
    );
    if (!check?.ok) {
      setPhase(check?.status === 503 ? "unavailable" : "error");
      return;
    }
    const { verdict } = (await check.json()) as { verdict: "allow" | "block" };
    if (verdict === "block") {
      setPhase("blocked");
      return;
    }

    setPhase("opening");
    const order = await startPayment(giftId);
    if (!order.ok) {
      if (order.error === "link_account") return onNeedsAccount();
      if (order.error === "already_paid") {
        setPhase("confirming");
        return pollUntilPaid();
      }
      setPhase(
        order.error === "safety_blocked"
          ? "blocked"
          : order.error === "unavailable"
            ? "unavailable"
            : "error",
      );
      return;
    }

    trackEvent("payment_checkout_opened", {});
    let outcome;
    try {
      outcome = await openCheckout({
        keyId: order.keyId,
        orderId: order.orderId,
        prefill: order.prefill,
        brandColor: BRAND,
        description: t.to(recipientName),
      });
    } catch {
      setPhase("error");
      return;
    }

    if (outcome.kind === "dismissed") {
      trackEvent("payment_dismissed", {});
      setPhase("dismissed");
      return;
    }
    if (outcome.kind === "failed") {
      setPhase("failed");
      return;
    }

    // Optimistic only: signature check, no state change on the server.
    setPhase("confirming");
    trackEvent("payment_confirming", {});
    await fetch("/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(outcome.response),
    }).catch(() => null);
    pollUntilPaid();
  }

  const busy = phase === "checking" || phase === "opening" || phase === "confirming";
  const retryable =
    phase === "failed" || phase === "dismissed" || phase === "error" || phase === "unavailable";

  return (
    <section className="flex flex-col gap-4" aria-labelledby="pay-heading" aria-busy={busy}>
      <h2 id="pay-heading" className="font-display text-2xl">
        {t.heading}
      </h2>
      <p className="text-lg">{t.to(recipientName)}</p>
      <div className="rounded-xl border border-border bg-card px-4 py-3">
        <p className="text-xl font-medium">{t.price(priceLabel)}</p>
        <p className="text-sm text-muted-foreground">{t.priceHint}</p>
        {testMode ? <p className="mt-1 text-sm text-muted-foreground">{t.testMode}</p> : null}
      </div>

      {phase === "checking" ? <Notice>{t.checking}</Notice> : null}
      {phase === "opening" ? <Notice>{t.opening}</Notice> : null}
      {phase === "confirming" ? <Notice>{t.confirming}</Notice> : null}
      {phase === "still_confirming" ? <Notice>{t.stillConfirming}</Notice> : null}
      {phase === "failed" ? <Notice tone="error">{t.failed}</Notice> : null}
      {phase === "dismissed" ? <Notice>{t.dismissed}</Notice> : null}
      {phase === "blocked" ? <Notice tone="error">{t.blocked}</Notice> : null}
      {phase === "unavailable" ? <Notice tone="error">{t.unavailable}</Notice> : null}
      {phase === "error" ? <Notice tone="error">{t.error}</Notice> : null}

      {phase !== "confirming" && phase !== "still_confirming" && phase !== "blocked" ? (
        <Button
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={() => void pay()}
          data-testid="pay"
        >
          {retryable ? t.retry : t.pay(priceLabel)}
        </Button>
      ) : null}
      {phase === "idle" || retryable || phase === "blocked" ? (
        <Button variant="ghost" onClick={onEdit}>
          {t.edit}
        </Button>
      ) : null}

      {retryable || phase === "still_confirming" || phase === "blocked" ? (
        <p className="text-sm text-muted-foreground">
          {t.support}{" "}
          <a
            className="underline"
            href={`mailto:${SITE.contactEmail}?subject=${encodeURIComponent(`Gift ${giftId}`)}`}
          >
            {t.supportLink}
          </a>
          {" · "}
          <span>{t.giftId(giftId)}</span>
        </p>
      ) : null}
    </section>
  );
}
