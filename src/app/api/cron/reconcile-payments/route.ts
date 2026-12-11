import { after, connection } from "next/server";

import { isAuthorizedCronRequest } from "@/lib/cron/auth";
import { serverEnv } from "@/lib/env/server";
import { getPaymentsConfig, getRazorpayClient } from "@/lib/payments/config";
import { runPaymentFollowUp } from "@/lib/payments/follow-up";
import { reconcilePayments } from "@/lib/payments/reconcile";
import { createApplyPaymentEvent, listOpenOrders } from "@/lib/payments/store";
import type { ApplyPaymentEvent } from "@/lib/payments/types";
import { createAdminClient } from "@/lib/supabase/admin";

// Node.js runtime (the default; segment `runtime` config is not allowed with Cache Components).
export const maxDuration = 60;

/**
 * Every 15 minutes (Supabase pg_cron → pg_net, see the phase 4 migration): orders still open
 * after 10 minutes are checked against the Razorpay API, covering missed webhooks.
 */
export async function GET(request: Request) {
  await connection();
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), serverEnv.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const config = getPaymentsConfig();
  if (!config) return Response.json({ ok: true, skipped: "payments not configured" });

  const admin = createAdminClient();
  const razorpay = getRazorpayClient(config);
  const baseApply = createApplyPaymentEvent(admin);
  const apply: ApplyPaymentEvent = async (event) => {
    const outcome = await baseApply(event);
    if (outcome !== "duplicate")
      after(() => runPaymentFollowUp({ admin, razorpay }, event, outcome));
    return outcome;
  };

  const startedAt = Date.now();
  try {
    const summary = await reconcilePayments({
      listOpenOrders: (older, newer, limit) => listOpenOrders(admin, older, newer, limit),
      razorpay,
      apply,
    });
    console.info(
      JSON.stringify({
        event: "cron.reconcile_payments",
        ok: true,
        ms: Date.now() - startedAt,
        ...summary,
      }),
    );
    return Response.json({ ok: true, ...summary });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "cron.reconcile_payments",
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return Response.json({ ok: false }, { status: 500 });
  }
}
