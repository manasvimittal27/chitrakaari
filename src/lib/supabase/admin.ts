import "server-only";

import { createClient } from "@supabase/supabase-js";

import { serverEnv } from "@/lib/env/server";

import type { Database } from "./database.types";

/**
 * Service-role client. BYPASSES RLS.
 * Only for trusted server code: cron jobs, webhooks, the public gift route.
 * Never import from a Client Component (the `server-only` import enforces this at build time).
 */
export function createAdminClient() {
  return createClient<Database>(
    serverEnv.NEXT_PUBLIC_SUPABASE_URL,
    serverEnv.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
}

export type AdminClient = ReturnType<typeof createAdminClient>;
