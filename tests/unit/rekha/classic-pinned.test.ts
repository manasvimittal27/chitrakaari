/**
 * Phase 3 moved kits to compiled kit.json files. The classic kit must still draw byte-identical
 * outlines and region maps to Phase 2, so every saved artwork and stroke log keeps replaying.
 * Hashes recorded on main before the change (2026-12-11).
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { finalise, prepare, render } from "@/lib/rekha/engine";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { defaultKit } from "@/lib/rekha/kits";
import { fnv1aString, hashTyped } from "@/lib/rekha/math/hash";

import { syntheticInput } from "../../fixtures/rekha-synthetic";

const PINNED: Record<string, string> = {
  "synthetic@1": "e44fdcf4:ecf1a136:dc9a5418",
  "synthetic@1.15": "dabad843:f0adf7e1:a2fcb7ad",
  "synthetic@1.6": "8a81bddb:64be1ebc:6d5683b8",
  "portrait@1": "9faf8a5e:a5003bcc:7d2dd377",
  "portrait@1.15": "f78f4388:c9906c75:5ebc62c6",
  "portrait@1.6": "4bcd8f80:0dec3c67:ccbdf494",
};

describe("classic kit after the kit.json move", () => {
  const d = JSON.parse(readFileSync("tests/fixtures/portrait-intake.json", "utf8")) as {
    landmarks: number[];
    mask: number[];
    width: number;
    height: number;
    crop: { x: number; y: number; w: number; h: number };
  };
  const portrait = {
    landmarks: new Float32Array(d.landmarks),
    image: { width: d.width, height: d.height },
    mask: decodeMask(new Uint8Array(d.mask)),
    crop: d.crop,
    kit: defaultKit(),
    persona: null,
    seed: 99,
  };
  for (const name of ["synthetic", "portrait"] as const) {
    for (const c of [1, 1.15, 1.6]) {
      it(`${name} at ${c} is unchanged`, () => {
        const input = name === "synthetic" ? syntheticInput() : portrait;
        const f = finalise(
          render(prepare(input), { caricature: c, detail: name === "portrait" ? 0.5 : 0 }),
        );
        const got = `${fnv1aString(f.svg).toString(16)}:${hashTyped(f.map.ids)}:${hashTyped(f.map.lineAlpha)}`;
        expect(got).toBe(PINNED[`${name}@${c}`]);
      });
    }
  }
});
