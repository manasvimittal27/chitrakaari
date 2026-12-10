import { connection } from "next/server";

import { cleanupStaleDrafts } from "@/lib/cleanup/drafts";
import { createSupabaseCleanupStore } from "@/lib/cleanup/supabase-store";
import { isAuthorizedCronRequest } from "@/lib/cron/auth";
import { serverEnv } from "@/lib/env/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

/** Daily Vercel Cron (see vercel.json). Deletes stale draft artworks and their files. */
export async function GET(request: Request) {
  await connection(); // always run at request time, never prerender

  if (!isAuthorizedCronRequest(request.headers.get("authorization"), serverEnv.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  try {
    const result = await cleanupStaleDrafts(createSupabaseCleanupStore(createAdminClient()));
    console.info(
      JSON.stringify({
        event: "cron.cleanup_drafts",
        ok: true,
        ms: Date.now() - startedAt,
        ...result,
      }),
    );
    return Response.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      JSON.stringify({
        event: "cron.cleanup_drafts",
        ok: false,
        ms: Date.now() - startedAt,
        message,
      }),
    );
    return Response.json({ ok: false, error: "cleanup failed" }, { status: 500 });
  }
}
