/**
 * Compiled kit: what Rekha, the studio and the gift replay actually read. Produced from kit.json
 * + SVG assets by compile.ts (at build time for repo kits, on save for admin versions). SVGs are
 * already parsed into cubic subpaths here, so nothing at runtime parses markup.
 */
import type { Subpath } from "./svg/path.ts";
import type { ColourPlan, FaceExtras, PlanKind, StampFeature } from "./schema.ts";

export type { ColourPlan, FaceExtras, PlanKind, StampFeature };

export type Pt2 = [number, number];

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

export const KIT_LINE_FEATURES = [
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
  "template",
  "fine",
  "lash",
  "bindi",
  "border",
  "pattern",
] as const;
export type KitFeature = (typeof KIT_LINE_FEATURES)[number];

export interface BrushPreset {
  id: string;
  name: string;
  size: number;
  softness: number;
  thinning: number;
  smoothing: number;
  streamline: number;
  texture?: "none" | "dry-bamboo" | "kalam" | "pencil";
  inkFlow?: number;
  /** Absent = "paint" (kits before Kamalini). */
  material?: "paint" | "wash" | "gold";
  /** Absent = 1. */
  opacity?: number;
}

export interface HatchPreset {
  id: string;
  name: string;
  lines: number;
  spacing: number;
  width: number;
}

export interface CompiledRegion {
  region: string;
  sub: Subpath;
}

export interface CompiledStamp {
  /** Stamp space is the SVG viewBox (0 0 1000 1000). */
  lines: Subpath[];
  regions: CompiledRegion[];
  /** Anchor positions in stamp space, by name. */
  anchors: Record<string, Pt2>;
  /** Landmark index per anchor (null = matched to a contour, ears). */
  landmarks: Record<string, number | null>;
}

export interface CompiledMotif {
  id: string;
  name: string;
  defaultSize: number;
  /** Line width as a fraction of size. */
  lineWeight: number;
  /** Unit space: centred on (0, 0), the longer viewBox side spans 1. */
  lines: Subpath[];
  fills: Subpath[];
  /** Public URL of the original SVG (picker thumbnails). */
  url: string;
}

export interface CompiledPattern {
  id: string;
  name: string;
  motifId: string;
  spacing: number;
  size: number;
  rotateWithPath: boolean;
}

export interface StyleKit {
  v: 2;
  slug: string;
  /** Content hash of the compiled kit; stroke logs record it. */
  version: string;
  name: string;
  /** "<name>-inspired" is how every label names the style. */
  label: string;
  region: string;
  story: string;
  sampleUrl: string;
  hidden: boolean;
  renderer: "classic";
  lines: {
    color: string;
    default: LineSpec;
    features: Partial<Record<KitFeature, Partial<LineSpec>>>;
    /** Mixed into the per-artwork seed (0 keeps Phase 2 output byte-identical). */
    wobbleSeed: number;
  };
  features: {
    show: boolean;
    pupils: boolean;
    pupilRatio: number;
    noseBridge: "never" | "detail" | "always";
    mouthLine: boolean;
  };
  figure: "natural" | "warli-geometric";
  hair: {
    outline: "silhouette" | "silhouette-smooth";
    fill: "none" | "parallel-lines" | "braid" | "dots" | "solid-ink";
    spacing: number;
    angleFrom: "parting" | "vertical";
  };
  palette: {
    name: string;
    hex: string;
    origin: string;
    group: "skin" | "hair" | "cloth" | "accent" | "ground";
  }[];
  paper: { base: string; grain: number; seed: number };
  backgroundColor: string;
  /** Border geometry in output px (viewBox 0 0 2048 2560). */
  border: { lines: Subpath[]; regions: CompiledRegion[] } | null;
  enabledTools: ("fill" | "brush" | "eraser" | "eyedropper" | "stamp" | "pattern" | "hatch")[];
  /** Line-pattern brush presets (empty for most kits). */
  hatches?: HatchPreset[];
  /** Face extras (closed eyes, bindi, blush); absent for the folk-art kits. */
  faceExtras?: FaceExtras;
  /** Suggestion chips per region kind (colour-plan.json); absent = none. */
  colourPlan?: ColourPlan["kinds"];
  /** No "Portrait only"; only templates made for this kit (Kamalini). */
  templatesOnly?: boolean;
  /** True for our own named styles (label is not "-inspired"). */
  ownStyle?: boolean;
  brushes: BrushPreset[];
  motifs: CompiledMotif[];
  patterns: CompiledPattern[];
  stamps: Partial<Record<StampFeature, CompiledStamp>>;
  credits: {
    artistName: string;
    artistLocation: string;
    royaltyPercent: number;
    consentRecorded: boolean;
  };
  defaults: { caricature: number; detail: number };
}

export function lineSpec(kit: StyleKit, feature: KitFeature): LineSpec {
  return { ...kit.lines.default, ...kit.lines.features[feature] };
}

/** "Madhubani-inspired" */
export const styleLabel = (kit: Pick<StyleKit, "label">) => kit.label;
