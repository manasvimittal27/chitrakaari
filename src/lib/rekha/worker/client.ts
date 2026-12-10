/** Main-thread side of the outline worker: request ids, latest-wins renders, typed promises. */
import type { RekhaOptions } from "../engine";
import type { FinalOutline, FromOutlineWorker, PrepareRequest, ToOutlineWorker } from "./protocol";

type Pending = { resolve: (m: FromOutlineWorker) => void };

export class OutlineWorkerClient {
  private worker: Worker;
  private next = 1;
  private pending = new Map<number, Pending>();
  private latestRender = 0;
  private dead = false;
  /**
   * The bundler loads worker chunks asynchronously, so a message posted before the worker's
   * listener exists can be dropped. The worker announces itself with "ready"; until then we queue.
   */
  private ready: Promise<void>;

  constructor() {
    this.worker = new Worker(new URL("./outline.worker.ts", import.meta.url), {
      name: "rekha-outline",
    });
    let markReady = () => {};
    this.ready = new Promise<void>((r) => (markReady = r));
    this.worker.addEventListener("message", (e: MessageEvent<FromOutlineWorker>) => {
      if (e.data.type === "ready") {
        markReady();
        return;
      }
      const p = this.pending.get(e.data.reqId);
      if (!p) return;
      this.pending.delete(e.data.reqId);
      p.resolve(e.data);
    });
    this.worker.addEventListener("error", (e) => {
      console.warn(`[rekha] outline worker error: ${e.message}`);
      this.dead = true;
      markReady();
      for (const [reqId, p] of this.pending)
        p.resolve({ type: "error", reqId, message: "worker crashed" });
      this.pending.clear();
    });
  }

  private async send(msg: ToOutlineWorker, transfer: Transferable[] = []) {
    await this.ready;
    return new Promise<FromOutlineWorker>((resolve) => {
      if (this.dead) {
        resolve({ type: "error", reqId: msg.reqId, message: "worker unavailable" });
        return;
      }
      this.pending.set(msg.reqId, { resolve });
      this.worker.postMessage(msg, transfer);
    });
  }

  async prepare(req: PrepareRequest): Promise<number> {
    const res = await this.send({ type: "prepare", reqId: this.next++, ...req });
    if (res.type !== "prepared") throw new Error(res.type === "error" ? res.message : "unexpected");
    return res.ms;
  }

  /** Resolves null when a newer render superseded this one (latest wins). */
  async render(artworkId: string, options: RekhaOptions) {
    const reqId = this.next++;
    this.latestRender = reqId;
    const res = await this.send({ type: "render", reqId, artworkId, options });
    if (res.type === "error") throw new Error(res.message);
    if (res.type !== "rendered" || reqId !== this.latestRender) return null;
    return res;
  }

  async finalise(artworkId: string, options: RekhaOptions): Promise<FinalOutline & { ms: number }> {
    const res = await this.send({ type: "finalise", reqId: this.next++, artworkId, options });
    if (res.type !== "finalised")
      throw new Error(res.type === "error" ? res.message : "unexpected");
    return res;
  }

  terminate() {
    this.worker.terminate();
  }
}
