/**
 * Writes the PLACEHOLDER artwork for the launch kits and the hidden test kit: feature stamps,
 * motifs, borders and sample cards. Artisans replace these files one for one (same names, same
 * anchors); see docs/kit-authoring.md. Run: node scripts/kits/make-placeholders.mjs
 *
 * Every file follows the artisan SVG rules, so `pnpm kits` validates them exactly like the real
 * drawings.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const KITS = join(root, "src/content/kits");

const f = (n) => Math.round(n * 10) / 10;

function svg({ w = 1000, h = 1000, lines = [], regions = [], anchors = {}, title }) {
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">`,
    `  <title>${title} (placeholder: replace with the artisan drawing)</title>`,
    `  <g id="lines" fill="none" stroke="#000" stroke-width="${w > 1000 ? 8 : 12}" stroke-linecap="round">`,
    ...lines.map((d) => `    <path d="${d}"/>`),
    `  </g>`,
  ];
  if (regions.length) {
    out.push(`  <g id="regions" fill="#ccc" opacity="0.4">`);
    for (const r of regions) out.push(`    <path data-region="${r.r}" d="${r.d}"/>`);
    out.push(`  </g>`);
  }
  const a = Object.entries(anchors);
  if (a.length) {
    out.push(`  <g id="anchors" fill="#e00">`);
    for (const [k, [x, y]] of a)
      out.push(`    <circle id="a-${k}" cx="${f(x)}" cy="${f(y)}" r="8"/>`);
    out.push(`  </g>`);
  }
  out.push(`</svg>`, "");
  return out.join("\n");
}

const circle = (cx, cy, r) =>
  `M${f(cx - r)},${f(cy)} A${r},${r} 0 1 0 ${f(cx + r)},${f(cy)} A${r},${r} 0 1 0 ${f(cx - r)},${f(cy)} Z`;

function write(kit, name, body) {
  const dir = join(KITS, kit, "assets");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), body);
}

// ---------------------------------------------------------------- feature stamps -----------

/** Almond eye. `tail` extends the outer corner (Madhubani flick, Pattachitra long fish eye). */
function eye({ inner, outer, top, bottom, irisR, tail = 0, grow = 0, title }) {
  const [ix, iy] = inner;
  const [ox, oy] = outer;
  // control height so the curve's midpoint passes through the top / bottom anchor
  const cu = f((8 * top[1] - iy - oy) / 6);
  const cl = f((8 * bottom[1] - iy - oy) / 6);
  const upper = `M${ix},${iy} C${f(ix + (ox - ix) * 0.2)},${cu} ${f(ix + (ox - ix) * 0.8)},${cu} ${ox},${oy}`;
  const lower = `C${f(ix + (ox - ix) * 0.8)},${cl} ${f(ix + (ox - ix) * 0.2)},${cl} ${ix},${iy} Z`;
  const almond = `${upper} ${lower}`;
  const iris = [top[0], (top[1] + bottom[1]) / 2];
  const lines = [almond, circle(iris[0], iris[1], irisR)];
  if (tail)
    lines.push(
      `M${ox},${oy} C${ox + tail * 0.4},${oy - 15} ${ox + tail * 0.8},${oy - 25} ${ox + tail},${oy - 40}`,
    );
  // anchors sit `grow` of the way in from the drawn corners, so the stamp draws the eye larger
  // than the person's own (Madhubani's oversized almond)
  const towards = (p, q) => [f(p[0] + (q[0] - p[0]) * grow), f(p[1] + (q[1] - p[1]) * grow)];
  inner = towards(inner, iris);
  outer = towards(outer, iris);
  return svg({
    title,
    lines,
    regions: [
      { r: "eye_white", d: almond },
      { r: "iris", d: circle(iris[0], iris[1], irisR) },
      { r: "pupil", d: circle(iris[0], iris[1], irisR * 0.45) },
    ],
    anchors: { outer, inner, top, bottom, iris },
  });
}

function brow({ thick, title }) {
  const top = `M200,600 C330,${420 - thick} 700,${330 - thick} 880,520`;
  const bottom = `C700,${420 + thick / 2} 380,${470 + thick / 2} 200,600 Z`;
  return svg({
    title,
    lines: [`${top} ${bottom}`],
    regions: [{ r: "brow", d: `${top} ${bottom}` }],
    anchors: {
      inner: [200, 600],
      peak: [550, 385 - thick * 0.6],
      outer: [880, 520],
      under: [550, 470],
    },
  });
}

function nose({ hook, title }) {
  return svg({
    title,
    lines: [
      `M490,100 C478,380 460,${640 - hook} ${500 + hook / 2},760 C590,800 650,815 680,800`,
      `M320,800 C360,840 420,850 460,830`,
    ],
    anchors: {
      bridge: [500, 100],
      tip: [500, 760],
      alaL: [680, 800],
      alaR: [320, 800],
      base: [500, 860],
    },
  });
}

function lips({ bow, title }) {
  const upper = `M200,500 C300,${430 - bow} 420,${390 - bow} 500,430 C580,${390 - bow} 700,${430 - bow} 800,500`;
  const mouth = `M200,500 C400,530 600,530 800,500`;
  const lower = `M200,500 C350,650 650,650 800,500`;
  return svg({
    title,
    lines: [upper, mouth, lower],
    regions: [
      { r: "lip_upper", d: `${upper} C600,530 400,530 200,500 Z` },
      { r: "lip_lower", d: `M200,500 C400,530 600,530 800,500 C650,650 350,650 200,500 Z` },
    ],
    anchors: {
      cornerL: [800, 500],
      cornerR: [200, 500],
      top: [500, 430],
      bottom: [500, 612],
    },
  });
}

function ear({ title }) {
  const outer = `M330,180 C720,40 860,480 660,700 C560,800 600,880 450,860`;
  return svg({
    title,
    lines: [outer, `M450,340 C600,300 650,500 520,560`],
    regions: [{ r: "ear", d: `${outer} C380,640 320,400 330,180 Z` }],
    anchors: { top: [500, 120], lobe: [470, 860], front: [330, 500] },
  });
}

// ---------------------------------------------------------------- motifs -------------------

const MOTIFS = {
  fish: () =>
    svg({
      w: 200,
      h: 200,
      title: "Fish",
      lines: [
        "M20,100 C60,40 130,40 160,100 C130,160 60,160 20,100 Z",
        "M160,100 L190,70 L190,130 Z",
        "M70,70 C85,100 85,100 70,130",
        "M100,65 C115,100 115,100 100,135",
      ],
      regions: [{ r: "fill", d: circle(45, 92, 7) }],
    }),
  peacock: () =>
    svg({
      w: 200,
      h: 200,
      title: "Peacock",
      lines: [
        "M60,150 C60,110 90,95 110,110 C130,125 120,160 90,165 C70,168 60,160 60,150 Z",
        "M110,110 C115,80 105,60 120,40",
        "M120,40 L135,30",
        "M60,150 C30,120 25,80 40,60",
        "M70,165 C30,160 10,130 15,100",
        "M90,165 L80,190",
        "M100,163 L105,190",
      ],
      regions: [
        { r: "fill", d: circle(40, 58, 8) },
        { r: "fill", d: circle(15, 98, 8) },
        { r: "fill", d: circle(125, 32, 6) },
      ],
    }),
  lotus: () =>
    svg({
      w: 200,
      h: 200,
      title: "Lotus",
      lines: [
        "M100,160 C70,120 75,70 100,30 C125,70 130,120 100,160 Z",
        "M100,160 C60,150 35,110 30,80 C60,90 85,120 100,160",
        "M100,160 C140,150 165,110 170,80 C140,90 115,120 100,160",
        "M40,170 C80,180 120,180 160,170",
      ],
    }),
  dot: () =>
    svg({
      w: 100,
      h: 100,
      title: "Dot",
      lines: ["M50,50 L50.5,50"],
      regions: [{ r: "fill", d: circle(50, 50, 30) }],
    }),
  dash: () => svg({ w: 100, h: 100, title: "Dash", lines: ["M15,50 L85,50"] }),
  leaf: () =>
    svg({
      w: 100,
      h: 100,
      title: "Vine leaf",
      lines: ["M0,50 L100,50", "M50,50 C55,25 70,15 85,15 C80,35 70,45 50,50"],
      regions: [{ r: "fill", d: "M50,50 C55,25 70,15 85,15 C80,35 70,45 50,50 Z" }],
    }),
  "triangle-figure": () =>
    svg({
      w: 200,
      h: 200,
      title: "Warli figure",
      lines: [
        circle(100, 35, 18),
        "M70,60 L130,60 L100,105 Z",
        "M100,105 L70,150 L130,150 Z",
        "M70,60 L45,100 L35,80",
        "M130,60 L155,100 L165,80",
        "M85,150 L75,190",
        "M115,150 L125,190",
      ],
      regions: [
        { r: "fill", d: circle(100, 35, 18) },
        { r: "fill", d: "M70,60 L130,60 L100,105 Z" },
        { r: "fill", d: "M100,105 L70,150 L130,150 Z" },
      ],
    }),
  "tarpa-circle": () => {
    const lines = [circle(100, 100, 85)];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const x = 100 + Math.cos(a) * 70;
      const y = 100 + Math.sin(a) * 70;
      lines.push(circle(x, y, 6));
      lines.push(`M${f(x)},${f(y + 6)} L${f(x)},${f(y + 20)}`);
    }
    return svg({ w: 200, h: 200, title: "Tarpa dance circle", lines });
  },
  necklace: () =>
    svg({
      w: 200,
      h: 200,
      title: "Necklace",
      lines: ["M20,40 C40,150 160,150 180,40", "M100,125 L100,160", circle(100, 172, 14)],
      regions: [
        { r: "fill", d: circle(60, 112, 7) },
        { r: "fill", d: circle(140, 112, 7) },
        { r: "fill", d: circle(100, 125, 8) },
      ],
    }),
  jhumka: () =>
    svg({
      w: 200,
      h: 200,
      title: "Jhumka earring",
      lines: [
        circle(100, 40, 20),
        "M100,60 L100,80",
        "M60,140 C60,90 140,90 140,140 Z",
        "M70,140 L70,165",
        "M100,140 L100,170",
        "M130,140 L130,165",
      ],
      regions: [{ r: "fill", d: circle(100, 40, 10) }],
    }),
  "maang-tikka": () =>
    svg({
      w: 200,
      h: 200,
      title: "Maang tikka",
      lines: ["M100,10 L100,100", "M100,100 C70,110 70,160 100,180 C130,160 130,110 100,100 Z"],
      regions: [{ r: "fill", d: circle(100, 140, 14) }],
    }),
  flower: () => {
    const lines = [circle(100, 100, 22)];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      lines.push(
        `M${f(100 + c * 22)},${f(100 + s * 22)} C${f(100 + c * 50 - s * 18)},${f(100 + s * 50 + c * 18)} ${f(100 + c * 80)},${f(100 + s * 80)} ${f(100 + c * 80)},${f(100 + s * 80)} C${f(100 + c * 80)},${f(100 + s * 80)} ${f(100 + c * 50 + s * 18)},${f(100 + s * 50 - c * 18)} ${f(100 + c * 22)},${f(100 + s * 22)}`,
      );
    }
    return svg({
      w: 200,
      h: 200,
      title: "Flower",
      lines,
      regions: [{ r: "fill", d: circle(100, 100, 12) }],
    });
  },
  square: () =>
    svg({
      w: 100,
      h: 100,
      title: "Test square",
      lines: ["M20,20 H80 V80 H20 Z"],
      regions: [{ r: "fill", d: "M35,35 H65 V65 H35 Z" }],
    }),
};

// ---------------------------------------------------------------- borders ------------------

const W = 2048;
const H = 2560;
const rect = (m) => `M${m},${m} H${W - m} V${H - m} H${m} Z`;

/** A band between two rectangles split into teeth (triangles) or tiles, each its own region. */
function border({ outer, inner, kind, count, title }) {
  const lines = [rect(outer), rect(inner)];
  const regions = [];
  const band = (x0, y0, x1, y1, n, horizontal) => {
    for (let k = 0; k < n; k++) {
      const t0 = k / n;
      const t1 = (k + 1) / n;
      let d;
      if (horizontal) {
        const a = x0 + (x1 - x0) * t0;
        const b = x0 + (x1 - x0) * t1;
        if (kind === "teeth") d = `M${f(a)},${y1} L${f((a + b) / 2)},${y0} L${f(b)},${y1} Z`;
        else d = circle((a + b) / 2, (y0 + y1) / 2, Math.min(b - a, Math.abs(y1 - y0)) * 0.35);
      } else {
        const a = y0 + (y1 - y0) * t0;
        const b = y0 + (y1 - y0) * t1;
        if (kind === "teeth") d = `M${x1},${f(a)} L${x0},${f((a + b) / 2)} L${x1},${f(b)} Z`;
        else d = circle((x0 + x1) / 2, (a + b) / 2, Math.min(b - a, Math.abs(x1 - x0)) * 0.35);
      }
      lines.push(d);
      regions.push({ r: "border", d });
    }
  };
  const ny = Math.round((count * (H - 2 * inner)) / (W - 2 * inner));
  band(inner, outer, W - inner, inner, count, true);
  band(inner, H - outer, W - inner, H - inner, count, true);
  band(outer, inner, inner, H - inner, ny, false);
  band(W - outer, inner, W - inner, H - inner, ny, false);
  regions.push({ r: "window", d: rect(inner) });
  return svg({ w: W, h: H, title, lines, regions });
}

// ---------------------------------------------------------------- samples ------------------

function sample({ bg, line, accents, label }) {
  const [a, b, c] = accents;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000">`,
    `  <title>${label} sample (placeholder: replace with a finished painting, 800x1000)</title>`,
    `  <rect width="800" height="1000" fill="${bg}"/>`,
    `  <rect x="30" y="30" width="740" height="940" fill="none" stroke="${line}" stroke-width="10"/>`,
    `  <rect x="70" y="70" width="660" height="860" fill="none" stroke="${line}" stroke-width="4"/>`,
    `  <ellipse cx="400" cy="420" rx="170" ry="210" fill="${a}" stroke="${line}" stroke-width="8"/>`,
    `  <path d="M230,400 C230,180 570,180 570,400 C520,280 280,280 230,400 Z" fill="${line}"/>`,
    `  <path d="M300,420 C330,390 370,390 390,420 C370,440 330,440 300,420 Z" fill="#fff" stroke="${line}" stroke-width="6"/>`,
    `  <path d="M410,420 C430,390 470,390 500,420 C470,440 430,440 410,420 Z" fill="#fff" stroke="${line}" stroke-width="6"/>`,
    `  <path d="M350,540 C380,560 420,560 450,540" fill="none" stroke="${b}" stroke-width="12"/>`,
    `  <path d="M180,930 C200,700 600,700 620,930 Z" fill="${c}" stroke="${line}" stroke-width="8"/>`,
    `</svg>`,
    "",
  ].join("\n");
}

// ---------------------------------------------------------------- kits ---------------------

const STAMPS = {
  madhubani: {
    "eye-left.svg": eye({
      inner: [150, 520],
      outer: [850, 500],
      top: [500, 300],
      bottom: [500, 680],
      irisR: 150,
      grow: 0.22,
      tail: 110,
      title: "Madhubani large almond eye (subject's left)",
    }),
    "brow-left.svg": brow({ thick: 60, title: "Madhubani bold brow arc (subject's left)" }),
    "nose.svg": nose({ hook: 80, title: "Madhubani nose" }),
    "lips.svg": lips({ bow: 30, title: "Madhubani lips" }),
    "ear.svg": ear({ title: "Madhubani ear" }),
  },
  pattachitra: {
    "eye-left.svg": eye({
      inner: [80, 540],
      outer: [800, 480],
      top: [430, 380],
      bottom: [430, 600],
      irisR: 95,
      grow: 0.15,
      tail: 180,
      title: "Pattachitra elongated eye (subject's left)",
    }),
    "brow-left.svg": brow({ thick: 20, title: "Pattachitra brow (subject's left)" }),
    "nose.svg": nose({ hook: 140, title: "Pattachitra nose" }),
    "lips.svg": lips({ bow: 50, title: "Pattachitra lips" }),
    "ear.svg": ear({ title: "Pattachitra ear" }),
  },
  "zz-test": {
    "eye-left.svg": eye({
      inner: [200, 500],
      outer: [800, 500],
      top: [500, 350],
      bottom: [500, 650],
      irisR: 120,
      title: "Test eye",
    }),
    "brow-left.svg": brow({ thick: 0, title: "Test brow" }),
  },
};

const KIT_MOTIFS = {
  madhubani: ["fish", "peacock", "lotus", "dot"],
  warli: ["triangle-figure", "tarpa-circle", "dot", "dash"],
  pattachitra: ["necklace", "jhumka", "maang-tikka", "flower", "leaf"],
  "zz-test": ["square", "dot", "dash"],
  classic: [],
};

for (const [kit, files] of Object.entries(STAMPS))
  for (const [n, body] of Object.entries(files)) write(kit, n, body);
for (const [kit, ids] of Object.entries(KIT_MOTIFS))
  for (const id of ids) write(kit, `motif-${id}.svg`, MOTIFS[id]());

write(
  "madhubani",
  "border.svg",
  border({ outer: 40, inner: 150, kind: "teeth", count: 24, title: "Madhubani border" }),
);
write(
  "warli",
  "border.svg",
  border({ outer: 40, inner: 120, kind: "teeth", count: 30, title: "Warli border" }),
);
write(
  "pattachitra",
  "border.svg",
  border({ outer: 40, inner: 200, kind: "tiles", count: 12, title: "Pattachitra floral border" }),
);
write(
  "zz-test",
  "border.svg",
  border({ outer: 30, inner: 100, kind: "tiles", count: 8, title: "Test border" }),
);

write(
  "madhubani",
  "sample.svg",
  sample({
    bg: "#F6EEDC",
    line: "#1B1B1B",
    accents: ["#E3A21A", "#C1272D", "#3E7B3A"],
    label: "Madhubani",
  }),
);
write(
  "warli",
  "sample.svg",
  sample({
    bg: "#8B3A2B",
    line: "#F4EFE6",
    accents: ["#8B3A2B", "#F4EFE6", "#8B3A2B"],
    label: "Warli",
  }),
);
write(
  "pattachitra",
  "sample.svg",
  sample({
    bg: "#FAF7F0",
    line: "#111111",
    accents: ["#F1C40F", "#C0392B", "#2C4F8C"],
    label: "Pattachitra",
  }),
);
write(
  "classic",
  "sample.svg",
  sample({
    bg: "#FBF7EF",
    line: "#1E1A1A",
    accents: ["#E8B48F", "#C96A6A", "#1F6F8B"],
    label: "Classic",
  }),
);
write(
  "zz-test",
  "sample.svg",
  sample({
    bg: "#FFFFFF",
    line: "#000000",
    accents: ["#CCCCCC", "#999999", "#666666"],
    label: "Test",
  }),
);

console.log("placeholder assets written to src/content/kits/*/assets");
