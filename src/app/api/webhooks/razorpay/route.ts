import { after } from "next/server";

import { getPaymentsConfig, getRazorpayClient } from "@/lib/payments/config";
import { runPaymentFollowUp } from "@/lib/payments/follow-up";
import { createApplyPaymentEvent } from "@/lib/payments/store";
import { handleRazorpayWebhook } from "@/lib/payments/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

// Node.js runtime (the default; segment `runtime` config is not allowed with Cache Components).
export const maxDuration = 30;

/**
 * Razorpay webhook: THE source of truth for payment. Verifies the signature over the raw body,
 * dedupes by x-razorpay-event-id and applies the state change in one transaction, then answers
 * 200 straight away. OG image, analytics and refunds of duplicates run after the response.
 */
export async function POST(request: Request) {
  const config = getPaymentsConfig();
  if (!config)
    return Response.json({ ok: false, error: "payments not configured" }, { status: 503 });

  const rawBody = await request.text(); // raw bytes as sent; never request.json() first
  if (rawBody.length > 256 * 1024)
    return Response.json({ ok: false, error: "too large" }, { status: 413 });

  const admin = createAdminClient();
  const result = await handleRazorpayWebhook(
    {
      rawBody,
      signature: request.headers.get("x-razorpay-signature"),
      eventId: request.headers.get("x-razorpay-event-id"),
    },
    { webhookSecret: config.webhookSecret, apply: createApplyPaymentEvent(admin) },
  );

  console.info(
    JSON.stringify({
      event: "webhook.razorpay",
      status: result.status,
      outcome: result.status === 200 ? result.body.outcome : result.body.error,
      type: result.status === 200 ? result.event?.eventType : undefined,
    }),
  );

  if (result.status === 200 && result.event) {
    const event = result.event;
    const outcome = result.body.outcome;
    if (outcome !== "unparsed" && outcome !== "duplicate") {
      after(() =>
        runPaymentFollowUp({ admin, razorpay: getRazorpayClient(config) }, event, outcome),
      );
    }
  }
  return Response.json(result.body, { status: result.status });
}
