import type { RegionLookup } from "./regions";
import type { Rect, Surface } from "./surface";

/** Fill a region (and the line pixels it owns) with an opaque colour. Returns the dirty rect. */
export function fillRegion(
  s: Surface,
  l: RegionLookup,
  region: number,
  color: number,
): Rect | null {
  const bbox = l.bbox.get(region);
  if (!bbox) return null;
  const [bx, by, bw, bh] = bbox;
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  const d = s.data;
  for (let y = by; y < by + bh; y++) {
    let i = y * s.width + bx;
    for (let x = 0; x < bw; x++, i++) {
      if (l.owner[i] !== region) continue;
      const o = i * 4;
      d[o] = r;
      d[o + 1] = g;
      d[o + 2] = b;
      d[o + 3] = 255;
    }
  }
  return bbox;
}
