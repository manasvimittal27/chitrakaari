/**
 * kit.json + assets -> StyleKit. Environment-agnostic: the caller supplies file reading and
 * hashing (Node fs + sha256 in scripts/build-kits.mts; Storage bytes in the admin).
 * Every problem is collected, so an author sees all of them at once.
 */
import type {
  CompiledMotif,
  CompiledRegion,
  CompiledStamp,
  KitFeature,
  LineSpec,
  Pt2,
  StyleKit,
} from "./compiled.ts";
import {
  ColourPlanSchema,
  DEFAULT_ANCHORS,
  type KitFile,
  KitFileSchema,
  STAMP_FEATURES,
  STAMP_REGIONS,
  type StampFeature,
} from "./schema.ts";
import { roundSubpath, type Subpath, subpathCommandCount } from "./svg/path.ts";
import { type ParsedSvg, parseSvg } from "./svg/parse.ts";

export const STAMP_VIEWBOX = 1000;
export const OUT_W = 2048;
export const OUT_H = 2560;
export const LIMITS = {
  stampBytes: 40 * 1024,
  stampCommands: 2000,
  motifBytes: 40 * 1024,
  borderBytes: 300 * 1024,
  borderCommands: 20000,
  sampleBytes: 400 * 1024,
} as const;

export interface KitSource {
  /** Raw bytes of a file relative to the kit folder, or null if missing. */
  read(rel: string): Uint8Array | null;
  /** Short content hash (hex) of some bytes. */
  hash(bytes: Uint8Array): string;
  /** Public base URL for this kit's hashed assets, e.g. "/kits/madhubani". */
  publicBase: string;
}

export interface EmittedAsset {
  rel: string;
  file: string;
  bytes: Uint8Array;
}

export type CompileResult =
  { ok: true; kit: StyleKit; assets: EmittedAsset[] } | { ok: false; errors: string[] };

const SIDE_MIRROR: Partial<Record<StampFeature, StampFeature>> = {
  eyeLeft: "eyeRight",
  eyeRight: "eyeLeft",
  browLeft: "browRight",
  browRight: "browLeft",
};

const dec = new TextDecoder("utf-8", { fatal: true });

export function compileKit(json: unknown, src: KitSource, expectedSlug?: string): CompileResult {
  const parsed = KitFileSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (i) => `kit.json ${i.path.join(".") || "(root)"}: ${i.message}`,
      ),
    };
  }
  const k = parsed.data;
  const errors: string[] = [];
  if (expectedSlug && k.slug !== expectedSlug) {
    errors.push(`kit.json slug: "${k.slug}" must match its folder name "${expectedSlug}"`);
  }
  const assets = new Map<string, EmittedAsset>();

  const emit = (rel: string, bytes: Uint8Array): string => {
    const ext = rel.slice(rel.lastIndexOf("."));
    const base = rel.slice(rel.lastIndexOf("/") + 1, rel.lastIndexOf("."));
    const file = `${src.hash(bytes).slice(0, 8)}-${base}${ext}`;
    assets.set(rel, { rel, file, bytes });
    return `${src.publicBase}/${file}`;
  };

  const loadSvg = (
    rel: string,
    maxBytes: number,
    what: string,
  ): { svg: ParsedSvg; url: string } | null => {
    const bytes = src.read(rel);
    if (!bytes) {
      errors.push(`${what}: ${rel} is missing`);
      return null;
    }
    if (bytes.byteLength > maxBytes) {
      errors.push(
        `${what}: ${rel} is ${Math.round(bytes.byteLength / 1024)} KB, the limit is ${maxBytes / 1024} KB`,
      );
      return null;
    }
    try {
      const svg = parseSvg(dec.decode(bytes));
      return { svg, url: emit(rel, bytes) };
    } catch (e) {
      errors.push(`${what}: ${rel}: ${(e as Error).message}`);
      return null;
    }
  };

  // ---- sample ----
  let sampleUrl = "";
  const sampleBytes = src.read(k.sample);
  if (!sampleBytes) errors.push(`sample: ${k.sample} is missing`);
  else if (sampleBytes.byteLength > LIMITS.sampleBytes)
    errors.push(`sample: ${k.sample} is larger than 400 KB`);
  else sampleUrl = emit(k.sample, sampleBytes);

  // ---- feature stamps ----
  const stamps: Partial<Record<StampFeature, CompiledStamp>> = {};
  const drawn = new Map<StampFeature, CompiledStamp>();
  for (const f of STAMP_FEATURES) {
    const ref = k.featureStamps[f];
    if (!ref || "mirrorOf" in ref) continue;
    const what = `featureStamps.${f}`;
    const got = loadSvg(ref.svg, LIMITS.stampBytes, what);
    if (!got) continue;
    const { svg } = got;
    const [vx, vy, vw, vh] = svg.viewBox;
    if (vx !== 0 || vy !== 0 || vw !== STAMP_VIEWBOX || vh !== STAMP_VIEWBOX) {
      errors.push(`${what}: viewBox must be "0 0 1000 1000", got "${svg.viewBox.join(" ")}"`);
      continue;
    }
    if (subpathCommandCount(svg.lines) + svg.regions.length > LIMITS.stampCommands) {
      errors.push(`${what}: more than ${LIMITS.stampCommands} path commands; simplify the drawing`);
    }
    const required = { ...DEFAULT_ANCHORS[f] };
    for (const [a, idx] of Object.entries(ref.anchors ?? {})) required[a] = idx;
    const names = Object.keys(required);
    const missing = names.filter((a) => !svg.anchors[a]);
    const extra = Object.keys(svg.anchors).filter((a) => !Object.hasOwn(required, a));
    if (missing.length)
      errors.push(`${what}: missing anchors ${missing.map((a) => `a-${a}`).join(", ")}`);
    if (extra.length)
      errors.push(`${what}: unknown anchors ${extra.map((a) => `a-${a}`).join(", ")}`);
    if (missing.length || extra.length) continue;
    const pts = names.map((a) => svg.anchors[a]!);
    if (f !== "ear" && collinear(pts)) errors.push(`${what}: anchors are (almost) on one line`);
    for (const r of svg.regions) {
      if (!(STAMP_REGIONS as readonly string[]).includes(r.region)) {
        errors.push(`${what}: region "${r.region}" is not one of ${STAMP_REGIONS.join(", ")}`);
      }
    }
    const st: CompiledStamp = {
      lines: svg.lines.map((s) => roundSubpath(s)),
      regions: svg.regions.map((r) => ({ region: r.region, sub: roundSubpath(r.sub) })),
      anchors: svg.anchors,
      landmarks: required,
    };
    drawn.set(f, st);
    stamps[f] = st;
  }
  for (const f of STAMP_FEATURES) {
    const ref = k.featureStamps[f];
    if (!ref || !("mirrorOf" in ref)) continue;
    const base = drawn.get(ref.mirrorOf);
    if (!base) continue; // schema or the drawn stamp already reported it
    if (SIDE_MIRROR[ref.mirrorOf] !== f) {
      errors.push(`featureStamps.${f}: can only mirror its other side`);
      continue;
    }
    stamps[f] = mirrorStamp(base, DEFAULT_ANCHORS[f]);
  }

  // ---- motifs ----
  const motifs: CompiledMotif[] = [];
  for (const m of k.motifs) {
    const what = `motifs.${m.id}`;
    const got = loadSvg(m.svgPath, LIMITS.motifBytes, what);
    if (!got) continue;
    const [vx, vy, vw, vh] = got.svg.viewBox;
    const s = 1 / Math.max(vw, vh);
    const cx = vx + vw / 2;
    const cy = vy + vh / 2;
    const norm = (sub: Subpath): Subpath =>
      roundSubpath(
        { closed: sub.closed, d: sub.d.map((v, i) => (i % 2 ? (v - cy) * s : (v - cx) * s)) },
        5,
      );
    motifs.push({
      id: m.id,
      name: m.name,
      defaultSize: m.defaultSize,
      lineWeight: m.lineWeight,
      lines: got.svg.lines.map(norm),
      fills: got.svg.regions.filter((r) => r.region === "fill").map((r) => norm(r.sub)),
      url: got.url,
    });
    const bad = got.svg.regions.find((r) => r.region !== "fill");
    if (bad) errors.push(`${what}: motif regions must use data-region="fill", got "${bad.region}"`);
  }

  // ---- border ----
  let border: StyleKit["border"] = null;
  if (k.borderSvg) {
    const got = loadSvg(k.borderSvg, LIMITS.borderBytes, "borderSvg");
    if (got) {
      const vb = got.svg.viewBox;
      if (vb[0] !== 0 || vb[1] !== 0 || vb[2] !== OUT_W || vb[3] !== OUT_H) {
        errors.push(`borderSvg: viewBox must be "0 0 2048 2560", got "${vb.join(" ")}"`);
      } else if (subpathCommandCount(got.svg.lines) > LIMITS.borderCommands) {
        errors.push(`borderSvg: more than ${LIMITS.borderCommands} path commands`);
      } else {
        const regions: CompiledRegion[] = got.svg.regions.map((r) => ({
          region: r.region,
          sub: roundSubpath(r.sub),
        }));
        const bad = regions.find((r) => r.region !== "border" && r.region !== "window");
        if (bad) {
          errors.push(`borderSvg: regions must be "border" or "window", got "${bad.region}"`);
        }
        if (regions.filter((r) => r.region === "window").length !== 1) {
          errors.push(
            'borderSvg: needs exactly one data-region="window" shape (the portrait opening)',
          );
        }
        border = { lines: got.svg.lines.map((s) => roundSubpath(s)), regions };
      }
    }
  }

  if (errors.length) return { ok: false, errors };
  // Optional colour-plan.json beside kit.json (suggestion chips in the studio).
  let colourPlan: StyleKit["colourPlan"];
  const planBytes = src.read("colour-plan.json");
  if (planBytes) {
    try {
      const plan = ColourPlanSchema.safeParse(JSON.parse(dec.decode(planBytes)));
      if (plan.success) colourPlan = plan.data.kinds;
      else
        errors.push(
          ...plan.error.issues.map(
            (i) => `colour-plan.json ${i.path.join(".") || "(root)"}: ${i.message}`,
          ),
        );
    } catch (e) {
      errors.push(`colour-plan.json: ${(e as Error).message}`);
    }
  }
  if (errors.length) return { ok: false, errors };
  const kit = toStyleKit(k, { sampleUrl, stamps, motifs, border, colourPlan });
  kit.version = src.hash(new TextEncoder().encode(JSON.stringify(kit))).slice(0, 8);
  return { ok: true, kit, assets: [...assets.values()] };
}

function toLineSpec(p: {
  weight: number;
  taper: [number, number];
  tip: number;
  doubleLineOffset: number;
  wobbleAmplitude: number;
  wobbleWavelength: number;
}): LineSpec {
  return {
    weight: p.weight,
    taper: p.taper,
    tip: p.tip,
    doubleLine: p.doubleLineOffset,
    wobble: { amplitude: p.wobbleAmplitude, wavelength: p.wobbleWavelength },
  };
}

function partialLineSpec(
  p: KitFile["line"]["perFeature"][KitFeature & keyof KitFile["line"]["perFeature"]],
): Partial<LineSpec> {
  const out: Partial<LineSpec> = {};
  if (!p) return out;
  if (p.weight !== undefined) out.weight = p.weight;
  if (p.taper !== undefined) out.taper = p.taper;
  if (p.tip !== undefined) out.tip = p.tip;
  if (p.doubleLineOffset !== undefined) out.doubleLine = p.doubleLineOffset;
  if (p.wobbleAmplitude !== undefined || p.wobbleWavelength !== undefined) {
    // wobble is one object in the engine; fill the missing half from the default
    out.wobble = { amplitude: p.wobbleAmplitude ?? NaN, wavelength: p.wobbleWavelength ?? NaN };
  }
  return out;
}

function toStyleKit(
  k: KitFile,
  x: Pick<StyleKit, "sampleUrl" | "stamps" | "motifs" | "border" | "colourPlan">,
): StyleKit {
  const def = toLineSpec(k.line);
  const features: StyleKit["lines"]["features"] = {};
  for (const [f, p] of Object.entries(k.line.perFeature)) {
    const part = partialLineSpec(p);
    if (part.wobble) {
      part.wobble = {
        amplitude: Number.isNaN(part.wobble.amplitude)
          ? def.wobble.amplitude
          : part.wobble.amplitude,
        wavelength: Number.isNaN(part.wobble.wavelength)
          ? def.wobble.wavelength
          : part.wobble.wavelength,
      };
    }
    features[f as KitFeature] = part;
  }
  // Persona template lines are drawn exactly like the face line unless the kit says otherwise,
  // so template and face read as one drawing.
  if (!features.template && features.face) features.template = { ...features.face };
  return {
    v: 2,
    slug: k.slug,
    version: "",
    name: k.name,
    label: k.label ?? `${k.name}${k.labelSuffix ?? "-inspired"}`,
    ...(k.label ? { ownStyle: true } : {}),
    region: k.region,
    story: k.story,
    sampleUrl: x.sampleUrl,
    hidden: k.hidden,
    renderer: "classic",
    lines: { color: k.lineColor, default: def, features, wobbleSeed: k.line.wobbleSeed },
    features: {
      show: k.faceRules.showFeatures,
      pupils: k.faceRules.pupils,
      pupilRatio: k.faceRules.pupilRatio,
      noseBridge: k.faceRules.noseBridge,
      mouthLine: k.faceRules.mouthLine,
    },
    figure: k.faceRules.figure,
    hair: { ...k.hairStyle },
    palette: k.palette.map((p) => ({ ...p })),
    paper: { ...k.paperTexture },
    backgroundColor: k.backgroundColor,
    border: x.border,
    enabledTools: [...k.enabledTools],
    brushes: k.brushes.map(({ material, opacity, ...b }) => ({
      ...b,
      // kept off older kits so their compiled bytes (and versions) do not change
      ...(material !== "paint" ? { material } : {}),
      ...(opacity !== 1 ? { opacity } : {}),
    })),
    motifs: x.motifs,
    patterns: k.patterns.map((p) => ({ ...p })),
    ...(k.hatches.length ? { hatches: k.hatches.map((h) => ({ ...h })) } : {}),
    ...(k.faceExtras ? { faceExtras: { ...k.faceExtras } } : {}),
    ...(k.templatesOnly ? { templatesOnly: true } : {}),
    ...(x.colourPlan ? { colourPlan: x.colourPlan } : {}),
    stamps: x.stamps,
    credits: { ...k.credits },
    defaults: { ...k.defaults },
  };
}

function collinear(pts: Pt2[]): boolean {
  // smallest singular value of the centred point cloud, relative to its spread
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of pts) {
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
    sxy += (x - mx) * (y - my);
  }
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const lo = tr / 2 - Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  return lo / (tr || 1) < 0.01;
}

function mirrorStamp(s: CompiledStamp, landmarks: Record<string, number | null>): CompiledStamp {
  const flip = (sub: Subpath): Subpath => ({
    closed: sub.closed,
    d: sub.d.map((v, i) => (i % 2 ? v : Math.round((STAMP_VIEWBOX - v) * 100) / 100)),
  });
  const anchors: Record<string, Pt2> = {};
  for (const [a, p] of Object.entries(s.anchors)) anchors[a] = [STAMP_VIEWBOX - p[0], p[1]];
  return {
    lines: s.lines.map(flip),
    regions: s.regions.map((r) => ({ region: r.region, sub: flip(r.sub) })),
    anchors,
    landmarks: { ...landmarks },
  };
}
