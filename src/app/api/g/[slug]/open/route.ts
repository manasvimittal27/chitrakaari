import { headers } from "next/headers";

import { recordEvent } from "@/lib/analytics/server-events";
import { giftRateLimited } from "@/lib/gifts/guard";
import { shouldCountOpen } from "@/lib/gifts/open-filter";
import { isLive, loadGiftRecord } from "@/lib/gifts/public";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPrefetch } from "@/lib/supabase/session-policy";
import { createClient } from "@/lib/supabase/server";
import { createWhatsAppCloudSender } from "@/lib/whatsapp/cloud";
import { shareSlugSchema } from "@/lib/validation/gift";

/**
 * Counts a real open: sent by the page's script after it mounts (crawlers rarely run it), and
 * filtered again here: link-preview bots, prefetches and the sender's own visits are ignored,
 * and one viewer (hashed IP) counts at most once per 30 minutes per gift.
 */
export async function POST(_request: Request, ctx: RouteContext<"/api/g/[slug]/open">) {
  const { slug } = await ctx.params;
  if (!shareSlugSchema.safeParse(slug).success)
    return Response.json({ counted: false }, { status: 404 });

  const h = await headers();
  const admin = createAdminClient();
  const record = await loadGiftRecord(admin, slug);
  if (!record || !isLive(record)) return Response.json({ counted: false }, { status: 404 });

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const isSender = claims?.claims?.sub === record.senderId;

  if (!shouldCountOpen({ userAgent: h.get("user-agent"), isPrefetch: isPrefetch(h), isSender })) {
    return Response.json({ counted: false });
  }
  if (await giftRateLimited(admin, "giftOpenCount", `:${record.id}`))
    return Response.json({ counted: false });

  const { data: counted } = await admin.rpc("record_gift_open", { p_slug: slug });
  if (counted) {
    const first = record.status !== "opened";
    await recordEvent(admin, { name: "gift_opened", userId: null, props: { first } });
    if (first)
      await createWhatsAppCloudSender(admin).notifySender({
        userId: record.senderId,
        kind: "gift_opened",
      });
  }
  return Response.json({ counted: !!counted });
}
