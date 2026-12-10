import { describe, expect, it } from "vitest";

import {
  hasJpegMetadata,
  listJpegSegments,
  orientationTransform,
  orientedSize,
  readExifOrientation,
  readJpegSize,
  stripJpegMetadata,
} from "@/lib/rekha/intake/jpeg";

import { buildJpeg } from "../fixtures/intake/jpeg";

const contains = (hay: Uint8Array, needle: string) =>
  Buffer.from(hay).includes(Buffer.from(needle, "latin1"));

describe("EXIF removal", () => {
  const jpeg = buildJpeg({ orientation: 6 });

  it("fixture really carries EXIF, GPS, XMP, ICC and a comment", () => {
    expect(hasJpegMetadata(jpeg)).toBe(true);
    expect(contains(jpeg, "Exif")).toBe(true);
    expect(contains(jpeg, "ICC_PROFILE")).toBe(true);
    expect(contains(jpeg, "12.97N")).toBe(true);
  });

  it("strips APP1-APP15 and COM, keeps JFIF, tables, frame and image data intact", () => {
    const out = stripJpegMetadata(jpeg);
    expect(hasJpegMetadata(out)).toBe(false);
    for (const marker of ["Exif", "xap/1.0", "ICC_PROFILE", "12.97N"]) {
      expect(contains(out, marker)).toBe(false);
    }
    expect(listJpegSegments(out).map((s) => s.marker)).toEqual([0xe0, 0xdb, 0xc0]);
    expect(readJpegSize(out)).toEqual({ width: 100, height: 50 });
    // Scan data and EOI are byte-identical.
    expect(Buffer.from(out.subarray(-14))).toEqual(Buffer.from(jpeg.subarray(-14)));
    expect(readExifOrientation(out)).toBe(1);
  });

  it("is a no-op on a clean JPEG", () => {
    const clean = stripJpegMetadata(jpeg);
    expect(stripJpegMetadata(clean)).toBe(clean);
  });

  it("rejects non-JPEG input", () => {
    expect(() => stripJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow();
  });
});

describe("EXIF orientation", () => {
  it.each([1, 3, 6, 8])("reads orientation %i", (o) => {
    expect(readExifOrientation(buildJpeg({ orientation: o }))).toBe(o);
  });

  it("reads orientation from just the first bytes of a file", () => {
    const head = buildJpeg({ orientation: 6 }).subarray(0, 120);
    expect(readExifOrientation(head)).toBe(6);
  });

  it("swaps dimensions for 5-8", () => {
    expect(orientedSize(6, 4000, 3000)).toEqual({ width: 3000, height: 4000 });
    expect(orientedSize(3, 4000, 3000)).toEqual({ width: 4000, height: 3000 });
  });

  // Apply the canvas matrix to the raw image's corners: they must land on the output's corners.
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "orientation %i maps the image inside the output canvas",
    (o) => {
      const w = 40;
      const h = 30;
      const [a, b, c, d, e, f] = orientationTransform(o, w, h);
      const out = orientedSize(o, w, h);
      const map = ([x, y]: [number, number]) => [a * x + c * y + e, b * x + d * y + f];
      const corners = (
        [
          [0, 0],
          [w, 0],
          [0, h],
          [w, h],
        ] as [number, number][]
      ).map(map);
      const xs = corners.map((p) => p[0]!);
      const ys = corners.map((p) => p[1]!);
      expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, out.width]);
      expect([Math.min(...ys), Math.max(...ys)]).toEqual([0, out.height]);
    },
  );

  it("orientation 6 (phone held upright) puts the raw top-left at the output top-right", () => {
    const [a, b, c, d, e, f] = orientationTransform(6, 40, 30);
    expect([a * 0 + c * 0 + e, b * 0 + d * 0 + f]).toEqual([30, 0]);
  });
});
