/**
 * Minimal JPEG segment tools. The intake pipeline re-rasters every photo through a canvas (which
 * already drops all metadata); these helpers make that guarantee explicit and testable:
 *   - readExifOrientation: for the fallback when a browser ignores EXIF orientation
 *   - stripJpegMetadata: removes APP1..APP15 (EXIF, XMP, ICC, MPF...) and COM segments
 *   - listJpegSegments: used by tests and the privacy check
 */

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;

export interface JpegSegment {
  marker: number;
  offset: number;
  /** Total bytes including the 2-byte marker and 2-byte length. */
  size: number;
}

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === SOI && bytes[2] === 0xff;
}

/**
 * Header segments up to (not including) start-of-scan.
 * With `partial`, a buffer holding only the start of a file is accepted: parsing stops at the
 * first segment that runs past the end instead of throwing.
 */
export function listJpegSegments(bytes: Uint8Array, { partial = false } = {}): JpegSegment[] {
  if (!isJpeg(bytes)) throw new Error("not a JPEG");
  const segments: JpegSegment[] = [];
  let o = 2;
  while (o + 4 <= bytes.length) {
    if (bytes[o] !== 0xff) throw new Error(`bad JPEG marker at ${o}`);
    const marker = bytes[o + 1]!;
    if (marker === 0xff) {
      o++; // fill byte
      continue;
    }
    if (marker === SOS || marker === EOI) break;
    // Standalone markers (RSTn, TEM) carry no length.
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      o += 2;
      continue;
    }
    const len = (bytes[o + 2]! << 8) | bytes[o + 3]!;
    if (len < 2) throw new Error("bad JPEG segment length");
    if (o + 2 + len > bytes.length) {
      if (partial) break;
      throw new Error("truncated JPEG segment");
    }
    segments.push({ marker, offset: o, size: 2 + len });
    o += 2 + len;
  }
  return segments;
}

/** True for APP1..APP15 and COM: the segments that can carry EXIF, GPS, XMP, ICC or comments. */
export function isMetadataMarker(marker: number): boolean {
  return (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
}

export function hasJpegMetadata(bytes: Uint8Array): boolean {
  return listJpegSegments(bytes).some((s) => isMetadataMarker(s.marker));
}

export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  const segments = listJpegSegments(bytes);
  const drop = segments.filter((s) => isMetadataMarker(s.marker));
  if (drop.length === 0) return bytes;
  const dropped = drop.reduce((n, s) => n + s.size, 0);
  const out = new Uint8Array(bytes.length - dropped);
  let w = 0;
  let r = 0;
  for (const s of drop) {
    out.set(bytes.subarray(r, s.offset), w);
    w += s.offset - r;
    r = s.offset + s.size;
  }
  out.set(bytes.subarray(r), w);
  return out;
}

/** EXIF orientation (1..8), or 1 when absent or unreadable. */
export function readExifOrientation(bytes: Uint8Array): number {
  let segments: JpegSegment[];
  try {
    segments = listJpegSegments(bytes, { partial: true });
  } catch {
    return 1;
  }
  for (const s of segments) {
    if (s.marker !== 0xe1) continue;
    const start = s.offset + 4;
    // "Exif\0\0"
    if (
      bytes[start] !== 0x45 ||
      bytes[start + 1] !== 0x78 ||
      bytes[start + 2] !== 0x69 ||
      bytes[start + 3] !== 0x66
    )
      continue;
    const tiff = start + 6;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = view.getUint16(tiff) === 0x4949;
    const ifd0 = tiff + view.getUint32(tiff + 4, little);
    const count = view.getUint16(ifd0, little);
    for (let i = 0; i < count; i++) {
      const entry = ifd0 + 2 + i * 12;
      if (entry + 12 > s.offset + s.size) break;
      if (view.getUint16(entry, little) === 0x0112) {
        const v = view.getUint16(entry + 8, little);
        return v >= 1 && v <= 8 ? v : 1;
      }
    }
  }
  return 1;
}

/** Orientations 5-8 swap width and height. */
export function orientedSize(orientation: number, width: number, height: number) {
  return orientation >= 5 && orientation <= 8
    ? { width: height, height: width }
    : { width, height };
}

/**
 * Canvas transform (a, b, c, d, e, f) that draws a raw (unrotated) image of size w x h upright
 * into a canvas of orientedSize(). Used only when the browser did not apply EXIF orientation.
 */
export function orientationTransform(
  orientation: number,
  w: number,
  h: number,
): [number, number, number, number, number, number] {
  switch (orientation) {
    case 2:
      return [-1, 0, 0, 1, w, 0];
    case 3:
      return [-1, 0, 0, -1, w, h];
    case 4:
      return [1, 0, 0, -1, 0, h];
    case 5:
      return [0, 1, 1, 0, 0, 0];
    case 6:
      return [0, 1, -1, 0, h, 0];
    case 7:
      return [0, -1, -1, 0, h, w];
    case 8:
      return [0, -1, 1, 0, 0, w];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

/** Pixel size from the first start-of-frame segment, or null. */
export function readJpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  let segments: JpegSegment[];
  try {
    segments = listJpegSegments(bytes, { partial: true });
  } catch {
    return null;
  }
  for (const s of segments) {
    const m = s.marker;
    const isSof = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
    if (!isSof) continue;
    const o = s.offset + 5;
    return {
      height: (bytes[o]! << 8) | bytes[o + 1]!,
      width: (bytes[o + 2]! << 8) | bytes[o + 3]!,
    };
  }
  return null;
}
