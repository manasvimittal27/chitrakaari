import { describe, expect, it } from "vitest";

import { checkSafety } from "@/lib/rekha/intake/safety";

// [background, hair, bodySkin, faceSkin, clothes, others], as shares of 1000 pixels.
describe("on-device safety check", () => {
  it.each([
    ["everyday portrait", [450, 80, 40, 150, 260, 20], true],
    ["sleeveless top, arms visible", [400, 70, 150, 130, 240, 10], true],
    ["saree with bare midriff", [380, 60, 170, 110, 270, 10], true],
    ["close-up selfie, almost no body", [300, 150, 10, 520, 20, 0], true],
    ["bare skin dominates the frame", [300, 60, 450, 110, 70, 10], false],
    ["shirtless, little clothing", [350, 50, 330, 120, 140, 10], false],
  ] as const)("%s", (_label, hist, ok) => {
    expect(checkSafety(hist).ok).toBe(ok);
  });

  it("handles an empty mask", () => {
    expect(checkSafety([0, 0, 0, 0, 0, 0])).toEqual({
      ok: true,
      bodySkinShare: 0,
      skinToClothingRatio: 0,
    });
  });
});
