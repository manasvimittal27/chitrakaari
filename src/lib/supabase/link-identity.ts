"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "./database.types";

/**
 * Helpers to turn an anonymous user into a permanent one WITHOUT changing the user id,
 * so every artwork, gift and payment they already own stays theirs.
 * Requires "Manual linking" enabled in Supabase Auth settings (enabled locally in config.jsonc).
 * Not wired to UI in Phase 0.
 */

type Client = SupabaseClient<Database>;

const emailSchema = z.email().max(254);
const otpSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code");

/** Redirects to Google; returns to /auth/callback, which exchanges the code. */
export async function linkGoogle(supabase: Client, next = "/my-gifts") {
  const redirectTo = new URL("/auth/callback", window.location.origin);
  redirectTo.searchParams.set("next", next);
  return supabase.auth.linkIdentity({
    provider: "google",
    options: { redirectTo: redirectTo.toString() },
  });
}

/** Step 1 of email linking: attaches the email to the current (anonymous) user and sends an OTP. */
export async function startEmailLink(supabase: Client, email: string) {
  const parsed = emailSchema.parse(email.trim().toLowerCase());
  return supabase.auth.updateUser({ email: parsed });
}

/** Step 2: confirms the OTP. After this the user is permanent (is_anonymous = false), same id. */
export async function confirmEmailLink(supabase: Client, email: string, token: string) {
  return supabase.auth.verifyOtp({
    email: emailSchema.parse(email.trim().toLowerCase()),
    token: otpSchema.parse(token.trim()),
    type: "email_change",
  });
}

export function isAnonymousUser(user: { is_anonymous?: boolean } | null | undefined): boolean {
  return user?.is_anonymous === true;
}
