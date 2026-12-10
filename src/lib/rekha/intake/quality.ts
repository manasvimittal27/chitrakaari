/**
 * Photo quality rules. Pure functions over landmarks and pixels so they are unit-testable
 * with fixtures; the worker supplies real MediaPipe output.
 */

/** A MediaPipe normalized landmark: x, y in [0, 1] of image width/height; z ~ same scale as x. */
export interface Landmark {
  x: number;
  y: number;
  z: number;
}

/** Normalized face box: x, y, w, h in [0, 1] of image width/height. */
export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HeadPose {
  /** Left/right turn, degrees. */
  yaw: number;
  /** Up/down nod, degrees. */
  pitch: number;
  /** In-plane tilt, degrees. */
  roll: number;
}

export type RejectReason =
  | "no_face"
  | "too_many_faces"
  | "face_too_small"
  | "head_turned"
  | "too_blurry"
  | "too_dark"
  | "unsafe";

export const QUALITY_THRESHOLDS = {
  /** Face box width as a share of image width. */
  minFaceWidth: 0.18,
  /** Maximum |yaw|, |pitch| or |roll| in degrees. */
  maxAngle: 30,
  /** Variance of the Laplacian on the face, normalised to 256 px wide grayscale. */
  minSharpness: 40,
  /** Mean luma of the face in [0, 1]. */
  minBrightness: 0.22,
} as const;

// MediaPipe Face Mesh landmark indices.
export const LM = {
  rightEyeOuter: 33, // subject's right eye, image left
  leftEyeOuter: 263,
  rightCheek: 234, // face oval, image left
  leftCheek: 454,
  forehead: 10,
  chin: 152,
  noseTip: 1,
} as const;

export function faceBoxFromLandmarks(landmarks: readonly Landmark[]): FaceBox {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of landmarks) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  minX = clamp01(minX);
  minY = clamp01(minY);
  maxX = clamp01(maxX);
  maxY = clamp01(maxY);
  return { x: minX, y: minY, w: Math.max(0, maxX - minX), h: Math.max(0, maxY - minY) };
}

/**
 * Head pose from three landmark axes, in pixel space so non-square images are handled:
 *   roll  = angle of the eye line in the image plane
 *   yaw   = depth difference across the cheeks (face-oval extremes) vs their horizontal distance
 *   pitch = depth difference forehead→chin vs their vertical distance
 * MediaPipe z shares the x scale (image width), so X = x·W, Y = y·H, Z = z·W.
 */
export function headPose(landmarks: readonly Landmark[], width: number, height: number): HeadPose {
  const P = (i: number) => {
    const p = landmarks[i];
    if (!p) throw new RangeError(`landmark ${i} missing`);
    return { X: p.x * width, Y: p.y * height, Z: p.z * width };
  };
  const eR = P(LM.rightEyeOuter);
  const eL = P(LM.leftEyeOuter);
  const cR = P(LM.rightCheek);
  const cL = P(LM.leftCheek);
  const top = P(LM.forehead);
  const bottom = P(LM.chin);

  const roll = deg(Math.atan2(eL.Y - eR.Y, eL.X - eR.X));
  const yaw = deg(Math.atan2(cL.Z - cR.Z, Math.hypot(cL.X - cR.X, cL.Y - cR.Y)));
  const pitch = deg(Math.atan2(bottom.Z - top.Z, Math.hypot(bottom.X - top.X, bottom.Y - top.Y)));
  return { yaw: round1(yaw), pitch: round1(pitch), roll: round1(roll) };
}

/** Variance of the 4-neighbour Laplacian over a grayscale image (values 0..255). */
export function laplacianVariance(
  gray: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
): number {
  if (w < 3 || h < 3) return 0;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      const v = gray[i - w]! + gray[i + w]! + gray[i - 1]! + gray[i + 1]! - 4 * gray[i]!;
      sum += v;
      sumSq += v * v;
      n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/** Mean luma in [0, 1] of a grayscale image (values 0..255). */
export function meanLuma(gray: Uint8Array | Uint8ClampedArray): number {
  if (gray.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i]!;
  return sum / gray.length / 255;
}

/** RGBA → grayscale (Rec. 601 luma), 0..255. */
export function rgbaToGray(rgba: Uint8Array | Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    out[j] = (rgba[i]! * 299 + rgba[i + 1]! * 587 + rgba[i + 2]! * 114 + 500) / 1000;
  }
  return out;
}

export interface QualityInput {
  /** One landmark array per detected face. */
  faces: readonly (readonly Landmark[])[];
  width: number;
  height: number;
  /** Sharpness (Laplacian variance) of the primary face; omit when there is no face. */
  sharpness?: number;
  /** Mean luma of the primary face in [0, 1]; omit when there is no face. */
  brightness?: number;
}

export interface QualityReport {
  ok: boolean;
  /** First (most actionable) failure, or null. */
  reason: RejectReason | null;
  /** Every failing rule, most actionable first. */
  reasons: RejectReason[];
  faceCount: number;
  faceBox: FaceBox | null;
  pose: HeadPose | null;
  sharpness: number | null;
  brightness: number | null;
}

export function assessQuality(input: QualityInput): QualityReport {
  const { faces, width, height } = input;
  const reasons: RejectReason[] = [];
  const faceCount = faces.length;

  if (faceCount === 0) reasons.push("no_face");
  if (faceCount > 1) reasons.push("too_many_faces");

  const primary = faces[0];
  const faceBox = primary ? faceBoxFromLandmarks(primary) : null;
  const pose = primary ? headPose(primary, width, height) : null;
  const sharpness = input.sharpness ?? null;
  const brightness = input.brightness ?? null;

  if (faceCount === 1 && faceBox && pose) {
    if (faceBox.w < QUALITY_THRESHOLDS.minFaceWidth) reasons.push("face_too_small");
    const maxAngle = Math.max(Math.abs(pose.yaw), Math.abs(pose.pitch), Math.abs(pose.roll));
    if (maxAngle > QUALITY_THRESHOLDS.maxAngle) reasons.push("head_turned");
    if (brightness !== null && brightness < QUALITY_THRESHOLDS.minBrightness)
      reasons.push("too_dark");
    // A dark photo also reads as soft; only call it blurry when it is bright enough to judge.
    else if (sharpness !== null && sharpness < QUALITY_THRESHOLDS.minSharpness)
      reasons.push("too_blurry");
  }

  return {
    ok: reasons.length === 0,
    reason: reasons[0] ?? null,
    reasons,
    faceCount,
    faceBox,
    pose,
    sharpness: sharpness === null ? null : round1(sharpness),
    brightness: brightness === null ? null : Math.round(brightness * 1000) / 1000,
  };
}

function deg(rad: number) {
  return (rad * 180) / Math.PI;
}
function round1(n: number) {
  return Math.round(n * 10) / 10;
}
function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}
