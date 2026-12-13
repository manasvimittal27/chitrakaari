import { connection } from "next/server";

import { listFixtures } from "@/lib/lab/fixtures";
import { labEnabled } from "@/lib/lab/gate";

/** Lists the photos in /fixtures (dev only; see src/lib/lab/gate.ts). */
export async function GET() {
  await connection();
  if (!labEnabled()) return new Response("not found", { status: 404 });
  return Response.json(
    { fixtures: await listFixtures() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
