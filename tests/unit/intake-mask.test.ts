import { describe, expect, it } from "vitest";

import { classHistogram, decodeMask, encodeMask, MaskClass } from "@/lib/rekha/intake/mask";

function portraitMask(w: number, h: number) {
  // Background, hair cap, face ellipse, clothes at the bottom: long runs like a real mask.
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / (w * 0.22);
      const dy = (y - h * 0.4) / (h * 0.22);
      let c: number = MaskClass.background;
      if (y > h * 0.72 && Math.abs(x - w / 2) < w * 0.42) c = MaskClass.clothes;
      else if (dx * dx + dy * dy < 1) c = y < h * 0.28 ? MaskClass.hair : MaskClass.faceSkin;
      data[y * w + x] = c;
    }
  return { width: w, height: h, data };
}

describe("mask encode/decode", () => {
  it("round-trips a realistic portrait mask and compresses it", () => {
    const mask = portraitMask(512, 640);
    const encoded = encodeMask(mask);
    expect(encoded.byteLength).toBeLessThan(mask.data.length / 20);
    const decoded = decodeMask(encoded);
    expect(decoded.width).toBe(512);
    expect(decoded.height).toBe(640);
    expect(decoded.data).toEqual(mask.data);
  });

  it("round-trips random noise (worst case) and runs longer than 127 (multi-byte varints)", () => {
    const noise = new Uint8Array(97 * 31).map((_, i) => (i * 2654435761) % 6);
    expect(decodeMask(encodeMask({ width: 97, height: 31, data: noise })).data).toEqual(noise);
    const flat = new Uint8Array(300 * 300).fill(4);
    const enc = encodeMask({ width: 300, height: 300, data: flat });
    expect(enc.byteLength).toBeLessThan(16);
    expect(decodeMask(enc).data).toEqual(flat);
  });

  it("survives a copy into an offset view (as when read back from IndexedDB)", () => {
    const enc = encodeMask(portraitMask(40, 50));
    const padded = new Uint8Array(enc.length + 8);
    padded.set(enc, 8);
    expect(decodeMask(padded.subarray(8)).data).toEqual(portraitMask(40, 50).data);
  });

  it("rejects bad dimensions, bad headers and truncated data", () => {
    expect(() => encodeMask({ width: 2, height: 2, data: new Uint8Array(3) })).toThrow();
    expect(() => encodeMask({ width: 0, height: 2, data: new Uint8Array(0) })).toThrow();
    expect(() => decodeMask(new Uint8Array([9, 0, 0]))).toThrow(/header/);
    const enc = encodeMask(portraitMask(20, 20));
    expect(() => decodeMask(enc.subarray(0, enc.length - 1))).toThrow();
  });

  it("counts classes", () => {
    expect(classHistogram(new Uint8Array([0, 0, 2, 4, 4, 4, 9]))).toEqual([2, 0, 1, 0, 3, 0]);
  });
});
