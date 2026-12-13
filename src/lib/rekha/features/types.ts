import type { Pt } from "../math/vec";

export type RegionKind =
  | "background"
  | "clothes"
  | "skin"
  | "neck"
  | "face"
  | "ear"
  | "hair"
  | "brow"
  | "eye_white"
  | "iris"
  | "pupil"
  | "lip_upper"
  | "lip_lower"
  | "mouth_inner"
  // Phase 3: persona templates and kit borders
  | "scene"
  | "ground"
  | "prop"
  | "attire"
  | "headwear"
  | "jewel"
  | "border"
  // Kamalini (template format v2) and its face extras
  | "saree"
  | "flower"
  | "lotus"
  | "leaf"
  | "jewellery"
  | "cheek"
  | "lips"
  | "eyes"
  | "bindi";

export type FeatureName =
  | "hair"
  | "face"
  | "neck"
  | "skin"
  | "clothes"
  | "ear"
  | "brow"
  | "eye"
  | "upper_lid"
  | "iris"
  | "pupil"
  | "nose"
  | "nose_bridge"
  | "lips"
  | "mouth_line"
  | "detail"
  | "template"
  | "fine"
  | "lash"
  | "bindi"
  | "border"
  | "pattern";

/** One drawable/fillable path in output px. Renderers never see landmarks. */
export interface FeaturePath {
  /** Unique, stable id, e.g. "eye-r" (used for SVG ids and clipping). */
  id: string;
  feature: FeatureName;
  closed: boolean;
  points: Pt[];
  /** Holes (closed shapes only). */
  holes?: Pt[][];
  /** Region this closed path paints, if any. */
  region?: RegionKind;
  /** Whether the renderer should draw a line for it (some regions are line-less, e.g. pupils in classic). */
  line: boolean;
  /** Draw the line as an open path even though the region is closed (ears join the face). */
  openLine?: boolean;
  /** Clip both the region and the line to another closed path (iris inside the eye). */
  clipTo?: string;
  /** Fill the shape solid in the line colour (Pattachitra's ink-black hair). */
  solid?: boolean;
  /**
   * Region paint layer: 0 = template regions in document order (Kamalini templates), 1 = the
   * person and kind-ordered regions (default), 2 = kit border.
   */
  layer?: 0 | 1 | 2;
  /** Closed, region-less: inside it the person's regions give way to the template beneath. */
  restore?: boolean;
}

export interface FeatureGeometry {
  paths: FeaturePath[];
}
