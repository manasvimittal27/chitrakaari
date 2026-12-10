import "server-only";

import type { AdminClient } from "@/lib/supabase/admin";

import type { Bucket, CleanupStore } from "./drafts";

/** CleanupStore backed by the service-role Supabase client. */
export function createSupabaseCleanupStore(admin: AdminClient): CleanupStore {
  return {
    async findStale(cutoff, limit) {
      const { data, error } = await admin.rpc("find_stale_draft_artworks", {
        cutoff: cutoff.toISOString(),
        max_rows: limit,
      });
      if (error) throw new Error(`find_stale_draft_artworks: ${error.message}`);
      return data ?? [];
    },

    async listArtworkFolder(bucket: Bucket, userId, artworkId) {
      const folder = `${userId}/${artworkId}`;
      const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 1000 });
      if (error) throw new Error(`list ${bucket}/${folder}: ${error.message}`);
      return (data ?? []).filter((o) => o.id !== null).map((o) => `${folder}/${o.name}`);
    },

    async removeObjects(bucket, paths) {
      const { error } = await admin.storage.from(bucket).remove(paths);
      if (error) throw new Error(`remove from ${bucket}: ${error.message}`);
    },

    async deleteArtworks(ids, cutoff) {
      const { data, error } = await admin.rpc("delete_stale_draft_artworks", {
        artwork_ids: ids,
        cutoff: cutoff.toISOString(),
      });
      if (error) throw new Error(`delete_stale_draft_artworks: ${error.message}`);
      return (data ?? []) as string[];
    },
  };
}
