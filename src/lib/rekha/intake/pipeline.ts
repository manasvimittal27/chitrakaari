/**
 * The intake pipeline: decode, clean, analyse. Normally runs inside the intake worker
 * (worker.ts). On engines whose workers have no WebGL (MediaPipe needs it even on the CPU delegate:
 * e.g. iOS 16, some WebKit builds) client.ts runs it on the page instead, so it yields between
 * stages to let the progress state paint.
 * The photo never leaves this device: nothing here performs a network request except loading our
 * own model files (same origin, cached by the service worker).
 */
import { fitWithin, initialCrop, MASK_LONG_SIDE, MAX_LONG_SIDE, sniffImageType } from "./image";
import {
  orientationTransform,
  orientedSize,
  readExifOrientation,
  readJpegSize,
  stripJpegMetadata,
} from "./jpeg";
import { classHistogram, encodeMask } from "./mask";
import type { Delegate, FromWorker, IntakeAnalysis, IntakeStage } from "./protocol";
import { assessQuality, laplacianVariance, type Landmark, meanLuma, rgbaToGray } from "./quality";
import { checkSafety } from "./safety";
import { measureSkinTone } from "./skin-tone";
import { loadFaceLandmarker, loadSegmenter } from "./vision";

export { setCpuOnly } from "./vision";

export type Post = (msg: FromWorker, transfer?: Transferable[]) => void;

/** True when this context can create the WebGL2 context MediaPipe needs (on GPU and CPU alike). */
export function hasWebGL2(): boolean {
  try {
    return (
      typeof OffscreenCanvas !== "undefined" && !!new OffscreenCanvas(1, 1).getContext("webgl2")
    );
  } catch {
    return false;
  }
}

async function progress(post: Post, jobId: number, stage: IntakeStage) {
  post({ type: "progress", jobId, stage });
  await new Promise((resolve) => setTimeout(resolve, 0));
}

export async function warmup(post: Post) {
  try {
    const [{ delegate }] = await Promise.all([loadFaceLandmarker(), loadSegmenter()]);
    post({ type: "warm", delegate });
  } catch {
    // Warm-up is best effort; processing reports real errors.
  }
}

function canvas2d(w: number, h: number) {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: false });
  if (!ctx) throw new Error("2d canvas unavailable");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

async function decode(file: Blob): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Older engines reject the "from-image" option; their default already applies EXIF
    // orientation, and the raw-dimension check below catches the ones that do not.
    try {
      return await createImageBitmap(file);
    } catch {
      return null;
    }
  }
}

export async function processPhoto(jobId: number, file: Blob, post: Post) {
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  await progress(post, jobId, "decoding");

  const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  const kind = sniffImageType(head);
  if (kind === "unknown") {
    post({ type: "rejected", jobId, reason: "unreadable", ms: ms(), delegate: null });
    return;
  }

  const bitmap = await decode(file);
  if (!bitmap) {
    if (kind === "heic") post({ type: "needs_heic_conversion", jobId });
    else post({ type: "rejected", jobId, reason: "unreadable", ms: ms(), delegate: null });
    return;
  }

  // Upright, metadata-free, at most 1600 px on the long side. Drawing to a canvas keeps pixels
  // only: EXIF (GPS, camera, time), XMP and ICC profiles are all discarded here.
  let srcW = bitmap.width;
  let srcH = bitmap.height;
  let transform: ReturnType<typeof orientationTransform> | null = null;
  if (kind === "jpeg") {
    const orientation = readExifOrientation(head);
    const raw = readJpegSize(head);
    // Fallback for browsers that ignore EXIF orientation: the bitmap still has raw dimensions.
    if (orientation >= 5 && raw && raw.width !== raw.height && bitmap.width === raw.width) {
      transform = orientationTransform(orientation, srcW, srcH);
      ({ width: srcW, height: srcH } = orientedSize(orientation, srcW, srcH));
    }
  }
  const size = fitWithin(srcW, srcH, MAX_LONG_SIDE);
  const { canvas, ctx } = canvas2d(size.width, size.height);
  ctx.scale(size.width / srcW, size.height / srcH);
  if (transform) ctx.transform(...transform);
  ctx.drawImage(bitmap, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  bitmap.close();

  const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  const clean = stripJpegMetadata(new Uint8Array(await jpeg.arrayBuffer()));
  const image = new Blob([clean as Uint8Array<ArrayBuffer>], { type: "image/jpeg" });

  // ---- faces -------------------------------------------------------------------------------
  await progress(post, jobId, "loading_models");
  const segmenterReady = loadSegmenter(); // start the larger download in parallel
  segmenterReady.catch(() => {});
  let faceTask = await loadFaceLandmarker();
  await progress(post, jobId, "finding_face");
  let faceResult;
  try {
    faceResult = faceTask.task.detect(canvas);
  } catch {
    faceTask = await loadFaceLandmarker(true); // GPU context lost or unsupported: retry on CPU
    faceResult = faceTask.task.detect(canvas);
  }
  // A GPU delegate that silently misbehaves (some WebGL stacks) returns no faces rather than
  // throwing. Confirm a "no face" on the CPU before rejecting the photo; this only costs time on
  // photos that would otherwise be rejected.
  if (faceTask.delegate === "GPU" && faceResult.faceLandmarks.length === 0) {
    const cpu = await loadFaceLandmarker(true);
    const confirm = cpu.task.detect(canvas);
    if (confirm.faceLandmarks.length > 0) {
      faceTask = cpu;
      faceResult = confirm;
    }
  }
  const delegate: Delegate = faceTask.delegate;
  const faces: Landmark[][] = faceResult.faceLandmarks.map((f) =>
    f.map((p) => ({ x: p.x, y: p.y, z: p.z })),
  );

  await progress(post, jobId, "checking");
  let sharpness: number | undefined;
  let brightness: number | undefined;
  if (faces.length === 1) {
    ({ sharpness, brightness } = faceStats(canvas, faces[0]!, size.width, size.height));
  }
  const report = assessQuality({
    faces,
    width: size.width,
    height: size.height,
    sharpness,
    brightness,
  });
  if (!report.ok || !report.faceBox || !report.pose) {
    post({ type: "rejected", jobId, reason: report.reason ?? "no_face", ms: ms(), delegate });
    return;
  }

  // ---- segmentation ------------------------------------------------------------------------
  await progress(post, jobId, "segmenting");
  const maskSize = fitWithin(size.width, size.height, MASK_LONG_SIDE);
  const small = canvas2d(maskSize.width, maskSize.height);
  small.ctx.drawImage(canvas, 0, 0, maskSize.width, maskSize.height);
  let seg = await segmenterReady;
  let maskData: Uint8Array;
  try {
    maskData = runSegmenter(seg.task, small.canvas);
  } catch {
    seg = await loadSegmenter(true);
    maskData = runSegmenter(seg.task, small.canvas);
  }
  const safety = checkSafety(classHistogram(maskData));
  if (!safety.ok) {
    post({ type: "rejected", jobId, reason: "unsafe", ms: ms(), delegate });
    return;
  }

  const landmarks = new Float32Array(faces[0]!.length * 3);
  faces[0]!.forEach((p, i) => {
    landmarks[i * 3] = p.x;
    landmarks[i * 3 + 1] = p.y;
    landmarks[i * 3 + 2] = p.z;
  });
  const mask = encodeMask({ width: maskSize.width, height: maskSize.height, data: maskData });
  const skinTone = measureSkinTone(
    small.ctx.getImageData(0, 0, maskSize.width, maskSize.height).data,
    maskData,
  );

  const analysis: IntakeAnalysis = {
    image,
    width: size.width,
    height: size.height,
    faceBox: report.faceBox,
    pose: report.pose,
    landmarks,
    mask,
    maskSize: { width: maskSize.width, height: maskSize.height },
    quality: {
      faceCount: report.faceCount,
      faceWidth: round3(report.faceBox.w),
      yaw: report.pose.yaw,
      pitch: report.pose.pitch,
      roll: report.pose.roll,
      sharpness: report.sharpness ?? 0,
      brightness: report.brightness ?? 0,
      bodySkinShare: safety.bodySkinShare,
    },
    skinTone,
    suggestedCrop: initialCrop(size.width, size.height, report.faceBox),
    delegate,
    ms: ms(),
  };
  post({ type: "done", jobId, analysis }, [landmarks.buffer, mask.buffer]);
}

function runSegmenter(
  task: Awaited<ReturnType<typeof loadSegmenter>>["task"],
  source: OffscreenCanvas,
) {
  const result = task.segment(source);
  try {
    const mask = result.categoryMask;
    if (!mask) throw new Error("no category mask");
    return new Uint8Array(mask.getAsUint8Array()); // copy: the mask's memory is freed on close()
  } finally {
    result.close();
  }
}

/** Sharpness and brightness of the face region, normalised to 256 px wide. */
function faceStats(source: OffscreenCanvas, landmarks: Landmark[], w: number, h: number) {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of landmarks) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const sx = Math.max(0, minX * w);
  const sy = Math.max(0, minY * h);
  const sw = Math.max(1, Math.min(w, maxX * w) - sx);
  const sh = Math.max(1, Math.min(h, maxY * h) - sy);
  const outW = 256;
  const outH = Math.max(8, Math.round((sh / sw) * outW));
  const { ctx } = canvas2d(outW, outH);
  // Never upscale a tiny face for the blur score: that would hide blur behind interpolation.
  const scale = Math.min(1, outW / sw);
  const dw = Math.max(3, Math.round(sw * scale));
  const dh = Math.max(3, Math.round(sh * scale));
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);
  const pixels = ctx.getImageData(0, 0, dw, dh).data;
  const gray = rgbaToGray(pixels);
  return { sharpness: laplacianVariance(gray, dw, dh), brightness: meanLuma(gray) };
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
