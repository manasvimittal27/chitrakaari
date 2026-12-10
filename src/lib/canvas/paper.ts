import { mulberry32 } from "../rekha/math/rng";

/**
 * Seeded paper texture: the kit's base colour with soft value-noise grain (no image asset).
 * Generated at a small size and scaled up by the canvas, so it costs a few milliseconds.
 */
export function paperTexture(
  width: number,
  height: number,
  baseHex: string,
  grain: number,
  seed: number,
) {
  const r0 = parseInt(baseHex.slice(1, 3), 16);
  const g0 = parseInt(baseHex.slice(3, 5), 16);
  const b0 = parseInt(baseHex.slice(5, 7), 16);
  const rng = mulberry32(seed);
  const cell = 6;
  const cw = Math.ceil(width / cell) + 1;
  const ch = Math.ceil(height / cell) + 1;
  const knots = new Float32Array(cw * ch);
  for (let i = 0; i < knots.length; i++) knots[i] = rng() - 0.5;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const gy = y / cell;
    const iy = Math.floor(gy);
    const fy = gy - iy;
    for (let x = 0; x < width; x++) {
      const gx = x / cell;
      const ix = Math.floor(gx);
      const fx = gx - ix;
      const a = knots[iy * cw + ix]!;
      const b = knots[iy * cw + ix + 1]!;
      const c = knots[(iy + 1) * cw + ix]!;
      const d = knots[(iy + 1) * cw + ix + 1]!;
      const v = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
      const fine = rng() - 0.5;
      const delta = (v * 14 + fine * 6) * grain;
      const o = (y * width + x) * 4;
      out[o] = r0 + delta;
      out[o + 1] = g0 + delta;
      out[o + 2] = b0 + delta * 1.1;
      out[o + 3] = 255;
    }
  }
  return out;
}
