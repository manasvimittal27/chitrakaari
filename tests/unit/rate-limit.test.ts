import { describe, expect, it, vi } from "vitest";

import { consumeRateLimit, RATE_LIMITS, RateLimitUnavailableError } from "@/lib/rate-limit";
import type { AdminClient } from "@/lib/supabase/admin";

function adminReturning(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { admin: { rpc } as unknown as AdminClient, rpc };
}

describe("consumeRateLimit", () => {
  it("calls the Postgres limiter with the key and rule", async () => {
    const { admin, rpc } = adminReturning({
      data: [{ allowed: true, remaining: 29, reset_at: "2026-12-11T00:00:00Z" }],
      error: null,
    });
    const res = await consumeRateLimit(admin, "drafts:u1", RATE_LIMITS.artworkDrafts);
    expect(rpc).toHaveBeenCalledWith("rate_limit_consume", {
      p_key: "drafts:u1",
      p_limit: 30,
      p_window_seconds: 86400,
    });
    expect(res).toEqual({
      allowed: true,
      remaining: 29,
      resetAt: new Date("2026-12-11T00:00:00Z"),
    });
  });

  it("reports a refusal", async () => {
    const { admin } = adminReturning({
      data: [{ allowed: false, remaining: 0, reset_at: "2026-12-11T00:00:00Z" }],
      error: null,
    });
    expect((await consumeRateLimit(admin, "k", { limit: 1, windowSeconds: 60 })).allowed).toBe(
      false,
    );
  });

  it("fails closed when the database errors", async () => {
    const { admin } = adminReturning({ data: null, error: { message: "boom" } });
    await expect(
      consumeRateLimit(admin, "k", { limit: 1, windowSeconds: 60 }),
    ).rejects.toBeInstanceOf(RateLimitUnavailableError);
  });
});
