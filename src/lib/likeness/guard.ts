import "server-only";

import { serverEnv } from "@/lib/env/server";
import { createClient } from "@/lib/supabase/server";

import { isAdmin, parseAdminEmails } from "./allowlist";

/**
 * Returns the admin's user id, or null. Called by every admin page and inside every admin Server
 * Action (a page check alone does not protect an action).
 */
export async function requireAdmin(): Promise<{ id: string } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return isAdmin(user, parseAdminEmails(serverEnv.ADMIN_EMAILS)) ? { id: user.id } : null;
}
