import "server-only";

import { z } from "zod";

import { verifyWebhookSignature } from "./signature";
import type { ApplyOutcome, ApplyPaymentEvent, PaymentEventInput } from "./types";
import { normalizeWebhookEvent } from "./webhook-event";

const eventIdSchema = z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/);

export interface WebhookRequest {
  rawBody: string;
  signature: string | null;
  eventId: string | null;
}

export interface WebhookDeps {
  webhookSecret: string;
  apply: ApplyPaymentEvent;
}

export type WebhookResult =
  | { status: 400 | 401; body: { ok: false; error: string } }
  | { status: 500; body: { ok: false; error: string } }
  | {
      status: 200;
      body: { ok: true; outcome: ApplyOutcome | "unparsed" };
      event?: PaymentEventInput;
    };

/**
 * Razorpay webhook core, framework-free so it is unit-testable:
 *  1. verify X-Razorpay-Signature over the RAW body (constant time) before parsing anything;
 *  2. require x-razorpay-event-id (the dedupe key);
 *  3. record + apply the event in ONE database transaction (apply_payment_event): a repeat id is
 *     a no-op, and a failure commits nothing so Razorpay's retry is processed normally.
 * The caller returns the status at once and runs slow follow-ups (OG image, analytics) after.
 */
export async function handleRazorpayWebhook(
  req: WebhookRequest,
  deps: WebhookDeps,
): Promise<WebhookResult> {
  if (!verifyWebhookSignature(req.rawBody, req.signature, deps.webhookSecret)) {
    return { status: 401, body: { ok: false, error: "invalid signature" } };
  }
  const eventId = eventIdSchema.safeParse(req.eventId);
  if (!eventId.success) return { status: 400, body: { ok: false, error: "missing event id" } };

  let json: unknown;
  try {
    json = JSON.parse(req.rawBody);
  } catch {
    return { status: 400, body: { ok: false, error: "invalid json" } };
  }
  const normalized = normalizeWebhookEvent(json);
  if (!normalized) {
    // Signed by Razorpay but not an event shape we know: acknowledge so it is not retried forever.
    return { status: 200, body: { ok: true, outcome: "unparsed" } };
  }
  if (!normalized.orderId && !normalized.paymentId) {
    return { status: 200, body: { ok: true, outcome: "ignored" } };
  }

  const event: PaymentEventInput = {
    ...normalized,
    eventId: eventId.data,
    source: "webhook",
    payload: json,
  };
  try {
    const outcome = await deps.apply(event);
    return { status: 200, body: { ok: true, outcome }, event };
  } catch {
    return { status: 500, body: { ok: false, error: "apply failed" } };
  }
}
