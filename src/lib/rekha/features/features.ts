/**
 * Step 4: Features from (caricatured) landmarks, plus the silhouette shapes, as one ordered list
 * of FeaturePaths in output px. Curves: centripetal Catmull-Rom -> cubic Bezier -> flattened.
 */
import { chaikin } from "../math/chaikin";
import { orient, pointInRing } from "../math/polygon";
import { apply, type Similarity } from "../math/similarity";
import type { Pt } from "../math/vec";
import {
  type EyeIdx,
  FACE_OVAL,
  LEFT_BROW,
  LEFT_EYE,
  LIPS_INNER_LOWER,
  LIPS_INNER_UPPER,
  LIPS_OUTER_LOWER,
  LIPS_OUTER_UPPER,
  NOSE_BRIDGE,
  NOSE_TIP,
  NOSTRIL_CURVE,
  RIGHT_BROW,
  RIGHT_EYE,
  CHIN,
} from "../landmarks/indices";
import type { Silhouettes, Shape } from "../silhouette/silhouettes";
import type { StyleKit } from "../style/kit";
import { circle, curve, joinRows, pick } from "./curves";
import { blendFace } from "./face-blend";
import type { FeaturePath } from "./types";

export interface FeatureInput {
  /** 478 caricatured landmarks in the canonical frame. */
  canon: readonly Pt[];
  canonToOut: Similarity;
  silhouettes: Silhouettes;
  kit: StyleKit;
  detail: number;
}

const MOUTH_OPEN_RATIO = 0.06;
const EAR_MIN_PROTRUSION = 0.04; // of face width (canonical units ~ IOD)

export function buildFeatures(input: FeatureInput): FeaturePath[] {
  const { canon, canonToOut: T, silhouettes: sil, kit, detail } = input;
  const paths: FeaturePath[] = [];
  const toOut = (p: Pt) => apply(T, p);

  // ---- silhouettes ----------------------------------------------------------------------
  if (sil.clothes) paths.push(shapePath("clothes", "clothes", sil.clothes, "clothes"));

  const ovalOut = curve(pick(canon, FACE_OVAL), true, T, 3);
  const noseOut = toOut(canon[NOSE_TIP]!);
  const down = normalize([-T.b, T.a]); // canonical (0, 1) direction in output px
  const unit = Math.hypot(T.a, T.b);
  const chinOut = toOut(canon[CHIN]!);

  // Neck: the body-skin shape touching the lower face; the rest are "skin" (arms, hands).
  let neckIndex = -1;
  sil.skin.forEach((s, i) => {
    if (neckIndex >= 0) return;
    const probe: Pt = [chinOut[0] + down[0] * 0.3 * unit, chinOut[1] + down[1] * 0.3 * unit];
    if (
      pointInRing(probe, s.outer) ||
      s.outer.some((p) => Math.hypot(p[0] - chinOut[0], p[1] - chinOut[1]) < 0.4 * unit)
    ) {
      neckIndex = i;
    }
  });
  sil.skin.forEach((s, i) => {
    if (i === neckIndex) paths.push(shapePath("neck", "neck", s, "neck"));
    else paths.push(shapePath(`skin-${i}`, "skin", s, "skin"));
  });

  const face = chaikin(blendFace(ovalOut, sil.face?.outer ?? null, noseOut, down), true, 1);
  paths.push({
    id: "face",
    feature: "face",
    closed: true,
    points: orient(face, true),
    region: "face",
    line: true,
  });

  // ---- ears (mask face skin bulging past the landmark oval at cheek height) ---------------
  if (sil.face) paths.push(...ears(sil.face.outer, ovalOut, canon, T));

  if (sil.hair) paths.push(shapePath("hair", "hair", sil.hair, "hair"));

  // ---- brows --------------------------------------------------------------------------------
  for (const [side, brow] of [
    ["r", RIGHT_BROW],
    ["l", LEFT_BROW],
  ] as const) {
    const top = curve(pick(canon, brow.upper), false, T);
    const bottom = curve(pick(canon, brow.lower), false, T);
    paths.push({
      id: `brow-${side}`,
      feature: "brow",
      closed: true,
      points: orient([...top, ...bottom.reverse()], true),
      region: "brow",
      line: true,
    });
  }

  // ---- eyes ---------------------------------------------------------------------------------
  for (const [side, eye] of [
    ["r", RIGHT_EYE],
    ["l", LEFT_EYE],
  ] as const)
    paths.push(...eyePaths(side, eye, canon, T, kit));

  // ---- nose ---------------------------------------------------------------------------------
  paths.push({
    id: "nose",
    feature: "nose",
    closed: false,
    points: curve(pick(canon, NOSTRIL_CURVE), false, T),
    line: true,
  });
  const bridge = kit.features.noseBridge;
  if (bridge === "always" || (bridge === "detail" && detail >= 0.3)) {
    paths.push({
      id: "nose-bridge",
      feature: "nose_bridge",
      closed: false,
      points: curve(pick(canon, NOSE_BRIDGE), false, T),
      line: true,
    });
  }

  // ---- lips ---------------------------------------------------------------------------------
  paths.push(...lipPaths(canon, T, kit));
  return paths;
}

function normalize(p: Pt): Pt {
  const l = Math.hypot(p[0], p[1]) || 1;
  return [p[0] / l, p[1] / l];
}

function shapePath(
  id: string,
  feature: FeaturePath["feature"],
  s: Shape,
  region: FeaturePath["region"],
): FeaturePath {
  return { id, feature, closed: true, points: s.outer, holes: s.holes, region, line: true };
}

function eyePaths(
  side: "r" | "l",
  eye: EyeIdx,
  canon: readonly Pt[],
  T: Similarity,
  kit: StyleKit,
): FeaturePath[] {
  const upper = curve(pick(canon, eye.upper), false, T);
  const lower = curve(pick(canon, eye.lower), false, T);
  const shape = orient(joinRows(upper, lower), true);
  const out: FeaturePath[] = [
    {
      id: `eye-${side}`,
      feature: "eye",
      closed: true,
      points: shape,
      region: "eye_white",
      line: true,
    },
    { id: `lid-${side}`, feature: "upper_lid", closed: false, points: upper, line: true },
  ];
  const c = apply(T, canon[eye.irisCenter] ?? canon[eye.outer]!);
  const scale = Math.hypot(T.a, T.b);
  const ring = eye.irisRing.map((i) => canon[i]).filter((p): p is Pt => !!p);
  const eyeWidth = Math.hypot(
    canon[eye.outer]![0] - canon[eye.inner]![0],
    canon[eye.outer]![1] - canon[eye.inner]![1],
  );
  let r = ring.length
    ? (ring.reduce(
        (s, p) =>
          s + Math.hypot(p[0] - canon[eye.irisCenter]![0], p[1] - canon[eye.irisCenter]![1]),
        0,
      ) /
        ring.length) *
      scale
    : 0;
  if (!(r > 0.05 * eyeWidth * scale) || r > 0.4 * eyeWidth * scale) r = 0.21 * eyeWidth * scale;
  out.push({
    id: `iris-${side}`,
    feature: "iris",
    closed: true,
    points: orient(circle(c, r), true),
    region: "iris",
    line: true,
    clipTo: `eye-${side}`,
  });
  if (kit.features.pupils) {
    out.push({
      id: `pupil-${side}`,
      feature: "pupil",
      closed: true,
      points: orient(circle(c, r * kit.features.pupilRatio, 32), true),
      region: "pupil",
      line: false,
      clipTo: `eye-${side}`,
    });
  }
  return out;
}

function lipPaths(canon: readonly Pt[], T: Similarity, kit: StyleKit): FeaturePath[] {
  const ou = curve(pick(canon, LIPS_OUTER_UPPER), false, T);
  const ol = curve(pick(canon, LIPS_OUTER_LOWER), false, T);
  const iu = curve(
    [
      canon[LIPS_OUTER_UPPER[0]]!,
      ...pick(canon, LIPS_INNER_UPPER.slice(1, -1)),
      canon[LIPS_OUTER_UPPER[10]]!,
    ],
    false,
    T,
  );
  const il = curve(
    [
      canon[LIPS_OUTER_LOWER[0]]!,
      ...pick(canon, LIPS_INNER_LOWER.slice(1, -1)),
      canon[LIPS_OUTER_LOWER[10]]!,
    ],
    false,
    T,
  );
  const out: FeaturePath[] = [
    {
      id: "lip-upper",
      feature: "lips",
      closed: true,
      points: orient(joinRows(ou, iu), true),
      region: "lip_upper",
      line: true,
    },
    {
      id: "lip-lower",
      feature: "lips",
      closed: true,
      points: orient(joinRows(il, ol), true),
      region: "lip_lower",
      line: true,
    },
  ];
  // Mouth open? mean gap between the inner rows relative to mouth width.
  const width = Math.hypot(canon[61]![0] - canon[291]![0], canon[61]![1] - canon[291]![1]);
  let gap = 0;
  for (let i = 1; i < LIPS_INNER_UPPER.length - 1; i++)
    gap += canon[LIPS_INNER_LOWER[i]!]![1] - canon[LIPS_INNER_UPPER[i]!]![1];
  gap /= LIPS_INNER_UPPER.length - 2;
  if (gap / width > MOUTH_OPEN_RATIO) {
    out.push({
      id: "mouth-inner",
      feature: "lips",
      closed: true,
      points: orient(joinRows(iu, il), true),
      region: "mouth_inner",
      line: false,
    });
  } else if (kit.features.mouthLine) {
    const midRow = LIPS_INNER_UPPER.map((u, i) => {
      const a = canon[u]!;
      const b = canon[LIPS_INNER_LOWER[i]!]!;
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Pt;
    });
    midRow[0] = canon[61]!;
    midRow[midRow.length - 1] = canon[291]!;
    out.push({
      id: "mouth-line",
      feature: "mouth_line",
      closed: false,
      points: curve(midRow, false, T),
      line: true,
    });
  }
  return out;
}

function ears(
  maskFace: readonly Pt[],
  oval: readonly Pt[],
  canon: readonly Pt[],
  T: Similarity,
): FeaturePath[] {
  // Work in canonical coordinates for the height band and side tests.
  const inv = invertSim(T);
  const canonMask = maskFace.map((p) => apply(inv, p));
  const canonOval = oval.map((p) => apply(inv, p));
  const mouthY = (canon[61]![1] + canon[291]![1]) / 2;
  const out: FeaturePath[] = [];
  for (const side of [-1, 1] as const) {
    // Runs of mask points outside the oval, on this side, between eye and mouth height.
    const flags = canonMask.map(
      (p) => p[0] * side > 0.6 && p[1] > -0.35 && p[1] < mouthY && !pointInRing(p, canonOval),
    );
    const runs: number[][] = [];
    let cur: number[] = [];
    const n = flags.length;
    // start the scan at a point that is not flagged so runs do not wrap
    const start = flags.findIndex((f) => !f);
    if (start < 0) continue;
    for (let k = 1; k <= n; k++) {
      const i = (start + k) % n;
      if (flags[i]) cur.push(i);
      else if (cur.length) {
        runs.push(cur);
        cur = [];
      }
    }
    if (cur.length) runs.push(cur);
    let best: number[] | null = null;
    let bestProt = 0;
    for (const run of runs) {
      const ovalX = Math.max(...canonOval.map((p) => p[0] * side));
      const prot = Math.max(...run.map((i) => canonMask[i]![0] * side)) - ovalX;
      if (prot > bestProt && run.length >= 4) {
        bestProt = prot;
        best = run;
      }
    }
    if (best && bestProt >= EAR_MIN_PROTRUSION) {
      // Keep scan order for the line (an open arc from where the ear leaves the face to where it
      // rejoins); the region is the same points closed, its closing edge hidden under the face line.
      const arc = best.map((i) => maskFace[i]!);
      out.push({
        id: side < 0 ? "ear-r" : "ear-l",
        feature: "ear",
        closed: true,
        points: arc,
        region: "ear",
        line: true,
        openLine: true,
      });
    }
  }
  return out;
}

function invertSim(t: Similarity): Similarity {
  const d = t.a * t.a + t.b * t.b;
  const a = t.a / d;
  const b = -t.b / d;
  return { a, b, tx: -(a * t.tx - b * t.ty), ty: -(b * t.tx + a * t.ty) };
}
