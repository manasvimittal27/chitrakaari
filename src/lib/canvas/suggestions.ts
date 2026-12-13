/**
 * Colour suggestions in the studio: tap a region with Fill and 4 to 6 chips appear for what that
 * region is (from the kit's colour-plan.json). Skin offers the person's own tone first (measured
 * on the device), then two deeper and two lighter. There is no "colour everything" anywhere: a
 * chip only ever fills the one region that was tapped.
 */
import type { PlanKind } from "../kits/schema";
import type { RegionKind } from "../rekha/features/types";
import { type SkinTone, skinToneChips } from "../rekha/intake/skin-tone";
import type { StyleKit } from "../rekha/style/kit";

export interface Suggestion {
  name: string;
  hex: string;
}

const PLAN_KIND: Partial<Record<RegionKind, PlanKind>> = {
  hair: "hair",
  brow: "hair",
  headwear: "hair",
  skin: "skin",
  face: "skin",
  neck: "skin",
  ear: "skin",
  cheek: "cheek",
  lips: "lips",
  lip_upper: "lips",
  lip_lower: "lips",
  mouth_inner: "lips",
  eyes: "eyes",
  eye_white: "eyes",
  iris: "eyes",
  pupil: "eyes",
  bindi: "bindi",
  saree: "saree",
  attire: "saree",
  clothes: "saree",
  border: "border",
  flower: "flower",
  lotus: "lotus",
  leaf: "leaf",
  jewel: "jewellery",
  jewellery: "jewellery",
  background: "background",
  scene: "background",
  ground: "background",
};

export function planKindFor(kind: RegionKind | string): PlanKind | null {
  return (PLAN_KIND as Record<string, PlanKind | undefined>)[kind] ?? null;
}

export const MAX_SUGGESTIONS = 6;

export function suggestionsFor(
  kit: Pick<StyleKit, "colourPlan">,
  kind: RegionKind | string,
  skinTone?: SkinTone | null,
): Suggestion[] {
  const plan = planKindFor(kind);
  if (!plan) return [];
  if (plan === "skin" && skinTone) return skinToneChips(skinTone);
  return (kit.colourPlan?.[plan] ?? []).slice(0, MAX_SUGGESTIONS);
}
