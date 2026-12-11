import { NextResponse, type NextRequest } from "next/server";

import { serverEnv } from "@/lib/env/server";
import { giftIsVisible, giftSlugFromPath } from "@/lib/gifts/proxy-gate";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const slug = request.method === "GET" ? giftSlugFromPath(request.nextUrl.pathname) : null;
  if (slug) {
    const visible = await giftIsVisible(slug, {
      supabaseUrl: serverEnv.NEXT_PUBLIC_SUPABASE_URL,
      serviceKey: serverEnv.SUPABASE_SERVICE_ROLE_KEY,
    });
    if (visible === false) {
      // A route that does not exist renders the not-found page with a real 404.
      return NextResponse.rewrite(new URL("/_gift-not-found", request.url), { status: 404 });
    }
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static assets, image optimisation, PWA files, cron and health checks.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|offline.html|manifest.webmanifest|icons/|api/cron/|api/health|api/webhooks/|api/og/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};
