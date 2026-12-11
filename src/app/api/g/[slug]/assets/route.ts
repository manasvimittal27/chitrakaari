import { giftRateLimited } from "@/lib/gifts/guard";
import { getPublicGift } from "@/lib/gifts/public";
import { createAdminClient } from "@/lib/supabase/admin";
import { shareSlugSchema } from "@/lib/validation/gift";

/** Fresh 10-minute signed URLs for a live gift (the reveal calls this when one expires). */
export async function POST(_request: Request, ctx: RouteContext<"/api/g/[slug]/assets">) {
  const { slug } = await ctx.params;
  if (!shareSlugSchema.safeParse(slug).success)
    return Response.json({ error: "not found" }, { status: 404 });
  const admin = createAdminClient();
  if (await giftRateLimited(admin, "giftAssets"))
    return Response.json({ error: "rate_limited" }, { status: 429 });
  const gift = await getPublicGift(admin, slug).catch(() => null);
  if (!gift || gift.state !== "live") return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ assets: gift.assets }, { headers: { "Cache-Control": "no-store" } });
}
