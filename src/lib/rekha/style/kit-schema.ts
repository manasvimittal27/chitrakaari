/** Zod schema for style kits (tests, and Phase 3 kit loading). Kept out of the worker bundle. */
import { z } from "zod";

import { FEATURE_NAMES } from "./kit";

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
export const LineSpecSchema = z
  .object({
    /** Line width in output px (2048 x 2560). */
    weight: z.number().min(0.5).max(40),
    /** Fraction of the path length over which each open end tapers. */
    taper: z.tuple([z.number().min(0).max(0.5), z.number().min(0).max(0.5)]),
    /** Width at the very tip of a taper, as a fraction of weight. */
    tip: z.number().min(0).max(1),
    /** Second parallel line at this offset (px); 0 = single line. */
    doubleLine: z.number().min(0).max(40),
    /** Hand-drawn wobble: amplitude (px) and wavelength (px). 0 = none. */
    wobble: z.object({
      amplitude: z.number().min(0).max(10),
      wavelength: z.number().min(10).max(500),
    }),
  })
  .strict();
export const PaletteGroup = z.enum(["skin", "hair", "cloth", "accent", "ground"]);

export const StyleKitSchema = z
  .object({
    v: z.literal(1),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    renderer: z.string().regex(/^[a-z0-9-]+$/),
    lines: z
      .object({
        color: hex,
        default: LineSpecSchema,
        features: z.partialRecord(z.enum(FEATURE_NAMES), LineSpecSchema.partial()),
      })
      .strict(),
    features: z
      .object({
        pupils: z.boolean(),
        pupilRatio: z.number().min(0.1).max(0.8),
        noseBridge: z.enum(["never", "detail", "always"]),
        mouthLine: z.boolean(),
      })
      .strict(),
    palette: z
      .array(z.object({ name: z.string().min(1).max(40), hex, group: PaletteGroup }).strict())
      .min(4)
      .max(48),
    paper: z
      .object({ base: hex, grain: z.number().min(0).max(1), seed: z.number().int() })
      .strict(),
    brushes: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9-]+$/),
            name: z.string().min(1).max(40),
            size: z.number().min(2).max(400),
            softness: z.number().min(0).max(1),
            thinning: z.number().min(-1).max(1),
            smoothing: z.number().min(0).max(1),
            streamline: z.number().min(0).max(1),
          })
          .strict(),
      )
      .min(1),
    defaults: z
      .object({ caricature: z.number().min(1).max(1.6), detail: z.number().min(0).max(1) })
      .strict(),
  })
  .strict();
