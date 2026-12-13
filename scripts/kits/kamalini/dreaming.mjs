/**
 * "Dreaming": head tilted about 10° and resting on her left hand, hair flowing out to one side
 * (picture right) in big waves full of flowers, a lotus above her ear, bangles, a cream saree
 * with a bordered pallu, cream waves and lotuses at the left. Built back to front.
 */
import { circlePts, crSample, lerpPt, occ, offset, resample, rng, scatter } from "./geom.mjs";
import { Drawing } from "./drawing.mjs";
import { frame, strands, waveRibbon } from "./lotus-pond.mjs";
import { borderBand, flower, leaf, lilyPad, lotus } from "./motifs.mjs";

export function dreaming() {
  const d = new Drawing("Kamalini: Dreaming");
  const rand = rng(1310);

  // ---- face slot: tilted 10° toward her hand ---------------------------------------------
  const iod = 240;
  const tilt = (10 * Math.PI) / 180;
  const mid = [938, 981];
  const across = [Math.cos(tilt), Math.sin(tilt)];
  const down = [-Math.sin(tilt), Math.cos(tilt)];
  const at = (u, v) => [mid[0] + across[0] * u + down[0] * v, mid[1] + across[1] * u + down[1] * v];
  const slot = {
    eyeL: at(iod / 2, 0),
    eyeR: at(-iod / 2, 0),
    chin: at(0, 1.75 * iod),
    hairline: at(0, -1.1 * iod),
  };

  // ---- key curves -----------------------------------------------------------------------
  // hairline from the side parting, down both temples (in the tilted head frame)
  const hairlineL = crSample(
    [at(15, -270), at(-90, -255), at(-190, -205), at(-255, -110), at(-268, 20)],
    false,
    5,
  );
  const hairlineR = crSample(
    [at(15, -270), at(110, -250), at(205, -190), at(262, -90), at(280, 30)],
    false,
    5,
  );
  // left curtain (picture left), over her right shoulder
  const innerL = crSample(
    [
      hairlineL.at(-1),
      at(-262, 150),
      at(-235, 290),
      [760, 1420],
      [770, 1560],
      [735, 1720],
      [690, 1930],
      [640, 2160],
      [600, 2456],
    ],
    false,
    5,
  );
  const outerL = crSample(
    [
      at(15, -520),
      [820, 470],
      [690, 590],
      [600, 780],
      [545, 1000],
      [470, 1220],
      [520, 1420],
      [430, 1620],
      [500, 1820],
      [415, 2030],
      [480, 2250],
      [420, 2456],
    ],
    false,
    5,
  );
  // the main mass flowing out to picture right
  const innerR = crSample(
    [
      hairlineR.at(-1),
      at(300, 150),
      [1265, 1210],
      [1385, 1330],
      [1470, 1560],
      [1500, 1800],
      [1520, 2060],
      [1570, 2300],
      [1600, 2456],
    ],
    false,
    5,
  );
  const outerR = crSample(
    [
      at(15, -520),
      [1170, 470],
      [1330, 520],
      [1470, 470],
      [1640, 380],
      [1830, 420],
      [1950, 560],
      [1890, 760],
      [1950, 960],
      [1860, 1160],
      [1940, 1380],
      [1850, 1580],
      [1930, 1800],
      [1830, 2020],
      [1900, 2240],
      [1800, 2456],
    ],
    false,
    5,
  );
  const hairL = [...hairlineL, ...innerL.slice(1), [430, 2456], ...outerL.slice().reverse()];
  const hairR = [...hairlineR, ...innerR.slice(1), [1700, 2456], ...outerR.slice().reverse()];

  // neck and body
  const neckR = crSample([at(-70, 1.58 * iod), [835, 1500], [828, 1600], [790, 1660]], false, 5);
  const neckL = crSample([at(70, 1.62 * iod), [985, 1490], [1000, 1590], [1040, 1650]], false, 5);
  const neckline = crSample(
    [
      [760, 1690],
      [830, 1760],
      [905, 1815],
      [980, 1790],
      [1060, 1690],
    ],
    false,
    5,
  );
  const skin = [
    at(-80, 1.3 * iod),
    ...neckR,
    [770, 1672],
    ...neckline,
    [1052, 1668],
    ...neckL.slice().reverse(),
    at(80, 1.3 * iod),
  ];
  const body = [
    ...neckline,
    [1100, 1700],
    [1290, 1760],
    [1420, 2000],
    [1560, 2456],
    [560, 2456],
    [640, 2160],
    [690, 1930],
    [735, 1720],
  ];
  const palluA = crSample(
    [
      [1070, 1690],
      [1010, 1880],
      [900, 2080],
      [790, 2290],
      [720, 2456],
    ],
    false,
    5,
  );
  const palluB = crSample(
    [
      [1250, 1850],
      [1150, 2050],
      [1040, 2250],
      [960, 2456],
    ],
    false,
    5,
  );
  const pallu = [...palluA, ...palluB.slice().reverse(), [1180, 1760]];

  // her left arm: hand under the cheek, forearm down to the elbow
  // the back of her hand, fingers curled up against her cheek (four knuckle bumps)
  const hand = crSample(
    [
      [1150, 1500],
      [1118, 1450],
      [1096, 1392],
      [1084, 1336],
      [1090, 1300],
      [1112, 1290],
      [1126, 1300],
      [1140, 1284],
      [1160, 1282],
      [1172, 1298],
      [1188, 1292],
      [1206, 1302],
      [1214, 1322],
      [1230, 1326],
      [1242, 1350],
      [1238, 1410],
      [1226, 1470],
    ],
    true,
    4,
  );
  const armIn = crSample(
    [
      [1140, 1488],
      [1190, 1630],
      [1258, 1800],
      [1320, 1960],
    ],
    false,
    5,
  );
  const armOut = crSample(
    [
      [1228, 1460],
      [1296, 1606],
      [1374, 1778],
      [1440, 1950],
    ],
    false,
    5,
  );
  const elbow = crSample(
    [
      [1320, 1960],
      [1340, 2010],
      [1385, 2030],
      [1430, 2005],
      [1440, 1950],
    ],
    false,
    5,
  );
  const arm = [...armIn, ...elbow.slice(1, -1), ...armOut.slice().reverse()];

  // background: cream waves at the left and top, the night behind
  const night = [
    [104, 104],
    [1944, 104],
    [1944, 2456],
    [104, 2456],
  ];

  // ---- 1. night and waves -------------------------------------------------------------------
  d.region("background", night, "night");
  const waves = [
    waveRibbon(
      [
        [60, 360],
        [240, 300],
        [420, 360],
        [600, 260],
        [760, 120],
        [820, 60],
      ],
      150,
    ),
    waveRibbon(
      [
        [60, 640],
        [200, 600],
        [330, 680],
        [480, 600],
        [560, 520],
      ],
      110,
    ),
    waveRibbon(
      [
        [60, 1700],
        [180, 1640],
        [300, 1700],
        [420, 1600],
      ],
      100,
    ),
    waveRibbon(
      [
        [1500, 60],
        [1560, 180],
        [1700, 240],
        [1990, 200],
      ],
      90,
    ),
  ];
  for (const w of waves) {
    d.cover(w.region);
    d.region("background", w.region);
    d.line(w.a);
    d.line(w.b);
    strands(d, w.a, w.b, 9, [], 1);
  }
  // lotuses and pads at the lower left (behind the hair)
  for (const m of [
    lilyPad(260, 2350, 140, 56, 0.1),
    leaf(200, 2140, 140, -Math.PI * 0.42, 0.3),
    lotus(250, 2260, 210, -0.05),
    lilyPad(1850, 2430, 110, 40, -0.05),
  ])
    d.motif(m);

  // ---- 2. saree -----------------------------------------------------------------------------
  d.cover(body);
  d.region("saree", body, "saree-body");
  for (let k = 0; k < 6; k++) {
    const x0 = 1080 + k * 44;
    d.clippedLine(
      crSample(
        [
          [x0, 2160 - k * 26],
          [x0 + 22, 2290],
          [x0 + 10, 2440],
        ],
        false,
        6,
      ),
      [],
      { within: [body] },
    );
  }
  const hem = borderBand(
    crSample(
      [
        [580, 2404],
        [800, 2414],
        [1000, 2402],
        [1250, 2414],
        [1560, 2400],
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

  // ---- 3. neck --------------------------------------------------------------------------------
  d.cover(skin);
  d.region("skin", skin, "neck");
  d.line(neckR, { join: "neck-right" });
  d.line(neckL, { join: "neck-left" });
  d.line(
    crSample(
      [
        [790, 1660],
        [772, 1672],
        [760, 1690],
      ],
      false,
      4,
    ),
  );
  d.line(
    crSample(
      [
        [1040, 1650],
        [1052, 1668],
        [1060, 1690],
      ],
      false,
      4,
    ),
  );
  d.line(neckline);
  d.line(
    crSample(
      [
        [835, 1640],
        [880, 1720],
        [915, 1745],
        [960, 1725],
        [1000, 1640],
      ],
      false,
      5,
    ),
    { weight: "fine" },
  );

  // ---- 4. hair --------------------------------------------------------------------------------
  for (const [hair, hl, inner, outer, side, id, n] of [
    [hairL, hairlineL, innerL, outerL, 1, "hair-left", 22],
    [hairR, hairlineR, innerR, outerR, -1, "hair-right", 34],
  ]) {
    d.cover(hair);
    d.region("hair", hair, id);
    d.line(hl);
    d.line(inner);
    d.line(outer);
    const edge = [...hl, ...inner.slice(1)];
    strands(d, edge, outer, n, [], side);
  }
  d.line([at(15, -520), at(15, -270)]);

  // ---- 5. arm and hand in front of the hair ------------------------------------------------------
  d.cover(arm);
  d.region("skin", arm, "forearm");
  d.line(armIn);
  d.line(armOut);
  d.line(elbow);
  // bangles at the wrist
  for (let k = 0; k < 3; k++) {
    const t0 = 0.1 + k * 0.075;
    const a0 = lerpPt(armIn[0], armIn.at(-1), t0);
    const b0 = lerpPt(armOut[0], armOut.at(-1), t0);
    const a1 = lerpPt(armIn[0], armIn.at(-1), t0 + 0.05);
    const b1 = lerpPt(armOut[0], armOut.at(-1), t0 + 0.05);
    const ring = crSample(
      [
        a0,
        lerpPt(a0, b0, 0.5).map((v, i) => v + (i ? 10 : 0)),
        b0,
        b1,
        lerpPt(a1, b1, 0.5).map((v, i) => v + (i ? 10 : 0)),
        a1,
      ],
      true,
      4,
    );
    d.cover(ring);
    d.region("jewellery", ring, `bangle-${k + 1}`);
    d.line(ring, { closed: true });
  }
  d.cover(hand);
  d.region("skin", hand, "hand");
  d.line(hand, { closed: true });
  // fingers curled toward her cheek
  for (const [p, q, r] of [
    [
      [1126, 1300],
      [1132, 1336],
      [1126, 1370],
    ],
    [
      [1172, 1298],
      [1176, 1340],
      [1168, 1384],
    ],
    [
      [1214, 1322],
      [1214, 1356],
      [1206, 1396],
    ],
  ])
    d.line(crSample([p, q, r], false, 5), { weight: "fine" });

  // ---- 6. flowers in the hair -------------------------------------------------------------------
  const placed = [occ(hand), occ(arm)];
  const ear = at(-275, 70);
  for (const l of [
    leaf(ear[0] - 30, ear[1] - 70, 140, Math.PI * 1.1, 0.3),
    leaf(ear[0], ear[1] - 40, 120, Math.PI * 1.6, 0.3),
  ]) {
    d.motif(l);
    placed.push(occ(l.outline));
  }
  const earLotus = lotus(ear[0] - 10, ear[1] - 30, 170, -0.45);
  d.motif(earLotus);
  placed.push(occ(earLotus.outline));
  const faceZone = occ(circlePts(mid[0], mid[1] + 90, 330, 32));
  for (const [x, y] of scatter(rand, [hairL, hairR], 36, {
    minGap: 150,
    avoid: [faceZone, ...placed],
    margin: 64,
  })) {
    const r = 34 + rand() * 26;
    d.motif(flower(x, y, r, rand() * 1.3));
    placed.push(occ(circlePts(x, y, r + 7, 20)));
  }
  for (const [x, y] of scatter(rand, [hairL, hairR], 34, {
    minGap: 90,
    avoid: [faceZone, ...placed],
    margin: 24,
  })) {
    const c = crSample(circlePts(x, y, 9, 10), true, 3);
    d.cover(c);
    d.region("flower", c);
    d.line(c, { closed: true, weight: "fine" });
  }
  // a jhumka earring under the lotus
  const jh = at(-268, 175);
  const jhumka = crSample(
    [
      [jh[0] - 26, jh[1] + 10],
      [jh[0], jh[1] - 18],
      [jh[0] + 26, jh[1] + 10],
      [jh[0] + 18, jh[1] + 40],
      [jh[0] - 18, jh[1] + 40],
    ],
    true,
    3,
  );
  d.cover(jhumka);
  d.region("jewellery", jhumka, "jhumka");
  d.line(jhumka, { closed: true });

  // floating flowers in the night
  for (const [x, y, r] of [
    [1200, 260, 34],
    [330, 1000, 30],
    [300, 1350, 38],
    [1760, 2200, 30],
  ])
    d.motif(flower(x, y, r, rand()));

  frame(d);

  // what covers her face: the hair outside the hairline and temples, and her hand
  const maskTop = [...hairlineL.slice().reverse(), ...hairlineR];
  const maskL = innerL.filter((p) => p[1] <= 1420);
  const maskR = innerR.filter((p) => p[1] <= 1260);
  d.region(
    "hairmask",
    [
      ...maskL.slice().reverse(),
      ...maskTop,
      ...maskR,
      [1400, 1260],
      [1400, 380],
      [560, 380],
      [560, 1420],
    ],
    "hairmask",
  );
  d.region("hairmask", hand, "handmask");

  for (const [k, p] of Object.entries(slot)) d.anchor(k, p);
  return d;
}
