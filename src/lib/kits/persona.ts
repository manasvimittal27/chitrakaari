/**
 * Personas: who the subject becomes (Raja and Rani, Monsoon Walk, ...). Authored as
 * src/content/personas/<slug>/persona.json plus one template SVG per kit ("default" for any kit
 * without its own). Templates follow the same SVG rules as kit stamps (docs/kit-authoring.md):
 * centrelines in `lines` (re-stroked with the kit line, so template and face are one drawing),
 * fillable `regions`, and the face slot as anchors.
 */
import { z } from "zod";

import type { CompiledRegion, Pt2 } from "./compiled.ts";
import type { KitSource } from "./compile.ts";
import { Slug, SvgAsset } from "./schema.ts";
import { roundSubpath, type Subpath, subpathCommandCount } from "./svg/path.ts";
import { parseSvg } from "./svg/parse.ts";

export const RELATIONSHIPS = [
  "partner",
  "parent",
  "grandparent",
  "sibling",
  "friend",
  "myself",
] as const;

/** Region kinds a template may define (the person's face, hair and ears come from Rekha; skin and
 * hair here are the template's own: necks, hands, a drawn partner). */
export const TEMPLATE_REGIONS = [
  "scene",
  "ground",
  "prop",
  "attire",
  "skin",
  "hair",
  "headwear",
  "jewel",
  // template format v2 (Kamalini): docs/template-format.md
  "background",
  "saree",
  "border",
  "flower",
  "lotus",
  "leaf",
  "jewellery",
  "cheek",
  "lips",
  "eyes",
  "bindi",
] as const;
/** Not fillable: where the person's hair is hidden under headwear. */
export const HAIR_MASK = "hairmask";

export const SLOT_ANCHORS = ["eyeL", "eyeR", "chin", "hairline"] as const;

/**
 * Words that mark a deity or a religious figure. Personas must not depict them (content rule);
 * this is a backstop to the author's attestation and the admin review, not a classifier.
 */
const RELIGIOUS =
  /\b(god|goddess|deity|devi|devta|bhagwan|krishna|radha|shiva|parvati|ganesh|ganesha|ganpati|durga|kali|lakshmi|saraswati|rama?|sita|hanuman|vishnu|brahma|jagannath|buddha|jesus|christ|mary|allah|prophet|guru|saint|sant|avatar|temple|mandir|church|mosque|masjid|gurudwara)\b/i;

export const PersonaFitTuning = z
  .object({
    /** Output px, applied after the fit. */
    offset: z.tuple([z.number().min(-200).max(200), z.number().min(-200).max(200)]),
    /** Multiplies the fitted scale. */
    scale: z.number().min(0.8).max(1.25),
    /** Degrees, added to the fitted rotation. */
    rotation: z.number().min(-15).max(15),
    /** Length (px) over which a neck line blends into the jaw. */
    neckBlend: z.number().min(20).max(240),
    /** Radius (px) around the face over which the template bends to meet chin and hairline. */
    warpRadius: z.number().min(80).max(600),
  })
  .strict();
export type PersonaFitTuning = z.infer<typeof PersonaFitTuning>;
export const DEFAULT_FIT_TUNING: PersonaFitTuning = {
  offset: [0, 0],
  scale: 1,
  rotation: 0,
  neckBlend: 80,
  warpRadius: 260,
};

export const PersonaFileSchema = z
  .object({
    v: z.literal(1),
    slug: Slug,
    name: z.string().trim().min(2).max(40),
    description: z.string().trim().min(10).max(140),
    category: z.enum(["couple", "family", "fun"]),
    /** Shown when the Phase 1 relationship is one of these. */
    relationships: z.array(z.enum(RELATIONSHIPS)).min(1),
    /** "default" is required; a kit slug key overrides it for that kit (Warli needs its own). */
    templates: z
      .record(z.string().regex(/^(default|[a-z0-9-]{2,40})$/), SvgAsset)
      .refine((t) => "default" in t, {
        message: 'templates needs a "default" entry',
      }),
    /** Kits this persona must not be offered with. */
    excludeKits: z.array(Slug).default([]),
    /**
     * full: trace the person's hair; under-headwear: trace it minus the hair mask; none: no hair;
     * template: never trace the photo's hair, the template draws it and its hair mask clips the face.
     */
    hair: z.enum(["full", "under-headwear", "none", "template"]),
    /** Only offered with these kits (kit-owned templates such as Kamalini's). Empty = any kit. */
    kits: z.array(Slug).default([]),
    /** Hand tuning applied after the slot fit (the /lab copies this shape). */
    fit: PersonaFitTuning.default(DEFAULT_FIT_TUNING),
    tags: z
      .array(z.string().regex(/^[a-z0-9-]{2,24}$/))
      .max(12)
      .default([]),
    /** The author confirms: no deities or religious figures, no real people. */
    contentAttested: z.literal(true),
    credits: z
      .object({
        artistName: z.string().trim().min(2).max(80),
        artistLocation: z.string().trim().min(2).max(80),
        royaltyPercent: z.number().min(0).max(50),
        consentRecorded: z.boolean(),
      })
      .strict(),
    hidden: z.boolean().default(false),
  })
  .strict()
  .superRefine((p, ctx) => {
    for (const [field, text] of [
      ["name", p.name],
      ["description", p.description],
      ["tags", p.tags.join(" ")],
    ] as const) {
      const m = RELIGIOUS.exec(text);
      if (m)
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `personas must not depict deities or religious figures ("${m[0]}")`,
        });
    }
  });
export type PersonaFile = z.infer<typeof PersonaFileSchema>;

export interface PersonaTemplate {
  lines: Subpath[];
  /** Indices into `lines` drawn with the kit's fine line ("data-weight=fine"). */
  fine?: number[];
  /** Indices into `lines` of the neck lines joined to the jaw. */
  joins?: { neckLeft: number; neckRight: number };
  regions: CompiledRegion[];
  hairMask: Subpath[];
  slot: { eyeL: Pt2; eyeR: Pt2; chin: Pt2; hairline: Pt2 };
}

export interface PersonaSummary {
  slug: string;
  name: string;
  description: string;
  category: PersonaFile["category"];
  relationships: PersonaFile["relationships"];
  excludeKits: string[];
  hair: PersonaFile["hair"];
  kits: string[];
  fit: PersonaFitTuning;
  hidden: boolean;
  credits: PersonaFile["credits"];
  /** Where the compiled templates are served ("/personas/<slug>" for repo personas). */
  base: string;
  /** variant ("default" or kit slug) -> compiled template file name under `base`. */
  templates: Record<string, string>;
  /** variant -> preview SVG URL (the original drawing, for the picker). */
  previews: Record<string, string>;
}

/** Fine-line templates (Kamalini) carry many strands, so the byte cap is 450 KB. */
export const TEMPLATE_LIMITS = { bytes: 450 * 1024, commands: 20000 } as const;

export type PersonaCompileResult =
  | {
      ok: true;
      summary: PersonaSummary;
      templates: Record<string, PersonaTemplate>;
      /** Original SVGs to publish for previews. */
      assets: { rel: string; file: string; bytes: Uint8Array }[];
    }
  | { ok: false; errors: string[] };

const dec = new TextDecoder("utf-8", { fatal: true });

export function compileTemplate(
  bytes: Uint8Array,
  what = "template",
): { template: PersonaTemplate } | { errors: string[] } {
  const errors: string[] = [];
  if (bytes.byteLength > TEMPLATE_LIMITS.bytes) return { errors: [`${what}: larger than 450 KB`] };
  let svg;
  try {
    svg = parseSvg(dec.decode(bytes));
  } catch (e) {
    return { errors: [`${what}: ${(e as Error).message}`] };
  }
  const [x, y, w, h] = svg.viewBox;
  if (x !== 0 || y !== 0 || w !== 2048 || h !== 2560)
    errors.push(`${what}: viewBox must be "0 0 2048 2560"`);
  if (subpathCommandCount(svg.lines) > TEMPLATE_LIMITS.commands)
    errors.push(`${what}: more than 20,000 path commands`);
  const missing = SLOT_ANCHORS.filter((a) => !svg.anchors[a]);
  if (missing.length)
    errors.push(`${what}: missing anchors ${missing.map((a) => `a-${a}`).join(", ")}`);
  const extra = Object.keys(svg.anchors).filter(
    (a) => !(SLOT_ANCHORS as readonly string[]).includes(a),
  );
  if (extra.length)
    errors.push(`${what}: unknown anchors ${extra.map((a) => `a-${a}`).join(", ")}`);
  for (const r of svg.regions) {
    if (r.region !== HAIR_MASK && !(TEMPLATE_REGIONS as readonly string[]).includes(r.region)) {
      errors.push(
        `${what}: region "${r.region}" is not one of ${[...TEMPLATE_REGIONS, HAIR_MASK].join(", ")}`,
      );
    }
  }
  if (errors.length) return { errors };
  const a = svg.anchors as Record<(typeof SLOT_ANCHORS)[number], Pt2>;
  // the subject's left eye is on the image right
  if (a.eyeL[0] <= a.eyeR[0])
    errors.push(
      `${what}: a-eyeL is the subject's left eye and must be right of a-eyeR in the picture`,
    );
  const eyeY = (a.eyeL[1] + a.eyeR[1]) / 2;
  const iod = Math.hypot(a.eyeL[0] - a.eyeR[0], a.eyeL[1] - a.eyeR[1]);
  if (!(a.chin[1] > eyeY + iod * 0.6)) errors.push(`${what}: a-chin must be well below the eyes`);
  if (!(a.hairline[1] < eyeY - iod * 0.3))
    errors.push(`${what}: a-hairline must be above the eyes`);
  if (iod < 80 || iod > 700)
    errors.push(`${what}: eye distance ${Math.round(iod)} px is outside 80..700`);
  const fine = svg.lineMeta.flatMap((m, i) => (m.weight === "fine" ? [i] : []));
  const joinOf = (k: "neck-left" | "neck-right") => {
    const at = svg.lineMeta.flatMap((m, i) => (m.join === k ? [i] : []));
    if (at.length > 1) errors.push(`${what}: more than one data-join="${k}" line`);
    if (at.length === 1 && svg.lines[at[0]!]!.closed)
      errors.push(`${what}: the data-join="${k}" line must be open`);
    return at[0] ?? -1;
  };
  const neckLeft = joinOf("neck-left");
  const neckRight = joinOf("neck-right");
  if (neckLeft < 0 !== neckRight < 0)
    errors.push(`${what}: data-join needs both "neck-left" and "neck-right"`);
  if (errors.length) return { errors };
  return {
    template: {
      lines: svg.lines.map((s) => roundSubpath(s)),
      ...(fine.length ? { fine } : {}),
      ...(neckLeft >= 0 ? { joins: { neckLeft, neckRight } } : {}),
      regions: svg.regions
        .filter((r) => r.region !== HAIR_MASK)
        .map((r) => ({ region: r.region, sub: roundSubpath(r.sub) })),
      hairMask: svg.regions.filter((r) => r.region === HAIR_MASK).map((r) => roundSubpath(r.sub)),
      slot: { eyeL: a.eyeL, eyeR: a.eyeR, chin: a.chin, hairline: a.hairline },
    },
  };
}

export function compilePersona(
  json: unknown,
  src: KitSource,
  expectedSlug?: string,
): PersonaCompileResult {
  const parsed = PersonaFileSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (i) => `persona.json ${i.path.join(".") || "(root)"}: ${i.message}`,
      ),
    };
  }
  const p = parsed.data;
  const errors: string[] = [];
  if (expectedSlug && p.slug !== expectedSlug)
    errors.push(`persona.json slug: "${p.slug}" must match its folder name`);
  const templates: Record<string, PersonaTemplate> = {};
  const files: Record<string, string> = {};
  const previews: Record<string, string> = {};
  const assets: { rel: string; file: string; bytes: Uint8Array }[] = [];
  for (const [variant, rel] of Object.entries(p.templates)) {
    const bytes = src.read(rel);
    if (!bytes) {
      errors.push(`templates.${variant}: ${rel} is missing`);
      continue;
    }
    const res = compileTemplate(bytes, `templates.${variant}`);
    if ("errors" in res) {
      errors.push(...res.errors);
      continue;
    }
    if ((p.hair === "under-headwear" || p.hair === "template") && !res.template.hairMask.length) {
      errors.push(`templates.${variant}: hair "${p.hair}" needs a data-region="hairmask" shape`);
    }
    if (p.hair === "template" && !res.template.joins) {
      errors.push(
        `templates.${variant}: hair "template" needs data-join="neck-left" and "neck-right" lines`,
      );
    }
    templates[variant] = res.template;
    const json = new TextEncoder().encode(JSON.stringify(res.template));
    files[variant] = `${src.hash(json).slice(0, 8)}-${variant}.json`;
    // The picker thumbnail: the template's lines only (no anchors, no region tints), with an
    // empty oval where the person's face goes.
    const preview = new TextEncoder().encode(previewSvg(res.template));
    const svgFile = `${src.hash(preview).slice(0, 8)}-${variant}.svg`;
    previews[variant] = `${src.publicBase}/${svgFile}`;
    assets.push({ rel: "", file: svgFile, bytes: preview });
    // the authored template, verbatim (admin edits start from it)
    assets.push({ rel, file: `${src.hash(bytes).slice(0, 8)}-src-${variant}.svg`, bytes });
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    templates,
    assets,
    summary: {
      slug: p.slug,
      name: p.name,
      description: p.description,
      category: p.category,
      relationships: p.relationships,
      excludeKits: p.excludeKits,
      hair: p.hair,
      kits: p.kits,
      fit: p.fit,
      hidden: p.hidden,
      credits: p.credits,
      base: src.publicBase,
      templates: files,
      previews,
    },
  };
}

/** The template variant for a kit: its own, else "default". */
export function templateFor(summary: Pick<PersonaSummary, "templates">, kitSlug: string): string {
  return Object.hasOwn(summary.templates, kitSlug) ? kitSlug : "default";
}

const n1 = (v: number) => Math.round(v * 10) / 10;

function subpathD(s: Subpath): string {
  const d = s.d;
  let out = `M${n1(d[0]!)} ${n1(d[1]!)}`;
  for (let i = 2; i + 5 < d.length; i += 6) {
    out += `C${n1(d[i]!)} ${n1(d[i + 1]!)} ${n1(d[i + 2]!)} ${n1(d[i + 3]!)} ${n1(d[i + 4]!)} ${n1(d[i + 5]!)}`;
  }
  return s.closed ? `${out}Z` : out;
}

/** A small, clean SVG of a template for the scene picker. */
export function previewSvg(t: PersonaTemplate): string {
  const { eyeL, eyeR, chin, hairline } = t.slot;
  const cx = (eyeL[0] + eyeR[0] + chin[0] + hairline[0]) / 4;
  const iod = Math.hypot(eyeL[0] - eyeR[0], eyeL[1] - eyeR[1]);
  const cy = (hairline[1] + chin[1]) / 2;
  const ry = (chin[1] - hairline[1]) / 2 + iod * 0.15;
  const head = `<ellipse cx="${n1(cx)}" cy="${n1(cy)}" rx="${n1(iod * 1.05)}" ry="${n1(ry)}"/>`;
  const paths = t.lines.map((s) => `<path d="${subpathD(s)}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2560"><g fill="none" stroke="#2b1b14" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">${head}${paths}</g></svg>`;
}
