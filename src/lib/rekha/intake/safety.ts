import { MaskClass } from "./mask";

/**
 * Basic on-device safety check on the segmentation mask.
 * Blocks photos where exposed body skin (not face skin) dominates the person relative to clothing.
 * Thresholds are deliberately conservative so ordinary photos (sleeveless tops, sarees, bare arms
 * in a selfie) pass; a server-side check of the finished painting arrives in Phase 4.
 */
export const SAFETY_THRESHOLDS = {
  /** body skin / (body skin + clothes) above this is "skin dominates clothing". */
  skinToClothingRatio: 0.65,
  /** ...and body skin must also cover at least this share of the whole frame. */
  minSkinShareOfFrame: 0.2,
} as const;

export interface SafetyResult {
  ok: boolean;
  bodySkinShare: number;
  skinToClothingRatio: number;
}

export function checkSafety(histogram: readonly number[]): SafetyResult {
  const total = histogram.reduce((a, b) => a + b, 0);
  const skin = histogram[MaskClass.bodySkin] ?? 0;
  const clothes = histogram[MaskClass.clothes] ?? 0;
  const bodySkinShare = total > 0 ? skin / total : 0;
  const skinToClothingRatio = skin + clothes > 0 ? skin / (skin + clothes) : 0;
  const blocked =
    bodySkinShare >= SAFETY_THRESHOLDS.minSkinShareOfFrame &&
    skinToClothingRatio > SAFETY_THRESHOLDS.skinToClothingRatio;
  return {
    ok: !blocked,
    bodySkinShare: round3(bodySkinShare),
    skinToClothingRatio: round3(skinToClothingRatio),
  };
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
