import "server-only";

import { createHash } from "node:crypto";

import { serverEnv } from "@/lib/env/server";

/** Salted hash of the caller's IP, for rate limits. The raw IP is never stored. */
export function hashedClientIp(headers: { get(name: string): string | null }): string {
  const ip =
    (headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown";
  return createHash("sha256")
    .update(`${serverEnv.CRON_SECRET}:ip:${ip}`)
    .digest("hex")
    .slice(0, 32);
}
