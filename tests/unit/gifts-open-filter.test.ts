import { describe, expect, it } from "vitest";

import { isLinkPreviewBot, shouldCountOpen } from "@/lib/gifts/open-filter";

const REAL = {
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  samsung:
    "Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  // Opening the link inside WhatsApp's in-app browser on Android is a real person.
  waInAppAndroid:
    "Mozilla/5.0 (Linux; Android 12; RMX3085 Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36",
  desktopFirefox:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
};

const BOTS = {
  whatsapp: "WhatsApp/2.24.25.80 A",
  whatsappIos: "WhatsApp/2.24.24.76 i",
  facebook: "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  facebot: "Facebot",
  telegram: "TelegramBot (like TwitterBot)",
  twitter: "Twitterbot/1.0",
  slack: "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
  discord: "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  linkedin: "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
  skype: "Mozilla/5.0 (Windows NT 6.1; WOW64) SkypeUriPreview Preview/0.5",
  google: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  bing: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  apple:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1)",
  headless:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
  curl: "curl/8.5.0",
  python: "python-requests/2.32.3",
  metaAgent:
    "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
};

describe("isLinkPreviewBot", () => {
  for (const [name, ua] of Object.entries(REAL)) {
    it(`counts a real browser: ${name}`, () => expect(isLinkPreviewBot(ua)).toBe(false));
  }
  for (const [name, ua] of Object.entries(BOTS)) {
    it(`ignores ${name}`, () => expect(isLinkPreviewBot(ua)).toBe(true));
  }
  it("ignores a missing or tiny user agent", () => {
    expect(isLinkPreviewBot(null)).toBe(true);
    expect(isLinkPreviewBot("")).toBe(true);
    expect(isLinkPreviewBot("x")).toBe(true);
  });
});

describe("shouldCountOpen", () => {
  it("counts a real recipient", () => {
    expect(
      shouldCountOpen({ userAgent: REAL.androidChrome, isPrefetch: false, isSender: false }),
    ).toBe(true);
  });
  it("does not count the sender, prefetches or bots", () => {
    expect(
      shouldCountOpen({ userAgent: REAL.androidChrome, isPrefetch: false, isSender: true }),
    ).toBe(false);
    expect(
      shouldCountOpen({ userAgent: REAL.androidChrome, isPrefetch: true, isSender: false }),
    ).toBe(false);
    expect(shouldCountOpen({ userAgent: BOTS.whatsapp, isPrefetch: false, isSender: false })).toBe(
      false,
    );
  });
});
