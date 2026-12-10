/**
 * Face-shape signature for picking lookalikes: a few ratios in the canonical frame (eye distance
 * = 1). Eight numbers, not landmarks: they cannot be turned back into a face.
 */
import { apply } from "../rekha/math/similarity";
import type { Pt } from "../rekha/math/vec";
import {
  CHEEK_LEFT,
  CHEEK_RIGHT,
  CHIN,
  FOREHEAD,
  MESH_COUNT,
  NOSE_TIP,
} from "../rekha/landmarks/indices";
import { canonicalTransform, pixelLandmarks } from "../rekha/landmarks/normalise";

export const SHAPE_LENGTH = 8;

/** Landmarks in the canonical frame (468 mesh points). */
export function canonicalMesh(landmarks: Float32Array, width: number, height: number): Pt[] {
  const px = pixelLandmarks(landmarks, width, height);
  const t = canonicalTransform(px);
  return px.slice(0, MESH_COUNT).map((p) => apply(t, p));
}

const round = (v: number) => Math.round(v * 1000) / 1000;
const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function shapeSignature(canon: readonly Pt[]): number[] {
  const p = (i: number) => canon[i]!;
  const faceW = dist(p(CHEEK_RIGHT), p(CHEEK_LEFT));
  const faceH = dist(p(FOREHEAD), p(CHIN));
  const jawW = dist(p(172), p(397));
  const mouthW = dist(p(61), p(291));
  const noseW = dist(p(129), p(358));
  const noseLen = dist(p(168), p(NOSE_TIP));
  const chinLen = dist(p(17), p(CHIN));
  const browH = (dist(p(105), p(159)) + dist(p(334), p(386))) / 2;
  return [faceW, faceH, jawW / faceW, mouthW, noseW, noseLen, chinLen, browH].map(round);
}

export function shapeDistance(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) s += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(s);
}

/** Average of canonical meshes (mean face v1), in the mean-face.v0.json format. */
export function meanFace(meshes: readonly (readonly Pt[])[], version = "v1") {
  if (!meshes.length) throw new RangeError("no faces");
  const n = meshes[0]!.length;
  const points: Pt[] = [];
  for (let i = 0; i < n; i++) {
    let x = 0;
    let y = 0;
    for (const m of meshes) {
      x += m[i]![0];
      y += m[i]![1];
    }
    points.push([r5(x / meshes.length), r5(y / meshes.length)]);
  }
  return {
    version,
    source: `Mean of ${meshes.length} consented likeness-study faces in the canonical frame (eye-corner midpoint origin, inter-ocular distance 1, eyes level).`,
    count: n,
    points,
  };
}
