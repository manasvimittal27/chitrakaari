import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { decodeLog, encodeLog, logFromJson, logToJson } from "@/lib/canvas/log/codec";
import { ensureDefs } from "@/lib/canvas/log/defs";
import { pushCommand } from "@/lib/canvas/log/history";
import { emptyLog, type Command, type LogPoint, type StrokeLog } from "@/lib/canvas/log/types";
import { kalamPressure } from "@/lib/canvas/render/brush";
import { patternPlacements } from "@/lib/canvas/render/motif";
import { Painter } from "@/lib/canvas/render/painter";
import { buildRegionLookup } from "@/lib/canvas/render/regions";
import { renderStrokeLog, type RenderContext } from "@/lib/canvas/render/replay";
import { createSurface } from "@/lib/canvas/render/surface";
import { defaultKit, getKit } from "@/lib/rekha/kits";
import { hashTyped } from "@/lib/rekha/math/hash";

const W = 200;
const H = 250;
function regions() {
  const ids = new Uint16Array(W * H).fill(1);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - 80, y - 90);
      if (d < 40) ids[y * W + x] = 2;
      else if (d < 43) ids[y * W + x] = 0;
    }
  return ids;
}
const ctx = (brushes = defaultKit().brushes): RenderContext => ({
  surface: createSurface(W, H),
  regions: buildRegionLookup(regions(), W, H),
  brushes,
});
const line = (x0: number, y0: number, x1: number, y1: number, n = 20): LogPoint[] =>
  Array.from({ length: n }, (_, i) => [
    Math.round(x0 + ((x1 - x0) * i) / (n - 1)),
    Math.round(y0 + ((y1 - y0) * i) / (n - 1)),
    200,
    16,
  ]);

const madhubani = getKit("madhubani")!;
const warli = getKit("warli")!;

function v2Log(): StrokeLog {
  let log = emptyLog("madhubani", "1.0.0", "deadbeef", madhubani.version);
  const cmds: Command[] = [
    { t: "fill", region: 2, color: 0xe3a21a, ts: 0 },
    { t: "stamp", motifId: "fish", x: 120, y: 180, s: 90, r: 3000, color: 0xc1272d, ts: 800 },
    {
      t: "pattern",
      patternId: "dots",
      pts: line(20, 20, 180, 40),
      spacing: 22,
      color: 0x1b1b1b,
      ts: 1600,
    },
    {
      t: "stroke",
      tool: "brush",
      brush: "liner",
      color: 0x1b1b1b,
      size: 8,
      soft: 0,
      clip: null,
      texture: "kalam",
      ink: 60,
      pts: line(10, 230, 190, 200, 40),
      ts: 2400,
    },
  ];
  for (const c of cmds) {
    expect(ensureDefs(log.defs, madhubani, c)).toBe(true);
    log = pushCommand(log, c);
  }
  return log;
}

describe("stroke log v2", () => {
  it("reads a Phase 2 (v1) log and paints exactly the same pixels", () => {
    const fx = JSON.parse(readFileSync("tests/fixtures/stroke-log-v1.json", "utf8")) as {
      pixels: string;
      log: unknown;
    };
    const log = decodeLog(fx.log);
    expect(log.v).toBe(2);
    expect(log.defs).toEqual({ motifs: {}, patterns: {} });
    expect(log.cmds.every((c) => c.t !== "stroke" || c.texture === undefined)).toBe(true);
    const c = ctx();
    renderStrokeLog(log, c);
    expect(hashTyped(c.surface.data)).toBe(fx.pixels);
    // and re-encoding writes v2 that decodes to the same log
    const again = decodeLog(JSON.parse(logToJson(log)));
    expect(again).toEqual(log);
  });

  it("round-trips stamps, patterns, textures and the embedded motif definitions", () => {
    const log = v2Log();
    const back = logFromJson(logToJson(log));
    expect(back).toEqual(log);
    expect(Object.keys(back.defs.motifs).sort()).toEqual(["dot", "fish"]);
    expect(back.defs.patterns.dots!.motifId).toBe("dot");
  });

  it("replays identically and needs only the log (not the kit) for motifs", () => {
    const log = logFromJson(logToJson(v2Log()));
    const a = ctx(madhubani.brushes);
    const b = ctx(madhubani.brushes);
    renderStrokeLog(log, a);
    renderStrokeLog(log, b);
    expect(hashTyped(a.surface.data)).toBe(hashTyped(b.surface.data));
    // the stamp put kusum-red pixels around its centre
    let red = 0;
    for (let y = 140; y < 220; y++)
      for (let x = 80; x < 160; x++) {
        const o = (y * W + x) * 4;
        if (a.surface.data[o + 3]! > 128 && a.surface.data[o]! > 150 && a.surface.data[o + 1]! < 80)
          red++;
      }
    expect(red).toBeGreaterThan(150);
  });

  it("undo patches give the same pixels as a full replay", () => {
    const log = v2Log();
    const p = new Painter(ctx(madhubani.brushes), { ...log, cmds: [], cursor: 0, defs: log.defs });
    for (const c of log.cmds) p.apply(c);
    p.undo();
    p.undo();
    const ref = ctx(madhubani.brushes);
    renderStrokeLog({ ...log, cursor: 2 }, ref);
    expect(hashTyped(p.ctx.surface.data)).toBe(hashTyped(ref.surface.data));
  });

  it("refuses stamps whose motif is not in the log", () => {
    const enc = encodeLog(v2Log());
    const bad = { ...enc, defs: { motifs: {}, patterns: {} } };
    expect(() => decodeLog(bad)).toThrow();
    expect(() => decodeLog({ ...enc, v: 3 })).toThrow();
  });

  it("ensureDefs refuses motifs the kit does not have", () => {
    const log = emptyLog("warli", "1", "deadbeef");
    expect(
      ensureDefs(log.defs, warli, {
        t: "stamp",
        motifId: "fish",
        x: 1,
        y: 1,
        s: 40,
        r: 0,
        color: 0,
        ts: 0,
      }),
    ).toBe(false);
  });
});

describe("texture brushes", () => {
  it("kalam thins along the stroke and is fresh at the start", () => {
    const pts = line(0, 0, 1000, 0, 50);
    const out = kalamPressure(pts, 8, 100);
    expect(out[0]![2]).toBe(200);
    expect(out[49]![2]).toBeLessThan(100);
  });

  it("dry bamboo breaks the coverage, deterministically", () => {
    const stroke = (texture: "none" | "dry-bamboo"): Command => ({
      t: "stroke",
      tool: "brush",
      brush: "bamboo",
      color: 0xffffff,
      size: 22,
      soft: 0,
      clip: null,
      texture,
      pts: line(20, 200, 180, 220),
      ts: 0,
    });
    const paint = (texture: "none" | "dry-bamboo") => {
      const c = ctx(warli.brushes);
      renderStrokeLog(pushCommand(emptyLog("warli", "1", "deadbeef"), stroke(texture)), c);
      let covered = 0;
      for (let i = 3; i < c.surface.data.length; i += 4) if (c.surface.data[i]! > 200) covered++;
      return { covered, hash: hashTyped(c.surface.data) };
    };
    const plain = paint("none");
    const dry = paint("dry-bamboo");
    expect(dry.covered).toBeLessThan(plain.covered * 0.85);
    expect(dry.covered).toBeGreaterThan(plain.covered * 0.2);
    expect(paint("dry-bamboo").hash).toBe(dry.hash);
  });
});

describe("pattern placement", () => {
  it("puts a copy every `spacing` px along the path, turning with it", () => {
    const pl = patternPlacements(line(0, 0, 100, 0, 11), 25, 10, true);
    expect(pl.map((p) => Math.round(p.x))).toEqual([0, 25, 50, 75, 100]);
    expect(pl.every((p) => p.rot === 0)).toBe(true);
    const down = patternPlacements(line(0, 0, 0, 100, 11), 50, 10, true);
    expect(down[1]!.rot).toBeCloseTo(90);
  });
});
