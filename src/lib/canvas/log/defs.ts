import type { StyleKit } from "../../rekha/style/kit";
import type { Command, LogDefs } from "./types";

/**
 * Embed the motif (and pattern) a stamp or pattern command uses into the log's defs, copied from
 * the kit. Returns false if the kit does not have it (the command must then be dropped).
 */
export function ensureDefs(defs: LogDefs, kit: StyleKit, cmd: Command): boolean {
  if (cmd.t !== "stamp" && cmd.t !== "pattern") return true;
  let motifId: string;
  if (cmd.t === "pattern") {
    if (!Object.hasOwn(defs.patterns, cmd.patternId)) {
      const p = kit.patterns.find((x) => x.id === cmd.patternId);
      if (!p) return false;
      defs.patterns[p.id] = { motifId: p.motifId, size: p.size, rotateWithPath: p.rotateWithPath };
    }
    motifId = defs.patterns[cmd.patternId]!.motifId;
  } else {
    motifId = cmd.motifId;
  }
  if (Object.hasOwn(defs.motifs, motifId)) return true;
  const m = kit.motifs.find((x) => x.id === motifId);
  if (!m) return false;
  defs.motifs[m.id] = { lineWeight: m.lineWeight, lines: m.lines, fills: m.fills };
  return true;
}
