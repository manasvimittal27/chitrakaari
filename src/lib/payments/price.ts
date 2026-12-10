import "server-only";

/**
 * THE price. Server-only by design: the client never sends an amount, and the
 * Razorpay order is always created from this constant. Mirrors the DB check
 * constraint `payments.amount_paise = 1900`.
 */
export const GIFT_PRICE_PAISE = 1900 as const;
export const GIFT_CURRENCY = "INR" as const;
