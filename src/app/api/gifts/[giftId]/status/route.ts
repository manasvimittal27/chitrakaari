import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

/** The sender's own gift status, polled while "Confirming…". RLS makes other gifts not found. */
export async function GET(_request: Request, ctx: RouteContext<"/api/gifts/[giftId]/status">) {
  const { giftId } = await ctx.params;
  if (!z.uuid().safeParse(giftId).success)
    return Response.json({ error: "not found" }, { status: 404 });

  const supabase = await createClient();
  const { data } = await supabase
    .from("gifts")
    .select("status, share_slug, payments(status, failure_reason, created_at)")
    .eq("id", giftId)
    .order("created_at", { referencedTable: "payments", ascending: false })
    .maybeSingle();
  if (!data) return Response.json({ error: "not found" }, { status: 404 });

  const live = data.status === "paid" || data.status === "sent" || data.status === "opened";
  const latest = data.payments[0];
  return Response.json(
    {
      status: data.status,
      paymentStatus: latest?.status ?? null,
      shareSlug: live ? data.share_slug : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
