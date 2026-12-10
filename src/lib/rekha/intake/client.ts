/**
 * Main-thread side of intake. Owns the worker, turns its messages into a promise with progress,
 * converts HEIC with heic2any only when the browser cannot decode it natively, and flags slow runs.
 */
import { currentDeviceClass, type DeviceClass } from "./device";
import { MAX_INPUT_BYTES } from "./image";
import type { Delegate, FromWorker, IntakeAnalysis, IntakeStage, ToWorker } from "./protocol";
import type { RejectReason } from "./quality";

export const SLOW_INTAKE_MS = 8000;

export type IntakeOutcome =
  | { ok: true; analysis: IntakeAnalysis; deviceClass: DeviceClass }
  | {
      ok: false;
      reason: RejectReason | "unreadable" | "too_large" | "failed";
      ms: number;
      delegate: Delegate | null;
      deviceClass: DeviceClass;
    };

export interface IntakeCallbacks {
  onStage?: (stage: IntakeStage) => void;
  /** Fired once if the run passes SLOW_INTAKE_MS. */
  onSlow?: (info: { deviceClass: DeviceClass }) => void;
}

let worker: Worker | null = null;
let nextJob = 1;

function getWorker(): Worker {
  worker ??= new Worker(new URL("./worker.ts", import.meta.url), { name: "rekha-intake" });
  return worker;
}

/** Start fetching and compiling models early (e.g. while the person types a name). */
export function warmUpIntake() {
  if (typeof Worker === "undefined") return;
  getWorker().postMessage({ type: "warmup" } satisfies ToWorker);
}

export async function runIntake(
  file: File | Blob,
  cb: IntakeCallbacks = {},
): Promise<IntakeOutcome> {
  const deviceClass = currentDeviceClass();
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  if (file.size > MAX_INPUT_BYTES) {
    return { ok: false, reason: "too_large", ms: 0, delegate: null, deviceClass };
  }

  const w = getWorker();
  const slowTimer = setTimeout(() => cb.onSlow?.({ deviceClass }), SLOW_INTAKE_MS);

  const run = (blob: Blob) =>
    new Promise<FromWorker>((resolve) => {
      const jobId = nextJob++;
      const onMessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data;
        if (msg.type === "warm" || msg.jobId !== jobId) return;
        if (msg.type === "progress") {
          cb.onStage?.(msg.stage);
          return;
        }
        w.removeEventListener("message", onMessage);
        w.removeEventListener("error", onError);
        resolve(msg);
      };
      const onError = () => {
        w.removeEventListener("message", onMessage);
        w.removeEventListener("error", onError);
        resolve({ type: "error", jobId, message: "worker crashed" });
      };
      w.addEventListener("message", onMessage);
      w.addEventListener("error", onError);
      w.postMessage({ type: "process", jobId, file: blob, deviceClass } satisfies ToWorker);
    });

  try {
    let result = await run(file);
    if (result.type === "needs_heic_conversion") {
      cb.onStage?.("decoding");
      const jpeg = await convertHeic(file);
      if (!jpeg)
        return { ok: false, reason: "unreadable", ms: elapsed(), delegate: null, deviceClass };
      result = await run(jpeg);
    }
    switch (result.type) {
      case "done":
        return { ok: true, analysis: { ...result.analysis, ms: elapsed() }, deviceClass };
      case "rejected":
        return {
          ok: false,
          reason: result.reason,
          ms: elapsed(),
          delegate: result.delegate,
          deviceClass,
        };
      default:
        // The message is an error string from our own code or MediaPipe: never image data.
        if (result.type === "error") console.warn(`[rekha] intake failed: ${result.message}`);
        return { ok: false, reason: "failed", ms: elapsed(), delegate: null, deviceClass };
    }
  } finally {
    clearTimeout(slowTimer);
  }
}

/**
 * heic2any (libheif in its own worker) is only loaded for HEIC files the browser cannot decode
 * natively (Safari decodes HEIC itself; most Android browsers do not).
 */
async function convertHeic(file: Blob): Promise<Blob | null> {
  try {
    const { default: heic2any } = await import("heic2any");
    const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
    return Array.isArray(out) ? (out[0] ?? null) : out;
  } catch {
    return null;
  }
}
