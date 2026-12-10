/**
 * Style kits are data. Phase 3 adds Madhubani, Warli and Pattachitra as new kits (and renderers)
 * without touching the engine. The DB art_styles row only lists a style; this is the source of
 * truth for drawing and painting it. Validation lives in kit-schema.ts (Zod).
 */
export interface LineSpec {
  /** Line width in output px (2048 x 2560). */
  weight: number;
  /** Fraction of the path length over which each open end tapers. */
  taper: [number, number];
  /** Width at the very tip of a taper, as a fraction of weight. */
  tip: number;
  /** Second parallel line at this offset (px); 0 = single line. */
  doubleLine: number;
  /** Hand-drawn wobble: amplitude (px) and wavelength (px). 0 = none. */
  wobble: { amplitude: number; wavelength: number };
}

export const FEATURE_NAMES = [
  "hair",
  "face",
  "neck",
  "skin",
  "clothes",
  "ear",
  "brow",
  "eye",
  "upper_lid",
  "iris",
  "pupil",
  "nose",
  "nose_bridge",
  "lips",
  "mouth_line",
  "detail",
] as const;
export type KitFeature = (typeof FEATURE_NAMES)[number];

export interface BrushPreset {
  id: string;
  name: string;
  size: number;
  softness: number;
  thinning: number;
  smoothing: number;
  streamline: number;
}

export interface StyleKit {
  v: 1;
  slug: string;
  renderer: string;
  lines: {
    color: string;
    default: LineSpec;
    features: Partial<Record<KitFeature, Partial<LineSpec>>>;
  };
  features: {
    pupils: boolean;
    pupilRatio: number;
    noseBridge: "never" | "detail" | "always";
    mouthLine: boolean;
  };
  palette: { name: string; hex: string; group: "skin" | "hair" | "cloth" | "accent" | "ground" }[];
  paper: { base: string; grain: number; seed: number };
  brushes: BrushPreset[];
  defaults: { caricature: number; detail: number };
}

export function lineSpec(kit: StyleKit, feature: KitFeature): LineSpec {
  return { ...kit.lines.default, ...kit.lines.features[feature] };
}
