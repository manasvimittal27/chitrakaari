import { BACKGROUND_ID } from "../../rekha/raster/regions";
import type { Command } from "../log/types";
import type { RegionLookup } from "./regions";

/** "72% painted": area of filled regions over the area of all regions except the background. */
export function paintedShare(applied: readonly Command[], l: RegionLookup): number {
  const filled = new Set<number>();
  for (const c of applied) if (c.t === "fill" && c.region !== BACKGROUND_ID) filled.add(c.region);
  let total = 0;
  let done = 0;
  for (const [id, a] of l.area) {
    if (id === BACKGROUND_ID) continue;
    total += a;
    if (filled.has(id)) done += a;
  }
  return total ? done / total : 0;
}

/**
 * Share of the picture (everything except the background) that has paint on it, sampled on a
 * 4 px grid so it costs ~1 ms at 2048 x 2560. Counts fills and brush work alike.
 */
export function paintedPixelShare(
  paintAlpha: Uint8ClampedArray,
  l: RegionLookup,
  step = 4,
): number {
  let total = 0;
  let done = 0;
  for (let y = 0; y < l.height; y += step) {
    for (let x = 0; x < l.width; x += step) {
      const i = y * l.width + x;
      const id = l.owner[i]!;
      if (id === BACKGROUND_ID) continue;
      total++;
      if (paintAlpha[i * 4 + 3]! >= 128) done++;
    }
  }
  return total ? done / total : 0;
}
