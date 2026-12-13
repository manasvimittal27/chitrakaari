import { describe, expect, it } from "vitest";

import { decodeLog, encodeLog, logFromJson, logToJson } from "@/lib/canvas/log/codec";
import { pushCommand } from "@/lib/canvas/log/history";
import { emptyLog, type Command, type LogPoint, type StrokeLog } from "@/lib/canvas/log/types";
import { hatchLines } from "@/lib/canvas/render/hatch";
import { goldStops } from "@/lib/canvas/render/materials";
import { Painter } from "@/lib/canvas/render/painter";
import { buildRegionLookup } from "@/lib/canvas/render/regions";
import { applyCommand, renderStrokeLog, type RenderContext } from "@/lib/canvas/render/replay";
import { createSurface } from "@/lib/canvas/render/surface";
import { getKit } from "@/lib/rekha/kits";
import { hashTyped } from "@/lib/rekha/math/hash";

const W = 240;
const H = 300;
const kamalini = getKit("kamalini")!;

function regions() {
  const ids = new Uint16Array(W * H).fill(1);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - 120, y - 140);
      if (d < 70) ids[y * W + x] = 2;
      else if (d < 73) ids[y * W + x] = 0;
    }
  return ids;
}
const ctx = (): RenderContext => ({
  surface: createSurface(W, H),
  regions: buildRegionLookup(regions(), W, H),
  brushes: kamalini.brushes,
});
const line = (x0: number, y0: number, x1: number, y1: number, n = 24): LogPoint[] =>
  Array.from({ length: n }, (_, i) => [
    Math.round(x0 + ((x1 - x0) * i) / (n - 1)),
    Math.round(y0 + ((y1 - y0) * i) / (n - 1)),
    200,
    16,
  ]);

const stroke = (over: Partial<Extract<Command, { t: "stroke" }>>): Command => ({
  t: "stroke",
  tool: "brush",
  brush: "soft",
  color: 0xc8643b,
  size: 30,
  soft: 40,
  clip: null,
  pts: line(30, 150, 210, 150),
  ts: 0,
  ...over,
});

function v3Log(): StrokeLog {
  let log = emptyLog("kamalini", "1.0.0", "deadbeef", kamalini.version);
  const cmds: Command[] = [
    { t: "fill", region: 2, color: 0xc9a24a, material: "gold", ts: 0 },
    stroke({ brush: "wash", material: "wash", opacity: 20, size: 60, soft: 85, ts: 500 }),
    stroke({ brush: "pencil", texture: "pencil", size: 6, soft: 5, ts: 900 }),
    stroke({ brush: "gold", material: "gold", color: 0xc9a24a, ts: 1300 }),
    {
      t: "hatch",
      lines: 5,
      spacing: 9,
      width10: 20,
      color: 0x151311,
      clip: 2,
      pts: line(40, 60, 200, 260),
      ts: 1800,
    },
    { t: "fill", region: 1, color: 0x6e7b4e, ts: 2200 },
  ];
  for (const c of cmds) log = pushCommand(log, c);
  return log;
}

describe("stroke log v3", () => {
  it("round-trips materials, opacity, pencil and hatch", () => {
    const log = v3Log();
    const enc = encodeLog(log);
    expect(enc.v).toBe(3);
    expect(logFromJson(logToJson(log))).toEqual(log);
  });

  it("writes plain v2-shaped commands when no v3 feature is used", () => {
    const log = pushCommand(emptyLog("kamalini", "1.0.0", "deadbeef"), stroke({}));
    expect(encodeLog(log).cmds[0]).toHaveLength(8);
  });

  it("refuses v3 commands inside a v2 file", () => {
    const enc = { ...encodeLog(v3Log()), v: 2 };
    expect(() => decodeLog(enc)).toThrow();
  });

  it("refuses out-of-range hatch and opacity values", () => {
    const enc = encodeLog(v3Log());
    const bad = structuredClone(enc);
    (bad.cmds[4] as unknown[])[2] = 40; // 40 lines
    expect(() => decodeLog(bad)).toThrow();
    const bad2 = structuredClone(enc);
    (bad2.cmds[1] as unknown[])[11] = 0; // opacity 0
    expect(() => decodeLog(bad2)).toThrow();
  });

  it("replays deterministically, and undo patches match a replay", () => {
    const log = v3Log();
    const a = ctx();
    const b = ctx();
    renderStrokeLog(log, a);
    renderStrokeLog(logFromJson(logToJson(log)), b);
    expect(hashTyped(a.surface.data)).toBe(hashTyped(b.surface.data));

    const p = new Painter(ctx(), { ...log, cmds: [], cursor: 0 });
    for (const c of log.cmds) p.apply(c);
    p.undo();
    p.undo();
    p.undo();
    const ref = ctx();
    renderStrokeLog({ ...log, cursor: 3 }, ref);
    expect(hashTyped(p.ctx.surface.data)).toBe(hashTyped(ref.surface.data));
  });
});

describe("materials", () => {
  it("a wash stroke never darkens itself: one pass stays translucent", () => {
    const c = ctx();
    applyCommand(c, stroke({ material: "wash", opacity: 20, size: 60, soft: 0 }));
    let max = 0;
    for (let i = 3; i < c.surface.data.length; i += 4) max = Math.max(max, c.surface.data[i]!);
    expect(max).toBeGreaterThan(20);
    expect(max).toBeLessThan(110); // 20% × at most 1.2 grain × 1.6 rim
  });

  it("wash passes build up", () => {
    const one = ctx();
    const two = ctx();
    const cmd = stroke({ material: "wash", opacity: 20, size: 60, soft: 50 });
    applyCommand(one, cmd);
    applyCommand(two, cmd);
    applyCommand(two, { ...cmd, ts: 10 });
    const at = (c: RenderContext) => c.surface.data[(150 * W + 120) * 4 + 3]!;
    expect(at(two)).toBeGreaterThan(at(one));
  });

  it("pencil is broken by the paper tooth (not solid)", () => {
    const c = ctx();
    applyCommand(c, stroke({ texture: "pencil", size: 10, soft: 0 }));
    const alphas = new Set<number>();
    for (let x = 60; x < 180; x++) alphas.add(c.surface.data[(150 * W + x) * 4 + 3]!);
    expect(alphas.size).toBeGreaterThan(8);
  });

  it("gold fills with a gradient and sparkles, inside the region only", () => {
    const c = ctx();
    applyCommand(c, { t: "fill", region: 2, color: 0xc9a24a, material: "gold", ts: 0 });
    const colours = new Set<number>();
    for (let i = 0; i < W * H; i++) {
      const o = i * 4;
      if (c.regions.owner[i] !== 2) {
        expect(c.surface.data[o + 3]).toBe(0);
        continue;
      }
      expect(c.surface.data[o + 3]).toBe(255);
      colours.add(
        (c.surface.data[o]! << 16) | (c.surface.data[o + 1]! << 8) | c.surface.data[o + 2]!,
      );
    }
    expect(colours.size).toBeGreaterThan(40);
    const [shadow, base, light] = goldStops(0xc9a24a) as unknown as [number[], number[], number[]];
    expect(shadow[0]!).toBeLessThan(base[0]!);
    expect(light[0]!).toBeGreaterThan(base[0]!);
  });

  it("hatch draws N parallel lines `spacing` apart and stays inside its region", () => {
    const lines = hatchLines({ lines: 5, spacing: 10, pts: line(20, 100, 220, 100) });
    expect(lines).toHaveLength(5);
    const ys = lines.map((l) => Math.round(l[3]![1]));
    expect([...ys].sort((a, b) => a - b)).toEqual([80, 90, 100, 110, 120]);
    const c = ctx();
    applyCommand(c, {
      t: "hatch",
      lines: 5,
      spacing: 10,
      width10: 20,
      color: 0x151311,
      clip: 2,
      pts: line(0, 140, 240, 140),
      ts: 0,
    });
    for (let i = 0; i < W * H; i++)
      if (c.surface.data[i * 4 + 3]! > 0) expect(c.regions.owner[i]).toBe(2);
  });
});
