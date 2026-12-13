/**
 * One deterministic renderer for the stroke log, shared by the studio, thumbnails and Phase 4's
 * time-lapse: renderStrokeLog(log, ctx, { upToIndex, speed }).
 */
import type { BrushPreset } from "../../rekha/style/kit";
import type { Command, LogDefs, StrokeLog } from "../log/types";
import { drawErase, drawStroke } from "./brush";
import { fillRegion } from "./fill";
import { drawHatch, hatchBounds } from "./hatch";
import { drawPattern, drawStamp, patternBounds, stampBounds } from "./motif";
import type { RegionLookup } from "./regions";
import { clearSurface, type Rect, type Surface } from "./surface";

export interface RenderContext {
  surface: Surface;
  regions: RegionLookup;
  brushes: readonly BrushPreset[];
}

const NO_DEFS: LogDefs = { motifs: {}, patterns: {} };

export function applyCommand(
  ctx: RenderContext,
  cmd: Command,
  defs: LogDefs = NO_DEFS,
): Rect | null {
  switch (cmd.t) {
    case "fill":
      return fillRegion(ctx.surface, ctx.regions, cmd.region, cmd.color, cmd.material);
    case "hatch":
      return drawHatch(ctx.surface, ctx.regions, cmd);
    case "stroke":
      return drawStroke(ctx.surface, ctx.regions, cmd, ctx.brushes);
    case "erase":
      return drawErase(ctx.surface, ctx.regions, cmd);
    case "stamp":
      return drawStamp(ctx.surface, defs, cmd);
    case "pattern":
      return drawPattern(ctx.surface, defs, cmd);
  }
}

/** Rough bounding box of a command before drawing it (for undo patches). */
export function commandBounds(
  ctx: RenderContext,
  cmd: Command,
  defs: LogDefs = NO_DEFS,
): Rect | null {
  if (cmd.t === "fill") return ctx.regions.bbox.get(cmd.region) ?? null;
  if (cmd.t === "stamp") return stampBounds(cmd);
  if (cmd.t === "pattern") return patternBounds(defs, cmd);
  if (cmd.t === "hatch") return hatchBounds(cmd);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of cmd.pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  const pad = Math.ceil(cmd.size + (cmd.soft / 100) * cmd.size * 0.5) + 4;
  return [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2];
}

export interface ReplayOptions {
  /** Render commands [0, upToIndex). Default: the log's cursor. */
  upToIndex?: number;
  /** Playback speed multiplier over the logged timing; Infinity renders at once. */
  speed?: number;
  /** Called after each command (time-lapse frames). */
  onFrame?: (index: number, dirty: Rect | null) => void;
  /** Injectable wait for tests; defaults to setTimeout. */
  wait?: (ms: number) => Promise<void>;
}

/** Synchronous when speed is Infinity (the default); otherwise resolves when playback ends. */
export function renderStrokeLog(
  log: StrokeLog,
  ctx: RenderContext,
  opts: ReplayOptions = {},
): void | Promise<void> {
  const end = Math.min(opts.upToIndex ?? log.cursor, log.cmds.length);
  const speed = opts.speed ?? Infinity;
  clearSurface(ctx.surface);
  if (speed === Infinity) {
    for (let i = 0; i < end; i++) {
      const dirty = applyCommand(ctx, log.cmds[i]!, log.defs);
      opts.onFrame?.(i, dirty);
    }
    return;
  }
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  return (async () => {
    let prevTs = log.cmds[0]?.ts ?? 0;
    for (let i = 0; i < end; i++) {
      const cmd = log.cmds[i]!;
      const gap = Math.min(1500, Math.max(0, cmd.ts - prevTs)) / speed;
      prevTs = cmd.ts;
      if (gap > 0) await wait(gap);
      const dirty = applyCommand(ctx, cmd, log.defs);
      opts.onFrame?.(i, dirty);
    }
  })();
}
