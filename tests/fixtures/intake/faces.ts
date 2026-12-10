import type { Landmark } from "@/lib/rekha/intake/quality";
import { LM } from "@/lib/rekha/intake/quality";

/**
 * A synthetic frontal face: 478 landmarks on an ellipsoid with the key points used by the pose
 * maths in anatomically sensible places. Coordinates are in a square 1000x1000 image, so x, y and
 * z share one scale (as MediaPipe's do for a square image).
 */
export function frontalFace({ cx = 0.5, cy = 0.45, w = 0.3, h = 0.4 } = {}): Landmark[] {
  const pts: Landmark[] = [];
  for (let i = 0; i < 478; i++) {
    const a = (i / 478) * Math.PI * 2;
    pts.push({ x: cx + (Math.cos(a) * w) / 2.2, y: cy + (Math.sin(a) * h) / 2.2, z: -0.02 });
  }
  const set = (i: number, x: number, y: number, z: number) => (pts[i] = { x, y, z });
  set(LM.rightCheek, cx - w / 2, cy, 0.04);
  set(LM.leftCheek, cx + w / 2, cy, 0.04);
  set(LM.forehead, cx, cy - h / 2, 0.02);
  set(LM.chin, cx, cy + h / 2, 0.02);
  set(LM.rightEyeOuter, cx - w * 0.3, cy - h * 0.08, 0.01);
  set(LM.leftEyeOuter, cx + w * 0.3, cy - h * 0.08, 0.01);
  set(LM.noseTip, cx, cy + h * 0.05, -0.08);
  return pts;
}

/** Rotate a face about its centre: yaw about the vertical axis, pitch about horizontal, roll in-plane. */
export function rotateFace(
  face: Landmark[],
  { yaw = 0, pitch = 0, roll = 0 }: { yaw?: number; pitch?: number; roll?: number },
): Landmark[] {
  const r = (d: number) => (d * Math.PI) / 180;
  const cx = face.reduce((s, p) => s + p.x, 0) / face.length;
  const cy = face.reduce((s, p) => s + p.y, 0) / face.length;
  const cz = face.reduce((s, p) => s + p.z, 0) / face.length;
  return face.map((p) => {
    let x = p.x - cx;
    let y = p.y - cy;
    let z = p.z - cz;
    // yaw (around y): x' = x cos + z sin ... sign chosen so +yaw turns the face to image right
    [x, z] = [
      x * Math.cos(r(yaw)) - z * Math.sin(r(yaw)),
      x * Math.sin(r(yaw)) + z * Math.cos(r(yaw)),
    ];
    // pitch (around x)
    [y, z] = [
      y * Math.cos(r(pitch)) - z * Math.sin(r(pitch)),
      y * Math.sin(r(pitch)) + z * Math.cos(r(pitch)),
    ];
    // roll (around z)
    [x, y] = [
      x * Math.cos(r(roll)) - y * Math.sin(r(roll)),
      x * Math.sin(r(roll)) + y * Math.cos(r(roll)),
    ];
    return { x: x + cx, y: y + cy, z: z + cz };
  });
}

/** A deterministic pseudo-random texture (sharp detail), as grayscale 0..255. */
export function sharpTexture(w: number, h: number, seed = 7): Uint8Array {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = 60 + Math.round(rnd() * 140);
  return out;
}

/** Repeated 5x5 box blur. */
export function boxBlur(src: Uint8Array, w: number, h: number, passes = 3): Uint8Array {
  let a = src;
  for (let p = 0; p < passes; p++) {
    const b = new Uint8Array(a.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let sum = 0;
        let n = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < w && yy < h) {
              sum += a[yy * w + xx]!;
              n++;
            }
          }
        b[y * w + x] = Math.round(sum / n);
      }
    a = b;
  }
  return a;
}

export function darken(src: Uint8Array, factor: number): Uint8Array {
  return src.map((v) => Math.round(v * factor));
}
