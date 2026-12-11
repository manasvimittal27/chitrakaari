import { z } from "zod";

/**
 * The parts of a Razorpay webhook body we act on. Everything else is kept verbatim in
 * webhook_events.payload. Unknown events parse fine and are recorded as "ignored".
 */
const paymentEntity = z.object({
  id: z.string().max(64),
  amount: z.number().int(),
  currency: z.string().max(8),
  status: z.string().max(32).optional(),
  order_id: z.string().max(64).nullable().optional(),
  error_code: z.string().max(100).nullable().optional(),
  error_description: z.string().max(500).nullable().optional(),
});

const orderEntity = z.object({
  id: z.string().max(64),
  amount: z.number().int().optional(),
  amount_paid: z.number().int().optional(),
  currency: z.string().max(8).optional(),
});

const refundEntity = z.object({
  id: z.string().max(64),
  payment_id: z.string().max(64),
  amount: z.number().int().optional(),
});

const webhookBody = z.object({
  event: z.string().min(1).max(64),
  payload: z
    .object({
      payment: z.object({ entity: paymentEntity }).optional(),
      order: z.object({ entity: orderEntity }).optional(),
      refund: z.object({ entity: refundEntity }).optional(),
    })
    .default({}),
});

export const HANDLED_EVENTS = [
  "payment.captured",
  "order.paid",
  "payment.failed",
  "payment.authorized",
  "refund.processed",
] as const;

export interface NormalizedPaymentEvent {
  eventType: string;
  orderId: string | null;
  paymentId: string | null;
  amount: number | null;
  currency: string | null;
  errorCode: string | null;
  errorReason: string | null;
  refundId: string | null;
}

/** Parses a verified webhook body. Returns null if it is not a Razorpay event shape at all. */
export function normalizeWebhookEvent(body: unknown): NormalizedPaymentEvent | null {
  const parsed = webhookBody.safeParse(body);
  if (!parsed.success) return null;
  const { event, payload } = parsed.data;
  const payment = payload.payment?.entity;
  const order = payload.order?.entity;
  const refund = payload.refund?.entity;
  return {
    eventType: event,
    orderId: payment?.order_id ?? order?.id ?? null,
    paymentId: payment?.id ?? refund?.payment_id ?? null,
    // The payment entity is authoritative for amount and currency.
    amount: payment?.amount ?? order?.amount_paid ?? null,
    currency: payment?.currency ?? order?.currency ?? null,
    errorCode: payment?.error_code ?? null,
    errorReason: payment?.error_description ?? null,
    refundId: refund?.id ?? null,
  };
}
