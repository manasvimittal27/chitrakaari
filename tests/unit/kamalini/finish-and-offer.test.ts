import { describe, expect, it } from "vitest";

import { downloadName, signatureLines } from "@/lib/canvas/finish";
import { isOffered, OFFERED_STYLES, offeredKits, onlyStyle } from "@/lib/kits/offered";
import { getKit, listedKits } from "@/lib/rekha/kits";

describe("offered styles", () => {
  it("offers Kamalini only, so the picker is skipped", () => {
    expect(OFFERED_STYLES).toEqual(["kamalini"]);
    expect(onlyStyle()).toBe("kamalini");
    expect(isOffered("madhubani")).toBe(false);
  });

  it("keeps the folk-art kits built and listed (one line brings them back)", () => {
    const listed = listedKits().map((k) => k.slug);
    expect(listed).toEqual(expect.arrayContaining(["madhubani", "warli", "pattachitra"]));
    expect(offeredKits(listedKits()).map((k) => k.slug)).toEqual(["kamalini"]);
  });

  it("drops a hidden published copy", () => {
    expect(offeredKits([{ slug: "kamalini", hidden: true }])).toEqual([]);
  });
});

describe("signature", () => {
  const kamalini = getKit("kamalini")!;
  const madhubani = getKit("madhubani")!;

  it("signs own styles as '<Style>, painted by <name>' with the label", () => {
    expect(signatureLines(kamalini, "  Mishu  ")).toEqual({
      main: "Kamalini, painted by Mishu",
      credit: "Kamalini style by Chitrakaari",
    });
  });

  it("always carries the label, even without a name", () => {
    expect(signatureLines(kamalini, "")).toEqual({
      main: "Kamalini",
      credit: "Kamalini style by Chitrakaari",
    });
  });

  it("keeps the name-only signature for folk-art kits", () => {
    expect(signatureLines(madhubani, "Asha")).toEqual({ main: "Asha", credit: null });
  });

  it("makes a safe download name", () => {
    expect(downloadName("Kamalini", "Mishu Mittal")).toBe("kamalini-painted-by-mishu-mittal.png");
    expect(downloadName("Kamalini", "")).toBe("kamalini-painting.png");
    expect(downloadName("Kamalini", "../evil/name")).toBe("kamalini-painted-by-evilname.png");
  });
});
