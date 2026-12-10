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
}

export interface StyleRenderer {
  slug: string;
  renderFeature(path: FeaturePath, kit: StyleKit, rng: Rng): RenderedLine | null;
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
