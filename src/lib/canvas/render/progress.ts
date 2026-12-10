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
