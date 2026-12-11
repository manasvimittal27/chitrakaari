import type { NormalizedPaymentEvent } from "./webhook-event";

/** Outcomes returned by public.apply_payment_event(). */
export type ApplyOutcome =
  | "paid"
  | "duplicate"
  | "already_applied"
  | "duplicate_capture"
  | "amount_mismatch"
  | "stale"
  | "authorized"
  | "failed"
  | "refunded"
  | "unknown_order"
  | "captured_no_gift"
  | "ignored";

export interface PaymentEventInput extends NormalizedPaymentEvent {
  eventId: string;
  source: "webhook" | "reconcile";
  payload: unknown;
}

export type ApplyPaymentEvent = (input: PaymentEventInput) => Promise<ApplyOutcome>;
