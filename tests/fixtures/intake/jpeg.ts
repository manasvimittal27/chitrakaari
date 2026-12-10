/**
 * Builds small synthetic JPEG byte streams with metadata segments, so EXIF stripping and
 * orientation parsing can be tested without binary fixtures.
 */
function seg(marker: number, payload: number[]): number[] {
  const len = payload.length + 2;
  return [0xff, marker, (len >> 8) & 0xff, len & 0xff, ...payload];
}

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16le = (n: number) => [n & 0xff, (n >> 8) & 0xff];
const u32le = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff];

/** EXIF APP1 (little-endian TIFF) with IFD0: Orientation + a GPS IFD pointer and a GPS latitude. */
export function exifApp1(orientation: number): number[] {
  const tiff: number[] = [];
  tiff.push(...ascii("II"), ...u16le(42), ...u32le(8));
  // IFD0 at offset 8: 2 entries
  tiff.push(...u16le(2));
  tiff.push(...u16le(0x0112), ...u16le(3), ...u32le(1), ...u16le(orientation), 0, 0); // Orientation
  tiff.push(...u16le(0x8825), ...u16le(4), ...u32le(1), ...u32le(38)); // GPS IFD pointer
  tiff.push(...u32le(0)); // next IFD
  // GPS IFD at offset 38: 1 entry, GPSLatitudeRef = "N"
  tiff.push(...u16le(1));
  tiff.push(...u16le(0x0001), ...u16le(2), ...u32le(2), ...ascii("N"), 0, 0, 0);
  tiff.push(...u32le(0));
  return seg(0xe1, [...ascii("Exif"), 0, 0, ...tiff]);
}

export function buildJpeg({
  orientation = 6,
  width = 100,
  height = 50,
  withXmp = true,
  withIcc = true,
  withComment = true,
}: {
  orientation?: number;
  width?: number;
  height?: number;
  withXmp?: boolean;
  withIcc?: boolean;
  withComment?: boolean;
} = {}): Uint8Array {
  const bytes: number[] = [0xff, 0xd8];
  bytes.push(...seg(0xe0, [...ascii("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])); // APP0 stays
  bytes.push(...exifApp1(orientation));
  if (withXmp)
    bytes.push(...seg(0xe1, [...ascii("http://ns.adobe.com/xap/1.0/"), 0, ...ascii("<x/>")]));
  if (withIcc) bytes.push(...seg(0xe2, [...ascii("ICC_PROFILE"), 0, 1, 1, 0, 0, 0, 0]));
  if (withComment) bytes.push(...seg(0xfe, ascii("shot at 12.97N 77.59E")));
  bytes.push(...seg(0xdb, new Array(65).fill(1))); // DQT
  bytes.push(
    ...seg(0xc0, [
      8,
      (height >> 8) & 0xff,
      height & 0xff,
      (width >> 8) & 0xff,
      width & 0xff,
      1,
      1,
      0x11,
      0,
    ]),
  ); // SOF0
  bytes.push(...seg(0xda, [1, 1, 0, 0, 0x3f, 0])); // SOS header
  bytes.push(0x12, 0x34, 0x56, 0xff, 0x00, 0x78); // entropy-coded data (with a stuffed 0xFF00)
  bytes.push(0xff, 0xd9);
  return new Uint8Array(bytes);
}
