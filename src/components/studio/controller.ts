/**
 * Studio controller: everything that happens per pointer event lives here, outside React, so a
 * stroke never re-renders a component. It turns pointer input into stroke-log commands, draws the
 * live stroke preview on the overlay canvas, owns the pan/zoom transform and talks to the paint
 * worker. React only hears about low-frequency changes (progress, undo state, colour picked).
 */
import { getStroke } from "perfect-freehand";

import { ActiveTime } from "@/lib/canvas/active-time";
import { MAX_POINTS } from "@/lib/canvas/log/codec";
import { ensureDefs } from "@/lib/canvas/log/defs";
import { pushCommand, redo, undo } from "@/lib/canvas/log/history";
import type { Command, LogPoint, StrokeLog } from "@/lib/canvas/log/types";
import { intToHex } from "@/lib/canvas/log/types";
import { pressureFromEvent } from "@/lib/canvas/pressure";
import type { Rect } from "@/lib/canvas/render/surface";
import type { StudioState } from "@/lib/canvas/worker/protocol";
import type { StudioWorkerClient } from "@/lib/canvas/worker/client";
import { clampView, IDENTITY, type View, viewTransform, zoomAbout } from "@/lib/canvas/view";
import type { CompiledMotif } from "@/lib/kits/compiled";
import { hatchLines } from "@/lib/canvas/render/hatch";
import { patternPlacements } from "@/lib/canvas/render/motif";
import type { BrushPreset, StyleKit } from "@/lib/rekha/style/kit";
import type { StudioTool } from "@/lib/analytics/events";

export type Tool = StudioTool;

export interface ToolSettings {
  tool: Tool;
  color: number;
  brush: string;
  size: number;
  /** 0..100 */
  soft: number;
  stayInside: boolean;
  /** Stamp tool: motif, size (px) and rotation (degrees). */
  motifId: string | null;
  stampSize: number;
  stampRot: number;
  /** Pattern brush. */
  patternId: string | null;
  /** Line-pattern brush (hatch preset). */
  hatchId: string | null;
  /** Gold shimmer on fills and brush strokes. */
  gold: boolean;
}

export interface ControllerEvents {
  onState: (s: StudioState, log: StrokeLog) => void;
  onCommand: (cmd: Command, log: StrokeLog) => void;
  onPicked: (color: number) => void;
  /** A region was filled by a tap (the studio shows colour suggestions for it). */
  onFill: (region: number) => void;
  onStamp?: (motifId: string) => void;
  onPattern?: (patternId: string) => void;
}

const TAP_SLOP = 10;
/** Live-preview colour of gold strokes (the worker paints the real metallic pixels). */
const GOLD_PREVIEW = "#C9A24A";
const MIN_POINT_DIST = 1.5;

type Mask = { rect: Rect; bitmap: ImageBitmap } | null;

export class StudioController {
  readonly time: ActiveTime;
  private view: View = IDENTITY;
  private settings: ToolSettings;
  private pointers = new Map<number, { x: number; y: number }>();
  private stroke: {
    id: number;
    pts: LogPoint[];
    startX: number;
    startY: number;
    lastT: number;
    clip: number | null;
    mask: Mask | "pending";
    moved: boolean;
    cancelled: boolean;
  } | null = null;
  private raf = 0;
  private masks = new Map<number, Promise<Mask>>();
  private overlay: CanvasRenderingContext2D;
  private dpr: number;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(
    private stage: HTMLElement,
    private art: HTMLElement,
    private overlayCanvas: HTMLCanvasElement,
    private worker: StudioWorkerClient,
    private owner: Uint16Array,
    private size: { width: number; height: number },
    private kit: StyleKit,
    public log: StrokeLog,
    paintSeconds: number,
    settings: ToolSettings,
    private events: ControllerEvents,
  ) {
    this.settings = settings;
    this.time = new ActiveTime(paintSeconds);
    this.overlay = overlayCanvas.getContext("2d")!;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.resize();
    stage.addEventListener("pointerdown", this.down);
    stage.addEventListener("pointermove", this.move);
    stage.addEventListener("pointerup", this.up);
    stage.addEventListener("pointercancel", this.cancel);
    stage.addEventListener("lostpointercapture", this.cancel);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.stage.removeEventListener("pointerdown", this.down);
    this.stage.removeEventListener("pointermove", this.move);
    this.stage.removeEventListener("pointerup", this.up);
    this.stage.removeEventListener("pointercancel", this.cancel);
    this.stage.removeEventListener("lostpointercapture", this.cancel);
  }

  setSettings(s: ToolSettings) {
    this.settings = s;
  }

  /** Match the overlay's backing store to the stage (devicePixelRatio capped at 2). */
  resize() {
    const r = this.stage.getBoundingClientRect();
    this.overlayCanvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.overlayCanvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.setView(this.view);
  }

  // ---------- view ------------------------------------------------------------

  private stageBox() {
    return this.stage.getBoundingClientRect();
  }

  setView(v: View) {
    const box = this.stageBox();
    this.view = clampView(v, box.width, box.height);
    this.art.style.transform = viewTransform(this.view);
    this.drawPreview();
  }

  get currentView() {
    return this.view;
  }

  /** Zoom about a client-space point (pinch/wheel) or the stage centre (buttons). */
  zoomBy(factor: number, clientX?: number, clientY?: number) {
    const box = this.stageBox();
    const px = (clientX ?? box.left + box.width / 2) - box.left;
    const py = (clientY ?? box.top + box.height / 2) - box.top;
    this.setView(zoomAbout(this.view, factor, px, py));
  }

  panBy(dx: number, dy: number) {
    this.setView({ ...this.view, x: this.view.x + dx, y: this.view.y + dy });
  }

  resetView() {
    this.setView(IDENTITY);
  }

  /** Client point -> artwork pixel coordinates (2048 x 2560 space). */
  private toArt(clientX: number, clientY: number) {
    const r = this.art.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * this.size.width,
      y: ((clientY - r.top) / r.height) * this.size.height,
    };
  }

  regionAt(x: number, y: number): number | null {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.size.width || iy >= this.size.height) return null;
    const id = this.owner[iy * this.size.width + ix]!;
    return id === 0 ? null : id;
  }

  // ---------- pointer input -----------------------------------------------------

  /** A second finger turns the gesture into pan/zoom: drop the stroke in progress. */
  private down = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.time.touch(performance.now());
    if (this.pointers.size > 1) {
      if (this.stroke) this.stroke.cancelled = true;
      this.clearOverlay();
      return;
    }
    const { x, y } = this.toArt(e.clientX, e.clientY);
    const { tool, stayInside } = this.settings;
    const clip =
      (tool === "brush" || tool === "eraser" || tool === "hatch") && stayInside
        ? this.regionAt(x, y)
        : null;
    this.stroke = {
      id: e.pointerId,
      pts: [],
      startX: e.clientX,
      startY: e.clientY,
      lastT: e.timeStamp,
      clip,
      mask: clip === null ? null : "pending",
      moved: false,
      cancelled: false,
    };
    if (tool === "stamp" || tool === "pattern") {
      this.stage.setPointerCapture?.(e.pointerId);
      this.addPoint(e);
      this.schedule();
    }
    if (tool === "brush" || tool === "eraser" || tool === "hatch") {
      this.stage.setPointerCapture?.(e.pointerId);
      this.addPoint(e);
      if (clip !== null) {
        const s = this.stroke;
        void this.maskFor(clip).then((m) => {
          if (this.stroke === s) {
            s.mask = m;
            this.schedule();
          }
        });
      }
    }
  };

  private move = (e: PointerEvent) => {
    if (this.pointers.has(e.pointerId))
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = this.stroke;
    if (!s || s.id !== e.pointerId || s.cancelled) return;
    if (Math.hypot(e.clientX - s.startX, e.clientY - s.startY) > TAP_SLOP) s.moved = true;
    const { tool } = this.settings;
    if (tool === "stamp") {
      // the ghost follows the finger; only the last position counts
      s.pts.length = 0;
      this.addPoint(e);
      this.schedule();
      return;
    }
    if (tool !== "brush" && tool !== "eraser" && tool !== "pattern" && tool !== "hatch") return;
    this.time.touch(performance.now());
    const events = e.getCoalescedEvents?.() ?? [e];
    for (const ce of events.length ? events : [e]) this.addPoint(ce);
    this.schedule();
  };

  private up = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    const s = this.stroke;
    if (!s || s.id !== e.pointerId) return;
    this.stroke = null;
    if (s.cancelled) return this.clearOverlay();
    const { tool } = this.settings;
    const { x, y } = this.toArt(e.clientX, e.clientY);
    if (tool === "fill" && !s.moved) this.fillAt(x, y);
    else if (tool === "eyedropper" && !s.moved) void this.pick(x, y);
    else if ((tool === "brush" || tool === "eraser") && s.pts.length)
      this.commitStroke(s.pts, s.clip);
    else if (tool === "stamp" && s.pts.length) this.commitStamp(s.pts[s.pts.length - 1]!);
    else if (tool === "pattern" && s.pts.length) this.commitPattern(s.pts);
    else if (tool === "hatch" && s.pts.length > 1) this.commitHatch(s.pts, s.clip);
  };

  private cancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.stroke?.id === e.pointerId && e.type === "pointercancel") {
      this.stroke = null;
      this.clearOverlay();
    }
  };

  private addPoint(e: PointerEvent) {
    const s = this.stroke!;
    if (s.pts.length >= MAX_POINTS) return;
    const { x, y } = this.toArt(e.clientX, e.clientY);
    const ix = Math.round(Math.min(this.size.width - 1, Math.max(0, x)));
    const iy = Math.round(Math.min(this.size.height - 1, Math.max(0, y)));
    const prev = s.pts[s.pts.length - 1];
    const dt = Math.max(0, Math.min(65_535, Math.round(e.timeStamp - s.lastT)));
    if (prev && Math.hypot(ix - prev[0], iy - prev[1]) < MIN_POINT_DIST) return;
    const speed = prev ? Math.hypot(ix - prev[0], iy - prev[1]) / Math.max(1, dt) : 0;
    const p = pressureFromEvent(e.pointerType, e.pressure, prev ? prev[2] : null, speed);
    s.pts.push([ix, iy, p, prev ? dt : 0]);
    s.lastT = e.timeStamp;
  }

  // ---------- live preview ------------------------------------------------------

  private schedule() {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.drawPreview());
  }

  private clearOverlay() {
    this.overlay.setTransform(1, 0, 0, 1, 0, 0);
    this.overlay.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
  }

  private brushPreset(id: string): BrushPreset {
    return this.kit.brushes.find((b) => b.id === id) ?? this.kit.brushes[0]!;
  }

  private motif(id: string | null): CompiledMotif | null {
    return this.kit.motifs.find((m) => m.id === id) ?? null;
  }

  /** Ghost of a motif on the overlay (Canvas 2D; the real pixels come from the worker). */
  private drawMotif(m: CompiledMotif, x: number, y: number, size: number, rot: number) {
    const g = this.overlay;
    g.save();
    g.translate(x, y);
    g.rotate((rot * Math.PI) / 180);
    g.scale(size, size);
    const path = (subs: CompiledMotif["lines"]) => {
      const p = new Path2D();
      for (const sp of subs) {
        const d = sp.d;
        p.moveTo(d[0]!, d[1]!);
        for (let i = 2; i + 5 < d.length; i += 6)
          p.bezierCurveTo(d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!, d[i + 4]!, d[i + 5]!);
        if (sp.closed) p.closePath();
      }
      return p;
    };
    g.fillStyle = g.strokeStyle = intToHex(this.settings.color);
    g.lineWidth = m.lineWeight;
    g.lineCap = g.lineJoin = "round";
    g.stroke(path(m.lines));
    if (m.fills.length) g.fill(path(m.fills));
    g.restore();
  }

  private drawPreview() {
    this.raf = 0;
    this.clearOverlay();
    const s = this.stroke;
    if (!s || s.cancelled || !s.pts.length) return;
    const { tool, color, size, brush } = this.settings;
    const preset = this.brushPreset(brush);
    const g = this.overlay;
    const box = this.stageBox();
    const k = (box.width / this.size.width) * this.view.scale * this.dpr;
    g.setTransform(k, 0, 0, k, this.view.x * this.dpr, this.view.y * this.dpr);
    if (tool === "stamp") {
      const m = this.motif(this.settings.motifId);
      const p = s.pts[s.pts.length - 1]!;
      if (m) {
        g.globalAlpha = 0.75;
        this.drawMotif(m, p[0], p[1], this.settings.stampSize, this.settings.stampRot);
        g.globalAlpha = 1;
      }
      return;
    }
    if (tool === "pattern") {
      const pat = this.kit.patterns.find((x) => x.id === this.settings.patternId);
      const m = pat ? this.motif(pat.motifId) : null;
      if (pat && m)
        for (const pl of patternPlacements(s.pts, pat.spacing, pat.size, pat.rotateWithPath))
          this.drawMotif(m, pl.x, pl.y, pl.size, pl.rot);
      return;
    }
    if (tool === "hatch") {
      const h = this.kit.hatches?.find((x) => x.id === this.settings.hatchId);
      if (!h) return;
      g.strokeStyle = intToHex(color);
      g.lineWidth = h.width;
      g.lineCap = g.lineJoin = "round";
      for (const l of hatchLines({ lines: h.lines, spacing: h.spacing, pts: s.pts })) {
        g.beginPath();
        l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
      }
      this.maskPreview(s.mask);
      return;
    }
    const outline = getStroke(
      s.pts.map(([x, y, p]) => [x, y, Math.max(0.05, p / 255)]),
      {
        size,
        thinning: tool === "eraser" ? 0 : preset.thinning,
        smoothing: tool === "eraser" ? 0.5 : preset.smoothing,
        streamline: tool === "eraser" ? 0.5 : preset.streamline,
        simulatePressure: false,
        last: false,
      },
    );
    if (outline.length < 3) return;
    const path = new Path2D();
    path.moveTo(outline[0]![0]!, outline[0]![1]!);
    for (let i = 1; i < outline.length; i++) path.lineTo(outline[i]![0]!, outline[i]![1]!);
    path.closePath();
    const gold = tool !== "eraser" && (this.settings.gold || preset.material === "gold");
    g.fillStyle = tool === "eraser" ? this.kit.paper.base : gold ? GOLD_PREVIEW : intToHex(color);
    g.globalAlpha =
      tool === "eraser"
        ? 0.9
        : preset.material === "wash"
          ? Math.min(0.6, (preset.opacity ?? 0.2) * 1.5)
          : (preset.opacity ?? 1);
    g.fill(path, "nonzero");
    g.globalAlpha = 1;
    this.maskPreview(s.mask);
  }

  private maskPreview(mask: Mask | "pending") {
    if (!mask || mask === "pending") return;
    const g = this.overlay;
    g.globalCompositeOperation = "destination-in";
    const [mx, my, mw, mh] = mask.rect;
    g.drawImage(mask.bitmap, mx, my, mw, mh);
    g.globalCompositeOperation = "source-over";
  }

  private maskFor(region: number): Promise<Mask> {
    let m = this.masks.get(region);
    if (!m) {
      m = this.worker
        .mask(region)
        .then((r) => (r.bitmap ? { rect: r.rect, bitmap: r.bitmap } : null))
        .catch(() => null);
      this.masks.set(region, m);
    }
    return m;
  }

  // ---------- commands ------------------------------------------------------------

  private ts() {
    const last = this.log.cmds[this.log.cursor - 1]?.ts ?? 0;
    return Math.max(last, this.time.millis);
  }

  private run(cmd: Command) {
    if (!ensureDefs(this.log.defs, this.kit, cmd)) return;
    this.log = pushCommand(this.log, cmd);
    this.events.onCommand(cmd, this.log);
    const log = this.log;
    this.busy = this.worker.apply(cmd).then((st) => {
      this.clearOverlayIfIdle();
      this.events.onState(st, log);
    });
  }

  private clearOverlayIfIdle() {
    if (!this.stroke) this.clearOverlay();
  }

  fillAt(x: number, y: number) {
    const region = this.regionAt(x, y);
    if (region === null) return;
    this.fillRegion(region, this.settings.color);
    this.events.onFill(region);
  }

  /** Fill one region (a tap, or a colour suggestion for the region just tapped). */
  fillRegion(region: number, color: number) {
    this.run({
      t: "fill",
      region,
      color,
      ...(this.settings.gold ? { material: "gold" as const } : {}),
      ts: this.ts(),
    });
  }

  private commitStroke(pts: LogPoint[], clip: number | null) {
    const { tool, color, brush, size, soft } = this.settings;
    let cmd: Command;
    if (tool === "eraser") {
      cmd = { t: "erase", size, soft, clip, pts, ts: this.ts() };
    } else {
      cmd = { t: "stroke", tool: "brush", brush, color, size, soft, clip, pts, ts: this.ts() };
      const preset = this.brushPreset(brush);
      if (preset.texture && preset.texture !== "none") cmd.texture = preset.texture;
      if (preset.texture === "kalam" && preset.inkFlow) cmd.ink = Math.round(preset.inkFlow * 100);
      const material = this.settings.gold ? "gold" : (preset.material ?? "paint");
      if (material !== "paint") cmd.material = material;
      const opacity = Math.round((preset.opacity ?? 1) * 100);
      if (opacity < 100) cmd.opacity = Math.max(1, opacity);
    }
    this.run(cmd);
  }

  private commitHatch(pts: LogPoint[], clip: number | null) {
    const h = this.kit.hatches?.find((x) => x.id === this.settings.hatchId);
    if (!h) return;
    this.run({
      t: "hatch",
      lines: h.lines,
      spacing: Math.round(h.spacing),
      width10: Math.round(h.width * 10),
      color: this.settings.color,
      clip,
      pts,
      ts: this.ts(),
    });
  }

  private commitStamp([x, y]: LogPoint) {
    const { motifId, stampSize, stampRot, color } = this.settings;
    if (!motifId) return;
    this.run({
      t: "stamp",
      motifId,
      x,
      y,
      s: Math.round(Math.min(2048, Math.max(4, stampSize))),
      r: Math.round(stampRot * 100),
      color,
      ts: this.ts(),
    });
    this.events.onStamp?.(motifId);
  }

  private commitPattern(pts: LogPoint[]) {
    const { patternId, color } = this.settings;
    const pat = this.kit.patterns.find((p) => p.id === patternId);
    if (!pat) return;
    this.run({ t: "pattern", patternId: pat.id, pts, spacing: pat.spacing, color, ts: this.ts() });
    this.events.onPattern?.(pat.id);
  }

  private async pick(x: number, y: number) {
    const c = await this.worker.sample(x, y).catch(() => null);
    // Unpainted paper picks the paper colour.
    this.events.onPicked(c ?? parseInt(this.kit.paper.base.slice(1), 16));
  }

  undo() {
    if (this.log.cursor === 0) return;
    this.log = undo(this.log);
    this.events.onCommand(this.log.cmds[this.log.cursor]!, this.log);
    const log = this.log;
    this.busy = this.worker.undo().then((st) => this.events.onState(st, log));
  }

  redo() {
    if (this.log.cursor >= this.log.cmds.length) return;
    this.log = redo(this.log);
    this.events.onCommand(this.log.cmds[this.log.cursor - 1]!, this.log);
    const log = this.log;
    this.busy = this.worker.redo().then((st) => this.events.onState(st, log));
  }

  /** Resolves when the worker has applied everything sent so far. */
  async settled() {
    await this.busy;
  }
}
