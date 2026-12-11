import "server-only";

import type { AdminClient } from "@/lib/supabase/admin";

/**
 * Postgres-backed fixed-window rate limiter (public.rate_limit_consume, service role only).
 * Works across serverless instances with no extra infrastructure. Reusable: pick a key per
 * action and subject, e.g. `drafts:${userId}`.
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

export const RATE_LIMITS = {
  artworkDrafts: { limit: 30, windowSeconds: 24 * 60 * 60 },
  // Likeness test: opening + answering, per hashed IP.
  likenessRespondent: { limit: 120, windowSeconds: 60 * 60 },
  // Phase 4: image-safety checks per user, gift page loads and asset refreshes per hashed IP,
  // counted opens per viewer per gift, reports per hashed IP.
  safetyChecks: { limit: 20, windowSeconds: 60 * 60 },
  giftPage: { limit: 60, windowSeconds: 60 },
  giftAssets: { limit: 20, windowSeconds: 60 },
  giftOpenCount: { limit: 1, windowSeconds: 30 * 60 },
  giftReports: { limit: 5, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

export class RateLimitUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitUnavailableError";
  }
}

/**
 * Counts one hit. Fails closed: if the limiter cannot be reached, it throws instead of allowing,
 * so an outage never turns into unlimited writes.
 */
export async function consumeRateLimit(
  admin: AdminClient,
  key: string,
  rule: RateLimitRule,
): Promise<RateLimitResult> {
  const { data, error } = await admin.rpc("rate_limit_consume", {
    p_key: key,
    p_limit: rule.limit,
    p_window_seconds: rule.windowSeconds,
  });
  const row = Array.isArray(data) ? data[0] : undefined;
  if (error || !row) throw new RateLimitUnavailableError(error?.message ?? "no result");
  return { allowed: row.allowed, remaining: row.remaining, resetAt: new Date(row.reset_at) };
}
