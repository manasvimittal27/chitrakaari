"use server";

import { z } from "zod";

import { audit } from "@/lib/kits/server";
import { requireAdmin } from "@/lib/likeness/guard";
import { getPaymentsConfig, getRazorpayClient } from "@/lib/payments/config";
import { createAdminClient } from "@/lib/supabase/admin";

const inputSchema = z
  .object({ giftId: z.uuid(), reason: z.string().trim().min(3).max(200) })
  .strict();

export type RefundResult =
  { ok: true } | { ok: false; error: "forbidden" | "invalid" | "not_refundable" | "failed" };

/**
 * Admin-only full refund through the Razorpay refunds API. Nothing changes in our database here:
 * the `refund.processed` webhook marks the payment refunded and withdraws the gift.
 */
export async function refundGift(input: unknown): Promise<RefundResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "forbidden" };
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const config = getPaymentsConfig();
  if (!config) return { ok: false, error: "failed" };

  const db = createAdminClient();
  const { data: payment } = await db
    .from("payments")
    .select("provider_payment_id, status")
    .eq("gift_id", parsed.data.giftId)
    .eq("status", "captured")
    .limit(1)
    .maybeSingle();
  if (!payment?.provider_payment_id) return { ok: false, error: "not_refundable" };

  try {
    await getRazorpayClient(config).refundPayment(payment.provider_payment_id, {
      gift_id: parsed.data.giftId,
      reason: parsed.data.reason,
      by: admin.id,
    });
    console.info(JSON.stringify({ event: "admin.refund_requested", gift: parsed.data.giftId }));
    await audit(admin.id, "payment.refund", "payment", parsed.data.giftId, {
      reason: parsed.data.reason,
    });
    return { ok: true };
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "admin.refund_failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return { ok: false, error: "failed" };
  }
}
