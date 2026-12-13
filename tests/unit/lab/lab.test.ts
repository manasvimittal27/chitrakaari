import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { fixtureType, isFixtureName, labEnabled } from "@/lib/lab/gate";
import {
  applyToKit,
  fitFrom,
  getSetting,
  setSetting,
  settingsFrom,
  settingsJson,
  SLIDERS,
} from "@/lib/lab/settings";
import { KitFileSchema } from "@/lib/kits/schema";
import { PersonaFitTuning } from "@/lib/kits/persona";
import { getKit, getPersona } from "@/lib/rekha/kits";
import { prepare, render, withOverrides } from "@/lib/rekha/engine";
import { decodeMask } from "@/lib/rekha/intake/mask";
import type { PersonaTemplate } from "@/lib/kits/persona";
import type { StyleKit } from "@/lib/rekha/style/kit";

const kit = getKit("kamalini")!;
const persona = getPersona("kamalini-dreaming")!;

const d = JSON.parse(readFileSync("tests/fixtures/portrait-intake.json", "utf8")) as {
  landmarks: number[];
  mask: number[];
  width: number;
  height: number;
  crop: { x: number; y: number; w: number; h: number };
};
const template = JSON.parse(
  readFileSync(
    join("src/lib/rekha/kits/generated/personas", persona.slug, persona.templates.default!),
    "utf8",
  ),
) as PersonaTemplate;

function prepareFixture(k: StyleKit) {
  return prepare({
    landmarks: new Float32Array(d.landmarks),
    image: { width: d.width, height: d.height },
    mask: decodeMask(new Uint8Array(d.mask)),
    crop: d.crop,
    kit: k,
    persona: { slug: persona.slug, hair: persona.hair, fit: persona.fit, template },
    seed: 7,
  });
}

describe("lab gate", () => {
  it("is on only in development or with LAB_ENABLED=1", () => {
    expect(labEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(labEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(labEnabled({ NODE_ENV: "production", LAB_ENABLED: "true" })).toBe(false);
    expect(labEnabled({ NODE_ENV: "production", LAB_ENABLED: "1" })).toBe(true);
    expect(labEnabled({ NODE_ENV: "test" })).toBe(false);
  });

  it("only serves plain image file names", () => {
    expect(isFixtureName("aunt-01.jpg")).toBe(true);
    expect(isFixtureName("Me Smiling.HEIC")).toBe(true);
    for (const bad of [
      "../.env",
      "a/b.jpg",
      ".hidden.jpg",
      "x..jpg",
      "notes.txt",
      "a.jpg/",
      "README.md",
    ])
      expect(isFixtureName(bad), bad).toBe(false);
    expect(fixtureType("x.webp")).toBe("image/webp");
  });
});

describe("lab settings", () => {
  it("starts from the kit and persona as shipped", () => {
    const s = settingsFrom(kit, persona.fit, kit.defaults.caricature);
    expect(s.line.weight).toBe(kit.lines.default.weight);
    expect(s.extras.closedSag).toBe(kit.faceExtras!.closedSag);
    expect(fitFrom(s)).toEqual(persona.fit);
    // unchanged settings give back the same line spec
    expect(applyToKit(kit, s).lines.default).toEqual(kit.lines.default);
  });

  it("clamps every slider to its range and ignores unknown keys", () => {
    let s = settingsFrom(kit, persona.fit);
    for (const sl of SLIDERS) {
      s = setSetting(s, sl.key, sl.max + 1000);
      expect(getSetting(s, sl.key), sl.key).toBe(sl.max);
      s = setSetting(s, sl.key, sl.min - 1000);
      expect(getSetting(s, sl.key), sl.key).toBe(sl.min);
    }
    expect(setSetting(s, "nope.x", 3)).toBe(s);
    expect(setSetting(s, "line.weight", Number.NaN)).toBe(s);
  });

  it("copies JSON that kit.json and persona.json accept", () => {
    let s = settingsFrom(kit, persona.fit);
    s = setSetting(s, "line.weight", 5.2);
    s = setSetting(s, "featureWeights.brow", 4.4);
    s = setSetting(s, "fit.offsetY", -12);
    const json = settingsJson(kit, s, persona.slug);
    const k = json["kits/kamalini/kit.json"] as { line: unknown; faceExtras: unknown };
    const line = KitFileSchema.shape.line.parse(k.line);
    expect(line.weight).toBe(5.2);
    expect(line.perFeature.brow?.weight).toBe(4.4);
    expect(KitFileSchema.shape.faceExtras.parse(k.faceExtras)).toBeTruthy();
    const p = json["personas/kamalini-dreaming/persona.json"] as { fit: unknown };
    expect(PersonaFitTuning.parse(p.fit).offset).toEqual([0, -12]);
  });

  it("changes the drawing when a slider moves (and renders at every extreme)", () => {
    const prep = prepareFixture(kit);
    const base = render(prep, { caricature: 1.15 }).svg;
    const heavier = applyToKit(kit, setSetting(settingsFrom(kit), "line.weight", 9));
    expect(render(withOverrides(prep, { kit: heavier }), { caricature: 1.15 }).svg).not.toBe(base);
    let s = settingsFrom(kit, persona.fit);
    for (const sl of SLIDERS) s = setSetting(s, sl.key, sl.max);
    const fitted = { slug: persona.slug, hair: persona.hair, fit: fitFrom(s), template };
    expect(() =>
      render(withOverrides(prep, { kit: applyToKit(kit, s), persona: fitted }), {}),
    ).not.toThrow();
  });
});
