import { describe, expect, it } from "vitest";

import { buildShareText, buildWhatsAppUrl, normalizeWhatsAppNumber } from "@/lib/gifts/whatsapp";

describe("normalizeWhatsAppNumber", () => {
  it.each([
    ["98765 43210", "919876543210"],
    ["9876543210", "919876543210"],
    ["09876543210", "919876543210"],
    ["+91 98765-43210", "919876543210"],
    ["0091 98765 43210", "919876543210"],
    ["(987) 654-3210 ", "919876543210"],
  ])("Indian %s → %s", (input, digits) => expect(normalizeWhatsAppNumber(input)).toBe(digits));

  it.each([
    ["+1 415 555 2671", "14155552671"],
    ["+44 7911 123456", "447911123456"],
    ["+971 50 123 4567", "971501234567"],
    ["+65 8123 4567", "6581234567"],
  ])("international %s → %s", (input, digits) =>
    expect(normalizeWhatsAppNumber(input)).toBe(digits),
  );

  it.each(["", "   ", "12345", "98765", "abcdefghij", "+91 98765", "+999 1234567"])(
    "rejects %j",
    (input) => expect(normalizeWhatsAppNumber(input)).toBeNull(),
  );
});

describe("buildWhatsAppUrl", () => {
  const text = buildShareText({
    recipientName: "Maa",
    senderName: "Mishu",
    url: "https://chitrakaari.in/g/AbC_dEf-123x",
  });

  it("opens the contact picker without a number", () => {
    const link = buildWhatsAppUrl(text, "");
    expect(link).toEqual({ ok: true, url: `https://wa.me/?text=${encodeURIComponent(text)}` });
  });

  it("targets a chat with a number", () => {
    const link = buildWhatsAppUrl(text, "98765 43210");
    expect(link.ok && link.url.startsWith("https://wa.me/919876543210?text=")).toBe(true);
  });

  it("encodes emoji, Hinglish, newlines, & and # so the text survives intact", () => {
    const tricky = "Aapke liye ❤️ & 🎨 #1\nline two?x=1";
    const link = buildWhatsAppUrl(tricky, null);
    expect(link.ok).toBe(true);
    if (!link.ok) return;
    const url = new URL(link.url);
    expect(url.searchParams.get("text")).toBe(tricky);
    expect(link.url).not.toMatch(/[ \n]/);
    expect(link.url).toContain("%0A");
    expect(link.url).toContain("%26");
    expect(link.url).toContain("%23");
  });

  it("refuses an invalid number instead of guessing", () => {
    expect(buildWhatsAppUrl(text, "12345")).toEqual({ ok: false, reason: "invalid_number" });
  });

  it("puts the gift link on its own line", () => {
    expect(text.split("\n")).toContain("https://chitrakaari.in/g/AbC_dEf-123x");
  });
});
