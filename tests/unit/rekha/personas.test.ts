import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  compilePersona,
  compileTemplate,
  type PersonaTemplate,
  templateFor,
} from "@/lib/kits/persona";
import { finalise, prepare, render, type RekhaInput } from "@/lib/rekha/engine";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { getKit, KITS, offeredWith, PERSONAS, personasFor } from "@/lib/rekha/kits";
import { pointInRing } from "@/lib/rekha/math/polygon";
import {
  apply,
  fitSimilarity,
  fitSimilarityWeighted,
  scaleOf,
  type Similarity,
} from "@/lib/rekha/math/similarity";
import type { Pt } from "@/lib/rekha/math/vec";
import {
  cutHair,
  fitPersona,
  MAX_ROTATION,
  occludeLines,
  type PersonaInput,
  type Slot,
  templateFrame,
} from "@/lib/rekha/persona/compose";
import { checkRegionInvariant } from "@/lib/rekha/raster/regions";
import type { FeaturePath } from "@/lib/rekha/features/types";
import { lineSpec, type StyleKit } from "@/lib/rekha/style/kit";

const d = JSON.parse(readFileSync("tests/fixtures/portrait-intake.json", "utf8")) as {
  landmarks: number[];
  mask: number[];
  width: number;
  height: number;
  crop: { x: number; y: number; w: number; h: number };
};
const base = (kit: StyleKit, persona: PersonaInput | null): Omit<RekhaInput, "options"> => ({
  landmarks: new Float32Array(d.landmarks),
  image: { width: d.width, height: d.height },
  mask: decodeMask(new Uint8Array(d.mask)),
  crop: d.crop,
  kit,
  persona,
  seed: 7,
});

const GEN = "src/lib/rekha/kits/generated/personas";
function personaInput(slug: string, kit: StyleKit): PersonaInput {
  const p = PERSONAS.find((x) => x.slug === slug)!;
  const file = p.templates[templateFor(p, kit.slug)]!;
  const template = JSON.parse(readFileSync(join(GEN, slug, file), "utf8")) as PersonaTemplate;
  return { slug, hair: p.hair, template };
}

const sim = (deg: number, s: number, tx: number, ty: number): Similarity => ({
  a: s * Math.cos((deg * Math.PI) / 180),
  b: s * Math.sin((deg * Math.PI) / 180),
  tx,
  ty,
});
const close = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const slotOf = (t: Similarity, s: Slot): Slot => ({
  eyeL: apply(t, s.eyeL),
  eyeR: apply(t, s.eyeR),
  chin: apply(t, s.chin),
  hairline: apply(t, s.hairline),
});
const PERSON: Slot = {
  eyeL: [1150, 900],
  eyeR: [900, 905],
  chin: [1030, 1330],
  hairline: [1020, 640],
};

describe("persona transform maths", () => {
  it("weighted similarity recovers an exact transform whatever the weights", () => {
    const t = sim(9, 1.3, 40, -25);
    const from: Pt[] = [PERSON.eyeL, PERSON.eyeR, PERSON.chin, PERSON.hairline];
    const to = from.map((p) => apply(t, p));
    for (const w of [
      [1, 1, 1, 1],
      [2, 2, 1.5, 0.5],
      [5, 0.1, 3, 0],
    ]) {
      const r = fitSimilarityWeighted(from, to, w);
      expect(r.a).toBeCloseTo(t.a, 9);
      expect(r.b).toBeCloseTo(t.b, 9);
      expect(r.tx).toBeCloseTo(t.tx, 6);
      expect(r.ty).toBeCloseTo(t.ty, 6);
    }
  });

  it("equal weights give the unweighted fit", () => {
    const from: Pt[] = [
      [0, 0],
      [100, 10],
      [40, 130],
      [60, -80],
    ];
    const to: Pt[] = [
      [12, 4],
      [118, 30],
      [30, 150],
      [90, -60],
    ];
    const a = fitSimilarity(from, to);
    const b = fitSimilarityWeighted(from, to, [3, 3, 3, 3]);
    for (const k of ["a", "b", "tx", "ty"] as const) expect(b[k]).toBeCloseTo(a[k], 9);
  });

  it("weights pull the fit towards the eyes", () => {
    // template eyes match a pure translation, chin and hairline disagree
    const slot: Slot = {
      eyeL: [PERSON.eyeL[0] + 50, PERSON.eyeL[1]],
      eyeR: [PERSON.eyeR[0] + 50, PERSON.eyeR[1]],
      chin: [PERSON.chin[0] + 50, PERSON.chin[1] + 60],
      hairline: [PERSON.hairline[0] + 50, PERSON.hairline[1] - 60],
    };
    const f = fitPersona(PERSON, slot);
    const keys = ["eyeL", "eyeR", "chin", "hairline"] as const;
    const plain = fitSimilarity(
      keys.map((k) => PERSON[k]),
      keys.map((k) => slot[k]),
    );
    const eyeErr = (t: Similarity) =>
      close(apply(t, PERSON.eyeL), slot.eyeL) + close(apply(t, PERSON.eyeR), slot.eyeR);
    expect(eyeErr(f.T)).toBeLessThan(eyeErr(plain));
  });

  it("an in-range transform is exact and unclamped", () => {
    const t = sim(-6, 0.9, 120, 80);
    const f = fitPersona(PERSON, slotOf(t, PERSON));
    expect(f.clamped).toEqual({ rotation: false, scale: false });
    for (const k of ["eyeL", "eyeR", "chin", "hairline"] as const) {
      expect(close(apply(f.T, PERSON[k]), apply(t, PERSON[k]))).toBeLessThan(1e-6);
    }
  });

  it("clamps rotation to ±12° and keeps the weighted centroid on target", () => {
    const t = sim(30, 1, 0, 0);
    const slot = slotOf(t, PERSON);
    const f = fitPersona(PERSON, slot);
    expect(f.clamped.rotation).toBe(true);
    expect(Math.abs(Math.atan2(f.T.b, f.T.a))).toBeCloseTo(MAX_ROTATION, 9);
    const w = [2, 2, 1.5, 0.5];
    const keys = ["eyeL", "eyeR", "chin", "hairline"] as const;
    const c = (pts: Pt[]) => {
      const W = w.reduce((a, b) => a + b, 0);
      return [0, 1].map((j) => pts.reduce((a, p, i) => a + w[i]! * p[j]!, 0) / W) as Pt;
    };
    const mapped = c(keys.map((k) => apply(f.T, PERSON[k])));
    expect(close(mapped, c(keys.map((k) => slot[k])))).toBeLessThan(1e-6);
  });

  it("clamps scale to 0.8..1.25 x the eye-distance ratio", () => {
    // eye distance says 1.0, but chin and hairline say much bigger
    const slot: Slot = {
      eyeL: PERSON.eyeL,
      eyeR: PERSON.eyeR,
      chin: [PERSON.chin[0], PERSON.chin[1] + 2000],
      hairline: [PERSON.hairline[0], PERSON.hairline[1] - 2000],
    };
    const f = fitPersona(PERSON, slot);
    expect(scaleOf(f.raw)).toBeGreaterThan(1.25);
    expect(f.clamped.scale).toBe(true);
    expect(scaleOf(f.T)).toBeCloseTo(1.25, 9);
  });

  it("fits the template into a border window (contain, centred)", () => {
    const win: Pt[] = [
      [200, 200],
      [1848, 200],
      [1848, 2000],
      [200, 2000],
    ];
    const t = templateFrame(win);
    expect(t.b).toBe(0);
    const tl = apply(t, [0, 0]);
    const br = apply(t, [2048, 2560]);
    expect(tl[0]).toBeGreaterThanOrEqual(199.999);
    expect(tl[1]).toBeGreaterThanOrEqual(199.999);
    expect(br[0]).toBeLessThanOrEqual(1848.001);
    expect(br[1]).toBeLessThanOrEqual(2000.001);
    expect(Math.abs(br[1] - tl[1] - 1800)).toBeLessThan(1e-6); // height-limited
    expect(Math.abs((tl[0] + br[0]) / 2 - 1024)).toBeLessThan(1e-6);
    expect(templateFrame(null)).toEqual({ a: 1, b: 0, tx: 0, ty: 0 });
  });
});

describe("hair mask and occlusion", () => {
  const sq = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  it("cuts the masked part of the hair", () => {
    const hair = { outer: sq(600, 300, 1400, 1100), holes: [] };
    const cut = cutHair(hair, [sq(500, 200, 1500, 700)])!;
    expect(cut).not.toBeNull();
    const ys = cut.outer.map((p) => p[1]);
    expect(Math.min(...ys)).toBeGreaterThan(690);
    expect(Math.max(...ys)).toBeGreaterThan(1090);
    expect(cutHair(hair, [sq(0, 0, 2048, 2560)])).toBeNull();
  });

  it("drops hidden runs of a line and keeps the region", () => {
    const ring = sq(100, 100, 900, 900);
    const dense: Pt[] = [];
    for (let i = 0; i < 4; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % 4]!;
      for (let k = 0; k < 40; k++)
        dense.push([a[0] + ((b[0] - a[0]) * k) / 40, a[1] + ((b[1] - a[1]) * k) / 40]);
    }
    const face: FeaturePath = {
      id: "face",
      feature: "face",
      closed: true,
      points: dense,
      region: "face",
      line: true,
    };
    const out = occludeLines([face], [sq(0, 0, 1000, 300)]);
    const region = out.find((p) => p.id === "face")!;
    expect(region.line).toBe(false);
    expect(region.region).toBe("face");
    const runs = out.filter((p) => p.id.startsWith("face-v"));
    expect(runs.length).toBe(1); // the seam is not split
    for (const r of runs) for (const p of r.points) expect(p[1]).toBeGreaterThanOrEqual(300);
  });
});

describe("persona schema", () => {
  const tpl = (anchors: string) =>
    new TextEncoder().encode(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2560"><g id="lines" fill="none"><path d="M0,0 L10,10"/></g><g id="regions"><path data-region="attire" d="M0,0 L100,0 L100,100 Z"/></g><g id="anchors">${anchors}</g></svg>`,
    );
  const good =
    '<circle id="a-eyeL" cx="1124" cy="800" r="5"/><circle id="a-eyeR" cx="924" cy="800" r="5"/><circle id="a-chin" cx="1024" cy="1200" r="5"/><circle id="a-hairline" cx="1024" cy="600" r="5"/>';
  const json = (over: Record<string, unknown> = {}) => ({
    v: 1,
    slug: "test-p",
    name: "Test persona",
    description: "A persona used only by the tests.",
    category: "fun",
    relationships: ["friend"],
    templates: { default: "assets/t.svg" },
    hair: "full",
    contentAttested: true,
    credits: {
      artistName: "Test",
      artistLocation: "Test",
      royaltyPercent: 0,
      consentRecorded: false,
    },
    ...over,
  });
  const src = (bytes: Uint8Array) => ({
    read: (rel: string) => (rel === "assets/t.svg" ? bytes : null),
    hash: () => "deadbeefcafe",
    publicBase: "/personas/test-p",
  });

  it("compiles a valid persona", () => {
    const r = compilePersona(json(), src(tpl(good)), "test-p");
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  it("refuses deities and religious figures", () => {
    for (const name of ["Krishna and Radha", "Temple bells"]) {
      const r = compilePersona(json({ name }), src(tpl(good)));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.join(" ")).toMatch(/religious/);
    }
  });

  it("requires the attestation", () => {
    expect(compilePersona(json({ contentAttested: false }), src(tpl(good))).ok).toBe(false);
  });

  it("checks the face slot anchors", () => {
    const swapped = good.replace('id="a-eyeL" cx="1124"', 'id="a-eyeL" cx="824"');
    const r = compileTemplate(tpl(swapped));
    expect("errors" in r && r.errors.join(" ")).toMatch(/subject's left eye/);
    const missing = good.replace(/<circle id="a-chin"[^>]*>/, "");
    expect("errors" in compileTemplate(tpl(missing))).toBe(true);
    const chinUp = good.replace('cy="1200"', 'cy="820"');
    expect("errors" in compileTemplate(tpl(chinUp))).toBe(true);
  });

  it("needs a hair mask for under-headwear hair", () => {
    const r = compilePersona(json({ hair: "under-headwear" }), src(tpl(good)));
    expect(r.ok).toBe(false);
  });
});

describe("personas render", () => {
  const kits = Object.values(KITS).filter((k) => !k.hidden || k.slug === "classic");

  it("seeds 8 scenes with couple, family and fun, plus Kamalini's two templates", () => {
    expect(PERSONAS.map((p) => p.slug).sort()).toEqual(
      [
        "bride-groom",
        "kamalini-dreaming",
        "kamalini-lotus-pond",
        "chai-terrace",
        "cricket-captain",
        "desi-superhero",
        "kitchen-queen",
        "monsoon-walk",
        "morning-newspaper",
        "raja-rani",
      ].sort(),
    );
    expect(personasFor("partner", "madhubani").map((p) => p.slug)).toContain("raja-rani");
    expect(personasFor("grandparent", "madhubani").map((p) => p.slug)).not.toContain("raja-rani");
  });

  it("template lines are drawn exactly like the face line in every kit", () => {
    for (const k of Object.values(KITS))
      expect(lineSpec(k, "template")).toEqual(lineSpec(k, "face"));
  });

  for (const kit of kits) {
    // hair "template" personas (Kamalini) have their own suite: tests/unit/rekha/kamalini.test.ts
    for (const p of PERSONAS.filter((x) => offeredWith(x, kit) && x.hair !== "template")) {
      it(`${kit.slug} × ${p.slug}: region invariant, face in the slot, one drawing`, () => {
        const persona = personaInput(p.slug, kit);
        const prev = render(prepare(base(kit, persona)), { caricature: kit.defaults.caricature });
        const fit = prev.personaFit!;
        expect(fit).not.toBeNull();
        const out = finalise(prev);
        expect(checkRegionInvariant(out.map.ids, out.map.regions)).toBeNull();
        const kinds = new Set(out.map.regions.map((r) => r.kind));
        expect(kinds).toContain("face");
        expect(kinds).toContain("attire");
        // the person's own body is replaced by the template
        expect(kinds).not.toContain("clothes");
        expect(kinds).not.toContain("neck");
        // template and face lines come out of one renderer pass with one line spec
        const tplLines = prev.paths.filter((x) => x.feature === "template" && x.line);
        expect(tplLines.length).toBeGreaterThan(0);
        expect(prev.lines.some((l) => l.id.startsWith("tpl-line-"))).toBe(true);
        // nothing of the person is drawn under headwear
        const hw = prev.paths.filter((x) => x.region === "headwear").map((x) => x.points);
        const person = prev.paths.filter(
          (x) => x.line && x.feature !== "template" && x.feature !== "border",
        );
        for (const ring of hw) {
          for (const x of person) {
            const inside = x.points.filter((q) => pointInRing(q, ring)).length;
            expect(inside, `${x.id} under headwear`).toBe(0);
          }
        }
      });
    }
  }

  it("lands the eyes on the template slot", () => {
    for (const slug of ["desi-superhero", "raja-rani"]) {
      const kit = getKit("madhubani")!;
      const prev = render(prepare(base(kit, personaInput(slug, kit))), { caricature: 1.15 });
      const f = prev.personaFit!;
      const iod = close(f.target.eyeL, f.target.eyeR);
      expect(close(apply(f.T, f.person.eyeL), f.target.eyeL)).toBeLessThan(0.2 * iod);
      expect(close(apply(f.T, f.person.eyeR), f.target.eyeR)).toBeLessThan(0.2 * iod);
      // the face really is drawn there: the face region contains both slot eyes
      const face = prev.paths.find((x) => x.id === "face")!;
      expect(pointInRing(f.target.eyeL, face.points)).toBe(true);
      expect(pointInRing(f.target.eyeR, face.points)).toBe(true);
    }
  });
});
