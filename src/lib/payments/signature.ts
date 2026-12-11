import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/** Hex HMAC-SHA256 of `payload` keyed with `secret`. */
export function hmacSha256Hex(secret: string, payload: string | Buffer): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/**
 * Constant-time comparison of two hex strings. Different lengths (or non-hex input) are a
 * mismatch, decided without comparing contents byte by byte.
 */
export function timingSafeEqualHex(actual: string | null | undefined, expected: string): boolean {
  if (!actual || !/^[0-9a-f]+$/i.test(actual) || actual.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(actual.toLowerCase(), "hex"), Buffer.from(expected, "hex"));
}

/**
 * Razorpay webhook: `X-Razorpay-Signature` is HMAC-SHA256 of the RAW request body with the
 * webhook secret. Pass the body exactly as received; parsing and re-serialising breaks it.
 */
export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signature: string | null,
  webhookSecret: string,
): boolean {
  if (!webhookSecret) return false;
  return timingSafeEqualHex(signature, hmacSha256Hex(webhookSecret, rawBody));
}

/** Standard Checkout success handler: HMAC-SHA256 of "order_id|payment_id" with the key secret. */
export function verifyCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: string | null,
  keySecret: string,
): boolean {
  if (!keySecret) return false;
  return timingSafeEqualHex(signature, hmacSha256Hex(keySecret, `${orderId}|${paymentId}`));
}
