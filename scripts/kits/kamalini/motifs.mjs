/**
 * Kamalini motifs as geometry: five-petal flower, lotus, leaf, lily pad. Each returns
 * { lines: [{ pts, closed, weight }], regions: [{ kind, pts }], outline } in output px, where
 * `outline` is the silhouette other lines are clipped against.
 */
import { circlePts, crSample, lerpPt, offset, resample, rot } from "./geom.mjs";

/** Five-petal flower: soft rounded petals, a centre disc. */
export function flower(cx, cy, r, angle = 0) {
  const pts = [];
  const N = 60;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    // rounded lobes with gentle notches between petals
    const lobe = Math.pow(Math.abs(Math.cos((5 * a) / 2)), 0.32);
    const rr = r * (0.42 + 0.58 * lobe);
    pts.push(rot([cx + rr * Math.cos(a), cy + rr * Math.sin(a)], angle, [cx, cy]));
  }
  const outline = crSample(pts, true, 4);
  const centre = circlePts(cx, cy, r * 0.24, 16);
  const lines = [
    { pts: outline, closed: true, weight: "main" },
    { pts: crSample(centre, true, 4), closed: true, weight: "main" },
  ];
  // one fine vein per petal
  for (let k = 0; k < 5; k++) {
    const a = angle + (k / 5) * Math.PI * 2;
    const p = [cx + Math.cos(a) * r * 0.36, cy + Math.sin(a) * r * 0.36];
    const q = [cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7];
    if (r > 26) lines.push({ pts: [p, q], closed: false, weight: "fine" });
  }
  const regions = [
    { kind: "flower", pts: outline },
    { kind: "flower", pts: crSample(centre, true, 4) },
  ];
  return { parts: [{ cover: outline, regions, lines }], outline };
}

/** An almond petal from base b to tip t, half-width w; lean bends the tip sideways. */
export function petal(b, t, w, lean = 0) {
  const dx = t[0] - b[0];
  const dy = t[1] - b[1];
  const l = Math.hypot(dx, dy) || 1;
  const u = [dx / l, dy / l];
  const n = [-u[1], u[0]];
  const N = 14;
  const side = (sgn) =>
    Array.from({ length: N + 1 }, (_, i) => {
      const s = i / N;
      // full near the base third, pointed at the tip
      const half =
        w * Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.92 + 0.04)), 0.75) * (1 - 0.35 * s);
      const bend = lean * s * s;
      return [
        b[0] + u[0] * l * s + n[0] * (sgn * half + bend),
        b[1] + u[1] * l * s + n[1] * (sgn * half + bend),
      ];
    });
  const left = side(1);
  const right = side(-1).reverse();
  return crSample(
    [...left.slice(0, -1), [t[0] + n[0] * lean, t[1] + n[1] * lean], ...right.slice(1, -1)],
    true,
    4,
  );
}

/**
 * Lotus seen from the side: two back petals, two side petals, a centre petal, a cup line below.
 * `s` = overall height in px, base at (cx, cy).
 */
export function lotus(cx, cy, s, angle = 0) {
  const R = (p) => rot(p, angle, [cx, cy]);
  const specs = [
    // [tipX, tipY, halfWidth, lean] relative to base, back to front
    [-0.78, -0.5, 0.2, -0.1],
    [0.78, -0.5, 0.2, 0.1],
    [-0.42, -0.85, 0.22, -0.08],
    [0.42, -0.85, 0.22, 0.08],
    [0, -1, 0.24, 0],
  ];
  const parts = [];
  const all = [];
  for (const [tx, ty, w, lean] of specs) {
    const raw = petal(
      [cx + tx * s * 0.12, cy - s * 0.06],
      [cx + tx * s, cy + ty * s],
      w * s,
      lean * s,
    );
    const pts = raw.map(R);
    const tip = R([cx + tx * s, cy + ty * s]);
    const base = R([cx + tx * s * 0.12, cy - s * 0.06]);
    const vein = crSample(
      [lerpPt(base, tip, 0.2), lerpPt(base, tip, 0.5), lerpPt(base, tip, 0.78)],
      false,
      6,
    );
    parts.push({
      cover: pts,
      regions: [{ kind: "lotus", pts }],
      lines: [
        { pts, closed: true, weight: "main" },
        { pts: vein, closed: false, weight: "fine" },
      ],
    });
    all.push(...pts);
  }
  // cup (receptacle) in front of the petal bases
  const cup = crSample(
    [
      [cx - s * 0.46, cy - s * 0.16],
      [cx - s * 0.32, cy + s * 0.04],
      [cx, cy + s * 0.1],
      [cx + s * 0.32, cy + s * 0.04],
      [cx + s * 0.46, cy - s * 0.16],
      [cx, cy - s * 0.04],
    ].map(R),
    true,
    4,
  );
  parts.push({
    cover: cup,
    regions: [{ kind: "lotus", pts: cup }],
    lines: [{ pts: cup, closed: true, weight: "main" }],
  });
  all.push(...cup);
  return { parts, outline: hull(all) };
}

/** A pointed leaf from base along angle, with a midrib and fine side veins. */
export function leaf(bx, by, len, angle, width = 0.32) {
  const tip = [bx + Math.cos(angle) * len, by + Math.sin(angle) * len];
  const pts = petal([bx, by], tip, width * len, 0.06 * len);
  const lines = [{ pts, closed: true, weight: "main" }];
  const rib = crSample(
    [[bx, by], lerpPt([bx, by], tip, 0.5), lerpPt([bx, by], tip, 0.92)],
    false,
    6,
  );
  lines.push({ pts: rib, closed: false, weight: "fine" });
  const n = [-Math.sin(angle), Math.cos(angle)];
  for (let k = 1; k <= 4; k++) {
    const t = 0.18 + k * 0.15;
    const p = lerpPt([bx, by], tip, t);
    for (const side of [-1, 1]) {
      const q = [
        p[0] + n[0] * side * width * len * 0.55 + Math.cos(angle) * len * 0.1,
        p[1] + n[1] * side * width * len * 0.55 + Math.sin(angle) * len * 0.1,
      ];
      lines.push({ pts: [p, q], closed: false, weight: "fine" });
    }
  }
  return { parts: [{ cover: pts, regions: [{ kind: "leaf", pts }], lines }], outline: pts };
}

/** Lily pad: an ellipse with a notch, radial veins. */
export function lilyPad(cx, cy, rx, ry, angle = 0) {
  const N = 48;
  const notch = 0.22; // radians half-width of the notch
  const pts = [[cx, cy]];
  for (let i = 0; i <= N; i++) {
    const a = notch + (i / N) * (Math.PI * 2 - 2 * notch);
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  const outline = crSample(
    pts.map((p) => rot(p, angle, [cx, cy])),
    true,
    5,
  );
  const lines = [{ pts: outline, closed: true, weight: "main" }];
  for (let k = 0; k < 9; k++) {
    const a = notch + ((k + 0.5) / 9) * (Math.PI * 2 - 2 * notch);
    const p = rot([cx + rx * 0.12 * Math.cos(a), cy + ry * 0.12 * Math.sin(a)], angle, [cx, cy]);
    const q = rot([cx + rx * 0.82 * Math.cos(a), cy + ry * 0.82 * Math.sin(a)], angle, [cx, cy]);
    lines.push({ pts: [p, q], closed: false, weight: "fine" });
  }
  return { parts: [{ cover: outline, regions: [{ kind: "leaf", pts: outline }], lines }], outline };
}

/** A strip of a border band along a centre polyline: two edge lines and a row of dots. */
export function borderBand(centre, width, { dots = true, dotGap = 46 } = {}) {
  const a = offset(centre, width / 2);
  const b = offset(centre, -width / 2);
  const lines = [
    { pts: a, closed: false, weight: "main" },
    { pts: b, closed: false, weight: "main" },
  ];
  const region = [...a, ...b.slice().reverse()];
  if (dots) {
    const n = Math.max(2, Math.floor(totalLen(centre) / dotGap));
    const cs = resample(centre, n);
    cs.slice(1, -1).forEach((p, i) => {
      if (i % 2 === 0)
        lines.push({
          pts: crSample(circlePts(p[0], p[1], width * 0.17, 10), true, 3),
          closed: true,
          weight: "fine",
        });
      else
        lines.push({
          pts: crSample(diamond(p, width * 0.22, centre, i), true, 3),
          closed: true,
          weight: "fine",
        });
    });
  }
  return { lines, region, edges: [a, b] };
}

function diamond(p, r) {
  return [
    [p[0], p[1] - r],
    [p[0] + r * 0.7, p[1]],
    [p[0], p[1] + r],
    [p[0] - r * 0.7, p[1]],
  ];
}

function totalLen(pl) {
  let L = 0;
  for (let i = 1; i < pl.length; i++)
    L += Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]);
  return L;
}

/** Convex hull (monotone chain), for clipping silhouettes. */
export function hull(points) {
  const p = points.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up = [];
  for (const q of p.reverse()) {
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
