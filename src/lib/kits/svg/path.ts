/**
 * SVG path data -> cubic subpaths. Every segment kind (M L H V C S Q T A Z, absolute or relative)
 * is converted to cubic Beziers, so the rest of the pipeline handles exactly one curve type.
 *
 * Subpath.d = [x0, y0, c1x, c1y, c2x, c2y, x1, y1, ...]: a start point then 6 numbers per cubic.
 */
import { SvgError } from "./xml.ts";

export interface Subpath {
  closed: boolean;
  d: number[];
}

export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
export const IDENTITY_M: Matrix = [1, 0, 0, 1, 0, 0];

export function mul(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

const NUM = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const SEP = /[\s,]*/y;

/** transform="translate(..) rotate(..) scale(..) matrix(..) skewX(..) skewY(..)" */
export function parseTransform(src: string | undefined): Matrix {
  if (!src) return IDENTITY_M;
  let m: Matrix = IDENTITY_M;
  const re = /\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)\s*,?/gy;
  let pos = 0;
  for (let hit = re.exec(src); hit; hit = re.exec(src)) {
    pos = re.lastIndex;
    const v = (hit[2]!.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
    const need = (lo: number, hi: number) => {
      if (v.length < lo || v.length > hi) throw new SvgError(`bad ${hit[1]}() in transform`);
    };
    let t: Matrix;
    switch (hit[1]) {
      case "matrix":
        need(6, 6);
        t = v as Matrix;
        break;
      case "translate":
        need(1, 2);
        t = [1, 0, 0, 1, v[0]!, v[1] ?? 0];
        break;
      case "scale":
        need(1, 2);
        t = [v[0]!, 0, 0, v[1] ?? v[0]!, 0, 0];
        break;
      case "rotate": {
        need(1, 3);
        const r = (v[0]! * Math.PI) / 180;
        const [c, s] = [Math.cos(r), Math.sin(r)];
        t = [c, s, -s, c, 0, 0];
        if (v.length === 3) {
          const [cx, cy] = [v[1]!, v[2]!];
          t = mul(mul([1, 0, 0, 1, cx, cy], t), [1, 0, 0, 1, -cx, -cy]);
        }
        break;
      }
      case "skewX":
        need(1, 1);
        t = [1, 0, Math.tan((v[0]! * Math.PI) / 180), 1, 0, 0];
        break;
      default:
        need(1, 1);
        t = [1, Math.tan((v[0]! * Math.PI) / 180), 0, 1, 0, 0];
    }
    m = mul(m, t);
  }
  if (src.slice(pos).trim()) throw new SvgError(`cannot read transform "${src}"`);
  return m;
}

export function transformSubpaths(subs: Subpath[], m: Matrix): Subpath[] {
  if (m === IDENTITY_M) return subs;
  return subs.map((s) => {
    const d = s.d.slice();
    for (let k = 0; k < d.length; k += 2) {
      const x = d[k]!;
      const y = d[k + 1]!;
      d[k] = m[0] * x + m[2] * y + m[4];
      d[k + 1] = m[1] * x + m[3] * y + m[5];
    }
    return { closed: s.closed, d };
  });
}

export function parsePathData(src: string): Subpath[] {
  const out: Subpath[] = [];
  let i = 0;
  let cur: Subpath | null = null;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // reflection points for S and T
  let lastC: [number, number] | null = null;
  let lastQ: [number, number] | null = null;
  let cmd = "";

  const skip = () => {
    SEP.lastIndex = i;
    SEP.exec(src);
    i = SEP.lastIndex;
  };
  const num = (): number => {
    skip();
    NUM.lastIndex = i;
    const m = NUM.exec(src);
    if (!m) throw new SvgError(`path data: expected a number at ${i} in "${src.slice(i, i + 20)}"`);
    i = NUM.lastIndex;
    return Number(m[0]);
  };
  const flag = (): number => {
    skip();
    const c = src[i];
    if (c !== "0" && c !== "1") throw new SvgError("path data: bad arc flag");
    i++;
    return c === "1" ? 1 : 0;
  };
  const hasNum = () => {
    skip();
    return i < src.length && /[-+.\d]/.test(src[i]!);
  };
  const cubic = (c1x: number, c1y: number, c2x: number, c2y: number, ex: number, ey: number) => {
    if (!cur) throw new SvgError("path data: drawing before moveto");
    cur.d.push(c1x, c1y, c2x, c2y, ex, ey);
    x = ex;
    y = ey;
  };
  const line = (ex: number, ey: number) =>
    cubic(
      x + (ex - x) / 3,
      y + (ey - y) / 3,
      x + ((ex - x) * 2) / 3,
      y + ((ey - y) * 2) / 3,
      ex,
      ey,
    );

  for (;;) {
    skip();
    if (i >= src.length) break;
    const ch = src[i]!;
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) {
      cmd = ch;
      i++;
    } else if (!cmd || cmd === "z" || cmd === "Z") {
      throw new SvgError(`path data: unexpected "${ch}"`);
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case "M": {
        const nx = num() + ox;
        const ny = num() + oy;
        cur = { closed: false, d: [nx, ny] };
        out.push(cur);
        x = sx = nx;
        y = sy = ny;
        cmd = rel ? "l" : "L"; // implicit lineto for further pairs
        lastC = lastQ = null;
        continue;
      }
      case "L":
        line(num() + ox, num() + oy);
        lastC = lastQ = null;
        break;
      case "H":
        line(num() + ox, y);
        lastC = lastQ = null;
        break;
      case "V":
        line(x, num() + oy);
        lastC = lastQ = null;
        break;
      case "C": {
        const v = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy] as const;
        cubic(...v);
        lastC = [v[2], v[3]];
        lastQ = null;
        break;
      }
      case "S": {
        const c1: [number, number] = lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y];
        const v = [num() + ox, num() + oy, num() + ox, num() + oy] as const;
        cubic(c1[0], c1[1], ...v);
        lastC = [v[0], v[1]];
        lastQ = null;
        break;
      }
      case "Q":
      case "T": {
        let qx: number;
        let qy: number;
        if (cmd.toUpperCase() === "Q") {
          qx = num() + ox;
          qy = num() + oy;
        } else {
          [qx, qy] = lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y];
        }
        const ex = num() + ox;
        const ey = num() + oy;
        cubic(
          x + (2 / 3) * (qx - x),
          y + (2 / 3) * (qy - y),
          ex + (2 / 3) * (qx - ex),
          ey + (2 / 3) * (qy - ey),
          ex,
          ey,
        );
        lastQ = [qx, qy];
        lastC = null;
        break;
      }
      case "A": {
        const rx = num();
        const ry = num();
        const rot = num();
        const large = flag();
        const sweep = flag();
        const ex = num() + ox;
        const ey = num() + oy;
        for (const seg of arcToCubics(x, y, rx, ry, rot, large, sweep, ex, ey)) cubic(...seg);
        lastC = lastQ = null;
        break;
      }
      case "Z":
        if (!cur) throw new SvgError("path data: Z before moveto");
        if (Math.hypot(x - sx, y - sy) > 1e-6) line(sx, sy);
        cur.closed = true;
        // a new subpath starts at the same point if drawing continues without M
        cur = { closed: false, d: [sx, sy] };
        out.push(cur);
        lastC = lastQ = null;
        continue;
    }
    if (!hasNum() && i < src.length && !/[MmLlHhVvCcSsQqTtAaZz]/.test(src[i]!)) {
      throw new SvgError(`path data: unexpected "${src[i]}"`);
    }
  }
  return out.filter((s) => s.d.length > 2);
}

type Cubic = [number, number, number, number, number, number];

/** SVG arc (endpoint parameterisation) as at most 4 cubics per 360 degrees. */
export function arcToCubics(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  angleDeg: number,
  large: number,
  sweep: number,
  x2: number,
  y2: number,
): Cubic[] {
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) {
    return [
      [
        x1 + (x2 - x1) / 3,
        y1 + (y2 - y1) / 3,
        x1 + ((x2 - x1) * 2) / 3,
        y1 + ((y2 - y1) * 2) / 3,
        x2,
        y2,
      ],
    ];
  }
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num / den));
  if (large === sweep) co = -co;
  const cxp = (co * rx * y1p) / ry;
  const cyp = (-co * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const step = dt / n;
  const k = (4 / 3) * Math.tan(step / 4);
  const out: Cubic[] = [];
  const pt = (t: number): [number, number] => {
    const ex = rx * Math.cos(t);
    const ey = ry * Math.sin(t);
    return [cx + cos * ex - sin * ey, cy + sin * ex + cos * ey];
  };
  const deriv = (t: number): [number, number] => {
    const ex = -rx * Math.sin(t);
    const ey = ry * Math.cos(t);
    return [cos * ex - sin * ey, sin * ex + cos * ey];
  };
  for (let s = 0; s < n; s++) {
    const a = t1 + s * step;
    const b = a + step;
    const p0 = pt(a);
    const p1 = s === n - 1 ? ([x2, y2] as [number, number]) : pt(b);
    const d0 = deriv(a);
    const d1 = deriv(b);
    out.push([
      p0[0] + k * d0[0],
      p0[1] + k * d0[1],
      p1[0] - k * d1[0],
      p1[1] - k * d1[1],
      p1[0],
      p1[1],
    ]);
  }
  return out;
}

/** Adaptive flattening of a cubic subpath to a polyline within `tol` units. */
export function flattenSubpath(s: Subpath, tol = 0.5): [number, number][] {
  const d = s.d;
  const pts: [number, number][] = [[d[0]!, d[1]!]];
  for (let k = 2; k + 5 < d.length; k += 6) {
    const p0x = d[k - 2]!;
    const p0y = d[k - 1]!;
    flattenCubic(
      p0x,
      p0y,
      d[k]!,
      d[k + 1]!,
      d[k + 2]!,
      d[k + 3]!,
      d[k + 4]!,
      d[k + 5]!,
      tol,
      pts,
      0,
    );
  }
  if (s.closed && pts.length > 1) {
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop();
  }
  return pts;
}

function flattenCubic(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  tol: number,
  out: [number, number][],
  depth: number,
) {
  // flatness: max distance of the control points from the chord
  const dx = x3 - x0;
  const dy = y3 - y0;
  const len = Math.hypot(dx, dy) || 1e-9;
  const d1 = Math.abs((x1 - x0) * dy - (y1 - y0) * dx) / len;
  const d2 = Math.abs((x2 - x0) * dy - (y2 - y0) * dx) / len;
  const chordless = Math.hypot(dx, dy) < 1e-9;
  const flat = chordless
    ? Math.max(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x2 - x0, y2 - y0)) <= tol
    : Math.max(d1, d2) <= tol;
  if (flat || depth > 16) {
    out.push([x3, y3]);
    return;
  }
  const x01 = (x0 + x1) / 2;
  const y01 = (y0 + y1) / 2;
  const x12 = (x1 + x2) / 2;
  const y12 = (y1 + y2) / 2;
  const x23 = (x2 + x3) / 2;
  const y23 = (y2 + y3) / 2;
  const xa = (x01 + x12) / 2;
  const ya = (y01 + y12) / 2;
  const xb = (x12 + x23) / 2;
  const yb = (y12 + y23) / 2;
  const xm = (xa + xb) / 2;
  const ym = (ya + yb) / 2;
  flattenCubic(x0, y0, x01, y01, xa, ya, xm, ym, tol, out, depth + 1);
  flattenCubic(xm, ym, xb, yb, x23, y23, x3, y3, tol, out, depth + 1);
}

export function roundSubpath(s: Subpath, digits = 2): Subpath {
  const f = 10 ** digits;
  return { closed: s.closed, d: s.d.map((v) => Math.round(v * f) / f) };
}

export function subpathCommandCount(subs: Subpath[]): number {
  return subs.reduce((n, s) => n + 1 + (s.d.length - 2) / 6, 0);
}
