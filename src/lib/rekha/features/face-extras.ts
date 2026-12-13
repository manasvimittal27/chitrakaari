/**
 * Face extras for Chitrakaari's own styles (Kamalini): dreamy closed eyes with lashes, a bindi
 * and soft cheek-blush regions. All placed from the (caricatured) landmarks, so they follow the
 * person's real face; output px like every FeaturePath.
 */
import type { FaceExtras } from "../../kits/compiled";
import { apply, type Similarity } from "../math/similarity";
import type { Pt } from "../math/vec";
import { orient } from "../math/polygon";
import { type EyeIdx, LEFT_EYE, RIGHT_EYE } from "../landmarks/indices";
import { circle, curve } from "./curves";
import type { FeaturePath } from "./types";

export type EyeStyle = "photo" | "closed";

export interface ExtrasInput {
  canon: readonly Pt[];
  T: Similarity;
  extras: FaceExtras;
}

const IRIS_R = 468;
const IRIS_L = 473;
const BROW_INNER_R = 107;
const BROW_INNER_L = 336;
const MOUTH_R = 61;
const MOUTH_L = 291;

/** Distance between the iris centres in output px. */
export function eyeDistance(canon: readonly Pt[], T: Similarity): number {
  const a = apply(T, canon[IRIS_L]!);
  const b = apply(T, canon[IRIS_R]!);
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * One closed eye: an arc between the corners through the blend of the upper and lower lids
 * (closedSag 0 = upper lid, 1 = lower lid), plus lashes on the outer two thirds pointing down
 * and outward.
 */
export function closedEye(
  side: "r" | "l",
  canon: readonly Pt[],
  T: Similarity,
  x: Pick<FaceExtras, "closedSag" | "lashCount" | "lashLength">,
): FeaturePath[] {
  const eye: EyeIdx = side === "r" ? RIGHT_EYE : LEFT_EYE;
  const sag = x.closedSag;
  const row = eye.upper.map((u, i) => {
    const a = canon[u]!;
    const b = canon[eye.lower[i]!]!;
    return [a[0] + (b[0] - a[0]) * sag, a[1] + (b[1] - a[1]) * sag] as Pt;
  });
  const arc = curve(row, false, T); // outer -> inner
  const out: FeaturePath[] = [
    { id: `lid-closed-${side}`, feature: "upper_lid", closed: false, points: arc, line: true },
  ];
  if (x.lashCount <= 0 || arc.length < 4) return out;
  const outer = arc[0]!;
  const inner = arc[arc.length - 1]!;
  const width = Math.hypot(inner[0] - outer[0], inner[1] - outer[1]);
  const down: Pt = normalize([-T.b, T.a]);
  const outward: Pt = normalize([outer[0] - inner[0], outer[1] - inner[1]]);
  const L = width * x.lashLength;
  // arc-length positions on the outer two thirds
  const cum = [0];
  for (let i = 1; i < arc.length; i++)
    cum.push(cum[i - 1]! + Math.hypot(arc[i]![0] - arc[i - 1]![0], arc[i]![1] - arc[i - 1]![1]));
  const total = cum[cum.length - 1]!;
  for (let k = 0; k < x.lashCount; k++) {
    const t = 0.06 + (k / Math.max(1, x.lashCount - 1)) * 0.58;
    const p = at(arc, cum, t * total);
    // outer lashes lean out more and are a little longer
    const lean = 0.85 - t * 0.9;
    const dir = normalize([down[0] + outward[0] * lean, down[1] + outward[1] * lean]);
    const len = L * (1.1 - t * 0.5);
    const mid: Pt = [
      p[0] + dir[0] * len * 0.55 + outward[0] * len * 0.12,
      p[1] + dir[1] * len * 0.55 + outward[1] * len * 0.12,
    ];
    const end: Pt = [
      p[0] + dir[0] * len + outward[0] * len * 0.3,
      p[1] + dir[1] * len + outward[1] * len * 0.3,
    ];
    out.push({
      id: `lash-${side}-${k}`,
      feature: "lash",
      closed: false,
      points: [p, mid, end],
      line: true,
    });
  }
  return out;
}

/** The bindi: a small circle above the brow midpoint. */
export function bindi(canon: readonly Pt[], T: Similarity, x: FaceExtras): FeaturePath | null {
  if (x.bindi <= 0) return null;
  const iod = eyeDistance(canon, T);
  const a = apply(T, canon[BROW_INNER_R]!);
  const b = apply(T, canon[BROW_INNER_L]!);
  const up: Pt = normalize([T.b, -T.a]);
  const c: Pt = [
    (a[0] + b[0]) / 2 + up[0] * x.bindiRaise * iod,
    (a[1] + b[1]) / 2 + up[1] * x.bindiRaise * iod,
  ];
  return {
    id: "bindi",
    feature: "bindi",
    closed: true,
    points: orient(circle(c, x.bindi * iod, 32), true),
    region: "bindi",
    line: true,
  };
}

/** Two soft blush ellipses on the cheeks, as line-less regions clipped to the face. */
export function blush(canon: readonly Pt[], T: Similarity, x: FaceExtras): FeaturePath[] {
  if (x.blush <= 0) return [];
  const iod = eyeDistance(canon, T);
  const down: Pt = normalize([-T.b, T.a]);
  const across: Pt = normalize([T.a, T.b]);
  const out: FeaturePath[] = [];
  for (const [side, iris, mouth, sgn] of [
    ["r", IRIS_R, MOUTH_R, -1],
    ["l", IRIS_L, MOUTH_L, 1],
  ] as const) {
    const e = apply(T, canon[iris]!);
    const m = apply(T, canon[mouth]!);
    const c: Pt = [
      e[0] + (m[0] - e[0]) * 0.55 + across[0] * sgn * 0.14 * iod,
      e[1] + (m[1] - e[1]) * 0.55 + across[1] * sgn * 0.14 * iod,
    ];
    const rx = x.blush * iod;
    const ry = rx * 0.72;
    const pts: Pt[] = [];
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) * Math.PI * 2;
      const u = Math.cos(t) * rx;
      const v = Math.sin(t) * ry;
      pts.push([c[0] + across[0] * u + down[0] * v, c[1] + across[1] * u + down[1] * v]);
    }
    out.push({
      id: `cheek-${side}`,
      feature: "fine",
      closed: true,
      points: orient(pts, true),
      region: "cheek",
      line: x.blushLine,
      clipTo: "face",
    });
  }
  return out;
}

function at(pts: readonly Pt[], cum: readonly number[], s: number): Pt {
  for (let i = 1; i < pts.length; i++) {
    if (cum[i]! >= s) {
      const t = (s - cum[i - 1]!) / Math.max(1e-6, cum[i]! - cum[i - 1]!);
      const a = pts[i - 1]!;
      const b = pts[i]!;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
  }
  return pts[pts.length - 1]!;
}

function normalize(p: Pt): Pt {
  const l = Math.hypot(p[0], p[1]) || 1;
  return [p[0] / l, p[1] / l];
}
