/**
 * The accepted outline on this device, so the studio opens instantly and offline. Keyed by
 * artworkId. Contains only the drawing (SVG, line layer, region map), never the photo.
 */
import { keyedDb } from "../idb";
import type { RekhaOptions } from "./engine";
import type { RegionsJson } from "./worker/protocol";

export interface StoredOutline {
  artworkId: string;
  svg: string;
  linePng: Blob;
  regionsRle: Uint8Array;
  regionsJson: RegionsJson;
  options: RekhaOptions;
  engineVersion: string;
  acceptedAt: number;
  /** False until the files reached Storage (retried from the studio when offline). */
  uploaded: boolean;
}

const db = keyedDb("chitrakaari-rekha", 1, [{ name: "outlines", keyPath: "artworkId" }]);

export const saveOutline = (o: StoredOutline) => db.put("outlines", o);
export const loadOutline = (artworkId: string) => db.get<StoredOutline>("outlines", artworkId);
export const deleteOutline = (artworkId: string) => db.delete("outlines", artworkId);
