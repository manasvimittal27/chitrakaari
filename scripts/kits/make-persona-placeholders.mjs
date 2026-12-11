/**
 * Writes PLACEHOLDER persona templates (src/content/personas/<slug>/): persona.json plus a
 * default template and a Warli variant, 2048 x 2560. Artisans replace the SVGs one for one (same
 * anchors, same region kinds); see docs/kit-authoring.md (Personas).
 * Run: node scripts/kits/make-persona-placeholders.mjs
 *
 * The face slot is left empty: Rekha draws the person's head into it. Nothing is drawn over the
 * face; the neck starts just under the chin anchor.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const OUT = join(root, "src/content/personas");
const W = 2048;
const H = 2560;
const f = (n) => Math.round(n * 10) / 10;
const P = (pts, close = true) =>
  `M${pts.map(([x, y]) => `${f(x)},${f(y)}`).join(" L")}${close ? " Z" : ""}`;
const circle = (cx, cy, r) =>
  `M${f(cx - r)},${f(cy)} A${f(r)},${f(r)} 0 1 0 ${f(cx + r)},${f(cy)} A${f(r)},${f(r)} 0 1 0 ${f(cx - r)},${f(cy)} Z`;
const ellipse = (cx, cy, rx, ry) =>
  `M${f(cx - rx)},${f(cy)} A${f(rx)},${f(ry)} 0 1 0 ${f(cx + rx)},${f(cy)} A${f(rx)},${f(ry)} 0 1 0 ${f(cx - rx)},${f(cy)} Z`;

function svg({ title, lines, regions, anchors }) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">`,
    `  <title>${title} (placeholder: replace with the artisan drawing)</title>`,
    `  <g id="regions" fill="#ddd" opacity="0.5">`,
    ...regions.map((r) => `    <path data-region="${r.r}" d="${r.d}"/>`),
    `  </g>`,
    `  <g id="lines" fill="none" stroke="#000" stroke-width="8" stroke-linecap="round">`,
    ...lines.map((d) => `    <path d="${d}"/>`),
    `  </g>`,
    `  <g id="anchors" fill="#e00">`,
    ...Object.entries(anchors).map(
      ([k, [x, y]]) => `    <circle id="a-${k}" cx="${f(x)}" cy="${f(y)}" r="10"/>`,
    ),
    `  </g>`,
    `</svg>`,
    "",
  ].join("\n");
}

/** The face slot: subject's left eye is on the image right. */
function slot(cx, eyeY, iod) {
  return {
    eyeL: [cx + iod / 2, eyeY],
    eyeR: [cx - iod / 2, eyeY],
    chin: [cx, eyeY + 1.75 * iod],
    hairline: [cx, eyeY - 1.1 * iod],
  };
}

// ---------------------------------------------------------------- bodies -------------------

/** Natural body under the slot: neck (skin) and a garment (attire). */
function body(s, iod, { bottom = 2440, wide = 1 } = {}) {
  const cx = s.chin[0];
  const cy = s.chin[1];
  const nw = 0.42 * iod;
  const sh = cy + 0.75 * iod;
  const sw = 1.95 * iod * wide;
  const neck = P([
    [cx - nw, cy - 0.45 * iod],
    [cx + nw, cy - 0.45 * iod],
    [cx + nw, sh + 0.2 * iod],
    [cx - nw, sh + 0.2 * iod],
  ]);
  const garment = [
    `M${f(cx - nw)},${f(sh)}`,
    `C${f(cx - sw * 0.6)},${f(sh)} ${f(cx - sw)},${f(sh + 0.1 * iod)} ${f(cx - sw)},${f(sh + 0.9 * iod)}`,
    `L${f(cx - sw * 0.92)},${bottom} L${f(cx + sw * 0.92)},${bottom} L${f(cx + sw)},${f(sh + 0.9 * iod)}`,
    `C${f(cx + sw)},${f(sh + 0.1 * iod)} ${f(cx + sw * 0.6)},${f(sh)} ${f(cx + nw)},${f(sh)}`,
    `C${f(cx + nw * 0.6)},${f(sh + 0.5 * iod)} ${f(cx - nw * 0.6)},${f(sh + 0.5 * iod)} ${f(cx - nw)},${f(sh)} Z`,
  ].join(" ");
  return {
    lines: [
      `M${f(cx - nw)},${f(cy - 0.12 * iod)} L${f(cx - nw)},${f(sh)}`,
      `M${f(cx + nw)},${f(cy - 0.12 * iod)} L${f(cx + nw)},${f(sh)}`,
      garment,
      `M${f(cx)},${f(sh + 0.38 * iod)} L${f(cx)},${bottom}`,
    ],
    regions: [
      { r: "skin", d: neck },
      { r: "attire", d: garment },
    ],
  };
}

/** Warli body: inverted-triangle torso, triangle skirt, stick arms and legs. */
function warliBody(s, iod, { bottom = 2440 } = {}) {
  const cx = s.chin[0];
  const cy = s.chin[1];
  const top = cy + 0.25 * iod;
  const waist = top + 2.3 * iod;
  const hem = Math.min(bottom - 0.9 * iod, waist + 1.9 * iod);
  const torso = P([
    [cx - 1.3 * iod, top],
    [cx + 1.3 * iod, top],
    [cx, waist],
  ]);
  const skirt = P([
    [cx, waist],
    [cx + 1.1 * iod, hem],
    [cx - 1.1 * iod, hem],
  ]);
  return {
    lines: [
      `M${f(cx)},${f(cy - 0.05 * iod)} L${f(cx)},${f(top)}`,
      torso,
      skirt,
      P(
        [
          [cx - 1.25 * iod, top + 0.1 * iod],
          [cx - 1.9 * iod, top + 1.1 * iod],
          [cx - 1.2 * iod, top + 1.8 * iod],
        ],
        false,
      ),
      P(
        [
          [cx + 1.25 * iod, top + 0.1 * iod],
          [cx + 1.9 * iod, top + 1.1 * iod],
          [cx + 1.2 * iod, top + 1.8 * iod],
        ],
        false,
      ),
      P(
        [
          [cx - 0.4 * iod, hem],
          [cx - 0.5 * iod, bottom],
          [cx - 0.9 * iod, bottom],
        ],
        false,
      ),
      P(
        [
          [cx + 0.4 * iod, hem],
          [cx + 0.5 * iod, bottom],
          [cx + 0.9 * iod, bottom],
        ],
        false,
      ),
    ],
    regions: [
      { r: "attire", d: torso },
      { r: "attire", d: skirt },
    ],
  };
}

/** A drawn partner: whole head (the template's own face, not the person's), hair and body. */
function partner(cx, eyeY, iod, warli, extra = {}) {
  const s = slot(cx, eyeY, iod);
  const hy = eyeY + 0.35 * iod;
  if (warli) {
    const r = 1.05 * iod;
    const b = warliBody(s, iod);
    return {
      lines: [circle(cx, hy, r), ...b.lines],
      regions: [{ r: "skin", d: circle(cx, hy, r) }, ...b.regions],
    };
  }
  const rx = 1.05 * iod;
  const ry = 1.45 * iod;
  const head = ellipse(cx, hy, rx, ry);
  const hair = [
    `M${f(cx - rx * 1.08)},${f(hy + 0.1 * iod)}`,
    `C${f(cx - rx * 1.2)},${f(hy - ry * 1.35)} ${f(cx + rx * 1.2)},${f(hy - ry * 1.35)} ${f(cx + rx * 1.08)},${f(hy + 0.1 * iod)}`,
    `C${f(cx + rx * 0.8)},${f(hy - ry * 0.55)} ${f(cx - rx * 0.8)},${f(hy - ry * 0.55)} ${f(cx - rx * 1.08)},${f(hy + 0.1 * iod)} Z`,
  ].join(" ");
  const eye = (x) =>
    `M${f(x - 0.28 * iod)},${f(eyeY)} C${f(x - 0.1 * iod)},${f(eyeY - 0.16 * iod)} ${f(x + 0.1 * iod)},${f(eyeY - 0.16 * iod)} ${f(x + 0.28 * iod)},${f(eyeY)} C${f(x + 0.1 * iod)},${f(eyeY + 0.12 * iod)} ${f(x - 0.1 * iod)},${f(eyeY + 0.12 * iod)} ${f(x - 0.28 * iod)},${f(eyeY)} Z`;
  const b = body(s, iod, extra);
  return {
    lines: [
      head,
      hair,
      eye(cx - iod / 2),
      eye(cx + iod / 2),
      circle(cx - iod / 2, eyeY, 0.07 * iod),
      circle(cx + iod / 2, eyeY, 0.07 * iod),
      `M${f(cx)},${f(eyeY + 0.2 * iod)} C${f(cx - 0.1 * iod)},${f(eyeY + 0.6 * iod)} ${f(cx + 0.15 * iod)},${f(eyeY + 0.75 * iod)} ${f(cx)},${f(eyeY + 0.8 * iod)}`,
      `M${f(cx - 0.35 * iod)},${f(eyeY + 1.15 * iod)} C${f(cx - 0.1 * iod)},${f(eyeY + 1.3 * iod)} ${f(cx + 0.1 * iod)},${f(eyeY + 1.3 * iod)} ${f(cx + 0.35 * iod)},${f(eyeY + 1.15 * iod)}`,
      ...b.lines,
    ],
    regions: [...b.regions, { r: "skin", d: head }, { r: "hair", d: hair }],
  };
}

// ---------------------------------------------------------------- headwear and props -------

/** Crown above the hairline; its lower band hides the person's hair (hairmask). */
function crown(s, iod) {
  const cx = s.hairline[0];
  const base = s.hairline[1] + 0.15 * iod;
  const w = 1.15 * iod;
  const top = base - 1.0 * iod;
  const pts = [[cx - w, base]];
  for (let i = 0; i <= 6; i++) {
    const x = cx - w + ((2 * w) / 6) * i;
    pts.push([x, i % 2 ? top + 0.35 * iod : top]);
  }
  pts.push([cx + w, base]);
  const d = P(pts);
  const mask = P([
    [cx - w * 1.05, base + 0.05 * iod],
    [cx + w * 1.05, base + 0.05 * iod],
    [cx + w * 1.05, top - 0.1 * iod],
    [cx - w * 1.05, top - 0.1 * iod],
  ]);
  const gem = circle(cx, base - 0.35 * iod, 0.14 * iod);
  return {
    lines: [d, gem, `M${f(cx - w)},${f(base - 0.15 * iod)} L${f(cx + w)},${f(base - 0.15 * iod)}`],
    regions: [
      { r: "headwear", d },
      { r: "jewel", d: gem },
      { r: "hairmask", d: mask },
    ],
  };
}

/** Cricket cap: dome and brim; the dome hides the person's hair. */
function cap(s, iod) {
  const cx = s.hairline[0];
  const base = s.hairline[1] + 0.3 * iod;
  const w = 1.25 * iod;
  const dome = [
    `M${f(cx - w)},${f(base)}`,
    `C${f(cx - w)},${f(base - 1.25 * iod)} ${f(cx + w)},${f(base - 1.25 * iod)} ${f(cx + w)},${f(base)} Z`,
  ].join(" ");
  const brim = [
    `M${f(cx - w * 1.02)},${f(base)}`,
    `C${f(cx - w * 0.5)},${f(base + 0.22 * iod)} ${f(cx + w * 0.9)},${f(base + 0.22 * iod)} ${f(cx + w * 1.55)},${f(base + 0.05 * iod)}`,
    `C${f(cx + w * 1.2)},${f(base - 0.12 * iod)} ${f(cx + w * 0.4)},${f(base - 0.1 * iod)} ${f(cx - w * 1.02)},${f(base)} Z`,
  ].join(" ");
  return {
    lines: [dome, brim, `M${f(cx)},${f(base - 0.94 * iod)} L${f(cx)},${f(base - 0.05 * iod)}`],
    regions: [
      { r: "headwear", d: dome },
      { r: "headwear", d: brim },
      { r: "hairmask", d: dome },
    ],
  };
}

function garland(s, iod) {
  const cx = s.chin[0];
  const y0 = s.chin[1] + 0.7 * iod;
  const lines = [];
  const regions = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const a = Math.PI * (0.15 + 0.7 * t);
    const x = cx - Math.cos(a) * 1.15 * iod;
    const y = y0 + Math.sin(a) * 1.1 * iod;
    const d = circle(x, y, 0.13 * iod);
    lines.push(d);
    regions.push({ r: "jewel", d });
  }
  return { lines, regions };
}

const PROPS = {
  umbrella(cxs) {
    const cx = (cxs[0] + cxs[1]) / 2;
    const y = 330;
    const r = 760;
    const canopy = `M${cx - r},${y + 420} C${cx - r},${y - 140} ${cx + r},${y - 140} ${cx + r},${y + 420} Z`;
    const rain = [];
    for (let i = 0; i < 9; i++) {
      const x = 180 + i * 210;
      rain.push(`M${x},${f(1500 + (i % 3) * 120)} L${x - 30},${f(1600 + (i % 3) * 120)}`);
    }
    return {
      lines: [
        canopy,
        `M${cx},${y + 420} L${cx},1500 C${cx},1580 ${cx - 90},1580 ${cx - 90},1500`,
        ...rain,
      ],
      regions: [
        { r: "prop", d: canopy },
        { r: "ground", d: ellipse(cx, 2470, 900, 70) },
      ],
      extraLines: [ellipse(cx, 2470, 900, 70)],
    };
  },
  chai() {
    const cup = (x) => `M${x - 70},1960 L${x + 70},1960 L${x + 50},2120 L${x - 50},2120 Z`;
    const rail = `M60,1900 L1988,1900`;
    return {
      lines: [
        cup(820),
        cup(1230),
        rail,
        `M60,2140 L1988,2140`,
        ...[200, 500, 1550, 1850].map((x) => `M${x},1900 L${x},2140`),
      ],
      regions: [
        { r: "prop", d: cup(820) },
        { r: "prop", d: cup(1230) },
        { r: "scene", d: "M60,1900 L1988,1900 L1988,2140 L60,2140 Z" },
      ],
    };
  },
  kitchen(cxs) {
    const cx = cxs[0];
    const pot = `M${cx + 380},1900 C${cx + 380},2160 ${cx + 760},2160 ${cx + 760},1900 Z`;
    const ladle = `M${cx - 420},1500 L${cx - 420},2050`;
    return {
      lines: [pot, ladle, ellipse(cx - 420, 2100, 70, 50), `M${cx + 350},1900 L${cx + 790},1900`],
      regions: [
        { r: "prop", d: pot },
        { r: "prop", d: ellipse(cx - 420, 2100, 70, 50) },
      ],
    };
  },
  newspaper(cxs) {
    const cx = cxs[0];
    const d = `M${cx - 420},1620 L${cx + 420},1580 L${cx + 440},2160 L${cx - 400},2200 Z`;
    const text = [];
    for (let i = 0; i < 6; i++)
      text.push(`M${cx - 330},${1720 + i * 70} L${cx + 330},${1690 + i * 70}`);
    return { lines: [d, ...text], regions: [{ r: "prop", d }] };
  },
  cape(cxs) {
    const cx = cxs[0];
    const d = `M${cx - 330},1400 L${cx - 760},2440 L${cx + 760},2440 L${cx + 330},1400 Z`;
    const badge = P([
      [cx, 1560],
      [cx + 110, 1680],
      [cx, 1800],
      [cx - 110, 1680],
    ]);
    return {
      lines: [d, badge],
      regions: [
        { r: "attire", d },
        { r: "jewel", d: badge },
      ],
      behind: true,
    };
  },
  cricket(cxs) {
    const cx = cxs[0];
    const bat = P([
      [cx + 560, 1350],
      [cx + 640, 1350],
      [cx + 700, 2350],
      [cx + 540, 2350],
    ]);
    return {
      lines: [bat, circle(cx - 600, 2250, 60)],
      regions: [
        { r: "prop", d: bat },
        { r: "prop", d: circle(cx - 600, 2250, 60) },
      ],
    };
  },
  sun() {
    return {
      lines: [circle(1750, 300, 110)],
      regions: [{ r: "scene", d: circle(1750, 300, 110) }],
    };
  },
};

// ---------------------------------------------------------------- personas -----------------

const CREDITS = {
  artistName: "Placeholder (artisan to be commissioned)",
  artistLocation: "India",
  royaltyPercent: 0,
  consentRecorded: false,
};

const PERSONAS = [
  {
    slug: "raja-rani",
    name: "Raja and Rani",
    description: "The two of you crowned, side by side, like a royal court painting.",
    category: "couple",
    relationships: ["partner"],
    hair: "under-headwear",
    couple: true,
    head: crown,
    partnerHead: crown,
    props: ["sun"],
    tags: ["royal", "crown"],
  },
  {
    slug: "bride-groom",
    name: "Bride and Groom",
    description: "Wedding day garlands for the two of you, drawn in the folk style.",
    category: "couple",
    relationships: ["partner"],
    hair: "full",
    couple: true,
    garland: true,
    props: [],
    tags: ["wedding", "garland"],
  },
  {
    slug: "monsoon-walk",
    name: "Monsoon Walk",
    description: "Sharing one umbrella in the first rain of the season.",
    category: "couple",
    relationships: ["partner", "friend"],
    hair: "full",
    couple: true,
    props: ["umbrella"],
    tags: ["rain", "umbrella"],
  },
  {
    slug: "chai-terrace",
    name: "Chai on the Terrace",
    description: "Two cups of chai on the terrace railing at dusk.",
    category: "couple",
    relationships: ["partner", "friend", "sibling"],
    hair: "full",
    couple: true,
    props: ["chai"],
    tags: ["chai", "terrace"],
  },
  {
    slug: "kitchen-queen",
    name: "Kitchen Queen",
    description: "Ladle in hand and the pot on the boil: the ruler of the kitchen.",
    category: "family",
    relationships: ["parent", "grandparent", "sibling", "myself"],
    hair: "full",
    props: ["kitchen"],
    tags: ["kitchen", "cooking"],
  },
  {
    slug: "morning-newspaper",
    name: "Morning Newspaper",
    description: "The first read of the day, before anyone else gets the paper.",
    category: "family",
    relationships: ["parent", "grandparent"],
    hair: "full",
    props: ["newspaper", "sun"],
    tags: ["newspaper", "morning"],
  },
  {
    slug: "desi-superhero",
    name: "Desi Superhero",
    description: "Cape on, chest out: everyday hero of the household.",
    category: "fun",
    relationships: ["partner", "parent", "grandparent", "sibling", "friend", "myself"],
    hair: "full",
    props: ["cape"],
    tags: ["hero", "cape"],
  },
  {
    slug: "cricket-captain",
    name: "Cricket Captain",
    description: "Cap on, bat ready, leading the gully team out to bat.",
    category: "fun",
    relationships: ["parent", "sibling", "friend", "myself"],
    hair: "under-headwear",
    head: cap,
    props: ["cricket"],
    tags: ["cricket", "sport"],
  },
];

function template(p, warli) {
  const iod = p.couple ? 190 : 230;
  const eyeY = p.couple ? 900 : 860;
  const cxs = p.couple ? [700, 1360] : [W / 2];
  const wide = p.couple ? 0.75 : 1;
  const s = slot(cxs[0], eyeY, iod);
  const behind = { lines: [], regions: [] };
  const lines = [];
  const regions = [];
  const add = (part, into = { lines, regions }) => {
    into.lines.push(...part.lines, ...(part.extraLines ?? []));
    into.regions.push(...part.regions);
  };
  for (const name of p.props) {
    const prop = PROPS[name](cxs);
    add(prop, prop.behind ? behind : { lines, regions });
  }
  lines.unshift(...behind.lines);
  regions.unshift(...behind.regions);
  add(warli ? warliBody(s, iod) : body(s, iod, { wide }));
  if (p.head) add(p.head(s, iod));
  if (p.garland && !warli) add(garland(s, iod));
  if (p.couple) {
    add(partner(cxs[1], eyeY, iod, warli, { wide }));
    const ps = slot(cxs[1], eyeY, iod);
    const hs = { ...ps, hairline: [cxs[1], eyeY - 1.25 * iod] };
    if (p.partnerHead) {
      const h = p.partnerHead(hs, iod);
      add({ lines: h.lines, regions: h.regions.filter((r) => r.r !== "hairmask") });
    }
    if (p.garland && !warli) add(garland(ps, iod));
  }
  return svg({
    title: `${p.name}${warli ? " (Warli)" : ""}`,
    lines,
    regions,
    anchors: s,
  });
}

for (const p of PERSONAS) {
  const dir = join(OUT, p.slug);
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "assets/default.svg"), template(p, false));
  writeFileSync(join(dir, "assets/warli.svg"), template(p, true));
  const json = {
    v: 1,
    slug: p.slug,
    name: p.name,
    description: p.description,
    category: p.category,
    relationships: p.relationships,
    templates: { default: "assets/default.svg", warli: "assets/warli.svg" },
    excludeKits: [],
    hair: p.hair,
    tags: p.tags,
    contentAttested: true,
    credits: CREDITS,
    hidden: false,
  };
  writeFileSync(join(dir, "persona.json"), JSON.stringify(json, null, 2) + "\n");
}
console.log(`wrote ${PERSONAS.length} placeholder personas`);
