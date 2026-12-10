/**
 * Region map encodings.
 *  - RGBA for regions.png: id = R + G * 256, B = 0, A = 255 (spec)
 *  - RLE for IndexedDB / worker transfer (a 2048x2560 map is mostly long runs)
 */
export function regionsToRgba(ids: Uint16Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(ids.length * 4);
  for (let i = 0, o = 0; i < ids.length; i++, o += 4) {
    const id = ids[i]!;
    out[o] = id & 0xff;
    out[o + 1] = id >> 8;
    out[o + 2] = 0;
    out[o + 3] = 255;
  }
  return out;
}

export function rgbaToRegions(rgba: Uint8ClampedArray | Uint8Array): Uint16Array {
  const out = new Uint16Array(rgba.length / 4);
  for (let i = 0, o = 0; i < out.length; i++, o += 4) out[i] = rgba[o]! + rgba[o + 1]! * 256;
  return out;
}

/** [width u32][height u32] then pairs of (id u16, run u32), little-endian. */
export function encodeRegionsRle(ids: Uint16Array, width: number, height: number): Uint8Array {
  const runs: number[] = [];
  let i = 0;
  while (i < ids.length) {
    const v = ids[i]!;
    let j = i + 1;
    while (j < ids.length && ids[j] === v) j++;
    runs.push(v, j - i);
    i = j;
  }
  const out = new Uint8Array(8 + (runs.length / 2) * 6);
  const view = new DataView(out.buffer);
  view.setUint32(0, width, true);
  view.setUint32(4, height, true);
  for (let k = 0, o = 8; k < runs.length; k += 2, o += 6) {
    view.setUint16(o, runs[k]!, true);
    view.setUint32(o + 2, runs[k + 1]!, true);
  }
  return out;
}

export function decodeRegionsRle(bytes: Uint8Array): {
  width: number;
  height: number;
  ids: Uint16Array;
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(0, true);
  const height = view.getUint32(4, true);
  const ids = new Uint16Array(width * height);
  let p = 0;
  for (let o = 8; o + 6 <= bytes.length; o += 6) {
    const v = view.getUint16(o, true);
    const run = view.getUint32(o + 2, true);
    if (p + run > ids.length) throw new Error("corrupt region map");
    ids.fill(v, p, p + run);
    p += run;
  }
  if (p !== ids.length) throw new Error("truncated region map");
  return { width, height, ids };
}
