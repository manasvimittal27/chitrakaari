import { z } from "zod";

import { giftRateLimited } from "@/lib/gifts/guard";
import { loadGiftRecord } from "@/lib/gifts/public";
import { createAdminClient } from "@/lib/supabase/admin";
import { shareSlugSchema } from "@/lib/validation/gift";

const bodySchema = z
  .object({
    reason: z.enum(["not_for_me", "offensive", "privacy", "other"]),
    details: z.string().max(1000).optional(),
  })
  .strict();

/** Recipient's Report button. Stored for review; no account needed. */
export async function POST(request: Request, ctx: RouteContext<"/api/g/[slug]/report">) {
  const { slug } = await ctx.params;
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!shareSlugSchema.safeParse(slug).success || !body.success) {
    return Response.json({ ok: false }, { status: 400 });
  }
  const admin = createAdminClient();
  if (await giftRateLimited(admin, "giftReports"))
    return Response.json({ ok: false }, { status: 429 });
  const record = await loadGiftRecord(admin, slug);
  if (!record) return Response.json({ ok: false }, { status: 404 });
  const { error } = await admin.from("reports").insert({
    gift_id: record.id,
    reporter_id: null,
    reason: body.data.reason,
    details: body.data.details ?? null,
  });
  return Response.json({ ok: !error }, { status: error ? 500 : 200 });
}
