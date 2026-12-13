/**
 * On-device skin tone: the face-skin pixels of the segmentation mask, highlights and shadows
 * trimmed by lightness (keep the 15th..85th percentile of L), then the median L, a and b. Only
 * these three numbers are kept, in IndexedDB with the intake; they are never sent anywhere.
 *
 * Chips: "Your tone" first, then two deeper (L -4, -8) and two lighter (L +3, +6). The first chip
 * is never lighter than what was measured (8-bit rounding is corrected downwards), and nothing
 * ever defaults to a lighter tone.
 */
import { hexToLab, type Lab, labToHex, rgbToLab } from "../../colour/lab";
import { MaskClass } from "./mask";

export type SkinTone = Lab;

export const SKIN_TRIM = { low: 0.15, high: 0.85 } as const;
/** Fewer face-skin pixels than this (at the 512 px mask) is too little to trust. */
export const SKIN_MIN_PIXELS = 150;
export const SKIN_STEPS = { deeper: [-4, -8], lighter: [3, 6] } as const;

const median = (v: number[]) => {
  const s = [...v].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * @param rgba pixels at the mask's size (the downscaled photo the segmenter saw)
 * @param mask category ids, one per pixel
 */
export function measureSkinTone(
  rgba: Uint8ClampedArray | Uint8Array,
  mask: Uint8Array,
  classId: number = MaskClass.faceSkin,
): SkinTone | null {
  const labs: Lab[] = [];
  const n = Math.min(mask.length, rgba.length >> 2);
  for (let i = 0; i < n; i++) {
    if (mask[i] !== classId) continue;
    const o = i * 4;
    if (rgba[o + 3]! < 128) continue;
    labs.push(rgbToLab(rgba[o]!, rgba[o + 1]!, rgba[o + 2]!));
  }
  if (labs.length < SKIN_MIN_PIXELS) return null;
  labs.sort((x, y) => x.L - y.L);
  const kept = labs.slice(
    Math.floor(labs.length * SKIN_TRIM.low),
    Math.ceil(labs.length * SKIN_TRIM.high),
  );
  const round = (x: number) => Math.round(x * 100) / 100;
  return {
    L: round(median(kept.map((p) => p.L))),
    a: round(median(kept.map((p) => p.a))),
    b: round(median(kept.map((p) => p.b))),
  };
}

const clampL = (L: number) => Math.min(96, Math.max(4, L));

/** The hex for a Lab colour whose L, after 8-bit rounding, is not above `maxL`. */
function hexNotLighter(lab: Lab, maxL: number): string {
  let L = lab.L;
  let hex = labToHex({ ...lab, L });
  for (let i = 0; i < 20 && hexToLab(hex).L > maxL; i++) {
    L -= 0.25;
    hex = labToHex({ ...lab, L });
  }
  return hex;
}

export interface SkinChip {
  name: string;
  hex: string;
}

/** "Your tone", two deeper, two lighter (in that order). */
export function skinToneChips(tone: SkinTone): SkinChip[] {
  const at = (dL: number) => ({ ...tone, L: clampL(tone.L + dL) });
  return [
    { name: "Your tone", hex: hexNotLighter(at(0), tone.L) },
    { name: "Deeper", hex: labToHex(at(SKIN_STEPS.deeper[0])) },
    { name: "Deepest", hex: labToHex(at(SKIN_STEPS.deeper[1])) },
    { name: "Lighter", hex: labToHex(at(SKIN_STEPS.lighter[0])) },
    { name: "Lightest", hex: labToHex(at(SKIN_STEPS.lighter[1])) },
  ];
}
