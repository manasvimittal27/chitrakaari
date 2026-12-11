import type { Pt } from "./vec";

/** x' = a*x - b*y + tx ; y' = b*x + a*y + ty  (uniform scale s = hypot(a, b), rotation atan2(b, a)) */
export interface Similarity {
  a: number;
  b: number;
  tx: number;
  ty: number;
}

export const IDENTITY: Similarity = { a: 1, b: 0, tx: 0, ty: 0 };

export function apply(t: Similarity, p: Pt): Pt {
  return [t.a * p[0] - t.b * p[1] + t.tx, t.b * p[0] + t.a * p[1] + t.ty];
}

export function invert(t: Similarity): Similarity {
  const d = t.a * t.a + t.b * t.b;
  if (d < 1e-24) throw new RangeError("degenerate similarity");
  const a = t.a / d;
  const b = -t.b / d;
  return { a, b, tx: -(a * t.tx - b * t.ty), ty: -(b * t.tx + a * t.ty) };
}

/** (t2 ∘ t1)(p) = t2(t1(p)) */
export function compose(t2: Similarity, t1: Similarity): Similarity {
  return {
    a: t2.a * t1.a - t2.b * t1.b,
    b: t2.b * t1.a + t2.a * t1.b,
    tx: t2.a * t1.tx - t2.b * t1.ty + t2.tx,
    ty: t2.b * t1.tx + t2.a * t1.ty + t2.ty,
  };
}

export const scaleOf = (t: Similarity) => Math.sqrt(t.a * t.a + t.b * t.b);

/**
 * Least-squares similarity mapping `from` onto `to` (Umeyama / Procrustes without reflection).
 * Closed form in 2D, no iteration, deterministic.
 */
export function fitSimilarity(from: readonly Pt[], to: readonly Pt[]): Similarity {
  const n = Math.min(from.length, to.length);
  if (n < 2) throw new RangeError("need at least two point pairs");
  let fx = 0;
  let fy = 0;
  let tx = 0;
  let ty = 0;
  for (let i = 0; i < n; i++) {
    fx += from[i]![0];
    fy += from[i]![1];
    tx += to[i]![0];
    ty += to[i]![1];
  }
  fx /= n;
  fy /= n;
  tx /= n;
  ty /= n;
  let sxx = 0; // sum of (from·to)
  let sxy = 0; // sum of (from × to)
  let ff = 0;
  for (let i = 0; i < n; i++) {
    const ax = from[i]![0] - fx;
    const ay = from[i]![1] - fy;
    const bx = to[i]![0] - tx;
    const by = to[i]![1] - ty;
    sxx += ax * bx + ay * by;
    sxy += ax * by - ay * bx;
    ff += ax * ax + ay * ay;
  }
  if (ff < 1e-24) throw new RangeError("degenerate source points");
  const a = sxx / ff;
  const b = sxy / ff;
  return { a, b, tx: tx - (a * fx - b * fy), ty: ty - (b * fx + a * fy) };
}

/**
 * Weighted least-squares similarity (weighted Umeyama, no reflection). Same closed form as
 * fitSimilarity with per-pair weights; fitSimilarity is kept separate so Phase 2 output stays
 * byte-identical.
 */
export function fitSimilarityWeighted(
  from: readonly Pt[],
  to: readonly Pt[],
  weights: readonly number[],
): Similarity {
  const n = Math.min(from.length, to.length, weights.length);
  if (n < 2) throw new RangeError("need at least two point pairs");
  let W = 0;
  let fx = 0;
  let fy = 0;
  let tx = 0;
  let ty = 0;
  for (let i = 0; i < n; i++) {
    const w = weights[i]!;
    if (!(w >= 0)) throw new RangeError("weights must be >= 0");
    W += w;
    fx += w * from[i]![0];
    fy += w * from[i]![1];
    tx += w * to[i]![0];
    ty += w * to[i]![1];
  }
  if (W <= 0) throw new RangeError("weights sum to zero");
  fx /= W;
  fy /= W;
  tx /= W;
  ty /= W;
  let sxx = 0;
  let sxy = 0;
  let ff = 0;
  for (let i = 0; i < n; i++) {
    const w = weights[i]!;
    const ax = from[i]![0] - fx;
    const ay = from[i]![1] - fy;
    const bx = to[i]![0] - tx;
    const by = to[i]![1] - ty;
    sxx += w * (ax * bx + ay * by);
    sxy += w * (ax * by - ay * bx);
    ff += w * (ax * ax + ay * ay);
  }
  if (ff < 1e-24) throw new RangeError("degenerate source points");
  const a = sxx / ff;
  const b = sxy / ff;
  return { a, b, tx: tx - (a * fx - b * fy), ty: ty - (b * fx + a * fy) };
}
