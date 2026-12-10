import { z } from "zod";

import { clientEnvSchema, optional } from "./client-schema";

export { clientEnvSchema, EnvValidationError, parseEnv, type ClientEnv } from "./client-schema";

const booleanFlag = z
  .enum(["true", "false", "1", "0"])
  .default("false")
  .transform((v) => v === "true" || v === "1");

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

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Names that must never appear in client bundles. Used by the CI secret scan. */
export const SECRET_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "CRON_SECRET",
  "SENTRY_AUTH_TOKEN",
] as const;
