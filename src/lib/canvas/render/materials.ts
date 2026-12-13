/**
 * Kamalini materials, all integer and seeded so the studio, Node tests and the gift replay paint
 * the same pixels:
 *
 * - pencil: a thin hard line broken by the paper's tooth (1 px grain + 4 px value noise);
 * - wash: watercolour. One stroke's coverage is computed once (so a stroke never darkens itself),
 *   scaled to the stroke opacity, granulated by seeded noise and darker at the wet edge; passes
 *   build up like real glazes;
 * - gold: a three-stop metallic gradient along the painted area's diagonal plus sparse sparkles.
 */
import type { Rect } from "./surface";

export function hash3(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) & 255;
}

/** Bilinear value noise on `cell`-px cells, 0..255. `cell` must be a power of two. */
function valueNoise(x: number, y: number, cell: number, shift: number, seed: number): number {
  const cx = x >> shift;
  const cy = y >> shift;
  const fx = x & (cell - 1);
  const fy = y & (cell - 1);
  const top = hash3(cx, cy, seed) * (cell - fx) + hash3(cx + 1, cy, seed) * fx;
  const bot = hash3(cx, cy + 1, seed) * (cell - fx) + hash3(cx + 1, cy + 1, seed) * fx;
  return Math.floor((top * (cell - fy) + bot * fy) / (cell * cell));
}

/** A stroke's seed from its first point and length (stable across encode/decode). */
export const strokeSeed = (p0: readonly number[], n: number) =>
  (p0[0]! * 4099 + p0[1]! * 131 + n) | 0;

/** Paper tooth: pencil graphite catches the tops of the grain and skips the valleys. */
export function pencilGrain(cov: Uint8Array, rect: Rect, seed: number) {
  const [rx, ry, rw, rh] = rect;
  for (let y = 0; y < rh; y++) {
    const ay = ry + y;
    for (let x = 0; x < rw; x++) {
      const i = y * rw + x;
      const a = cov[i]!;
      if (!a) continue;
      const ax = rx + x;
      const tooth = (valueNoise(ax, ay, 4, 2, seed) * 3 + hash3(ax, ay, seed ^ 0x5bd1)) >> 2;
      // 0.45 .. 1.0 of the coverage
      const k = 115 + ((tooth * 140) >> 8);
      cov[i] = (a * k) >> 8;
    }
  }
}

/**
 * Watercolour wash. `opacity` 1..100. Pixels whose coverage is partial (the soft rim) get up to
 * 60% more pigment, like the dried edge of a real wash; granulation varies it by ±20%.
 */
export function washCoverage(cov: Uint8Array, rect: Rect, opacity: number, seed: number) {
  const [rx, ry, rw, rh] = rect;
  const op = Math.max(1, Math.min(100, opacity));
  for (let y = 0; y < rh; y++) {
    const ay = ry + y;
    for (let x = 0; x < rw; x++) {
      const i = y * rw + x;
      const a = cov[i]!;
      if (!a) continue;
      const ax = rx + x;
      // rim: 0 in the full interior and at the outermost fringe, peaks at mid coverage
      const rim = a < 255 ? Math.min(a, 255 - a) * 2 : 0; // 0..255
      const grain = (valueNoise(ax, ay, 8, 3, seed) + hash3(ax >> 1, ay >> 1, seed)) >> 1;
      const g = 205 + ((grain * 102) >> 8); // 0.8 .. 1.2 (of 256)
      const edge = 256 + ((rim * 154) >> 8); // 1.0 .. 1.6
      const v = (((a * op * g) / 100) >> 8) * edge;
      cov[i] = Math.min(255, v >> 8);
    }
  }
}

/** Three gradient stops around a base gold colour: shadow, base, highlight. */
export function goldStops(color: number): [number, number, number][] {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (t: number, to: number) =>
    [r, g, b].map((c) => Math.round(c + (to - c) * t)) as [number, number, number];
  return [mix(0.42, 40), [r, g, b], mix(0.55, 255)];
}

/**
 * Gold colour at pixel (x, y) of a painted area with bounding box `box`: shadow → base →
 * highlight → base along the diagonal (a metallic band), and a sparkle on ~1 in 900 pixels.
 */
export function goldAt(
  stops: [number, number, number][],
  box: Rect,
  x: number,
  y: number,
  seed: number,
): [number, number, number] {
  const [bx, by, bw, bh] = box;
  const span = Math.max(1, bw + bh);
  const t = Math.floor(((x - bx + (y - by)) * 1024) / span); // 0..1024
  // 0..512: shadow → base → highlight; 512..1024: highlight → base
  let c0: [number, number, number];
  let c1: [number, number, number];
  let f: number;
  if (t < 256) [c0, c1, f] = [stops[0]!, stops[1]!, t];
  else if (t < 512) [c0, c1, f] = [stops[1]!, stops[2]!, t - 256];
  else if (t < 768) [c0, c1, f] = [stops[2]!, stops[1]!, t - 512];
  else [c0, c1, f] = [stops[1]!, stops[0]!, Math.min(256, t - 768)];
  const c: [number, number, number] = [
    c0[0] + (((c1[0] - c0[0]) * f) >> 8),
    c0[1] + (((c1[1] - c0[1]) * f) >> 8),
    c0[2] + (((c1[2] - c0[2]) * f) >> 8),
  ];
  // sparkles: a 3 px cell lights up when its hash is in the top ~0.1%
  const h = (hash3((x / 3) | 0, (y / 3) | 0, seed) << 8) | hash3((x / 3) | 0, (y / 3) | 0, ~seed);
  if (h > 65470) return [255, 248, 220];
  return c;
}
