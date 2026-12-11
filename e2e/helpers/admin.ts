import type { BrowserContext } from "@playwright/test";

import { env } from "./gift";

/**
 * Signs a browser context in as the allowlisted admin (ADMIN_EMAILS) without the email OTP:
 * creates the user with a password through the local Auth admin API, signs in with it, and puts
 * the session in the cookie @supabase/ssr reads. Local stack only.
 */
export async function signInAsAdmin(context: BrowserContext, baseURL: string) {
  const url = env("NEXT_PUBLIC_SUPABASE_URL").replace(/\/$/, "");
  const service = env("SUPABASE_SERVICE_ROLE_KEY");
  const anon = env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const email = env("ADMIN_EMAILS").split(",")[0]!.trim();
  const password = `e2e-${service.slice(-12)}`;
  await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: service,
      Authorization: `Bearer ${service}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password, email_confirm: true }),
  }); // 422 when it already exists: fine
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anon, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`admin sign-in failed: ${res.status}`);
  const session = await res.json();
  const ref = new URL(url).hostname.split(".")[0];
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  // @supabase/ssr splits long cookies into .0, .1 … chunks of 3180 chars
  const chunks = value.match(/.{1,3180}/g)!;
  await context.addCookies(
    chunks.map((v, i) => ({
      name: chunks.length === 1 ? `sb-${ref}-auth-token` : `sb-${ref}-auth-token.${i}`,
      value: v,
      url: baseURL,
    })),
  );
}
