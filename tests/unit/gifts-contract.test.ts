import { describe, expect, it } from "vitest";

import { decideVerdict } from "@/lib/safety/types";
import { giftPageCsp, sendPageCsp } from "@/lib/security/csp";
import { giftDraftSchema, publicGiftSchema, replyParamsSchema } from "@/lib/validation/gift";

const asset = {
  url: "https://x.supabase.co/storage/v1/object/sign/a?token=t",
  expiresAt: "2026-12-11T10:00:00.000Z",
};
const live = {
  state: "live" as const,
  slug: "AbC_dEf-123x",
  senderName: "Mishu",
  recipientName: "Maa",
  message: "Love you",
  style: { slug: "classic", label: "Classic line", credit: null },
  paintSeconds: 600,
  paintMinutes: 10,
  strokeCount: 120,
  canvas: { width: 2048 as const, height: 2560 as const },
  assets: {
    strokeLog: asset,
    lineArt: asset,
    regions: asset,
    regionsMeta: asset,
    final: asset,
    preview: asset,
    voiceNote: null,
  },
  replyHref: "/create?reply=AbC_dEf-123x&for=Mishu",
};

describe("public gift contract", () => {
  it("accepts exactly the documented fields", () => {
    expect(publicGiftSchema.parse(live)).toEqual(live);
    expect(publicGiftSchema.parse({ state: "withdrawn" })).toEqual({ state: "withdrawn" });
  });

  it.each([
    "id",
    "senderId",
    "sender_id",
    "artworkId",
    "openCount",
    "paidAt",
    "email",
    "finalPath",
  ])("refuses to carry %s", (key) =>
    expect(() => publicGiftSchema.parse({ ...live, [key]: "leak" })).toThrow(),
  );

  it("refuses extra fields inside assets and on withdrawn", () => {
    expect(() =>
      publicGiftSchema.parse({ ...live, assets: { ...live.assets, path: "u/a/final.png" } }),
    ).toThrow();
    expect(() => publicGiftSchema.parse({ state: "withdrawn", senderName: "x" })).toThrow();
  });
});

describe("gift draft input", () => {
  const ok = {
    artworkId: "5b2f0a8e-1c7d-4d1e-9a3b-2c4d5e6f7a8b",
    senderName: "Mishu",
    recipientName: "Maa",
    message: "hi",
    replySlug: null,
  };
  it("is strict and never takes an amount", () => {
    expect(giftDraftSchema.safeParse(ok).success).toBe(true);
    expect(giftDraftSchema.safeParse({ ...ok, amount: 1 }).success).toBe(false);
    expect(giftDraftSchema.safeParse({ ...ok, amount_paise: 1 }).success).toBe(false);
  });
  it("limits the message to 500 characters and names to 80", () => {
    expect(giftDraftSchema.safeParse({ ...ok, message: "a".repeat(501) }).success).toBe(false);
    expect(giftDraftSchema.safeParse({ ...ok, message: "अ".repeat(500) }).success).toBe(true);
    expect(giftDraftSchema.safeParse({ ...ok, senderName: "a".repeat(81) }).success).toBe(false);
    expect(giftDraftSchema.safeParse({ ...ok, recipientName: "<script>" }).success).toBe(false);
  });
});

describe("paint-back params", () => {
  it("keeps valid values and drops bad ones", () => {
    expect(replyParamsSchema.parse({ reply: "AbC_dEf-123x", for: "Mishu" })).toEqual({
      reply: "AbC_dEf-123x",
      for: "Mishu",
    });
    expect(replyParamsSchema.parse({ reply: "../../x", for: "<b>" })).toEqual({
      reply: undefined,
      for: undefined,
    });
  });
});

describe("safety verdict", () => {
  it("blocks only when explicit classes reach the threshold", () => {
    expect(decideVerdict({ Drawing: 0.9, Neutral: 0.05, Hentai: 0.03, Porn: 0.02 }, 0.7)).toBe(
      "allow",
    );
    expect(decideVerdict({ Sexy: 0.95, Neutral: 0.05 }, 0.7)).toBe("allow");
    expect(decideVerdict({ Porn: 0.5, Hentai: 0.25 }, 0.7)).toBe("block");
  });
});

describe("CSP", () => {
  const supa = "https://abc.supabase.co";
  const directive = (csp: string, name: string) =>
    csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

  it("/send allows scripts only from us and Razorpay Checkout, frames only Razorpay", () => {
    const csp = sendPageCsp(supa);
    expect(directive(csp, "script-src")).toBe(
      "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com",
    );
    expect(directive(csp, "frame-src")).toBe(
      "frame-src https://api.razorpay.com https://checkout.razorpay.com",
    );
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("/g has no third-party scripts or frames", () => {
    const csp = giftPageCsp(supa);
    expect(directive(csp, "script-src")).toBe("script-src 'self' 'unsafe-inline'");
    expect(directive(csp, "frame-src")).toBe("frame-src 'none'");
    expect(directive(csp, "img-src")).toContain(supa);
  });
});
