import { connection } from "next/server";
import { z } from "zod";

import { kitAtVersion, personaTemplateAt, servedFile } from "@/lib/kits/server";
import { requireAdmin } from "@/lib/likeness/guard";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Files of kit and persona versions made in the admin (repo versions are static files):
 *   kit/<slug>/<version>/<file>                 sample, motif and stamp SVGs
 *   persona/<slug>/<version>/<file>             template previews
 *   persona-template/<slug>/<version>/<variant> compiled template JSON
 *   kit-json/<slug>/<version>/kit.json          compiled kit (artworks drawn with older versions)
 * Content-addressed by version, so cached forever. Drafts are served to admins only.
 */
const Params = z.object({
  kind: z.enum(["kit", "persona", "persona-template", "kit-json"]),
  slug: z.string().regex(/^[a-z0-9-]{2,40}$/),
  version: z.string().regex(/^[0-9a-f]{8}$/),
  file: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,100}$/),
});

const SAFE = {
  "X-Content-Type-Options": "nosniff",
  // an SVG opened directly can run nothing and load nothing
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
};
const IMMUTABLE = "public, max-age=31536000, immutable";

export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/kit-files/[kind]/[slug]/[version]/[file]">,
) {
  await connection();
  const p = Params.safeParse(await ctx.params);
  if (!p.success) return new Response("not found", { status: 404 });
  const { kind, slug, version, file } = p.data;

  if (kind === "kit-json") {
    const kit = await kitAtVersion(slug, version);
    return kit
      ? Response.json(kit, { headers: { "Cache-Control": IMMUTABLE, ...SAFE } })
      : new Response("not found", { status: 404 });
  }
  if (kind === "persona-template") {
    const t = await personaTemplateAt(slug, version, file, {
      includeDrafts: !!(await requireAdmin()),
    });
    return t
      ? Response.json(t, { headers: { "Cache-Control": IMMUTABLE, ...SAFE } })
      : new Response("not found", { status: 404 });
  }
  const hit = await servedFile(kind, slug, version, file, {
    includeDrafts: !!(await requireAdmin()),
  });
  if (!hit) return new Response("not found", { status: 404 });
  if (hit.ref.startsWith("repo:"))
    return Response.redirect(new URL(hit.ref.slice(5), _req.url), 308);
  const { data } = await createAdminClient().storage.from("kits").download(hit.ref.slice(8));
  if (!data) return new Response("not found", { status: 404 });
  const type = file.endsWith(".svg")
    ? "image/svg+xml"
    : file.endsWith(".webp")
      ? "image/webp"
      : "application/json";
  return new Response(data, {
    headers: { "Content-Type": type, "Cache-Control": IMMUTABLE, ...SAFE },
  });
}
