import type { Cubic } from "./bezier";
import { dist, type Pt } from "./vec";

/**
 * Centripetal Catmull-Rom (alpha = 0.5) through `points`, returned as cubic Bezier segments
 * (Yuksel et al.). Centripetal parameterisation avoids cusps and self-loops on uneven spacing,
 * which matters for landmark rows where points bunch up at eye corners.
 */
export function catmullRom(points: readonly Pt[], closed: boolean): Cubic[] {
  const n = points.length;
  if (n < 2) return [];
  const at = (i: number): Pt => {
    if (closed) return points[((i % n) + n) % n]!;
    if (i < 0) return reflect(points[0]!, points[1]!);
    if (i >= n) return reflect(points[n - 1]!, points[n - 2]!);
    return points[i]!;
  };
  const count = closed ? n : n - 1;
  const out: Cubic[] = [];
  for (let i = 0; i < count; i++) {
    out.push(segment(at(i - 1), at(i), at(i + 1), at(i + 2)));
  }
  return out;
}

function reflect(p: Pt, q: Pt): Pt {
  return [2 * p[0] - q[0], 2 * p[1] - q[1]];
}

function segment(p0: Pt, p1: Pt, p2: Pt, p3: Pt): Cubic {
  // d^alpha with alpha = 0.5; d^(2 alpha) = d.
  const l01 = dist(p0, p1);
  const l12 = dist(p1, p2);
  const l23 = dist(p2, p3);
  const d1 = Math.sqrt(l01);
  const d2 = Math.sqrt(l12);
  const d3 = Math.sqrt(l23);
  let c1: Pt;
  let c2: Pt;
  if (d1 < 1e-6 || d2 < 1e-6) {
    c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
  } else {
    const k = 3 * d1 * (d1 + d2);
    const a = 2 * l01 + 3 * d1 * d2 + l12;
    c1 = [(l01 * p2[0] - l12 * p0[0] + a * p1[0]) / k, (l01 * p2[1] - l12 * p0[1] + a * p1[1]) / k];
  }
  if (d3 < 1e-6 || d2 < 1e-6) {
    c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
  } else {
    const k = 3 * d3 * (d3 + d2);
    const a = 2 * l23 + 3 * d3 * d2 + l12;
    c2 = [(l23 * p1[0] - l12 * p3[0] + a * p2[0]) / k, (l23 * p1[1] - l12 * p3[1] + a * p2[1]) / k];
  }
  return [p1, c1, c2, p2];
}
