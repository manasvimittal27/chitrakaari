import "server-only";

import { GIFT_CURRENCY, GIFT_PRICE_PAISE } from "./price";
import type { RazorpayClient } from "./razorpay";
import type { ApplyOutcome, ApplyPaymentEvent } from "./types";

export interface ReconcileDeps {
  /** Orders still created/failed/authorized, older than `olderThan`, newer than `newerThan`. */
  listOpenOrders(olderThan: Date, newerThan: Date, limit: number): Promise<string[]>;
  razorpay: RazorpayClient;
  apply: ApplyPaymentEvent;
  now?: () => Date;
}

export interface ReconcileSummary {
  checked: number;
  paid: number;
  outcomes: Partial<Record<ApplyOutcome, number>>;
  errors: number;
}

/**
 * Covers missed webhooks: asks Razorpay for the payments of every order that is still open after
 * 10 minutes and applies a captured one through the same apply_payment_event() the webhook uses.
 * Event ids are deterministic (`reconcile:{payment}:captured`), so reruns and a late real
 * webhook are no-ops.
 */
export async function reconcilePayments(
  deps: ReconcileDeps,
  opts: { minAgeMinutes?: number; maxAgeDays?: number; limit?: number } = {},
): Promise<ReconcileSummary> {
  const now = (deps.now ?? (() => new Date()))();
  const olderThan = new Date(now.getTime() - (opts.minAgeMinutes ?? 10) * 60_000);
  const newerThan = new Date(now.getTime() - (opts.maxAgeDays ?? 7) * 86_400_000);
  const orders = await deps.listOpenOrders(olderThan, newerThan, opts.limit ?? 100);

  const summary: ReconcileSummary = { checked: 0, paid: 0, outcomes: {}, errors: 0 };
  for (const orderId of orders) {
    summary.checked++;
    try {
      const payments = await deps.razorpay.fetchOrderPayments(orderId);
      const captured = payments.find(
        (p) =>
          p.status === "captured" && p.amount === GIFT_PRICE_PAISE && p.currency === GIFT_CURRENCY,
      );
      const failed = payments.find((p) => p.status === "failed");
      const pick = captured ?? failed;
      if (!pick) continue;
      const eventType = captured ? "payment.captured" : "payment.failed";
      const outcome = await deps.apply({
        eventId: `reconcile:${pick.id}:${captured ? "captured" : "failed"}`,
        eventType,
        source: "reconcile",
        orderId,
        paymentId: pick.id,
        amount: pick.amount,
        currency: pick.currency,
        errorCode: pick.error_code ?? null,
        errorReason: pick.error_description ?? null,
        refundId: null,
        payload: { reconciled: true, payment: pick },
      });
      summary.outcomes[outcome] = (summary.outcomes[outcome] ?? 0) + 1;
      if (outcome === "paid") summary.paid++;
    } catch {
      summary.errors++;
    }
  }
  return summary;
}
