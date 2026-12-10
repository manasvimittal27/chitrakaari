/// <reference lib="webworker" />
/**
 * Rekha outline worker entry. The engine is loaded with a dynamic import so this entry stays tiny
 * and can answer "ready" as soon as the engine is in; messages that arrive earlier are queued.
 */
import type { ToOutlineWorker } from "./protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;
const early: MessageEvent<ToOutlineWorker>[] = [];
const queue = (e: MessageEvent<ToOutlineWorker>) => early.push(e);
scope.addEventListener("message", queue);
void import("./outline-impl").then(({ start }) => {
  scope.removeEventListener("message", queue);
  start(early);
});
