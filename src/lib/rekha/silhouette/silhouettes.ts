/**
 * Step 3: Silhouettes. Hair, face, body skin (neck and arms) and clothes from the category mask:
 * soft field -> marching squares -> keep the largest outer ring per class (plus real holes) ->
 * RDP -> Chaikin x2 -> closed paths in output px.
 */
import { chaikin } from "../math/chaikin";
import { area, orient, pointInRing, signedArea } from "../math/polygon";
import { rdpClosed } from "../math/simplify";
import type { Pt } from "../math/vec";
import { type CroppedMask, MaskClass, softField } from "./crop-mask";
import { marchingSquares } from "./marching-squares";

export const RDP_EPSILON = 1.5; // output px
export const MIN_HOLE_SHARE = 0.005;

export interface Shape {
  /** Clockwise outer ring (output px). */
  outer: Pt[];
  /** Counter-clockwise holes. */
  holes: Pt[][];
}

export interface Silhouettes {
  hair: Shape | null;
  face: Shape | null;
  /** All body-skin shapes, largest first (neck is chosen later with the landmarks). */
  skin: Shape[];
  clothes: Shape | null;
}

function smoothRing(ring: Pt[]): Pt[] {
  return chaikin(rdpClosed(ring, RDP_EPSILON), true, 2);
}

/** Rings of one class group in output px, grouped into shapes (outer + holes), largest first. */
export function traceShapes(m: CroppedMask, classes: readonly number[], minArea = 400): Shape[] {
  const field = softField(m, classes);
  const rings = marchingSquares(field, m.w, m.h, 0.5).map((r) => r.map(m.toOut));
  const big = rings.filter((r) => area(r) >= minArea * 0.25);
  // Nesting depth decides outer (even) vs hole (odd).
  const depth = big.map((r, i) =>
    big.reduce((d, o, j) => (j !== i && area(o) > area(r) && pointInRing(r[0]!, o) ? d + 1 : d), 0),
  );
  const outers = big.filter((_, i) => depth[i]! % 2 === 0 && area(big[i]!) >= minArea);
  outers.sort((a, b) => area(b) - area(a));
  return outers.map((outer) => {
    const outerArea = area(outer);
    const holes = big.filter(
      (r, i) =>
        depth[i]! % 2 === 1 && area(r) >= outerArea * MIN_HOLE_SHARE && pointInRing(r[0]!, outer),
    );
    return {
      outer: orient(smoothRing(outer), true),
      holes: holes.map((h) => orient(smoothRing(h), false)),
    };
  });
}

export function traceSilhouettes(m: CroppedMask): Silhouettes {
  return {
    hair: traceShapes(m, [MaskClass.hair])[0] ?? null,
    face: traceShapes(m, [MaskClass.faceSkin])[0] ?? null,
    skin: traceShapes(m, [MaskClass.bodySkin], 1500),
    clothes: traceShapes(m, [MaskClass.clothes, MaskClass.others])[0] ?? null,
  };
}

/** True if the ring is clockwise on screen. */
export const isClockwise = (r: readonly Pt[]) => signedArea(r) > 0;
