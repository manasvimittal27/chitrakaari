import { z } from "zod";

/** Share slugs: 12 URL-safe characters from the database (the column allows 10–64). */
export const shareSlugSchema = z.string().regex(/^[A-Za-z0-9_-]{10,64}$/);

const personName = z
  .string()
  .trim()
  .min(1, "Please add a name")
  .max(80)
  // No control characters or angle brackets; names are shown in pages and WhatsApp text.
  .regex(/^[^\p{Cc}<>]+$/u, "Please use letters only");

/** compose form → createGiftDraft. Strict: nothing else is accepted. */
export const giftDraftSchema = z
  .object({
    artworkId: z.uuid(),
    senderName: personName,
    recipientName: personName,
    message: z
      .string()
      .max(500, "Keep it under 500 characters")
      .transform((s) => s.replace(/\r\n/g, "\n").trim())
      .refine(
        (s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s),
        "Invalid characters",
      ),
    replySlug: shareSlugSchema.nullable(),
  })
  .strict();
export type GiftDraftInput = z.input<typeof giftDraftSchema>;

/** /create?reply=<slug>&for=<name>: both optional, invalid values are dropped. */
export const replyParamsSchema = z.object({
  reply: shareSlugSchema.optional().catch(undefined),
  for: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[^\p{Cc}<>]+$/u)
    .optional()
    .catch(undefined),
});

export const signedAssetSchema = z.object({ url: z.url(), expiresAt: z.iso.datetime() }).strict();
export type SignedAsset = z.infer<typeof signedAssetSchema>;

export const publicGiftAssetsSchema = z
  .object({
    strokeLog: signedAssetSchema,
    lineArt: signedAssetSchema,
    regions: signedAssetSchema,
    regionsMeta: signedAssetSchema,
    final: signedAssetSchema,
    preview: signedAssetSchema,
    voiceNote: signedAssetSchema.nullable(),
  })
  .strict();
export type PublicGiftAssets = z.infer<typeof publicGiftAssetsSchema>;

/**
 * THE gift-page data contract. Only these fields ever leave the server for /g/[slug]: no ids,
 * storage paths, payment data, open counts or the sender's email. `.strict()` plus a unit test
 * make adding a field a deliberate change.
 */
export const publicGiftSchema = z.discriminatedUnion("state", [
  z
    .object({
      state: z.literal("live"),
      slug: shareSlugSchema,
      senderName: z.string().min(1).max(80),
      recipientName: z.string().min(1).max(80),
      message: z.string().max(500).nullable(),
      style: z
        .object({
          slug: z.string().max(64),
          /** "Madhubani-inspired" */
          label: z.string().max(80),
          /** Artist credit, only once the artist's consent is recorded. */
          credit: z.string().max(160).nullable(),
        })
        .strict(),
      paintSeconds: z.number().int().min(0),
      paintMinutes: z.number().int().min(1),
      strokeCount: z.number().int().min(0),
      canvas: z.object({ width: z.literal(2048), height: z.literal(2560) }).strict(),
      assets: publicGiftAssetsSchema,
      replyHref: z.string().startsWith("/create?"),
    })
    .strict(),
  z.object({ state: z.literal("withdrawn") }).strict(),
]);
export type PublicGift = z.infer<typeof publicGiftSchema>;
export type LivePublicGift = Extract<PublicGift, { state: "live" }>;

/** Teaser data for metadata and the OG image (no signed URLs). */
export interface GiftTeaser {
  senderName: string;
  recipientName: string;
}
