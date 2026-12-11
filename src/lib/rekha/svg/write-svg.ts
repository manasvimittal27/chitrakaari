/**
 * Deterministic SVG writer: fixed element and attribute order, one decimal, no locale formatting.
 * Same geometry in, byte-identical SVG out.
 */
import type { FeaturePath } from "../features/types";
import type { Pt } from "../math/vec";
import type { RenderedLine } from "../style/renderer";

export function num(v: number): string {
  const r = Math.round(v * 10) / 10;
  if (r === 0) return "0";
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function ringsToD(rings: readonly (readonly Pt[])[]): string {
  let d = "";
  for (const ring of rings) {
    if (ring.length < 3) continue;
    d += `M${num(ring[0]![0])} ${num(ring[0]![1])}`;
    for (let i = 1; i < ring.length; i++) d += `L${num(ring[i]![0])} ${num(ring[i]![1])}`;
    d += "Z";
  }
  return d;
}

export interface SvgInput {
  width: number;
  height: number;
  color: string;
  engineVersion: string;
  kit: string;
  lines: RenderedLine[];
  /** Closed paths that lines may be clipped to. */
  clips: FeaturePath[];
}

export function writeSvg({
  width,
  height,
  color,
  engineVersion,
  kit,
  lines,
  clips,
}: SvgInput): string {
  const used = new Set(lines.map((l) => l.clipTo).filter((x): x is string => !!x));
  let defs = "";
  for (const c of clips) {
    if (used.has(c.id))
      defs += `<clipPath id="c-${c.id}"><path d="${ringsToD([c.points])}"/></clipPath>`;
  }
  const win = clips.find((c) => c.id === "window");
  if (win) defs += `<clipPath id="c-window"><path d="${ringsToD([win.points])}"/></clipPath>`;
  let body = "";
  let frame = "";
  for (const l of lines) {
    const d = ringsToD(l.rings);
    if (!d) continue;
    const el = l.clipTo
      ? `<path data-f="${l.id}" clip-path="url(#c-${l.clipTo})" d="${d}"/>`
      : `<path data-f="${l.id}" d="${d}"/>`;
    if (l.frame) frame += el;
    else body += el;
  }
  if (win) body = `<g clip-path="url(#c-window)">${body}</g>`;
  body += frame;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" data-engine="rekha ${engineVersion}" data-kit="${kit}">` +
    (defs ? `<defs>${defs}</defs>` : "") +
    `<g fill="${color}" fill-rule="nonzero">${body}</g></svg>`
  );
}
