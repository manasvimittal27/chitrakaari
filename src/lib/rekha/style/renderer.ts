import type { FeaturePath } from "../features/types";
import type { Rng } from "../math/rng";
import type { Pt } from "../math/vec";
import type { StyleKit } from "./kit";

export interface RenderedLine {
  /** Feature path id this line belongs to. */
  id: string;
  /** Filled rings (non-zero) making up the line. */
  rings: Pt[][];
  /** Clip the line to this closed path id (iris inside the eye). */
  clipTo?: string;
  /** Rasterise on its own (not in the shared non-zero pass): solid ink fills. */
  separate?: boolean;
  /** Border line: drawn outside the portrait window too. */
  frame?: boolean;
}

export interface StyleRenderer {
  slug: string;
  renderFeature(path: FeaturePath, kit: StyleKit, rng: Rng): RenderedLine | null;
  /** Solid ink fill for paths marked `solid` (drawn under the outline). */
  renderSolid?(path: FeaturePath, kit: StyleKit): RenderedLine | null;
}

const registry = new Map<string, StyleRenderer>();

export function registerRenderer(r: StyleRenderer) {
  registry.set(r.slug, r);
}

export function getRenderer(slug: string): StyleRenderer {
  const r = registry.get(slug);
  if (!r) throw new Error(`unknown style renderer "${slug}"`);
  return r;
}
