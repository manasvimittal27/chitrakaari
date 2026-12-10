/**
 * Region lookup for the studio: the region map plus, for every line pixel (id 0), the region that
 * owns it (nearest non-line pixel, two-pass chamfer distance transform, ties to the lower id).
 * A fill paints its region and the line pixels it owns, under the line layer, so fills meet the
 * line with no white fringe and never cross it.
 */
import { LINE_ID } from "../../rekha/raster/regions";
import type { Rect } from "./surface";

export interface RegionLookup {
  width: number;
  height: number;
  ids: Uint16Array;
  /** ids with line pixels replaced by their owner. */
  owner: Uint16Array;
  /** Bounding box of each owner id (including owned line pixels). */
  bbox: Map<number, Rect>;
  /** Pixel count per owner id. */
  area: Map<number, number>;
}

export function buildRegionLookup(ids: Uint16Array, width: number, height: number): RegionLookup {
  const n = width * height;
  const owner = new Uint16Array(ids);
  const dist = new Uint32Array(n);
  const INF = 0xffffffff;
  for (let i = 0; i < n; i++) dist[i] = ids[i] === LINE_ID ? INF : 0;
  const relax = (i: number, j: number, w: number) => {
    const dj = dist[j]!;
    if (dj === INF) return;
    const nd = dj + w;
    if (nd < dist[i]! || (nd === dist[i]! && owner[j]! < owner[i]!)) {
      dist[i] = nd;
      owner[i] = owner[j]!;
    }
  };
  // forward pass
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (dist[i] === 0) continue;
      if (x > 0) relax(i, i - 1, 3);
      if (y > 0) {
        relax(i, i - width, 3);
        if (x > 0) relax(i, i - width - 1, 4);
        if (x < width - 1) relax(i, i - width + 1, 4);
      }
    }
  }
  // backward pass
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (dist[i] === 0) continue;
      if (x < width - 1) relax(i, i + 1, 3);
      if (y < height - 1) {
        relax(i, i + width, 3);
        if (x < width - 1) relax(i, i + width + 1, 4);
        if (x > 0) relax(i, i + width - 1, 4);
      }
    }
  }
  const box = new Map<number, [number, number, number, number]>();
  const area = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const id = owner[i]!;
    if (id === LINE_ID) continue;
    const x = i % width;
    const y = (i - x) / width;
    const b = box.get(id);
    if (!b) box.set(id, [x, y, x, y]);
    else {
      if (x < b[0]) b[0] = x;
      if (x > b[2]) b[2] = x;
      if (y > b[3]) b[3] = y;
    }
    area.set(id, (area.get(id) ?? 0) + 1);
  }
  const bbox = new Map<number, Rect>();
  for (const [id, b] of box) bbox.set(id, [b[0], b[1], b[2] - b[0] + 1, b[3] - b[1] + 1]);
  return { width, height, ids, owner, bbox, area };
}

/** Region (owner) at an artwork-space point, or null outside the picture. */
export function regionAt(l: RegionLookup, x: number, y: number): number | null {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= l.width || iy >= l.height) return null;
  const id = l.owner[iy * l.width + ix]!;
  return id === LINE_ID ? null : id;
}
