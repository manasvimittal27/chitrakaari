/**
 * A finished painting on this device: the signed final PNG, its preview and the region map the
 * time-lapse needs. Written by the studio's Finish, read by /finish. Nothing leaves the phone
 * unless the person sends it as a gift.
 *
 * Stored as bytes, not Blobs: WebKit refuses Blobs in IndexedDB (see rekha/store.ts).
 */
import { keyedDb } from "../idb";
import type { CreateArtworkDraftInput } from "../validation/intake";

export interface FinishedPainting {
  artworkId: string;
  finalPng: Blob;
  previewJpg: Blob;
  regionsPng: Blob;
  signature: string;
  kitSlug: string;
  paintSeconds: number;
  strokeCount: number;
  finishedAt: number;
  /** Metadata for the server draft, captured at Finish (the intake record expires after 7 days). */
  draft: CreateArtworkDraftInput | null;
}

type Bytes = { bytes: ArrayBuffer; type: string };
type FinishedRecord = Omit<FinishedPainting, "finalPng" | "previewJpg" | "regionsPng"> & {
  finalPng: Bytes;
  previewJpg: Bytes;
  regionsPng: Bytes;
};

const db = keyedDb("chitrakaari-finish", 1, [{ name: "finished", keyPath: "artworkId" }]);

const toBytes = async (b: Blob): Promise<Bytes> => ({ bytes: await b.arrayBuffer(), type: b.type });
const toBlob = (b: Bytes) => new Blob([b.bytes], { type: b.type });

export async function saveFinished(p: FinishedPainting) {
  const rec: FinishedRecord = {
    ...p,
    finalPng: await toBytes(p.finalPng),
    previewJpg: await toBytes(p.previewJpg),
    regionsPng: await toBytes(p.regionsPng),
  };
  await db.put("finished", rec);
}

export async function loadFinished(artworkId: string): Promise<FinishedPainting | undefined> {
  const r = await db.get<FinishedRecord>("finished", artworkId);
  if (!r) return undefined;
  return {
    ...r,
    finalPng: toBlob(r.finalPng),
    previewJpg: toBlob(r.previewJpg),
    regionsPng: toBlob(r.regionsPng),
  };
}

export const deleteFinished = (artworkId: string) => db.delete("finished", artworkId);
