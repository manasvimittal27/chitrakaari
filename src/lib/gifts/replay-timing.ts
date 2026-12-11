/**
 * Time-lapse schedule for the gift reveal: spreads the stroke log over 12–18 s whatever the real
 * painting time was. Gaps keep their relative rhythm (long pauses are capped first), and every
 * command gets at least a minimum slot so fills still read as separate moments.
 */
export const REPLAY_MIN_MS = 12_000;
export const REPLAY_MAX_MS = 18_000;
const PAUSE_CAP_MS = 4_000;
const MIN_STEP_MS = 4;

/** Target duration: ~25 ms per command, clamped to [12 s, 18 s]. */
export function replayDurationMs(commandCount: number): number {
  return Math.min(REPLAY_MAX_MS, Math.max(REPLAY_MIN_MS, commandCount * 25));
}

/** Returns the delay before each command (ms). Sum is the target duration (± rounding). */
export function replayDelays(
  timestamps: readonly number[],
  durationMs = replayDurationMs(timestamps.length),
): number[] {
  const n = timestamps.length;
  if (n === 0) return [];
  const gaps = timestamps.map((ts, i) =>
    i === 0 ? 0 : Math.min(PAUSE_CAP_MS, Math.max(0, ts - timestamps[i - 1]!)),
  );
  const total = gaps.reduce((a, b) => a + b, 0);
  const floor = Math.min(MIN_STEP_MS, durationMs / n);
  const spare = Math.max(0, durationMs - floor * n);
  return gaps.map((g) => floor + (total > 0 ? (g / total) * spare : spare / n));
}
