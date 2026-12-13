/**
 * Personas: put the person's face into a template drawing (Raja and Rani, Monsoon Walk, ...).
 *
 *   1. Slot points on the person (output px, after caricature): eye centres, chin, hairline.
 *   2. Weighted similarity person -> template slot (eyes 2, chin 1.5, hairline 0.5), with the
 *      rotation clamped to ±12° and the scale to 0.8..1.25 x the eye-distance ratio, so an odd
 *      photo never produces a giant or tilted head.
 *   3. The person's head is drawn with the kit grammar through the composed transform (no neck,
 *      arms or clothes: the template supplies the body). Hair is cut by the template's hair mask.
 *   4. Person lines hidden under headwear are cut; template lines and regions join in the same
 *      renderer pass, so template and face are one drawing (same line spec, same wobble stream).
 *
 * Simplification: the neck is not bent to the template's pose; templates draw the neck.
 */
import type { PersonaFitTuning, PersonaTemplate } from "../../kits/persona";
import { flattenSubpath } from "../../kits/svg/path";
import { chaikin } from "../math/chaikin";
import { area, orient, pointInRing } from "../math/polygon";
import {
  apply,
  compose,
  fitSimilarityWeighted,
  scaleOf,
  type Similarity,
} from "../math/similarity";
import { rdpClosed } from "../math/simplify";
import type { Pt } from "../math/vec";
import { CHIN, FOREHEAD } from "../landmarks/indices";
import { marchingSquares } from "../silhouette/marching-squares";
import type { Shape, Silhouettes } from "../silhouette/silhouettes";
import { fillBinary } from "../raster/scanline";
import type { FeaturePath, RegionKind } from "../features/types";

export type PersonaHair = "full" | "under-headwear" | "none" | "template";

export interface PersonaInput {
  slug: string;
  hair: PersonaHair;
  template: PersonaTemplate;
  /** Hand tuning for hair "template" personas (persona.json `fit`). */
  fit?: PersonaFitTuning;
}

export interface Slot {
  eyeL: Pt;
  eyeR: Pt;
  chin: Pt;
  hairline: Pt;
}

export const SLOT_WEIGHTS = { eyeL: 2, eyeR: 2, chin: 1.5, hairline: 0.5 } as const;
export const MAX_ROTATION = (12 * Math.PI) / 180;
export const SCALE_RANGE: [number, number] = [0.8, 1.25];

const IRIS_R = 468; // subject's right iris centre (image left)
const IRIS_L = 473;

/**
 * The person's slot in output px. The hairline walks up from the top of the face mesh until it
 * enters the hair silhouette (at most one eye distance); without hair it is the mesh top.
 */
export function personSlot(canon: readonly Pt[], T: Similarity, hair: Shape | null): Slot {
  const eyeL = apply(T, canon[IRIS_L]!);
  const eyeR = apply(T, canon[IRIS_R]!);
  const chin = apply(T, canon[CHIN]!);
  const top = apply(T, canon[FOREHEAD]!);
  const iod = Math.hypot(eyeL[0] - eyeR[0], eyeL[1] - eyeR[1]);
  const up = norm([T.b, -T.a]); // canonical (0, -1) in output px
  let hairline = top;
  if (hair) {
    for (let d = 0; d <= iod; d += 2) {
      const p: Pt = [top[0] + up[0] * d, top[1] + up[1] * d];
      if (inShape(p, hair)) {
        hairline = p;
        break;
      }
    }
  }
  return { eyeL, eyeR, chin, hairline };
}

export interface PersonaFit {
  /** Person output px -> template output px. */
  T: Similarity;
  /** The unclamped least-squares fit, for tests and tuning. */
  raw: Similarity;
  clamped: { rotation: boolean; scale: boolean };
  person: Slot;
  target: Slot;
}

/** Fit `person` onto `slot` with the weights and clamps above. */
export function fitPersona(person: Slot, slot: Slot): PersonaFit {
  const keys = ["eyeL", "eyeR", "chin", "hairline"] as const;
  const from = keys.map((k) => person[k]);
  const to = keys.map((k) => slot[k]);
  const w = keys.map((k) => SLOT_WEIGHTS[k]);
  const raw = fitSimilarityWeighted(from, to, w);
  const nominal = dist(slot.eyeL, slot.eyeR) / Math.max(1e-6, dist(person.eyeL, person.eyeR));
  let s = scaleOf(raw);
  let th = Math.atan2(raw.b, raw.a);
  const clamped = { rotation: false, scale: false };
  if (Math.abs(th) > MAX_ROTATION) {
    th = Math.sign(th) * MAX_ROTATION;
    clamped.rotation = true;
  }
  const lo = nominal * SCALE_RANGE[0];
  const hi = nominal * SCALE_RANGE[1];
  if (s < lo || s > hi) {
    s = Math.min(hi, Math.max(lo, s));
    clamped.scale = true;
  }
  if (!clamped.rotation && !clamped.scale) return { T: raw, raw, clamped, person, target: slot };
  // Keep the clamped rotation and scale; re-solve translation on the weighted centroids.
  const a = s * Math.cos(th);
  const b = s * Math.sin(th);
  let W = 0;
  let fx = 0;
  let fy = 0;
  let tx = 0;
  let ty = 0;
  for (let i = 0; i < 4; i++) {
    W += w[i]!;
    fx += w[i]! * from[i]![0];
    fy += w[i]! * from[i]![1];
    tx += w[i]! * to[i]![0];
    ty += w[i]! * to[i]![1];
  }
  fx /= W;
  fy /= W;
  tx /= W;
  ty /= W;
  return {
    T: { a, b, tx: tx - (a * fx - b * fy), ty: ty - (b * fx + a * fy) },
    raw,
    clamped,
    person,
    target: slot,
  };
}

/** Fit the 2048 x 2560 template into the kit border's window (contain, centred). */
export function templateFrame(
  window: readonly Pt[] | null,
  width = 2048,
  height = 2560,
): Similarity {
  if (!window || window.length < 3) return { a: 1, b: 0, tx: 0, ty: 0 };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of window) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const s = Math.min((x1 - x0) / width, (y1 - y0) / height);
  return { a: s, b: 0, tx: (x0 + x1) / 2 - (s * width) / 2, ty: (y0 + y1) / 2 - (s * height) / 2 };
}

export function mapSlot(t: Similarity, s: PersonaTemplate["slot"]): Slot {
  return {
    eyeL: apply(t, s.eyeL),
    eyeR: apply(t, s.eyeR),
    chin: apply(t, s.chin),
    hairline: apply(t, s.hairline),
  };
}

export function mapSilhouettes(t: Similarity, s: Silhouettes): Silhouettes {
  const m = (sh: Shape | null): Shape | null =>
    sh && {
      outer: sh.outer.map((p) => apply(t, p)),
      holes: sh.holes.map((h) => h.map((p) => apply(t, p))),
    };
  return {
    hair: m(s.hair),
    face: m(s.face),
    skin: s.skin.map((x) => m(x)!),
    clothes: m(s.clothes),
  };
}

const MASK_SCALE = 4;

/**
 * Hair minus the template's hair mask, re-traced: raster at 1/4 resolution -> marching squares
 * -> largest ring -> RDP -> Chaikin. Null when nothing meaningful is left.
 */
export function cutHair(
  hair: Shape,
  masks: readonly Pt[][],
  width = 2048,
  height = 2560,
): Shape | null {
  if (!masks.length) return hair;
  const w = Math.ceil(width / MASK_SCALE) + 2;
  const h = Math.ceil(height / MASK_SCALE) + 2;
  const toGrid = (r: readonly Pt[]) =>
    r.map(([x, y]): Pt => [x / MASK_SCALE + 1, y / MASK_SCALE + 1]);
  const field = new Float32Array(w * h);
  fillBinary([toGrid(hair.outer), ...hair.holes.map(toGrid)], w, h, field, 1);
  fillBinary(masks.map(toGrid), w, h, field, 0);
  for (let x = 0; x < w; x++) field[x] = field[(h - 1) * w + x] = 0;
  for (let y = 0; y < h; y++) field[y * w] = field[y * w + w - 1] = 0;
  // grid point (gx, gy) sits at pixel centre (gx - 1 + 0.5) * scale
  const rings = marchingSquares(field, w, h, 0.5)
    .map((r) => r.map(([gx, gy]): Pt => [(gx - 0.5) * MASK_SCALE, (gy - 0.5) * MASK_SCALE]))
    .filter((r) => area(r) >= 400);
  if (!rings.length) return null;
  rings.sort((a, b) => area(b) - area(a));
  const outer = orient(chaikin(rdpClosed(rings[0]!, 1.5), true, 2), true);
  if (area(outer) < 2000) return null;
  return { outer, holes: [] };
}

/**
 * Cut the person's lines where the template covers them (headwear, hair mask). A closed path
 * keeps its region but loses its own line; the visible runs become open line paths.
 */
export function occludeLines(paths: FeaturePath[], occluders: readonly Pt[][]): FeaturePath[] {
  if (!occluders.length) return paths;
  const boxes = occluders.map(bboxOf);
  const hidden = (p: Pt) =>
    occluders.some((r, i) => {
      const b = boxes[i]!;
      return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3] && pointInRing(p, r);
    });
  const out: FeaturePath[] = [];
  for (const p of paths) {
    if (!p.line) {
      out.push(p);
      continue;
    }
    const rings = [p.points, ...(p.holes ?? [])];
    const flags = rings.map((r) => r.map(hidden));
    if (!flags.some((f) => f.some(Boolean))) {
      out.push(p);
      continue;
    }
    if (p.region || p.solid) out.push({ ...p, line: false });
    let k = 0;
    rings.forEach((ring, ri) => {
      const closed = (p.closed && !p.openLine) || ri > 0;
      for (const run of visibleRuns(ring, flags[ri]!, closed)) {
        if (run.length < 2) continue;
        out.push({
          id: `${p.id}-v${k++}`,
          feature: p.feature,
          closed: false,
          points: run,
          line: true,
          ...(p.clipTo ? { clipTo: p.clipTo } : {}),
        });
      }
    });
  }
  return out;
}

function visibleRuns(ring: readonly Pt[], hid: readonly boolean[], closed: boolean): Pt[][] {
  const n = ring.length;
  const first = hid.indexOf(true);
  if (first < 0) return [ring.slice()];
  const runs: Pt[][] = [];
  // For closed rings start right after a hidden point so a run never wraps across the seam.
  const start = closed ? first : 0;
  let cur: Pt[] = [];
  for (let j = 0; j < n; j++) {
    const i = (start + j) % n;
    if (hid[i]) {
      if (cur.length) runs.push(cur);
      cur = [];
    } else cur.push(ring[i]!);
  }
  if (cur.length) runs.push(cur);
  return runs;
}

/** The template's own lines and regions, in output px. */
export function templatePaths(tpl: PersonaTemplate, t: Similarity): FeaturePath[] {
  const map = (pts: Pt[]) => pts.map((p) => apply(t, p));
  const out: FeaturePath[] = [];
  tpl.regions.forEach((r, i) => {
    const pts = map(flattenSubpath(r.sub, 0.75));
    if (pts.length < 3) return;
    out.push({
      id: `tpl-${r.region}-${i}`,
      feature: "template",
      closed: true,
      points: orient(pts, true),
      region: r.region as RegionKind,
      line: false,
    });
  });
  tpl.lines.forEach((sub, i) => {
    const pts = map(flattenSubpath(sub, 0.75));
    if (pts.length < 2) return;
    out.push({
      id: `tpl-line-${i}`,
      feature: "template",
      closed: sub.closed,
      points: pts,
      line: true,
    });
  });
  return out;
}

/** Headwear regions and the hair mask, in output px: what hides the person's lines. */
export function occluderRings(tpl: PersonaTemplate, t: Similarity): Pt[][] {
  const rings: Pt[][] = [];
  for (const r of tpl.regions)
    if (r.region === "headwear") rings.push(flattenSubpath(r.sub, 1).map((p) => apply(t, p)));
  for (const m of tpl.hairMask) rings.push(flattenSubpath(m, 1).map((p) => apply(t, p)));
  return rings;
}

export function composeTransform(fit: PersonaFit, canonToOut: Similarity): Similarity {
  return compose(fit.T, canonToOut);
}

function inShape(p: Pt, s: Shape): boolean {
  return pointInRing(p, s.outer) && !s.holes.some((h) => pointInRing(p, h));
}

function bboxOf(r: readonly Pt[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of r) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function norm(p: Pt): Pt {
  const l = Math.hypot(p[0], p[1]) || 1;
  return [p[0] / l, p[1] / l];
}
