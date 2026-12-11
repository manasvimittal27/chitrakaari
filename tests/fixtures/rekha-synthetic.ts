/**
 * Synthetic portrait for Rekha tests: landmarks built from the mean face with a few deliberate
 * shape differences, and a hand-made category mask (hair, face with ears, neck, clothes).
 * No real person, no photo.
 */
import {
  CHIN,
  FACE_OVAL,
  LEFT_EYE,
  LIPS_INNER_LOWER,
  LIPS_INNER_UPPER,
  RIGHT_EYE,
} from "@/lib/rekha/landmarks/indices";
import { MEAN_FACE } from "@/lib/rekha/landmarks/mean-face";
import { pointInRing } from "@/lib/rekha/math/polygon";
import type { Pt } from "@/lib/rekha/math/vec";
import { defaultKit } from "@/lib/rekha/kits";
import type { RekhaInput } from "@/lib/rekha/engine";

const classicKit = defaultKit();

export const IMAGE_W = 1200;
export const IMAGE_H = 1500;
export const MASK_W = 410;
export const MASK_H = 512;
const IOD = 180;
const ROLL = (4 * Math.PI) / 180;
const EYE_MID: Pt = [600, 640];

export interface SyntheticOptions {
  /** Open the mouth by this many canonical units. */
  mouthOpen?: number;
  /** Extra shape: widen the jaw (canonical units). */
  jaw?: number;
}

export function syntheticCanon({ mouthOpen = 0, jaw = 0.06 }: SyntheticOptions = {}): Pt[] {
  const pts: Pt[] = MEAN_FACE.map((p) => [p[0], p[1]] as Pt);
  // A face that differs from the mean: wider jaw, slightly longer nose, fuller lips.
  for (const i of FACE_OVAL) if (pts[i]![1] > 0.3) pts[i] = [pts[i]![0] * (1 + jaw), pts[i]![1]];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (p[1] > 0.6 && p[1] < 1.1 && Math.abs(p[0]) < 0.35) pts[i] = [p[0], p[1] + 0.03];
  }
  if (mouthOpen > 0) {
    for (const i of LIPS_INNER_LOWER.slice(1, -1)) pts[i] = [pts[i]![0], pts[i]![1] + mouthOpen];
    for (const i of LIPS_INNER_UPPER.slice(1, -1))
      pts[i] = [pts[i]![0], pts[i]![1] - mouthOpen * 0.2];
  }
  // Irises: centre between the eye corners, ring at 0.105 IOD.
  for (const eye of [RIGHT_EYE, LEFT_EYE]) {
    const c: Pt = [
      (pts[eye.outer]![0] + pts[eye.inner]![0]) / 2,
      (pts[eye.outer]![1] + pts[eye.inner]![1]) / 2 + 0.01,
    ];
    pts[eye.irisCenter] = c;
    const r = 0.105;
    const ring: Pt[] = [
      [c[0] + r, c[1]],
      [c[0], c[1] - r],
      [c[0] - r, c[1]],
      [c[0], c[1] + r],
    ];
    eye.irisRing.forEach((idx, k) => (pts[idx] = ring[k]!));
  }
  return pts;
}

export function canonToImage(p: Pt): Pt {
  const c = Math.cos(ROLL) * IOD;
  const s = Math.sin(ROLL) * IOD;
  return [c * p[0] - s * p[1] + EYE_MID[0], s * p[0] + c * p[1] + EYE_MID[1]];
}

export function syntheticLandmarks(opts?: SyntheticOptions): Float32Array {
  const out = new Float32Array(478 * 3);
  syntheticCanon(opts).forEach((p, i) => {
    const q = canonToImage(p);
    out[i * 3] = q[0] / IMAGE_W;
    out[i * 3 + 1] = q[1] / IMAGE_H;
    out[i * 3 + 2] = 0;
  });
  return out;
}

export function syntheticMask(opts?: SyntheticOptions): {
  width: number;
  height: number;
  data: Uint8Array;
} {
  const canon = syntheticCanon(opts);
  const k = MASK_W / IMAGE_W;
  const toMask = (p: Pt): Pt => {
    const q = canonToImage(p);
    return [q[0] * k, q[1] * k];
  };
  const oval = FACE_OVAL.map((i) => toMask(canon[i]!));
  // Slightly larger face for the mask (skin reaches up under the hair).
  const chin = toMask(canon[CHIN]!);
  const centre = toMask([0, 0.4]);
  const hairC = toMask([0, -0.35]);
  const data = new Uint8Array(MASK_W * MASK_H);
  const iodM = IOD * k;
  const hairline = toMask([0, -0.62])[1];
  for (let y = 0; y < MASK_H; y++) {
    for (let x = 0; x < MASK_W; x++) {
      const p: Pt = [x + 0.5, y + 0.5];
      let c = 0;
      // clothes: everything below the shoulders line, widening downwards
      const shoulderY = chin[1] + 0.9 * iodM;
      if (y > shoulderY && Math.abs(x - centre[0]) < 1.6 * iodM + (y - shoulderY) * 0.9) c = 4;
      // neck
      if (y > centre[1] && y <= shoulderY + 0.15 * iodM && Math.abs(x - chin[0]) < 0.62 * iodM)
        c = 2;
      // hair: big ellipse around the top of the head
      const hx = (x - hairC[0]) / (1.55 * iodM);
      const hy = (y - hairC[1]) / (1.55 * iodM);
      if (hx * hx + hy * hy < 1 && y < centre[1]) c = 1;
      // face (below the hairline) + ears
      if (pointInRing(p, oval) && y > hairline) c = 3;
      for (const side of [-1, 1]) {
        const e = toMask([side * 1.45, 0.45]);
        const ex = (x - e[0]) / (0.16 * iodM);
        const ey = (y - e[1]) / (0.34 * iodM);
        if (ex * ex + ey * ey < 1) c = 3;
      }
      data[y * MASK_W + x] = c;
    }
  }
  return { width: MASK_W, height: MASK_H, data };
}

/** 4:5 crop around the face, normalised to the image. */
export function syntheticCrop() {
  const h = 1150;
  const w = (h * 4) / 5;
  const cx = EYE_MID[0];
  const cy = EYE_MID[1] + 0.45 * IOD;
  return { x: (cx - w / 2) / IMAGE_W, y: (cy - h / 2) / IMAGE_H, w: w / IMAGE_W, h: h / IMAGE_H };
}

/** Striped "fabric" in the lower part of the crop for the detail layer. */
export function syntheticGray(width = 256, height = 320) {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data[y * width + x] = y > height * 0.7 && Math.floor((x + y * 0.3) / 9) % 3 === 0 ? 60 : 200;
    }
  }
  return { width, height, data };
}

export function syntheticInput(
  opts: SyntheticOptions & { caricature?: number; detail?: number } = {},
): RekhaInput {
  return {
    landmarks: syntheticLandmarks(opts),
    image: { width: IMAGE_W, height: IMAGE_H },
    mask: syntheticMask(opts),
    crop: syntheticCrop(),
    kit: classicKit,
    persona: null,
    options: { caricature: opts.caricature ?? 1.15, detail: opts.detail ?? 0 },
    seed: 12345,
    gray: syntheticGray(),
  };
}
