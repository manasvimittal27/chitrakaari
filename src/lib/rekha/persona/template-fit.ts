/**
 * Template fitting for hair "template" personas (Kamalini): move the template to the face, never
 * the face to the template.
 *
 *   1. The face is moved by a similarity solved exactly from the two eye centres, so both eyes
 *      land on the template's eye anchors (within float error). Its proportions, the likeness,
 *      are never stretched. Hand tuning (offset, scale, rotation) is applied after.
 *   2. The template bends locally so its chin and hairline anchors meet the person's chin and
 *      hairline: a compactly supported radial-basis warp (Wendland C2) that interpolates the
 *      four anchor displacements exactly (eyes 0) and is exactly zero beyond `warpRadius` of
 *      every anchor, so the rest of the art is untouched.
 *   3. Neck lines marked data-join have their first point moved onto the person's jaw, blended
 *      back into the drawn line over `neckBlend` px (smoothstep), so there is no kink.
 */
import type { PersonaFitTuning, PersonaTemplate } from "../../kits/persona";
import { flattenSubpath } from "../../kits/svg/path";
import { orient } from "../math/polygon";
import { apply, type Similarity } from "../math/similarity";
import type { Pt } from "../math/vec";
import type { FeaturePath, RegionKind } from "../features/types";
import type { PersonaFit, Slot } from "./compose";

export const DEFAULT_TUNING: PersonaFitTuning = {
  offset: [0, 0],
  scale: 1,
  rotation: 0,
  neckBlend: 80,
  warpRadius: 260,
};

/** Similarity that takes the person's eye centres exactly onto the slot's, then hand tuning. */
export function fitEyesExact(
  person: Slot,
  slot: Slot,
  tuning: PersonaFitTuning = DEFAULT_TUNING,
): PersonaFit {
  const pv: Pt = [person.eyeL[0] - person.eyeR[0], person.eyeL[1] - person.eyeR[1]];
  const sv: Pt = [slot.eyeL[0] - slot.eyeR[0], slot.eyeL[1] - slot.eyeR[1]];
  const pl = Math.hypot(pv[0], pv[1]) || 1;
  const sl = Math.hypot(sv[0], sv[1]);
  const s0 = sl / pl;
  const th0 = Math.atan2(sv[1], sv[0]) - Math.atan2(pv[1], pv[0]);
  const s = s0 * tuning.scale;
  const th = th0 + (tuning.rotation * Math.PI) / 180;
  const a = s * Math.cos(th);
  const b = s * Math.sin(th);
  // pin the eye midpoint onto the slot's eye midpoint (+ offset)
  const pm: Pt = [(person.eyeL[0] + person.eyeR[0]) / 2, (person.eyeL[1] + person.eyeR[1]) / 2];
  const sm: Pt = [(slot.eyeL[0] + slot.eyeR[0]) / 2, (slot.eyeL[1] + slot.eyeR[1]) / 2];
  const T: Similarity = {
    a,
    b,
    tx: sm[0] + tuning.offset[0] - (a * pm[0] - b * pm[1]),
    ty: sm[1] + tuning.offset[1] - (b * pm[0] + a * pm[1]),
  };
  return {
    T,
    raw: T,
    clamped: { rotation: false, scale: false },
    person,
    target: slot,
  };
}

/** Wendland C2 kernel, support 1. */
const wendland = (r: number) => (r >= 1 ? 0 : (1 - r) ** 4 * (4 * r + 1));

export interface Warp {
  (p: Pt): Pt;
  controls: { from: Pt; to: Pt }[];
}

/**
 * Local warp through control displacements. Solves Φc = D (Φ positive definite for distinct
 * centres); d(p) = Σ c_j φ(|p - x_j| / R). Exact at the controls, zero beyond R of all of them.
 */
export function localWarp(controls: { from: Pt; to: Pt }[], R: number): Warp {
  const n = controls.length;
  const phi = (p: Pt, q: Pt) => wendland(Math.hypot(p[0] - q[0], p[1] - q[1]) / R);
  const A: number[][] = controls.map((ci) => controls.map((cj) => phi(ci.from, cj.from)));
  const solve = (rhs: number[]): number[] => {
    // Gaussian elimination with partial pivoting (n <= 8)
    const M = A.map((row, i) => [...row, rhs[i]!]);
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
      [M[c], M[piv]] = [M[piv]!, M[c]!];
      const d = M[c]![c]!;
      if (Math.abs(d) < 1e-12) continue;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r]![c]! / d;
        for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
      }
    }
    return M.map((row, i) => (Math.abs(row[i]!) < 1e-12 ? 0 : row[n]! / row[i]!));
  };
  const cx = solve(controls.map((c) => c.to[0] - c.from[0]));
  const cy = solve(controls.map((c) => c.to[1] - c.from[1]));
  const still = cx.every((v) => v === 0) && cy.every((v) => v === 0);
  const w = ((p: Pt): Pt => {
    if (still) return p;
    let dx = 0;
    let dy = 0;
    for (let j = 0; j < n; j++) {
      const k = phi(p, controls[j]!.from);
      if (k === 0) continue;
      dx += cx[j]! * k;
      dy += cy[j]! * k;
    }
    return [p[0] + dx, p[1] + dy];
  }) as Warp;
  w.controls = controls;
  return w;
}

/**
 * The template warp for a fit: eyes stay, chin and hairline move to the person's (all in
 * output px after the template frame).
 */
export function slotWarp(target: Slot, personOut: Slot, R: number): Warp {
  return localWarp(
    [
      { from: target.eyeL, to: target.eyeL },
      { from: target.eyeR, to: target.eyeR },
      { from: target.chin, to: personOut.chin },
      { from: target.hairline, to: personOut.hairline },
    ],
    R,
  );
}

/**
 * The template's lines and regions in output px through `frame` then `warp`. Regions are
 * layer 0 in document order; fine lines use the kit's "fine" pen; hair masks become restore
 * shapes. Join lines are returned separately so the caller can attach them to the jaw.
 */
export function warpedTemplatePaths(
  tpl: PersonaTemplate,
  frame: Similarity,
  warp: (p: Pt) => Pt,
): { paths: FeaturePath[]; joins: { left: number; right: number } | null; masks: Pt[][] } {
  const map = (pts: Pt[]) => pts.map((p) => warp(apply(frame, p)));
  const paths: FeaturePath[] = [];
  tpl.regions.forEach((r, i) => {
    const pts = map(flattenSubpath(r.sub, 0.75));
    if (pts.length < 3) return;
    paths.push({
      id: `tpl-${r.region}-${i}`,
      feature: "template",
      closed: true,
      points: orient(pts, true),
      region: r.region as RegionKind,
      line: false,
      layer: 0,
    });
  });
  const fine = new Set(tpl.fine ?? []);
  let joins: { left: number; right: number } | null = null;
  tpl.lines.forEach((sub, i) => {
    const pts = map(flattenSubpath(sub, 0.75));
    if (pts.length < 2) return;
    if (tpl.joins?.neckLeft === i) joins = { left: paths.length, right: joins?.right ?? -1 };
    if (tpl.joins?.neckRight === i) joins = { left: joins?.left ?? -1, right: paths.length };
    paths.push({
      id: `tpl-line-${i}`,
      feature: fine.has(i) ? "fine" : "template",
      closed: sub.closed,
      points: pts,
      line: true,
    });
  });
  const masks = tpl.hairMask.map((m) => map(flattenSubpath(m, 1)));
  masks.forEach((m, i) =>
    paths.push({
      id: `tpl-mask-${i}`,
      feature: "template",
      closed: true,
      points: orient(m.slice(), true),
      line: false,
      restore: true,
    }),
  );
  return { paths, joins, masks };
}

/**
 * Move the first point of a neck line onto the nearest point of the jaw (the lower half of the
 * face outline), blending the displacement out over `blend` px of arc length.
 */
export function joinToJaw(line: readonly Pt[], jaw: readonly Pt[], blend: number): Pt[] {
  if (!line.length || !jaw.length) return line.slice();
  const start = line[0]!;
  let best = jaw[0]!;
  let bd = Infinity;
  for (const q of jaw) {
    const d = Math.hypot(q[0] - start[0], q[1] - start[1]);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  const D: Pt = [best[0] - start[0], best[1] - start[1]];
  const out: Pt[] = [];
  let s = 0;
  for (let i = 0; i < line.length; i++) {
    if (i > 0) s += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
    const t = Math.min(1, s / Math.max(1, blend));
    const k = 1 - t * t * (3 - 2 * t);
    out.push([line[i]![0] + D[0] * k, line[i]![1] + D[1] * k]);
  }
  out[0] = best;
  return out;
}

/** The lower half of a closed face outline (below the line through its widest points). */
export function jawOf(face: readonly Pt[], down: Pt): Pt[] {
  if (face.length < 3) return [];
  const h = (p: Pt) => p[0] * down[0] + p[1] * down[1];
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of face) {
    lo = Math.min(lo, h(p));
    hi = Math.max(hi, h(p));
  }
  const cut = lo + (hi - lo) * 0.55;
  return face.filter((p) => h(p) >= cut);
}
