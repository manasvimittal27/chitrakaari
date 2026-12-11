import "server-only";

import { z } from "zod";

import { GIFT_CURRENCY, GIFT_PRICE_PAISE } from "./price";

/**
 * A thin, typed Razorpay REST client (Orders, order payments, refunds). No SDK: three calls with
 * Basic auth, every response checked with Zod. `baseUrl` is overridable so tests and e2e can point
 * it at a local fake.
 */

export const razorpayPaymentEntity = z.object({
  id: z.string(),
  entity: z.literal("payment").optional(),
  amount: z.number().int(),
  currency: z.string(),
  status: z.enum(["created", "authorized", "captured", "refunded", "failed"]),
  order_id: z.string().nullable().optional(),
  error_code: z.string().nullable().optional(),
  error_description: z.string().nullable().optional(),
});
export type RazorpayPayment = z.infer<typeof razorpayPaymentEntity>;

const orderSchema = z.object({
  id: z.string(),
  amount: z.number().int(),
  currency: z.string(),
  receipt: z.string().nullable().optional(),
  status: z.string(),
});
export type RazorpayOrder = z.infer<typeof orderSchema>;

const paymentsCollection = z.object({ items: z.array(razorpayPaymentEntity) });

const refundSchema = z.object({
  id: z.string(),
  payment_id: z.string(),
  amount: z.number().int(),
  status: z.string(),
});
export type RazorpayRefund = z.infer<typeof refundSchema>;

export interface RazorpayClient {
  createOrder(input: { giftId: string; userId: string }): Promise<RazorpayOrder>;
  fetchOrderPayments(orderId: string): Promise<RazorpayPayment[]>;
  refundPayment(paymentId: string, notes: Record<string, string>): Promise<RazorpayRefund>;
}

export class RazorpayApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "RazorpayApiError";
  }
}

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

export function createRazorpayClient(config: RazorpayConfig): RazorpayClient {
  const base = (config.baseUrl ?? RAZORPAY_API_BASE).replace(/\/$/, "");
  const doFetch = config.fetch ?? fetch;
  const auth = `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64")}`;

  async function call<T>(
    method: "GET" | "POST",
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ) {
    const res = await doFetch(`${base}${path}`, {
      method,
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs ?? 10_000),
      cache: "no-store",
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const err = z
        .object({
          error: z.object({ code: z.string().optional(), description: z.string().optional() }),
        })
        .safeParse(json);
      throw new RazorpayApiError(
        err.success
          ? (err.data.error.description ?? "Razorpay error")
          : `Razorpay HTTP ${res.status}`,
        res.status,
        err.success ? err.data.error.code : undefined,
      );
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new RazorpayApiError("Unexpected Razorpay response", res.status);
    return parsed.data;
  }

  return {
    async createOrder({ giftId, userId }) {
      // The amount ALWAYS comes from the server constant. There is no parameter for it.
      const order = await call("POST", "/orders", orderSchema, {
        amount: GIFT_PRICE_PAISE,
        currency: GIFT_CURRENCY,
        receipt: giftId,
        notes: { gift_id: giftId, user_id: userId },
      });
      if (order.amount !== GIFT_PRICE_PAISE || order.currency !== GIFT_CURRENCY) {
        throw new RazorpayApiError("Order amount mismatch", 500);
      }
      return order;
    },
    async fetchOrderPayments(orderId) {
      const res = await call(
        "GET",
        `/orders/${encodeURIComponent(orderId)}/payments`,
        paymentsCollection,
      );
      return res.items;
    },
    async refundPayment(paymentId, notes) {
      return call("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, refundSchema, {
        amount: GIFT_PRICE_PAISE,
        speed: "normal",
        notes,
      });
    },
  };
}
