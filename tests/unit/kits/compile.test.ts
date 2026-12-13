import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CONTENT, compileFromRepo, errorsOf, readKitJson } from "./helpers";

const SLUGS = readdirSync(CONTENT, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

const eyeSvg = () => readFileSync(join(CONTENT, "madhubani/assets/eye-left.svg"), "utf8");

describe("repo kits", () => {
  it("has the three launch kits, Kamalini, classic and the hidden test kit", () => {
    expect(SLUGS.sort()).toEqual([
      "classic",
      "kamalini",
      "madhubani",
      "pattachitra",
      "warli",
      "zz-test",
    ]);
  });

  for (const slug of SLUGS) {
    it(`${slug} validates and compiles`, () => {
      const r = compileFromRepo(slug);
      expect(errorsOf(r)).toEqual([]);
      if (!r.ok) return;
      // traditional forms are "-inspired"; our own styles carry their full label
      if (r.kit.ownStyle) expect(r.kit.label).toBe(`${r.kit.name} style by Chitrakaari`);
      else expect(r.kit.label).toBe(`${r.kit.name}-inspired`);
      expect(r.kit.version).toMatch(/^[0-9a-f]{8}$/);
      // every asset URL is content-hashed under the kit's public folder
      for (const m of r.kit.motifs)
        expect(m.url).toMatch(new RegExp(`^/kits/${slug}/[0-9a-f]{8}-`));
    });
  }

  it("launch kits carry the brief's grammar", () => {
    const m = compileFromRepo("madhubani");
    const w = compileFromRepo("warli");
    const p = compileFromRepo("pattachitra");
    if (!m.ok || !w.ok || !p.ok) throw new Error("kits must compile");
    expect(m.kit.lines.default.doubleLine).toBeGreaterThan(0);
    expect(m.kit.motifs.map((x) => x.id)).toEqual(
      expect.arrayContaining(["fish", "peacock", "lotus"]),
    );
    expect(m.kit.hair.fill).toBe("parallel-lines");
    expect(w.kit.figure).toBe("warli-geometric");
    expect(w.kit.features.show).toBe(false);
    expect(Object.keys(w.kit.stamps)).toEqual([]);
    expect(w.kit.lines.color.toUpperCase()).toBe("#F4EFE6");
    expect(w.kit.brushes.some((b) => b.texture === "dry-bamboo")).toBe(true);
    expect(p.kit.brushes.some((b) => b.texture === "kalam")).toBe(true);
    expect(p.kit.motifs.map((x) => x.id)).toEqual(expect.arrayContaining(["necklace", "jhumka"]));
    expect(p.kit.border).not.toBeNull();
    for (const k of [m.kit, p.kit]) {
      expect(Object.keys(k.stamps).sort()).toEqual(
        ["browLeft", "browRight", "ear", "eyeLeft", "eyeRight", "lips", "nose"].sort(),
      );
    }
  });

  it("mirrors the right eye from the left, with the right-side landmarks", () => {
    const r = compileFromRepo("madhubani");
    if (!r.ok) throw new Error();
    const L = r.kit.stamps.eyeLeft!;
    const R = r.kit.stamps.eyeRight!;
    expect(R.anchors.outer![0]).toBeCloseTo(1000 - L.anchors.outer![0]);
    expect(L.landmarks.outer).toBe(263);
    expect(R.landmarks.outer).toBe(33);
    expect(R.landmarks.iris).toBe(468);
  });
});

describe("broken kits fail", () => {
  const cases: [string, (k: Record<string, unknown>) => void, Record<string, string>, RegExp][] = [
    ["bad hex", (k) => ((k.palette as { hex: string }[])[0]!.hex = "red"), {}, /palette\.0\.hex/],
    ["wrong label suffix", (k) => (k.labelSuffix = "-style"), {}, /labelSuffix/],
    ["short story", (k) => (k.story = "Too short."), {}, /story/],
    [
      "unknown motif in a pattern",
      (k) => ((k.patterns as { motifId: string }[])[0]!.motifId = "nope"),
      {},
      /unknown motif "nope"/,
    ],
    ["missing asset", (k) => (k.borderSvg = "assets/nothing.svg"), {}, /nothing\.svg is missing/],
    ["slug not matching the folder", (k) => (k.slug = "other"), {}, /must match its folder/],
    ["extra field", (k) => (k.colour = "x"), {}, /Unrecognized key/],
    [
      "warli with stamps",
      (k) => {
        const f = k.faceRules as Record<string, unknown>;
        f.figure = "warli-geometric";
        f.showFeatures = false;
      },
      {},
      /showFeatures: false must not define feature stamps/,
    ],
    [
      "mirroring the wrong side",
      (k) => ((k.featureStamps as Record<string, unknown>).browRight = { mirrorOf: "eyeLeft" }),
      {},
      /can only mirror its other side/,
    ],
    ["low line contrast", (k) => (k.lineColor = "#F0E8D8"), {}, /contrast/],
    [
      "missing anchor",
      () => {},
      { "assets/eye-left.svg": eyeSvg().replace(/<circle id="a-iris"[^>]*\/>/, "") },
      /missing anchors a-iris/,
    ],
    [
      "unknown anchor",
      () => {},
      { "assets/eye-left.svg": eyeSvg().replace("a-iris", "a-pupil") },
      /unknown anchors a-pupil/,
    ],
    [
      "filled line art",
      () => {},
      {
        "assets/eye-left.svg": eyeSvg().replace(
          '<g id="lines" fill="none"',
          '<g id="lines" fill="#000"',
        ),
      },
      /stroke-only centrelines/,
    ],
    [
      "wrong viewBox",
      () => {},
      {
        "assets/eye-left.svg": eyeSvg().replace('viewBox="0 0 1000 1000"', 'viewBox="0 0 500 500"'),
      },
      /viewBox must be "0 0 1000 1000"/,
    ],
    [
      "a script element",
      () => {},
      { "assets/eye-left.svg": eyeSvg().replace("</svg>", "<script>alert(1)</script></svg>") },
      /top-level elements must be/,
    ],
    [
      "an image inside lines",
      () => {},
      {
        "assets/eye-left.svg": eyeSvg().replace(
          '<g id="lines" fill="none" stroke="#000" stroke-width="12" stroke-linecap="round">',
          '<g id="lines" fill="none"><image href="x.png"/>',
        ),
      },
      /not allowed/,
    ],
    [
      "an open region",
      () => {},
      { "assets/eye-left.svg": eyeSvg().replace(/(<path data-region="iris" d="[^"]*?) Z"/, '$1"') },
      /must be a closed path/,
    ],
    [
      "an unknown stamp region",
      () => {},
      { "assets/eye-left.svg": eyeSvg().replace('data-region="iris"', 'data-region="halo"') },
      /region "halo" is not one of/,
    ],
    [
      "an oversized stamp",
      () => {},
      {
        "assets/eye-left.svg": eyeSvg().replace("</svg>", `<!--${"x".repeat(41 * 1024)}--></svg>`),
      },
      /limit is 40 KB/,
    ],
  ];
  for (const [name, patch, files, re] of cases) {
    it(name, () => {
      const errs = errorsOf(compileFromRepo("madhubani", patch, files));
      expect(errs.join("\n")).toMatch(re);
    });
  }

  it("pnpm kits exits 1 and names the problem, so the build fails", () => {
    const dir = mkdtempSync(join(tmpdir(), "kits-"));
    cpSync(join(CONTENT, "madhubani"), join(dir, "madhubani"), { recursive: true });
    const k = readKitJson("madhubani");
    (k.palette as { hex: string }[])[0]!.hex = "#XYZ";
    writeFileSync(join(dir, "madhubani/kit.json"), JSON.stringify(k));
    let code = 0;
    let stderr = "";
    try {
      execFileSync(
        process.execPath,
        [
          "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
          "scripts/build-kits.mts",
          "--content",
          dir,
          "--out",
          join(dir, "out/registry.json"),
          "--public",
          join(dir, "public"),
        ],
        { stdio: "pipe" },
      );
    } catch (e) {
      code = (e as { status: number }).status;
      stderr = String((e as { stderr: Buffer }).stderr);
    }
    expect(code).toBe(1);
    expect(stderr).toMatch(/madhubani: kit\.json palette\.0\.hex/);
  });
});
