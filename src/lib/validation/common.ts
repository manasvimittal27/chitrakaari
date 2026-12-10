import { z } from "zod";

export const uuidSchema = z.uuid();

/** Share slugs are unguessable, URL-safe and assigned by the server. */
export const shareSlugSchema = z.string().regex(/^[A-Za-z0-9_-]{10,64}$/);

export const artworkParamsSchema = z.object({ artworkId: uuidSchema });
export const giftParamsSchema = z.object({ slug: shareSlugSchema });

/** Only allow same-site relative paths, to prevent open redirects. */
export function safeRedirectPath(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}
