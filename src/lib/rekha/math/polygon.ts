import type { Pt } from "./vec";

/** Signed area (shoelace). Positive = clockwise on screen (y down). */
export function signedArea(ring: readonly Pt[]): number {
  let s = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export const area = (ring: readonly Pt[]) => Math.abs(signedArea(ring));

/** Make a ring clockwise on screen (positive signed area with y down). */
export function orient(ring: Pt[], clockwise: boolean): Pt[] {
  const cw = signedArea(ring) > 0;
  return cw === clockwise ? ring : ring.slice().reverse();
}

export type BBox = [x: number, y: number, w: number, h: number];

export function bbox(points: readonly Pt[]): BBox {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    if (p[0] < x0) x0 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[0] > x1) x1 = p[0];
    if (p[1] > y1) y1 = p[1];
  }
  return points.length ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, 0, 0];
}

export function pointInRing(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function segIntersects(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True if any two non-adjacent edges of the polyline (or ring) properly cross. O(n²). */
export function selfIntersects(points: readonly Pt[], closed: boolean): boolean {
  const n = points.length;
  const edges = closed ? n : n - 1;
  for (let i = 0; i < edges; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    for (let j = i + 2; j < edges; j++) {
      if (closed && i === 0 && j === edges - 1) continue; // adjacent through the closing edge
      if (segIntersects(a, b, points[j]!, points[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

/** True if any edge of `a` properly crosses any edge of `b`. */
export function ringsCross(a: readonly Pt[], b: readonly Pt[], aClosed = true, bClosed = true) {
  const ea = aClosed ? a.length : a.length - 1;
  const eb = bClosed ? b.length : b.length - 1;
  for (let i = 0; i < ea; i++) {
    for (let j = 0; j < eb; j++) {
      if (segIntersects(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!)) return true;
    }
  }
  return false;
}

/** Resample a closed ring to `count` points evenly spaced by arc length, starting at ring[0]. */
export function resampleClosed(ring: readonly Pt[], count: number): Pt[] {
  const n = ring.length;
  const cum = [0];
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    cum.push(cum[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[n]!;
  const out: Pt[] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const s = (k / count) * total;
    while (seg < n - 1 && cum[seg + 1]! < s) seg++;
    const a = ring[seg]!;
    const b = ring[(seg + 1) % n]!;
    const l = cum[seg + 1]! - cum[seg]!;
    const t = l > 0 ? (s - cum[seg]!) / l : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}
