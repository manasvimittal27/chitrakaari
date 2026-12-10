/**
 * Stroke log v1: every studio action is a command. Coordinates are integers in the 2048 x 2560
 * artwork space, pressure is 0..255 and dt is milliseconds since the previous point. `ts` is
 * milliseconds since the first command of the painting (never wall-clock time).
 */
export const LOG_VERSION = 1;
export const ART_W = 2048;
export const ART_H = 2560;

/** [x, y, pressure 0..255, dt ms] */
export type LogPoint = [x: number, y: number, p: number, dt: number];

export type FillCommand = { t: "fill"; region: number; color: number; ts: number };
export type StrokeCommand = {
  t: "stroke";
  tool: "brush";
  brush: string;
  color: number;
  size: number;
  /** 0..100 edge softness */
  soft: number;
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
export type Command = FillCommand | StrokeCommand | EraseCommand;

export interface StrokeLog {
  v: 1;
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

export function emptyLog(kit: string, engineVersion: string, regionsHash: string): StrokeLog {
  return { v: 1, w: ART_W, h: ART_H, kit, engineVersion, regionsHash, cmds: [], cursor: 0 };
}

export const hexToInt = (hex: string) => parseInt(hex.slice(1, 7), 16);
export const intToHex = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, "0")}`;
