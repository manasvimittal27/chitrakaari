/**
 * Compact, lossless encoding for a segmentation category mask (one byte per pixel, values 0..255).
 * Masks are mostly long runs of the same class, so run-length encoding shrinks a 512x640 mask
 * (327 KB raw) to a few KB.
 *
 * Layout (all little-endian):
 *   [0]      format version (1)
 *   [1..4]   width  (uint32)
 *   [5..8]   height (uint32)
 *   then runs: value (uint8) + run length (unsigned LEB128 varint, >= 1)
 */
export const MASK_FORMAT_VERSION = 1;
const HEADER_BYTES = 9;

export interface CategoryMask {
  width: number;
  height: number;
  data: Uint8Array;
}

export function encodeMask({ width, height, data }: CategoryMask): Uint8Array {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError("mask dimensions must be positive integers");
  }
  if (data.length !== width * height) {
    throw new RangeError(`mask has ${data.length} values, expected ${width * height}`);
  }

  // Worst case: every pixel its own run (1 value byte + 1 length byte).
  const out = new Uint8Array(HEADER_BYTES + data.length * 2);
  const view = new DataView(out.buffer);
  out[0] = MASK_FORMAT_VERSION;
  view.setUint32(1, width, true);
  view.setUint32(5, height, true);

  let o = HEADER_BYTES;
  let i = 0;
  while (i < data.length) {
    const value = data[i]!;
    let run = 1;
    while (i + run < data.length && data[i + run] === value) run++;
    out[o++] = value;
    let n = run;
    while (n >= 0x80) {
      out[o++] = (n & 0x7f) | 0x80;
      n >>>= 7;
    }
    out[o++] = n;
    i += run;
  }
  return out.slice(0, o);
}

export function decodeMask(bytes: Uint8Array): CategoryMask {
  if (bytes.length < HEADER_BYTES || bytes[0] !== MASK_FORMAT_VERSION) {
    throw new Error("not an encoded mask (bad header)");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(1, true);
  const height = view.getUint32(5, true);
  const total = width * height;
  const data = new Uint8Array(total);

  let o = HEADER_BYTES;
  let p = 0;
  while (o < bytes.length) {
    const value = bytes[o++]!;
    let run = 0;
    let shift = 0;
    for (;;) {
      if (o >= bytes.length) throw new Error("truncated mask");
      const b = bytes[o++]!;
      run |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
      if (shift > 28) throw new Error("corrupt mask run length");
    }
    if (run < 1 || p + run > total) throw new Error("corrupt mask run length");
    data.fill(value, p, p + run);
    p += run;
  }
  if (p !== total) throw new Error("truncated mask");
  return { width, height, data };
}

/** MediaPipe selfie_multiclass_256x256 classes. */
export const MaskClass = {
  background: 0,
  hair: 1,
  bodySkin: 2,
  faceSkin: 3,
  clothes: 4,
  others: 5,
} as const;
export type MaskClassId = (typeof MaskClass)[keyof typeof MaskClass];

/** Pixel counts per class (index = class id). */
export function classHistogram(data: Uint8Array, classes = 6): number[] {
  const counts = new Array<number>(classes).fill(0);
  for (let i = 0; i < data.length; i++) {
    const c = data[i]!;
    if (c < classes) counts[c]!++;
  }
  return counts;
}
