import "server-only";

/**
 * Real HTTP 404s for gift links. With Cache Components the /g page streams its shell with a 200
 * before the gift is looked up, so an unknown or unpaid slug would only be a "soft" 404. The proxy
 * asks Postgres first (one indexed lookup through PostgREST, service role, status only) and
 * rewrites missing, draft and awaiting-payment gifts to the 404 page.
 */
const GIFT_PATH = /^\/g\/([A-Za-z0-9_-]{10,64})\/?$/;
const VISIBLE = new Set(["paid", "sent", "opened", "revoked"]);

export function giftSlugFromPath(pathname: string): string | null {
  return GIFT_PATH.exec(pathname)?.[1] ?? null;
}

export async function giftIsVisible(
  slug: string,
  config: { supabaseUrl: string; serviceKey: string; fetch?: typeof fetch },
): Promise<boolean | null> {
  const url = `${config.supabaseUrl.replace(/\/$/, "")}/rest/v1/gifts?share_slug=eq.${encodeURIComponent(slug)}&select=status&limit=1`;
  try {
    const res = await (config.fetch ?? fetch)(url, {
      headers: { apikey: config.serviceKey, Authorization: `Bearer ${config.serviceKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as { status?: string }[];
    return rows.length > 0 && VISIBLE.has(rows[0]?.status ?? "");
  } catch {
    // Unknown (database slow or down): let the page decide rather than block a real gift.
    return null;
  }
}
