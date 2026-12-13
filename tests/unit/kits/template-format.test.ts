import { describe, expect, it } from "vitest";

import { compileTemplate, PersonaFileSchema } from "@/lib/kits/persona";
import { parseSvg } from "@/lib/kits/svg/parse";

const enc = (s: string) => new TextEncoder().encode(s);

const ANCHORS = `<g id="anchors">
  <circle id="a-eyeL" cx="1150" cy="900" r="8"/><circle id="a-eyeR" cx="900" cy="900" r="8"/>
  <circle id="a-chin" cx="1025" cy="1340" r="8"/><circle id="a-hairline" cx="1025" cy="620" r="8"/>
</g>`;

function tpl(lines: string, regions = "") {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2560">
  <g id="lines" fill="none">${lines}</g>
  <g id="regions">${regions}</g>
  ${ANCHORS}
</svg>`;
}

describe("template format v2", () => {
  it("reads data-region-kind, data-weight and data-join", () => {
    const svg = parseSvg(
      tpl(
        `<path d="M0 0 L10 10"/><path data-weight="fine" d="M0 20 L10 30"/>
         <path data-join="neck-left" d="M1100 1300 L1100 1600"/>`,
        `<path id="s" data-region-kind="saree" d="M0 0 H100 V100 H0 Z"/>`,
      ),
    );
    expect(svg.lineMeta).toEqual([
      { weight: null, join: null },
      { weight: "fine", join: null },
      { weight: null, join: "neck-left" },
    ]);
    expect(svg.regions[0]!.region).toBe("saree");
  });

  it("rejects unknown weights and joins", () => {
    expect(() => parseSvg(tpl(`<path data-weight="bold" d="M0 0 L1 1"/>`))).toThrow(/data-weight/);
    expect(() => parseSvg(tpl(`<path data-join="arm" d="M0 0 L1 1"/>`))).toThrow(/data-join/);
  });

  it("compiles fine-line indices and the neck joins", () => {
    const res = compileTemplate(
      enc(
        tpl(
          `<path d="M0 0 L10 10"/><path data-weight="fine" d="M0 20 L10 30"/>
           <path data-join="neck-left" d="M1100 1300 L1100 1600"/>
           <path data-join="neck-right" d="M950 1300 L950 1600"/>`,
          `<path data-region-kind="hairmask" d="M800 500 H1250 V700 H800 Z"/>
           <circle data-region-kind="lotus" cx="300" cy="2200" r="80"/>`,
        ),
      ),
    );
    if ("errors" in res) throw new Error(res.errors.join("\n"));
    expect(res.template.fine).toEqual([1]);
    expect(res.template.joins).toEqual({ neckLeft: 2, neckRight: 3 });
    expect(res.template.hairMask).toHaveLength(1);
    expect(res.template.regions.map((r) => r.region)).toEqual(["lotus"]);
  });

  it("needs both neck joins", () => {
    const res = compileTemplate(enc(tpl(`<path data-join="neck-left" d="M0 0 L1 1"/>`)));
    expect("errors" in res && res.errors.join()).toMatch(/both/);
  });

  it("rejects region kinds outside the list", () => {
    const res = compileTemplate(
      enc(tpl(`<path d="M0 0 L1 1"/>`, `<path data-region-kind="sky" d="M0 0 H9 V9 Z"/>`)),
    );
    expect("errors" in res && res.errors.join()).toMatch(/"sky"/);
  });
});

describe("persona.json: hair template and kits", () => {
  const base = {
    v: 1,
    slug: "kamalini-test",
    name: "Test",
    description: "A test template for the schema.",
    category: "fun",
    relationships: ["myself"],
    templates: { default: "assets/t.svg" },
    hair: "template",
    kits: ["kamalini"],
    contentAttested: true,
    credits: {
      artistName: "Test",
      artistLocation: "India",
      royaltyPercent: 0,
      consentRecorded: false,
    },
  };
  it("accepts and fills fit defaults", () => {
    const p = PersonaFileSchema.parse(base);
    expect(p.fit.scale).toBe(1);
    expect(p.kits).toEqual(["kamalini"]);
  });
  it("clamps fit tuning", () => {
    expect(
      PersonaFileSchema.safeParse({
        ...base,
        fit: { ...PersonaFileSchema.parse(base).fit, scale: 3 },
      }).success,
    ).toBe(false);
  });
});
