/**
 * Compact on-disk form of the stroke log (v3; v1 and v2 files are still read and upgraded in
 * memory): commands as arrays, `ts` as deltas, points flattened
 * with the first point absolute and the rest as [dx, dy, dp, dt] deltas. Decoding validates with
 * Zod and hard limits, so a corrupted or hostile file cannot blow up the studio.
 */
import { z } from "zod";

import {
  ART_H,
  ART_W,
  type BrushTexture,
  type Command,
  type LogDefs,
  type LogPoint,
  type Material,
  type StrokeLog,
} from "./types";

export const MAX_COMMANDS = 20_000;
export const MAX_POINTS = 4_000;
export const MAX_MOTIFS = 40;
export const MAX_MOTIF_NUMBERS = 6_000;

/** Append only: the index is what the file stores. */
const TEXTURES: readonly BrushTexture[] = ["none", "dry-bamboo", "kalam", "pencil"];
const MATERIALS: readonly Material[] = ["paint", "wash", "gold"];

type EncodedCmd =
  | ["f", number, number, number]
  | ["f", number, number, number, number]
  | ["s", number, string, number, number, number, number | null, number[]]
  | ["s", number, string, number, number, number, number | null, number[], number, number]
  | [
      "s",
      number,
      string,
      number,
      number,
      number,
      number | null,
      number[],
      number,
      number,
      number,
      number,
    ]
  | ["h", number, number, number, number, number, number | null, number[]]
  | ["e", number, number, number, number | null, number[]]
  | ["m", number, string, number, number, number, number, number]
  | ["p", number, string, number, number, number[]];

export interface EncodedLog {
  v: 3;
  w: number;
  h: number;
  kit: string;
  kitVersion: string;
  engineVersion: string;
  regionsHash: string;
  cursor: number;
  defs: LogDefs;
  cmds: EncodedCmd[];
}

function encodePts(pts: readonly LogPoint[]): number[] {
  const out: number[] = [];
  let px = 0;
  let py = 0;
  let pp = 0;
  pts.forEach(([x, y, p, dt], i) => {
    if (i === 0) out.push(x, y, p, dt);
    else out.push(x - px, y - py, p - pp, dt);
    px = x;
    py = y;
    pp = p;
  });
  return out;
}

function decodePts(flat: readonly number[]): LogPoint[] {
  const out: LogPoint[] = [];
  let x = 0;
  let y = 0;
  let p = 0;
  for (let i = 0; i + 3 < flat.length; i += 4) {
    if (i === 0) {
      x = flat[0]!;
      y = flat[1]!;
      p = flat[2]!;
    } else {
      x += flat[i]!;
      y += flat[i + 1]!;
      p += flat[i + 2]!;
    }
    out.push([x, y, p, flat[i + 3]!]);
  }
  return out;
}

export function encodeLog(log: StrokeLog): EncodedLog {
  let prev = 0;
  const cmds = log.cmds.map((c): EncodedCmd => {
    const dts = c.ts - prev;
    prev = c.ts;
    switch (c.t) {
      case "fill":
        return c.material === "gold"
          ? ["f", dts, c.region, c.color, MATERIALS.indexOf("gold")]
          : ["f", dts, c.region, c.color];
      case "hatch":
        return ["h", dts, c.lines, c.spacing, c.width10, c.color, c.clip, encodePts(c.pts)];
      case "stroke": {
        const tex = TEXTURES.indexOf(c.texture ?? "none");
        const mat = MATERIALS.indexOf(c.material ?? "paint");
        const opacity = c.opacity ?? 100;
        const base = [
          "s",
          dts,
          c.brush,
          c.color,
          c.size,
          c.soft,
          c.clip,
          encodePts(c.pts),
        ] as const;
        if (mat > 0 || opacity !== 100)
          return [...base, Math.max(0, tex), c.ink ?? 0, Math.max(0, mat), opacity];
        return tex > 0 || c.ink ? [...base, Math.max(0, tex), c.ink ?? 0] : [...base];
      }
      case "erase":
        return ["e", dts, c.size, c.soft, c.clip, encodePts(c.pts)];
      case "stamp":
        return ["m", dts, c.motifId, c.x, c.y, c.s, c.r, c.color];
      case "pattern":
        return ["p", dts, c.patternId, c.spacing, c.color, encodePts(c.pts)];
    }
  });
  return {
    v: 3,
    w: log.w,
    h: log.h,
    kit: log.kit,
    kitVersion: log.kitVersion,
    engineVersion: log.engineVersion,
    regionsHash: log.regionsHash,
    cursor: log.cursor,
    defs: log.defs,
    cmds,
  };
}

const int = z.number().int();
const nonneg = int.min(0);
const ptsSchema = z
  .array(int.min(-65535).max(65535))
  .max(MAX_POINTS * 4)
  .refine((a) => a.length % 4 === 0 && a.length >= 4);
const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const color = int.min(0).max(0xffffff);
const subpath = z
  .object({
    closed: z.boolean(),
    d: z
      .array(z.number().finite().min(-4).max(4))
      .max(MAX_MOTIF_NUMBERS)
      .refine((d) => d.length >= 8 && (d.length - 2) % 6 === 0),
  })
  .strict();
const defsSchema = z
  .object({
    motifs: z
      .record(
        id,
        z
          .object({
            lineWeight: z.number().min(0.005).max(0.2),
            lines: z.array(subpath).max(200),
            fills: z.array(subpath).max(200),
          })
          .strict(),
      )
      .refine((m) => Object.keys(m).length <= MAX_MOTIFS)
      .refine(
        (m) =>
          Object.values(m).reduce(
            (n, x) => n + [...x.lines, ...x.fills].reduce((k, sp) => k + sp.d.length, 0),
            0,
          ) <=
          MAX_MOTIF_NUMBERS * 4,
        "motif definitions too large",
      ),
    patterns: z
      .record(
        id,
        z
          .object({ motifId: id, size: z.number().min(4).max(200), rotateWithPath: z.boolean() })
          .strict(),
      )
      .refine((p) => Object.keys(p).length <= 16),
  })
  .strict();
const strokeV1 = [
  z.literal("s"),
  nonneg,
  id,
  color,
  int.min(1).max(600),
  int.min(0).max(100),
  int.min(0).max(65535).nullable(),
  ptsSchema,
] as const;
const fillV1 = [z.literal("f"), nonneg, int.min(1).max(65535), color] as const;
const strokeV2 = [...strokeV1, int.min(0).max(TEXTURES.length - 1), int.min(0).max(100)] as const;
/** v2 commands (v3 adds the forms below; a v2 file may not contain them). */
const v2Cmds = [
  z.tuple(fillV1),
  z.tuple(strokeV1),
  z.tuple([...strokeV1, int.min(0).max(2), int.min(0).max(100)]),
  z.tuple([
    z.literal("e"),
    nonneg,
    int.min(1).max(600),
    int.min(0).max(100),
    int.min(0).max(65535).nullable(),
    ptsSchema,
  ]),
  z.tuple([
    z.literal("m"),
    nonneg,
    id,
    int.min(-512).max(ART_W + 512),
    int.min(-512).max(ART_H + 512),
    int.min(4).max(2048),
    int.min(-36000).max(36000),
    color,
  ]),
  z.tuple([z.literal("p"), nonneg, id, int.min(4).max(400), color, ptsSchema]),
] as const;
const cmdSchemaV2 = z.union(v2Cmds);
const cmdSchemaV3 = z.union([
  ...v2Cmds,
  z.tuple(strokeV2),
  z.tuple([...fillV1, z.literal(MATERIALS.indexOf("gold"))]),
  z.tuple([...strokeV2, int.min(0).max(MATERIALS.length - 1), int.min(1).max(100)]),
  z.tuple([
    z.literal("h"),
    nonneg,
    int.min(2).max(9),
    int.min(2).max(60),
    int.min(5).max(120),
    color,
    int.min(0).max(65535).nullable(),
    ptsSchema,
  ]),
]);
const encodedFields = {
  w: z.literal(ART_W),
  h: z.literal(ART_H),
  kit: id,
  kitVersion: z.string().regex(/^([0-9a-f]{8})?$/),
  engineVersion: z.string().max(32),
  regionsHash: z.string().regex(/^[0-9a-f]{8}$/),
  cursor: nonneg,
  defs: defsSchema,
};
const encodedV2 = z
  .object({ ...encodedFields, v: z.literal(2), cmds: z.array(cmdSchemaV2).max(MAX_COMMANDS) })
  .strict();
const encodedV3 = z
  .object({ ...encodedFields, v: z.literal(3), cmds: z.array(cmdSchemaV3).max(MAX_COMMANDS) })
  .strict();
/** Phase 2 logs: fill, stroke and erase only. */
const encodedV1 = z
  .object({
    v: z.literal(1),
    w: z.literal(ART_W),
    h: z.literal(ART_H),
    kit: z.string().regex(/^[a-z0-9-]{1,40}$/),
    engineVersion: z.string().max(32),
    regionsHash: z.string().regex(/^[0-9a-f]{8}$/),
    cursor: nonneg,
    cmds: z
      .array(
        z.union([
          z.tuple([z.literal("f"), nonneg, int.min(1).max(65535), int.min(0).max(0xffffff)]),
          z.tuple([
            z.literal("s"),
            nonneg,
            z.string().regex(/^[a-z0-9-]{1,40}$/),
            int.min(0).max(0xffffff),
            int.min(1).max(600),
            int.min(0).max(100),
            int.min(0).max(65535).nullable(),
            ptsSchema,
          ]),
          z.tuple([
            z.literal("e"),
            nonneg,
            int.min(1).max(600),
            int.min(0).max(100),
            int.min(0).max(65535).nullable(),
            ptsSchema,
          ]),
        ]),
      )
      .max(MAX_COMMANDS),
  })
  .strict();

export function decodeLog(input: unknown): StrokeLog {
  const version = (input as { v?: unknown } | null)?.v;
  const e =
    version === 1
      ? { ...encodedV1.parse(input), kitVersion: "", defs: { motifs: {}, patterns: {} } }
      : version === 2
        ? encodedV2.parse(input)
        : encodedV3.parse(input);
  if (e.cursor > e.cmds.length) throw new Error("cursor out of range");
  const defs = e.defs as LogDefs;
  for (const p of Object.values(defs.patterns)) {
    if (!Object.hasOwn(defs.motifs, p.motifId)) throw new Error("pattern uses an unknown motif");
  }
  let ts = 0;
  const cmds = (e.cmds as EncodedCmd[]).map((c): Command => {
    ts += c[1];
    switch (c[0]) {
      case "f":
        return c.length === 5 && MATERIALS[c[4] ?? 0] === "gold"
          ? { t: "fill", region: c[2], color: c[3], material: "gold", ts }
          : { t: "fill", region: c[2], color: c[3], ts };
      case "h":
        return {
          t: "hatch",
          lines: c[2],
          spacing: c[3],
          width10: c[4],
          color: c[5],
          clip: c[6],
          pts: checkPts(decodePts(c[7])),
          ts,
        };
      case "s": {
        const cmd: Command = {
          t: "stroke",
          tool: "brush",
          brush: c[2],
          color: c[3],
          size: c[4],
          soft: c[5],
          clip: c[6],
          pts: checkPts(decodePts(c[7])),
          ts,
        };
        const [tex = 0, ink = 0, mat = 0, opacity = 100] = c.slice(8) as number[];
        if (tex || ink) {
          cmd.texture = TEXTURES[tex]!;
          if (ink) cmd.ink = ink;
        }
        if (mat) cmd.material = MATERIALS[mat]!;
        if (opacity !== 100) cmd.opacity = opacity;
        return cmd;
      }
      case "e":
        return {
          t: "erase",
          size: c[2],
          soft: c[3],
          clip: c[4],
          pts: checkPts(decodePts(c[5])),
          ts,
        };
      case "m":
        if (!Object.hasOwn(defs.motifs, c[2])) throw new Error("stamp uses an unknown motif");
        return { t: "stamp", motifId: c[2], x: c[3], y: c[4], s: c[5], r: c[6], color: c[7], ts };
      case "p":
        if (!Object.hasOwn(defs.patterns, c[2])) throw new Error("unknown pattern");
        return {
          t: "pattern",
          patternId: c[2],
          spacing: c[3],
          color: c[4],
          pts: checkPts(decodePts(c[5])),
          ts,
        };
    }
  });
  return {
    v: 3,
    kitVersion: e.kitVersion,
    defs,
    w: e.w,
    h: e.h,
    kit: e.kit,
    engineVersion: e.engineVersion,
    regionsHash: e.regionsHash,
    cursor: e.cursor,
    cmds,
  };
}

function checkPts(pts: LogPoint[]): LogPoint[] {
  for (const [x, y, p, dt] of pts) {
    if (
      x < -512 ||
      y < -512 ||
      x > ART_W + 512 ||
      y > ART_H + 512 ||
      p < 0 ||
      p > 255 ||
      dt < 0 ||
      dt > 65535
    ) {
      throw new Error("stroke point out of range");
    }
  }
  return pts;
}

export const logToJson = (log: StrokeLog) => JSON.stringify(encodeLog(log));
export const logFromJson = (json: string) => decodeLog(JSON.parse(json));
