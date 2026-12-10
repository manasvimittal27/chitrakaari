/**
 * Building one likeness question: which caricature factor this respondent sees (the one with the
 * fewest answers so far, so factors stay balanced), the three lookalikes (closest face shape in
 * the same gender and age band, then anyone), and a seeded order of the four choices.
 */
import { mulberry32 } from "../rekha/math/rng";
import { shapeDistance } from "./shape";

export const LIKENESS_FACTORS = [1, 1.15, 1.3, 1.45, 1.6] as const;
export const DEFAULT_FACTOR = 1.15;
export const GATE_RATE = 0.7;
export const GATE_MIN_ANSWERS = 60;

export interface Candidate {
  subjectId: string;
  genderBand: string;
  ageBand: string;
  /** renders by factor */
  renders: Map<number, { id: string; shape: number[] }>;
}

export function pickFactor(
  available: readonly number[],
  counts: ReadonlyMap<number, number>,
): number | null {
  let best: number | null = null;
  let bestN = Infinity;
  for (const f of available) {
    const n = counts.get(f) ?? 0;
    if (n < bestN) {
      best = f;
      bestN = n;
    }
  }
  return best;
}

/** Factors at which the subject and at least 3 others have a render. */
export function usableFactors(subject: Candidate, others: readonly Candidate[]): number[] {
  return LIKENESS_FACTORS.filter(
    (f) => subject.renders.has(f) && others.filter((o) => o.renders.has(f)).length >= 3,
  );
}

export function pickLookalikes(
  subject: Candidate,
  others: readonly Candidate[],
  factor: number,
): string[] {
  const own = subject.renders.get(factor);
  if (!own) return [];
  const pool = others
    .filter((o) => o.subjectId !== subject.subjectId && o.renders.has(factor))
    .map((o) => {
      const r = o.renders.get(factor)!;
      const sameBand = o.genderBand === subject.genderBand && o.ageBand === subject.ageBand;
      return {
        id: r.id,
        key: (sameBand ? 0 : 1000) + shapeDistance(own.shape, r.shape),
        sid: o.subjectId,
      };
    })
    .sort((a, b) => a.key - b.key || (a.sid < b.sid ? -1 : 1));
  return pool.slice(0, 3).map((p) => p.id);
}

/** Seeded Fisher-Yates of [real, ...lookalikes]; returns the order and where the real one is. */
export function arrangeChoices(realId: string, lookalikes: readonly string[], seed: number) {
  const choices = [realId, ...lookalikes];
  const rng = mulberry32(seed);
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [choices[i], choices[j]] = [choices[j]!, choices[i]!];
  }
  return { choices, correctIndex: choices.indexOf(realId) };
}

/** Gate: at least 70% at the default factor, with enough answers to mean something. */
export function gatePassed(rows: readonly { factor: number; answers: number; rate: number }[]) {
  const row = rows.find((r) => Math.abs(r.factor - DEFAULT_FACTOR) < 1e-6);
  return !!row && row.answers >= GATE_MIN_ANSWERS && row.rate >= GATE_RATE;
}
