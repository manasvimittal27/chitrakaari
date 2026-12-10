import { describe, expect, it } from "vitest";

import { isBot, shouldCreateAnonymousSession } from "@/lib/supabase/session-policy";

const headers = (h: Record<string, string> = {}) => new Headers(h);
const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

describe("anonymous session policy", () => {
  it("creates a session for a normal page view", () => {
    expect(
      shouldCreateAnonymousSession({
        method: "GET",
        userAgent: CHROME_ANDROID,
        headers: headers(),
      }),
    ).toBe(true);
  });

  it.each([
    "WhatsApp/2.23.20.0 A",
    "facebookexternalhit/1.1",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "TelegramBot (like TwitterBot)",
    null,
  ])("skips crawlers and link unfurlers: %s", (ua) => {
    expect(isBot(ua)).toBe(true);
    expect(shouldCreateAnonymousSession({ method: "GET", userAgent: ua, headers: headers() })).toBe(
      false,
    );
  });

  it("skips router prefetches and non-GET requests", () => {
    expect(
      shouldCreateAnonymousSession({
        method: "GET",
        userAgent: CHROME_ANDROID,
        headers: headers({ "next-router-prefetch": "1" }),
      }),
    ).toBe(false);
    expect(
      shouldCreateAnonymousSession({
        method: "POST",
        userAgent: CHROME_ANDROID,
        headers: headers(),
      }),
    ).toBe(false);
  });

  it("skips public likeness test pages", () => {
    const req = { method: "GET", userAgent: CHROME_ANDROID, headers: headers() };
    expect(shouldCreateAnonymousSession({ ...req, pathname: "/likeness/t/abc" })).toBe(false);
    expect(shouldCreateAnonymousSession({ ...req, pathname: "/create" })).toBe(true);
  });
});
