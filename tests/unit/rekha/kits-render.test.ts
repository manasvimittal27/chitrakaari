import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { placeStamp } from "@/lib/rekha/features/stamps";
import { finalise, prepare, render, type RekhaInput } from "@/lib/rekha/engine";
import { decodeMask } from "@/lib/rekha/intake/mask";
import { KITS, getKit, listedKits } from "@/lib/rekha/kits";
import { caricature } from "@/lib/rekha/landmarks/caricature";
import { MEAN_FACE } from "@/lib/rekha/landmarks/mean-face";
import { apply } from "@/lib/rekha/math/similarity";
import { fitTps, fitTpsNoFold } from "@/lib/rekha/math/tps";
import type { Pt } from "@/lib/rekha/math/vec";
import { BACKGROUND_ID, checkRegionInvariant, LINE_ID } from "@/lib/rekha/raster/regions";
import type { StyleKit } from "@/lib/rekha/style/kit";

import { syntheticInput } from "../../fixtures/rekha-synthetic";

const d = JSON.parse(readFileSync("tests/fixtures/portrait-intake.json", "utf8")) as {
  landmarks: number[];
  mask: number[];
  width: number;
  height: number;
  crop: { x: number; y: number; w: number; h: number };
};
const fixtures: Record<string, (kit: StyleKit) => Omit<RekhaInput, "options">> = {
  synthetic: (kit) => ({ ...syntheticInput(), kit }),
  portrait: (kit) => ({
    landmarks: new Float32Array(d.landmarks),
    image: { width: d.width, height: d.height },
    mask: decodeMask(new Uint8Array(d.mask)),
    crop: d.crop,
    kit,
    persona: null,
    seed: 99,
  }),
};

describe("thin-plate spline", () => {
  it("interpolates its anchors exactly", () => {
    const src: Pt[] = [
      [0, 0],
      [100, 0],
      [0, 100],
      [100, 100],
      [50, 40],
    ];
    const dst: Pt[] = [
      [10, 5],
      [130, 0],
      [0, 140],
      [120, 110],
      [70, 30],
    ];
    const t = fitTps(src, dst)!;
    src.forEach((p, i) => {
      const q = t.apply(p);
      expect(Math.hypot(q[0] - dst[i]![0], q[1] - dst[i]![1])).toBeLessThan(1e-6);
    });
  });
  it("reduces to the affine map when the anchors are affine", () => {
    const src: Pt[] = [
      [0, 0],
      [10, 0],
      [0, 10],
      [10, 10],
    ];
    const t = fitTps(
      src,
      src.map(([x, y]) => [2 * x + 3, 2 * y - 1] as Pt),
    )!;
    const q = t.apply([5, 7]);
    expect(q[0]).toBeCloseTo(13);
    expect(q[1]).toBeCloseTo(13);
  });
  it("smooths a map that would fold instead of turning a line inside out", () => {
    // swap two anchors: the exact spline folds
    const src: Pt[] = [
      [0, 0],
      [100, 0],
      [0, 100],
      [100, 100],
      [40, 50],
      [60, 50],
    ];
    const dst: Pt[] = [
      [0, 0],
      [100, 0],
      [0, 100],
      [100, 100],
      [60, 50],
      [40, 50],
    ];
    const t = fitTpsNoFold(src, dst, [0, 0, 100, 100])!;
    expect(t.lambda).toBeGreaterThan(0);
    for (let x = 0; x <= 100; x += 10)
      for (let y = 0; y <= 100; y += 10) expect(t.det([x, y])).toBeGreaterThan(0);
  });
});

describe("feature stamps land on the person's landmarks", () => {
  for (const kit of Object.values(KITS).filter((k) => Object.keys(k.stamps).length)) {
    for (const [fx, make] of Object.entries(fixtures)) {
      for (const c of [1, 1.15, 1.6]) {
        it(`${kit.slug} on ${fx} at ${c}: every anchor within 1 px, no smoothing needed`, () => {
          const prep = prepare(make(kit));
          const car = caricature(prep.canon, MEAN_FACE, c).points;
          for (const [f, st] of Object.entries(kit.stamps)) {
            if (!st || f === "ear") continue;
            const targets: Record<string, Pt> = {};
            for (const [n, idx] of Object.entries(st.landmarks)) {
              if (idx !== null) targets[n] = apply(prep.frame.canonToOut, car[idx]!);
            }
            const placed = placeStamp(st, targets, { id: f, feature: "eye" })!;
            expect(placed, f).not.toBeNull();
            expect(placed.regularised, `${f} folded`).toBe(false);
            for (const [n, a] of Object.entries(st.anchors)) {
              const q = placed.tps.apply(a);
              const t = targets[n]!;
              expect(Math.hypot(q[0] - t[0], q[1] - t[1]), `${f}.${n}`).toBeLessThan(1);
            }
          }
        });
      }
    }
  }
});

describe("every kit keeps the region invariant", () => {
  for (const kit of Object.values(KITS)) {
    for (const [fx, make] of Object.entries(fixtures)) {
      it(`${kit.slug} on ${fx}`, () => {
        const out = finalise(render(prepare(make(kit)), { caricature: kit.defaults.caricature }));
        expect(checkRegionInvariant(out.map.ids, out.map.regions)).toBeNull();
        const kinds = new Set(out.map.regions.map((r) => r.kind));
        expect(kinds).toContain("face");
        if (kit.border) {
          expect(kinds).toContain("border");
          // nothing of the portrait spills outside the window: only background, border and line
          const byId = new Map(out.map.regions.map((r) => [r.id, r.kind]));
          const W = out.map.width;
          for (const [x, y] of [
            [5, 5],
            [W - 5, 1280],
            [1024, out.map.height - 5],
            [20, 2000],
          ] as const) {
            const id = out.map.ids[y * W + x]!;
            expect(id === BACKGROUND_ID || id === LINE_ID || byId.get(id) === "border").toBe(true);
          }
        }
        if (kit.figure === "warli-geometric") {
          for (const k of ["eye_white", "iris", "brow", "lip_upper"])
            expect(kinds).not.toContain(k);
          expect(kinds).toContain("clothes");
        } else {
          for (const k of ["eye_white", "iris", "lip_upper", "lip_lower"])
            expect(kinds).toContain(k);
          // our own styles draw brows as one brush stroke (no brow region)
          if (kit.faceExtras) expect(kinds).toContain("bindi");
          else expect(kinds).toContain("brow");
        }
        if (kit.hair.fill === "solid-ink") {
          const hair = out.map.regions
            .filter((r) => r.kind === "hair")
            .reduce((s, r) => s + r.area, 0);
          expect(hair).toBeLessThan(2000); // inked, not paintable
        }
      });
    }
  }
});

describe("a fourth kit is data only (hidden zz-test kit)", () => {
  it("is built and renders but is never listed", () => {
    expect(getKit("zz-test")).not.toBeNull();
    expect(listedKits().map((k) => k.slug)).toEqual([
      "kamalini",
      "madhubani",
      "pattachitra",
      "warli",
    ]);
  });
  it("no source file outside src/content knows about it", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        // kit content, compiled output and the placeholder drawing tool are data, not app code
        if (
          p.startsWith(join("src", "content")) ||
          p.includes("generated") ||
          n === "make-placeholders.mjs"
        )
          continue;
        if (statSync(p).isDirectory()) walk(p);
        else if (
          /\.(ts|tsx|mts|mjs|json|sql)$/.test(n) &&
          readFileSync(p, "utf8").includes("zz-test")
        )
          hits.push(p);
      }
    };
    walk("src");
    walk("scripts");
    walk("supabase");
    expect(hits).toEqual([]);
  });
});
