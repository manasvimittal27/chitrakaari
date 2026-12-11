import type { NextConfig } from "next";

import { parseEnv, serverEnvSchema } from "./src/lib/env/schema";
import { giftPageCsp, sendPageCsp } from "./src/lib/security/csp";

// Fail the build (and `next dev`) immediately if the environment is incomplete.
// SKIP_ENV_VALIDATION=1 exists only for `next typegen` (used by `pnpm typecheck`), which loads
// this file but never runs the app. Runtime modules in src/lib/env still validate on import.
if (process.env.SKIP_ENV_VALIDATION !== "1") {
  parseEnv(serverEnvSchema, process.env, "build");
}

const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "https://supabase.invalid";
  }
})();
const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // Phase 1: the only Server Action (createArtworkDraft) takes a few hundred bytes of metadata.
    // A tight cap means no action can ever be used to push a photo to the server.
    serverActions: { bodySizeLimit: "16kb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
        ],
      },
      {
        // Versioned paths (/models/v1/...), so they can be cached forever.
        source: "/models/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        ],
      },
      {
        // Razorpay Checkout lives here: scripts only from us + checkout.razorpay.com.
        source: "/send/:path*",
        headers: [{ key: "Content-Security-Policy", value: sendPageCsp(supabaseOrigin, isDev) }],
      },
      {
        // Public gift pages: never indexed, no third-party scripts or frames.
        source: "/g/:path*",
        headers: [
          { key: "Content-Security-Policy", value: giftPageCsp(supabaseOrigin, isDev) },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
