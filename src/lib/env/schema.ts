import { z } from "zod";

/** Treat empty strings (common in .env files and CI) as "not set". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const booleanFlag = z
  .enum(["true", "false", "1", "0"])
  .default("false")
  .transform((v) => v === "true" || v === "1");

/** Variables that are safe to ship to the browser (NEXT_PUBLIC_*). */
export const clientEnvSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  // Either a legacy anon JWT or a new `sb_publishable_...` key. Both are public by design.
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_POSTHOG_KEY: optional(z.string().min(1)),
  NEXT_PUBLIC_POSTHOG_HOST: optional(z.url()),
  NEXT_PUBLIC_SENTRY_DSN: optional(z.url()),
});

/** Secrets and server configuration. Never import these from client code. */
export const serverEnvSchema = clientEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  // Payments land in a later phase; optional until then.
  RAZORPAY_KEY_ID: optional(z.string().min(1)),
  RAZORPAY_KEY_SECRET: optional(z.string().min(1)),
  RAZORPAY_WEBHOOK_SECRET: optional(z.string().min(1)),
  REKHA_FALLBACK_ENABLED: booleanFlag,
  // Comma-separated emails allowed into /admin (likeness study). Empty = nobody.
  ADMIN_EMAILS: optional(z.string().max(2000)),
  SENTRY_DSN: optional(z.url()),
  CRON_SECRET: z.string().min(32, "CRON_SECRET must be at least 32 characters"),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Names that must never appear in client bundles. Used by the CI secret scan. */
export const SECRET_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "CRON_SECRET",
  "SENTRY_AUTH_TOKEN",
] as const;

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
