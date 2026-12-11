/// <reference lib="webworker" />
/**
 * Gift reveal time-lapse: replays the stroke log with the SAME deterministic renderer as the
 * studio (applyCommand on a pure-TS surface), spread over 12–18 s, drawing dirty rects into a
 * transferred OffscreenCanvas (or posting pixels back where that is unsupported). No network.
 */
import { replayDelays } from "../../gifts/replay-timing";
import { getKit, DEFAULT_KIT_SLUG } from "../../rekha/kits";
import { hashTyped } from "../../rekha/math/hash";
import { rgbaToRegions } from "../../rekha/raster/encode";
import { decodeLog } from "../log/codec";
import { gunzipToString } from "../log/gzip";
import type { StrokeLog } from "../log/types";
import { applyCommand, type RenderContext } from "../render/replay";
import { buildRegionLookup } from "../render/regions";
import { clampRect, createSurface, type Rect } from "../render/surface";
import type { FromReplayWorker, ToReplayWorker } from "./replay-protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (msg: FromReplayWorker, transfer: Transferable[] = []) =>
  scope.postMessage(msg, transfer);

let ctx: RenderContext | null = null;
let log: StrokeLog | null = null;
let view: OffscreenCanvasRenderingContext2D | null = null;
let image: ImageData | null = null;
let skipRequested = false;
let playing = false;

async function decodeRegions(blob: Blob) {
  const bmp = await createImageBitmap(blob, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext("2d", { colorSpace: "srgb" } as CanvasRenderingContext2DSettings);
  if (!g) throw new Error("2d canvas unavailable");
  g.drawImage(bmp, 0, 0);
  const rgba = g.getImageData(0, 0, bmp.width, bmp.height).data;
  return { width: bmp.width, height: bmp.height, ids: rgbaToRegions(rgba) };
}

function present(rect: Rect | null) {
  if (!rect || !ctx) return;
  const s = ctx.surface;
  const r = clampRect(rect, s);
  if (!r) return;
  if (view && image) {
    view.putImageData(image, 0, 0, r[0], r[1], r[2], r[3]);
    return;
  }
  const [x, y, w, h] = r;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const start = ((y + row) * s.width + x) * 4;
    data.set(s.data.subarray(start, start + w * 4), row * w * 4);
  }
  post({ type: "pixels", rect: r, data }, [data.buffer]);
}

async function load(msg: Extract<ToReplayWorker, { type: "load" }>) {
  const json = await gunzipToString(new Uint8Array(msg.strokeLogGz));
  const parsed = decodeLog(JSON.parse(json));
  const { width, height, ids } = await decodeRegions(msg.regionsPng);
  if (parsed.regionsHash && parsed.regionsHash !== hashTyped(ids))
    throw new Error("regions mismatch");
  const kit = getKit(parsed.kit) ?? getKit(DEFAULT_KIT_SLUG)!;
  const surface = createSurface(width, height);
  ctx = { surface, regions: buildRegionLookup(ids, width, height), brushes: kit.brushes };
  log = parsed;
  image = new ImageData(surface.data as Uint8ClampedArray<ArrayBuffer>, width, height);
  if (msg.canvas) {
    view = msg.canvas.getContext("2d");
    view?.clearRect(0, 0, width, height);
  }
  post({ type: "loaded", commands: parsed.cursor, width, height });
}

async function play(durationMs?: number) {
  if (!ctx || !log || playing) return;
  playing = true;
  const cmds = log.cmds.slice(0, log.cursor);
  const delays = replayDelays(
    cmds.map((c) => c.ts),
    durationMs,
  );
  let due = performance.now();
  for (let i = 0; i < cmds.length; i++) {
    if (skipRequested) {
      // Render the rest at once, then show the whole picture.
      for (let j = i; j < cmds.length; j++) applyCommand(ctx, cmds[j]!);
      present([0, 0, ctx.surface.width, ctx.surface.height]);
      post({ type: "done", skipped: true });
      return;
    }
    due += delays[i]!;
    const wait = due - performance.now();
    if (wait > 1) await new Promise((r) => setTimeout(r, wait));
    present(applyCommand(ctx, cmds[i]!));
    if (i % 8 === 0) post({ type: "progress", index: i + 1, total: cmds.length });
  }
  post({ type: "done", skipped: false });
}

scope.addEventListener("message", (e: MessageEvent<ToReplayWorker>) => {
  const msg = e.data;
  const run = async () => {
    if (msg.type === "load") await load(msg);
    else if (msg.type === "play") await play(msg.durationMs);
    else if (msg.type === "skip") skipRequested = true;
  };
  run().catch((error: unknown) =>
    post({ type: "error", message: error instanceof Error ? error.message : String(error) }),
  );
});
