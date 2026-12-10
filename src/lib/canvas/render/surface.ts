/** RGBA paint surface (straight alpha) with integer compositing. Pure TS, deterministic. */
export interface Surface {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type Rect = [x: number, y: number, w: number, h: number];

export function createSurface(width: number, height: number): Surface {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

export function clearSurface(s: Surface) {
  s.data.fill(0);
}

export function clampRect([x, y, w, h]: Rect, s: Surface): Rect | null {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(s.width, Math.ceil(x + w));
  const y1 = Math.min(s.height, Math.ceil(y + h));
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

export function readRect(s: Surface, [x, y, w, h]: Rect): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) {
    const start = ((y + r) * s.width + x) * 4;
    out.set(s.data.subarray(start, start + w * 4), r * w * 4);
  }
  return out;
}

export function writeRect(s: Surface, [x, y, w, h]: Rect, px: Uint8ClampedArray) {
  for (let r = 0; r < h; r++)
    s.data.set(px.subarray(r * w * 4, (r + 1) * w * 4), ((y + r) * s.width + x) * 4);
}

/**
 * Integer source-over of colour (r, g, b) with coverage `a` (0..255) onto pixel i.
 * out_a = a + da * (255 - a) / 255; out_c = (c * a + dc * da * (255 - a) / 255) / out_a
 */
export function blendPixel(
  d: Uint8ClampedArray,
  i: number,
  r: number,
  g: number,
  b: number,
  a: number,
) {
  if (a <= 0) return;
  const o = i * 4;
  if (a >= 255) {
    d[o] = r;
    d[o + 1] = g;
    d[o + 2] = b;
    d[o + 3] = 255;
    return;
  }
  const da = d[o + 3]!;
  const keep = (da * (255 - a) + 127) / 255; // destination weight, 0..255
  const oa = a + keep;
  d[o] = Math.round((r * a + d[o]! * keep) / oa);
  d[o + 1] = Math.round((g * a + d[o + 1]! * keep) / oa);
  d[o + 2] = Math.round((b * a + d[o + 2]! * keep) / oa);
  d[o + 3] = Math.round(oa);
}

/** destination-out with coverage a. */
export function erasePixel(d: Uint8ClampedArray, i: number, a: number) {
  if (a <= 0) return;
  const o = i * 4 + 3;
  d[o] = Math.round((d[o]! * (255 - a)) / 255);
}
