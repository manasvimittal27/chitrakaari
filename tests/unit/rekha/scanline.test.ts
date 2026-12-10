import { describe, expect, it } from "vitest";

import type { Pt } from "@/lib/rekha/math/vec";
import { fillBinary, fillCoverage } from "@/lib/rekha/raster/scanline";
import {
  decodeRegionsRle,
  encodeRegionsRle,
  regionsToRgba,
  rgbaToRegions,
} from "@/lib/rekha/raster/encode";

const square = (x: number, y: number, s: number): Pt[] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

describe("fillBinary", () => {
  it("fills exactly the pixels whose centres are inside", () => {
    const out = new Uint16Array(10 * 10);
    const n = fillBinary([square(2, 3, 4)], 10, 10, out, 7);
    expect(n).toBe(16);
    expect(out[3 * 10 + 2]).toBe(7);
    expect(out[3 * 10 + 6]).toBe(0);
    expect(out[7 * 10 + 2]).toBe(0);
  });
  it("uses the non-zero rule: same-direction overlap is a union, a reversed inner ring is a hole", () => {
    const out = new Uint8Array(20 * 20);
    const outer = square(0, 0, 20);
    const hole = square(5, 5, 10).reverse();
    fillBinary([outer, hole], 20, 20, out, 1);
    expect(out.reduce((a, b) => a + b, 0)).toBe(400 - 100);
    const out2 = new Uint8Array(20 * 20);
    fillBinary([square(0, 0, 10), square(5, 5, 10)], 20, 20, out2, 1);
    expect(out2.reduce((a, b) => a + b, 0)).toBe(100 + 100 - 25);
  });
  it("clips to the image", () => {
    const out = new Uint8Array(4 * 4);
    expect(fillBinary([square(-5, -5, 7)], 4, 4, out, 1)).toBe(4);
  });
});

describe("fillCoverage", () => {
  it("gives full coverage inside and partial coverage on a half-pixel edge", () => {
    const out = new Uint8Array(8 * 8);
    fillCoverage([square(1.5, 2, 4)], 8, 8, out);
    expect(out[3 * 8 + 3]).toBe(255);
    expect(out[3 * 8 + 1]).toBe(128);
    expect(out[3 * 8 + 0]).toBe(0);
  });
  it("conserves area within rounding", () => {
    const out = new Uint8Array(64 * 64);
    const tri: Pt[] = [
      [3.3, 4.1],
      [60.2, 10.7],
      [20.9, 58.4],
    ];
    fillCoverage([tri], 64, 64, out);
    const covered = out.reduce((a, b) => a + b, 0) / 255;
    const exact = Math.abs((60.2 - 3.3) * (58.4 - 4.1) - (20.9 - 3.3) * (10.7 - 4.1)) / 2;
    expect(Math.abs(covered - exact) / exact).toBeLessThan(0.01);
  });
});

describe("region encodings", () => {
  it("round-trips through RGBA and RLE", () => {
    const ids = new Uint16Array([0, 0, 1, 1, 1, 300, 300, 65535]);
    expect(Array.from(rgbaToRegions(regionsToRgba(ids)))).toEqual(Array.from(ids));
    const rle = decodeRegionsRle(encodeRegionsRle(ids, 4, 2));
    expect(rle.width).toBe(4);
    expect(Array.from(rle.ids)).toEqual(Array.from(ids));
  });
});
