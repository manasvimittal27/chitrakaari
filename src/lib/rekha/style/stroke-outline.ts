/**
 * Variable-width stroke -> filled polygon rings. Lines are emitted as filled outlines (not SVG
 * strokes) so the SVG, the line PNG and the region map's line pixels all come from one geometry.
 */
import type { Pt } from "../math/vec";

const MITER_LIMIT = 2;

export function normals(points: readonly Pt[], closed: boolean): Pt[] {
  const n = points.length;
  const segN: Pt[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    segN.push([dy / l, -dx / l]);
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = closed ? segN[(i - 1 + segs) % segs]! : segN[Math.max(0, i - 1)]!;
    const next = closed ? segN[i % segs]! : segN[Math.min(segs - 1, i)]!;
    let nx = prev[0] + next[0];
    let ny = prev[1] + next[1];
    const l = Math.hypot(nx, ny);
    if (l < 1e-9) {
      nx = next[0];
      ny = next[1];
    } else {
      nx /= l;
      ny /= l;
    }
    const cos = nx * next[0] + ny * next[1];
    const k = Math.min(MITER_LIMIT, 1 / Math.max(1 / MITER_LIMIT, cos));
    out.push([nx * k, ny * k]);
  }
  return out;
}

/** Drop consecutive duplicate points (zero-length segments break normals). */
export function dedupe(points: readonly Pt[], closed: boolean, eps = 0.05): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last[0] - p[0]) > eps || Math.abs(last[1] - p[1]) > eps) out.push(p);
  }
  if (closed && out.length > 2) {
    const a = out[0]!;
    const b = out[out.length - 1]!;
    if (Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps) out.pop();
  }
  return out;
}

/** Arc length at each point. */
export function arcLengths(points: readonly Pt[]): number[] {
  const s = [0];
  for (let i = 1; i < points.length; i++) {
    s.push(
      s[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]),
    );
  }
  return s;
}

/** Round cap around `c`, starting at c + r*n and turning through the forward side. */
function cap(c: Pt, n: Pt, r: number, steps = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i < steps; i++) {
    const t = (i / steps) * Math.PI;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    out.push([c[0] + r * (n[0] * cos + n[1] * sin), c[1] + r * (-n[0] * sin + n[1] * cos)]);
  }
  return out;
}

/**
 * Open path: one ring (left side forward, end cap, right side back, start cap).
 * Closed path: two rings (outer forward, inner reversed) so the non-zero rule leaves the inside empty.
 */
export function strokeOutline(
  points: readonly Pt[],
  widths: readonly number[],
  closed: boolean,
): Pt[][] {
  const n = points.length;
  if (n < 2) return [];
  const nm = normals(points, closed);
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const h = widths[i]! / 2;
    left.push([points[i]![0] + nm[i]![0] * h, points[i]![1] + nm[i]![1] * h]);
    right.push([points[i]![0] - nm[i]![0] * h, points[i]![1] - nm[i]![1] * h]);
  }
  if (closed) return [left, right.reverse()];
  const endN = nm[n - 1]!;
  const startN = nm[0]!;
  const en = Math.hypot(endN[0], endN[1]) || 1;
  const sn = Math.hypot(startN[0], startN[1]) || 1;
  return [
    [
      ...left,
      ...cap(points[n - 1]!, [endN[0] / en, endN[1] / en], widths[n - 1]! / 2),
      ...right.reverse(),
      ...cap(points[0]!, [-startN[0] / sn, -startN[1] / sn], widths[0]! / 2),
    ],
  ];
}

/** Smooth taper profile: 1 in the middle, `tip` at the ends. Closed paths do not taper. */
export function taperWidths(
  points: readonly Pt[],
  weight: number,
  taper: readonly [number, number],
  tip: number,
  closed: boolean,
): number[] {
  if (closed) return points.map(() => weight);
  const s = arcLengths(points);
  const L = s[s.length - 1]! || 1;
  const ease = (x: number) => x * x * (3 - 2 * x);
  return s.map((si) => {
    let f = 1;
    if (taper[0] > 0 && si < taper[0] * L) f = Math.min(f, ease(si / (taper[0] * L)));
    if (taper[1] > 0 && L - si < taper[1] * L) f = Math.min(f, ease((L - si) / (taper[1] * L)));
    return weight * (tip + (1 - tip) * f);
  });
}

/** The polyline moved `offset` px along its (mitred) normals; used for double lines. */
export function offsetLine(points: readonly Pt[], offset: number, closed: boolean): Pt[] {
  if (points.length < 2) return points.slice();
  const nm = normals(points, closed);
  return points.map((p, i) => [p[0] + nm[i]![0] * offset, p[1] + nm[i]![1] * offset] as Pt);
}
