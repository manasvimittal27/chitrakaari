import { describe, expect, it } from "vitest";

import { isAdmin, parseAdminEmails } from "@/lib/likeness/allowlist";
import {
  arrangeChoices,
  type Candidate,
  gatePassed,
  pickFactor,
  pickLookalikes,
  usableFactors,
} from "@/lib/likeness/assign";
import { canonicalMesh, meanFace, shapeSignature, SHAPE_LENGTH } from "@/lib/likeness/shape";
import { MEAN_FACE } from "@/lib/rekha/landmarks/mean-face";

import fixture from "../../fixtures/portrait-intake.json";

const cand = (
  id: string,
  g: string,
  a: string,
  shape: number[],
  factors = [1, 1.15],
): Candidate => ({
  subjectId: id,
  genderBand: g,
  ageBand: a,
  renders: new Map(factors.map((f) => [f, { id: `${id}@${f}`, shape }])),
});

describe("likeness assignment", () => {
  const me = cand("s1", "female", "30-44", [1, 1]);
  const others = [
    cand("s2", "female", "30-44", [5, 5]),
    cand("s3", "female", "30-44", [1.1, 1]),
    cand("s4", "male", "30-44", [1, 1]),
    cand("s5", "female", "30-44", [2, 2]),
    cand("s6", "female", "30-44", [9, 9], [1]),
  ];

  it("prefers same band, then closest shape", () => {
    expect(pickLookalikes(me, others, 1.15)).toEqual(["s3@1.15", "s5@1.15", "s2@1.15"]);
  });

  it("only offers factors with a full set of choices", () => {
    expect(usableFactors(me, others)).toEqual([1, 1.15]);
    expect(usableFactors(me, others.slice(0, 2))).toEqual([]);
  });

  it("balances factors by answer count", () => {
    expect(
      pickFactor(
        [1, 1.15, 1.3],
        new Map([
          [1, 4],
          [1.15, 2],
          [1.3, 2],
        ]),
      ),
    ).toBe(1.15);
    expect(pickFactor([], new Map())).toBeNull();
  });

  it("shuffles deterministically and tracks the real one", () => {
    const a = arrangeChoices("real", ["a", "b", "c"], 42);
    expect(arrangeChoices("real", ["a", "b", "c"], 42)).toEqual(a);
    expect(a.choices[a.correctIndex]).toBe("real");
    expect([...a.choices].sort()).toEqual(["a", "b", "c", "real"]);
    const spots = new Set(
      Array.from({ length: 40 }, (_, s) => arrangeChoices("r", ["a", "b", "c"], s).correctIndex),
    );
    expect(spots.size).toBe(4);
  });

  it("gate needs 70% at the default factor and 60 answers", () => {
    expect(gatePassed([{ factor: 1.15, answers: 60, rate: 0.7 }])).toBe(true);
    expect(gatePassed([{ factor: 1.15, answers: 59, rate: 0.9 }])).toBe(false);
    expect(gatePassed([{ factor: 1.3, answers: 100, rate: 0.9 }])).toBe(false);
  });
});

describe("face shape and mean face", () => {
  const lm = new Float32Array(fixture.landmarks);
  const mesh = canonicalMesh(lm, fixture.width, fixture.height);

  it("signature is a few rounded numbers near the canonical mean", () => {
    const sig = shapeSignature(mesh);
    expect(sig).toHaveLength(SHAPE_LENGTH);
    const meanSig = shapeSignature(MEAN_FACE);
    sig.forEach((v, i) => expect(Math.abs(v - meanSig[i]!)).toBeLessThan(1));
  });

  it("mean of one face is that face, in the v0 file format", () => {
    const m = meanFace([mesh, mesh]);
    expect(m.count).toBe(468);
    expect(m.points[1]![0]).toBeCloseTo(mesh[1]![0], 4);
    expect(() => meanFace([])).toThrow();
  });
});

describe("admin allowlist", () => {
  const allow = parseAdminEmails(" Admin@Test.local, nope, b@x.in ");
  it("parses and matches confirmed, non-anonymous emails only", () => {
    expect(allow).toEqual(["admin@test.local", "b@x.in"]);
    expect(isAdmin({ email: "ADMIN@test.local", email_confirmed_at: "2026-01-01" }, allow)).toBe(
      true,
    );
    expect(isAdmin({ email: "admin@test.local", email_confirmed_at: null }, allow)).toBe(false);
    expect(
      isAdmin({ email: "admin@test.local", email_confirmed_at: "x", is_anonymous: true }, allow),
    ).toBe(false);
    expect(isAdmin(null, allow)).toBe(false);
    expect(isAdmin({ email: "c@x.in", email_confirmed_at: "x" }, allow)).toBe(false);
  });
});
