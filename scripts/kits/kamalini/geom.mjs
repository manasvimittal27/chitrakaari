/**
 * Small geometry kit for the Kamalini placeholder generator: Catmull-Rom curves, arc-length
 * resampling, offsets, clipping polylines against polygons, and compact SVG path output.
 * Pure and deterministic (seeded RNG), so the committed SVGs are reproducible.
 */

export const W = 2048;
export const H = 2560;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const lerpPt = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
export const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
export const rot = ([x, y], a, [cx, cy] = [0, 0]) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
};

/** Dense polyline through `pts` with centripetal-ish uniform Catmull-Rom (step px). */
export function crSample(pts, closed = false, step = 6) {
  const n = pts.length;
  if (n < 2) return pts.slice();
  const get = (i) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const out = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const k = Math.max(2, Math.ceil(dist(p1, p2) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      const c = (a, b, c2, d) =>
        0.5 *
        (2 * b +
          (-a + c2) * t +
          (2 * a - 5 * b + 4 * c2 - d) * t2 +
          (-a + 3 * b - 3 * c2 + d) * t3);
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

export function length(pl) {
  let L = 0;
  for (let i = 1; i < pl.length; i++) L += dist(pl[i - 1], pl[i]);
  return L;
}

/** Resample a polyline to `n` points evenly by arc length. */
export function resample(pl, n) {
  const L = length(pl);
  const out = [pl[0]];
  let seg = 1;
  let acc = 0;
  for (let k = 1; k < n - 1; k++) {
    const target = (L * k) / (n - 1);
    while (seg < pl.length - 1 && acc + dist(pl[seg - 1], pl[seg]) < target) {
      acc += dist(pl[seg - 1], pl[seg]);
      seg++;
    }
    const d = dist(pl[seg - 1], pl[seg]) || 1;
    out.push(lerpPt(pl[seg - 1], pl[seg], (target - acc) / d));
  }
  out.push(pl[pl.length - 1]);
  return out;
}

/** Unit normals of a polyline (left of travel direction). */
export function normals(pl) {
  return pl.map((_, i) => {
    const a = pl[Math.max(0, i - 1)];
    const b = pl[Math.min(pl.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
}

export function offset(pl, d) {
  const ns = normals(pl);
  return pl.map((p, i) => [p[0] + ns[i][0] * d, p[1] + ns[i][1] * d]);
}

export function pip([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function bbox(poly) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

/** An occluder: polygon with its bbox cached. */
export function occ(poly) {
  return { poly, box: bbox(poly) };
}

const inAny = (p, occs) =>
  occs.some(
    (o) =>
      p[0] >= o.box[0] &&
      p[0] <= o.box[2] &&
      p[1] >= o.box[1] &&
      p[1] <= o.box[3] &&
      pip(p, o.poly),
  );

/**
 * Keep the runs of a dense polyline that are outside every occluder (and inside `within`, if
 * given). Run ends are moved onto the boundary by bisection, so clipped lines meet the shape
 * that hides them. Runs shorter than minLen px are dropped.
 */
export function clipRuns(pl, occs, { within = null, minLen = 30 } = {}) {
  const keep = (p) => !inAny(p, occs) && (!within || within.some((w) => pip(p, w)));
  const edge = (a, b, ka) => {
    let lo = a;
    let hi = b;
    for (let i = 0; i < 8; i++) {
      const m = lerpPt(lo, hi, 0.5);
      if (keep(m) === ka) lo = m;
      else hi = m;
    }
    return lo;
  };
  const runs = [];
  let cur = [];
  let prev = null;
  let prevKeep = false;
  for (const p of pl) {
    const k = keep(p);
    if (prev && k !== prevKeep) {
      const e = edge(prev, p, prevKeep);
      if (prevKeep) {
        cur.push(e);
        runs.push(cur);
        cur = [];
      } else cur.push(e);
    }
    if (k) cur.push(p);
    prev = p;
    prevKeep = k;
  }
  if (cur.length) runs.push(cur);
  return runs.filter((r) => r.length > 1 && length(r) >= minLen);
}

const f = (n) => Math.round(n);

/**
 * Compact path data: resample a dense polyline every `every` px and write it as Catmull-Rom
 * cubics (smooth, few commands).
 */
export function pathD(pl, closed = false, every = 34) {
  const n = Math.max(closed ? 4 : 2, Math.round(length(pl) / every) + 1);
  const pts = closed ? resample([...pl, pl[0]], n + 1).slice(0, -1) : resample(pl, n);
  return crPath(pts, closed);
}

/** Cubic Bezier path through points (uniform Catmull-Rom, tension 0.5). */
export function crPath(pts, closed = false) {
  const n = pts.length;
  if (n < 2) return "";
  const get = (i) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  if (n === 2 && !closed) return `${d}L${f(pts[1][0])} ${f(pts[1][1])}`;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

export function circlePts(cx, cy, r, n = 24) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

/** Poisson-ish deterministic scatter inside polygons, away from occluders and each other. */
export function scatter(rand, polys, count, { minGap, avoid = [], margin = 0, tries = 4000 }) {
  const pts = [];
  const boxes = polys.map(bbox);
  for (let t = 0; t < tries && pts.length < count; t++) {
    const k = Math.floor(rand() * polys.length);
    const b = boxes[k];
    const p = [lerp(b[0], b[2], rand()), lerp(b[1], b[3], rand())];
    if (!pip(p, polys[k])) continue;
    if (margin && !circlePts(p[0], p[1], margin, 10).every((q) => pip(q, polys[k]))) continue;
    if (inAny(p, avoid)) continue;
    if (pts.some((q) => dist(p, q) < minGap)) continue;
    pts.push(p);
  }
  return pts;
}
