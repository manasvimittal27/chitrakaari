import type { FaceBox } from "./quality";

export const MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const MAX_LONG_SIDE = 1600;
/** The segmentation mask is stored at this long side (the model itself runs at 256x256). */
export const MASK_LONG_SIDE = 512;
/** Portrait crop aspect, width / height. */
export const CROP_ASPECT = 4 / 5;

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
/** For <input accept>. HEIC files often arrive with an empty or generic type, so list extensions too. */
export const ACCEPT_ATTRIBUTE =
  ".jpg,.jpeg,.png,.webp,.heic,.heif,image/jpeg,image/png,image/webp,image/heic,image/heif";

/** Size that fits `maxLongSide` on the longest side, keeping aspect. Never upscales. */
export function fitWithin(width: number, height: number, maxLongSide = MAX_LONG_SIDE) {
  const long = Math.max(width, height);
  if (long <= maxLongSide) return { width, height, scale: 1 };
  const scale = maxLongSide / long;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}

export type SniffedType = "jpeg" | "png" | "webp" | "heic" | "unknown";

/** Identify the file from its first bytes (file.type is unreliable for HEIC). */
export function sniffImageType(head: Uint8Array): SniffedType {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (
    head.length >= 8 &&
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47
  )
    return "png";
  if (head.length >= 12 && ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WEBP")
    return "webp";
  if (head.length >= 12 && ascii(head, 4, 8) === "ftyp") {
    const brand = ascii(head, 8, 12);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(brand))
      return "heic";
  }
  return "unknown";
}

function ascii(b: Uint8Array, start: number, end: number) {
  return String.fromCharCode(...b.subarray(start, end));
}

/** Crop rectangle in normalized image coordinates. */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A 4:5 crop centred on the face, with the face taking about 45% of the crop height, clamped
 * inside the image. Coordinates are normalized to image width/height.
 */
export function initialCrop(imageW: number, imageH: number, face: FaceBox | null): CropRect {
  const aspect = CROP_ASPECT;
  // Largest 4:5 rect that fits the image, in pixels.
  const maxH = Math.min(imageH, imageW / aspect);
  let hPx = maxH;
  let cxPx = imageW / 2;
  let cyPx = imageH / 2;
  if (face) {
    const faceHPx = face.h * imageH;
    hPx = Math.min(maxH, Math.max(faceHPx / 0.45, Math.min(maxH, 64)));
    cxPx = (face.x + face.w / 2) * imageW;
    // Sit the face slightly above centre, like a portrait.
    cyPx = (face.y + face.h / 2) * imageH + hPx * 0.06;
  }
  const wPx = hPx * aspect;
  const x = clamp(cxPx - wPx / 2, 0, imageW - wPx);
  const y = clamp(cyPx - hPx / 2, 0, imageH - hPx);
  return { x: x / imageW, y: y / imageH, w: wPx / imageW, h: hPx / imageH };
}

/** Keep a crop 4:5, at least `minPx` tall, and fully inside the image. */
export function clampCrop(crop: CropRect, imageW: number, imageH: number, minPx = 64): CropRect {
  const maxH = Math.min(imageH, imageW / CROP_ASPECT);
  const hPx = clamp(crop.h * imageH, Math.min(minPx, maxH), maxH);
  const wPx = hPx * CROP_ASPECT;
  const x = clamp(crop.x * imageW, 0, imageW - wPx);
  const y = clamp(crop.y * imageH, 0, imageH - hPx);
  return { x: x / imageW, y: y / imageH, w: wPx / imageW, h: hPx / imageH };
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}
