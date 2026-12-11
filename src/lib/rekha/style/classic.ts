/**
 * "classic": one clean tapered line per feature (the line renderer every kit uses). Kits change
 * it only through data: weight, taper, tip, wobble and the double-line offset.
 */
import { orient } from "../math/polygon";
import type { Pt } from "../math/vec";
import { lineSpec } from "./kit";
import { registerRenderer, type StyleRenderer } from "./renderer";
import { dedupe, offsetLine, strokeOutline, taperWidths } from "./stroke-outline";
import { wobble } from "./wobble";

export const classicRenderer: StyleRenderer = {
  slug: "classic",
  renderFeature(path, kit, rng) {
    if (!path.line) return null;
    const spec = lineSpec(kit, path.feature);
    const rings: Pt[][] = [];
    const closed = path.closed && !path.openLine;
    for (const src of [path.points, ...(path.holes ?? [])]) {
      const pts = dedupe(
        wobble(src, spec.wobble.amplitude, spec.wobble.wavelength, rng, closed),
        closed,
      );
      if (pts.length < 2) continue;
      const widths = taperWidths(pts, spec.weight, spec.taper, spec.tip, closed);
      if (spec.doubleLine > 0 && extent(pts) > spec.doubleLine * 6) {
        // two parallel lines straddling the path (Madhubani's bharni outline)
        const h = spec.doubleLine / 2;
        rings.push(...strokeOutline(offsetLine(pts, h, closed), widths, closed));
        rings.push(...strokeOutline(offsetLine(pts, -h, closed), widths, closed));
      } else {
        rings.push(...strokeOutline(pts, widths, closed));
      }
    }
    return path.feature === "border"
      ? { id: path.id, rings, frame: true }
      : { id: path.id, rings, clipTo: path.clipTo };
  },
  renderSolid(path) {
    if (!path.solid || !path.closed) return null;
    const rings = [
      orient(path.points.slice(), true),
      ...(path.holes ?? []).map((h) => orient(h.slice(), false)),
    ];
    return { id: `${path.id}-ink`, rings, separate: true };
  },
};

function extent(pts: readonly Pt[]): number {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return Math.min(x1 - x0, y1 - y0) + Math.max(x1 - x0, y1 - y0) * 0.25;
}

registerRenderer(classicRenderer);
