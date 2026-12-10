import type { Pt } from "./vec";

function segDist2(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = a[0] + t * dx - p[0];
  const y = a[1] + t * dy - p[1];
  return x * x + y * y;
}

/** Ramer-Douglas-Peucker on an open polyline, iterative (no recursion depth limit). */
export function rdp(points: readonly Pt[], epsilon: number): Pt[] {
  const n = points.length;
  if (n <= 2) return points.map((p) => [p[0], p[1]] as Pt);
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const eps2 = epsilon * epsilon;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = segDist2(points[i]!, points[s]!, points[e]!);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > eps2) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push([points[i]![0], points[i]![1]]);
  return out;
}

/**
 * RDP on a closed ring: split at the point farthest from the first point so both halves are
 * simplified as open chains, then join.
 */
export function rdpClosed(ring: readonly Pt[], epsilon: number): Pt[] {
  const n = ring.length;
  if (n <= 3) return ring.map((p) => [p[0], p[1]] as Pt);
  let far = 0;
  let farD = -1;
  for (let i = 1; i < n; i++) {
    const dx = ring[i]![0] - ring[0]![0];
    const dy = ring[i]![1] - ring[0]![1];
    const d = dx * dx + dy * dy;
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const a = rdp(ring.slice(0, far + 1), epsilon);
  const b = rdp([...ring.slice(far), ring[0]!], epsilon);
  const out = [...a.slice(0, -1), ...b.slice(0, -1)];
  return out.length >= 3 ? out : ring.map((p) => [p[0], p[1]] as Pt);
}
