import { z } from "zod";

/**
 * The ONLY shape createArtworkDraft accepts. Strict objects (unknown keys are rejected), bounded
 * numbers and short enums: there is no field that could carry image data.
 */
export const RELATIONSHIPS = [
  "partner",
  "parent",
  "grandparent",
  "sibling",
  "friend",
  "myself",
] as const;

/** Bump when the consent wording changes; stored with each consent row. */
export const CONSENT_VERSION = "2026-12-photo-v1";

/** Server action request bodies above this are refused (also enforced in next.config.ts). */
export const DRAFT_BODY_LIMIT_BYTES = 16 * 1024;

const unit = z.number().finite().min(0).max(1);
const angle = z.number().finite().min(-180).max(180);

export const subjectNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  // Letters (any script), marks, spaces, apostrophes, dots and hyphens. No digits or symbols.
  .regex(/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u);

export const faceBoxSchema = z.strictObject({ x: unit, y: unit, w: unit, h: unit });

export const qualitySchema = z.strictObject({
  faceCount: z.literal(1),
  faceWidth: unit,
  yaw: angle,
  pitch: angle,
  roll: angle,
  sharpness: z.number().finite().min(0).max(100_000),
  brightness: unit,
  bodySkinShare: unit,
});

export const createArtworkDraftSchema = z.strictObject({
  artworkId: z.uuid(),
  subjectName: subjectNameSchema,
  relationship: z.enum(RELATIONSHIPS),
  photo: z.strictObject({
    width: z.number().int().min(1).max(1600),
    height: z.number().int().min(1).max(1600),
    faceBox: faceBoxSchema,
    quality: qualitySchema,
  }),
  consent: z.strictObject({
    permission: z.literal(true),
    adult: z.literal(true),
    version: z.literal(CONSENT_VERSION),
  }),
});

export type CreateArtworkDraftInput = z.infer<typeof createArtworkDraftSchema>;
