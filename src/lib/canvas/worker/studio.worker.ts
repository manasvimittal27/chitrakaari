/// <reference lib="webworker" />
/**
 * Studio paint worker entry. Like the outline worker, the implementation is a dynamic import so
 * this entry answers "ready" quickly; earlier messages are queued.
 */
import type { ToStudioWorker } from "./protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const early: MessageEvent<ToStudioWorker>[] = [];
const queue = (e: MessageEvent<ToStudioWorker>) => early.push(e);
scope.addEventListener("message", queue);
void import("./studio-impl").then(({ start }) => {
  scope.removeEventListener("message", queue);
  start(early);
});
