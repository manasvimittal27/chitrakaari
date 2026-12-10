/**
 * Main-thread side of intake. Owns the worker, turns its messages into a promise with progress,
 * converts HEIC with heic2any only when the browser cannot decode it natively, and flags slow runs.
 */
import { currentDeviceClass, type DeviceClass } from "./device";
import { INTAKE_STALL_MS, prefersCpu } from "./engine-choice";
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
/**
 * Set when the worker has no WebGL (MediaPipe cannot run there): from then on this page runs the
 * pipeline itself. `localStorage["rekha:intake"] = "page"` forces this, for testing.
 */
let onPage = false;

function forcedOnPage() {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem("rekha:intake") === "page";
  } catch {
    return false;
  }
}
let nextJob = 1;
/** Set after a stalled run: from then on this page only uses the CPU delegate. */
let forcedCpu = false;

function cpuOnly() {
  return (
    forcedCpu || prefersCpu(typeof navigator === "undefined" ? undefined : navigator.userAgent)
  );
}

function getWorker(): Worker {
  worker ??= new Worker(new URL("./worker.ts", import.meta.url), { name: "rekha-intake" });
  return worker;
}

function restartWorkerOnCpu() {
  worker?.terminate();
  worker = null;
  forcedCpu = true;
}

/** Start fetching and compiling models early (e.g. while the person types a name). */
export function warmUpIntake() {
  if (typeof Worker === "undefined" || onPage || forcedOnPage()) return;
  getWorker().postMessage({ type: "warmup", cpuOnly: cpuOnly() } satisfies ToWorker);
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

  const slowTimer = setTimeout(() => cb.onSlow?.({ deviceClass }), SLOW_INTAKE_MS);

  type RunResult = FromWorker | { type: "stalled" };
  const runOnce = (blob: Blob) =>
    new Promise<RunResult>((resolve) => {
      const w = getWorker();
      const jobId = nextJob++;
      let stall: ReturnType<typeof setTimeout>;
      const finish = (msg: RunResult) => {
        clearTimeout(stall);
        w.removeEventListener("message", onMessage);
        w.removeEventListener("error", onError);
        resolve(msg);
      };
      const arm = () => {
        clearTimeout(stall);
        stall = setTimeout(() => finish({ type: "stalled" }), INTAKE_STALL_MS);
      };
      const onMessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data;
        if (msg.type === "warm" || msg.jobId !== jobId) return;
        if (msg.type === "progress") {
          arm();
          cb.onStage?.(msg.stage);
          return;
        }
        finish(msg);
      };
      const onError = () => finish({ type: "error", jobId, message: "worker crashed" });
      w.addEventListener("message", onMessage);
      w.addEventListener("error", onError);
      arm();
      w.postMessage({
        type: "process",
        jobId,
        file: blob,
        deviceClass,
        cpuOnly: cpuOnly(),
      } satisfies ToWorker);
    });

  // Same pipeline on the page, for engines whose workers have no WebGL. It gets the same delegate
  // choice as the worker (CPU on WebKit, where the GPU path can stall silently) and a stall timer.
  const runOnPage = async (blob: Blob): Promise<FromWorker> => {
    const pipeline = await import("./pipeline");
    pipeline.setCpuOnly(cpuOnly());
    return new Promise<FromWorker>((resolve) => {
      const jobId = nextJob++;
      let done = false;
      let stall: ReturnType<typeof setTimeout>;
      const finish = (msg: FromWorker) => {
        if (done) return;
        done = true;
        clearTimeout(stall);
        resolve(msg);
      };
      const arm = () => {
        clearTimeout(stall);
        stall = setTimeout(
          () => finish({ type: "error", jobId, message: "stalled" }),
          INTAKE_STALL_MS,
        );
      };
      arm();
      pipeline
        .processPhoto(jobId, blob, (msg) => {
          if (done || msg.type === "warm") return;
          if (msg.type === "progress") {
            arm();
            cb.onStage?.(msg.stage);
          } else finish(msg);
        })
        .catch((err: unknown) =>
          finish({ type: "error", jobId, message: err instanceof Error ? err.message : "failed" }),
        );
    });
  };

  // A stalled GPU run gets one more try on a fresh CPU-only worker.
  const run = async (blob: Blob): Promise<FromWorker> => {
    if (onPage || forcedOnPage() || typeof Worker === "undefined") return runOnPage(blob);
    let result = await runOnce(blob);
    if (result.type === "no_webgl") {
      console.warn("[rekha] no WebGL in the worker; running intake on the page");
      onPage = true;
      worker?.terminate();
      worker = null;
      return runOnPage(blob);
    }
    if (result.type === "stalled" && !forcedCpu) {
      console.warn("[rekha] intake stalled; retrying on CPU");
      restartWorkerOnCpu();
      result = await runOnce(blob);
    }
    if (result.type === "stalled") {
      restartWorkerOnCpu();
      return { type: "error", jobId: -1, message: "stalled" };
    }
    return result;
  };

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
