/**
 * Stamp and pattern tools: a kit motif (unit-space cubic subpaths from the log's defs) placed,
 * scaled and rotated, rasterised by the same scanline filler as everything else, so replays give
 * identical pixels in Node, Chrome and WebKit. Line art is stroked at lineWeight × size; fill
 * shapes are solid. Lines and fills are covered in separate passes and max-merged, so their
 * windings never cancel.
 */
import { flattenSubpath } from "../../kits/svg/path";
import { fillCoverage } from "../../rekha/raster/scanline";
import type { Pt } from "../../rekha/math/vec";
import { dedupe, strokeOutline } from "../../rekha/style/stroke-outline";
import type { LogDefs, LogPoint, MotifDef, PatternCommand, StampCommand } from "../log/types";
import { blendPixel, clampRect, type Rect, type Surface } from "./surface";

export interface Placement {
  x: number;
  y: number;
  size: number;
  /** degrees */
  rot: number;
}

function motifRings(def: MotifDef, p: Placement): { lines: Pt[][]; fills: Pt[][] } {
  const r = (p.rot * Math.PI) / 180;
  const c = Math.cos(r) * p.size;
  const s = Math.sin(r) * p.size;
  const tf = ([u, v]: [number, number]): Pt => [p.x + u * c - v * s, p.y + u * s + v * c];
  const tol = Math.max(0.0005, 0.35 / p.size);
  const weight = Math.max(1, def.lineWeight * p.size);
  const lines: Pt[][] = [];
  for (const sub of def.lines) {
    const pts = dedupe(flattenSubpath(sub, tol).map(tf), sub.closed);
    if (pts.length < 2) continue;
    lines.push(
      ...strokeOutline(
        pts,
        pts.map(() => weight),
        sub.closed,
      ),
    );
  }
  const fills = def.fills
    .map((sub) => flattenSubpath(sub, tol).map(tf))
    .filter((f) => f.length > 2);
  return { lines, fills };
}

/** Where a pattern's copies go along a path (every `spacing` px of arc length). */
export function patternPlacements(
  pts: readonly LogPoint[],
  spacing: number,
  size: number,
  rotateWithPath: boolean,
): Placement[] {
  const path = dedupe(
    pts.map(([x, y]) => [x, y] as Pt),
    false,
    0.5,
  );
  if (path.length === 1) return [{ x: path[0]![0], y: path[0]![1], size, rot: 0 }];
  const out: Placement[] = [];
  let next = 0;
  let acc = 0;
  for (let i = 1; i < path.length && out.length < 2000; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const rot = rotateWithPath ? (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI : 0;
    while (next <= acc + L) {
      const t = L > 0 ? (next - acc) / L : 0;
      out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, size, rot });
      next += spacing;
    }
    acc += L;
  }
  return out;
}

export function motifBounds(placements: readonly Placement[]): Rect | null {
  if (!placements.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of placements) {
    const h = p.size * 0.75 + 4;
    x0 = Math.min(x0, p.x - h);
    y0 = Math.min(y0, p.y - h);
    x1 = Math.max(x1, p.x + h);
    y1 = Math.max(y1, p.y + h);
  }
  return [Math.floor(x0), Math.floor(y0), Math.ceil(x1 - x0), Math.ceil(y1 - y0)];
}

export function drawMotifs(
  s: Surface,
  def: MotifDef,
  placements: readonly Placement[],
  color: number,
): Rect | null {
  const b = motifBounds(placements);
  const rect = b ? clampRect(b, s) : null;
  if (!rect) return null;
  const [rx, ry, rw, rh] = rect;
  const lines: Pt[][] = [];
  const fills: Pt[][] = [];
  for (const p of placements) {
    const r = motifRings(def, p);
    lines.push(...r.lines);
    fills.push(...r.fills);
  }
  const local = (rings: Pt[][]) =>
    rings.map((ring) => ring.map(([x, y]) => [x - rx, y - ry] as Pt));
  const cov = new Uint8Array(rw * rh);
  fillCoverage(local(lines), rw, rh, cov);
  if (fills.length) {
    const tmp = new Uint8Array(rw * rh);
    fillCoverage(local(fills), rw, rh, tmp);
    for (let i = 0; i < cov.length; i++) if (tmp[i]! > cov[i]!) cov[i] = tmp[i]!;
  }
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const bl = color & 0xff;
  for (let y = 0; y < rh; y++) {
    let i = (ry + y) * s.width + rx;
    for (let x = 0; x < rw; x++, i++) {
      const a = cov[y * rw + x]!;
      if (a) blendPixel(s.data, i, r, g, bl, a);
    }
  }
  return rect;
}

const stampPlacement = (c: StampCommand): Placement => ({
  x: c.x,
  y: c.y,
  size: c.s,
  rot: c.r / 100,
});

export function drawStamp(s: Surface, defs: LogDefs, c: StampCommand): Rect | null {
  const def = defs.motifs[c.motifId];
  return def ? drawMotifs(s, def, [stampPlacement(c)], c.color) : null;
}

function patternOf(defs: LogDefs, c: PatternCommand) {
  const pat = defs.patterns[c.patternId];
  const def = pat ? defs.motifs[pat.motifId] : undefined;
  if (!pat || !def) return null;
  return { def, placements: patternPlacements(c.pts, c.spacing, pat.size, pat.rotateWithPath) };
}

export function drawPattern(s: Surface, defs: LogDefs, c: PatternCommand): Rect | null {
  const p = patternOf(defs, c);
  return p ? drawMotifs(s, p.def, p.placements, c.color) : null;
}

export function stampBounds(c: StampCommand): Rect | null {
  return motifBounds([stampPlacement(c)]);
}

export function patternBounds(defs: LogDefs, c: PatternCommand): Rect | null {
  const p = patternOf(defs, c);
  return p ? motifBounds(p.placements) : null;
}
