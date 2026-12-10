/** Static site facts used across marketing and legal pages. */
export const SITE = {
  name: "Chitrakaari",
  nameDevanagari: "चित्रकारी",
  tagline: "Paint someone you love, in the colours of India.",
  // TODO-LEGAL: replace with the real support inbox before payment gateway review.
  contactEmail: "hello@chitrakaari.in",
  pricePerPortraitInr: 19, // Display only. The charged amount lives on the server (src/lib/payments/price.ts).
} as const;
