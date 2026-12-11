import { describe, expect, it } from "vitest";

import {
  REPLAY_MAX_MS,
  REPLAY_MIN_MS,
  replayDelays,
  replayDurationMs,
} from "@/lib/gifts/replay-timing";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe("replay timing", () => {
  it("lands every painting between 12 and 18 seconds", () => {
    for (const n of [1, 5, 40, 300, 720, 5000]) {
      const ts = Array.from({ length: n }, (_, i) => i * 3000);
      const total = sum(replayDelays(ts));
      expect(total).toBeGreaterThanOrEqual(REPLAY_MIN_MS - 1);
      expect(total).toBeLessThanOrEqual(REPLAY_MAX_MS + 1);
      expect(replayDurationMs(n)).toBeGreaterThanOrEqual(REPLAY_MIN_MS);
    }
  });

  it("keeps rhythm: a longer real gap gets a longer slot, very long pauses are capped", () => {
    const d = replayDelays([0, 100, 2100, 2200, 600_000]);
    expect(d[2]!).toBeGreaterThan(d[1]!);
    expect(d[4]!).toBeLessThan(d[2]! * 3); // 10-minute break capped at 4 s of real time
  });

  it("handles an empty log and identical timestamps", () => {
    expect(replayDelays([])).toEqual([]);
    const d = replayDelays([5, 5, 5]);
    expect(d.every((x) => x > 0)).toBe(true);
  });
});
