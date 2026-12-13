/**
 * Tuning lab settings: the numbers an artist or developer moves on /lab, applied to a copy of the
 * kit and persona, and written back out in the exact shape of kit.json and persona.json.
 * Pure: unit-tested, no DOM.
 */
import type { KitFeature, LineSpec, StyleKit } from "../kits/compiled";
import { DEFAULT_FIT_TUNING, type PersonaFitTuning } from "../kits/persona";
import type { FaceExtras } from "../kits/schema";

/** Features whose line weight gets its own slider (the rest follow the default line). */
export const LAB_LINE_FEATURES = [
  "fine",
  "eye",
  "upper_lid",
  "brow",
  "nose",
  "lips",
  "lash",
] as const;
type LabFeature = (typeof LAB_LINE_FEATURES)[number];

export interface LabSettings {
  caricature: number;
  eyes: "photo" | "closed";
  line: {
    weight: number;
    taperStart: number;
    taperEnd: number;
    tip: number;
    wobbleAmplitude: number;
    wobbleWavelength: number;
  };
  featureWeights: Record<LabFeature, number>;
  extras: Omit<FaceExtras, "eyeStyle" | "blushLine">;
  fit: {
    offsetX: number;
    offsetY: number;
    scale: number;
    rotation: number;
    neckBlend: number;
    warpRadius: number;
  };
}

export interface Slider {
  group: "Outline" | "Line" | "Feature weights" | "Face extras" | "Template fit";
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
}

/** Every slider, with the same ranges the kit and persona schemas accept. */
export const SLIDERS: readonly Slider[] = [
  { group: "Outline", key: "caricature", label: "Likeness boost", min: 1, max: 1.6, step: 0.01 },
  { group: "Line", key: "line.weight", label: "Weight (px)", min: 0.5, max: 12, step: 0.1 },
  { group: "Line", key: "line.taperStart", label: "Taper start", min: 0, max: 0.5, step: 0.01 },
  { group: "Line", key: "line.taperEnd", label: "Taper end", min: 0, max: 0.5, step: 0.01 },
  { group: "Line", key: "line.tip", label: "Tip width", min: 0, max: 1, step: 0.01 },
  { group: "Line", key: "line.wobbleAmplitude", label: "Wobble (px)", min: 0, max: 4, step: 0.05 },
  {
    group: "Line",
    key: "line.wobbleWavelength",
    label: "Wobble wavelength",
    min: 10,
    max: 500,
    step: 5,
  },
  ...LAB_LINE_FEATURES.map((f): Slider => ({
    group: "Feature weights",
    key: `featureWeights.${f}`,
    label: f.replace("_", " "),
    min: 0.5,
    max: 10,
    step: 0.1,
  })),
  {
    group: "Face extras",
    key: "extras.closedSag",
    label: "Closed lid sag",
    min: 0,
    max: 1,
    step: 0.01,
  },
  { group: "Face extras", key: "extras.lashCount", label: "Lashes", min: 0, max: 9, step: 1 },
  {
    group: "Face extras",
    key: "extras.lashLength",
    label: "Lash length",
    min: 0.05,
    max: 0.4,
    step: 0.01,
  },
  {
    group: "Face extras",
    key: "extras.browLift",
    label: "Brow lift (closed)",
    min: 0,
    max: 0.15,
    step: 0.005,
  },
  {
    group: "Face extras",
    key: "extras.bindi",
    label: "Bindi size",
    min: 0,
    max: 0.12,
    step: 0.005,
  },
  {
    group: "Face extras",
    key: "extras.bindiRaise",
    label: "Bindi height",
    min: 0,
    max: 0.4,
    step: 0.01,
  },
  { group: "Face extras", key: "extras.blush", label: "Blush size", min: 0, max: 0.5, step: 0.01 },
  {
    group: "Template fit",
    key: "fit.offsetX",
    label: "Offset x (px)",
    min: -200,
    max: 200,
    step: 1,
  },
  {
    group: "Template fit",
    key: "fit.offsetY",
    label: "Offset y (px)",
    min: -200,
    max: 200,
    step: 1,
  },
  { group: "Template fit", key: "fit.scale", label: "Scale", min: 0.8, max: 1.25, step: 0.01 },
  {
    group: "Template fit",
    key: "fit.rotation",
    label: "Rotation (°)",
    min: -15,
    max: 15,
    step: 0.5,
  },
  {
    group: "Template fit",
    key: "fit.neckBlend",
    label: "Neck blend (px)",
    min: 20,
    max: 240,
    step: 1,
  },
  {
    group: "Template fit",
    key: "fit.warpRadius",
    label: "Warp radius (px)",
    min: 80,
    max: 600,
    step: 5,
  },
];

const DEFAULT_EXTRAS: LabSettings["extras"] = {
  closedSag: 0.72,
  lashCount: 5,
  lashLength: 0.2,
  browLift: 0.04,
  bindi: 0.055,
  bindiRaise: 0.1,
  blush: 0.3,
};

export function settingsFrom(
  kit: StyleKit,
  fit: PersonaFitTuning = DEFAULT_FIT_TUNING,
  caricature = 1.15,
): LabSettings {
  const d = kit.lines.default;
  const featureWeights = Object.fromEntries(
    LAB_LINE_FEATURES.map((f) => [f, kit.lines.features[f]?.weight ?? d.weight]),
  ) as Record<LabFeature, number>;
  const fx = kit.faceExtras;
  const eyeStyle = fx?.eyeStyle ?? "photo";
  const extras: LabSettings["extras"] = fx
    ? {
        closedSag: fx.closedSag,
        lashCount: fx.lashCount,
        lashLength: fx.lashLength,
        browLift: fx.browLift,
        bindi: fx.bindi,
        bindiRaise: fx.bindiRaise,
        blush: fx.blush,
      }
    : DEFAULT_EXTRAS;
  return {
    caricature,
    eyes: eyeStyle,
    line: {
      weight: d.weight,
      taperStart: d.taper[0],
      taperEnd: d.taper[1],
      tip: d.tip,
      wobbleAmplitude: d.wobble.amplitude,
      wobbleWavelength: d.wobble.wavelength,
    },
    featureWeights,
    extras,
    fit: {
      offsetX: fit.offset[0],
      offsetY: fit.offset[1],
      scale: fit.scale,
      rotation: fit.rotation,
      neckBlend: fit.neckBlend,
      warpRadius: fit.warpRadius,
    },
  };
}

/** Read a slider value by its dotted key. */
export function getSetting(s: LabSettings, key: string): number {
  const [a, b] = key.split(".") as [keyof LabSettings, string | undefined];
  const v = b === undefined ? s[a] : (s[a] as unknown as Record<string, unknown>)[b];
  return typeof v === "number" ? v : 0;
}

/** A copy with one slider changed (clamped to its range). */
export function setSetting(s: LabSettings, key: string, value: number): LabSettings {
  const spec = SLIDERS.find((x) => x.key === key);
  if (!spec || !Number.isFinite(value)) return s;
  const v = Math.min(spec.max, Math.max(spec.min, value));
  const [a, b] = key.split(".") as [keyof LabSettings, string | undefined];
  if (b === undefined) return { ...s, [a]: v };
  return { ...s, [a]: { ...(s[a] as object), [b]: v } };
}

/** The kit with the lab's line and face-extras numbers in place. */
export function applyToKit(kit: StyleKit, s: LabSettings): StyleKit {
  const base = kit.lines.default;
  const def: LineSpec = {
    ...base,
    weight: s.line.weight,
    taper: [s.line.taperStart, s.line.taperEnd],
    tip: s.line.tip,
    wobble: { amplitude: s.line.wobbleAmplitude, wavelength: s.line.wobbleWavelength },
  };
  const features: Partial<Record<KitFeature, Partial<LineSpec>>> = { ...kit.lines.features };
  for (const f of LAB_LINE_FEATURES) features[f] = { ...features[f], weight: s.featureWeights[f] };
  return {
    ...kit,
    lines: { ...kit.lines, default: def, features },
    faceExtras: {
      eyeStyle: kit.faceExtras?.eyeStyle ?? "photo",
      blushLine: kit.faceExtras?.blushLine ?? false,
      ...s.extras,
    },
  };
}

export function fitFrom(s: LabSettings): PersonaFitTuning {
  const f = s.fit;
  return {
    offset: [f.offsetX, f.offsetY],
    scale: f.scale,
    rotation: f.rotation,
    neckBlend: f.neckBlend,
    warpRadius: f.warpRadius,
  };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function featureBlock(spec: Partial<LineSpec>) {
  return {
    ...(spec.weight !== undefined ? { weight: round(spec.weight) } : {}),
    ...(spec.taper ? { taper: [round(spec.taper[0]), round(spec.taper[1])] } : {}),
    ...(spec.tip !== undefined ? { tip: round(spec.tip) } : {}),
    ...(spec.doubleLine !== undefined ? { doubleLineOffset: round(spec.doubleLine) } : {}),
    ...(spec.wobble
      ? {
          wobbleAmplitude: round(spec.wobble.amplitude),
          wobbleWavelength: round(spec.wobble.wavelength),
        }
      : {}),
  };
}

/**
 * "Copy settings as JSON": blocks to paste over the same keys in
 * src/content/kits/<slug>/kit.json and src/content/personas/<slug>/persona.json.
 */
export function settingsJson(kit: StyleKit, s: LabSettings, personaSlug: string | null) {
  const k = applyToKit(kit, s);
  const d = k.lines.default;
  const perFeature = Object.fromEntries(
    Object.entries(k.lines.features).map(([f, spec]) => [f, featureBlock(spec ?? {})]),
  );
  const fit = fitFrom(s);
  return {
    [`kits/${kit.slug}/kit.json`]: {
      defaults: { caricature: round(s.caricature), detail: 0 },
      line: {
        weight: round(d.weight),
        taper: [round(d.taper[0]), round(d.taper[1])],
        tip: round(d.tip),
        doubleLineOffset: round(d.doubleLine),
        wobbleAmplitude: round(d.wobble.amplitude),
        wobbleWavelength: round(d.wobble.wavelength),
        wobbleSeed: k.lines.wobbleSeed,
        perFeature,
      },
      faceExtras: k.faceExtras,
    },
    ...(personaSlug
      ? {
          [`personas/${personaSlug}/persona.json`]: {
            fit: { ...fit, offset: [round(fit.offset[0]), round(fit.offset[1])] },
          },
        }
      : {}),
  };
}
