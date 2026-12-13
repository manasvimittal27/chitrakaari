/**
 * Step 7: Region map. Every closed path is rasterised (pixel-centre sampling, non-zero) into a
 * 2048 x 2560 map in a fixed paint order; anti-aliased line coverage >= 50% becomes id 0.
 * Invariant (unit-tested): every pixel is exactly one region id or the line id 0.
 */
import type { FeaturePath, RegionKind } from "../features/types";
import { fillBinary, fillCoverage } from "./scanline";
import type { RenderedLine } from "../style/renderer";

export const LINE_ID = 0;
export const BACKGROUND_ID = 1;
export const MIN_REGION_AREA = 40;
export const LINE_THRESHOLD = 128;
/** Path id of a kit border's portrait opening (lines and regions are clipped to it). */
export const WINDOW_ID = "window";

/** Later wins. */
export const PAINT_ORDER: readonly RegionKind[] = [
  "background",
  "scene",
  "ground",
  "prop",
  "attire",
  "saree",
  "clothes",
  "skin",
  "neck",
  "face",
  "ear",
  "cheek",
  "hair",
  "headwear",
  "jewel",
  "jewellery",
  "leaf",
  "lotus",
  "flower",
  "bindi",
  "brow",
  "eye_white",
  "eyes",
  "iris",
  "pupil",
  "lip_upper",
  "lip_lower",
  "lips",
  "mouth_inner",
  "border",
];

export interface RegionInfo {
  id: number;
  kind: RegionKind;
  /** Feature path id ("eye-r", "hair", ...); "background" for id 1. */
  name: string;
  bbox: [x: number, y: number, w: number, h: number];
  area: number;
}

export interface RegionMap {
  width: number;
  height: number;
  ids: Uint16Array;
  /** Anti-aliased line layer alpha (0..255). */
  lineAlpha: Uint8Array;
  regions: RegionInfo[];
}

export function buildRegionMap(
  paths: readonly FeaturePath[],
  lines: readonly RenderedLine[],
  width: number,
  height: number,
): RegionMap {
  const ids = new Uint16Array(width * height).fill(BACKGROUND_ID);
  const order = (k: RegionKind) => PAINT_ORDER.indexOf(k);
  const fillable = paths
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.closed && p.region)
    .sort((a, b) => {
      const la = a.p.layer ?? 1;
      const lb = b.p.layer ?? 1;
      if (la !== lb) return la - lb;
      // layer 0 (template regions) keeps document order: later shapes are on top
      if (la === 0) return a.i - b.i;
      return order(a.p.region!) - order(b.p.region!) || a.i - b.i;
    });
  const restores = paths.filter((p) => p.restore && p.closed);
  let snapshot: Uint16Array | null = null;
  let restored = !restores.length;
  const applyRestore = () => {
    if (restored) return;
    restored = true;
    if (!snapshot) return;
    const mask = new Uint8Array(width * height);
    fillBinary(
      restores.map((r) => r.points),
      width,
      height,
      mask,
      1,
    );
    for (let i = 0; i < ids.length; i++) if (mask[i]) ids[i] = snapshot[i]!;
  };

  const meta: { kind: RegionKind; name: string }[] = [];
  meta[BACKGROUND_ID] = { kind: "background", name: "background" };
  const idOf = new Map<string, number>();
  /** Ids that count as "inside" a clip path: the path's own id and anything clipped to it. */
  const clipSet = new Map<string, Set<number>>();
  let next = BACKGROUND_ID + 1;
  for (const { p } of fillable) {
    const layer = p.layer ?? 1;
    if (layer >= 1 && !snapshot && !restored) snapshot = ids.slice();
    if (layer >= 2) applyRestore();
    const id = next++;
    idOf.set(p.id, id);
    meta[id] = { kind: p.region!, name: p.id };
    const rings = [p.points, ...(p.holes ?? [])];
    if (p.clipTo) {
      const allowed = clipSet.get(p.clipTo) ?? new Set<number>();
      fillBinary(rings, width, height, ids, id, (i) => allowed.has(ids[i]!));
      allowed.add(id);
      clipSet.set(p.clipTo, allowed);
      clipSet.set(p.id, allowed);
    } else {
      fillBinary(rings, width, height, ids, id);
      clipSet.set(p.id, new Set([id]));
    }
  }

  if (!snapshot && !restored) snapshot = ids.slice();
  applyRestore();

  // The border's window: outside it only border tiles remain; everything else is background.
  const win = paths.find((p) => p.id === WINDOW_ID && p.closed);
  let inside: Uint8Array | null = null;
  if (win) {
    inside = new Uint8Array(width * height);
    fillBinary([win.points], width, height, inside, 1);
    for (let i = 0; i < ids.length; i++) {
      if (!inside[i] && meta[ids[i]!]?.kind !== "border") ids[i] = BACKGROUND_ID;
    }
  }
  const content = lines.filter((l) => !l.frame);

  // Lines: unclipped lines in one pass; clipped lines (iris inside the eye) masked by their clip.
  const lineAlpha = new Uint8Array(width * height);
  fillCoverage(
    content.filter((l) => !l.clipTo && !l.separate).flatMap((l) => l.rings),
    width,
    height,
    lineAlpha,
  );
  // Lines that must not share a winding pass with others (solid ink fills) are max-merged.
  for (const l of content.filter((x) => x.separate && !x.clipTo)) {
    const tmp = new Uint8Array(width * height);
    fillCoverage(l.rings, width, height, tmp);
    for (let i = 0; i < tmp.length; i++) if (tmp[i]! > lineAlpha[i]!) lineAlpha[i] = tmp[i]!;
  }
  const clipped = content.filter((l) => l.clipTo);
  if (clipped.length) {
    const tmp = new Uint8Array(width * height);
    for (const l of clipped) {
      tmp.fill(0);
      fillCoverage(l.rings, width, height, tmp);
      const allowed = clipSet.get(l.clipTo!) ?? new Set<number>();
      for (let i = 0; i < tmp.length; i++) {
        const a = tmp[i]!;
        if (a && allowed.has(ids[i]!) && a > lineAlpha[i]!) lineAlpha[i] = a;
      }
    }
  }
  if (inside) for (let i = 0; i < lineAlpha.length; i++) if (!inside[i]) lineAlpha[i] = 0;
  const frame = lines.filter((l) => l.frame);
  if (frame.length) {
    const tmp = new Uint8Array(width * height);
    fillCoverage(
      frame.flatMap((l) => l.rings),
      width,
      height,
      tmp,
    );
    for (let i = 0; i < tmp.length; i++) if (tmp[i]! > lineAlpha[i]!) lineAlpha[i] = tmp[i]!;
  }
  for (let i = 0; i < ids.length; i++) if (lineAlpha[i]! >= LINE_THRESHOLD) ids[i] = LINE_ID;

  mergeTinyRegions(ids, width, height, MIN_REGION_AREA);
  return { width, height, ids, lineAlpha, regions: regionStats(ids, width, meta) };
}

/** Regions smaller than `min` px join the neighbour they share most border with (or the line). */
export function mergeTinyRegions(ids: Uint16Array, width: number, height: number, min: number) {
  const area = new Map<number, number>();
  for (let i = 0; i < ids.length; i++) area.set(ids[i]!, (area.get(ids[i]!) ?? 0) + 1);
  const tiny = new Set([...area].filter(([id, a]) => id !== LINE_ID && a < min).map(([id]) => id));
  if (!tiny.size) return;
  const border = new Map<number, Map<number, number>>();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const id = ids[i]!;
      if (!tiny.has(id)) continue;
      const counts = border.get(id) ?? new Map<number, number>();
      for (const j of [
        x > 0 ? i - 1 : -1,
        x < width - 1 ? i + 1 : -1,
        y > 0 ? i - width : -1,
        y < height - 1 ? i + width : -1,
      ]) {
        if (j < 0) continue;
        const nb = ids[j]!;
        if (nb !== id && nb !== LINE_ID && !tiny.has(nb)) counts.set(nb, (counts.get(nb) ?? 0) + 1);
      }
      border.set(id, counts);
    }
  }
  const target = new Map<number, number>();
  for (const id of tiny) {
    let best = LINE_ID;
    let bestCount = 0;
    for (const [nb, c] of [...(border.get(id) ?? new Map<number, number>())].sort(
      (a, b) => a[0] - b[0],
    )) {
      if (c > bestCount) {
        best = nb;
        bestCount = c;
      }
    }
    target.set(id, best);
  }
  for (let i = 0; i < ids.length; i++) {
    const t = target.get(ids[i]!);
    if (t !== undefined) ids[i] = t;
  }
}

export function regionStats(
  ids: Uint16Array,
  width: number,
  meta: readonly ({ kind: RegionKind; name: string } | undefined)[],
): RegionInfo[] {
  const stats = new Map<number, { x0: number; y0: number; x1: number; y1: number; area: number }>();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    if (id === LINE_ID) continue;
    const x = i % width;
    const y = (i - x) / width;
    const s = stats.get(id);
    if (!s) stats.set(id, { x0: x, y0: y, x1: x, y1: y, area: 1 });
    else {
      if (x < s.x0) s.x0 = x;
      if (x > s.x1) s.x1 = x;
      if (y > s.y1) s.y1 = y;
      s.area++;
    }
  }
  return [...stats]
    .sort((a, b) => a[0] - b[0])
    .map(([id, s]) => ({
      id,
      kind: meta[id]?.kind ?? "background",
      name: meta[id]?.name ?? `r${id}`,
      bbox: [s.x0, s.y0, s.x1 - s.x0 + 1, s.y1 - s.y0 + 1],
      area: s.area,
    }));
}

/** Returns a description of the first violation, or null when the map is valid. */
export function checkRegionInvariant(
  ids: Uint16Array,
  regions: readonly RegionInfo[],
): string | null {
  const known = new Set(regions.map((r) => r.id));
  const counts = new Map<number, number>();
  let lines = 0;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    if (id === LINE_ID) {
      lines++;
      continue;
    }
    if (!known.has(id)) return `pixel ${i} has unknown region ${id}`;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  let total = lines;
  for (const r of regions) {
    if (r.area <= 0) return `region ${r.id} is empty`;
    if (counts.get(r.id) !== r.area) return `region ${r.id} area mismatch`;
    total += r.area;
  }
  return total === ids.length ? null : "areas do not add up";
}
