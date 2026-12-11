/**
 * The studio's authoritative paint state: a stroke log plus the pixels it produces, with fast
 * unlimited undo. Each applied command keeps an undo patch (the pixels it overwrote) while they
 * fit in a memory budget; when an old patch has been dropped, undo replays the log instead.
 * Either way the pixels equal renderStrokeLog(log) exactly.
 */
import { pushCommand, redo as redoLog, undo as undoLog } from "../log/history";
import type { Command, StrokeLog } from "../log/types";
import { applyCommand, commandBounds, renderStrokeLog, type RenderContext } from "./replay";
import { clampRect, readRect, writeRect, type Rect } from "./surface";

export const DEFAULT_PATCH_BUDGET = 48 * 1024 * 1024;

interface Patch {
  rect: Rect;
  px: Uint8ClampedArray;
}

export class Painter {
  private patches: (Patch | null)[] = [];
  private bytes = 0;
  private fullRect: Rect;

  constructor(
    readonly ctx: RenderContext,
    public log: StrokeLog,
    private budget = DEFAULT_PATCH_BUDGET,
  ) {
    this.fullRect = [0, 0, ctx.surface.width, ctx.surface.height];
    renderStrokeLog(log, ctx);
    this.patches = new Array<Patch | null>(log.cursor).fill(null);
  }

  /** Apply a new command (drops the redo tail). Returns the dirty rect. */
  apply(cmd: Command): Rect | null {
    this.log = pushCommand(this.log, cmd);
    this.patches.length = this.log.cursor - 1;
    return this.applyTop(cmd);
  }

  undo(): Rect | null {
    if (this.log.cursor === 0) return null;
    const patch = this.patches.pop() ?? null;
    this.log = undoLog(this.log);
    if (patch) {
      writeRect(this.ctx.surface, patch.rect, patch.px);
      this.bytes -= patch.px.byteLength;
      return patch.rect;
    }
    renderStrokeLog(this.log, this.ctx);
    this.patches = new Array<Patch | null>(this.log.cursor).fill(null);
    this.bytes = 0;
    return this.fullRect;
  }

  redo(): Rect | null {
    if (this.log.cursor >= this.log.cmds.length) return null;
    const cmd = this.log.cmds[this.log.cursor]!;
    this.log = redoLog(this.log);
    return this.applyTop(cmd);
  }

  private applyTop(cmd: Command): Rect | null {
    const s = this.ctx.surface;
    const bounds = commandBounds(this.ctx, cmd, this.log.defs);
    const rect = bounds ? clampRect(bounds, s) : null;
    let patch: Patch | null = null;
    if (rect) {
      const size = rect[2] * rect[3] * 4;
      if (size <= this.budget) {
        patch = { rect, px: readRect(s, rect) };
        this.bytes += size;
        this.evict();
      }
    }
    this.patches.push(patch);
    applyCommand(this.ctx, cmd, this.log.defs);
    return rect;
  }

  /** Drop the oldest patches until the budget holds (undo past them falls back to replay). */
  private evict() {
    for (let i = 0; i < this.patches.length && this.bytes > this.budget; i++) {
      const p = this.patches[i];
      if (p) {
        this.bytes -= p.px.byteLength;
        this.patches[i] = null;
      }
    }
  }
}
