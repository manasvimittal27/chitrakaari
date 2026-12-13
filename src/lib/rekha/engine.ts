/**
 * Rekha: landmarks + segmentation mask -> clean, fillable line drawing. No generative AI, no
 * network. Deterministic: the same input always gives a byte-identical SVG and region map.
 *
 *   prepare()  once per photo: face frame, canonical landmarks, mask silhouettes (slider-independent)
 *   render()   per slider change: caricature -> features -> style -> SVG   (target < 60 ms)
 *   finalise() on "Use this": region map + line layer at 2048 x 2560
 */
import { flattenSubpath } from "../kits/svg/path";
import { chaikin } from "./math/chaikin";
import { orient } from "./math/polygon";
import { mulberry32 } from "./math/rng";
import { apply, compose, invert, type Similarity } from "./math/similarity";
import { rdp } from "./math/simplify";
import type { Pt } from "./math/vec";
import {
  caricature,
  CARICATURE_DEFAULT,
  CARICATURE_MAX,
  CARICATURE_MIN,
} from "./landmarks/caricature";
import { MEAN_FACE } from "./landmarks/mean-face";
import {
  type CropRect,
  faceFrame,
  type FaceFrame,
  OUT_H,
  OUT_W,
  pixelLandmarks,
} from "./landmarks/normalise";
import { cropMask, MaskClass, type MaskLike } from "./silhouette/crop-mask";
import { type Silhouettes, traceSilhouettes } from "./silhouette/silhouettes";
import { buildFeatures } from "./features/features";
import type { FeaturePath } from "./features/types";
import { thin, traceSkeleton, xdogEdges, xdogParams } from "./detail/xdog";
import type { StyleKit } from "./style/kit";
import { getRenderer, type RenderedLine } from "./style/renderer";
import "./style/classic";
import { buildRegionMap, type RegionMap } from "./raster/regions";
import { writeSvg } from "./svg/write-svg";
import {
  cutHair,
  fitPersona,
  mapSilhouettes,
  mapSlot,
  occludeLines,
  occluderRings,
  type PersonaFit,
  type PersonaInput,
  personSlot,
  templateFrame,
  templatePaths,
} from "./persona/compose";
import { REKHA_VERSION } from "./version";
import type { EyeStyle } from "./features/face-extras";
import {
  DEFAULT_TUNING,
  fitEyesExact,
  jawOf,
  joinToJaw,
  slotWarp,
  warpedTemplatePaths,
} from "./persona/template-fit";

export interface RekhaOptions {
  /** 1.0 .. 1.6, default 1.15 */
  caricature: number;
  /** 0 .. 1, default 0 (off) */
  detail: number;
  /** Kits with face extras (Kamalini): eyes as in the photo or dreamy closed. */
  eyes?: EyeStyle;
}

export interface GrayCrop {
  width: number;
  height: number;
  /** 0..255 luma of the 4:5 crop. */
  data: Uint8Array;
}

export interface RekhaInput {
  /** 478 x (x, y, z), normalised to the intake image. */
  landmarks: Float32Array;
  image: { width: number; height: number };
  mask: MaskLike;
  crop: CropRect;
  kit: StyleKit;
  /** null = "Portrait only". */
  persona: PersonaInput | null;
  options: RekhaOptions;
  /** Seeds the wobble; derive from artworkId + kit slug. */
  seed: number;
  /** Only needed when options.detail > 0. */
  gray?: GrayCrop;
}

export interface Prepared {
  frame: FaceFrame;
  canon: Pt[];
  silhouettes: Silhouettes;
  detailAllowed: Uint8Array | null;
  input: Omit<RekhaInput, "options">;
}

export interface RekhaPreview {
  svg: string;
  paths: FeaturePath[];
  lines: RenderedLine[];
  engineVersion: string;
  options: RekhaOptions;
  timings: Record<string, number>;
  /** How the face was fitted into the persona template (null for portrait only). */
  personaFit: PersonaFit | null;
}

export interface RekhaFinal extends RekhaPreview {
  map: RegionMap;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function clampOptions(o: Partial<RekhaOptions>): RekhaOptions {
  const c = Number.isFinite(o.caricature) ? o.caricature! : CARICATURE_DEFAULT;
  const d = Number.isFinite(o.detail) ? o.detail! : 0;
  return {
    caricature: Math.round(Math.min(CARICATURE_MAX, Math.max(CARICATURE_MIN, c)) * 1000) / 1000,
    detail: Math.round(Math.min(1, Math.max(0, d)) * 100) / 100,
    ...(o.eyes === "closed" || o.eyes === "photo" ? { eyes: o.eyes } : {}),
  };
}

/** Swap the kit or persona of a prepared face (the tuning lab re-renders with edited copies). */
export function withOverrides(
  prep: Prepared,
  o: { kit?: StyleKit; persona?: PersonaInput | null },
): Prepared {
  return {
    ...prep,
    input: {
      ...prep.input,
      ...(o.kit ? { kit: o.kit } : {}),
      ...(o.persona !== undefined ? { persona: o.persona } : {}),
    },
  };
}

export function prepare(input: Omit<RekhaInput, "options">): Prepared {
  const { landmarks, image, mask, crop } = input;
  const px = pixelLandmarks(landmarks, image.width, image.height);
  const frame = faceFrame(px, crop, image.width, image.height);
  const canon = px.map((p) => apply(frame.toCanon, p));
  const cm = cropMask(mask, crop, image.width, frame.imageToOut);
  const silhouettes = traceSilhouettes(cm);
  const detailAllowed = input.gray ? clothesMask(input.gray, mask, image.width, frame) : null;
  return { frame, canon, silhouettes, detailAllowed, input };
}

export function render(prep: Prepared, opts: Partial<RekhaOptions>): RekhaPreview {
  const options = clampOptions(opts);
  const t: Record<string, number> = {};
  let t0 = now();
  const { kit, seed } = prep.input;
  const car = caricature(prep.canon, MEAN_FACE, options.caricature);
  t.caricature = now() - t0;

  t0 = now();
  const persona = prep.input.persona;
  let canonToOut: Similarity = prep.frame.canonToOut;
  let silhouettes = prep.silhouettes;
  let personaFit: PersonaFit | null = null;
  let template: FeaturePath[] = [];
  let occluders: Pt[][] = [];
  let joins: { left: number; right: number } | null = null;
  const tuning = persona?.fit ?? DEFAULT_TUNING;
  if (persona && persona.hair === "template") {
    // Kamalini: the face moves by an eye-exact similarity, the template bends to meet it.
    const win = kit.border?.regions.find((r) => r.region === "window");
    const tf = templateFrame(win ? flattenSubpath(win.sub, 1) : null, OUT_W, OUT_H);
    const target = mapSlot(tf, persona.template.slot);
    personaFit = fitEyesExact(personSlot(car.points, canonToOut, silhouettes.hair), target, tuning);
    canonToOut = compose(personaFit.T, canonToOut);
    silhouettes = { ...mapSilhouettes(personaFit.T, silhouettes), hair: null };
    const p = personaFit.person;
    const personOut = {
      eyeL: apply(personaFit.T, p.eyeL),
      eyeR: apply(personaFit.T, p.eyeR),
      chin: apply(personaFit.T, p.chin),
      hairline: apply(personaFit.T, p.hairline),
    };
    const warp = slotWarp(target, personOut, tuning.warpRadius);
    const res = warpedTemplatePaths(persona.template, tf, warp);
    template = res.paths;
    joins = res.joins;
    occluders = res.masks;
  } else if (persona) {
    const win = kit.border?.regions.find((r) => r.region === "window");
    const tf = templateFrame(win ? flattenSubpath(win.sub, 1) : null, OUT_W, OUT_H);
    personaFit = fitPersona(
      personSlot(car.points, canonToOut, silhouettes.hair),
      mapSlot(tf, persona.template.slot),
    );
    canonToOut = compose(personaFit.T, canonToOut);
    silhouettes = mapSilhouettes(personaFit.T, silhouettes);
    if (persona.hair === "none") silhouettes = { ...silhouettes, hair: null };
    else if (persona.hair === "under-headwear" && silhouettes.hair) {
      const masks = persona.template.hairMask.map((m) =>
        flattenSubpath(m, 1).map((p) => apply(tf, p)),
      );
      silhouettes = { ...silhouettes, hair: cutHair(silhouettes.hair, masks, OUT_W, OUT_H) };
    }
    template = templatePaths(persona.template, tf);
    occluders = occluderRings(persona.template, tf);
  }
  const eyes: EyeStyle = options.eyes ?? kit.faceExtras?.eyeStyle ?? "photo";
  let paths = buildFeatures({
    canon: car.points,
    canonToOut,
    silhouettes,
    kit,
    detail: options.detail,
    frameBottom: kit.border ? windowBottom(kit.border) : OUT_H,
    headOnly: !!persona,
    eyes,
  });
  if (persona) {
    if (joins) {
      // attach the template's neck lines to the person's jaw
      const face = paths.find((q) => q.id === "face");
      const down: Pt = [-canonToOut.b, canonToOut.a];
      const jaw = face ? jawOf(face.points, down) : [];
      const j = joins as { left: number; right: number };
      for (const k of [j.left, j.right]) {
        const line = template[k];
        if (line && jaw.length)
          template[k] = { ...line, points: joinToJaw(line.points, jaw, tuning.neckBlend) };
      }
    }
    paths = [...template, ...occludeLines(paths, occluders)];
  } else if (options.detail > 0 && prep.input.gray && prep.detailAllowed) {
    // the detail layer traces the photo's clothes, so it is portrait-only
    paths.push(...detailPaths(prep.input.gray, prep.detailAllowed, options.detail));
  }
  if (kit.border) paths.push(...borderPaths(kit.border));
  t.features = now() - t0;

  t0 = now();
  const renderer = getRenderer(kit.renderer);
  const rng = mulberry32((seed ^ kit.lines.wobbleSeed) >>> 0);
  const lines: RenderedLine[] = [];
  for (const p of paths) {
    const solid = p.solid ? renderer.renderSolid?.(p, kit) : null;
    if (solid) lines.push(solid);
    const l = renderer.renderFeature(p, kit, rng);
    if (l) lines.push(l);
  }
  const svg = writeSvg({
    width: OUT_W,
    height: OUT_H,
    color: kit.lines.color,
    engineVersion: REKHA_VERSION,
    kit: kit.slug,
    lines,
    clips: paths.filter((p) => p.closed),
  });
  t.svg = now() - t0;
  return {
    svg,
    paths,
    lines,
    engineVersion: REKHA_VERSION,
    options: kit.faceExtras ? { ...options, eyes } : options,
    timings: t,
    personaFit,
  };
}

export function finalise(preview: RekhaPreview): RekhaFinal {
  const t0 = now();
  const map = buildRegionMap(preview.paths, preview.lines, OUT_W, OUT_H);
  return { ...preview, map, timings: { ...preview.timings, regions: now() - t0 } };
}

/** One-shot convenience (tests, likeness tooling). */
export function renderOutline(
  input: RekhaInput,
  { regions = false } = {},
): RekhaPreview | RekhaFinal {
  const preview = render(prepare(input), input.options);
  return regions ? finalise(preview) : preview;
}

/** The kit's border, already in output px: redrawn in the kit line, its tiles fillable. */
export function borderPaths(border: NonNullable<StyleKit["border"]>): FeaturePath[] {
  const out: FeaturePath[] = [];
  border.lines.forEach((sub, i) => {
    const pts = flattenSubpath(sub, 0.75);
    if (pts.length > 1)
      out.push({
        id: `border-line-${i}`,
        feature: "border",
        closed: sub.closed,
        points: pts,
        line: true,
      });
  });
  border.regions.forEach((r, i) => {
    const pts = flattenSubpath(r.sub, 0.75);
    if (pts.length < 3) return;
    if (r.region === "window") {
      out.push({
        id: "window",
        feature: "border",
        closed: true,
        points: orient(pts, true),
        line: false,
      });
    } else {
      out.push({
        id: `border-${i}`,
        feature: "border",
        closed: true,
        points: orient(pts, true),
        region: "border",
        line: false,
      });
    }
  });
  return out;
}

function windowBottom(border: NonNullable<StyleKit["border"]>): number {
  const w = border.regions.find((r) => r.region === "window");
  if (!w) return OUT_H;
  let y = 0;
  for (let i = 1; i < w.sub.d.length; i += 2) y = Math.max(y, w.sub.d[i]!);
  return y;
}

// ---- detail layer helpers -------------------------------------------------------------------

/** Clothes + accessories in gray-crop pixels, eroded so silhouette edges are not traced twice. */
function clothesMask(gray: GrayCrop, mask: MaskLike, imageW: number, frame: FaceFrame): Uint8Array {
  const outToImage = invert(frame.imageToOut);
  const sx = OUT_W / gray.width;
  const sy = OUT_H / gray.height;
  const imgPerMask = imageW / mask.width;
  const raw = new Uint8Array(gray.width * gray.height);
  for (let y = 0; y < gray.height; y++) {
    for (let x = 0; x < gray.width; x++) {
      const p = apply(outToImage, [(x + 0.5) * sx, (y + 0.5) * sy]);
      const mx = Math.floor(p[0] / imgPerMask);
      const my = Math.floor(p[1] / imgPerMask);
      if (mx < 0 || my < 0 || mx >= mask.width || my >= mask.height) continue;
      const c = mask.data[my * mask.width + mx];
      if (c === MaskClass.clothes || c === MaskClass.others) raw[y * gray.width + x] = 1;
    }
  }
  return erode(raw, gray.width, gray.height, 3);
}

function erode(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  let a = src;
  for (let k = 0; k < r; k++) {
    const b = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        b[i] = a[i]! & a[i - 1]! & a[i + 1]! & a[i - w]! & a[i + w]!;
      }
    }
    a = b;
  }
  return a;
}

function detailPaths(gray: GrayCrop, allowed: Uint8Array, detail: number): FeaturePath[] {
  const edges = thin(
    xdogEdges(gray.data, gray.width, gray.height, allowed, xdogParams(detail)),
    gray.width,
    gray.height,
  );
  const sx = OUT_W / gray.width;
  const sy = OUT_H / gray.height;
  const minLen = 70 + (30 - 70) * detail;
  const out: FeaturePath[] = [];
  let n = 0;
  for (const line of traceSkeleton(edges, gray.width, gray.height)) {
    const pts: Pt[] = line.map(([x, y]) => [(x + 0.5) * sx, (y + 0.5) * sy]);
    let L = 0;
    for (let i = 1; i < pts.length; i++)
      L += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    if (L < minLen) continue;
    const smooth = chaikin(rdp(pts, 1.5), false, 2);
    out.push({ id: `detail-${n++}`, feature: "detail", closed: false, points: smooth, line: true });
    if (n >= 400) break;
  }
  return out;
}
