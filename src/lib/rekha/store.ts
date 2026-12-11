/**
 * The accepted outline on this device, so the studio opens instantly and offline. Keyed by
 * artworkId. Contains only the drawing (SVG, line layer, region map), never the photo.
 *
 * WebKit refuses Blobs in IndexedDB ("Error preparing Blob/File data to be stored in object
 * store"), so the line PNG is stored as bytes and rebuilt into a Blob on load. Records written
 * with a Blob by older builds still load.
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

export interface StoredBytes {
  bytes: ArrayBuffer;
  type: string;
}

type OutlineRecord = Omit<StoredOutline, "linePng"> & { linePng: StoredBytes | Blob };

const db = keyedDb("chitrakaari-rekha", 1, [{ name: "outlines", keyPath: "artworkId" }]);

export async function toRecord(o: StoredOutline): Promise<OutlineRecord> {
  return { ...o, linePng: { bytes: await o.linePng.arrayBuffer(), type: o.linePng.type } };
}

export function fromRecord(r: OutlineRecord): StoredOutline {
  const line = r.linePng;
  return {
    ...r,
    linePng:
      line instanceof Blob ? line : new Blob([line.bytes], { type: line.type || "image/png" }),
  };
}

export const saveOutline = async (o: StoredOutline) => db.put("outlines", await toRecord(o));
export const loadOutline = async (artworkId: string) => {
  const r = await db.get<OutlineRecord>("outlines", artworkId);
  return r ? fromRecord(r) : r;
};
export const deleteOutline = (artworkId: string) => db.delete("outlines", artworkId);
