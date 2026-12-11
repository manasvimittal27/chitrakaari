import type { StyleKit } from "../../rekha/style/kit";
import type { Rect } from "../render/surface";
import type { Command, LogDefs } from "../log/types";

export type RegionSource =
  | { kind: "rle"; bytes: Uint8Array }
  /** regions.png from Storage (another device): decoded in the worker without colour management. */
  | { kind: "png"; blob: Blob };

export interface InitRequest {
  regions: RegionSource;
  kitSlug: string;
  /** The compiled kit (may be a published admin version not in the bundle). */
  kit?: StyleKit;
  /** Commands already in the log (the worker replays cmds[0..cursor)). */
  cmds: Command[];
  cursor: number;
  /** Motif and pattern definitions saved with the log (v2). */
  defs: LogDefs;
  /** regionsHash the log was painted on; on a mismatch the log is not replayed (discarded: true). */
  expectedHash: string | null;
  /** Paint canvas transferred with transferControlToOffscreen, when supported. */
  canvas: OffscreenCanvas | null;
}

export type ToStudioWorker =
  | ({ type: "init"; reqId: number } & InitRequest)
  | { type: "apply"; reqId: number; cmd: Command }
  | { type: "undo"; reqId: number }
  | { type: "redo"; reqId: number }
  | { type: "mask"; reqId: number; region: number }
  | { type: "sample"; reqId: number; x: number; y: number }
  | { type: "export"; reqId: number }
  | { type: "regionsPng"; reqId: number };

export interface StudioState {
  progress: number;
  cursor: number;
  length: number;
}

export type FromStudioWorker =
  | { type: "ready"; reqId: 0 }
  | {
      type: "inited";
      reqId: number;
      /** Copy of the owner map for synchronous hit tests on the main thread. */
      owner: Uint16Array;
      width: number;
      height: number;
      regionsHash: string;
      discarded: boolean;
      state: StudioState;
      ms: number;
    }
  | { type: "state"; reqId: number; state: StudioState }
  /** Fallback when OffscreenCanvas is unavailable: dirty pixels for the main thread to draw. */
  | { type: "pixels"; reqId: 0; rect: Rect; data: Uint8ClampedArray }
  | { type: "mask"; reqId: number; region: number; rect: Rect; bitmap: ImageBitmap | null }
  | { type: "sample"; reqId: number; color: number | null }
  | { type: "export"; reqId: number; width: number; height: number; data: Uint8ClampedArray }
  | { type: "regionsPng"; reqId: number; blob: Blob }
  | { type: "error"; reqId: number; message: string };
