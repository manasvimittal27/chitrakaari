import { describe, expect, it } from "vitest";

import { buildShareText } from "@/lib/gifts/whatsapp";
import { labelSlug, styleCredit } from "@/lib/kits/label";
import { getKit, listedKits, styleCreditForSlug } from "@/lib/rekha/kits";

describe("style labels and credits", () => {
  it("every listed folk style is '<Name>-inspired', our own styles say so", () => {
    for (const k of listedKits())
      expect(styleCredit(k).label).toBe(
        k.ownStyle ? `${k.name} style by Chitrakaari` : `${k.name}-inspired`,
      );
    expect(styleCreditForSlug("kamalini").label).toBe("Kamalini style by Chitrakaari");
  });

  it("credits the artist only once consent is recorded", () => {
    const k = getKit("madhubani")!;
    const off = styleCredit({ ...k, credits: { ...k.credits, consentRecorded: false } });
    expect(off.credit).toBeNull();
    const on = styleCredit({
      ...k,
      credits: {
        ...k.credits,
        artistName: "Asha",
        artistLocation: "Ranti, Bihar",
        consentRecorded: true,
      },
    });
    expect(on.credit).toBe("Style by Asha, Ranti, Bihar");
  });

  it("the house style is just 'Classic line' and unknown slugs fall back to it", () => {
    expect(styleCreditForSlug("classic")).toEqual({
      slug: "classic",
      label: "Classic line",
      credit: null,
    });
    expect(styleCreditForSlug("nope").label).toBe("Classic line");
    expect(styleCreditForSlug(null).label).toBe("Classic line");
  });

  it("makes file-name slugs", () => {
    expect(labelSlug("Madhubani-inspired")).toBe("madhubani-inspired");
    expect(labelSlug("  Asha & Ravi ")).toBe("asha-ravi");
  });

  it("puts the style and credit in the WhatsApp text", () => {
    const text = buildShareText({
      recipientName: "Ma",
      senderName: "Riya",
      url: "https://x.test/g/abc",
      style: { label: "Warli-inspired", credit: "Style by Asha, Dahanu" },
    });
    expect(text).toContain("Warli-inspired portrait · Style by Asha, Dahanu");
    expect(text).toContain("https://x.test/g/abc");
  });
});
