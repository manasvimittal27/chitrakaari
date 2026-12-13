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
  FOREHEAD,
  CHEEK_RIGHT,
  CHEEK_LEFT,
} from "../landmarks/indices";
import type { Silhouettes, Shape } from "../silhouette/silhouettes";
import type { CompiledStamp, StampFeature } from "../../kits/compiled";
import { lineSpec, type StyleKit } from "../style/kit";
import { circle, curve, joinRows, pick } from "./curves";
import { blendFace } from "./face-blend";
import { bindi, blush, closedEye, type EyeStyle } from "./face-extras";
import { hairPaths } from "./hair";
import { placeStamp, type StampOptions } from "./stamps";
import type { FeaturePath } from "./types";
import { warliFigure } from "./warli";

export interface FeatureInput {
  /** 478 caricatured landmarks in the canonical frame. */
  canon: readonly Pt[];
  canonToOut: Similarity;
  silhouettes: Silhouettes;
  kit: StyleKit;
  detail: number;
  /** Bottom of the portrait window in output px (Warli fits its figure above it). */
  frameBottom?: number;
  /** Persona mode: the template supplies the body, so neck, arms and clothes are dropped. */
  headOnly?: boolean;
  /** Eye style for kits with face extras (Kamalini); ignored otherwise. */
  eyes?: EyeStyle;
  /** Filled in with stamps that needed a smoother warp (analytics / tuning). */
  report?: { regularised: string[] };
}

const MOUTH_OPEN_RATIO = 0.06;
const EAR_MIN_PROTRUSION = 0.04; // of face width (canonical units ~ IOD)

export function buildFeatures(input: FeatureInput): FeaturePath[] {
  const { canon, canonToOut: T, silhouettes: sil, kit, detail } = input;
  const paths: FeaturePath[] = [];
  const toOut = (p: Pt) => apply(T, p);

  const ovalOut = curve(pick(canon, FACE_OVAL), true, T, 3);
  const noseOut = toOut(canon[NOSE_TIP]!);
  const down = normalize([-T.b, T.a]); // canonical (0, 1) direction in output px
  const unit = Math.hypot(T.a, T.b);
  const chinOut = toOut(canon[CHIN]!);
  const hairCtx = { centre: noseOut, down, weight: lineSpec(kit, "pattern").weight };

  // ---- Warli: geometric figure, the person's own hair, no facial features -----------------
  if (kit.figure === "warli-geometric") {
    const fig = warliFigure({
      ovalOut,
      chin: chinOut,
      forehead: toOut(canon[FOREHEAD]!),
      cheekR: toOut(canon[CHEEK_RIGHT]!),
      cheekL: toOut(canon[CHEEK_LEFT]!),
      down,
      silhouettes: sil,
      bottom: input.frameBottom ?? 2560,
    });
    paths.push(...fig.paths.filter((p) => !input.headOnly || p.id === "face"));
    if (sil.hair) paths.push(...hairPaths(sil.hair, kit, hairCtx));
    return paths;
  }

  // ---- silhouettes ----------------------------------------------------------------------
  if (sil.clothes && !input.headOnly)
    paths.push(shapePath("clothes", "clothes", sil.clothes, "clothes"));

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
  if (!input.headOnly) {
    sil.skin.forEach((s, i) => {
      if (i === neckIndex) paths.push(shapePath("neck", "neck", s, "neck"));
      else paths.push(shapePath(`skin-${i}`, "skin", s, "skin"));
    });
  }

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
  const show = kit.features.show;
  const stamped = (
    f: StampFeature,
    o: StampOptions,
    targets?: Record<string, Pt>,
  ): FeaturePath[] | null => {
    const st = kit.stamps[f];
    if (!st) return null;
    const placed = placeStamp(st, targets ?? landmarkTargets(st, canon, T), o);
    if (!placed) return null;
    if (placed.regularised) input.report?.regularised.push(o.id);
    return placed.paths;
  };

  if (sil.face && show) {
    for (const ear of ears(sil.face.outer, ovalOut, canon, T)) {
      const side = ear.id === "ear-l" ? "l" : "r";
      const viaStamp = kit.stamps.ear
        ? stamped(
            "ear",
            { id: ear.id, feature: "ear", mirror: side === "r", regionIds: { ear: ear.id } },
            earTargets(ear.points, down),
          )
        : null;
      paths.push(...(viaStamp ?? [ear]));
    }
  }

  if (sil.hair) {
    if (kit.hair.fill === "none" && kit.hair.outline === "silhouette") {
      paths.push(shapePath("hair", "hair", sil.hair, "hair")); // Phase 2 path, byte-identical
    } else {
      paths.push(...hairPaths(sil.hair, kit, hairCtx));
    }
  }
  if (!show) return paths;

  const extras = kit.faceExtras;
  const closedEyes = !!extras && input.eyes === "closed";
  const iodCanon = Math.hypot(canon[468]![0] - canon[473]![0], canon[468]![1] - canon[473]![1]);

  // ---- brows --------------------------------------------------------------------------------
  for (const [side, brow] of [
    ["r", RIGHT_BROW],
    ["l", LEFT_BROW],
  ] as const) {
    const viaStamp = stamped(side === "l" ? "browLeft" : "browRight", {
      id: `brow-${side}`,
      feature: "brow",
      regionIds: { brow: `brow-${side}` },
    });
    if (viaStamp) {
      paths.push(...viaStamp);
      continue;
    }
    const lift = closedEyes ? (kit.faceExtras?.browLift ?? 0) * iodCanon : 0;
    const lifted = (idx: readonly number[]) => pick(canon, idx).map(([x, y]): Pt => [x, y - lift]);
    if (extras) {
      // one tapered brush stroke along the brow's centreline (Kamalini), no brow region
      const up = lifted(brow.upper);
      const lo = lifted(brow.lower);
      const centre = up.map(([x, y], i): Pt => [(x + lo[i]![0] * 2) / 3, (y + lo[i]![1] * 2) / 3]);
      paths.push({
        id: `brow-${side}`,
        feature: "brow",
        closed: false,
        points: curve(centre, false, T),
        line: true,
      });
      continue;
    }
    const top = curve(lifted(brow.upper), false, T);
    const bottom = curve(lifted(brow.lower), false, T);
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
  ] as const) {
    const viaStamp = stamped(side === "l" ? "eyeLeft" : "eyeRight", {
      id: `eye-${side}`,
      feature: "eye",
      regionIds: { eye_white: `eye-${side}`, iris: `iris-${side}`, pupil: `pupil-${side}` },
      clip: { iris: `eye-${side}`, pupil: `eye-${side}` },
      drop: kit.features.pupils ? [] : ["pupil"],
    });
    if (closedEyes && extras) {
      paths.push(...closedEye(side, canon, T, extras));
      continue;
    }
    paths.push(...(viaStamp ?? eyePaths(side, eye, canon, T, kit)));
  }

  // ---- nose ---------------------------------------------------------------------------------
  const noseStamp = stamped("nose", { id: "nose", feature: "nose" });
  if (noseStamp) {
    paths.push(...noseStamp);
    paths.push(...(stamped("lips", lipOpts) ?? lipPaths(canon, T, kit)));
    return paths;
  }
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
      // our own styles want only a hint: the lower part of the bridge, beside the tip
      points: curve(pick(canon, kit.faceExtras ? NOSE_BRIDGE.slice(2) : NOSE_BRIDGE), false, T),
      line: true,
    });
  }

  // ---- lips ---------------------------------------------------------------------------------
  paths.push(...(stamped("lips", lipOpts) ?? lipPaths(canon, T, kit)));

  // ---- face extras (Kamalini): blush under everything else on the face, bindi on top --------
  if (extras) {
    paths.push(...blush(canon, T, extras));
    const b = bindi(canon, T, extras);
    if (b) paths.push(b);
  }
  return paths;
}

const lipOpts: StampOptions = {
  id: "lips",
  feature: "lips",
  regionIds: { lip_upper: "lip-upper", lip_lower: "lip-lower" },
};

/** Stamp anchor targets from the (caricatured) landmarks, in output px. */
function landmarkTargets(
  st: CompiledStamp,
  canon: readonly Pt[],
  T: Similarity,
): Record<string, Pt> {
  const out: Record<string, Pt> = {};
  for (const [name, idx] of Object.entries(st.landmarks)) {
    if (idx === null) continue;
    const p = canon[idx];
    if (p) out[name] = apply(T, p);
  }
  return out;
}

/**
 * Ear anchors from the ear contour (ears have no mesh landmarks): `top` and `lobe` are its
 * extremes along the face's vertical, `front` the middle of where it meets the face.
 */
export function earTargets(arc: readonly Pt[], down: Pt): Record<string, Pt> {
  let top = arc[0]!;
  let lobe = arc[0]!;
  const h = (p: Pt) => p[0] * down[0] + p[1] * down[1];
  for (const p of arc) {
    if (h(p) < h(top)) top = p;
    if (h(p) > h(lobe)) lobe = p;
  }
  const a = arc[0]!;
  const b = arc[arc.length - 1]!;
  return { top, lobe, front: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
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
