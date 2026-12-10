import { describe, expect, it } from "vitest";

import { deviceClass } from "@/lib/rekha/intake/device";
import {
  clampCrop,
  CROP_ASPECT,
  fitWithin,
  initialCrop,
  MAX_LONG_SIDE,
  sniffImageType,
} from "@/lib/rekha/intake/image";

const bytes = (...xs: (number | string)[]) =>
  new Uint8Array(
    xs.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])),
  );

describe("downscaling", () => {
  it("fits the longest side to 1600 px and keeps aspect", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200, scale: 1600 / 4032 });
    expect(fitWithin(3000, 4000)).toMatchObject({ width: 1200, height: 1600 });
    expect(fitWithin(9000, 100)).toMatchObject({ width: 1600, height: 18 });
  });

  it("never upscales", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600, scale: 1 });
    expect(fitWithin(MAX_LONG_SIDE, 10)).toMatchObject({ width: MAX_LONG_SIDE, scale: 1 });
  });

  it("never returns a zero dimension", () => {
    expect(fitWithin(100000, 1).height).toBe(1);
  });
});

describe("file type sniffing", () => {
  it.each([
    [bytes(0xff, 0xd8, 0xff, 0xe0), "jpeg"],
    [bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a), "png"],
    [bytes("RIFF", 0, 0, 0, 0, "WEBP"), "webp"],
    [bytes(0, 0, 0, 0x18, "ftyp", "heic"), "heic"],
    [bytes(0, 0, 0, 0x18, "ftyp", "mif1"), "heic"],
    [bytes(0, 0, 0, 0x18, "ftyp", "isom"), "unknown"], // mp4
    [bytes("GIF89a"), "unknown"],
    [bytes(), "unknown"],
  ])("%#", (head, kind) => {
    expect(sniffImageType(head)).toBe(kind);
  });
});

describe("crop", () => {
  const W = 1200;
  const H = 1600;
  const aspectOf = (c: { w: number; h: number }) => (c.w * W) / (c.h * H);

  it("auto-centres a 4:5 crop on the face, inside the image", () => {
    const face = { x: 0.55, y: 0.2, w: 0.25, h: 0.2 };
    const c = initialCrop(W, H, face);
    expect(aspectOf(c)).toBeCloseTo(CROP_ASPECT, 5);
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.y).toBeGreaterThanOrEqual(0);
    expect(c.x + c.w).toBeLessThanOrEqual(1 + 1e-9);
    expect(c.y + c.h).toBeLessThanOrEqual(1 + 1e-9);
    const faceCx = face.x + face.w / 2;
    expect(c.x).toBeLessThan(faceCx);
    expect(c.x + c.w).toBeGreaterThan(faceCx);
    // The face takes a sensible share of the crop height.
    expect(face.h / c.h).toBeGreaterThan(0.3);
    expect(face.h / c.h).toBeLessThan(0.6);
  });

  it("falls back to the largest centred crop without a face", () => {
    const c = initialCrop(W, H, null);
    expect(c.w).toBeCloseTo(1, 5);
    expect(aspectOf(c)).toBeCloseTo(CROP_ASPECT, 5);
  });

  it("clamps a dragged or over-zoomed crop back inside the image", () => {
    const c = clampCrop({ x: -0.5, y: 0.9, w: 3, h: 3 }, W, H);
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.y + c.h).toBeLessThanOrEqual(1 + 1e-9);
    expect(aspectOf(c)).toBeCloseTo(CROP_ASPECT, 5);
    const tiny = clampCrop({ x: 0.5, y: 0.5, w: 0.0001, h: 0.0001 }, W, H);
    expect(tiny.h * H).toBeCloseTo(64, 5);
  });
});

describe("device class", () => {
  it.each([
    [{ cores: 4, memoryGb: 3 }, "low"],
    [{ cores: 8, memoryGb: 2 }, "low"],
    [{ cores: 8, memoryGb: 4 }, "mid"],
    [{ cores: 8, memoryGb: 8 }, "high"],
    [{}, "low"],
  ] as const)("%o -> %s", (info, expected) => {
    expect(deviceClass(info)).toBe(expected);
  });
});
