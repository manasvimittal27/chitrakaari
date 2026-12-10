/**
 * Brush and eraser strokes: perfect-freehand outline -> 4x anti-aliased scanline coverage in the
 * stroke's bounding box -> optional soft edge (integer box blur) -> optional clip to one region ->
 * integer compositing. Same input, same pixels.
 */
import { getStroke } from "perfect-freehand";

import { fillCoverage } from "../../rekha/raster/scanline";
import type { Pt } from "../../rekha/math/vec";
import type { BrushPreset } from "../../rekha/style/kit";
import type { EraseCommand, LogPoint, StrokeCommand } from "../log/types";
import type { RegionLookup } from "./regions";
import { blendPixel, clampRect, erasePixel, type Rect, type Surface } from "./surface";

export interface StrokeShape {
  size: number;
  thinning: number;
  smoothing: number;
  streamline: number;
}

const ERASER: StrokeShape = { size: 30, thinning: 0, smoothing: 0.5, streamline: 0.5 };

export function strokePolygon(pts: readonly LogPoint[], shape: StrokeShape): Pt[] {
  const input = pts.map(([x, y, p]) => [x, y, Math.max(0.05, p / 255)]);
  if (input.length === 1) input.push([input[0]![0]! + 0.5, input[0]![1]!, input[0]![2]!]);
  return getStroke(input, {
    size: shape.size,
    thinning: shape.thinning,
    smoothing: shape.smoothing,
    streamline: shape.streamline,
    simulatePressure: false,
    last: true,
  }) as Pt[];
}

/** Radius of the soft-edge blur in px for a softness 0..100 at a given size. */
export const softRadius = (soft: number, size: number) => Math.round((soft / 100) * size * 0.25);

/** Two passes of an integer box blur (approximates a Gaussian) on a w x h coverage buffer. */
function boxBlur(src: Uint8Array, w: number, h: number, r: number) {
  if (r <= 0) return src;
  const tmp = new Uint8Array(w * h);
  const win = 2 * r + 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[y * w + Math.min(w - 1, Math.max(0, k))]!;
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = Math.floor((acc + (win >> 1)) / win);
        acc += src[y * w + Math.min(w - 1, x + r + 1)]! - src[y * w + Math.max(0, x - r)]!;
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w + x]!;
      for (let y = 0; y < h; y++) {
        src[y * w + x] = Math.floor((acc + (win >> 1)) / win);
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x]! - tmp[Math.max(0, y - r) * w + x]!;
      }
    }
  }
  return src;
}

/** Coverage of a stroke polygon inside its padded bounding box (clamped to the surface). */
export function strokeCoverage(
  poly: readonly Pt[],
  s: Surface,
  blur: number,
): { rect: Rect; cov: Uint8Array } | null {
  if (poly.length < 3) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of poly) {
    if (p[0] < x0) x0 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[0] > x1) x1 = p[0];
    if (p[1] > y1) y1 = p[1];
  }
  const pad = blur * 2 + 2;
  const rect = clampRect([x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2], s);
  if (!rect) return null;
  const [rx, ry, rw, rh] = rect;
  const local = poly.map((p) => [p[0] - rx, p[1] - ry] as Pt);
  const cov = new Uint8Array(rw * rh);
  fillCoverage([local], rw, rh, cov);
  return { rect, cov: boxBlur(cov, rw, rh, blur) };
}

function applyCoverage(
  s: Surface,
  l: RegionLookup,
  rect: Rect,
  cov: Uint8Array,
  clip: number | null,
  paint: (i: number, a: number) => void,
) {
  const [rx, ry, rw, rh] = rect;
  for (let y = 0; y < rh; y++) {
    let i = (ry + y) * s.width + rx;
    for (let x = 0; x < rw; x++, i++) {
      const a = cov[y * rw + x]!;
      if (!a) continue;
      if (clip !== null && l.owner[i] !== clip) continue;
      paint(i, a);
    }
  }
}

export function brushShape(cmd: StrokeCommand, presets: readonly BrushPreset[]): StrokeShape {
  const p = presets.find((b) => b.id === cmd.brush) ?? presets[0]!;
  return { size: cmd.size, thinning: p.thinning, smoothing: p.smoothing, streamline: p.streamline };
}

export function drawStroke(
  s: Surface,
  l: RegionLookup,
  cmd: StrokeCommand,
  presets: readonly BrushPreset[],
): Rect | null {
  const res = strokeCoverage(
    strokePolygon(cmd.pts, brushShape(cmd, presets)),
    s,
    softRadius(cmd.soft, cmd.size),
  );
  if (!res) return null;
  const r = (cmd.color >> 16) & 0xff;
  const g = (cmd.color >> 8) & 0xff;
  const b = cmd.color & 0xff;
  applyCoverage(s, l, res.rect, res.cov, cmd.clip, (i, a) => blendPixel(s.data, i, r, g, b, a));
  return res.rect;
}

export function drawErase(s: Surface, l: RegionLookup, cmd: EraseCommand): Rect | null {
  const res = strokeCoverage(
    strokePolygon(cmd.pts, { ...ERASER, size: cmd.size }),
    s,
    softRadius(cmd.soft, cmd.size),
  );
  if (!res) return null;
  applyCoverage(s, l, res.rect, res.cov, cmd.clip, (i, a) => erasePixel(s.data, i, a));
  return res.rect;
}
