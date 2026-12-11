import "server-only";

import { headers } from "next/headers";

import { consumeRateLimit, RATE_LIMITS, type RateLimitRule } from "@/lib/rate-limit";
import { hashedClientIp } from "@/lib/request-ip";
import type { AdminClient } from "@/lib/supabase/admin";

/** Per-IP (hashed) limit for public gift endpoints. Fails closed. */
export async function giftRateLimited(
  admin: AdminClient,
  bucket: keyof typeof RATE_LIMITS,
  suffix = "",
  rule: RateLimitRule = RATE_LIMITS[bucket],
): Promise<boolean> {
  const ip = hashedClientIp(await headers());
  try {
    const r = await consumeRateLimit(admin, `gift:${bucket}:${ip}${suffix}`, rule);
    return !r.allowed;
  } catch {
    return true;
  }
}
