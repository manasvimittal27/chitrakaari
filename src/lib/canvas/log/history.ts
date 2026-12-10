import type { Command, StrokeLog } from "./types";

/** Unlimited undo/redo over the command stack. A new command after an undo drops the redo tail. */
export function pushCommand(log: StrokeLog, cmd: Command): StrokeLog {
  return { ...log, cmds: [...log.cmds.slice(0, log.cursor), cmd], cursor: log.cursor + 1 };
}

export const canUndo = (log: StrokeLog) => log.cursor > 0;
export const canRedo = (log: StrokeLog) => log.cursor < log.cmds.length;

export function undo(log: StrokeLog): StrokeLog {
  return canUndo(log) ? { ...log, cursor: log.cursor - 1 } : log;
}

export function redo(log: StrokeLog): StrokeLog {
  return canRedo(log) ? { ...log, cursor: log.cursor + 1 } : log;
}

/** Applied commands only. */
export const applied = (log: StrokeLog) => log.cmds.slice(0, log.cursor);
