import type { Pt } from "./vec";

/** Chaikin corner cutting. Closed rings stay closed; open chains keep their end points. */
export function chaikin(points: readonly Pt[], closed: boolean, passes = 2): Pt[] {
  let pts = points.map((p) => [p[0], p[1]] as Pt);
  for (let k = 0; k < passes; k++) {
    const n = pts.length;
    if (n < 3) return pts;
    const out: Pt[] = [];
    if (!closed) out.push(pts[0]!);
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % n]!;
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    if (!closed) out.push(pts[n - 1]!);
    pts = out;
  }
  return pts;
}
