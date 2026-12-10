import { describe, expect, it } from "vitest";

import {
  assessQuality,
  faceBoxFromLandmarks,
  headPose,
  laplacianVariance,
  meanLuma,
  QUALITY_THRESHOLDS,
  rgbaToGray,
} from "@/lib/rekha/intake/quality";

import { boxBlur, darken, frontalFace, rotateFace, sharpTexture } from "../fixtures/intake/faces";

const SIZE = 1000;
const tex = sharpTexture(256, 300);
const sharp = laplacianVariance(tex, 256, 300);
const good = { sharpness: sharp, brightness: meanLuma(tex) };

describe("head pose from landmarks", () => {
  it("is ~0 for a frontal face", () => {
    const p = headPose(frontalFace(), SIZE, SIZE);
    expect(Math.abs(p.yaw)).toBeLessThan(1);
    expect(Math.abs(p.pitch)).toBeLessThan(1);
    expect(Math.abs(p.roll)).toBeLessThan(1);
  });

  it.each([
    [{ yaw: 20 }, "yaw", 20],
    [{ yaw: -40 }, "yaw", -40],
    [{ pitch: 25 }, "pitch", 25],
    [{ roll: 35 }, "roll", 35],
    [{ roll: -15 }, "roll", -15],
  ] as const)("recovers %o", (rot, axis, expected) => {
    const p = headPose(rotateFace(frontalFace(), rot), SIZE, SIZE);
    expect(Math.abs(p[axis])).toBeCloseTo(Math.abs(expected), -0.5); // within ~1.5 degrees
  });

  it("uses pixel space, so a non-square image does not fake a tilt", () => {
    // Same face drawn in a 1000x2000 image: y coordinates halve when normalised.
    const face = frontalFace().map((p) => ({ ...p, y: p.y / 2 }));
    expect(Math.abs(headPose(face, 1000, 2000).roll)).toBeLessThan(1);
  });
});

describe("quality rules", () => {
  const one = [frontalFace()];

  it("accepts one clear, frontal, well-lit, large-enough face", () => {
    const r = assessQuality({ faces: one, width: SIZE, height: SIZE, ...good });
    expect(r).toMatchObject({ ok: true, reason: null, faceCount: 1 });
    expect(r.faceBox!.w).toBeGreaterThan(QUALITY_THRESHOLDS.minFaceWidth);
  });

  it("rejects no face", () => {
    expect(assessQuality({ faces: [], width: SIZE, height: SIZE }).reason).toBe("no_face");
  });

  it("rejects two faces", () => {
    const two = [frontalFace({ cx: 0.3 }), frontalFace({ cx: 0.7 })];
    expect(assessQuality({ faces: two, width: SIZE, height: SIZE, ...good }).reason).toBe(
      "too_many_faces",
    );
  });

  it("rejects a small face (under 18% of the width)", () => {
    const small = [frontalFace({ w: 0.12, h: 0.16 })];
    expect(assessQuality({ faces: small, width: SIZE, height: SIZE, ...good }).reason).toBe(
      "face_too_small",
    );
  });

  it.each([{ yaw: 40 }, { pitch: -38 }, { roll: 35 }])(
    "rejects a turned or tilted head %o",
    (rot) => {
      const faces = [rotateFace(frontalFace(), rot)];
      expect(assessQuality({ faces, width: SIZE, height: SIZE, ...good }).reason).toBe(
        "head_turned",
      );
    },
  );

  it("accepts a head turned a little (20 degrees)", () => {
    const faces = [rotateFace(frontalFace(), { yaw: 20, roll: 10 })];
    expect(assessQuality({ faces, width: SIZE, height: SIZE, ...good }).ok).toBe(true);
  });

  it("rejects a blurry photo", () => {
    const blurred = boxBlur(tex, 256, 300);
    const sharpness = laplacianVariance(blurred, 256, 300);
    expect(sharpness).toBeLessThan(QUALITY_THRESHOLDS.minSharpness);
    expect(sharp).toBeGreaterThan(QUALITY_THRESHOLDS.minSharpness * 5);
    const r = assessQuality({
      faces: one,
      width: SIZE,
      height: SIZE,
      sharpness,
      brightness: meanLuma(blurred),
    });
    expect(r.reason).toBe("too_blurry");
  });

  it("rejects a dark photo (and reports dark rather than blurry)", () => {
    const dark = darken(tex, 0.15);
    const r = assessQuality({
      faces: one,
      width: SIZE,
      height: SIZE,
      sharpness: laplacianVariance(dark, 256, 300),
      brightness: meanLuma(dark),
    });
    expect(r.reason).toBe("too_dark");
    expect(r.reasons).not.toContain("too_blurry");
  });
});

describe("pixel helpers", () => {
  it("laplacian variance is 0 on a flat image and high on a checkerboard", () => {
    expect(laplacianVariance(new Uint8Array(100).fill(128), 10, 10)).toBe(0);
    const checker = new Uint8Array(100).map((_, i) =>
      ((i % 10) + Math.floor(i / 10)) % 2 ? 255 : 0,
    );
    expect(laplacianVariance(checker, 10, 10)).toBeGreaterThan(10000);
  });

  it("converts RGBA to luma", () => {
    expect([
      ...rgbaToGray(new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255])),
    ]).toEqual([255, 0, 76]);
  });

  it("face box spans the landmarks and is clamped to the image", () => {
    const box = faceBoxFromLandmarks([
      { x: -0.1, y: 0.2, z: 0 },
      { x: 0.5, y: 1.2, z: 0 },
    ]);
    expect(box).toEqual({ x: 0, y: 0.2, w: 0.5, h: 0.8 });
  });
});
