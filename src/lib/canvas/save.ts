/**
 * The studio saves only to this phone (IndexedDB, after every command: src/lib/canvas/store.ts).
 * The stroke log reaches Storage only when the painting is sent as a gift
 * (src/lib/send/prepare.ts). Only the stroke log and counters are sent: never the photo.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../supabase/database.types";
import { ARTWORK_FILES, artworkPath } from "./files";
import { gzipString } from "./log/gzip";

type Client = SupabaseClient<Database>;

/** Upload the gzipped stroke log and its counters for an artwork the user owns. */
export async function uploadStrokeLog(
  supabase: Client,
  {
    artworkId,
    json,
    paintSeconds,
    strokeCount,
  }: { artworkId: string; json: string; paintSeconds: number; strokeCount: number },
) {
  const { data } = await supabase.auth.getUser();
  const uid = data.user?.id;
  if (!uid) throw new Error("not signed in");
  const gz = await gzipString(json);
  const { error } = await supabase.storage
    .from("artworks")
    .upload(
      artworkPath(uid, artworkId, ARTWORK_FILES.strokes),
      new Blob([gz as Uint8Array<ArrayBuffer>], { type: "application/gzip" }),
      { upsert: true, contentType: "application/gzip", cacheControl: "0" },
    );
  if (error) throw new Error("stroke log upload failed");
  const { error: upd } = await supabase
    .from("artworks")
    .update({ paint_seconds: paintSeconds, stroke_count: strokeCount, status: "painting" })
    .eq("id", artworkId);
  if (upd) throw new Error("artwork update failed");
}
