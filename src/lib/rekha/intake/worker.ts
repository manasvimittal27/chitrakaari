/// <reference lib="webworker" />
/**
 * Intake worker: runs the pipeline (pipeline.ts) off the main thread.
 * If this worker cannot create a WebGL2 context, MediaPipe cannot run here at all, so it answers
 * `no_webgl` and client.ts runs the same pipeline on the page.
 */
import { hasWebGL2, type Post, processPhoto, warmup } from "./pipeline";
import type { ToWorker } from "./protocol";
import { setCpuOnly } from "./vision";

declare const self: DedicatedWorkerGlobalScope;

const post: Post = (msg, transfer = []) => self.postMessage(msg, transfer);
const webgl = hasWebGL2();

self.addEventListener("message", (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  setCpuOnly(msg.cpuOnly);
  if (msg.type === "warmup") {
    if (webgl) void warmup(post);
  } else if (msg.type === "process") {
    if (!webgl) {
      post({ type: "no_webgl", jobId: msg.jobId });
      return;
    }
    void processPhoto(msg.jobId, msg.file, post).catch((err: unknown) => {
      post({
        type: "error",
        jobId: msg.jobId,
        message: err instanceof Error ? err.message : "failed",
      });
    });
  }
});
