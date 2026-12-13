/**
 * kit.json v2: the authored file format for a style kit (src/content/kits/<slug>/kit.json).
 * `scripts/build-kits.mts` validates every kit with this schema and compiles it (compile.ts);
 * an invalid kit fails the build. Admin edits are validated by the same schema before they are
 * saved as a new version. Documented for authors in docs/kit-authoring.md.
 */
import { z } from "zod";

export const KIT_FILE_VERSION = 2;

const Hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "colour must be #RRGGBB");
export const Slug = z
  .string()
  .regex(/^[a-z0-9-]{2,40}$/, "use 2-40 lowercase letters, digits or -");
const Id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const Label = z.string().trim().min(1).max(40);
/** An asset file inside the kit folder, e.g. "assets/eye-left.svg". */
export const SvgAsset = z
  .string()
  .regex(/^assets\/[a-z0-9-]+\.svg$/, 'SVG assets live in "assets/" with a lowercase name');
export const ImageAsset = z
  .string()
  .regex(/^assets\/[a-z0-9-]+\.(svg|webp|jpg)$/, "sample must be assets/<name>.svg|webp|jpg");

/** Rekha feature names a line spec can override (same list as the Phase 2 engine). */
export const LINE_FEATURES = [
  "hair",
  "face",
  "neck",
  "skin",
  "clothes",
  "ear",
  "brow",
  "eye",
  "upper_lid",
  "iris",
  "pupil",
  "nose",
  "nose_bridge",
  "lips",
  "mouth_line",
  "detail",
  "template",
  "fine",
  "lash",
  "bindi",
  "border",
  "pattern",
] as const;

export const STAMP_FEATURES = [
  "eyeLeft",
  "eyeRight",
  "browLeft",
  "browRight",
  "nose",
  "lips",
  "ear",
] as const;
export type StampFeature = (typeof STAMP_FEATURES)[number];

/**
 * Anchor names each stamp must carry, with the MediaPipe landmark each maps to by default.
 * "Left" and "right" are the SUBJECT's (MediaPipe: the subject's left eye is on the image right).
 * Ears have no mesh landmarks: their anchors are matched to the ear contour (null here).
 */
export const DEFAULT_ANCHORS: Record<StampFeature, Record<string, number | null>> = {
  eyeLeft: { outer: 263, inner: 362, top: 386, bottom: 374, iris: 473 },
  eyeRight: { outer: 33, inner: 133, top: 159, bottom: 145, iris: 468 },
  browLeft: { inner: 336, peak: 334, outer: 300, under: 282 },
  browRight: { inner: 107, peak: 105, outer: 70, under: 52 },
  nose: { bridge: 168, tip: 1, alaL: 358, alaR: 129, base: 2 },
  lips: { cornerL: 291, cornerR: 61, top: 0, bottom: 17 },
  ear: { top: null, lobe: null, front: null },
};

/** Regions a stamp may define (fillable areas inside a feature). */
export const STAMP_REGIONS = [
  "eye_white",
  "iris",
  "pupil",
  "brow",
  "lip_upper",
  "lip_lower",
  "ear",
] as const;

const LineSpec = z
  .object({
    weight: z.number().min(0.5).max(40),
    taper: z.tuple([z.number().min(0).max(0.5), z.number().min(0).max(0.5)]),
    tip: z.number().min(0).max(1).default(0.3),
    doubleLineOffset: z.number().min(0).max(40),
    wobbleAmplitude: z.number().min(0).max(10),
    wobbleWavelength: z.number().min(10).max(500),
    wobbleSeed: z.number().int().min(0).max(0xffffffff),
    perFeature: z
      .partialRecord(
        z.enum(LINE_FEATURES),
        z
          .object({
            weight: z.number().min(0.5).max(40),
            taper: z.tuple([z.number().min(0).max(0.5), z.number().min(0).max(0.5)]),
            tip: z.number().min(0).max(1),
            doubleLineOffset: z.number().min(0).max(40),
            wobbleAmplitude: z.number().min(0).max(10),
            wobbleWavelength: z.number().min(10).max(500),
          })
          .partial()
          .strict(),
      )
      .default({}),
  })
  .strict();

const StampRef = z.union([
  z
    .object({
      svg: SvgAsset,
      /** Override the landmark a named anchor maps to (rarely needed). */
      anchors: z.record(z.string(), z.number().int().min(0).max(477)).optional(),
    })
    .strict(),
  z.object({ mirrorOf: z.enum(STAMP_FEATURES) }).strict(),
]);

const Brush = z
  .object({
    id: Id,
    name: Label,
    size: z.number().min(2).max(400),
    softness: z.number().min(0).max(1),
    thinning: z.number().min(-1).max(1),
    smoothing: z.number().min(0).max(1),
    streamline: z.number().min(0).max(1),
    texture: z.enum(["none", "dry-bamboo", "kalam", "pencil"]).default("none"),
    /** paint: opaque colour; wash: translucent watercolour that builds up; gold: metallic shimmer. */
    material: z.enum(["paint", "wash", "gold"]).default("paint"),
    /** 0..1 opacity of one stroke (wash defaults low). */
    opacity: z.number().min(0.05).max(1).default(1),
    /** kalam only: 0 = ink never runs out, 1 = thins to a hairline over one long stroke. */
    inkFlow: z.number().min(0).max(1).optional(),
  })
  .strict();

export const TOOLS = [
  "fill",
  "brush",
  "eraser",
  "eyedropper",
  "stamp",
  "pattern",
  "hatch",
] as const;

/** Region kinds a colour plan can suggest for (template kinds plus the face's own). */
export const PLAN_KINDS = [
  "hair",
  "skin",
  "cheek",
  "lips",
  "eyes",
  "bindi",
  "saree",
  "border",
  "flower",
  "lotus",
  "leaf",
  "jewellery",
  "background",
] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];

/** colour-plan.json beside kit.json: suggestion chips per region kind (studio). */
export const ColourPlanSchema = z
  .object({
    v: z.literal(1),
    kinds: z.partialRecord(
      z.enum(PLAN_KINDS),
      z
        .array(z.object({ name: Label, hex: Hex }).strict())
        .min(1)
        .max(6),
    ),
  })
  .strict();
export type ColourPlan = z.infer<typeof ColourPlanSchema>;

/** Face extras for our own named styles (Kamalini): eye style, bindi, blush. */
export const FaceExtrasSchema = z
  .object({
    /** Default for the "Eyes" toggle. */
    eyeStyle: z.enum(["photo", "closed"]).default("photo"),
    /** Closed lid arc: 0 = upper lid, 1 = lower lid. */
    closedSag: z.number().min(0).max(1).default(0.72),
    /** Lashes per closed eye (0 = none). */
    lashCount: z.number().int().min(0).max(9).default(5),
    /** Lash length as a fraction of the eye width. */
    lashLength: z.number().min(0.05).max(0.4).default(0.2),
    /** Brow lift when the eyes are closed, fraction of the eye distance. */
    browLift: z.number().min(0).max(0.15).default(0.04),
    /** Bindi radius as a fraction of the eye distance (0 = no bindi). */
    bindi: z.number().min(0).max(0.12).default(0.055),
    /** Bindi height above the brow midpoint, fraction of the eye distance. */
    bindiRaise: z.number().min(0).max(0.4).default(0.1),
    /** Cheek blush radius as a fraction of the eye distance (0 = none). */
    blush: z.number().min(0).max(0.5).default(0.3),
    /** Draw a fine dotted hint around the blush (off: line-less region). */
    blushLine: z.boolean().default(false),
  })
  .strict();
export type FaceExtras = z.infer<typeof FaceExtrasSchema>;

const Hatch = z
  .object({
    id: Id,
    name: Label,
    /** Parallel lines per stroke. */
    lines: z.number().int().min(2).max(9),
    /** px between the lines. */
    spacing: z.number().min(3).max(60),
    /** Width of each line, px. */
    width: z.number().min(1).max(20),
  })
  .strict();

export const KitFileSchema = z
  .object({
    v: z.literal(KIT_FILE_VERSION),
    slug: Slug,
    name: z.string().trim().min(2).max(30),
    /** Traditional art forms are always "<name>-inspired". */
    labelSuffix: z.literal("-inspired").optional(),
    /** Our own named styles carry a full label instead ("Kamalini style by Chitrakaari"). */
    label: z.string().trim().min(4).max(60).optional(),
    region: z.string().trim().min(2).max(60),
    story: z
      .string()
      .trim()
      .refine((s) => {
        const w = s.split(/\s+/).length;
        return w >= 30 && w <= 90;
      }, "story should be about 60 words (30-90)"),
    sample: ImageAsset,
    /** Valid and built, never listed (test kits). */
    hidden: z.boolean().default(false),
    palette: z
      .array(
        z
          .object({
            name: Label,
            hex: Hex,
            origin: z.string().trim().min(2).max(80),
            group: z.enum(["skin", "hair", "cloth", "accent", "ground"]),
          })
          .strict(),
      )
      .min(3)
      .max(32),
    paperTexture: z
      .object({ base: Hex, grain: z.number().min(0).max(1), seed: z.number().int() })
      .strict(),
    backgroundColor: Hex,
    lineColor: Hex,
    borderSvg: SvgAsset.nullable(),
    enabledTools: z.array(z.enum(TOOLS)).min(2),
    brushes: z.array(Brush).min(1).max(8),
    motifs: z
      .array(
        z
          .object({
            id: Id,
            name: Label,
            svgPath: SvgAsset,
            defaultSize: z.number().min(24).max(1024),
            /** Line width as a fraction of the motif's size. */
            lineWeight: z.number().min(0.005).max(0.2).default(0.035),
          })
          .strict(),
      )
      .max(40),
    patterns: z
      .array(
        z
          .object({
            id: Id,
            name: Label,
            motifId: Id,
            /** Distance between stamps along the path, in output px. */
            spacing: z.number().min(4).max(400),
            /** Motif size along the path, in output px. */
            size: z.number().min(4).max(200),
            rotateWithPath: z.boolean(),
          })
          .strict(),
      )
      .max(16)
      .default([]),
    /** Line-pattern brush presets (the "hatch" tool). */
    hatches: z.array(Hatch).max(8).default([]),
    /**
     * Our own styles draw the person only inside their own templates: no "Portrait only", and
     * only personas whose `kits` list this kit are offered.
     */
    templatesOnly: z.boolean().default(false),
    faceExtras: FaceExtrasSchema.optional(),
    credits: z
      .object({
        artistName: z.string().trim().min(2).max(80),
        artistLocation: z.string().trim().min(2).max(80),
        royaltyPercent: z.number().min(0).max(50),
        consentRecorded: z.boolean(),
      })
      .strict(),
    defaults: z
      .object({ caricature: z.number().min(1).max(1.6), detail: z.number().min(0).max(1) })
      .strict(),

    // ---- drawing grammar ----
    line: LineSpec,
    featureStamps: z.partialRecord(z.enum(STAMP_FEATURES), StampRef).default({}),
    hairStyle: z
      .object({
        outline: z.enum(["silhouette", "silhouette-smooth"]),
        fill: z.enum(["none", "parallel-lines", "braid", "dots", "solid-ink"]),
        /** px between pattern lines or dots */
        spacing: z.number().min(6).max(80),
        angleFrom: z.enum(["parting", "vertical"]),
      })
      .strict(),
    faceRules: z
      .object({
        showFeatures: z.boolean(),
        figure: z.enum(["natural", "warli-geometric"]),
        pupils: z.boolean().default(true),
        pupilRatio: z.number().min(0.1).max(0.8).default(0.42),
        noseBridge: z.enum(["never", "detail", "always"]).default("detail"),
        mouthLine: z.boolean().default(true),
      })
      .strict(),
  })
  .strict()
  .superRefine((k, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    const motifIds = new Set<string>();
    k.motifs.forEach((m, i) => {
      if (motifIds.has(m.id)) issue(["motifs", i, "id"], `duplicate motif id "${m.id}"`);
      motifIds.add(m.id);
    });
    const patternIds = new Set<string>();
    k.patterns.forEach((p, i) => {
      if (patternIds.has(p.id)) issue(["patterns", i, "id"], `duplicate pattern id "${p.id}"`);
      patternIds.add(p.id);
      if (!motifIds.has(p.motifId))
        issue(["patterns", i, "motifId"], `unknown motif "${p.motifId}"`);
    });
    const brushIds = new Set<string>();
    k.brushes.forEach((b, i) => {
      if (brushIds.has(b.id)) issue(["brushes", i, "id"], `duplicate brush id "${b.id}"`);
      brushIds.add(b.id);
      if (b.material === "wash" && b.opacity > 0.5) {
        issue(["brushes", i, "opacity"], "a wash brush should stay translucent (opacity <= 0.5)");
      }
      if (b.inkFlow !== undefined && b.texture !== "kalam") {
        issue(["brushes", i, "inkFlow"], "inkFlow only applies to kalam brushes");
      }
    });
    if (k.enabledTools.includes("stamp") && !k.motifs.length) {
      issue(["enabledTools"], "the stamp tool needs at least one motif");
    }
    if ((k.labelSuffix === undefined) === (k.label === undefined)) {
      issue(["label"], 'set exactly one of labelSuffix ("-inspired") or label');
    }
    if (k.enabledTools.includes("hatch") && !k.hatches.length) {
      issue(["enabledTools"], "the hatch tool needs at least one hatch preset");
    }
    if (k.enabledTools.includes("pattern") && !k.patterns.length) {
      issue(["enabledTools"], "the pattern tool needs at least one pattern");
    }
    for (const [f, ref] of Object.entries(k.featureStamps)) {
      if (ref && "mirrorOf" in ref) {
        const target = k.featureStamps[ref.mirrorOf];
        if (!target || "mirrorOf" in target) {
          issue(["featureStamps", f], `mirrorOf "${ref.mirrorOf}" must name a drawn stamp`);
        }
      }
      if (ref && "anchors" in ref && ref.anchors) {
        const known = DEFAULT_ANCHORS[f as StampFeature];
        for (const a of Object.keys(ref.anchors)) {
          if (!Object.hasOwn(known, a))
            issue(["featureStamps", f, "anchors", a], `unknown anchor "${a}"`);
        }
      }
    }
    if (!k.faceRules.showFeatures && Object.keys(k.featureStamps).length) {
      issue(["featureStamps"], "a kit with showFeatures: false must not define feature stamps");
    }
    if (k.faceRules.figure === "warli-geometric" && k.faceRules.showFeatures) {
      issue(["faceRules", "showFeatures"], "the warli-geometric figure has no facial features");
    }
    if (contrast(k.lineColor, k.backgroundColor) < 3) {
      issue(["lineColor"], "line colour needs at least 3:1 contrast against the background");
    }
  });

export type KitFile = z.infer<typeof KitFileSchema>;

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
