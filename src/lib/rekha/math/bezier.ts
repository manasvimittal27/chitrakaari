import { dist, type Pt } from "./vec";

/** One cubic Bezier segment: start, control 1, control 2, end. */
export type Cubic = [Pt, Pt, Pt, Pt];

export function pointAt([p0, p1, p2, p3]: Cubic, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ];
}

/**
 * Flatten a chain of cubics to a polyline. The step count per segment comes from the control
 * polygon length, so the result is deterministic and roughly `step` px apart.
 */
export function flatten(segments: readonly Cubic[], step = 2.5, closed = false): Pt[] {
  const out: Pt[] = [];
  segments.forEach((seg, i) => {
    const ctrl = dist(seg[0], seg[1]) + dist(seg[1], seg[2]) + dist(seg[2], seg[3]);
    const n = Math.min(96, Math.max(1, Math.ceil(ctrl / step)));
    if (i === 0) out.push([seg[0][0], seg[0][1]]);
    for (let k = 1; k <= n; k++) out.push(pointAt(seg, k / n));
  });
  if (closed && out.length > 1) out.pop(); // last point equals the first
  return out;
}
