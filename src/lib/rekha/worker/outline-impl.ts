/// <reference lib="webworker" />
/**
 * Rekha outline worker (implementation; loaded by outline.worker.ts). Holds the prepared face (silhouettes are slider-independent) per artwork
 * and answers render / finalise requests. No network requests happen here: the photo, landmarks
 * and mask arrive by postMessage from IndexedDB and never leave the device.
 */
import { finalise, prepare, type Prepared, render } from "../engine";
import { getKit } from "../kits";
import { fnv1aString } from "../math/hash";
import { encodeRegionsRle, regionsToRgba } from "../raster/encode";
import { grayCrop, lineLayerRgba, rgbaToPng } from "./png";
import type { FromOutlineWorker, PrepareRequest, ToOutlineWorker } from "./protocol";

declare const self: DedicatedWorkerGlobalScope;

const GRAY_W = 512;
const GRAY_H = 640;

interface Entry {
  req: PrepareRequest;
  prep: Prepared;
  withGray: boolean;
}
let current: Entry | null = null;

const post = (msg: FromOutlineWorker, transfer: Transferable[] = []) =>
  self.postMessage(msg, transfer);
const now = () => performance.now();

function onMessage(e: MessageEvent<ToOutlineWorker>) {
  const msg = e.data;
  handle(msg).catch((err: unknown) =>
    post({
      type: "error",
      reqId: msg.reqId,
      message: err instanceof Error ? err.message : "failed",
    }),
  );
}

/** Called by the entry once this module is loaded, with any messages that arrived meanwhile. */
export function start(early: MessageEvent<ToOutlineWorker>[]) {
  self.addEventListener("message", onMessage);
  for (const e of early) onMessage(e);
  post({ type: "ready", reqId: 0 });
}

async function prepareEntry(req: PrepareRequest, withGray: boolean): Promise<Entry> {
  const kit = req.kit ?? getKit(req.kitSlug);
  if (!kit) throw new Error(`unknown kit ${req.kitSlug}`);
  const gray =
    withGray && req.photo ? await grayCrop(req.photo, req.crop, GRAY_W, GRAY_H) : undefined;
  const prep = prepare({
    landmarks: req.landmarks,
    image: req.image,
    mask: req.mask,
    crop: req.crop,
    kit,
    persona: req.persona,
    seed: fnv1aString(`${req.artworkId}:${kit.slug}`),
    gray,
  });
  return { req, prep, withGray: !!gray };
}

async function ensure(artworkId: string, detail: number): Promise<Entry> {
  if (!current || current.req.artworkId !== artworkId) throw new Error("not prepared");
  if (detail > 0 && !current.withGray && current.req.photo)
    current = await prepareEntry(current.req, true);
  return current;
}

async function handle(msg: ToOutlineWorker) {
  const t0 = now();
  switch (msg.type) {
    case "prepare": {
      const req: PrepareRequest = {
        artworkId: msg.artworkId,
        kitSlug: msg.kitSlug,
        kit: msg.kit,
        landmarks: msg.landmarks,
        image: msg.image,
        mask: msg.mask,
        crop: msg.crop,
        photo: msg.photo,
        persona: msg.persona,
      };
      current = await prepareEntry(req, false);
      post({ type: "prepared", reqId: msg.reqId, ms: Math.round(now() - t0) });
      return;
    }
    case "render": {
      const entry = await ensure(msg.artworkId, msg.options.detail);
      const out = render(entry.prep, msg.options);
      post({
        type: "rendered",
        reqId: msg.reqId,
        svg: out.svg,
        options: out.options,
        ms: Math.round(now() - t0),
        engineVersion: out.engineVersion,
      });
      return;
    }
    case "finalise": {
      const entry = await ensure(msg.artworkId, msg.options.detail);
      const kit = entry.prep.input.kit;
      const out = finalise(render(entry.prep, msg.options));
      const { width, height, ids, lineAlpha, regions } = out.map;
      const [linePng, regionsPng] = await Promise.all([
        rgbaToPng(lineLayerRgba(lineAlpha, kit.lines.color), width, height),
        rgbaToPng(regionsToRgba(ids), width, height),
      ]);
      const regionsRle = encodeRegionsRle(ids, width, height);
      post(
        {
          type: "finalised",
          reqId: msg.reqId,
          ms: Math.round(now() - t0),
          svg: out.svg,
          linePng,
          regionsPng,
          regionsRle,
          regionsJson: {
            v: 1,
            engineVersion: out.engineVersion,
            kit: kit.slug,
            kitVersion: kit.version,
            persona: entry.req.persona?.slug ?? null,
            width,
            height,
            regions,
          },
          options: out.options,
          engineVersion: out.engineVersion,
        },
        [regionsRle.buffer],
      );
      return;
    }
  }
}
