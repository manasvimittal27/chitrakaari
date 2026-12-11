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
  // Optional so the app builds without payments configured; /send says payments are off.
  // Phase 4 runs on TEST keys only: a live key is refused until launch (Phase 6).
  RAZORPAY_KEY_ID: optional(
    z
      .string()
      .regex(/^rzp_test_[A-Za-z0-9]+$/, "Use a Razorpay TEST key (rzp_test_...) in Phase 4"),
  ),
  RAZORPAY_KEY_SECRET: optional(z.string().min(1)),
  RAZORPAY_WEBHOOK_SECRET: optional(z.string().min(1)),
  // Tests and e2e point this at a local fake Razorpay. Defaults to https://api.razorpay.com/v1.
  RAZORPAY_API_BASE: optional(z.url()),
  // Image-safety check: block when porn + hentai probability is at or above this.
  SAFETY_BLOCK_THRESHOLD: z.coerce.number().min(0.05).max(1).default(0.7),
  // WhatsApp Cloud API (sender receipts only, opt-in). Stub, off by default.
  WHATSAPP_CLOUD_ENABLED: booleanFlag,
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
