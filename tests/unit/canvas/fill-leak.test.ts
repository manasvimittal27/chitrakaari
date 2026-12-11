import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { fillRegion } from "@/lib/canvas/render/fill";
import { buildRegionLookup } from "@/lib/canvas/render/regions";
import { createSurface } from "@/lib/canvas/render/surface";
import { finalise, prepare, render, type RekhaInput } from "@/lib/rekha/engine";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { defaultKit } from "@/lib/rekha/kits";
import { checkRegionInvariant } from "@/lib/rekha/raster/regions";

import { syntheticInput } from "../../fixtures/rekha-synthetic";

const classicKit = defaultKit();

/**
 * "Fill never leaks" over 20 outlines: the real fixture portrait at all five likeness factors and
 * 15 synthetic faces (mouth, jaw, likeness and detail varied). A gap in a line would merge a
 * feature with its surroundings, so: one face, small features stay small, the face never reaches
 * the picture edge, and filling any region touches only that region and the line pixels it owns.
 */
const real = JSON.parse(readFileSync("tests/fixtures/portrait-intake.json", "utf8")) as {
  landmarks: number[];
  mask: number[];
  width: number;
  height: number;
  crop: { x: number; y: number; w: number; h: number };
};
const realInput = (caricature: number): RekhaInput => ({
  landmarks: new Float32Array(real.landmarks),
  image: { width: real.width, height: real.height },
  mask: decodeMask(new Uint8Array(real.mask)),
  crop: real.crop,
  kit: classicKit,
  persona: null,
  options: { caricature, detail: 0 },
  seed: 7,
});

const cases: [string, RekhaInput][] = [
  ...[1, 1.15, 1.3, 1.45, 1.6].map(
    (c) => [`portrait k=${c}`, realInput(c)] as [string, RekhaInput],
  ),
  ...[0, 0.12, 0.25].flatMap((mouthOpen) =>
    [0, 0.06, 0.12].flatMap((jaw) => [
      [
        `synthetic mouth=${mouthOpen} jaw=${jaw}`,
        syntheticInput({ mouthOpen, jaw, caricature: 1 + jaw * 4 }),
      ] as [string, RekhaInput],
    ]),
  ),
  ...[1.0, 1.3, 1.6].flatMap((caricature) =>
    [0.4, 1].map(
      (detail) =>
        [`synthetic k=${caricature} detail=${detail}`, syntheticInput({ caricature, detail })] as [
          string,
          RekhaInput,
        ],
    ),
  ),
].slice(0, 20);

const SMALL = new Set([
  "eye_white",
  "iris",
  "pupil",
  "brow",
  "lip_upper",
  "lip_lower",
  "mouth_inner",
]);

describe("fill never leaks", () => {
  it("has 20 cases", () => expect(cases).toHaveLength(20));

  it.each(cases)(
    "%s",
    (_, input) => {
      const out = finalise(render(prepare(input), input.options));
      const { ids, regions, width, height } = out.map;
      expect(checkRegionInvariant(ids, regions)).toBeNull();
      const total = width * height;
      const faces = regions.filter((r) => r.kind === "face");
      expect(faces).toHaveLength(1);
      const face = faces[0]!;
      expect(face.area / total).toBeLessThan(0.4);
      const [fx, fy, fw, fh] = face.bbox;
      expect(fx > 0 && fy > 0 && fx + fw < width && fy + fh < height).toBe(true);
      for (const r of regions)
        if (SMALL.has(r.kind)) expect(r.area / total, r.name).toBeLessThan(0.02);

      // Filling the face touches only the face and the line pixels it owns, never the background.
      const lookup = buildRegionLookup(ids, width, height);
      const surface = createSurface(width, height);
      fillRegion(surface, lookup, face.id, 0xff0000);
      for (let i = 0; i < total; i += 7) {
        if (surface.data[i * 4 + 3]) expect(lookup.owner[i]).toBe(face.id);
      }
      expect(surface.data[3]).toBe(0);
    },
    60_000,
  );
});
