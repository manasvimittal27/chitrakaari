/**
 * Pan/zoom maths for the studio. The art (2048 x 2560) is fitted into the stage; the view adds a
 * zoom about a point and a pan, clamped so some of the painting always stays on screen.
 * Applied as a CSS transform on one element, so panning never repaints a canvas.
 */
export interface View {
  scale: number;
  x: number;
  y: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
export const IDENTITY: View = { scale: 1, x: 0, y: 0 };

/** Zoom by `factor` keeping the stage point (px, py) still. */
export function zoomAbout(v: View, factor: number, px: number, py: number): View {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.scale * factor));
  const k = scale / v.scale;
  return { scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
}

/** Keep at least a quarter of the stage covered by the painting. */
export function clampView(v: View, stageW: number, stageH: number): View {
  const w = stageW * v.scale;
  const h = stageH * v.scale;
  const minX = Math.min(0, stageW * 0.75 - w);
  const minY = Math.min(0, stageH * 0.75 - h);
  const maxX = Math.max(0, stageW * 0.25);
  const maxY = Math.max(0, stageH * 0.25);
  if (v.scale <= 1) return { scale: 1, x: 0, y: 0 };
  return {
    scale: v.scale,
    x: Math.min(maxX, Math.max(minX, v.x)),
    y: Math.min(maxY, Math.max(minY, v.y)),
  };
}

export const viewTransform = (v: View) =>
  `translate3d(${v.x.toFixed(2)}px, ${v.y.toFixed(2)}px, 0) scale(${v.scale.toFixed(4)})`;

/** Largest stage (CSS px) with the art's aspect ratio that fits the available box. */
export function fitStage(availW: number, availH: number, artW: number, artH: number) {
  const s = Math.min(availW / artW, availH / artH);
  return { width: Math.floor(artW * s), height: Math.floor(artH * s) };
}
