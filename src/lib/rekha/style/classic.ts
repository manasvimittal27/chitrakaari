/** "classic": one clean tapered line per feature. */
import type { Pt } from "../math/vec";
import { lineSpec } from "./kit";
import { registerRenderer, type StyleRenderer } from "./renderer";
import { dedupe, strokeOutline, taperWidths } from "./stroke-outline";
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
      rings.push(...strokeOutline(pts, widths, closed));
    }
    return { id: path.id, rings, clipTo: path.clipTo };
  },
};

registerRenderer(classicRenderer);
