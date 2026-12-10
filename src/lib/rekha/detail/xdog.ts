/**
 * Step 6: optional detail layer. XDoG (extended difference of Gaussians) on the grayscale crop,
 * kept only where the mask says clothes or accessories, thinned to one-pixel skeletons and traced
 * into short polylines. Pure TS; 512 x 640 is small enough for the worker.
 */
export function gaussianBlur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(r * 2 + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k[i + r] = v;
    sum += v;
  }
  for (let i = 0; i < k.length; i++) k[i] = k[i]! / sum;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++)
        s += src[y * w + Math.min(w - 1, Math.max(0, x + i))]! * k[i + r]!;
      tmp[y * w + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++)
        s += tmp[Math.min(h - 1, Math.max(0, y + i)) * w + x]! * k[i + r]!;
      out[y * w + x] = s;
    }
  }
  return out;
}

export interface XdogParams {
  sigma: number;
  k: number;
  tau: number;
  /** Edge threshold; lower = more edges. */
  epsilon: number;
}

/** Map the 0..1 detail slider to XDoG parameters (more detail = lower threshold). */
export function xdogParams(detail: number): XdogParams {
  return {
    sigma: 0.8,
    k: 1.6,
    tau: 0.98,
    epsilon: 0.035 - 0.025 * Math.min(1, Math.max(0, detail)),
  };
}

/** Binary edge map (1 = dark line) from 0..255 grayscale, only where `allowed` is set. */
export function xdogEdges(
  gray: Uint8Array,
  w: number,
  h: number,
  allowed: Uint8Array,
  p: XdogParams,
): Uint8Array {
  const f = new Float32Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = gray[i]! / 255;
  const g1 = gaussianBlur(f, w, h, p.sigma);
  const g2 = gaussianBlur(f, w, h, p.sigma * p.k);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) {
    if (!allowed[i]) continue;
    const d = g1[i]! - p.tau * g2[i]!;
    if (d < -p.epsilon) out[i] = 1;
  }
  return out;
}

/** Zhang-Suen thinning, in place. Deterministic two-subiteration scheme. */
export function thin(img: Uint8Array, w: number, h: number): Uint8Array {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : img[y * w + x]!);
  let changed = true;
  const del: number[] = [];
  while (changed) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      del.length = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!img[y * w + x]) continue;
          const p2 = at(x, y - 1),
            p3 = at(x + 1, y - 1),
            p4 = at(x + 1, y),
            p5 = at(x + 1, y + 1);
          const p6 = at(x, y + 1),
            p7 = at(x - 1, y + 1),
            p8 = at(x - 1, y),
            p9 = at(x - 1, y - 1);
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let a = 0;
          for (let i = 0; i < 8; i++) if (seq[i] === 0 && seq[i + 1] === 1) a++;
          if (a !== 1) continue;
          if (
            step === 0
              ? p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0
              : p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0
          )
            continue;
          del.push(y * w + x);
        }
      }
      for (const i of del) img[i] = 0;
      if (del.length) changed = true;
    }
  }
  return img;
}

const NB: [number, number][] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/** Trace a 1-px skeleton into polylines (grid coords). Endpoints first, then leftover loops. */
export function traceSkeleton(img: Uint8Array, w: number, h: number): [number, number][][] {
  const seen = new Uint8Array(w * h);
  const degree = (x: number, y: number) => {
    let d = 0;
    for (const [dx, dy] of NB) {
      const nx = x + dx,
        ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && img[ny * w + nx]) d++;
    }
    return d;
  };
  const lines: [number, number][][] = [];
  const walk = (sx: number, sy: number) => {
    const line: [number, number][] = [[sx, sy]];
    seen[sy * w + sx] = 1;
    let x = sx,
      y = sy;
    for (;;) {
      let moved = false;
      for (const [dx, dy] of NB) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const i = ny * w + nx;
        if (img[i] && !seen[i]) {
          seen[i] = 1;
          line.push([nx, ny]);
          x = nx;
          y = ny;
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
    return line;
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!img[i] || seen[i]) continue;
        if (pass === 0 && degree(x, y) !== 1) continue;
        const l = walk(x, y);
        if (l.length > 1) lines.push(l);
      }
    }
  }
  return lines;
}
