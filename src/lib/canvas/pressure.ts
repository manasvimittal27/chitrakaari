/**
 * Pressure for the stroke log (0..255). Pens report real pressure; fingers and mice report a flat
 * 0.5 or 0, so we simulate it from speed: slow strokes are fuller, quick flicks are thinner, and
 * the value is smoothed so the width never jumps. The result is stored, so replay never re-guesses.
 */
export function pressureFromEvent(
  pointerType: string,
  reported: number,
  prev: number | null,
  speedPxPerMs: number,
): number {
  if (pointerType === "pen" && reported > 0) return Math.round(Math.min(1, reported) * 255);
  const target = 1 - Math.min(1, speedPxPerMs / 4) * 0.6; // 0.4..1
  const p = prev === null ? 0.7 : prev / 255 + (target - prev / 255) * 0.3;
  return Math.max(26, Math.min(255, Math.round(p * 255)));
}
