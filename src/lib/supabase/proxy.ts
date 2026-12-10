import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { clientEnv } from "@/lib/env/client";

import type { Database } from "./database.types";
import { shouldCreateAnonymousSession } from "./session-policy";

/**
 * Runs on every matched request (see src/proxy.ts):
 *  1. refreshes the Supabase session cookie if it is close to expiry;
 *  2. signs the visitor in anonymously on their first real visit, so everything they
 *     paint is owned by a user id from the start. They can later link Google or email
 *     to the same id (see link-identity.ts) without losing work.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    clientEnv.NEXT_PUBLIC_SUPABASE_URL,
    clientEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims(): it validates the JWT
  // and triggers the refresh that keeps users from being logged out at random.
  const { data } = await supabase.auth.getClaims();

  if (
    !data?.claims &&
    shouldCreateAnonymousSession({
      method: request.method,
      pathname: request.nextUrl.pathname,
      userAgent: request.headers.get("user-agent"),
      headers: request.headers,
    })
  ) {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) {
      // Never block the page on auth: the visitor can still browse, and the next request retries.
      console.warn(
        JSON.stringify({ event: "auth.anonymous_sign_in_failed", message: error.message }),
      );
    }
  }

  return response;
}
