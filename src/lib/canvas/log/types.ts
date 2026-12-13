/**
 * Stroke log v3 (Kamalini: materials and the hatch command; v1 and v2 logs are read and upgraded
 * in memory, painting the same pixels): every studio action is a command. Coordinates are integers in the 2048 x 2560
 * artwork space, pressure is 0..255 and dt is milliseconds since the previous point. `ts` is
 * milliseconds since the first command of the painting (never wall-clock time).
 */
export const LOG_VERSION = 3;
export const ART_W = 2048;
export const ART_H = 2560;

/** [x, y, pressure 0..255, dt ms] */
export type LogPoint = [x: number, y: number, p: number, dt: number];

/** v3: how paint sits on the paper. "paint" (opaque, the default), "wash" (translucent
 * watercolour), "gold" (metallic gradient with seeded sparkles). */
export type Material = "paint" | "wash" | "gold";
export type FillCommand = {
  t: "fill";
  region: number;
  color: number;
  /** v3, "gold" only (a fill is otherwise opaque paint). */
  material?: "gold";
  ts: number;
};
export type BrushTexture = "none" | "dry-bamboo" | "kalam" | "pencil";
export type StrokeCommand = {
  t: "stroke";
  tool: "brush";
  brush: string;
  color: number;
  size: number;
  /** 0..100 edge softness */
  soft: number;
  /** v2: recorded per stroke so replays never depend on today's kit presets. v1 = "none". */
  texture?: BrushTexture;
  /** v2, kalam only: 0..100, how fast the ink runs out along the stroke. */
  ink?: number;
  /** v3: material (default "paint"). */
  material?: Material;
  /** v3: 1..100 % opacity of one stroke (default 100; wash presets use ~20). */
  opacity?: number;
  /** Region the stroke is clipped to ("Stay inside"), or null. */
  clip: number | null;
  pts: LogPoint[];
  ts: number;
};
export type EraseCommand = {
  t: "erase";
  size: number;
  soft: number;
  clip: number | null;
  pts: LogPoint[];
  ts: number;
};
/** A motif placed once: centre (x, y), size s px, rotation r in centidegrees. */
export type StampCommand = {
  t: "stamp";
  motifId: string;
  x: number;
  y: number;
  s: number;
  r: number;
  color: number;
  ts: number;
};
/** A motif repeated along a path every `spacing` px (pattern definition in the log's defs). */
export type PatternCommand = {
  t: "pattern";
  patternId: string;
  pts: LogPoint[];
  spacing: number;
  color: number;
  ts: number;
};
/**
 * v3 line-pattern brush: `lines` parallel lines `spacing` px apart following the drawn path, each
 * `width` px wide (the Kamalini hair and water hatching). Everything needed to replay is inline.
 */
export type HatchCommand = {
  t: "hatch";
  lines: number;
  spacing: number;
  /** Line width in tenths of a px (integers keep the log compact). */
  width10: number;
  color: number;
  clip: number | null;
  pts: LogPoint[];
  ts: number;
};
export type Command =
  FillCommand | StrokeCommand | EraseCommand | StampCommand | PatternCommand | HatchCommand;

/** Motif geometry in unit space (centred, longer side 1): cubic subpaths as in kit SVGs. */
export interface MotifDef {
  lineWeight: number;
  lines: { closed: boolean; d: number[] }[];
  fills: { closed: boolean; d: number[] }[];
}
export interface PatternDef {
  motifId: string;
  size: number;
  rotateWithPath: boolean;
}
/**
 * Every motif and pattern the painting used, embedded on first use. Replays (the gift page) read
 * these, never the kit's current assets, so replacing an artisan drawing never changes an old gift.
 */
export interface LogDefs {
  motifs: Record<string, MotifDef>;
  patterns: Record<string, PatternDef>;
}

export interface StrokeLog {
  v: 3;
  /** Version hash of the compiled kit the painting started with ("" for upgraded v1 logs). */
  kitVersion: string;
  defs: LogDefs;
  w: number;
  h: number;
  kit: string;
  engineVersion: string;
  /** Fingerprint of the region map the log was painted on; replay refuses a mismatch. */
  regionsHash: string;
  cmds: Command[];
  /** cmds[0..cursor) are applied; cmds[cursor..] is the redo tail. */
  cursor: number;
}

export function emptyLog(
  kit: string,
  engineVersion: string,
  regionsHash: string,
  kitVersion = "",
): StrokeLog {
  return {
    v: 3,
    kitVersion,
    defs: { motifs: {}, patterns: {} },
    w: ART_W,
    h: ART_H,
    kit,
    engineVersion,
    regionsHash,
    cmds: [],
    cursor: 0,
  };
}

export const hexToInt = (hex: string) => parseInt(hex.slice(1, 7), 16);
export const intToHex = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, "0")}`;
