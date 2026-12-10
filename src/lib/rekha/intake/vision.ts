/**
 * Lazy MediaPipe loader for the intake worker. Everything is fetched from our own origin
 * (/models/v1, see models.manifest.json), never from a CDN.
 * GPU delegate first, CPU fallback; the delegate that worked is reported with the timings.
 */
import type * as TasksVision from "@mediapipe/tasks-vision";
import type { FaceLandmarker, ImageSegmenter } from "@mediapipe/tasks-vision";

import { MODEL_URLS } from "./models";
import type { Delegate } from "./protocol";

type Vision = typeof TasksVision;

let visionModule: Promise<Vision> | null = null;
let fileset: Promise<Awaited<ReturnType<Vision["FilesetResolver"]["forVisionTasks"]>>> | null =
  null;
let face: Promise<{ task: FaceLandmarker; delegate: Delegate }> | null = null;
let segmenter: Promise<{ task: ImageSegmenter; delegate: Delegate }> | null = null;

function loadVision() {
  visionModule ??= import("@mediapipe/tasks-vision");
  return visionModule;
}

function loadFileset() {
  fileset ??= loadVision().then((v) =>
    // Classic (non-module) WASM glue: the bundler runs this worker as a classic worker, where
    // MediaPipe loads its loader with importScripts().
    v.FilesetResolver.forVisionTasks(new URL(MODEL_URLS.wasmDir, self.location.origin).href, false),
  );
  return fileset;
}

let cpuOnly = false;

/**
 * On the page (the no-WebGL-in-worker fallback) give each task an ordinary <canvas>: some engines
 * expose OffscreenCanvas without WebGL, and MediaPipe would otherwise pick it.
 */
function pageCanvas(): { canvas?: HTMLCanvasElement } {
  return typeof document === "undefined" ? {} : { canvas: document.createElement("canvas") };
}

/**
 * Skip the GPU delegate entirely. Set by the main thread for WebKit (MediaPipe's WebGL2 path in a
 * WebKit worker can hang instead of failing, so the CPU fallback never ran) and after a watchdog
 * restart.
 */
export function setCpuOnly(value: boolean) {
  cpuOnly = value;
}

/** WebGL2 in a worker needs OffscreenCanvas; without it go straight to CPU. */
export function gpuLikelyAvailable(): boolean {
  if (cpuOnly) return false;
  if (typeof OffscreenCanvas === "undefined") return false;
  try {
    return !!new OffscreenCanvas(1, 1).getContext("webgl2");
  } catch {
    return false;
  }
}

async function withDelegate<T>(create: (delegate: Delegate) => Promise<T>) {
  if (gpuLikelyAvailable()) {
    try {
      return { task: await create("GPU"), delegate: "GPU" as const };
    } catch {
      // fall through to CPU
    }
  }
  return { task: await create("CPU"), delegate: "CPU" as const };
}

export function loadFaceLandmarker(forceCpu = false) {
  if (forceCpu) face = null;
  face ??= Promise.all([loadVision(), loadFileset()]).then(([v, fs]) => {
    const make = (delegate: Delegate) =>
      v.FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: MODEL_URLS.faceLandmarker, delegate },
        ...pageCanvas(),
        runningMode: "IMAGE",
        numFaces: 2,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });
    return forceCpu
      ? make("CPU").then((task) => ({ task, delegate: "CPU" as const }))
      : withDelegate(make);
  });
  face.catch(() => {
    face = null;
  });
  return face;
}

export function loadSegmenter(forceCpu = false) {
  if (forceCpu) segmenter = null;
  segmenter ??= Promise.all([loadVision(), loadFileset()]).then(([v, fs]) => {
    const make = (delegate: Delegate) =>
      v.ImageSegmenter.createFromOptions(fs, {
        baseOptions: { modelAssetPath: MODEL_URLS.segmenter, delegate },
        ...pageCanvas(),
        runningMode: "IMAGE",
        outputCategoryMask: true,
        outputConfidenceMasks: false,
      });
    return forceCpu
      ? make("CPU").then((task) => ({ task, delegate: "CPU" as const }))
      : withDelegate(make);
  });
  segmenter.catch(() => {
    segmenter = null;
  });
  return segmenter;
}
