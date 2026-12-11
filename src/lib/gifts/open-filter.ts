/**
 * Decides whether a gift-page hit counts as a real open. Link-preview fetchers (WhatsApp unfurls
 * every gift link), crawlers, prefetches and the sender's own visits are not counted.
 * Pure, so it is unit-tested directly.
 */
const LINK_PREVIEW_OR_BOT =
  /whatsapp|facebookexternalhit|facebookcatalog|facebot|meta-externalagent|twitterbot|telegrambot|slackbot|slack-imgproxy|discordbot|linkedinbot|skypeuripreview|microsoftpreview|teams|redditbot|pinterest|embedly|iframely|vkshare|viber|line\/|snapchat|skype|google-inspectiontool|googlebot|google-pagerenderer|googleother|bingbot|bingpreview|applebot|yandex|baiduspider|duckduckbot|petalbot|bytespider|amazonbot|gptbot|chatgpt-user|claudebot|perplexitybot|ia_archiver|headlesschrome|phantomjs|python-requests|curl\/|wget\/|go-http-client|okhttp|axios|node-fetch|undici|postmanruntime|vercel-screenshot|lighthouse|bot\b|bot\/|crawler|spider|preview/i;

export function isLinkPreviewBot(userAgent: string | null | undefined): boolean {
  if (!userAgent || userAgent.trim().length < 10) return true;
  return LINK_PREVIEW_OR_BOT.test(userAgent);
}

export interface OpenRequest {
  userAgent: string | null;
  /** `Sec-Purpose` / `Purpose` / `Next-Router-Prefetch` headers. */
  isPrefetch: boolean;
  /** Signed-in viewer is the gift's sender. */
  isSender: boolean;
}

export function shouldCountOpen(req: OpenRequest): boolean {
  return !req.isPrefetch && !req.isSender && !isLinkPreviewBot(req.userAgent);
}
