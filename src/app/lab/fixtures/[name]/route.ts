import { connection } from "next/server";

import { readFixture } from "@/lib/lab/fixtures";
import { fixtureType, labEnabled } from "@/lib/lab/gate";

/** Serves one photo from /fixtures to the lab page on the same machine (dev only). */
export async function GET(_req: Request, ctx: RouteContext<"/lab/fixtures/[name]">) {
  await connection();
  if (!labEnabled()) return new Response("not found", { status: 404 });
  const { name } = await ctx.params;
  const bytes = await readFixture(name);
  if (!bytes) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": fixtureType(name),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
