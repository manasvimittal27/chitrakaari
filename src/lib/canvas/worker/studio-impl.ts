/// <reference lib="webworker" />
/**
 * Studio paint worker: owns the region map, the paint pixels and the undo patches. The main
 * thread sends commands (already in the log) and gets back dirty rects drawn straight into the
 * transferred OffscreenCanvas, so painting never blocks input. Nothing here touches the network.
 */
import { decodeRegionsRle, regionsToRgba, rgbaToRegions } from "../../rekha/raster/encode";
import { getKit } from "../../rekha/kits";
import { hashTyped } from "../../rekha/math/hash";
import { rgbaToPng } from "../../rekha/worker/png";
import { ensureDefs } from "../log/defs";
import { emptyLog } from "../log/types";
import type { StyleKit } from "../../rekha/style/kit";
import { Painter } from "../render/painter";
import { paintedPixelShare } from "../render/progress";
import { buildRegionLookup, type RegionLookup } from "../render/regions";
import { createSurface, type Rect, type Surface } from "../render/surface";
import type {
  FromStudioWorker,
  InitRequest,
  RegionSource,
  StudioState,
  ToStudioWorker,
} from "./protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (msg: FromStudioWorker, transfer: Transferable[] = []) =>
  scope.postMessage(msg, transfer);

let painter: Painter | null = null;
let lookup: RegionLookup | null = null;
let view: OffscreenCanvasRenderingContext2D | null = null;
let image: ImageData | null = null;
let kitInUse: StyleKit | null = null;

async function decodeRegions(src: RegionSource) {
  if (src.kind === "rle") return decodeRegionsRle(src.bytes);
  const bmp = await createImageBitmap(src.blob, {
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

function state(): StudioState {
  const p = painter!;
  return {
    progress: paintedPixelShare(p.ctx.surface.data, lookup!),
    cursor: p.log.cursor,
    length: p.log.cmds.length,
  };
}

/** Push a dirty rect to the screen: into the OffscreenCanvas, or as pixels to the main thread. */
function present(rect: Rect | null) {
  if (!rect || !painter) return;
  const s = painter.ctx.surface;
  if (view && image) {
    view.putImageData(image, 0, 0, rect[0], rect[1], rect[2], rect[3]);
    return;
  }
  const [x, y, w, h] = rect;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) {
    const start = ((y + r) * s.width + x) * 4;
    data.set(s.data.subarray(start, start + w * 4), r * w * 4);
  }
  post({ type: "pixels", reqId: 0, rect, data }, [data.buffer]);
}

async function init(req: InitRequest, reqId: number) {
  const t0 = performance.now();
  const kit = req.kit ?? getKit(req.kitSlug);
  if (!kit) throw new Error("unknown kit");
  const { width, height, ids } = await decodeRegions(req.regions);
  lookup = buildRegionLookup(ids, width, height);
  const surface: Surface = createSurface(width, height);
  const regionsHash = hashTyped(ids);
  const discarded = req.expectedHash !== null && req.expectedHash !== regionsHash;
  kitInUse = kit;
  const base = emptyLog(kit.slug, "", regionsHash, kit.version);
  const log = discarded
    ? base
    : { ...base, defs: structuredClone(req.defs), cmds: req.cmds, cursor: req.cursor };
  painter = new Painter({ surface, regions: lookup, brushes: kit.brushes }, log);
  image = new ImageData(surface.data as Uint8ClampedArray<ArrayBuffer>, width, height);
  if (req.canvas) {
    view = req.canvas.getContext("2d");
    if (view) view.putImageData(image, 0, 0);
  } else present([0, 0, width, height]);
  const owner = lookup.owner.slice();
  post(
    {
      type: "inited",
      reqId,
      owner,
      width,
      height,
      regionsHash,
      discarded,
      state: state(),
      ms: Math.round(performance.now() - t0),
    },
    [owner.buffer],
  );
}

function mask(region: number, reqId: number) {
  const l = lookup!;
  const rect = l.bbox.get(region);
  if (!rect) {
    post({ type: "mask", reqId, region, rect: [0, 0, 0, 0], bitmap: null });
    return;
  }
  const [bx, by, bw, bh] = rect;
  const px = new Uint8ClampedArray(bw * bh * 4);
  for (let y = 0; y < bh; y++) {
    let i = (by + y) * l.width + bx;
    for (let x = 0; x < bw; x++, i++) if (l.owner[i] === region) px[(y * bw + x) * 4 + 3] = 255;
  }
  void createImageBitmap(new ImageData(px, bw, bh)).then((bitmap) =>
    post({ type: "mask", reqId, region, rect, bitmap }, [bitmap]),
  );
}

async function handle(msg: ToStudioWorker) {
  if (msg.type === "init") {
    await init(msg, msg.reqId);
    return;
  }
  if (!painter || !lookup) throw new Error("not initialised");
  switch (msg.type) {
    case "apply":
      // stamps and patterns embed their motif in the log on first use (same as the main thread)
      if (!ensureDefs(painter.log.defs, kitInUse!, msg.cmd)) throw new Error("unknown motif");
      present(painter.apply(msg.cmd));
      post({ type: "state", reqId: msg.reqId, state: state() });
      return;
    case "undo":
      present(painter.undo());
      post({ type: "state", reqId: msg.reqId, state: state() });
      return;
    case "redo":
      present(painter.redo());
      post({ type: "state", reqId: msg.reqId, state: state() });
      return;
    case "mask":
      mask(msg.region, msg.reqId);
      return;
    case "sample": {
      const s = painter.ctx.surface;
      const x = Math.floor(msg.x);
      const y = Math.floor(msg.y);
      const o = (y * s.width + x) * 4;
      const inside = x >= 0 && y >= 0 && x < s.width && y < s.height;
      const color =
        inside && s.data[o + 3]! >= 128
          ? (s.data[o]! << 16) | (s.data[o + 1]! << 8) | s.data[o + 2]!
          : null;
      post({ type: "sample", reqId: msg.reqId, color });
      return;
    }
    case "export": {
      const s = painter.ctx.surface;
      const data = s.data.slice();
      post({ type: "export", reqId: msg.reqId, width: s.width, height: s.height, data }, [
        data.buffer,
      ]);
      return;
    }
    case "regionsPng": {
      const blob = await rgbaToPng(regionsToRgba(lookup.ids), lookup.width, lookup.height);
      post({ type: "regionsPng", reqId: msg.reqId, blob });
      return;
    }
  }
}

/** Messages are handled strictly in order, even when one of them awaits. */
let chain: Promise<void> = Promise.resolve();
function onMessage(e: MessageEvent<ToStudioWorker>) {
  const msg = e.data;
  chain = chain.then(() =>
    handle(msg).catch((err: unknown) =>
      post({
        type: "error",
        reqId: msg.reqId,
        message: err instanceof Error ? err.message : "failed",
      }),
    ),
  );
}

export function start(early: MessageEvent<ToStudioWorker>[]) {
  scope.addEventListener("message", onMessage);
  for (const e of early) onMessage(e);
  post({ type: "ready", reqId: 0 });
}
