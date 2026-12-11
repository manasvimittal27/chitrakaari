/**
 * Uploads the accepted outline (never the photo) to outlines/{uid}/{artworkId}/ and records the
 * run. RLS + storage policies make sure a person can only write under their own folder.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../supabase/database.types";
import type { DeviceClass } from "./intake/device";
import { REKHA_ENGINE } from "./version";
import type { FinalOutline } from "./worker/protocol";

type Client = SupabaseClient<Database>;

export const OUTLINE_FILES = {
  svg: "outline.svg",
  linePng: "outline.png",
  regionsPng: "regions.png",
  regionsJson: "regions.json",
} as const;

export function outlineFolder(uid: string, artworkId: string) {
  return `${uid}/${artworkId}`;
}

async function uid(supabase: Client) {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("not signed in");
  return data.user.id;
}

export async function uploadOutline(
  supabase: Client,
  {
    artworkId,
    outline,
    durationMs,
    deviceClass,
  }: { artworkId: string; outline: FinalOutline; durationMs: number; deviceClass: DeviceClass },
) {
  const user = await uid(supabase);
  const folder = outlineFolder(user, artworkId);
  const bucket = supabase.storage.from("outlines");
  const files: [string, Blob][] = [
    [OUTLINE_FILES.svg, new Blob([outline.svg], { type: "image/svg+xml" })],
    [OUTLINE_FILES.linePng, outline.linePng],
    [OUTLINE_FILES.regionsPng, outline.regionsPng],
    [
      OUTLINE_FILES.regionsJson,
      new Blob([JSON.stringify(outline.regionsJson)], { type: "application/json" }),
    ],
  ];
  for (const [name, blob] of files) {
    const { error } = await bucket.upload(`${folder}/${name}`, blob, {
      upsert: true,
      contentType: blob.type,
      cacheControl: "31536000",
    });
    if (error) throw new Error(`upload ${name} failed`);
  }
  const { data: style } = await supabase
    .from("art_styles")
    .select("id")
    .eq("slug", outline.regionsJson.kit)
    .maybeSingle();
  const personaSlug = outline.regionsJson.persona ?? null;
  const { data: persona } = personaSlug
    ? await supabase.from("personas").select("id").eq("slug", personaSlug).maybeSingle()
    : { data: null };
  const { error: upd } = await supabase
    .from("artworks")
    .update({
      outline_path: `${folder}/${OUTLINE_FILES.svg}`,
      regions_path: `${folder}/${OUTLINE_FILES.regionsPng}`,
      style_id: style?.id ?? null,
      persona_id: persona?.id ?? null,
      status: "outline_ready",
    })
    .eq("id", artworkId);
  if (upd) throw new Error("could not save the outline");
  await logOutlineRun(supabase, { artworkId, outline, durationMs, deviceClass, accepted: true });
}

export async function logOutlineRun(
  supabase: Client,
  {
    artworkId,
    outline,
    durationMs,
    deviceClass,
    accepted,
  }: {
    artworkId: string;
    outline: Pick<FinalOutline, "engineVersion" | "options"> & {
      regionsJson?: { kit: string; persona?: string | null };
    };
    durationMs: number;
    deviceClass: DeviceClass;
    accepted: boolean;
  },
) {
  const { error } = await supabase.from("outline_runs").insert({
    artwork_id: artworkId,
    engine: REKHA_ENGINE,
    engine_version: outline.engineVersion,
    style_slug: outline.regionsJson?.kit ?? "classic",
    persona_slug: outline.regionsJson?.persona ?? null,
    caricature_factor: outline.options.caricature,
    detail: outline.options.detail,
    duration_ms: Math.min(120_000, Math.max(0, Math.round(durationMs))),
    device_class: deviceClass,
    accepted,
  });
  if (error) throw new Error("could not log the outline run");
}
