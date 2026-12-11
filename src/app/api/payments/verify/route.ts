import { z } from "zod";

import { getPaymentsConfig } from "@/lib/payments/config";
import { razorpayOrderId, razorpayPaymentId, razorpaySignature } from "@/lib/payments/ids";
import { verifyCheckoutSignature } from "@/lib/payments/signature";
import { createClient } from "@/lib/supabase/server";

// Node.js runtime (the default; segment `runtime` config is not allowed with Cache Components).

const bodySchema = z
  .object({
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    razorpay_signature: razorpaySignature,
  })
  .strict();

/**
 * Checkout success handler → optimistic "Confirming…" only. This checks the checkout signature
 * and that the order is the caller's, and CHANGES NOTHING. The gift becomes paid only through the
 * webhook (or reconciliation against the Razorpay API).
 */
export async function POST(request: Request) {
  const config = getPaymentsConfig();
  if (!config) return Response.json({ signatureValid: false }, { status: 503 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ signatureValid: false }, { status: 400 });

  const supabase = await createClient();
  // RLS: only the caller's own payment rows are visible, so another user's order is "not found".
  const { data: payment } = await supabase
    .from("payments")
    .select("gift_id")
    .eq("provider_order_id", parsed.data.razorpay_order_id)
    .maybeSingle();
  if (!payment) return Response.json({ signatureValid: false }, { status: 404 });

  const signatureValid = verifyCheckoutSignature(
    parsed.data.razorpay_order_id,
    parsed.data.razorpay_payment_id,
    parsed.data.razorpay_signature,
    config.keySecret,
  );
  return Response.json(
    { signatureValid, giftId: payment.gift_id },
    { status: signatureValid ? 200 : 400 },
  );
}
