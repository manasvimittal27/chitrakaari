/**
 * Marching squares at an iso level over a scalar field sampled on a grid (values at grid points).
 * Returns closed rings in grid coordinates with linear interpolation along cell edges.
 * Saddles are resolved with the cell-centre average. The field must be below the iso level on its
 * border (callers pad it), so every ring closes.
 */
import type { Pt } from "../math/vec";

export function marchingSquares(field: Float32Array, w: number, h: number, iso = 0.5): Pt[][] {
  // Edge ids: horizontal edge (x,y)->(x+1,y) = 2*(y*w+x); vertical (x,y)->(x,y+1) = 2*(y*w+x)+1
  const pointOf = new Map<number, Pt>();
  const links = new Map<number, number[]>();
  const v = (x: number, y: number) => field[y * w + x]!;
  const hEdge = (x: number, y: number) => 2 * (y * w + x);
  const vEdge = (x: number, y: number) => 2 * (y * w + x) + 1;

  const point = (id: number): Pt => {
    let p = pointOf.get(id);
    if (p) return p;
    const cell = id >> 1;
    const x = cell % w;
    const y = (cell - x) / w;
    if ((id & 1) === 0) {
      const a = v(x, y);
      const b = v(x + 1, y);
      const t = b === a ? 0.5 : (iso - a) / (b - a);
      p = [x + t, y];
    } else {
      const a = v(x, y);
      const b = v(x, y + 1);
      const t = b === a ? 0.5 : (iso - a) / (b - a);
      p = [x, y + t];
    }
    pointOf.set(id, p);
    return p;
  };
  const link = (a: number, b: number) => {
    point(a);
    point(b);
    const la = links.get(a);
    if (la) la.push(b);
    else links.set(a, [b]);
    const lb = links.get(b);
    if (lb) lb.push(a);
    else links.set(b, [a]);
  };

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = v(x, y) >= iso ? 8 : 0;
      const tr = v(x + 1, y) >= iso ? 4 : 0;
      const br = v(x + 1, y + 1) >= iso ? 2 : 0;
      const bl = v(x, y + 1) >= iso ? 1 : 0;
      const c = tl | tr | br | bl;
      if (c === 0 || c === 15) continue;
      const top = hEdge(x, y);
      const bottom = hEdge(x, y + 1);
      const left = vEdge(x, y);
      const right = vEdge(x + 1, y);
      switch (c) {
        case 1:
        case 14:
          link(left, bottom);
          break;
        case 2:
        case 13:
          link(bottom, right);
          break;
        case 3:
        case 12:
          link(left, right);
          break;
        case 4:
        case 11:
          link(top, right);
          break;
        case 6:
        case 9:
          link(top, bottom);
          break;
        case 7:
        case 8:
          link(left, top);
          break;
        case 5: {
          const centre = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4;
          if (centre >= iso) {
            link(left, top);
            link(bottom, right);
          } else {
            link(top, right);
            link(left, bottom);
          }
          break;
        }
        case 10: {
          const centre = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4;
          if (centre >= iso) {
            link(top, right);
            link(left, bottom);
          } else {
            link(left, top);
            link(bottom, right);
          }
          break;
        }
      }
    }
  }

  // Walk the links into rings. Visit edge ids in ascending order for determinism.
  const ids = [...links.keys()].sort((a, b) => a - b);
  const seen = new Set<number>();
  const rings: Pt[][] = [];
  for (const start of ids) {
    if (seen.has(start)) continue;
    const ring: Pt[] = [];
    let prev = -1;
    let cur = start;
    for (;;) {
      seen.add(cur);
      ring.push(pointOf.get(cur)!);
      const nb = links.get(cur)!;
      const next = nb[0] !== prev || nb.length === 1 ? nb[0]! : nb[1]!;
      // When both neighbours are unvisited, nb[0] is taken; prefer the unvisited one otherwise.
      const cand = !seen.has(next) ? next : nb.find((n) => !seen.has(n));
      if (cand === undefined) break;
      prev = cur;
      cur = cand;
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}
