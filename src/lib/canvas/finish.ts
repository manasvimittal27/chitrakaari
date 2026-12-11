/**
 * Finishing a painting: paper + paint + line + signature composed at 2048 x 2560 (final.png) and
 * a 1080 x 1350 preview (preview.jpg), uploaded under the owner's folder, then the artwork is
 * marked completed (the DB checks both paths exist and start with the owner's uid).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { StyleKit } from "../rekha/style/kit";
import type { Database } from "../supabase/database.types";
import { ARTWORK_FILES, artworkPath } from "./files";
import { paperTexture } from "./paper";

type Client = SupabaseClient<Database>;

export const PREVIEW_W = 1080;
export const PREVIEW_H = 1350;
export const PAPER_TEXTURE = { width: 512, height: 640 } as const;
export const MAX_SIGNATURE = 40;

export function cleanSignature(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, MAX_SIGNATURE);
}

/** Small seeded paper texture, stretched to the canvas size (screen and final use the same). */
export function paperCanvas(kit: StyleKit): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = PAPER_TEXTURE.width;
  c.height = PAPER_TEXTURE.height;
  const px = paperTexture(c.width, c.height, kit.paper.base, kit.paper.grain, kit.paper.seed);
  c.getContext("2d")!.putImageData(
    new ImageData(px as Uint8ClampedArray<ArrayBuffer>, c.width, c.height),
    0,
    0,
  );
  return c;
}

const toBlob = (c: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), type, quality),
  );

export async function composeFinal({
  kit,
  paint,
  linePng,
  signature,
  fontFamily,
}: {
  kit: StyleKit;
  paint: { width: number; height: number; data: Uint8ClampedArray };
  linePng: Blob;
  signature: string;
  fontFamily: string;
}) {
  const { width, height } = paint;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d")!;
  g.fillStyle = kit.paper.base;
  g.fillRect(0, 0, width, height);
  g.imageSmoothingQuality = "high";
  g.drawImage(paperCanvas(kit), 0, 0, width, height);

  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  layer
    .getContext("2d")!
    .putImageData(new ImageData(paint.data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  g.drawImage(layer, 0, 0);
  layer.width = layer.height = 0;

  const line = await createImageBitmap(linePng);
  g.drawImage(line, 0, 0, width, height);
  line.close();

  const name = cleanSignature(signature);
  if (name) {
    const font = `64px ${fontFamily}`;
    await document.fonts?.load(font, name).catch(() => []);
    g.font = font;
    g.textAlign = "right";
    g.textBaseline = "alphabetic";
    g.globalAlpha = 0.85;
    g.fillStyle = kit.lines.color;
    g.fillText(name, width - 96, height - 96, width * 0.6);
    g.globalAlpha = 1;
  }

  const finalPng = await toBlob(c, "image/png");
  const p = document.createElement("canvas");
  p.width = PREVIEW_W;
  p.height = PREVIEW_H;
  const pg = p.getContext("2d")!;
  pg.imageSmoothingQuality = "high";
  pg.drawImage(c, 0, 0, PREVIEW_W, PREVIEW_H);
  const previewJpg = await toBlob(p, "image/jpeg", 0.88);
  c.width = c.height = p.width = p.height = 0;
  return { finalPng, previewJpg };
}

export async function uploadFinal(
  supabase: Client,
  {
    artworkId,
    finalPng,
    previewJpg,
    paintSeconds,
    strokeCount,
    signature,
  }: {
    artworkId: string;
    finalPng: Blob;
    previewJpg: Blob;
    paintSeconds: number;
    strokeCount: number;
    signature: string;
  },
) {
  const { data } = await supabase.auth.getUser();
  const uid = data.user?.id;
  if (!uid) throw new Error("not signed in");
  const bucket = supabase.storage.from("artworks");
  const finalPath = artworkPath(uid, artworkId, ARTWORK_FILES.final);
  const previewPath = artworkPath(uid, artworkId, ARTWORK_FILES.preview);
  for (const [path, blob] of [
    [finalPath, finalPng],
    [previewPath, previewJpg],
  ] as const) {
    const { error } = await bucket.upload(path, blob, {
      upsert: true,
      contentType: blob.type,
      cacheControl: "0",
    });
    if (error) throw new Error("upload failed");
  }
  const { error } = await supabase
    .from("artworks")
    .update({
      status: "completed",
      final_path: finalPath,
      preview_path: previewPath,
      // The autosaved log (flushed just before this); the gift page replays it.
      stroke_log_path: artworkPath(uid, artworkId, ARTWORK_FILES.strokes),
      paint_seconds: paintSeconds,
      stroke_count: strokeCount,
    })
    .eq("id", artworkId);
  if (error) throw new Error("could not complete the artwork");
  const name = cleanSignature(signature);
  if (name) {
    await supabase.from("profiles").update({ display_name: name }).eq("id", uid);
  }
}

export async function loadDisplayName(supabase: Client): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) return "";
  const { data: p } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", uid)
    .maybeSingle();
  return p?.display_name ?? "";
}
