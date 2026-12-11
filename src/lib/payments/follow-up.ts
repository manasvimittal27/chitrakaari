import "server-only";

import { recordEvent } from "@/lib/analytics/server-events";
import { ensureGiftOgImage } from "@/lib/gifts/og";
import type { AdminClient } from "@/lib/supabase/admin";
import { createWhatsAppCloudSender } from "@/lib/whatsapp/cloud";

import type { RazorpayClient } from "./razorpay";
import type { ApplyOutcome, PaymentEventInput } from "./types";

/**
 * Slow work after an event is recorded (runs in next/server `after()`, never before the 200):
 *  - paid: warm the OG image, server analytics, WhatsApp receipt stub;
 *  - duplicate_capture: a second order paid for an already-paid gift → full refund of that one;
 *  - failed: analytics.
 * Never throws: the event is already committed and a retry would be a no-op anyway.
 */
export async function runPaymentFollowUp(
  deps: { admin: AdminClient; razorpay: RazorpayClient | null },
  event: PaymentEventInput,
  outcome: ApplyOutcome,
): Promise<void> {
  const { admin, razorpay } = deps;
  try {
    if (!event.orderId) return;
    const { data: payment } = await admin
      .from("payments")
      .select("gift_id, user_id, gifts(share_slug)")
      .eq("provider_order_id", event.orderId)
      .maybeSingle<{
        gift_id: string | null;
        user_id: string | null;
        gifts: { share_slug: string | null } | null;
      }>();

    if (outcome === "paid") {
      await recordEvent(admin, {
        name: "payment_succeeded",
        userId: payment?.user_id ?? null,
        props: { source: event.source },
      });
      const slug = payment?.gifts?.share_slug;
      if (slug) await ensureGiftOgImage(admin, slug);
      if (payment?.user_id) {
        await createWhatsAppCloudSender(admin).notifySender({
          userId: payment.user_id,
          kind: "payment_receipt",
        });
      }
    } else if (outcome === "duplicate_capture" && event.paymentId && razorpay) {
      console.error(JSON.stringify({ event: "payment.duplicate_capture", order: event.orderId }));
      await razorpay.refundPayment(event.paymentId, {
        gift_id: payment?.gift_id ?? "",
        reason: "duplicate_payment",
      });
    } else if (outcome === "failed") {
      await recordEvent(admin, {
        name: "payment_failed",
        userId: payment?.user_id ?? null,
        props: { code: event.errorCode?.slice(0, 64) ?? null },
      });
    } else if (outcome === "amount_mismatch" || outcome === "unknown_order") {
      console.error(JSON.stringify({ event: `payment.${outcome}`, order: event.orderId }));
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "payment.follow_up_failed",
        outcome,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}
