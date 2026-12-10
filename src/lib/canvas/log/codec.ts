/**
 * Compact on-disk form of the stroke log: commands as arrays, `ts` as deltas, points flattened
 * with the first point absolute and the rest as [dx, dy, dp, dt] deltas. Decoding validates with
 * Zod and hard limits, so a corrupted or hostile file cannot blow up the studio.
 */
import { z } from "zod";

import { ART_H, ART_W, type Command, type LogPoint, type StrokeLog } from "./types";

export const MAX_COMMANDS = 20_000;
export const MAX_POINTS = 4_000;

type EncodedCmd =
  | ["f", number, number, number]
  | ["s", number, string, number, number, number, number | null, number[]]
  | ["e", number, number, number, number | null, number[]];

export interface EncodedLog {
  v: 1;
  w: number;
  h: number;
  kit: string;
  engineVersion: string;
  regionsHash: string;
  cursor: number;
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
        return ["f", dts, c.region, c.color];
      case "stroke":
        return ["s", dts, c.brush, c.color, c.size, c.soft, c.clip, encodePts(c.pts)];
      case "erase":
        return ["e", dts, c.size, c.soft, c.clip, encodePts(c.pts)];
    }
  });
  return {
    v: 1,
    w: log.w,
    h: log.h,
    kit: log.kit,
    engineVersion: log.engineVersion,
    regionsHash: log.regionsHash,
    cursor: log.cursor,
    cmds,
  };
}

const int = z.number().int();
const nonneg = int.min(0);
const ptsSchema = z
  .array(int.min(-65535).max(65535))
  .max(MAX_POINTS * 4)
  .refine((a) => a.length % 4 === 0 && a.length >= 4);
const encodedSchema = z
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
  const e = encodedSchema.parse(input);
  if (e.cursor > e.cmds.length) throw new Error("cursor out of range");
  let ts = 0;
  const cmds = e.cmds.map((c): Command => {
    ts += c[1];
    switch (c[0]) {
      case "f":
        return { t: "fill", region: c[2], color: c[3], ts };
      case "s":
        return {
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
      case "e":
        return {
          t: "erase",
          size: c[2],
          soft: c[3],
          clip: c[4],
          pts: checkPts(decodePts(c[5])),
          ts,
        };
    }
  });
  return {
    v: 1,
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
