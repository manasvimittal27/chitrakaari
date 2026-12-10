/**
 * Opening a painting on another phone: the outline (line layer + region map) and the stroke log
 * come back from Storage. The photo never does, because it was never uploaded.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { OUTLINE_FILES, outlineFolder } from "../rekha/upload";
import type { RegionsJson } from "../rekha/worker/protocol";
import type { Database } from "../supabase/database.types";
import { ARTWORK_FILES, artworkPath } from "./files";
import { gunzipToString } from "./log/gzip";

type Client = SupabaseClient<Database>;

async function uid(supabase: Client) {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

export async function loadRemoteOutline(supabase: Client, artworkId: string) {
  const user = await uid(supabase);
  if (!user) return null;
  const folder = outlineFolder(user, artworkId);
  const bucket = supabase.storage.from("outlines");
  const [line, regions, json] = await Promise.all([
    bucket.download(`${folder}/${OUTLINE_FILES.linePng}`),
    bucket.download(`${folder}/${OUTLINE_FILES.regionsPng}`),
    bucket.download(`${folder}/${OUTLINE_FILES.regionsJson}`),
  ]);
  if (!line.data || !regions.data || !json.data) return null;
  return {
    linePng: line.data,
    regionsPng: regions.data,
    regionsJson: JSON.parse(await json.data.text()) as RegionsJson,
  };
}

export async function loadRemoteLog(supabase: Client, artworkId: string): Promise<string | null> {
  const user = await uid(supabase);
  if (!user) return null;
  const { data } = await supabase.storage
    .from("artworks")
    .download(artworkPath(user, artworkId, ARTWORK_FILES.strokes));
  if (!data) return null;
  return gunzipToString(new Uint8Array(await data.arrayBuffer()));
}
