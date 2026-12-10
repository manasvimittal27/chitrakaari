/**
 * Pure-TypeScript scanline polygon rasteriser (non-zero winding).
 *
 * Why not Canvas 2D: its anti-aliasing differs between browsers and it cannot draw without
 * anti-aliasing, so it can neither guarantee "one region per pixel" nor identical pixels on every
 * device. This rasteriser is deterministic (IEEE arithmetic only, no trig) and runs in Node for tests.
 *
 * Two modes:
 *  - binary: a pixel is inside when its centre is inside (region maps, clip masks)
 *  - coverage: `sub` sample rows per pixel, exact horizontal coverage (lines, brush strokes)
 */
import type { Pt } from "../math/vec";

interface Edge {
  x0: number;
  y0: number;
  dxdy: number;
  y1: number;
  dir: 1 | -1;
  first: number; // first sample index
  last: number; // last sample index (inclusive)
}

function buildEdges(rings: readonly (readonly Pt[])[], sub: number, maxSample: number): Edge[] {
  const edges: Edge[] = [];
  for (const ring of rings) {
    const n = ring.length;
    if (n < 3) continue;
    for (let i = 0; i < n; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % n]!;
      if (a[1] === b[1]) continue;
      const down = a[1] < b[1];
      const top = down ? a : b;
      const bot = down ? b : a;
      if (!Number.isFinite(top[0]) || !Number.isFinite(top[1]) || !Number.isFinite(bot[1]))
        continue;
      const first = Math.max(0, Math.ceil(top[1] * sub - 0.5));
      const last = Math.min(maxSample, Math.ceil(bot[1] * sub - 0.5) - 1);
      if (last < first) continue;
      edges.push({
        x0: top[0],
        y0: top[1],
        dxdy: (bot[0] - top[0]) / (bot[1] - top[1]),
        y1: bot[1],
        dir: down ? 1 : -1,
        first,
        last,
      });
    }
  }
  edges.sort((p, q) => p.first - q.first || p.x0 - q.x0);
  return edges;
}

/**
 * Calls `span(sample, xa, xb)` for every inside span of every sample row, in row order then x order.
 * Sample row s sits at y = (s + 0.5) / sub. Rows outside [rowStart, rowEnd) in pixels are skipped.
 */
export function scanSpans(
  rings: readonly (readonly Pt[])[],
  height: number,
  sub: number,
  span: (sample: number, xa: number, xb: number) => void,
) {
  const maxSample = height * sub - 1;
  const edges = buildEdges(rings, sub, maxSample);
  if (!edges.length) return;
  let next = 0;
  let active: Edge[] = [];
  const xs: number[] = [];
  const ds: number[] = [];
  const startSample = edges[0]!.first;
  for (let s = startSample; s <= maxSample; s++) {
    while (next < edges.length && edges[next]!.first === s) active.push(edges[next++]!);
    if (active.length) {
      active = active.filter((e) => e.last >= s);
    }
    if (!active.length) {
      if (next >= edges.length) break;
      s = edges[next]!.first - 1;
      continue;
    }
    const y = (s + 0.5) / sub;
    xs.length = 0;
    ds.length = 0;
    for (const e of active) {
      const x = e.x0 + (y - e.y0) * e.dxdy;
      // insertion sort (rows are nearly sorted already)
      let k = xs.length;
      xs.push(x);
      ds.push(e.dir);
      while (k > 0 && (xs[k - 1]! > x || (xs[k - 1] === x && ds[k - 1]! > ds[k]!))) {
        xs[k] = xs[k - 1]!;
        ds[k] = ds[k - 1]!;
        xs[k - 1] = x;
        ds[k - 1] = e.dir;
        k--;
      }
    }
    let wind = 0;
    let start = 0;
    for (let i = 0; i < xs.length; i++) {
      const before = wind;
      wind += ds[i]!;
      if (before === 0 && wind !== 0) start = xs[i]!;
      else if (before !== 0 && wind === 0 && xs[i]! > start) span(s, start, xs[i]!);
    }
  }
}

/** Write `value` into every pixel whose centre is inside the shape. Returns pixels written. */
export function fillBinary(
  rings: readonly (readonly Pt[])[],
  width: number,
  height: number,
  out: { [i: number]: number },
  value: number,
  where?: (index: number) => boolean,
): number {
  let count = 0;
  scanSpans(rings, height, 1, (row, xa, xb) => {
    const i0 = Math.max(0, Math.ceil(xa - 0.5));
    const i1 = Math.min(width, Math.ceil(xb - 0.5));
    const base = row * width;
    for (let i = i0; i < i1; i++) {
      if (where && !where(base + i)) continue;
      out[base + i] = value;
      count++;
    }
  });
  return count;
}

/**
 * Anti-aliased coverage (0..255) of the union of `rings`, combined into `out` with max().
 * `sub` sample rows per pixel (4 by default) and exact coverage along x.
 */
export function fillCoverage(
  rings: readonly (readonly Pt[])[],
  width: number,
  height: number,
  out: Uint8Array | Uint8ClampedArray,
  sub = 4,
) {
  const row = new Float32Array(width + 1);
  let currentRow = -1;
  let minI = width;
  let maxI = -1;
  const w = 1 / sub;
  const flush = () => {
    if (currentRow < 0 || maxI < minI) return;
    const base = currentRow * width;
    for (let i = minI; i <= maxI && i < width; i++) {
      const c = row[i]!;
      if (c > 0) {
        const v = Math.min(255, Math.round(c * 255));
        if (v > out[base + i]!) out[base + i] = v;
        row[i] = 0;
      }
    }
    minI = width;
    maxI = -1;
  };
  scanSpans(rings, height, sub, (sample, xa, xb) => {
    const r = Math.floor(sample / sub);
    if (r !== currentRow) {
      flush();
      currentRow = r;
    }
    const a = Math.max(0, xa);
    const b = Math.min(width, xb);
    if (b <= a) return;
    const ia = Math.floor(a);
    const ib = Math.min(width - 1, Math.floor(b));
    if (ia < minI) minI = ia;
    if (ib > maxI) maxI = ib;
    if (ia === ib) {
      row[ia] = row[ia]! + (b - a) * w;
      return;
    }
    row[ia] = row[ia]! + (ia + 1 - a) * w;
    for (let i = ia + 1; i < ib; i++) row[i] = row[i]! + w;
    if (ib < width) row[ib] = row[ib]! + (b - ib) * w;
  });
  flush();
}
