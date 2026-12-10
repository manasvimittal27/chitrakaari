/**
 * Step 2: Caricature. Each landmark moves away from the (aligned) mean face by the factor k:
 *   p' = m + k (p - m)
 * so whatever makes this face differ from the average is gently exaggerated, which is what makes
 * line portraits read as a specific person.
 *
 * Safety: the displacement is capped per group (so neighbours cannot cross), each drawn group must
 * stay a simple polygon with its internal order intact (upper lid above lower lid, lips stacked),
 * and groups must not collide (brow over eye, lips inside the face, nose above the lip). A group
 * that breaks a rule gets its own k bisected down towards 1. Everything is deterministic.
 */
import { apply, fitSimilarity } from "../math/similarity";
import { pointInRing, selfIntersects } from "../math/polygon";
import type { Pt } from "../math/vec";
import {
  GROUPS,
  type GroupName,
  LEFT_BROW,
  LEFT_EYE,
  LIPS_INNER_LOWER,
  LIPS_INNER_UPPER,
  LIPS_OUTER_LOWER,
  LIPS_OUTER_UPPER,
  MESH_COUNT,
  RIGHT_BROW,
  RIGHT_EYE,
  SUBNASALE,
  UPPER_LIP_TOP,
} from "./indices";

export const CARICATURE_MIN = 1;
export const CARICATURE_MAX = 1.6;
export const CARICATURE_DEFAULT = 1.15;
/** Max displacement as a fraction of the group's median edge length. */
export const DISPLACEMENT_CAP = 0.35;
/** Cap (canonical units) for mesh points outside any drawn group. */
const LOOSE_CAP = 0.05;
const BISECT_STEPS = 6;

export interface CaricatureResult {
  points: Pt[];
  /** Effective factor per group after clamping (1..k). */
  factors: Record<GroupName, number>;
}

function medianEdge(pts: readonly Pt[], idx: readonly number[], closed: boolean) {
  const lens: number[] = [];
  const n = idx.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[idx[i]!]!;
    const b = pts[idx[(i + 1) % n]!]!;
    lens.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  lens.sort((x, y) => x - y);
  return lens[Math.floor(lens.length / 2)] ?? 0;
}

function displaced(p: Pt, m: Pt, k: number, cap: number): Pt {
  let dx = (k - 1) * (p[0] - m[0]);
  let dy = (k - 1) * (p[1] - m[1]);
  const d = Math.hypot(dx, dy);
  if (d > cap && d > 0) {
    dx *= cap / d;
    dy *= cap / d;
  }
  return [p[0] + dx, p[1] + dy];
}

const ys = (pts: readonly Pt[], idx: readonly number[]) => idx.map((i) => pts[i]![1]);

function rowsOrdered(
  pts: readonly Pt[],
  upper: readonly number[],
  lower: readonly number[],
  slack = 0,
) {
  const u = ys(pts, upper);
  const l = ys(pts, lower);
  for (let i = 1; i < u.length - 1; i++) if (u[i]! > l[i]! + slack) return false;
  return true;
}

function groupValid(name: GroupName, pts: readonly Pt[]): boolean {
  const g = GROUPS[name];
  const ring = g.idx.map((i) => pts[i]!);
  if (selfIntersects(ring, g.closed)) return false;
  switch (name) {
    case "rightEye":
      return rowsOrdered(pts, RIGHT_EYE.upper, RIGHT_EYE.lower);
    case "leftEye":
      return rowsOrdered(pts, LEFT_EYE.upper, LEFT_EYE.lower);
    case "rightBrow":
      return rowsOrdered(pts, RIGHT_BROW.upper, RIGHT_BROW.lower);
    case "leftBrow":
      return rowsOrdered(pts, LEFT_BROW.upper, LEFT_BROW.lower);
    case "lipsOuter":
      return rowsOrdered(pts, LIPS_OUTER_UPPER, LIPS_OUTER_LOWER);
    case "lipsInner":
      return rowsOrdered(pts, LIPS_INNER_UPPER, LIPS_INNER_LOWER, 1e-3);
    default:
      return true;
  }
}

/** Rules between groups. */
export function crossValid(pts: readonly Pt[]): boolean {
  const lowestBrow = (b: typeof RIGHT_BROW) => Math.max(...ys(pts, b.lower));
  const highestLid = (e: typeof RIGHT_EYE) => Math.min(...ys(pts, e.upper));
  if (lowestBrow(RIGHT_BROW) >= highestLid(RIGHT_EYE)) return false;
  if (lowestBrow(LEFT_BROW) >= highestLid(LEFT_EYE)) return false;
  if (pts[SUBNASALE]![1] >= pts[UPPER_LIP_TOP]![1]) return false;
  const oval = GROUPS.faceOval.idx.map((i) => pts[i]!);
  for (const i of LIPS_OUTER_UPPER) if (!pointInRing(pts[i]!, oval)) return false;
  for (const i of LIPS_OUTER_LOWER) if (!pointInRing(pts[i]!, oval)) return false;
  // lips must stay apart from the outer lip row vs inner rows
  if (!rowsOrdered(pts, LIPS_OUTER_UPPER.slice(1, -1), LIPS_INNER_UPPER.slice(1, -1))) return false;
  if (!rowsOrdered(pts, LIPS_INNER_LOWER.slice(1, -1), LIPS_OUTER_LOWER.slice(1, -1))) return false;
  return true;
}

/**
 * @param canon  478 subject landmarks in the canonical frame
 * @param mean   468 mean-face points in the canonical frame
 * @param k      caricature factor, clamped to [1, 1.6]
 */
export function caricature(canon: readonly Pt[], mean: readonly Pt[], k: number): CaricatureResult {
  const kk = Math.min(CARICATURE_MAX, Math.max(CARICATURE_MIN, Number.isFinite(k) ? k : 1));
  // Align the mean to this face (position, scale, roll) so only shape differences remain.
  const fit = fitSimilarity(mean.slice(0, MESH_COUNT), canon.slice(0, MESH_COUNT));
  const m = mean.slice(0, MESH_COUNT).map((p) => apply(fit, p));

  const out: Pt[] = canon.map((p) => [p[0], p[1]] as Pt);
  const owner = new Int8Array(MESH_COUNT).fill(-1);
  const names = Object.keys(GROUPS) as GroupName[];
  names.forEach((name, gi) => {
    for (const i of GROUPS[name].idx) if (owner[i] === -1) owner[i] = gi;
  });

  // Points outside drawn groups: global k with a small cap.
  for (let i = 0; i < MESH_COUNT; i++) {
    if (owner[i] === -1) out[i] = displaced(canon[i]!, m[i]!, kk, LOOSE_CAP);
  }

  const factors = {} as Record<GroupName, number>;
  const applyGroup = (name: GroupName, gk: number, target: Pt[]) => {
    const g = GROUPS[name];
    const cap = DISPLACEMENT_CAP * medianEdge(canon, g.idx, g.closed);
    for (const i of g.idx) target[i] = displaced(canon[i]!, m[i]!, gk, cap);
  };
  for (const name of names) {
    const factor = bisect(kk, (gk) => {
      const trial = out.slice();
      applyGroup(name, gk, trial);
      return groupValid(name, trial);
    });
    applyGroup(name, factor, out);
    factors[name] = factor;
  }

  // Cross-group rules: shrink every group's factor together until they hold.
  if (!crossValid(out)) {
    const base = { ...factors };
    const t = bisect(
      1,
      (s) => {
        const trial = out.slice();
        for (const name of names) applyGroup(name, 1 + (base[name] - 1) * s, trial);
        return crossValid(trial);
      },
      0,
    );
    for (const name of names) {
      factors[name] = 1 + (base[name] - 1) * t;
      applyGroup(name, factors[name], out);
    }
  }

  // Irises follow their eye rigidly.
  moveIris(out, canon, RIGHT_EYE);
  moveIris(out, canon, LEFT_EYE);
  return { points: out, factors };
}

/** Largest value in [lo, hi] (hi first) for which ok() holds, by bisection. */
function bisect(hi: number, ok: (v: number) => boolean, lo = 1): number {
  if (ok(hi)) return hi;
  let good = lo;
  let bad = hi;
  for (let i = 0; i < BISECT_STEPS; i++) {
    const mid = (good + bad) / 2;
    if (ok(mid)) good = mid;
    else bad = mid;
  }
  return good;
}

function moveIris(out: Pt[], canon: readonly Pt[], eye: typeof RIGHT_EYE) {
  const ring = [...eye.upper, ...eye.lower];
  let dx = 0;
  let dy = 0;
  for (const i of ring) {
    dx += out[i]![0] - canon[i]![0];
    dy += out[i]![1] - canon[i]![1];
  }
  dx /= ring.length;
  dy /= ring.length;
  for (const i of [eye.irisCenter, ...eye.irisRing]) {
    if (canon[i]) out[i] = [canon[i]![0] + dx, canon[i]![1] + dy];
  }
}
