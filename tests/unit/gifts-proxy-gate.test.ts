import { describe, expect, it, vi } from "vitest";

import { giftIsVisible, giftSlugFromPath } from "@/lib/gifts/proxy-gate";

const cfg = (rows: unknown, ok = true) => ({
  supabaseUrl: "https://x.supabase.co",
  serviceKey: "service",
  fetch: vi.fn(async () =>
    ok ? Response.json(rows) : new Response("err", { status: 500 }),
  ) as unknown as typeof fetch,
});

describe("gift proxy gate", () => {
  it("only matches /g/<slug>", () => {
    expect(giftSlugFromPath("/g/AbC_dEf-123x")).toBe("AbC_dEf-123x");
    expect(giftSlugFromPath("/g/AbC_dEf-123x/")).toBe("AbC_dEf-123x");
    expect(giftSlugFromPath("/g/short")).toBeNull();
    expect(giftSlugFromPath("/g/AbC_dEf-123x/extra")).toBeNull();
    expect(giftSlugFromPath("/api/g/AbC_dEf-123x/open")).toBeNull();
  });

  it("404s unknown, draft and awaiting-payment gifts; shows live and withdrawn ones", async () => {
    expect(await giftIsVisible("AbC_dEf-123x", cfg([]))).toBe(false);
    expect(await giftIsVisible("AbC_dEf-123x", cfg([{ status: "draft" }]))).toBe(false);
    expect(await giftIsVisible("AbC_dEf-123x", cfg([{ status: "awaiting_payment" }]))).toBe(false);
    for (const status of ["paid", "sent", "opened", "revoked"]) {
      expect(await giftIsVisible("AbC_dEf-123x", cfg([{ status }]))).toBe(true);
    }
  });

  it("does not guess when the database errors", async () => {
    expect(await giftIsVisible("AbC_dEf-123x", cfg(null, false))).toBeNull();
  });
});
