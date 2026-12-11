/**
 * Decides whether the proxy should create an anonymous Supabase user for a request.
 * Pure function so it can be unit-tested without Next.js.
 */

// Link-preview fetchers and search crawlers. WhatsApp matters most: every gift link
// is unfurled by it, and each unfurl would otherwise create a throwaway user.
const BOT_UA =
  /bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|whatsapp|telegram|twitterbot|linkedinbot|slackbot|discordbot|embedly|pinterest|skypeuripreview|vercel-screenshot|headlesschrome\/.*\bpreview\b/i;

/** Public pages that never need an account (likeness respondents, gift recipients). */
const NO_SESSION_PATHS = /^\/(likeness|g)\//;

export type RequestInfo = {
  method: string;
  pathname?: string;
  userAgent: string | null;
  headers: { get(name: string): string | null };
};

export function isBot(userAgent: string | null): boolean {
  return !userAgent || BOT_UA.test(userAgent);
}

export function isPrefetch(headers: RequestInfo["headers"]): boolean {
  return (
    headers.get("next-router-prefetch") !== null ||
    headers.get("purpose") === "prefetch" ||
    headers.get("sec-purpose")?.includes("prefetch") === true
  );
}

export function shouldCreateAnonymousSession(req: RequestInfo): boolean {
  if (req.method !== "GET") return false;
  if (req.pathname && NO_SESSION_PATHS.test(req.pathname)) return false;
  if (isBot(req.userAgent)) return false;
  if (isPrefetch(req.headers)) return false;
  return true;
}
