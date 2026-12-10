import { describe, expect, it } from "vitest";

import { finalise, prepare, render, renderOutline } from "@/lib/rekha/engine";
import { getFallbackProvider } from "@/lib/rekha/fallback";
import { classicKit } from "@/lib/rekha/kits/classic.kit";
import { hashTyped } from "@/lib/rekha/math/hash";
import { checkRegionInvariant, LINE_ID } from "@/lib/rekha/raster/regions";
import { StyleKitSchema } from "@/lib/rekha/style/kit-schema";

import { syntheticInput } from "../../fixtures/rekha-synthetic";

describe("Rekha engine", () => {
  it("renders a closed, fillable outline with all the expected regions", () => {
    const out = finalise(render(prepare(syntheticInput()), { caricature: 1.15, detail: 0 }));
    expect(out.svg.startsWith("<svg")).toBe(true);
    const kinds = new Set(out.map.regions.map((r) => r.kind));
    for (const k of [
      "background",
      "clothes",
      "neck",
      "face",
      "hair",
      "brow",
      "eye_white",
      "iris",
      "pupil",
      "lip_upper",
      "lip_lower",
      "ear",
    ]) {
      expect(kinds, `missing ${k}`).toContain(k);
    }
    expect(checkRegionInvariant(out.map.ids, out.map.regions)).toBeNull();
    // the line layer is not empty and line pixels are id 0
    let lines = 0;
    for (let i = 0; i < out.map.ids.length; i++) if (out.map.ids[i] === LINE_ID) lines++;
    expect(lines).toBeGreaterThan(20_000);
  });

  it("is deterministic: same input, byte-identical SVG and identical region map", () => {
    const a = renderOutline(syntheticInput(), { regions: true });
    const b = renderOutline(syntheticInput(), { regions: true });
    expect(a.svg).toBe(b.svg);
    expect("map" in a && "map" in b && hashTyped(a.map.ids) === hashTyped(b.map.ids)).toBe(true);
  });

  it("re-renders on slider change without re-preparing, and the caricature changes the drawing", () => {
    const prep = prepare(syntheticInput());
    const t0 = performance.now();
    const a = render(prep, { caricature: 1.0 });
    const b = render(prep, { caricature: 1.6 });
    const ms = (performance.now() - t0) / 2;
    expect(a.svg).not.toBe(b.svg);
    expect(ms).toBeLessThan(150);
  });

  it("detail adds lines only when the slider is up", () => {
    const prep = prepare(syntheticInput());
    const off = render(prep, { detail: 0 });
    const on = render(prep, { detail: 1 });
    expect(off.paths.some((p) => p.feature === "detail")).toBe(false);
    expect(on.paths.some((p) => p.feature === "detail")).toBe(true);
  });

  it("an open mouth gets its own region instead of a mouth line", () => {
    const out = finalise(render(prepare(syntheticInput({ mouthOpen: 0.12 })), {}));
    expect(out.map.regions.some((r) => r.kind === "mouth_inner")).toBe(true);
    expect(out.paths.some((p) => p.id === "mouth-line")).toBe(false);
  });

  it("clamps options", () => {
    const prep = prepare(syntheticInput());
    expect(render(prep, { caricature: 9, detail: -1 }).options).toEqual({
      caricature: 1.6,
      detail: 0,
    });
  });
});

describe("style kit and fallback", () => {
  it("classic kit matches the schema", () => {
    expect(StyleKitSchema.safeParse(classicKit).success).toBe(true);
  });
  it("fallback is off by default and has no provider even when on", () => {
    expect(getFallbackProvider(undefined)).toBeNull();
    expect(getFallbackProvider("false")).toBeNull();
    expect(getFallbackProvider("true")).toBeNull();
  });
});

describe("Rekha on a real portrait (public-domain fixture)", () => {
  it("is deterministic and keeps the one-region-per-pixel invariant", async () => {
    const { readFileSync } = await import("node:fs");
    const { decodeMask } = await import("@/lib/rekha/intake/mask");
    const d = JSON.parse(readFileSync("tests/fixtures/portrait-intake.json", "utf8")) as {
      landmarks: number[];
      mask: number[];
      width: number;
      height: number;
      crop: { x: number; y: number; w: number; h: number };
    };
    const input = {
      landmarks: new Float32Array(d.landmarks),
      image: { width: d.width, height: d.height },
      mask: decodeMask(new Uint8Array(d.mask)),
      crop: d.crop,
      kit: classicKit,
      persona: null,
      seed: 99,
    };
    const a = finalise(render(prepare(input), { caricature: 1.3 }));
    const b = finalise(render(prepare(input), { caricature: 1.3 }));
    expect(a.svg).toBe(b.svg);
    expect(hashTyped(a.map.ids)).toBe(hashTyped(b.map.ids));
    expect(checkRegionInvariant(a.map.ids, a.map.regions)).toBeNull();
    const kinds = new Set(a.map.regions.map((r) => r.kind));
    for (const k of ["face", "hair", "eye_white", "iris", "lip_upper", "lip_lower", "clothes"])
      expect(kinds).toContain(k);
  });
});
