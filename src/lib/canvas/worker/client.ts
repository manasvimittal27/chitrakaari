/** Main-thread side of the studio worker: ordered requests with typed replies. */
import type { Command } from "../log/types";
import type { Rect } from "../render/surface";
import type { FromStudioWorker, InitRequest, StudioState, ToStudioWorker } from "./protocol";

type Reply = FromStudioWorker;
type Pending = { resolve: (m: Reply) => void };
type WithoutReq<T> = T extends unknown ? Omit<T, "reqId"> : never;

export class StudioWorkerClient {
  private worker: Worker;
  private next = 1;
  private pending = new Map<number, Pending>();
  private ready: Promise<void>;
  private dead = false;
  /** Called with dirty pixels when the paint canvas could not be transferred. */
  onPixels: ((rect: Rect, data: Uint8ClampedArray) => void) | null = null;
  onCrash: (() => void) | null = null;

  constructor() {
    this.worker = new Worker(new URL("./studio.worker.ts", import.meta.url), {
      name: "studio-paint",
    });
    let markReady = () => {};
    this.ready = new Promise<void>((r) => (markReady = r));
    this.worker.addEventListener("message", (e: MessageEvent<Reply>) => {
      const m = e.data;
      if (m.type === "ready") return markReady();
      if (m.type === "pixels") return this.onPixels?.(m.rect, m.data);
      const p = this.pending.get(m.reqId);
      if (!p) return;
      this.pending.delete(m.reqId);
      p.resolve(m);
    });
    this.worker.addEventListener("error", (e) => {
      console.warn(`[studio] worker error: ${e.message}`);
      this.dead = true;
      markReady();
      for (const [reqId, p] of this.pending)
        p.resolve({ type: "error", reqId, message: "crashed" });
      this.pending.clear();
      this.onCrash?.();
    });
  }

  private async send(msg: WithoutReq<ToStudioWorker>, transfer: Transferable[] = []) {
    await this.ready;
    const reqId = this.next++;
    return new Promise<Reply>((resolve) => {
      if (this.dead) return resolve({ type: "error", reqId, message: "worker unavailable" });
      this.pending.set(reqId, { resolve });
      this.worker.postMessage({ ...msg, reqId } as ToStudioWorker, transfer);
    });
  }

  private static expect<T extends Reply["type"]>(res: Reply, type: T): Extract<Reply, { type: T }> {
    if (res.type !== type)
      throw new Error(res.type === "error" ? res.message : `unexpected ${res.type}`);
    return res as Extract<Reply, { type: T }>;
  }

  async init(req: InitRequest) {
    const transfer: Transferable[] = req.canvas ? [req.canvas] : [];
    return StudioWorkerClient.expect(await this.send({ type: "init", ...req }, transfer), "inited");
  }

  async apply(cmd: Command): Promise<StudioState> {
    return StudioWorkerClient.expect(await this.send({ type: "apply", cmd }), "state").state;
  }

  async undo(): Promise<StudioState> {
    return StudioWorkerClient.expect(await this.send({ type: "undo" }), "state").state;
  }

  async redo(): Promise<StudioState> {
    return StudioWorkerClient.expect(await this.send({ type: "redo" }), "state").state;
  }

  async mask(region: number) {
    return StudioWorkerClient.expect(await this.send({ type: "mask", region }), "mask");
  }

  async sample(x: number, y: number) {
    return StudioWorkerClient.expect(await this.send({ type: "sample", x, y }), "sample").color;
  }

  async exportPixels() {
    return StudioWorkerClient.expect(await this.send({ type: "export" }), "export");
  }

  async regionsPng() {
    return StudioWorkerClient.expect(await this.send({ type: "regionsPng" }), "regionsPng").blob;
  }

  terminate() {
    this.dead = true;
    this.worker.terminate();
  }
}
