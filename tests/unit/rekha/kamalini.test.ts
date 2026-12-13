import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { PersonaTemplate } from "@/lib/kits/persona";
import { finalise, prepare, render, type RekhaInput } from "@/lib/rekha/engine";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { getKit, PERSONAS, personasFor } from "@/lib/rekha/kits";
import { apply } from "@/lib/rekha/math/similarity";
import type { Pt } from "@/lib/rekha/math/vec";
import type { PersonaInput } from "@/lib/rekha/persona/compose";
import { fitEyesExact, joinToJaw, localWarp, slotWarp } from "@/lib/rekha/persona/template-fit";
import { checkRegionInvariant, LINE_ID } from "@/lib/rekha/raster/regions";

const d = JSON.parse(readFileSync("tests/fixtures/portrait-intake.json", "utf8")) as {
  landmarks: number[];
  mask: number[];
  width: number;
  height: number;
  crop: { x: number; y: number; w: number; h: number };
};
const kit = getKit("kamalini")!;
const GEN = "src/lib/rekha/kits/generated/personas";
const SLUGS = ["kamalini-dreaming", "kamalini-lotus-pond"] as const;

function personaInput(slug: string): PersonaInput {
  const p = PERSONAS.find((x) => x.slug === slug)!;
  const template = JSON.parse(
    readFileSync(join(GEN, slug, p.templates.default!), "utf8"),
  ) as PersonaTemplate;
  return { slug, hair: p.hair, template, fit: p.fit };
}

const input = (persona: PersonaInput): Omit<RekhaInput, "options"> => ({
  landmarks: new Float32Array(d.landmarks),
  image: { width: d.width, height: d.height },
  mask: decodeMask(new Uint8Array(d.mask)),
  crop: d.crop,
  kit,
  persona,
  seed: 11,
});
const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);

describe("Kamalini kit", () => {
  it("is labelled as our own style and only offers its own templates", () => {
    expect(kit.label).toBe("Kamalini style by Chitrakaari");
    expect(kit.ownStyle).toBe(true);
    expect(personasFor(null, "kamalini").map((p) => p.slug)).toEqual([...SLUGS]);
    // and its templates are not offered with other kits
    expect(personasFor(null, "madhubani").some((p) => p.slug.startsWith("kamalini"))).toBe(false);
  });
  it("has a colour plan for every template region kind", () => {
    for (const slug of SLUGS) {
      const t = personaInput(slug).template;
      for (const r of t.regions) expect(kit.colourPlan?.[r.region as "hair"]).toBeTruthy();
    }
  });
});

describe("template fit maths", () => {
  const slot = {
    eyeL: [1148, 1010],
    eyeR: [900, 1010],
    chin: [1024, 1444],
    hairline: [1024, 737],
  } as const;
  const person = {
    eyeL: [620, 410],
    eyeR: [500, 432],
    chin: [575, 640],
    hairline: [552, 280],
  } as const;

  it("puts both eyes exactly on the eye anchors", () => {
    for (const tuning of [
      undefined,
      { offset: [0, 0] as [number, number], scale: 1, rotation: 0, neckBlend: 80, warpRadius: 260 },
    ]) {
      const f = fitEyesExact(
        {
          eyeL: [...person.eyeL],
          eyeR: [...person.eyeR],
          chin: [...person.chin],
          hairline: [...person.hairline],
        },
        {
          eyeL: [...slot.eyeL],
          eyeR: [...slot.eyeR],
          chin: [...slot.chin],
          hairline: [...slot.hairline],
        },
        tuning,
      );
      expect(dist(apply(f.T, [...person.eyeL]), [...slot.eyeL])).toBeLessThan(1e-6);
      expect(dist(apply(f.T, [...person.eyeR]), [...slot.eyeR])).toBeLessThan(1e-6);
    }
  });

  it("the local warp is exact at the controls and zero far away", () => {
    const controls = [
      { from: [0, 0] as Pt, to: [0, 0] as Pt },
      { from: [300, 0] as Pt, to: [300, 0] as Pt },
      { from: [150, 450] as Pt, to: [158, 480] as Pt },
      { from: [150, -280] as Pt, to: [140, -320] as Pt },
    ];
    const w = localWarp(controls, 260);
    for (const c of controls) expect(dist(w(c.from), c.to)).toBeLessThan(1e-6);
    expect(w([1200, 1200])).toEqual([1200, 1200]);
    expect(w([150, 900])).toEqual([150, 900]);
  });

  it("chin and hairline anchors land within 1 px of the person's after the warp", () => {
    const target = {
      eyeL: [1148, 1010] as Pt,
      eyeR: [900, 1010] as Pt,
      chin: [1024, 1444] as Pt,
      hairline: [1024, 737] as Pt,
    };
    const personOut = { ...target, chin: [1030, 1490] as Pt, hairline: [1018, 700] as Pt };
    const w = slotWarp(target, personOut, 260);
    expect(dist(w(target.chin), personOut.chin)).toBeLessThan(1);
    expect(dist(w(target.hairline), personOut.hairline)).toBeLessThan(1);
    expect(dist(w(target.eyeL), target.eyeL)).toBeLessThan(1);
  });

  it("joins a neck line onto the jaw without a kink", () => {
    const line: Pt[] = Array.from({ length: 40 }, (_, i) => [100, 100 + i * 5]);
    const jaw: Pt[] = Array.from({ length: 20 }, (_, i) => [60 + i * 6, 70]);
    const j = joinToJaw(line, jaw, 80);
    expect(j[0]).toEqual(
      [102, 70].map((v, i) =>
        i ? v : jaw.reduce((b, q) => (Math.abs(q[0] - 100) < Math.abs(b[0] - 100) ? q : b))[0],
      ),
    );
    expect(j.at(-1)).toEqual(line.at(-1));
    // monotone, no jumps bigger than the original spacing plus the blend
    for (let i = 1; i < j.length; i++) expect(dist(j[i]!, j[i - 1]!)).toBeLessThan(12);
  });
});

describe.each(SLUGS)("Kamalini outline: %s", (slug) => {
  const persona = personaInput(slug);
  const prep = prepare(input(persona));

  it("eyes land on the template's eye anchors within 1 px for every likeness boost", () => {
    for (const caricature of [1, 1.15, 1.3, 1.6]) {
      const r = render(prep, { caricature });
      const f = r.personaFit!;
      const p = f.person;
      expect(dist(apply(f.T, p.eyeL), f.target.eyeL)).toBeLessThan(1);
      expect(dist(apply(f.T, p.eyeR), f.target.eyeR)).toBeLessThan(1);
    }
  });

  it("is deterministic", () => {
    expect(render(prep, { caricature: 1.15 }).svg).toBe(render(prep, { caricature: 1.15 }).svg);
  });

  it("never draws the photo's hair and attaches the neck to the jaw", () => {
    const r = render(prep, { caricature: 1.15 });
    expect(r.paths.some((p) => p.region === "hair" && p.feature === "hair")).toBe(false);
    const face = r.paths.find((p) => p.id === "face")!;
    const necks = r.paths
      .filter((p) => p.feature === "template" && p.line)
      .map((p) => p.points[0]!);
    const onJaw = necks.filter((s) => face.points.some((q) => dist(q, s) < 0.5));
    expect(onJaw.length).toBe(2);
  });

  it("closed eyes draw lid arcs with lashes and no eye whites; bindi and blush are regions", () => {
    const r = render(prep, { caricature: 1.15, eyes: "closed" });
    expect(r.options.eyes).toBe("closed");
    expect(r.paths.filter((p) => p.feature === "lash").length).toBe(2 * kit.faceExtras!.lashCount);
    expect(r.paths.some((p) => p.region === "eye_white")).toBe(false);
    const open = render(prep, { caricature: 1.15, eyes: "photo" });
    expect(open.paths.some((p) => p.region === "eye_white")).toBe(true);
    for (const o of [r, open]) {
      expect(o.paths.some((p) => p.region === "bindi")).toBe(true);
      expect(o.paths.filter((p) => p.region === "cheek")).toHaveLength(2);
    }
  });

  it.each(["photo", "closed"] as const)(
    "every pixel is one region or a line (eyes %s)",
    (eyes) => {
      const f = finalise(render(prep, { caricature: 1.15, eyes }));
      expect(checkRegionInvariant(f.map.ids, f.map.regions)).toBeNull();
      const kinds = new Set(f.map.regions.map((x) => x.kind));
      for (const k of [
        "hair",
        "saree",
        "border",
        "flower",
        "lotus",
        "leaf",
        "skin",
        "bindi",
        "cheek",
        "lip_upper",
        "face",
      ])
        expect(kinds, k).toContain(k);
      // the hair over her forehead stays hair: the face region does not leak under the mask
      const ids = f.map.ids;
      const hairline = f.personaFit!.target.hairline;
      const above = Math.round(hairline[1] - 60) * 2048 + Math.round(hairline[0] + 40);
      const kind = f.map.regions.find((x) => x.id === ids[above])?.kind;
      expect(ids[above] === LINE_ID || kind !== "face").toBe(true);
      if (process.env.KAMALINI_PREVIEW) {
        mkdirSync("tmp/kamalini", { recursive: true });
        writeFileSync(`tmp/kamalini/outline-${slug}-${eyes}.svg`, f.svg);
      }
    },
    60_000,
  );
});
