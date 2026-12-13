import { describe, expect, it } from "vitest";

import { activeItem, mainBrush, toolbarFor } from "@/components/studio/toolbar";
import type { ToolSettings } from "@/components/studio/controller";
import { planKindFor, suggestionsFor } from "@/lib/canvas/suggestions";
import { hexToLab } from "@/lib/colour/lab";
import { getKit } from "@/lib/rekha/kits";

const kamalini = getKit("kamalini")!;
const madhubani = getKit("madhubani")!;

const base: ToolSettings = {
  tool: "fill",
  color: 0,
  brush: "soft",
  size: 30,
  soft: 50,
  stayInside: true,
  motifId: null,
  stampSize: 200,
  stampRot: 0,
  patternId: null,
  hatchId: null,
  gold: false,
};

describe("studio toolbar", () => {
  it("gives Kamalini Fill, Brush, Watercolour, Line pattern, Stamps, Eraser", () => {
    expect(toolbarFor(kamalini).map((i) => i.id)).toEqual([
      "fill",
      "brush",
      "wash",
      "hatch",
      "stamp",
      "eraser",
    ]);
    expect(mainBrush(kamalini).id).toBe("soft");
  });

  it("keeps the folk-art kits' tools (no watercolour, no hatch)", () => {
    const ids = toolbarFor(madhubani).map((i) => i.id);
    expect(ids).not.toContain("wash");
    expect(ids).not.toContain("hatch");
    expect(ids).toContain("fill");
  });

  it("lights the right item, and none for More tools", () => {
    const items = toolbarFor(kamalini);
    expect(activeItem(items, { ...base, tool: "brush", brush: "wash" })).toBe("wash");
    expect(activeItem(items, { ...base, tool: "brush", brush: "soft" })).toBe("brush");
    expect(activeItem(items, { ...base, tool: "brush", brush: "pencil" })).toBeNull();
    expect(activeItem(items, { ...base, tool: "eyedropper" })).toBeNull();
    expect(activeItem(items, { ...base, tool: "hatch" })).toBe("hatch");
  });
});

describe("colour suggestions", () => {
  it("maps face parts to plan kinds", () => {
    expect(planKindFor("lip_upper")).toBe("lips");
    expect(planKindFor("iris")).toBe("eyes");
    expect(planKindFor("neck")).toBe("skin");
    expect(planKindFor("saree")).toBe("saree");
    expect(planKindFor("nonsense")).toBeNull();
  });

  it("offers 4 to 6 chips for every kind Kamalini draws", () => {
    for (const kind of ["hair", "skin", "lips", "eyes", "saree", "lotus", "background", "border"]) {
      const s = suggestionsFor(kamalini, kind);
      expect(s.length).toBeGreaterThanOrEqual(4);
      expect(s.length).toBeLessThanOrEqual(6);
    }
  });

  it("puts the measured skin tone first, never lighter", () => {
    const tone = { L: 46.2, a: 15.1, b: 21.7 };
    const s = suggestionsFor(kamalini, "face", tone);
    expect(s[0]!.name).toBe("Your tone");
    expect(hexToLab(s[0]!.hex).L).toBeLessThanOrEqual(tone.L);
  });
});
