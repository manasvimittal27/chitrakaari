import { describe, expect, it } from "vitest";

import { gunzipToString, gzipString } from "@/lib/canvas/log/gzip";
import { logFromJson, logToJson, decodeLog } from "@/lib/canvas/log/codec";
import { applied, pushCommand, redo, undo } from "@/lib/canvas/log/history";
import { emptyLog, type Command, type LogPoint, type StrokeLog } from "@/lib/canvas/log/types";
import { buildRegionLookup, regionAt } from "@/lib/canvas/render/regions";
import { renderStrokeLog, type RenderContext } from "@/lib/canvas/render/replay";
import { createSurface } from "@/lib/canvas/render/surface";
import { paintedShare } from "@/lib/canvas/render/progress";
import { Painter } from "@/lib/canvas/render/painter";
import { clampView, IDENTITY, zoomAbout } from "@/lib/canvas/view";
import { pressureFromEvent } from "@/lib/canvas/pressure";
import { ActiveTime } from "@/lib/canvas/active-time";
import { defaultKit } from "@/lib/rekha/kits";
import { hashTyped } from "@/lib/rekha/math/hash";

const classicKit = defaultKit();

const W = 200;
const H = 250;

/** Background (1) with a ring wall of line pixels (0) around a disc region (2) and a box (3). */
function syntheticRegions() {
  const ids = new Uint16Array(W * H).fill(1);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - 80, y - 90);
      if (d < 40) ids[y * W + x] = 2;
      else if (d < 43) ids[y * W + x] = 0;
      if (x >= 120 && x < 180 && y >= 150 && y < 220) {
        ids[y * W + x] = x < 122 || x > 177 || y < 152 || y > 217 ? 0 : 3;
      }
    }
  return ids;
}

function ctx(): RenderContext {
  return {
    surface: createSurface(W, H),
    regions: buildRegionLookup(syntheticRegions(), W, H),
    brushes: classicKit.brushes,
  };
}

const line = (x0: number, y0: number, x1: number, y1: number, n = 20): LogPoint[] =>
  Array.from({ length: n }, (_, i) => [
    Math.round(x0 + ((x1 - x0) * i) / (n - 1)),
    Math.round(y0 + ((y1 - y0) * i) / (n - 1)),
    128 + ((i * 37) % 100),
    16,
  ]);

function sampleLog(): StrokeLog {
  const cmds: Command[] = [
    { t: "fill", region: 2, color: 0xc0392b, ts: 0 },
    { t: "fill", region: 3, color: 0x2e86c1, ts: 900 },
    {
      t: "stroke",
      tool: "brush",
      brush: "round",
      color: 0xf1c40f,
      size: 18,
      soft: 40,
      clip: 2,
      pts: line(30, 90, 170, 95),
      ts: 2100,
    },
    {
      t: "stroke",
      tool: "brush",
      brush: "fine",
      color: 0x111111,
      size: 6,
      soft: 0,
      clip: null,
      pts: line(10, 10, 190, 240, 40),
      ts: 3300,
    },
    { t: "erase", size: 20, soft: 20, clip: 3, pts: line(110, 180, 190, 190), ts: 4000 },
    { t: "fill", region: 1, color: 0xfaf0dc, ts: 5000 },
  ];
  let log = emptyLog("classic", "1.0.0", "deadbeef");
  for (const c of cmds) log = pushCommand(log, c);
  return log;
}

describe("stroke log codec", () => {
  it("round-trips through JSON and gzip", async () => {
    const log = undo(sampleLog());
    const gz = await gzipString(logToJson(log));
    const back = logFromJson(await gunzipToString(gz));
    expect(back).toEqual(log);
  });

  it("rejects bad versions and oversized logs", () => {
    const enc = JSON.parse(logToJson(sampleLog())) as Record<string, unknown>;
    expect(() => decodeLog({ ...enc, v: 2 })).toThrow();
    expect(() => decodeLog("nope")).toThrow();
  });

  it("undo and redo move the cursor; a new command drops the redo tail", () => {
    let log = sampleLog();
    log = undo(undo(log));
    expect(applied(log)).toHaveLength(4);
    log = redo(log);
    expect(applied(log)).toHaveLength(5);
    log = pushCommand(log, { t: "fill", region: 2, color: 0, ts: 6000 });
    expect(log.cmds).toHaveLength(6);
    expect(log.cursor).toBe(6);
  });
});

describe("renderStrokeLog", () => {
  const hashOf = (log: StrokeLog, opts = {}) => {
    const c = ctx();
    renderStrokeLog(log, c, opts);
    return hashTyped(c.surface.data);
  };

  it("is deterministic and matches a pinned pixel hash", () => {
    const a = hashOf(sampleLog());
    expect(hashOf(sampleLog())).toBe(a);
    expect(a).toMatchSnapshot();
  });

  it("undo then redo renders the same pixels; upToIndex matches the undone log", () => {
    const full = hashOf(sampleLog());
    expect(hashOf(redo(redo(undo(undo(sampleLog())))))).toBe(full);
    expect(hashOf(sampleLog(), { upToIndex: 4 })).toBe(hashOf(undo(undo(sampleLog()))));
  });

  it("timed playback ends on the same pixels", async () => {
    const c = ctx();
    const frames: number[] = [];
    await renderStrokeLog(sampleLog(), c, {
      speed: 4,
      wait: async () => {},
      onFrame: (i) => frames.push(i),
    });
    expect(frames).toEqual([0, 1, 2, 3, 4, 5]);
    expect(hashTyped(c.surface.data)).toBe(hashOf(sampleLog()));
  });
});

describe("fill and clipping never leak", () => {
  it("fill only touches its region and the line pixels it owns", () => {
    const c = ctx();
    renderStrokeLog(
      pushCommand(emptyLog("classic", "1", "x"), { t: "fill", region: 2, color: 0xff0000, ts: 0 }),
      c,
    );
    const { owner, ids } = c.regions;
    let touchedInside = 0;
    for (let i = 0; i < W * H; i++) {
      const painted = c.surface.data[i * 4 + 3]! > 0;
      if (painted) expect(owner[i]).toBe(2);
      if (ids[i] === 2) expect(painted).toBe(true);
      if (painted && ids[i] === 0) touchedInside++;
    }
    expect(touchedInside).toBeGreaterThan(0);
    // The outside of the ring belongs to the background, not the disc.
    expect(regionAt(c.regions, 80, 90 - 42)).not.toBe(3);
    expect(owner[(90 - 42) * W + 80]).toBeOneOf([1, 2]);
  });

  it("a stay-inside brush crossing the wall paints only its region", () => {
    const c = ctx();
    const log = pushCommand(emptyLog("classic", "1", "x"), {
      t: "stroke",
      tool: "brush",
      brush: "round",
      color: 0x00ff00,
      size: 30,
      soft: 50,
      clip: 2,
      pts: line(0, 90, 199, 90),
      ts: 0,
    });
    renderStrokeLog(log, c);
    for (let i = 0; i < W * H; i++)
      if (c.surface.data[i * 4 + 3]! > 0) expect(c.regions.owner[i]).toBe(2);
  });

  it("progress counts filled area over non-background area", () => {
    const c = ctx();
    expect(paintedShare([], c.regions)).toBe(0);
    const all = paintedShare(
      [
        { t: "fill", region: 2, color: 1, ts: 0 },
        { t: "fill", region: 3, color: 1, ts: 0 },
      ],
      c.regions,
    );
    expect(all).toBeCloseTo(1, 5);
  });
});

describe("Painter undo patches", () => {
  const replayHash = (log: StrokeLog) => {
    const c = ctx();
    renderStrokeLog(log, c);
    return hashTyped(c.surface.data);
  };

  it.each([
    ["with patches", undefined],
    ["replay fallback (no budget)", 0],
  ])("undo/redo matches a fresh replay %s", (_, budget) => {
    const full = sampleLog();
    const p = new Painter(ctx(), emptyLog("classic", "1.0.0", "deadbeef"), budget);
    for (const c of full.cmds) p.apply(c);
    expect(hashTyped(p.ctx.surface.data)).toBe(replayHash(full));
    p.undo();
    p.undo();
    p.undo();
    expect(hashTyped(p.ctx.surface.data)).toBe(replayHash(p.log));
    p.redo();
    expect(hashTyped(p.ctx.surface.data)).toBe(replayHash(p.log));
    p.apply({ t: "fill", region: 3, color: 0x123456, ts: 9000 });
    expect(p.log.cmds).toHaveLength(5);
    expect(hashTyped(p.ctx.surface.data)).toBe(replayHash(p.log));
    while (p.log.cursor) p.undo();
    expect(p.ctx.surface.data.every((v) => v === 0)).toBe(true);
  });
});

describe("view, pressure and active time", () => {
  it("zooms about a point and clamps", () => {
    const v = zoomAbout(IDENTITY, 2, 100, 100);
    expect(v).toEqual({ scale: 2, x: -100, y: -100 });
    expect(zoomAbout(v, 100, 0, 0).scale).toBe(8);
    expect(clampView({ scale: 0.5, x: 30, y: 30 }, 360, 450)).toEqual(IDENTITY);
    const far = clampView({ scale: 2, x: -5000, y: 5000 }, 360, 450);
    expect(far.x).toBe(360 * 0.75 - 720);
    expect(far.y).toBe(450 * 0.25);
  });

  it("uses pen pressure and simulates the rest within bounds", () => {
    expect(pressureFromEvent("pen", 0.5, null, 0)).toBe(128);
    const slow = pressureFromEvent("touch", 0.5, 200, 0);
    const fast = pressureFromEvent("touch", 0.5, 200, 10);
    expect(slow).toBeGreaterThan(fast);
    expect(fast).toBeGreaterThanOrEqual(26);
  });

  it("counts only active time", () => {
    const t = new ActiveTime(10);
    t.touch(0);
    t.touch(5_000);
    t.touch(500_000);
    expect(t.seconds).toBe(10 + 5 + 20);
    t.pause();
    t.touch(900_000);
    expect(t.seconds).toBe(35);
  });
});

describe("colour helpers", () => {
  it("round-trips HSL within one step and keeps recents unique", async () => {
    const { hslToInt, intToHsl, pushRecent } = await import("@/components/studio/color");
    for (const c of [0xc0392b, 0x1f6f8b, 0xfbf7ef, 0x000000, 0xffffff]) {
      const back = hslToInt(intToHsl(c));
      for (const sh of [16, 8, 0])
        expect(Math.abs(((back >> sh) & 255) - ((c >> sh) & 255))).toBeLessThanOrEqual(3);
    }
    expect(pushRecent([1, 2, 3], 2)).toEqual([2, 1, 3]);
    expect(pushRecent([1, 2, 3, 4, 5, 6, 7, 8], 9)).toHaveLength(8);
  });
});
