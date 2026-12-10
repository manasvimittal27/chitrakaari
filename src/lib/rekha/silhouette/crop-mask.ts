/**
 * Cuts the Phase 1 category mask (whole photo, <= 512 px) down to the person's 4:5 crop and turns
 * class groups into soft 0..1 fields for contour tracing. A soft field (binary then box-blurred)
 * gives smooth sub-pixel contours instead of stair steps when the ~300 px mask is drawn at 2048 px.
 */
import type { Similarity } from "../math/similarity";
import type { Pt } from "../math/vec";
import type { CropRect } from "../landmarks/normalise";

export interface MaskLike {
  width: number;
  height: number;
  data: Uint8Array;
}

/** MediaPipe selfie_multiclass classes (same as intake/mask.ts). */
export const MaskClass = {
  background: 0,
  hair: 1,
  bodySkin: 2,
  faceSkin: 3,
  clothes: 4,
  others: 5,
} as const;

export const PAD = 3;

export interface CroppedMask {
  /** Field grid size (crop + padding). */
  w: number;
  h: number;
  /** Class per grid cell; -1 in the outer padding ring. */
  cls: Int8Array;
  /** Field coords -> output px */
  toOut: (p: Pt) => Pt;
}

export function cropMask(
  mask: MaskLike,
  crop: CropRect,
  imageW: number,
  imageToOut: Similarity,
): CroppedMask {
  const mx0 = Math.max(0, Math.floor(crop.x * mask.width));
  const my0 = Math.max(0, Math.floor(crop.y * mask.height));
  const mx1 = Math.min(mask.width, Math.ceil((crop.x + crop.w) * mask.width));
  const my1 = Math.min(mask.height, Math.ceil((crop.y + crop.h) * mask.height));
  const cw = Math.max(1, mx1 - mx0);
  const ch = Math.max(1, my1 - my0);
  const w = cw + PAD * 2;
  const h = ch + PAD * 2;
  const cls = new Int8Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Outer ring stays -1 (never inside any class) so every contour closes. The two rings inside
      // it repeat the edge pixels, pushing contours that touch the frame just outside the picture.
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
      const sx = Math.min(cw - 1, Math.max(0, x - PAD));
      const sy = Math.min(ch - 1, Math.max(0, y - PAD));
      cls[y * w + x] = mask.data[(my0 + sy) * mask.width + (mx0 + sx)]!;
    }
  }
  const imgPerMask = imageW / mask.width;
  const toOut = (p: Pt): Pt => {
    const ix = (mx0 + p[0] - PAD + 0.5) * imgPerMask;
    const iy = (my0 + p[1] - PAD + 0.5) * imgPerMask;
    return [
      imageToOut.a * ix - imageToOut.b * iy + imageToOut.tx,
      imageToOut.b * ix + imageToOut.a * iy + imageToOut.ty,
    ];
  };
  return { w, h, cls, toOut };
}

/** 1 where the cell's class is in `classes`, else 0, then two 3x3 box blurs. */
export function softField(m: CroppedMask, classes: readonly number[]): Float32Array {
  const { w, h, cls } = m;
  let a = new Float32Array(w * h);
  for (let i = 0; i < cls.length; i++) a[i] = classes.includes(cls[i]!) ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const r = (y + dy) * w;
          s += a[r + x - 1]! + a[r + x]! + a[r + x + 1]!;
        }
        b[y * w + x] = s / 9;
      }
    }
    a = b;
  }
  return a;
}
