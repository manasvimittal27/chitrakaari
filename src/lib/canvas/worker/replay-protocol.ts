import type { Rect } from "../render/surface";

/** Gift-page time-lapse worker messages. */
export type ToReplayWorker =
  | {
      type: "load";
      /** strokes.json.gz bytes as downloaded. */
      strokeLogGz: ArrayBuffer;
      regionsPng: Blob;
      canvas: OffscreenCanvas | null;
    }
  | { type: "play"; durationMs?: number }
  | { type: "skip" };

export type FromReplayWorker =
  | { type: "loaded"; commands: number; width: number; height: number }
  | { type: "progress"; index: number; total: number }
  | { type: "pixels"; rect: Rect; data: Uint8ClampedArray }
  | { type: "done"; skipped: boolean }
  | { type: "error"; message: string };
