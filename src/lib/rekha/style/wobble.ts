import type { Rng } from "../math/rng";
import type { Pt } from "../math/vec";
import { arcLengths } from "./stroke-outline";

/**
 * Seeded low-frequency wobble along the normal: value noise every `wavelength` px, cosine
 * interpolated. Off in "classic" (amplitude 0); Phase 3 kits use it for a hand-drawn feel.
 */
export function wobble(
  points: readonly Pt[],
  amplitude: number,
  wavelength: number,
  rng: Rng,
  closed: boolean,
): Pt[] {
  if (amplitude <= 0 || points.length < 3) return points.slice();
  const s = arcLengths(points);
  const L = s[s.length - 1]!;
  const knots = Math.max(2, Math.ceil(L / wavelength) + 1);
  const vals = Array.from({ length: knots }, () => rng() * 2 - 1);
  if (closed) vals[knots - 1] = vals[0]!;
  const n = points.length;
  return points.map((p, i) => {
    const u = (s[i]! / Math.max(L, 1e-9)) * (knots - 1);
    const k = Math.min(knots - 2, Math.floor(u));
    const t = u - k;
    const w = (1 - Math.cos(t * Math.PI)) / 2;
    const off = amplitude * (vals[k]! * (1 - w) + vals[k + 1]! * w);
    const a = closed ? points[(i - 1 + n) % n]! : points[Math.max(0, i - 1)]!;
    const b = closed ? points[(i + 1) % n]! : points[Math.min(n - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [p[0] + (dy / l) * off, p[1] - (dx / l) * off] as Pt;
  });
}
