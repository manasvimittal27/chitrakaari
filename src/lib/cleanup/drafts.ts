/**
 * Stale-draft cleanup: deletes unfinished artworks with no gift after the retention
 * window, together with their storage objects.
 *
 * Order matters: storage objects first, rows second. If storage removal fails, the row
 * is kept so the next run retries; deleting the row first would orphan files forever.
 * Idempotent: a second run finds nothing to do.
 */

export const DRAFT_RETENTION_DAYS = 30;
export const DEFAULT_BATCH_SIZE = 200;

export type StaleArtwork = {
  id: string;
  user_id: string;
  outline_path: string | null;
  regions_path: string | null;
  stroke_log_path: string | null;
  preview_path: string | null;
  final_path: string | null;
};

export type Bucket = "outlines" | "artworks";

export interface CleanupStore {
  findStale(cutoff: Date, limit: number): Promise<StaleArtwork[]>;
  /** Lists every object under `{userId}/{artworkId}/` in a bucket (files not referenced by a column too). */
  listArtworkFolder(bucket: Bucket, userId: string, artworkId: string): Promise<string[]>;
  removeObjects(bucket: Bucket, paths: string[]): Promise<void>;
  /** Deletes rows, re-checking staleness in SQL. Returns the ids actually deleted. */
  deleteArtworks(ids: string[], cutoff: Date): Promise<string[]>;
}

export type CleanupResult = {
  cutoff: string;
  scanned: number;
  deleted: number;
  objectsRemoved: number;
  failed: { artworkId: string; reason: string }[];
};

/** Column -> bucket mapping (see the artworks table comment in migration 0001). */
export function objectPathsFor(a: StaleArtwork): Record<Bucket, string[]> {
  const ownPrefix = `${a.user_id}/`;
  const own = (p: string | null): p is string => typeof p === "string" && p.startsWith(ownPrefix);
  return {
    outlines: [a.outline_path, a.regions_path].filter(own),
    artworks: [a.stroke_log_path, a.preview_path, a.final_path].filter(own),
  };
}

export function retentionCutoff(now: Date, days = DRAFT_RETENTION_DAYS): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

export async function cleanupStaleDrafts(
  store: CleanupStore,
  { now = new Date(), batchSize = DEFAULT_BATCH_SIZE }: { now?: Date; batchSize?: number } = {},
): Promise<CleanupResult> {
  const cutoff = retentionCutoff(now);
  const stale = await store.findStale(cutoff, batchSize);

  const ready: string[] = [];
  const failed: CleanupResult["failed"] = [];
  let objectsRemoved = 0;

  for (const artwork of stale) {
    try {
      const referenced = objectPathsFor(artwork);
      for (const bucket of ["outlines", "artworks"] as const) {
        const listed = await store.listArtworkFolder(bucket, artwork.user_id, artwork.id);
        const paths = [...new Set([...referenced[bucket], ...listed])];
        if (paths.length > 0) {
          await store.removeObjects(bucket, paths);
          objectsRemoved += paths.length;
        }
      }
      ready.push(artwork.id);
    } catch (error) {
      failed.push({
        artworkId: artwork.id,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const deleted = ready.length > 0 ? await store.deleteArtworks(ready, cutoff) : [];

  return {
    cutoff: cutoff.toISOString(),
    scanned: stale.length,
    deleted: deleted.length,
    objectsRemoved,
    failed,
  };
}
