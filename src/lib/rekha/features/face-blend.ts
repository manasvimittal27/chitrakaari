/**
 * The landmark face oval is stable at the jaw and chin but sits below the hairline at the top; the
 * mask face contour is right at the top (where hair meets skin) but noisy at the jaw. Blend them by
 * angle around the nose tip: oval over the lower 200 degrees (ear to ear through the chin), mask over
 * the top, with a 30 degree cosine cross-fade each side.
 */
import { area } from "../math/polygon";
import type { Pt } from "../math/vec";

export const BLEND_SAMPLES = 128;
const LOWER_HALF_ANGLE = (100 * Math.PI) / 180;
const FADE = (30 * Math.PI) / 180;
/** At the top, the face reaches at least this share of the landmark oval's radius. */
export const MIN_TOP_SHARE = 0.8;

/** Farthest intersection of the ray c + t*d (t > 0) with the ring, or null. */
export function rayHit(ring: readonly Pt[], c: Pt, d: Pt): number | null {
  let best: number | null = null;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const den = d[0] * ey - d[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const ax = a[0] - c[0];
    const ay = a[1] - c[1];
    const t = (ax * ey - ay * ex) / den;
    const u = (ax * d[1] - ay * d[0]) / den;
    if (t > 0 && u >= 0 && u <= 1 && (best === null || t > best)) best = t;
  }
  return best;
}

/** Weight of the landmark oval at angle `phi` away from "down" (0 = chin direction). */
export function ovalWeight(phi: number): number {
  const a = Math.abs(phi);
  if (a <= LOWER_HALF_ANGLE) return 1;
  if (a >= LOWER_HALF_ANGLE + FADE) return 0;
  return 0.5 + 0.5 * Math.cos(((a - LOWER_HALF_ANGLE) / FADE) * Math.PI);
}

/**
 * @param oval   landmark face oval (output px, closed)
 * @param mask   mask face contour (output px, closed) or null
 * @param centre nose tip (output px)
 * @param down   unit vector pointing from the eyes towards the chin (output px)
 */
export function blendFace(
  oval: readonly Pt[],
  mask: readonly Pt[] | null,
  centre: Pt,
  down: Pt,
): Pt[] {
  const useMask = mask && area(mask) >= 0.3 * area(oval) ? mask : null;
  const out: Pt[] = [];
  const base = Math.atan2(down[1], down[0]);
  for (let k = 0; k < BLEND_SAMPLES; k++) {
    const phi = -Math.PI + (k / BLEND_SAMPLES) * 2 * Math.PI; // relative to down
    const th = base + phi;
    const d: Pt = [Math.cos(th), Math.sin(th)];
    const ro = rayHit(oval, centre, d);
    const rm = useMask ? rayHit(useMask, centre, d) : null;
    let r: number | null;
    if (ro === null) r = rm;
    else if (rm === null) r = ro;
    else {
      const w = ovalWeight(phi);
      // Never let a low hairline in the mask cut through the brows and eyes.
      r = w * ro + (1 - w) * Math.max(rm, MIN_TOP_SHARE * ro);
    }
    if (r !== null) out.push([centre[0] + d[0] * r, centre[1] + d[1] * r]);
  }
  return out;
}
