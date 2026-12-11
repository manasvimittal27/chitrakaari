/**
 * 2D thin-plate spline: f(p) = a0 + a1 x + a2 y + Σ wᵢ U(|p − sᵢ|),  U(r) = r² log r².
 * With λ = 0 it interpolates exactly: every source anchor lands on its target (the "1 px" rule
 * for feature stamps). λ > 0 relaxes towards the best affine fit, used only to stop a fold.
 * Coordinates are normalised internally for conditioning; the system is (n+3)², n ≤ ~12.
 */
import type { Pt } from "./vec";

export interface Tps {
  apply(p: Pt): Pt;
  /** Jacobian determinant of the map at p (area scale; ≤ 0 means the drawing folds over). */
  det(p: Pt): number;
  /** Determinant of the affine part alone (the "unfolded" reference scale). */
  affineDet: number;
  lambda: number;
}

const U = (r2: number) => (r2 < 1e-20 ? 0 : r2 * Math.log(r2));

/** Solve A x = b in place (Gaussian elimination, partial pivoting). Returns null if singular. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    if (Math.abs(M[piv]![c]!) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    const row = M[c]!;
    for (let r = c + 1; r < n; r++) {
      const f = M[r]![c]! / row[c]!;
      if (!f) continue;
      const tr = M[r]!;
      for (let k = c; k <= n; k++) tr[k]! -= f * row[k]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r]![n]!;
    for (let k = r + 1; k < n; k++) s -= M[r]![k]! * x[k]!;
    x[r] = s / M[r]![r]!;
  }
  return x;
}

export function fitTps(src: readonly Pt[], dst: readonly Pt[], lambda = 0): Tps | null {
  const n = src.length;
  if (n < 3 || dst.length !== n) return null;
  // normalise source space to roughly unit size around its centroid
  let cx = 0;
  let cy = 0;
  for (const p of src) {
    cx += p[0];
    cy += p[1];
  }
  cx /= n;
  cy /= n;
  let s = 0;
  for (const p of src) s = Math.max(s, Math.hypot(p[0] - cx, p[1] - cy));
  s = s || 1;
  const q = src.map((p) => [(p[0] - cx) / s, (p[1] - cy) / s] as Pt);

  const N = n + 3;
  const A: number[][] = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const dx = q[i]![0] - q[j]![0];
      const dy = q[i]![1] - q[j]![1];
      A[i]![j] = U(dx * dx + dy * dy) + (i === j ? lambda : 0);
    }
    A[i]![n] = 1;
    A[i]![n + 1] = q[i]![0];
    A[i]![n + 2] = q[i]![1];
    A[n]![i] = 1;
    A[n + 1]![i] = q[i]![0];
    A[n + 2]![i] = q[i]![1];
  }
  const bx = [...dst.map((p) => p[0]), 0, 0, 0];
  const by = [...dst.map((p) => p[1]), 0, 0, 0];
  const wx = solve(A, bx);
  const wy = solve(A, by);
  if (!wx || !wy) return null;

  const ax = [wx[n]!, wx[n + 1]!, wx[n + 2]!];
  const ay = [wy[n]!, wy[n + 1]!, wy[n + 2]!];
  const norm = (p: Pt): Pt => [(p[0] - cx) / s, (p[1] - cy) / s];

  return {
    lambda,
    // derivatives are taken in normalised space; the 1/s² factor is common to every point
    affineDet: (ax[1]! * ay[2]! - ax[2]! * ay[1]!) / (s * s),
    apply(p) {
      const [x, y] = norm(p);
      let fx = ax[0]! + ax[1]! * x + ax[2]! * y;
      let fy = ay[0]! + ay[1]! * x + ay[2]! * y;
      for (let i = 0; i < n; i++) {
        const dx = x - q[i]![0];
        const dy = y - q[i]![1];
        const u = U(dx * dx + dy * dy);
        fx += wx[i]! * u;
        fy += wy[i]! * u;
      }
      return [fx, fy];
    },
    det(p) {
      const [x, y] = norm(p);
      let xx = ax[1]!;
      let xy = ax[2]!;
      let yx = ay[1]!;
      let yy = ay[2]!;
      for (let i = 0; i < n; i++) {
        const dx = x - q[i]![0];
        const dy = y - q[i]![1];
        const r2 = dx * dx + dy * dy;
        if (r2 < 1e-20) continue;
        const g = 2 * Math.log(r2) + 2; // dU/dr² · 2
        xx += wx[i]! * g * dx;
        xy += wx[i]! * g * dy;
        yx += wy[i]! * g * dx;
        yy += wy[i]! * g * dy;
      }
      return (xx * yy - xy * yx) / (s * s);
    },
  };
}

/**
 * The exact spline unless it folds anywhere on a 16×16 grid over `bounds`; then the smallest
 * regularisation from a fixed ladder that does not (deterministic).
 */
export function fitTpsNoFold(
  src: readonly Pt[],
  dst: readonly Pt[],
  bounds: [x: number, y: number, w: number, h: number],
  minRatio = 0.15,
): Tps | null {
  for (const lambda of [0, 0.001, 0.01, 0.05, 0.2, 1, 5, 50]) {
    const t = fitTps(src, dst, lambda);
    if (!t) continue;
    if (!folds(t, bounds, minRatio)) return t;
  }
  return fitTps(src, dst, 1e6); // effectively affine
}

export function folds(
  t: Tps,
  [x, y, w, h]: [number, number, number, number],
  minRatio: number,
): boolean {
  const ref = t.affineDet;
  if (!Number.isFinite(ref) || Math.abs(ref) < 1e-12) return true;
  const G = 16;
  for (let i = 0; i <= G; i++) {
    for (let j = 0; j <= G; j++) {
      const d = t.det([x + (w * i) / G, y + (h * j) / G]);
      if (d / ref <= minRatio) return true;
    }
  }
  return false;
}
