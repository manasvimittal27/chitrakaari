import { z } from "zod";

/**
 * The browser half of the env schema. Kept in its own module so client bundles never contain
 * the server schema (and with it the names of server secrets): see pnpm check:secrets.
 */
/** Treat empty strings (common in .env files and CI) as "not set". */
export const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

/** Variables that are safe to ship to the browser (NEXT_PUBLIC_*). */
export const clientEnvSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  // Either a legacy anon JWT or a new `sb_publishable_...` key. Both are public by design.
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_POSTHOG_KEY: optional(z.string().min(1)),
  NEXT_PUBLIC_POSTHOG_HOST: optional(z.url()),
  NEXT_PUBLIC_SENTRY_DSN: optional(z.url()),
  // Voice notes on gifts (MediaRecorder). Off by default.
  NEXT_PUBLIC_VOICE_NOTES_ENABLED: z
    .enum(["true", "false", "1", "0"])
    .default("false")
    .transform((v) => v === "true" || v === "1"),
  // "Send as a gift (Rs 19)" on the finish page. Off: the button says "coming soon" and nothing
  // leaves the phone. On: the Phase 4 send flow (uploads happen when the person taps Send).
  NEXT_PUBLIC_GIFTING_ENABLED: z
    .enum(["true", "false", "1", "0"])
    .default("false")
    .transform((v) => v === "true" || v === "1"),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

export class EnvValidationError extends Error {
  constructor(scope: string, issues: z.core.$ZodIssue[]) {
    const lines = issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
    super(`Invalid ${scope} environment variables:\n${lines.join("\n")}`);
    this.name = "EnvValidationError";
  }
}

export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
  scope: string,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) throw new EnvValidationError(scope, result.error.issues);
  return result.data;
}
