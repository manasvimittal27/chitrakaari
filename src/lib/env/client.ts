import { clientEnvSchema, parseEnv, type ClientEnv } from "./client-schema";

/**
 * Next.js only inlines NEXT_PUBLIC_* variables that are referenced literally,
 * so each one is listed by name here instead of passing `process.env`.
 */
export const clientEnv: ClientEnv = parseEnv(
  clientEnvSchema,
  {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_VOICE_NOTES_ENABLED: process.env.NEXT_PUBLIC_VOICE_NOTES_ENABLED,
    NEXT_PUBLIC_GIFTING_ENABLED: process.env.NEXT_PUBLIC_GIFTING_ENABLED,
  },
  "client",
);
