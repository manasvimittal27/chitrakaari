/**
 * Feature stamps: an artisan's drawing of an eye (brow, nose, lips, ear) warped onto the person's
 * landmarks with a thin-plate spline through the stamp's anchors. Each anchor lands exactly on its
 * landmark, so the person's proportions drive the artisan's linework (docs/kit-authoring.md).
 */
import type { CompiledStamp } from "../../kits/compiled";
import { flattenSubpath, type Subpath } from "../../kits/svg/path";
import { orient } from "../math/polygon";
import { fitTpsNoFold, type Tps } from "../math/tps";
import type { Pt } from "../math/vec";
import type { FeatureName, FeaturePath, RegionKind } from "./types";

/** Flattening tolerance in stamp units (1000-unit viewBox, drawn at roughly 0.1 to 0.3 px/unit). */
const STAMP_TOL = 0.8;

export interface StampPlacement {
  paths: FeaturePath[];
  tps: Tps;
  /** True when the exact spline would fold and a smoother one was used. */
  regularised: boolean;
}

export interface StampOptions {
  /** Prefix for path ids, e.g. "eye-l". */
  id: string;
  feature: FeatureName;
  /** Ids for named regions (eye_white -> "eye-l" so iris and pupil can clip to it). */
  regionIds?: Partial<Record<string, string>>;
  /** Clip these region kinds to another region id (iris inside the eye). */
  clip?: Partial<Record<string, string>>;
  /** Region kinds to drop (pupils off in a kit). */
  drop?: readonly string[];
  /** Mirror the stamp horizontally first (one ear drawing for both ears). */
  mirror?: boolean;
}

function boundsOf(s: CompiledStamp): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number) => {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  };
  for (const sub of [...s.lines, ...s.regions.map((r) => r.sub)])
    for (let i = 0; i < sub.d.length; i += 2) add(sub.d[i]!, sub.d[i + 1]!);
  for (const p of Object.values(s.anchors)) add(p[0], p[1]);
  return [x0, y0, x1 - x0, y1 - y0];
}

const mirrorX = (p: Pt): Pt => [1000 - p[0], p[1]];

/**
 * Warp `stamp` so each named anchor lands on `targets[name]` (output px). Returns null if the
 * anchors are degenerate (the caller then falls back to the procedural feature).
 */
export function placeStamp(
  stamp: CompiledStamp,
  targets: Readonly<Record<string, Pt>>,
  o: StampOptions,
): StampPlacement | null {
  const names = Object.keys(stamp.anchors).filter((n) => targets[n]);
  if (names.length < 3) return null;
  const src = names.map((n) => (o.mirror ? mirrorX(stamp.anchors[n]!) : stamp.anchors[n]!));
  const dst = names.map((n) => targets[n]!);
  const b = boundsOf(stamp);
  const bounds: [number, number, number, number] = o.mirror
    ? [1000 - b[0] - b[2], b[1], b[2], b[3]]
    : b;
  const exact = fitTpsNoFold(src, dst, bounds);
  if (!exact) return null;
  const warp = (sub: Subpath): Pt[] =>
    flattenSubpath(sub, STAMP_TOL).map((p) => exact.apply(o.mirror ? mirrorX(p) : p));

  const paths: FeaturePath[] = [];
  stamp.lines.forEach((sub, i) => {
    const pts = warp(sub);
    if (pts.length < 2) return;
    paths.push({
      id: `${o.id}-line-${i}`,
      feature: o.feature,
      closed: sub.closed,
      points: pts,
      line: true,
    });
  });
  const counts = new Map<string, number>();
  for (const r of stamp.regions) {
    if (o.drop?.includes(r.region)) continue;
    const n = counts.get(r.region) ?? 0;
    counts.set(r.region, n + 1);
    const pts = warp(r.sub);
    if (pts.length < 3) continue;
    const named = n === 0 ? o.regionIds?.[r.region] : undefined;
    paths.push({
      id: named ?? `${o.id}-${r.region}-${n}`,
      feature: o.feature,
      closed: true,
      points: orient(pts, true),
      region: r.region as RegionKind,
      line: false,
      clipTo: o.clip?.[r.region],
    });
  }
  return { paths, tps: exact, regularised: exact.lambda > 0 };
}
