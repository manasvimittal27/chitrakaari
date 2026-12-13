import type { SkinTone } from "./skin-tone";
import type { DeviceClass } from "./device";
import type { CropRect } from "./image";
import type { CategoryMask } from "./mask";
import type { FaceBox, HeadPose, RejectReason } from "./quality";

export type Delegate = "GPU" | "CPU";

export type IntakeStage =
  "decoding" | "loading_models" | "finding_face" | "segmenting" | "checking";

export type ToWorker =
  | { type: "warmup"; cpuOnly: boolean }
  | { type: "process"; jobId: number; file: Blob; deviceClass: DeviceClass; cpuOnly: boolean };

export interface IntakeAnalysis {
  /** Cleaned, upright, metadata-free JPEG, longest side <= 1600 px. Stays on the device. */
  image: Blob;
  width: number;
  height: number;
  faceBox: FaceBox;
  pose: HeadPose;
  /** 478 x (x, y, z), normalized. */
  landmarks: Float32Array;
  /** RLE-encoded category mask (see mask.ts) at <= 512 px long side. */
  mask: Uint8Array;
  maskSize: Pick<CategoryMask, "width" | "height">;
  quality: QualityScores;
  /** Median face-skin colour in Lab (three numbers, kept on the device). Missing on old records. */
  skinTone?: SkinTone | null;
  suggestedCrop: CropRect;
  delegate: Delegate;
  ms: number;
}

/** The only quality data that is ever sent to the server (all numbers, a few bytes). */
export interface QualityScores {
  faceCount: number;
  faceWidth: number;
  yaw: number;
  pitch: number;
  roll: number;
  sharpness: number;
  brightness: number;
  bodySkinShare: number;
}

export type FromWorker =
  | { type: "progress"; jobId: number; stage: IntakeStage }
  | { type: "needs_heic_conversion"; jobId: number }
  /** This worker has no WebGL2, so MediaPipe cannot run in it: run the pipeline on the page. */
  | { type: "no_webgl"; jobId: number }
  | {
      type: "rejected";
      jobId: number;
      reason: RejectReason | "unreadable";
      ms: number;
      delegate: Delegate | null;
    }
  | { type: "done"; jobId: number; analysis: IntakeAnalysis }
  | { type: "error"; jobId: number; message: string }
  | { type: "warm"; delegate: Delegate };
