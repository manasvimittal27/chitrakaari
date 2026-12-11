/**
 * Hair grammar: the hair silhouette from the mask stays the outline (it is the person's own
 * shape); kits add a fill pattern inside it as extra line paths clipped to the silhouette.
 *   parallel-lines  Madhubani: strands sloping away from the parting
 *   braid           chevrons down the hair
 *   dots            a staggered dot grid
 *   solid-ink       the whole shape in the line colour (Pattachitra)
 */
import type { StyleKit } from "../../kits/compiled";
import { chaikin } from "../math/chaikin";
import { bbox, pointInRing } from "../math/polygon";
import type { Pt } from "../math/vec";
import type { Shape } from "../silhouette/silhouettes";
import { circle } from "./curves";
import type { FeaturePath } from "./types";

const MAX_PATHS = 400;
const MIN_SEGMENT = 12;

const inShape = (p: Pt, s: Shape) =>
  pointInRing(p, s.outer) && !s.holes.some((h) => pointInRing(p, h));

/** Parameters t in [0, 1] where segment a->b crosses any ring edge, sorted. */
function crossings(a: Pt, b: Pt, rings: readonly (readonly Pt[])[]): number[] {
  const ts: number[] = [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const p = ring[j]!;
      const q = ring[i]!;
      const ex = q[0] - p[0];
      const ey = q[1] - p[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / den;
      const u = ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / den;
      if (t > 0 && t < 1 && u >= 0 && u < 1) ts.push(t);
    }
  }
  return ts.sort((x, y) => x - y);
}

/** Pieces of segment a->b inside the shape. */
export function clipSegment(a: Pt, b: Pt, s: Shape): [Pt, Pt][] {
  const ts = [0, ...crossings(a, b, [s.outer, ...s.holes]), 1];
  const at = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const out: [Pt, Pt][] = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    const t0 = ts[k]!;
    const t1 = ts[k + 1]!;
    if (t1 - t0 < 1e-6) continue;
    if (inShape(at((t0 + t1) / 2), s)) out.push([at(t0), at(t1)]);
  }
  return out;
}

function hatch(
  s: Shape,
  dir: Pt,
  spacing: number,
  keep: (p: Pt) => boolean,
  inset: number,
): [Pt, Pt][] {
  const [x, y, w, h] = bbox(s.outer);
  const c: Pt = [x + w / 2, y + h / 2];
  const R = Math.hypot(w, h) / 2 + spacing;
  const n: Pt = [-dir[1], dir[0]];
  const out: [Pt, Pt][] = [];
  for (let o = -R + spacing / 2; o <= R; o += spacing) {
    const m: Pt = [c[0] + n[0] * o, c[1] + n[1] * o];
    const a: Pt = [m[0] - dir[0] * R, m[1] - dir[1] * R];
    const b: Pt = [m[0] + dir[0] * R, m[1] + dir[1] * R];
    for (const [p, q] of clipSegment(a, b, s)) {
      // pull the ends in so strands do not touch the outline
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L - 2 * inset < MIN_SEGMENT) continue;
      const ux = (q[0] - p[0]) / L;
      const uy = (q[1] - p[1]) / L;
      const p2: Pt = [p[0] + ux * inset, p[1] + uy * inset];
      const q2: Pt = [q[0] - ux * inset, q[1] - uy * inset];
      const mid: Pt = [(p2[0] + q2[0]) / 2, (p2[1] + q2[1]) / 2];
      if (keep(mid)) out.push([p2, q2]);
    }
  }
  return out;
}

export interface HairContext {
  /** Face centre in output px (the parting is assumed above it). */
  centre: Pt;
  /** Unit vector pointing down the face. */
  down: Pt;
  /** Line weight of the pattern lines (px). */
  weight: number;
}

/** The hair outline itself (smoothed if the kit asks) plus its fill pattern. */
export function hairPaths(hair: Shape, kit: StyleKit, ctx: HairContext): FeaturePath[] {
  const outer =
    kit.hair.outline === "silhouette-smooth" ? chaikin(hair.outer, true, 1) : hair.outer;
  const shape: Shape = { outer, holes: hair.holes };
  const main: FeaturePath = {
    id: "hair",
    feature: "hair",
    closed: true,
    points: outer,
    holes: hair.holes,
    region: "hair",
    line: true,
    solid: kit.hair.fill === "solid-ink",
  };
  const out: FeaturePath[] = [main];
  const sp = kit.hair.spacing;
  const inset = ctx.weight * 1.5;
  const right: Pt = [-ctx.down[1], ctx.down[0]]; // image right when upright
  const side = (p: Pt) => (p[0] - ctx.centre[0]) * right[0] + (p[1] - ctx.centre[1]) * right[1];
  let segs: [Pt, Pt][] = [];
  switch (kit.hair.fill) {
    case "parallel-lines": {
      if (kit.hair.angleFrom === "vertical") {
        segs = hatch(shape, ctx.down, sp, () => true, inset);
      } else {
        // strands slope away from the parting on each side (60 degrees from the horizontal)
        const c = Math.cos(Math.PI / 3);
        const s = Math.sin(Math.PI / 3);
        const dl: Pt = [ctx.down[0] * s - right[0] * c, ctx.down[1] * s - right[1] * c];
        const dr: Pt = [ctx.down[0] * s + right[0] * c, ctx.down[1] * s + right[1] * c];
        segs = [
          ...hatch(shape, dl, sp, (p) => side(p) < -sp / 2, inset),
          ...hatch(shape, dr, sp, (p) => side(p) > sp / 2, inset),
        ];
      }
      break;
    }
    case "braid": {
      const c = Math.SQRT1_2;
      const dl: Pt = [(ctx.down[0] - right[0]) * c, (ctx.down[1] - right[1]) * c];
      const dr: Pt = [(ctx.down[0] + right[0]) * c, (ctx.down[1] + right[1]) * c];
      segs = [
        ...hatch(shape, dr, sp, (p) => side(p) <= 0, inset),
        ...hatch(shape, dl, sp, (p) => side(p) > 0, inset),
      ];
      break;
    }
    case "dots": {
      const [x, y, w, h] = bbox(outer);
      const r = Math.max(1.5, ctx.weight * 0.6);
      let n = 0;
      for (let row = 0, yy = y + sp / 2; yy < y + h; yy += sp * 0.87, row++) {
        for (let xx = x + (row % 2 ? sp : sp / 2); xx < x + w; xx += sp) {
          const p: Pt = [xx, yy];
          if (!inShape(p, shape)) continue;
          // keep clear of the outline
          const probe = [0, 1, 2, 3].map((k) => {
            const t = (k * Math.PI) / 2;
            return [xx + Math.cos(t) * (r + inset), yy + Math.sin(t) * (r + inset)] as Pt;
          });
          if (!probe.every((q) => inShape(q, shape))) continue;
          out.push({
            id: `hair-dot-${n++}`,
            feature: "pattern",
            closed: true,
            points: circle(p, r, 12),
            line: true,
          });
          if (n >= MAX_PATHS) return out;
        }
      }
      return out;
    }
    default:
      return out;
  }
  segs.slice(0, MAX_PATHS).forEach(([a, b], i) =>
    out.push({
      id: `hair-strand-${i}`,
      feature: "pattern",
      closed: false,
      points: densify(a, b, 16),
      line: true,
    }),
  );
  return out;
}

/** Points every `step` px so the kit's wobble and taper have something to bend. */
export function densify(a: Pt, b: Pt, step: number): Pt[] {
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
  return Array.from(
    { length: n + 1 },
    (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] as Pt,
  );
}
