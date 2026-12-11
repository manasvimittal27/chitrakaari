import { describe, expect, it } from "vitest";

import { flattenSubpath, parsePathData, parseTransform } from "@/lib/kits/svg/path";
import { parseSvg } from "@/lib/kits/svg/parse";
import { parseXml } from "@/lib/kits/svg/xml";

const end = (d: number[]) => [d[d.length - 2], d[d.length - 1]];

describe("path data", () => {
  it("turns every command into cubics and tracks relative positions", () => {
    const [s] = parsePathData(
      "m10 10 l10 0 h10 v10 c0 5 -5 10 -10 10 s-10 -5 -10 -10 q0 -10 10 -10 t10 0 z",
    );
    expect(s!.closed).toBe(true);
    expect((s!.d.length - 2) % 6).toBe(0);
    expect(end(s!.d)).toEqual([10, 10]);
  });

  it("implicit lineto after moveto", () => {
    const [s] = parsePathData("M0,0 10,0 10,10");
    expect(end(s!.d)).toEqual([10, 10]);
    expect((s!.d.length - 2) / 6).toBe(2);
  });

  it("arcs land on their end point and stay on the circle", () => {
    const [s] = parsePathData("M0,50 A50,50 0 1 0 100,50 A50,50 0 1 0 0,50 Z");
    const pts = flattenSubpath(s!, 0.05);
    for (const [x, y] of pts) expect(Math.hypot(x - 50, y - 50)).toBeCloseTo(50, 0);
    expect(pts.length).toBeGreaterThan(30);
  });

  it("rejects garbage", () => {
    expect(() => parsePathData("M0,0 L10")).toThrow();
    expect(() => parsePathData("L10,10")).toThrow(/before moveto/);
    expect(() => parsePathData("M0,0 X10,10")).toThrow();
  });

  it("transforms compose left to right", () => {
    const m = parseTransform("translate(10,20) scale(2) rotate(90)");
    // (1,0) -> rotate -> (0,1) -> scale -> (0,2) -> translate -> (10,22)
    expect(m[0] * 1 + m[2] * 0 + m[4]).toBeCloseTo(10);
    expect(m[1] * 1 + m[3] * 0 + m[5]).toBeCloseTo(22);
    expect(() => parseTransform("translate(1,2) wobble(3)")).toThrow();
  });
});

describe("restricted SVG", () => {
  const doc = (inner: string, vb = "0 0 100 100") =>
    `<?xml version="1.0"?>\n<!-- made by hand -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><title>t</title>${inner}</svg>`;

  it("reads lines, regions and anchors, applying group transforms", () => {
    const s = parseSvg(
      doc(
        `<g id="lines" fill="none"><path d="M0,0 L10,0"/><g transform="translate(5,5)"><line x1="0" y1="0" x2="1" y2="1"/></g></g>` +
          `<g id="regions"><rect data-region="iris" x="1" y="1" width="5" height="5"/></g>` +
          `<g id="anchors" transform="translate(1,1)"><circle id="a-top" cx="10" cy="20" r="3"/></g>`,
      ),
    );
    expect(s.lines).toHaveLength(2);
    expect(s.lines[1]!.d.slice(0, 2)).toEqual([5, 5]);
    expect(s.regions[0]!.region).toBe("iris");
    expect(s.anchors.top).toEqual([11, 21]);
  });

  it("accepts fill:none from a style attribute", () => {
    expect(
      parseSvg(doc(`<g id="lines"><path style="stroke:#000;fill:none" d="M0,0 L1,1"/></g>`)).lines,
    ).toHaveLength(1);
  });

  for (const [name, inner, re] of [
    [
      "event handler",
      `<g id="lines" fill="none"><path onclick="x()" d="M0,0 L1,1"/></g>`,
      /"onclick" is not allowed/,
    ],
    [
      "href",
      `<g id="lines" fill="none"><path href="#x" d="M0,0 L1,1"/></g>`,
      /"href" is not allowed/,
    ],
    ["use", `<g id="lines" fill="none"><use/></g>`, /<use> is not allowed/],
    ["url() fill", `<g id="lines" fill="url(#g)"><path d="M0,0 L1,1"/></g>`, /external/],
    ["text", `<g id="lines" fill="none"><text>hi</text></g>`, /<text> is not allowed/],
    ["stray top-level path", `<path d="M0,0 L1,1"/>`, /top-level elements/],
    ["no lines", `<g id="regions"></g>`, /no line art/],
    [
      "bad anchor id",
      `<g id="lines" fill="none"><path d="M0,0 L1,1"/></g><g id="anchors"><circle id="top" cx="1" cy="1" r="1"/></g>`,
      /anchor id/,
    ],
  ] as const) {
    it(`refuses ${name}`, () => expect(() => parseSvg(doc(inner))).toThrow(re));
  }

  it("refuses CDATA, entity declarations and processing instructions", () => {
    expect(() => parseXml("<svg><![CDATA[x]]></svg>")).toThrow(/CDATA/);
    expect(() => parseXml('<!DOCTYPE svg [<!ENTITY x "y">]><svg/>')).toThrow(/internal subset/);
    expect(() => parseXml("<?php echo 1 ?><svg/>")).toThrow(/processing/);
    expect(() => parseXml('<svg a="&foo;"/>')).toThrow(/entity/);
  });
});
