import { parsePhoneNumberFromString } from "libphonenumber-js/min";

/**
 * wa.me links for the SENDER's own WhatsApp. The recipient's number (if typed) stays in the
 * browser: it is never sent to our server, stored or tracked.
 */
export type WhatsAppLink = { ok: true; url: string } | { ok: false; reason: "invalid_number" };

export const DEFAULT_COUNTRY = "IN" as const;

/** E.164 digits without "+", or null when the number is not valid. Default region: India. */
export function normalizeWhatsAppNumber(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  // "00" international prefix → "+".
  const cleaned = trimmed.replace(/^00/, "+");
  const phone = parsePhoneNumberFromString(cleaned, DEFAULT_COUNTRY);
  if (!phone || !phone.isValid()) return null;
  return phone.number.replace(/^\+/, "");
}

/** https://wa.me/<digits>?text=… with a number; https://wa.me/?text=… opens the contact picker. */
export function buildWhatsAppUrl(text: string, phone?: string | null): WhatsAppLink {
  const encoded = encodeURIComponent(text);
  if (!phone || !phone.trim()) return { ok: true, url: `https://wa.me/?text=${encoded}` };
  const digits = normalizeWhatsAppNumber(phone);
  if (!digits) return { ok: false, reason: "invalid_number" };
  return { ok: true, url: `https://wa.me/${digits}?text=${encoded}` };
}

/** The message that goes with the link. Short, warm, and the link on its own line. */
export function buildShareText(input: {
  recipientName: string;
  senderName: string;
  url: string;
  /** "Madhubani-inspired" plus the artist credit, when there is one. */
  style?: { label: string; credit: string | null } | null;
}) {
  const style = input.style
    ? `\n${input.style.label} portrait${input.style.credit ? ` · ${input.style.credit}` : ""}`
    : "";
  return `${input.recipientName}, I painted something for you 🎨${style}\n\n${input.url}\n\n– ${input.senderName}`;
}
