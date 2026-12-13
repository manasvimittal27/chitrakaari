/**
 * sRGB <-> CIELAB (D65, 2°). Pure functions, used for the on-device skin tone and colour chips.
 * Lab is perceptual: a change of L by 1 looks the same in light and deep tones, which is why skin
 * tone steps are taken in L rather than in RGB.
 */
export interface Lab {
  L: number;
  a: number;
  b: number;
}

const WHITE = { x: 0.95047, y: 1, z: 1.08883 };
const E = 216 / 24389;
const K = 24389 / 27;

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number) => {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, c)) * 255);
};
const f = (t: number) => (t > E ? Math.cbrt(t) : (K * t + 16) / 116);
const fInv = (t: number) => (t ** 3 > E ? t ** 3 : (116 * t - 16) / K);

export function rgbToLab(r: number, g: number, b: number): Lab {
  const R = toLinear(r);
  const G = toLinear(g);
  const B = toLinear(b);
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / WHITE.x;
  const y = (0.2126729 * R + 0.7151522 * G + 0.072175 * B) / WHITE.y;
  const z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / WHITE.z;
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

export function labToRgb({ L, a, b }: Lab): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const x = fInv(fx) * WHITE.x;
  const y = (L > K * E ? fy ** 3 : L / K) * WHITE.y;
  const z = fInv(fz) * WHITE.z;
  return [
    fromLinear(3.2404542 * x - 1.5371385 * y - 0.4985314 * z),
    fromLinear(-0.969266 * x + 1.8760108 * y + 0.041556 * z),
    fromLinear(0.0556434 * x - 0.2040259 * y + 1.0572252 * z),
  ];
}

export const rgbToHex = ([r, g, b]: readonly [number, number, number]) =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const labToHex = (lab: Lab) => rgbToHex(labToRgb(lab));
export const hexToLab = (hex: string) => rgbToLab(...hexToRgb(hex));
