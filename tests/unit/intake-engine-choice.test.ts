import { describe, expect, it } from "vitest";

import { isWebKit, prefersCpu } from "@/lib/rekha/intake/engine-choice";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsung:
    "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  firefox: "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
};

describe("isWebKit", () => {
  it("is true for Safari and every iOS browser", () => {
    expect(isWebKit(UA.iphoneSafari)).toBe(true);
    expect(isWebKit(UA.iphoneChrome)).toBe(true);
    expect(isWebKit(UA.macSafari)).toBe(true);
  });
  it("is false for Chromium-based browsers and Firefox", () => {
    expect(isWebKit(UA.androidChrome)).toBe(false);
    expect(isWebKit(UA.samsung)).toBe(false);
    expect(isWebKit(UA.edge)).toBe(false);
    expect(isWebKit(UA.firefox)).toBe(false);
  });
  it("prefersCpu handles a missing user agent", () => {
    expect(prefersCpu(undefined)).toBe(false);
    expect(prefersCpu(UA.iphoneSafari)).toBe(true);
  });
});
