/**
 * The stroke log on this device (IndexedDB), written after every command so closing the tab
 * loses nothing that was painted. The log reaches Storage only if the painting is sent.
 */
import { keyedDb } from "../idb";

export interface StoredLog {
  artworkId: string;
  /** logToJson() output. */
  json: string;
  paintSeconds: number;
  savedAt: number;
  /** Unused since the studio became device-only (kept so older records still type-check). */
  cloudSavedAt?: number;
}

const db = keyedDb("chitrakaari-studio", 1, [{ name: "logs", keyPath: "artworkId" }]);

export const saveLocalLog = (r: StoredLog) => db.put("logs", r);
export const loadLocalLog = (artworkId: string) => db.get<StoredLog>("logs", artworkId);
export const deleteLocalLog = (artworkId: string) => db.delete("logs", artworkId);
