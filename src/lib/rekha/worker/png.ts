/** PNG encoding in a worker via OffscreenCanvas (no image library needed). */
export async function rgbaToPng(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  ctx.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  return canvas.convertToBlob({ type: "image/png" });
}

/** Transparent line layer: kit line colour with the anti-aliased coverage as alpha. */
export function lineLayerRgba(alpha: Uint8Array, hex: string): Uint8ClampedArray {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const out = new Uint8ClampedArray(alpha.length * 4);
  for (let i = 0, o = 0; i < alpha.length; i++, o += 4) {
    const a = alpha[i]!;
    if (!a) continue;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = a;
  }
  return out;
}

/** Grayscale (0..255 luma) of a normalised crop of the photo, at w x h. */
export async function grayCrop(
  photo: Blob,
  crop: { x: number; y: number; w: number; h: number },
  w: number,
  h: number,
) {
  const bmp = await createImageBitmap(photo);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2d canvas unavailable");
  ctx.drawImage(
    bmp,
    crop.x * bmp.width,
    crop.y * bmp.height,
    crop.w * bmp.width,
    crop.h * bmp.height,
    0,
    0,
    w,
    h,
  );
  bmp.close();
  const px = ctx.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let i = 0, o = 0; i < data.length; i++, o += 4) {
    data[i] = Math.round(0.299 * px[o]! + 0.587 * px[o + 1]! + 0.114 * px[o + 2]!);
  }
  return { width: w, height: h, data };
}
