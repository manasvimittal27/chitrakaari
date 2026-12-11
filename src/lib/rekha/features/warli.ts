/**
 * Warli figure rule (faceRules.figure = "warli-geometric"): no facial features. The head is a
 * circle sized from the face, the body two triangles meeting at the waist, the shoulders as wide
 * as the person's own (read from the body silhouette). The person's hair silhouette is kept, so a
 * bun or a plait still reads as them.
 *
 *   r      = 0.45 × mean(face width at the cheeks, chin-to-forehead height)
 *   head   = circle(face-oval centroid, r)
 *   top    = head bottom + 0.12 r          (shoulder line)
 *   waist  = chin + 1.6 × face height      (triangles meet here)
 *   feet   = waist + 1.4 × face height     (lower triangle base, 0.8 × shoulder width)
 */
import { pointInRing } from "../math/polygon";
import type { Pt } from "../math/vec";
import type { Silhouettes } from "../silhouette/silhouettes";
import { circle } from "./curves";
import { densify } from "./hair";
import type { FeaturePath } from "./types";

export interface WarliInput {
  ovalOut: readonly Pt[];
  chin: Pt;
  forehead: Pt;
  cheekR: Pt;
  cheekL: Pt;
  down: Pt;
  silhouettes: Silhouettes;
  /** Lowest y the figure may reach (bottom of the portrait window). */
  bottom: number;
}

export interface WarliFigure {
  paths: FeaturePath[];
  head: { c: Pt; r: number };
  shoulders: [Pt, Pt];
  waist: Pt;
}

/** Widest extent of the body silhouette along `right` through `p` (or null). */
function bodyWidthAt(p: Pt, right: Pt, sil: Silhouettes, maxR: number): [number, number] | null {
  const rings = [sil.clothes?.outer, ...sil.skin.map((s) => s.outer)].filter((r): r is Pt[] => !!r);
  if (!rings.length) return null;
  let lo = 0;
  let hi = 0;
  let found = false;
  for (let t = -maxR; t <= maxR; t += 4) {
    const q: Pt = [p[0] + right[0] * t, p[1] + right[1] * t];
    if (rings.some((r) => pointInRing(q, r))) {
      found = true;
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
  }
  return found ? [lo, hi] : null;
}

export function warliFigure(w: WarliInput): WarliFigure {
  const n = w.ovalOut.length;
  const c: Pt = [
    w.ovalOut.reduce((s, p) => s + p[0], 0) / n,
    w.ovalOut.reduce((s, p) => s + p[1], 0) / n,
  ];
  const faceW = Math.hypot(w.cheekL[0] - w.cheekR[0], w.cheekL[1] - w.cheekR[1]);
  const faceH = Math.hypot(w.chin[0] - w.forehead[0], w.chin[1] - w.forehead[1]);
  const r = 0.5 * ((faceW + faceH) / 2);
  const d = w.down;
  const right: Pt = [-d[1], d[0]];
  const along = (p: Pt, k: number): Pt => [p[0] + d[0] * k, p[1] + d[1] * k];
  const side = (p: Pt, k: number): Pt => [p[0] + right[0] * k, p[1] + right[1] * k];

  const top = along(c, r * 1.12);
  const probe = along(w.chin, 0.35 * faceH);
  const span = bodyWidthAt(probe, right, w.silhouettes, faceW * 2.5);
  const half = span ? Math.max(r * 1.1, Math.min(r * 1.6, (span[1] - span[0]) / 2)) : r * 1.4;
  const sL = side(top, -half);
  const sR = side(top, half);
  // fit the body inside the frame: the portrait crop usually ends below the shoulders
  const avail = Math.max(faceH, (w.bottom - w.chin[1]) / Math.max(0.5, d[1]));
  const waist = along(w.chin, Math.min(1.6 * faceH, 0.5 * avail));
  const feet = along(waist, Math.min(1.4 * faceH, 0.36 * avail));
  const fL = side(feet, -half * 0.8);
  const fR = side(feet, half * 0.8);

  const ring = (pts: Pt[]): Pt[] => {
    const out: Pt[] = [];
    for (let i = 0; i < pts.length; i++)
      out.push(...densify(pts[i]!, pts[(i + 1) % pts.length]!, 16).slice(0, -1));
    return out;
  };
  // arms: shoulder -> elbow -> hand, bent like the classic Warli dancer
  const elbowL = side(along(sL, faceH * 0.7), -faceW * 0.45);
  const handL = side(along(elbowL, -faceH * 0.5), -faceW * 0.2);
  const elbowR = side(along(sR, faceH * 0.7), faceW * 0.45);
  const handR = side(along(elbowR, -faceH * 0.5), faceW * 0.2);
  const leg = Math.min(faceH * 0.9, 0.12 * avail);
  const legL = along(side(fL, half * 0.25), leg);
  const legR = along(side(fR, -half * 0.25), leg);

  const paths: FeaturePath[] = [
    {
      id: "body-lower",
      feature: "clothes",
      closed: true,
      points: ring([waist, fR, fL]),
      region: "clothes",
      line: true,
    },
    {
      id: "body-upper",
      feature: "clothes",
      closed: true,
      points: ring([sL, sR, waist]),
      region: "clothes",
      line: true,
    },
    {
      id: "face",
      feature: "face",
      closed: true,
      points: circle(c, r, 96),
      region: "face",
      line: true,
    },
    {
      id: "arm-l",
      feature: "skin",
      closed: false,
      points: [...densify(sL, elbowL, 16), ...densify(elbowL, handL, 16).slice(1)],
      line: true,
    },
    {
      id: "arm-r",
      feature: "skin",
      closed: false,
      points: [...densify(sR, elbowR, 16), ...densify(elbowR, handR, 16).slice(1)],
      line: true,
    },
    {
      id: "leg-l",
      feature: "skin",
      closed: false,
      points: densify(side(fL, half * 0.25), legL, 16),
      line: true,
    },
    {
      id: "leg-r",
      feature: "skin",
      closed: false,
      points: densify(side(fR, -half * 0.25), legR, 16),
      line: true,
    },
  ];
  // the clockwise orientation the region map expects
  for (const p of paths) if (p.closed) p.points = orientCw(p.points);
  return { paths, head: { c, r }, shoulders: [sL, sR], waist };
}

function orientCw(r: Pt[]): Pt[] {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!;
    const b = r[(i + 1) % r.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s > 0 ? r : r.slice().reverse();
}
