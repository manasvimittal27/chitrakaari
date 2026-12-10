import { flatten } from "../math/bezier";
import { catmullRom } from "../math/catmull-rom";
import { apply, type Similarity } from "../math/similarity";
import type { Pt } from "../math/vec";

/** Smooth curve through canonical-frame points, flattened in output px. */
export function curve(
  points: readonly Pt[],
  closed: boolean,
  canonToOut: Similarity,
  step = 2.5,
): Pt[] {
  const out = points.map((p) => apply(canonToOut, p));
  return flatten(catmullRom(out, closed), step, closed);
}

export const pick = (pts: readonly Pt[], idx: readonly number[]) => idx.map((i) => pts[i]!);

/** Two open curves sharing end points joined into one closed ring (sharp corners kept). */
export function joinRows(top: Pt[], bottom: Pt[]): Pt[] {
  return [...top, ...bottom.slice(1, -1).reverse()];
}

/** Circle as a polygon (output px). */
export function circle(c: Pt, r: number, n = 48): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]);
  }
  return out;
}
