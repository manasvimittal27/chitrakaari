/**
 * Step 1: Normalise. Landmarks go from MediaPipe's normalised image coordinates to pixels, then to
 * a canonical face frame (eye midpoint at the origin, eyes level, inter-ocular distance 1).
 * Caricature and feature fitting happen in that frame; the result is mapped back to the output
 * (the 2048 x 2560 version of the crop the person framed), so the drawing keeps their head tilt
 * and stays aligned with the hair and clothes from the mask.
 */
import { compose, invert, type Similarity } from "../math/similarity";
import type { Pt } from "../math/vec";
import { LANDMARK_COUNT, LEFT_EYE, RIGHT_EYE } from "./indices";

export const OUT_W = 2048;
export const OUT_H = 2560;

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function pixelLandmarks(landmarks: Float32Array, imageW: number, imageH: number): Pt[] {
  if (landmarks.length < LANDMARK_COUNT * 3) {
    throw new RangeError(`expected ${LANDMARK_COUNT} landmarks, got ${landmarks.length / 3}`);
  }
  const out: Pt[] = [];
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    out.push([landmarks[i * 3]! * imageW, landmarks[i * 3 + 1]! * imageH]);
  }
  return out;
}

const midOf = (pts: readonly Pt[], a: number, b: number): Pt => [
  (pts[a]![0] + pts[b]![0]) / 2,
  (pts[a]![1] + pts[b]![1]) / 2,
];

/** Eye centres from the eye corners (also defined for the mean face, which has no irises). */
export function eyeCentres(pts: readonly Pt[]): { right: Pt; left: Pt } {
  return {
    right: midOf(pts, RIGHT_EYE.outer, RIGHT_EYE.inner),
    left: midOf(pts, LEFT_EYE.outer, LEFT_EYE.inner),
  };
}

/** Image px -> canonical frame. */
export function canonicalTransform(pts: readonly Pt[]): Similarity {
  const { right, left } = eyeCentres(pts);
  const dx = left[0] - right[0];
  const dy = left[1] - right[1];
  const iod2 = dx * dx + dy * dy;
  if (iod2 < 1e-6) throw new RangeError("eyes coincide");
  // Map vector (dx, dy) to (1, 0): a + ib = 1 / (dx + i dy)
  const a = dx / iod2;
  const b = -dy / iod2;
  const ox = (right[0] + left[0]) / 2;
  const oy = (right[1] + left[1]) / 2;
  return { a, b, tx: -(a * ox - b * oy), ty: -(b * ox + a * oy) };
}

/** Image px -> output px (2048 x 2560) for a normalised 4:5 crop. */
export function cropTransform(crop: CropRect, imageW: number, imageH: number): Similarity {
  const s = OUT_W / (crop.w * imageW);
  return { a: s, b: 0, tx: -crop.x * imageW * s, ty: -crop.y * imageH * s };
}

export interface FaceFrame {
  /** image px -> canonical */
  toCanon: Similarity;
  /** canonical -> output px */
  canonToOut: Similarity;
  /** image px -> output px */
  imageToOut: Similarity;
  /** output px per canonical unit (= inter-ocular distance in output px) */
  unit: number;
}

export function faceFrame(
  pts: readonly Pt[],
  crop: CropRect,
  imageW: number,
  imageH: number,
): FaceFrame {
  const toCanon = canonicalTransform(pts);
  const imageToOut = cropTransform(crop, imageW, imageH);
  const canonToOut = compose(imageToOut, invert(toCanon));
  return { toCanon, canonToOut, imageToOut, unit: Math.hypot(canonToOut.a, canonToOut.b) };
}
