/**
 * A template being built: lines (with weight / join), regions (document order = paint order),
 * anchors. Writes the template SVG (docs/template-format.md) and a coloured preview.
 */
import { clipRuns, crPath, H, occ, pathD, pip, W } from "./geom.mjs";

export class Drawing {
  constructor(title) {
    this.title = title;
    this.lines = [];
    this.regions = [];
    this.anchors = {};
    this.counts = {};
  }

  /** A line. pts: dense polyline. */
  line(pts, { weight = "main", closed = false, join = null, every, straight = false } = {}) {
    if (pts.length < 2) return;
    this.lines.push({ pts, weight, closed, join, every, straight });
  }

  /** A line clipped against occluders (and optionally kept inside `within` polygons). */
  clippedLine(pts, occs, { weight = "fine", within = null, minLen = 30, every } = {}) {
    for (const run of clipRuns(pts, occs, { within, minLen })) this.line(run, { weight, every });
  }

  region(kind, pts, id) {
    const n = (this.counts[kind] = (this.counts[kind] ?? 0) + 1);
    this.regions.push({ kind, pts, id: id ?? `${kind}-${n}` });
  }

  /**
   * Hide what is already drawn under a shape: every existing line is cut where it passes inside
   * `poly` (painter's order for line art). Call before adding the shape's own lines.
   */
  cover(poly) {
    const o = occ(poly);
    const next = [];
    for (const l of this.lines) {
      const [x0, y0, x1, y1] = o.box;
      const inBox = ([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
      if (!l.pts.some((p) => inBox(p) && pip(p, o.poly))) {
        next.push(l);
        continue;
      }
      const pts = l.closed ? [...l.pts, l.pts[0]] : l.pts;
      for (const run of clipRuns(pts, [o], { minLen: l.weight === "fine" ? 14 : 8 }))
        next.push({ ...l, pts: run, closed: false, join: l.join, straight: false });
    }
    this.lines = next;
  }

  /** Motif output from motifs.mjs: parts back to front, each covering what is below it. */
  motif(m) {
    for (const part of m.parts) {
      if (part.cover) this.cover(part.cover);
      for (const r of part.regions) this.region(r.kind, r.pts);
      for (const l of part.lines) this.line(l.pts, { weight: l.weight, closed: l.closed });
    }
  }

  anchor(name, p) {
    this.anchors[name] = p;
  }

  toSvg() {
    const out = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">`,
      `  <title>${this.title} (placeholder by Chitrakaari: an artist will replace it)</title>`,
      `  <g id="regions" fill="#ccc" opacity="0.4">`,
    ];
    for (const r of this.regions)
      out.push(
        `    <path id="${r.id}" data-region-kind="${r.kind}" d="${pathD(r.pts, true, 26)}"/>`,
      );
    out.push(`  </g>`);
    out.push(
      `  <g id="lines" fill="none" stroke="#151311" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">`,
    );
    for (const l of this.lines) {
      const attrs = [
        l.weight === "fine" ? `data-weight="fine"` : "",
        l.join ? `data-join="${l.join}"` : "",
      ]
        .filter(Boolean)
        .join(" ");
      const d = lineD(l);
      out.push(
        `    <path ${attrs ? `${attrs} ` : ""}${l.weight === "fine" ? 'stroke-width="2" ' : ""}d="${d}"/>`,
      );
    }
    out.push(`  </g>`);
    out.push(`  <g id="anchors" fill="#e0301e">`);
    for (const [k, [x, y]] of Object.entries(this.anchors))
      out.push(`    <circle id="a-${k}" cx="${Math.round(x)}" cy="${Math.round(y)}" r="8"/>`);
    out.push(`  </g>`, `</svg>`, "");
    return out.join("\n");
  }

  /**
   * A coloured look-alike for previews and the kit sample: regions in a plan colour, lines in
   * ink at their real weights. `face` is an optional extra SVG fragment (sample only).
   */
  toPreview(colours, { face = "", scale = 1 } = {}) {
    const out = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * scale}" height="${H * scale}">`,
      `<rect width="${W}" height="${H}" fill="#F3E3C3"/>`,
    ];
    for (const r of this.regions) {
      const c = colours(r);
      if (c) out.push(`<path d="${pathD(r.pts, true, 26)}" fill="${c}"/>`);
    }
    out.push(face);
    out.push(`<g fill="none" stroke="#151311" stroke-linecap="round" stroke-linejoin="round">`);
    for (const l of this.lines) {
      const d = lineD(l);
      out.push(`<path stroke-width="${l.weight === "fine" ? 1.8 : 4.5}" d="${d}"/>`);
    }
    out.push(`</g></svg>`);
    return out.join("\n");
  }
}

function lineD(l) {
  if (l.straight) {
    const r = (v) => Math.round(v);
    return `M${l.pts.map(([x, y]) => `${r(x)} ${r(y)}`).join("L")}${l.closed ? "Z" : ""}`;
  }
  if (l.pts.length === 2 && !l.closed) return crPath(l.pts);
  const every = l.every ?? (l.weight === "fine" ? 40 : 28);
  // short or tightly curved runs need more points than their length suggests
  return pathD(
    l.pts,
    l.closed,
    Math.min(every, Math.max(8, l.pts.length > 2 ? curveStep(l.pts) : every)),
  );
}

function curveStep(pts) {
  let turn = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
    const b = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
    let d = Math.abs(b - a);
    if (d > Math.PI) d = 2 * Math.PI - d;
    turn += d;
  }
  let L = 0;
  for (let i = 1; i < pts.length; i++)
    L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  // about 10 points per half turn
  return turn > 0.2 ? L / Math.max(2, (turn / Math.PI) * 10) : Infinity;
}
