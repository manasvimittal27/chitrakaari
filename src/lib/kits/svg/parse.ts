/**
 * Restricted artisan SVG -> geometry. The rules (docs/kit-authoring.md):
 *
 *   <svg viewBox="0 0 W H">
 *     <g id="lines">    centreline paths, fill="none"      (required, at least one path)
 *     <g id="regions">  closed paths with data-region="…"  (optional)
 *     <g id="anchors">  <circle id="a-<name>" cx cy r/>    (required for stamps and personas)
 *   </svg>
 *
 * Anything outside these groups other than <title>, <desc> and <metadata> is an error, as are
 * scripts, images, text, <use>, styles, gradients, filters and external references.
 */
import {
  flattenSubpath,
  IDENTITY_M,
  type Matrix,
  mul,
  parsePathData,
  parseTransform,
  type Subpath,
  transformSubpaths,
} from "./path.ts";
import { parseXml, SvgError, type XmlElement } from "./xml.ts";

export interface ParsedRegion {
  region: string;
  sub: Subpath;
}

/** Per-line authoring hints (template format v2, docs/template-format.md). */
export interface LineMeta {
  /** "main" contour or "fine" parallel fill line; null = the kit default. */
  weight: "main" | "fine" | null;
  /** Neck lines whose first point is pulled onto the person's jaw. */
  join: "neck-left" | "neck-right" | null;
}

export interface ParsedSvg {
  viewBox: [number, number, number, number];
  lines: Subpath[];
  /** Same length and order as `lines`. */
  lineMeta: LineMeta[];
  regions: ParsedRegion[];
  anchors: Record<string, [number, number]>;
}

const IGNORED = new Set(["title", "desc", "metadata"]);
const SHAPES = new Set(["path", "line", "polyline", "polygon", "rect", "circle", "ellipse"]);
const ALLOWED_ATTRS = new Set([
  "id",
  "class",
  "d",
  "transform",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "fill-rule",
  "opacity",
  "style",
  "data-region",
  "data-region-kind",
  "data-weight",
  "data-join",
  "data-name",
  "x",
  "y",
  "width",
  "height",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "points",
  "viewBox",
  "xmlns",
  "xmlns:xlink",
  "version",
  "xml:space",
  "preserveAspectRatio",
]);
const REGION_NAME = /^[a-z][a-z0-9_]{1,23}$/;
const ANCHOR_ID = /^a-([A-Za-z][A-Za-z0-9]{0,23})$/;

function checkAttrs(el: XmlElement) {
  for (const [k, v] of Object.entries(el.attrs)) {
    if (!ALLOWED_ATTRS.has(k)) {
      throw new SvgError(`line ${el.line}: attribute "${k}" is not allowed on <${el.name}>`);
    }
    if (/url\s*\(|javascript:|expression\s*\(/i.test(v)) {
      throw new SvgError(`line ${el.line}: attribute "${k}" references something external`);
    }
  }
}

function fillOf(el: XmlElement, inherited: string | null): string | null {
  const style = el.attrs.style ?? "";
  const m = /(?:^|;)\s*fill\s*:\s*([^;]+)/.exec(style);
  if (m) return m[1]!.trim();
  return el.attrs.fill ?? inherited;
}

const n = (el: XmlElement, k: string, def?: number): number => {
  const v = el.attrs[k];
  if (v === undefined) {
    if (def !== undefined) return def;
    throw new SvgError(`line ${el.line}: <${el.name}> needs ${k}`);
  }
  const x = Number(v.replace(/px$/, ""));
  if (!Number.isFinite(x)) throw new SvgError(`line ${el.line}: ${k}="${v}" is not a number`);
  return x;
};

function shapeToSubpaths(el: XmlElement): Subpath[] {
  switch (el.name) {
    case "path":
      return parsePathData(el.attrs.d ?? "");
    case "line":
      return parsePathData(
        `M${n(el, "x1", 0)},${n(el, "y1", 0)} L${n(el, "x2", 0)},${n(el, "y2", 0)}`,
      );
    case "polyline":
    case "polygon": {
      const nums = (el.attrs.points ?? "")
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (nums.length < 4 || nums.length % 2 || nums.some((v) => !Number.isFinite(v))) {
        throw new SvgError(`line ${el.line}: bad points`);
      }
      let d = `M${nums[0]},${nums[1]}`;
      for (let k = 2; k < nums.length; k += 2) d += ` L${nums[k]},${nums[k + 1]}`;
      return parsePathData(el.name === "polygon" ? d + " Z" : d);
    }
    case "rect": {
      if (el.attrs.rx || el.attrs.ry)
        throw new SvgError(`line ${el.line}: rounded <rect> is not supported, use a path`);
      const x = n(el, "x", 0);
      const y = n(el, "y", 0);
      const w = n(el, "width");
      const h = n(el, "height");
      return parsePathData(`M${x},${y} H${x + w} V${y + h} H${x} Z`);
    }
    case "circle":
    case "ellipse": {
      const cx = n(el, "cx", 0);
      const cy = n(el, "cy", 0);
      const rx = el.name === "circle" ? n(el, "r") : n(el, "rx");
      const ry = el.name === "circle" ? rx : n(el, "ry");
      return parsePathData(
        `M${cx - rx},${cy} A${rx},${ry} 0 1 0 ${cx + rx},${cy} A${rx},${ry} 0 1 0 ${cx - rx},${cy} Z`,
      );
    }
  }
  throw new SvgError(`line ${el.line}: <${el.name}> is not allowed`);
}

/** Shoelace area of a flattened subpath; self-intersection is checked by the caller's tests. */
export function subpathArea(s: Subpath): number {
  const p = flattenSubpath(s, 1);
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    a += p[j]![0] * p[i]![1] - p[i]![0] * p[j]![1];
  return a / 2;
}

export function parseSvg(src: string): ParsedSvg {
  const root = parseXml(src);
  if (root.name !== "svg") throw new SvgError("root element must be <svg>");
  checkAttrs(root);
  const vb = (root.attrs.viewBox ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length !== 4 || vb.some((v) => !Number.isFinite(v)) || vb[2]! <= 0 || vb[3]! <= 0) {
    throw new SvgError("<svg> needs a viewBox of four numbers");
  }
  const out: ParsedSvg = {
    viewBox: vb as [number, number, number, number],
    lines: [],
    lineMeta: [],
    regions: [],
    anchors: {},
  };
  const seenGroups = new Set<string>();

  const walk = (
    el: XmlElement,
    group: "lines" | "regions" | "anchors",
    m: Matrix,
    fill: string | null,
    region: string | null,
  ) => {
    checkAttrs(el);
    if (IGNORED.has(el.name)) return;
    const mm = mul(m, parseTransform(el.attrs.transform));
    const f = fillOf(el, fill);
    const r = el.attrs["data-region-kind"] ?? el.attrs["data-region"] ?? region;
    if (el.name === "g") {
      for (const c of el.children) walk(c, group, mm, f, r);
      return;
    }
    if (!SHAPES.has(el.name)) throw new SvgError(`line ${el.line}: <${el.name}> is not allowed`);
    if (el.children.some((c) => !IGNORED.has(c.name))) {
      throw new SvgError(`line ${el.line}: <${el.name}> must not have child elements`);
    }
    if (group === "anchors") {
      if (el.name !== "circle")
        throw new SvgError(`line ${el.line}: anchors must be <circle> elements`);
      const id = ANCHOR_ID.exec(el.attrs.id ?? "");
      if (!id)
        throw new SvgError(
          `line ${el.line}: anchor id must look like "a-name", got "${el.attrs.id ?? ""}"`,
        );
      if (Object.hasOwn(out.anchors, id[1]!))
        throw new SvgError(`line ${el.line}: duplicate anchor "${id[1]}"`);
      const cx = n(el, "cx", 0);
      const cy = n(el, "cy", 0);
      out.anchors[id[1]!] = [mm[0] * cx + mm[2] * cy + mm[4], mm[1] * cx + mm[3] * cy + mm[5]];
      return;
    }
    const subs = transformSubpaths(shapeToSubpaths(el), mm);
    if (!subs.length) throw new SvgError(`line ${el.line}: empty shape`);
    if (group === "lines") {
      if (f === null || f.toLowerCase() !== "none") {
        throw new SvgError(
          `line ${el.line}: line art must be stroke-only centrelines (set fill="none")`,
        );
      }
      const weight = el.attrs["data-weight"] ?? null;
      if (weight !== null && weight !== "main" && weight !== "fine")
        throw new SvgError(`line ${el.line}: data-weight must be "main" or "fine"`);
      const join = el.attrs["data-join"] ?? null;
      if (join !== null && join !== "neck-left" && join !== "neck-right")
        throw new SvgError(`line ${el.line}: data-join must be "neck-left" or "neck-right"`);
      if (join && subs.length !== 1)
        throw new SvgError(`line ${el.line}: a data-join line must be one open path`);
      for (const sub of subs) {
        out.lines.push(sub);
        out.lineMeta.push({ weight, join });
      }
      return;
    }
    if (!r || !REGION_NAME.test(r)) {
      throw new SvgError(
        `line ${el.line}: region shapes need data-region-kind="kind" (or data-region="name")`,
      );
    }
    for (const s of subs) {
      if (!s.closed)
        throw new SvgError(`line ${el.line}: region "${r}" must be a closed path (end with Z)`);
      if (Math.abs(subpathArea(s)) < 1)
        throw new SvgError(`line ${el.line}: region "${r}" has no area`);
      out.regions.push({ region: r, sub: s });
    }
  };

  for (const c of root.children) {
    if (IGNORED.has(c.name)) continue;
    const id = c.attrs.id;
    if (c.name !== "g" || (id !== "lines" && id !== "regions" && id !== "anchors")) {
      throw new SvgError(
        `line ${c.line}: top-level elements must be <g id="lines">, <g id="regions"> or <g id="anchors">`,
      );
    }
    if (seenGroups.has(id)) throw new SvgError(`line ${c.line}: duplicate <g id="${id}">`);
    seenGroups.add(id);
    checkAttrs(c);
    const m = parseTransform(c.attrs.transform);
    const base = m === IDENTITY_M ? IDENTITY_M : m;
    for (const k of c.children)
      walk(
        k,
        id,
        base,
        fillOf(c, null),
        c.attrs["data-region-kind"] ?? c.attrs["data-region"] ?? null,
      );
  }
  if (!out.lines.length) throw new SvgError('no line art: put centreline paths in <g id="lines">');
  return out;
}
