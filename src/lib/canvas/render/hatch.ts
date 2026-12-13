/**
 * Line-pattern brush (v3 `hatch`): N parallel lines following the drawn path, `spacing` px apart,
 * each a constant-width ribbon. All lines are rasterised into one coverage buffer (max, so
 * crossings never double up) and composited once, optionally clipped to one region.
 */
import { fillCoverage } from "../../rekha/raster/scanline";
import type { Pt } from "../../rekha/math/vec";
import type { HatchCommand, LogPoint } from "../log/types";
import { applyCoverage } from "./brush";
import type { RegionLookup } from "./regions";
import { blendPixel, clampRect, type Rect, type Surface } from "./surface";

/** Drop points closer than `min` px and smooth with a 3-tap filter (keeps the ends). */
export function cleanPath(pts: readonly LogPoint[], min = 3): Pt[] {
  const out: Pt[] = [];
  for (const [x, y] of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(x - last[0], y - last[1]) >= min) out.push([x, y]);
  }
  if (out.length < 3) return out;
  return out.map((p, i) => {
    if (i === 0 || i === out.length - 1) return p;
    const a = out[i - 1]!;
    const b = out[i + 1]!;
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
  });
}

/** Unit normals per point (averaged segment normals). */
function normals(path: readonly Pt[]): Pt[] {
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)]!;
    const b = path[Math.min(path.length - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [-dy / len, dx / len];
  });
}

/** The offset centre lines of a hatch command, outermost first. */
export function hatchLines(cmd: Pick<HatchCommand, "lines" | "spacing" | "pts">): Pt[][] {
  const path = cleanPath(cmd.pts);
  if (path.length < 2) return [];
  const n = normals(path);
  const out: Pt[][] = [];
  for (let k = 0; k < cmd.lines; k++) {
    const off = (k - (cmd.lines - 1) / 2) * cmd.spacing;
    out.push(path.map((p, i) => [p[0] + n[i]![0] * off, p[1] + n[i]![1] * off]));
  }
  return out;
}

/** A polyline as a closed ribbon polygon of constant half-width `hw` (square ends). */
function ribbon(line: readonly Pt[], hw: number): Pt[] {
  const n = normals(line);
  const left = line.map((p, i): Pt => [p[0] + n[i]![0] * hw, p[1] + n[i]![1] * hw]);
  const right = line.map((p, i): Pt => [p[0] - n[i]![0] * hw, p[1] - n[i]![1] * hw]);
  return [...left, ...right.reverse()];
}

export function hatchBounds(cmd: HatchCommand): Rect | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of cmd.pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  if (!Number.isFinite(x0)) return null;
  const pad = Math.ceil(((cmd.lines - 1) / 2) * cmd.spacing + cmd.width10 / 10 + 4);
  return [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2];
}

export function drawHatch(s: Surface, l: RegionLookup, cmd: HatchCommand): Rect | null {
  const box = hatchBounds(cmd);
  const rect = box && clampRect(box, s);
  if (!rect) return null;
  const [rx, ry, rw, rh] = rect;
  const cov = new Uint8Array(rw * rh);
  const one = new Uint8Array(rw * rh);
  const hw = Math.max(0.35, cmd.width10 / 20);
  for (const line of hatchLines(cmd)) {
    const poly = ribbon(line, hw).map((p): Pt => [p[0] - rx, p[1] - ry]);
    one.fill(0);
    fillCoverage([poly], rw, rh, one);
    for (let i = 0; i < one.length; i++) if (one[i]! > cov[i]!) cov[i] = one[i]!;
  }
  const r = (cmd.color >> 16) & 0xff;
  const g = (cmd.color >> 8) & 0xff;
  const b = cmd.color & 0xff;
  applyCoverage(s, l, rect, cov, cmd.clip, (i, a) => blendPixel(s.data, i, r, g, b, a));
  return rect;
}
