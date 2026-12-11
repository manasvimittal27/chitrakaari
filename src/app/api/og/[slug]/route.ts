import { ensureGiftOgImage } from "@/lib/gifts/og";
import { createAdminClient } from "@/lib/supabase/admin";
import { shareSlugSchema } from "@/lib/validation/gift";

// Node.js runtime (the default; segment `runtime` config is not allowed with Cache Components).

/**
 * The WhatsApp / social preview image (1200×630, < 300 KB). Generated once after payment and
 * stored in the `og` bucket; generated on a miss. Only live gifts have one.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/og/[slug]">) {
  const { slug } = await ctx.params;
  if (!shareSlugSchema.safeParse(slug).success) return new Response("not found", { status: 404 });
  const image = await ensureGiftOgImage(createAdminClient(), slug).catch(() => null);
  if (!image)
    return new Response("not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(image.bytes), {
    headers: {
      "Content-Type": image.contentType,
      "Content-Length": String(image.bytes.length),
      // A day in browsers and link-preview caches; a withdrawn gift's preview fades out.
      "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      "X-Robots-Tag": "noindex",
    },
  });
}
