/**
 * "Lotus pond": front-facing, centre parting, hair spreading wide to both sides and down into a
 * dark pond, full of small flowers; a lotus at her temple; cream saree with a bordered pallu
 * over her left shoulder; lotuses and lily pads in the water; cream wave ribbons and a crescent
 * moon in the night; a dotted frame. Built back to front: each shape hides the lines under it.
 */
import {
  circlePts,
  crSample,
  lerp,
  lerpPt,
  normals,
  occ,
  offset,
  pip,
  resample,
  rng,
  scatter,
} from "./geom.mjs";
import { Drawing } from "./drawing.mjs";
import { borderBand, flower, leaf, lilyPad, lotus } from "./motifs.mjs";

export const F0 = 44;
export const F1 = 104;

export function lotusPond() {
  const d = new Drawing("Kamalini: Lotus pond");
  const rand = rng(20261213);

  // ---- face slot ------------------------------------------------------------------------
  const eyeY = 1010;
  const iod = 248;
  const cx = 1024;
  const slot = {
    eyeL: [cx + iod / 2, eyeY],
    eyeR: [cx - iod / 2, eyeY],
    chin: [cx, eyeY + 1.75 * iod],
    hairline: [cx, eyeY - 1.1 * iod],
  };

  // ---- key curves -----------------------------------------------------------------------
  const innerL = crSample(
    [
      [cx, slot.hairline[1]],
      [930, 760],
      [835, 840],
      [790, 960],
      [792, 1100],
      [815, 1230],
      [858, 1380],
      [852, 1560],
      [818, 1720],
      [760, 1930],
      [680, 2130],
      [590, 2300],
      [520, 2400],
    ],
    false,
    5,
  );
  const outerL = crSample(
    [
      [cx, 500],
      [850, 520],
      [690, 610],
      [585, 770],
      [515, 940],
      [400, 1080],
      [300, 1250],
      [262, 1430],
      [170, 1560],
      [215, 1720],
      [150, 1880],
      [235, 2030],
      [180, 2190],
      [300, 2330],
      [360, 2440],
    ],
    false,
    5,
  );
  const innerR = crSample(
    [
      [cx, slot.hairline[1]],
      [1120, 762],
      [1214, 842],
      [1260, 965],
      [1257, 1100],
      [1234, 1230],
      [1190, 1380],
      [1196, 1560],
      [1232, 1720],
      [1300, 1930],
      [1380, 2130],
      [1470, 2300],
      [1540, 2400],
    ],
    false,
    5,
  );
  const outerR = crSample(
    [
      [cx, 500],
      [1198, 518],
      [1358, 600],
      [1466, 760],
      [1540, 930],
      [1660, 1060],
      [1770, 1240],
      [1800, 1420],
      [1890, 1560],
      [1840, 1730],
      [1910, 1890],
      [1820, 2050],
      [1880, 2210],
      [1750, 2340],
      [1700, 2440],
    ],
    false,
    5,
  );
  const tipsL = crSample([innerL.at(-1), [470, 2445], [420, 2420], outerL.at(-1)], false, 5);
  const tipsR = crSample([innerR.at(-1), [1590, 2448], [1650, 2425], outerR.at(-1)], false, 5);
  const hairL = [...innerL, ...tipsL.slice(1, -1), ...outerL.slice().reverse()];
  const hairR = [...innerR, ...tipsR.slice(1, -1), ...outerR.slice().reverse()];

  const neckR = crSample(
    [
      [932, 1350],
      [926, 1470],
      [916, 1590],
      [880, 1655],
    ],
    false,
    5,
  );
  const neckL = crSample(
    [
      [1116, 1350],
      [1122, 1470],
      [1132, 1590],
      [1168, 1655],
    ],
    false,
    5,
  );
  const neckline = crSample(
    [
      [846, 1690],
      [905, 1745],
      [970, 1820],
      [cx, 1850],
      [1078, 1820],
      [1143, 1745],
      [1202, 1690],
    ],
    false,
    5,
  );
  const shoulderR = crSample(
    [
      [880, 1655],
      [858, 1668],
      [846, 1690],
    ],
    false,
    4,
  );
  const shoulderL = crSample(
    [
      [1168, 1655],
      [1190, 1668],
      [1202, 1690],
    ],
    false,
    4,
  );
  const skin = [
    [940, 1290],
    ...neckR,
    ...shoulderR.slice(1),
    ...neckline.slice(1, -1),
    ...shoulderL.slice().reverse(),
    ...neckL.slice().reverse(),
    [1108, 1290],
  ];

  const body = [
    ...neckline,
    [1215, 1700],
    [1290, 1930],
    [1380, 2140],
    [1470, 2310],
    [1530, 2456],
    [530, 2456],
    [590, 2300],
    [680, 2130],
    [760, 1930],
    [830, 1700],
  ];
  const palluA = crSample(
    [
      [1214, 1694],
      [1140, 1860],
      [1010, 2060],
      [880, 2260],
      [800, 2456],
    ],
    false,
    5,
  );
  const palluB = crSample(
    [
      [1262, 1900],
      [1190, 2050],
      [1100, 2230],
      [1030, 2456],
    ],
    false,
    5,
  );
  const pallu = [...palluA, ...palluB.slice().reverse(), [1240, 1790]];

  const horizon = crSample(
    Array.from({ length: 12 }, (_, i) => [
      lerp(F1, 2048 - F1, i / 11),
      1980 + Math.sin(i * 1.3) * 16,
    ]),
    false,
    5,
  );
  const sky = [
    [F1, F1],
    [2048 - F1, F1],
    [2048 - F1, horizon.at(-1)[1]],
    ...horizon.slice().reverse(),
  ];
  const pond = [...horizon, [2048 - F1, 2560 - F1], [F1, 2560 - F1]];

  // ---- 1. night, waves, moon ---------------------------------------------------------------
  d.region("background", sky, "night");
  const waves = [
    waveRibbon(
      [
        [F1 - 20, 420],
        [260, 360],
        [470, 400],
        [690, 320],
        [870, 210],
        [990, F1 - 30],
      ],
      120,
    ),
    waveRibbon(
      [
        [1180, F1 - 30],
        [1320, 230],
        [1500, 290],
        [1720, 240],
        [2048 - F1 + 20, 300],
      ],
      110,
    ),
    waveRibbon(
      [
        [F1 - 20, 1610],
        [230, 1540],
        [400, 1580],
        [560, 1470],
      ],
      90,
    ),
    waveRibbon(
      [
        [1500, 1450],
        [1670, 1560],
        [1840, 1500],
        [2048 - F1 + 20, 1580],
      ],
      90,
    ),
  ];
  for (const w of waves) {
    d.cover(w.region);
    d.region("background", w.region);
    d.line(w.a);
    d.line(w.b);
    strands(d, w.a, w.b, 8, [], 1);
  }
  const moon = crescent(1690, 360, 96, 1730, 330, 84);
  d.cover(moon);
  d.region("jewellery", moon, "moon");
  d.line(moon, { closed: true });

  // ---- 2. pond ------------------------------------------------------------------------------
  d.region("background", pond, "pond");
  d.line(horizon);
  for (let k = 0; k < 16; k++) {
    const y = 2025 + k * 27;
    const phase = rand() * 6;
    const pts = Array.from({ length: 40 }, (_, i) => {
      const x = lerp(F1 + 10, 2048 - F1 - 10, i / 39);
      return [x, y + Math.sin(x / 70 + phase) * 7];
    });
    d.clippedLine(crSample(pts, false, 6), [], { within: [pond], minLen: 40 });
  }

  // ---- 3. saree -----------------------------------------------------------------------------
  d.cover(body);
  d.region("saree", body, "saree-body");
  for (let k = 0; k < 7; k++) {
    const x0 = 1150 + k * 42;
    d.clippedLine(
      crSample(
        [
          [x0, 2140 - k * 20],
          [x0 + 18, 2260],
          [x0 + 6, 2390],
        ],
        false,
        6,
      ),
      [],
      {
        within: [body],
      },
    );
  }
  for (let k = 0; k < 3; k++) {
    const line = crSample(
      [
        [870 + k * 42, 1890 + k * 50],
        [925 + k * 40, 2000 + k * 40],
        [955 + k * 30, 2075 + k * 30],
      ],
      false,
      6,
    );
    d.clippedLine(line, [], { within: [body] });
  }
  const hem = borderBand(
    crSample(
      [
        [560, 2402],
        [800, 2412],
        [1000, 2402],
        [1200, 2412],
        [1500, 2400],
      ],
      false,
      5,
    ),
    54,
  );
  d.cover(hem.region);
  d.region("border", hem.region, "saree-hem");
  for (const l of hem.lines) d.line(l.pts, { weight: l.weight, closed: l.closed });

  d.cover(pallu);
  d.region("saree", pallu, "saree-pallu");
  d.line(palluA);
  d.line(palluB);
  const drapeA = offset(palluA, -70);
  for (let k = 1; k <= 6; k++) {
    const t = k / 7;
    const n = 60;
    const a = resample(drapeA, n);
    const b = resample(palluB, n);
    const line = a.map((p, i) => lerpPt(p, b[Math.min(n - 1, Math.round(i * 0.95))], t));
    d.clippedLine(crSample(resample(line, 14), false, 6), [], { within: [pallu] });
  }
  const band = borderBand(offset(palluA, -34), 62);
  d.cover(band.region);
  d.region("border", band.region, "pallu-border");
  for (const l of band.lines) d.line(l.pts, { weight: l.weight, closed: l.closed });

  // ---- 4. neck and shoulders (joined to her jaw) -----------------------------------------------
  d.cover(skin);
  d.region("skin", skin, "neck");
  d.line(neckR, { join: "neck-right" });
  d.line(neckL, { join: "neck-left" });
  d.line(shoulderR);
  d.line(shoulderL);
  d.line(neckline);
  const chain = crSample(
    [
      [915, 1640],
      [970, 1720],
      [cx, 1745],
      [1078, 1720],
      [1133, 1640],
    ],
    false,
    5,
  );
  d.line(chain, { weight: "fine" });
  const drop = crSample(
    [
      [cx, 1748],
      [1042, 1774],
      [cx, 1810],
      [1006, 1774],
    ],
    true,
    3,
  );
  d.cover(drop);
  d.region("jewellery", drop, "pendant");
  d.line(drop, { closed: true });

  // ---- 5. hair ------------------------------------------------------------------------------
  for (const [hair, inner, outer, tips, side, id] of [
    [hairL, innerL, outerL, tipsL, 1, "hair-left"],
    [hairR, innerR, outerR, tipsR, -1, "hair-right"],
  ]) {
    d.cover(hair);
    d.region("hair", hair, id);
    d.line(inner);
    d.line(outer);
    d.line(tips);
    strands(d, inner, outer, 30, [], side);
  }
  d.line([
    [cx, 500],
    [cx, slot.hairline[1]],
  ]);

  // ---- 6. flowers in the hair --------------------------------------------------------------
  const placed = [];
  for (const l of [
    leaf(690, 880, 150, Math.PI * 1.05, 0.3),
    leaf(735, 905, 135, Math.PI * 1.55, 0.3),
  ]) {
    d.motif(l);
    placed.push(occ(l.outline));
  }
  const templeLotus = lotus(722, 912, 175, -0.25);
  d.motif(templeLotus);
  placed.push(occ(templeLotus.outline));
  for (const [x, y, r] of [
    [1352, 860, 46],
    [1402, 944, 34],
    [1316, 958, 30],
  ]) {
    d.motif(flower(x, y, r, rand() * 1.2));
    placed.push(occ(circlePts(x, y, r + 6, 20)));
  }
  const faceZone = occ(circlePts(cx, 1080, 330, 32));
  for (const [x, y] of scatter(rand, [hairL, hairR], 34, {
    minGap: 150,
    avoid: [faceZone, ...placed],
    margin: 64,
  })) {
    const r = 34 + rand() * 26;
    d.motif(flower(x, y, r, rand() * 1.3));
    placed.push(occ(circlePts(x, y, r + 7, 20)));
  }
  for (const [x, y] of scatter(rand, [hairL, hairR], 36, {
    minGap: 90,
    avoid: [faceZone, ...placed],
    margin: 24,
  })) {
    const c = crSample(circlePts(x, y, 9, 10), true, 3);
    d.cover(c);
    d.region("flower", c);
    d.line(c, { closed: true, weight: "fine" });
    placed.push(occ(circlePts(x, y, 14, 10)));
  }

  // ---- 7. pond: lily pads and lotuses (in front of the hair tips) ------------------------------
  for (const m of [
    lilyPad(330, 2340, 150, 62, 0.08),
    lilyPad(1760, 2215, 120, 48, -0.12),
    lilyPad(1850, 2425, 90, 34, 0.1),
    leaf(470, 2190, 120, -Math.PI * 0.32, 0.3),
    lotus(290, 2250, 230, 0.05),
    lotus(1705, 2380, 190, -0.06),
  ])
    d.motif(m);
  for (const [x, y, r] of [
    [330, 640, 40],
    [1690, 660, 44],
    [1850, 860, 30],
    [430, 1200, 30],
    [1880, 1200, 32],
  ]) {
    if (pip([x, y], hairL) || pip([x, y], hairR)) continue;
    d.motif(flower(x, y, r, rand()));
  }

  // ---- 8. frame (fillable band) ----------------------------------------------------------------
  frame(d);

  // the hair that falls over her face: outside the inner edges, down to the neck
  const maskL = innerL.filter((p) => p[1] <= 1460);
  const maskR = innerR.filter((p) => p[1] <= 1460);
  d.region(
    "hairmask",
    [[600, 1460], ...maskL.slice().reverse(), ...maskR, [1450, 1460], [1450, 420], [600, 420]],
    "hairmask",
  );

  for (const [k, p] of Object.entries(slot)) d.anchor(k, p);
  return d;
}

/** Fine strands between two edges. side: +1 or -1 flips the wave. */
export function strands(d, inner, outer, count, occs, side = 1) {
  const n = 120;
  const a = resample(inner, n);
  const b = resample(outer, n);
  for (let k = 1; k < count; k++) {
    const t = k / count;
    const pts = a.map((p, i) => {
      const s = i / (n - 1);
      const tt = Math.pow(t, 1 + 0.4 * (1 - s));
      return lerpPt(p, b[i], tt);
    });
    const ns = normals(pts);
    const wavy = pts.map((p, i) => {
      const w = Math.sin(i * 0.22 + k * 0.9) * 6 * side * Math.min(1, i / 15);
      return [p[0] + ns[i][0] * w, p[1] + ns[i][1] * w];
    });
    d.clippedLine(crSample(resample(wavy, 46), false, 6), occs, { weight: "fine", minLen: 40 });
  }
}

/** The frame: outer and inner lines, a fillable band in four pieces, dots and diamonds. */
export function frame(d) {
  const o = [
    [F0, F0],
    [2048 - F0, F0],
    [2048 - F0, 2560 - F0],
    [F0, 2560 - F0],
  ];
  const i4 = [
    [F1, F1],
    [2048 - F1, F1],
    [2048 - F1, 2560 - F1],
    [F1, 2560 - F1],
  ];
  // hide everything that runs past the inner frame line
  for (const strip of [
    [
      [-60, -60],
      [2108, -60],
      [2108, F1],
      [-60, F1],
    ],
    [
      [-60, 2560 - F1],
      [2108, 2560 - F1],
      [2108, 2620],
      [-60, 2620],
    ],
    [
      [-60, -60],
      [F1, -60],
      [F1, 2620],
      [-60, 2620],
    ],
    [
      [2048 - F1, -60],
      [2108, -60],
      [2108, 2620],
      [2048 - F1, 2620],
    ],
  ])
    d.cover(strip);
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    d.region("border", [o[k], o[j], i4[j], i4[k]], `frame-${k + 1}`);
  }
  d.line(o, { closed: true, straight: true });
  d.line(i4, { closed: true, straight: true });
  const mid = (F0 + F1) / 2;
  const r = (F1 - F0) * 0.26;
  const step = 64;
  for (const [p, q] of [
    [
      [F1 + 24, mid],
      [2048 - F1 - 24, mid],
    ],
    [
      [F1 + 24, 2560 - mid],
      [2048 - F1 - 24, 2560 - mid],
    ],
    [
      [mid, F1 + 24],
      [mid, 2560 - F1 - 24],
    ],
    [
      [2048 - mid, F1 + 24],
      [2048 - mid, 2560 - F1 - 24],
    ],
  ]) {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.floor(L / step);
    for (let i = 0; i <= n; i++) {
      const c = lerpPt(p, q, i / n);
      if (i % 2 === 0)
        d.line(crSample(circlePts(c[0], c[1], r, 10), true, 3), { closed: true, weight: "fine" });
      else {
        const dia = [
          [c[0], c[1] - r],
          [c[0] + r * 0.7, c[1]],
          [c[0], c[1] + r],
          [c[0] - r * 0.7, c[1]],
        ];
        d.line(dia, { closed: true, straight: true, weight: "fine" });
      }
    }
  }
  for (const [x, y] of [
    [mid, mid],
    [2048 - mid, mid],
    [mid, 2560 - mid],
    [2048 - mid, 2560 - mid],
  ]) {
    d.line(circlePts(x, y, r * 1.3, 4), { closed: true, straight: true });
  }
}

/** A wave ribbon along a centre curve: two edges and its region. */
export function waveRibbon(centre, width) {
  const c = crSample(centre, false, 5);
  const ns = normals(c);
  const half = (i) => (width / 2) * (0.35 + 0.65 * Math.sin((i / (c.length - 1)) * Math.PI));
  const a = c.map((p, i) => [p[0] + ns[i][0] * half(i), p[1] + ns[i][1] * half(i)]);
  const b = c.map((p, i) => [p[0] - ns[i][0] * half(i), p[1] - ns[i][1] * half(i)]);
  return { a, b, region: [...a, ...b.slice().reverse()] };
}

/** Crescent: circle A minus circle B, as one closed outline (A's outer arc, B's inner arc). */
export function crescent(ax, ay, ar, bx, by, br) {
  const N = 96;
  const A = circlePts(ax, ay, ar, N);
  const B = circlePts(bx, by, br, N);
  const inB = A.map((p) => pip(p, B));
  // first A point outside B whose predecessor is inside B
  let s = 0;
  for (let i = 0; i < N; i++) if (!inB[i] && inB[(i + N - 1) % N]) s = i;
  const outerArc = [];
  for (let k = 0; k < N && !inB[(s + k) % N]; k++) outerArc.push(A[(s + k) % N]);
  // B points inside A, walked from the end of the outer arc back to its start
  const inA = B.map((p) => pip(p, A));
  let e = 0;
  for (let i = 0; i < N; i++) if (inA[i] && !inA[(i + 1) % N]) e = i;
  const innerArc = [];
  for (let k = 0; k < N && inA[(e - k + N) % N]; k++) innerArc.push(B[(e - k + N) % N]);
  const end = outerArc.at(-1);
  const d0 = Math.hypot(innerArc[0][0] - end[0], innerArc[0][1] - end[1]);
  const d1 = Math.hypot(innerArc.at(-1)[0] - end[0], innerArc.at(-1)[1] - end[1]);
  return crSample([...outerArc, ...(d0 <= d1 ? innerArc : innerArc.reverse())], true, 4);
}
