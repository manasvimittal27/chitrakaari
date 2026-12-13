import { describe, expect, it } from "vitest";

import { hexToLab, labToHex, labToRgb, rgbToLab } from "@/lib/colour/lab";
import { MaskClass } from "@/lib/rekha/intake/mask";
import { measureSkinTone, SKIN_MIN_PIXELS, skinToneChips } from "@/lib/rekha/intake/skin-tone";

function rng(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/** A synthetic face: skin pixels around a base colour, plus highlights, shadows and hair. */
function synthetic(base: [number, number, number], n = 4000, seed = 7) {
  const r = rng(seed);
  const rgba = new Uint8ClampedArray(n * 4);
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const u = r();
    let c: [number, number, number];
    let cls: number = MaskClass.faceSkin;
    if (u < 0.08)
      c = [250, 245, 240]; // specular highlight
    else if (u < 0.16)
      c = base.map((v) => v * 0.35) as [number, number, number]; // shadow
    else if (u < 0.3) {
      c = [20, 15, 12];
      cls = MaskClass.hair;
    } else c = base.map((v) => v + (r() - 0.5) * 16) as [number, number, number];
    rgba.set([...c, 255], i * 4);
    mask[i] = cls;
  }
  return { rgba, mask };
}

const TONES: [string, [number, number, number]][] = [
  ["deep", [92, 58, 40]],
  ["brown", [141, 90, 62]],
  ["wheatish", [196, 145, 110]],
  ["light", [232, 196, 170]],
];

describe("Lab conversion", () => {
  it("round-trips sRGB through Lab within 1 step", () => {
    for (const c of [
      [0, 0, 0],
      [255, 255, 255],
      [200, 100, 50],
      [12, 200, 180],
    ] as const) {
      const back = labToRgb(rgbToLab(c[0], c[1], c[2]));
      back.forEach((v, i) => expect(Math.abs(v - c[i]!)).toBeLessThanOrEqual(1));
    }
  });

  it("matches reference values", () => {
    const w = rgbToLab(255, 255, 255);
    expect(w.L).toBeCloseTo(100, 1);
    expect(hexToLab("#808080").L).toBeCloseTo(53.59, 1);
  });
});

describe("skin tone", () => {
  it.each(TONES)("measures %s skin close to its true colour", (_name, base) => {
    const { rgba, mask } = synthetic(base);
    const tone = measureSkinTone(rgba, mask)!;
    const truth = rgbToLab(...base);
    expect(Math.abs(tone.L - truth.L)).toBeLessThan(2.5);
    expect(Math.abs(tone.a - truth.a)).toBeLessThan(2.5);
    expect(Math.abs(tone.b - truth.b)).toBeLessThan(2.5);
  });

  it("ignores highlights (trimming keeps the median honest)", () => {
    const base: [number, number, number] = [120, 78, 55];
    const { rgba, mask } = synthetic(base);
    const naive = (() => {
      let L = 0;
      let k = 0;
      for (let i = 0; i < mask.length; i++)
        if (mask[i] === MaskClass.faceSkin) {
          L += rgbToLab(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!).L;
          k++;
        }
      return L / k;
    })();
    const tone = measureSkinTone(rgba, mask)!;
    expect(Math.abs(tone.L - rgbToLab(...base).L)).toBeLessThan(
      Math.abs(naive - rgbToLab(...base).L),
    );
  });

  it("returns null with too few skin pixels", () => {
    const { rgba } = synthetic([150, 100, 70], SKIN_MIN_PIXELS);
    expect(measureSkinTone(rgba, new Uint8Array(SKIN_MIN_PIXELS))).toBeNull();
  });

  it("offers Your tone first, two deeper, then two lighter", () => {
    const chips = skinToneChips({ L: 50, a: 14, b: 20 });
    expect(chips.map((c) => c.name)).toEqual([
      "Your tone",
      "Deeper",
      "Deepest",
      "Lighter",
      "Lightest",
    ]);
    const L = chips.map((c) => hexToLab(c.hex).L);
    expect(L[1]!).toBeLessThan(L[0]!);
    expect(L[2]!).toBeLessThan(L[1]!);
    expect(L[3]!).toBeGreaterThan(L[0]!);
    expect(L[4]!).toBeGreaterThan(L[3]!);
  });

  it("never makes Your tone lighter than measured, across the whole range", () => {
    const r = rng(42);
    for (let i = 0; i < 2000; i++) {
      // the range of human skin in Lab (out-of-gamut colours are not skin)
      const tone = { L: 25 + r() * 60, a: 5 + r() * 18, b: 8 + r() * 22 };
      const [first] = skinToneChips(tone);
      expect(hexToLab(first!.hex).L).toBeLessThanOrEqual(tone.L + 1e-9);
      // and it is still the same colour (within 1 L of the measurement)
      expect(tone.L - hexToLab(first!.hex).L).toBeLessThan(1.5);
    }
  });

  it("measures every synthetic tone without lightening it", () => {
    for (const [, base] of TONES) {
      const { rgba, mask } = synthetic(base, 4000, 3);
      const tone = measureSkinTone(rgba, mask)!;
      expect(hexToLab(skinToneChips(tone)[0]!.hex).L).toBeLessThanOrEqual(tone.L);
      expect(labToHex(tone)).toMatch(/^#[0-9A-F]{6}$/);
    }
  });
});
