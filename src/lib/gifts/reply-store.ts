/**
 * "Paint them back": the slug of the gift being answered rides along in localStorage from
 * /create?reply=… to /send, where createGiftDraft resolves it server-side. Expires after 7 days.
 */
const KEY = "chitrakaari.reply.v1";
const TTL_MS = 7 * 86_400_000;
const SLUG = /^[A-Za-z0-9_-]{10,64}$/;

export function rememberReply(slug: string) {
  if (!SLUG.test(slug)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ slug, at: Date.now() }));
  } catch {
    // Private mode: the reply link is a nice-to-have.
  }
}

export function pendingReply(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { slug?: unknown; at?: unknown };
    if (typeof v.slug !== "string" || !SLUG.test(v.slug) || typeof v.at !== "number") return null;
    if (Date.now() - v.at > TTL_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    return v.slug;
  } catch {
    return null;
  }
}

export function clearReply() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
