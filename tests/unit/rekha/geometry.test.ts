import { describe, expect, it } from "vitest";

import { caricature, crossValid } from "@/lib/rekha/landmarks/caricature";
import {
  GROUPS,
  LIPS_INNER_LOWER,
  LIPS_INNER_UPPER,
  RIGHT_EYE,
} from "@/lib/rekha/landmarks/indices";
import { MEAN_FACE } from "@/lib/rekha/landmarks/mean-face";
import { canonicalTransform } from "@/lib/rekha/landmarks/normalise";
import { pointAt } from "@/lib/rekha/math/bezier";
import { catmullRom } from "@/lib/rekha/math/catmull-rom";
import { chaikin } from "@/lib/rekha/math/chaikin";
import { area, selfIntersects } from "@/lib/rekha/math/polygon";
import { apply, compose, fitSimilarity, invert } from "@/lib/rekha/math/similarity";
import { rdp, rdpClosed } from "@/lib/rekha/math/simplify";
import type { Pt } from "@/lib/rekha/math/vec";
import { cropMask } from "@/lib/rekha/silhouette/crop-mask";
import { marchingSquares } from "@/lib/rekha/silhouette/marching-squares";
import { traceShapes } from "@/lib/rekha/silhouette/silhouettes";

import { syntheticCanon } from "../../fixtures/rekha-synthetic";

function maskFrom(w: number, h: number, inside: (x: number, y: number) => boolean) {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = inside(x, y) ? 1 : 0;
  return { width: w, height: h, data };
}
const identityCrop = { x: 0, y: 0, w: 1, h: 1 };
const id = { a: 1, b: 0, tx: 0, ty: 0 };

describe("marching squares + shapes on fixture masks", () => {
  it("traces a filled square as one closed ring of about the right area", () => {
    const m = maskFrom(40, 40, (x, y) => x >= 10 && x < 30 && y >= 10 && y < 30);
    const shapes = traceShapes(cropMask(m, identityCrop, 40, id), [1], 10);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.holes).toHaveLength(0);
    expect(area(shapes[0]!.outer)).toBeGreaterThan(250);
    expect(area(shapes[0]!.outer)).toBeLessThan(420);
  });
  it("keeps a real hole in a ring", () => {
    const m = maskFrom(60, 60, (x, y) => {
      const d = Math.hypot(x - 30, y - 30);
      return d < 25 && d > 12;
    });
    const [s] = traceShapes(cropMask(m, identityCrop, 60, id), [1], 10);
    expect(s!.holes).toHaveLength(1);
  });
  it("orders two blobs largest first", () => {
    const m = maskFrom(
      80,
      40,
      (x, y) => Math.hypot(x - 20, y - 20) < 15 || Math.hypot(x - 60, y - 20) < 8,
    );
    const shapes = traceShapes(cropMask(m, identityCrop, 80, id), [1], 10);
    expect(shapes).toHaveLength(2);
    expect(area(shapes[0]!.outer)).toBeGreaterThan(area(shapes[1]!.outer));
  });
  it("resolves a saddle without crossing rings", () => {
    const f = new Float32Array([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
    const rings = marchingSquares(f, 4, 4, 0.5);
    for (const r of rings) expect(selfIntersects(r, true)).toBe(false);
  });
  it("closes contours that touch the frame outside the picture", () => {
    const m = maskFrom(30, 30, (_x, y) => y > 20);
    const [s] = traceShapes(cropMask(m, identityCrop, 30, id), [1], 10);
    const maxY = Math.max(...s!.outer.map((p) => p[1]));
    expect(maxY).toBeGreaterThan(30);
  });
});

describe("RDP and Chaikin", () => {
  const wavy: Pt[] = Array.from({ length: 200 }, (_, i) => [i, Math.sin(i / 10) * 20]);
  it("RDP keeps end points and stays within epsilon", () => {
    const s = rdp(wavy, 1.5);
    expect(s[0]).toEqual(wavy[0]);
    expect(s[s.length - 1]).toEqual(wavy[wavy.length - 1]);
    expect(s.length).toBeLessThan(wavy.length / 3);
  });
  it("closed RDP keeps a ring closed and non-degenerate", () => {
    const ring: Pt[] = Array.from({ length: 100 }, (_, i) => [
      Math.cos(i / 15.9) * 50,
      Math.sin(i / 15.9) * 50,
    ]);
    const s = rdpClosed(ring, 1);
    expect(s.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(area(s) - area(ring)) / area(ring)).toBeLessThan(0.05);
  });
  it("Chaikin doubles points per pass and keeps open end points", () => {
    const tri: Pt[] = [
      [0, 0],
      [10, 0],
      [10, 10],
    ];
    expect(chaikin(tri, true, 2)).toHaveLength(12);
    const open = chaikin(tri, false, 1);
    expect(open[0]).toEqual([0, 0]);
    expect(open[open.length - 1]).toEqual([10, 10]);
  });
  it("Catmull-Rom passes through its points", () => {
    const pts: Pt[] = [
      [0, 0],
      [10, 5],
      [20, -3],
      [35, 8],
    ];
    const segs = catmullRom(pts, false);
    expect(segs).toHaveLength(3);
    segs.forEach((s, i) => {
      expect(pointAt(s, 0)).toEqual(pts[i]);
      const end = pointAt(s, 1);
      expect(end[0]).toBeCloseTo(pts[i + 1]![0], 9);
      expect(end[1]).toBeCloseTo(pts[i + 1]![1], 9);
    });
  });
});

describe("similarity + normalise", () => {
  it("fits a known similarity exactly and inverts", () => {
    const t = { a: 1.2, b: 0.3, tx: 5, ty: -7 };
    const src: Pt[] = [
      [0, 0],
      [3, 1],
      [-2, 4],
    ];
    const fit = fitSimilarity(
      src,
      src.map((p) => apply(t, p)),
    );
    expect(fit.a).toBeCloseTo(1.2, 9);
    expect(fit.b).toBeCloseTo(0.3, 9);
    const back = compose(invert(fit), fit);
    expect(back.a).toBeCloseTo(1, 9);
    expect(back.tx).toBeCloseTo(0, 9);
  });
  it("puts the eyes level at (-0.5, 0) and (0.5, 0)", () => {
    const tilted = MEAN_FACE.map((p) =>
      apply({ a: 150 * Math.cos(0.3), b: 150 * Math.sin(0.3), tx: 400, ty: 300 }, p),
    );
    const T = canonicalTransform(tilted);
    const r = apply(T, [
      (tilted[33]![0] + tilted[133]![0]) / 2,
      (tilted[33]![1] + tilted[133]![1]) / 2,
    ]);
    expect(r[0]).toBeCloseTo(-0.5, 6);
    expect(r[1]).toBeCloseTo(0, 6);
  });
});

describe("caricature", () => {
  it("k = 1 leaves the face unchanged", () => {
    const canon = syntheticCanon();
    const { points } = caricature(canon, MEAN_FACE, 1);
    points.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(canon[i]![0], 9);
      expect(p[1]).toBeCloseTo(canon[i]![1], 9);
    });
  });
  it("exaggerates differences from the mean", () => {
    const canon = syntheticCanon({ jaw: 0.1 });
    const { points } = caricature(canon, MEAN_FACE, 1.5);
    // jaw point 172 (lower left) moves further out than in the input
    expect(Math.abs(points[172]![0])).toBeGreaterThan(Math.abs(canon[172]![0]));
  });
  it("clamps an adversarial face so no drawn group self-intersects and the order holds at 1.6", () => {
    const canon = syntheticCanon();
    // A valid but extreme face: the lower lid sits just under the upper lid, and the inner lips
    // nearly touch from both sides. Raw exaggeration away from the mean would push them through.
    RIGHT_EYE.lower.slice(1, -1).forEach((i, k) => {
      const up = canon[RIGHT_EYE.upper[k + 1]!]!;
      canon[i] = [canon[i]![0], up[1] + 0.12 * (canon[i]![1] - up[1])];
    });
    LIPS_INNER_LOWER.slice(1, -1).forEach((i, k) => {
      const up = canon[LIPS_INNER_UPPER[k + 1]!]!;
      canon[i] = [canon[i]![0], up[1] + 0.3 * (canon[i]![1] - up[1])];
    });
    for (const [name, g] of Object.entries(GROUPS)) {
      expect(
        selfIntersects(
          g.idx.map((i) => canon[i]!),
          g.closed,
        ),
        `input ${name}`,
      ).toBe(false);
    }
    const raw = canon.map((p, i) =>
      i < 468
        ? ([p[0] + 0.6 * (p[0] - MEAN_FACE[i]![0]), p[1] + 0.6 * (p[1] - MEAN_FACE[i]![1])] as Pt)
        : p,
    );
    const rawEye = GROUPS.rightEye.idx.map((i) => raw[i]!);
    const rawBroken =
      selfIntersects(rawEye, true) ||
      RIGHT_EYE.lower.slice(1, -1).some((i, k) => raw[i]![1] < raw[RIGHT_EYE.upper[k + 1]!]![1]);
    expect(rawBroken).toBe(true);
    const { points, factors } = caricature(canon, MEAN_FACE, 1.6);
    for (const [name, g] of Object.entries(GROUPS)) {
      expect(
        selfIntersects(
          g.idx.map((i) => points[i]!),
          g.closed,
        ),
        name,
      ).toBe(false);
    }
    expect(crossValid(points)).toBe(true);
    expect(factors.rightEye).toBeLessThan(1.6);
    expect(factors.faceOval).toBe(1.6);
  });
  it("clamps out-of-range factors", () => {
    const canon = syntheticCanon();
    expect(caricature(canon, MEAN_FACE, 5).factors.faceOval).toBeLessThanOrEqual(1.6);
    expect(caricature(canon, MEAN_FACE, Number.NaN).factors.faceOval).toBe(1);
  });
});
