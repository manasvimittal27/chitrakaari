/**
 * Writes the Kamalini PLACEHOLDER templates (original drawings by Chitrakaari, generated from
 * code so they are reproducible) into src/content/personas/kamalini-<name>/, plus coloured
 * previews into tmp/kamalini/ when run with --preview. An artist replaces the SVGs one for one;
 * see docs/template-format.md.
 * Run: node scripts/kits/make-kamalini.mjs [--preview]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import sharp from "sharp";

import { crPath, pathD } from "./kamalini/geom.mjs";
import { dreaming } from "./kamalini/dreaming.mjs";
import { flower, leaf, lotus } from "./kamalini/motifs.mjs";
import { lotusPond } from "./kamalini/lotus-pond.mjs";

const root = resolve(import.meta.dirname, "../..");
const preview = process.argv.includes("--preview");

const PLAN = {
  background: ["#2F3A22", "#151311"],
  saree: ["#F3E3C3"],
  border: ["#C8643B", "#D99A3E"],
  skin: ["#D9A27A"],
  hair: ["#231D19"],
  flower: ["#F3E3C3", "#E8907A", "#D99A3E", "#C8643B"],
  lotus: ["#E8907A", "#F3E3C3", "#C8643B"],
  leaf: ["#6E7B4E", "#2F3A22"],
  jewellery: ["#C9A24A"],
};

function colours() {
  const n = {};
  return (r) => {
    if (r.kind === "hairmask") return null;
    const list = PLAN[r.kind] ?? ["#ddd"];
    if (r.id === "night") return "#1d241a";
    if (r.kind === "background" && r.id.startsWith("background")) return "#F3E3C3";
    if (r.id === "pond") return "#2F3A22";
    if (r.kind === "border" && r.id.startsWith("frame")) return "#C8643B";
    const k = (n[r.kind] = (n[r.kind] ?? -1) + 1);
    return list[k % list.length];
  };
}

const templates = [
  { slug: "kamalini-dreaming", file: "dreaming.svg", draw: dreaming },
  { slug: "kamalini-lotus-pond", file: "lotus-pond.svg", draw: lotusPond },
];

for (const t of templates) {
  const d = t.draw();
  const dir = join(root, "src/content/personas", t.slug, "assets");
  mkdirSync(dir, { recursive: true });
  const svg = d.toSvg();
  writeFileSync(join(dir, t.file), svg);
  console.log(
    `${t.slug}: ${(svg.length / 1024).toFixed(0)} KB, ${d.lines.length} lines, ${d.regions.length} regions`,
  );
  if (preview) {
    const out = join(root, "tmp/kamalini");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `${t.slug}.svg`), d.toPreview(colours()));
    writeFileSync(
      join(out, `${t.slug}-lines.svg`),
      d.toPreview(() => null),
    );
  }
}

// ---- stamps (studio motifs), viewBox 0 0 200 200 ------------------------------------------
const kitAssets = join(root, "src/content/kits/kamalini/assets");
function motifSvg(title, m) {
  const lines = m.parts.flatMap((p) => p.lines);
  const body = lines
    .map((l) => `    <path d="${l.pts.length === 2 ? crPath(l.pts) : pathD(l.pts, l.closed, 6)}"/>`)
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <title>${title} (Kamalini placeholder by Chitrakaari)</title>
  <g id="lines" fill="none" stroke="#151311" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
${body}
  </g>
</svg>
`;
}
writeFileSync(
  join(kitAssets, "motif-flower.svg"),
  motifSvg("Five-petal flower", flower(100, 100, 88, -Math.PI / 2)),
);
writeFileSync(join(kitAssets, "motif-lotus.svg"), motifSvg("Lotus", lotus(100, 170, 160, 0)));
writeFileSync(
  join(kitAssets, "motif-leaf.svg"),
  motifSvg("Leaf", leaf(40, 170, 175, -Math.PI / 4, 0.3)),
);

// ---- kit sample: Lotus pond, coloured, with a simple sleeping face -------------------------
{
  const d = lotusPond();
  const face = sampleFace();
  const svg = d.toPreview(colours(), { face });
  await sharp(Buffer.from(svg), { density: 72 })
    .resize(800, 1000)
    .webp({ quality: 82 })
    .toFile(join(kitAssets, "sample.webp"));
}

function sampleFace() {
  const P = (pts, close = false) => crPath(pts, close);
  const ink = (w = 4.5) =>
    `fill="none" stroke="#151311" stroke-width="${w}" stroke-linecap="round"`;
  return [
    `<path d="${P(
      [
        [790, 960],
        [800, 1180],
        [870, 1360],
        [1024, 1450],
        [1178, 1360],
        [1248, 1180],
        [1258, 960],
        [1150, 790],
        [1024, 735],
        [898, 790],
      ],
      true,
    )}" fill="#D9A27A"/>`,
    `<path d="${P([
      [830, 1010],
      [900, 1036],
      [968, 1010],
    ])}" ${ink()}/>`,
    `<path d="${P([
      [1080, 1010],
      [1148, 1036],
      [1218, 1010],
    ])}" ${ink()}/>`,
    `<path d="${P([
      [830, 950],
      [900, 925],
      [968, 945],
    ])}" ${ink(3.8)}/>`,
    `<path d="${P([
      [1080, 945],
      [1148, 925],
      [1218, 950],
    ])}" ${ink(3.8)}/>`,
    `<path d="${P([
      [1004, 1160],
      [1024, 1172],
      [1044, 1160],
    ])}" ${ink(3.4)}/>`,
    `<path d="${P(
      [
        [960, 1268],
        [1000, 1258],
        [1024, 1264],
        [1048, 1258],
        [1088, 1268],
        [1024, 1300],
      ],
      true,
    )}" ${ink(3.6).replace('fill="none"', 'fill="#C8643B"')}/>`,
    `<circle cx="1024" cy="900" r="14" fill="#C8643B" stroke="#151311" stroke-width="3"/>`,
    `<circle cx="880" cy="1150" r="52" fill="#E8907A" opacity="0.55"/>`,
    `<circle cx="1168" cy="1150" r="52" fill="#E8907A" opacity="0.55"/>`,
  ].join("");
}
