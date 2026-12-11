import "server-only";

import { ARTWORK_FILES } from "@/lib/canvas/files";
import type { StyleCredit } from "@/lib/kits/label";
import { styleCreditForSlug } from "@/lib/rekha/kits";
import { OUTLINE_FILES } from "@/lib/rekha/upload";
import type { AdminClient } from "@/lib/supabase/admin";
import {
  publicGiftSchema,
  shareSlugSchema,
  type PublicGift,
  type PublicGiftAssets,
  type SignedAsset,
} from "@/lib/validation/gift";

/** Signed URLs for the gift page live this long; the page refreshes them on demand. */
export const SIGNED_URL_TTL_SECONDS = 600;

const LIVE = new Set(["paid", "sent", "opened"]);

interface GiftRecord {
  id: string;
  senderId: string;
  status: string;
  senderName: string;
  recipientName: string;
  message: string | null;
  slug: string;
  voiceNotePath: string | null;
  artwork: {
    strokeLogPath: string | null;
    finalPath: string | null;
    previewPath: string | null;
    outlinePath: string | null;
    paintSeconds: number;
    strokeCount: number;
    style: { slug: string; name: string } | null;
  };
}

/** Service-role read by slug. Internal: never return this object to a client. */
export async function loadGiftRecord(admin: AdminClient, slug: string): Promise<GiftRecord | null> {
  if (!shareSlugSchema.safeParse(slug).success) return null;
  const { data } = await admin
    .from("gifts")
    .select(
      "id, sender_id, status, sender_name, recipient_name, message, share_slug, voice_note_path, " +
        "artworks!inner(stroke_log_path, final_path, preview_path, outline_path, paint_seconds, stroke_count, " +
        "art_styles(slug, name))",
    )
    .eq("share_slug", slug)
    .maybeSingle<{
      id: string;
      sender_id: string;
      status: string;
      sender_name: string;
      recipient_name: string;
      message: string | null;
      share_slug: string;
      voice_note_path: string | null;
      artworks: {
        stroke_log_path: string | null;
        final_path: string | null;
        preview_path: string | null;
        outline_path: string | null;
        paint_seconds: number;
        stroke_count: number;
        art_styles: { slug: string; name: string } | null;
      };
    }>();
  if (!data) return null;
  return {
    id: data.id,
    senderId: data.sender_id,
    status: data.status,
    senderName: data.sender_name,
    recipientName: data.recipient_name,
    message: data.message,
    slug: data.share_slug,
    voiceNotePath: data.voice_note_path,
    artwork: {
      strokeLogPath: data.artworks.stroke_log_path,
      finalPath: data.artworks.final_path,
      previewPath: data.artworks.preview_path,
      outlinePath: data.artworks.outline_path,
      paintSeconds: data.artworks.paint_seconds,
      strokeCount: data.artworks.stroke_count,
      style: data.artworks.art_styles,
    },
  };
}

export function isLive(record: Pick<GiftRecord, "status">) {
  return LIVE.has(record.status);
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/"));

async function sign(
  admin: AdminClient,
  bucket: string,
  paths: string[],
): Promise<Map<string, SignedAsset>> {
  const { data, error } = await admin.storage
    .from(bucket)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error || !data) throw new Error(`sign ${bucket} failed`);
  const expiresAt = new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString();
  const out = new Map<string, SignedAsset>();
  for (const row of data) {
    if (row.path && row.signedUrl && !row.error)
      out.set(row.path, { url: row.signedUrl, expiresAt });
  }
  return out;
}

/** 10-minute signed URLs for everything the reveal needs. */
export async function signGiftAssets(
  admin: AdminClient,
  record: GiftRecord,
): Promise<PublicGiftAssets> {
  const a = { ...record.artwork };
  // Paintings finished before stroke_log_path was recorded: the log sits next to final.png.
  if (!a.strokeLogPath && a.finalPath) {
    a.strokeLogPath = `${folderOf(a.finalPath)}/${ARTWORK_FILES.strokes}`;
  }
  if (!a.strokeLogPath || !a.finalPath || !a.previewPath || !a.outlinePath) {
    throw new Error("gift artwork is incomplete");
  }
  const outlineFolder = folderOf(a.outlinePath);
  const outlinePaths = {
    lineArt: `${outlineFolder}/${OUTLINE_FILES.linePng}`,
    regions: `${outlineFolder}/${OUTLINE_FILES.regionsPng}`,
    regionsMeta: `${outlineFolder}/${OUTLINE_FILES.regionsJson}`,
  };
  const [art, outline, voice] = await Promise.all([
    sign(admin, "artworks", [a.strokeLogPath, a.finalPath, a.previewPath]),
    sign(admin, "outlines", Object.values(outlinePaths)),
    record.voiceNotePath
      ? sign(admin, "voice-notes", [record.voiceNotePath])
      : Promise.resolve(null),
  ]);
  const need = (m: Map<string, SignedAsset>, p: string) => {
    const v = m.get(p);
    if (!v) throw new Error("missing gift file");
    return v;
  };
  return {
    strokeLog: need(art, a.strokeLogPath),
    final: need(art, a.finalPath),
    preview: need(art, a.previewPath),
    lineArt: need(outline, outlinePaths.lineArt),
    regions: need(outline, outlinePaths.regions),
    regionsMeta: need(outline, outlinePaths.regionsMeta),
    voiceNote: voice && record.voiceNotePath ? (voice.get(record.voiceNotePath) ?? null) : null,
  };
}

export function replyHref(slug: string, senderName: string) {
  const params = new URLSearchParams({ reply: slug, for: senderName.slice(0, 40) });
  return `/create?${params.toString()}`;
}

/** Shapes a live record into the public contract (validated, so no extra field can slip out). */
export function toPublicGift(
  record: GiftRecord,
  assets: PublicGiftAssets,
  style: StyleCredit = styleCreditForSlug(record.artwork.style?.slug),
): PublicGift {
  return publicGiftSchema.parse({
    state: "live",
    slug: record.slug,
    senderName: record.senderName,
    recipientName: record.recipientName,
    message: record.message,
    style,
    paintSeconds: record.artwork.paintSeconds,
    paintMinutes: Math.max(1, Math.round(record.artwork.paintSeconds / 60)),
    strokeCount: record.artwork.strokeCount,
    canvas: { width: 2048, height: 2560 },
    assets,
    replyHref: replyHref(record.slug, record.senderName),
  });
}

/**
 * The gift page loader. null → 404 (unknown, draft or awaiting payment: indistinguishable).
 * Revoked → { state: "withdrawn" }.
 */
export async function getPublicGift(admin: AdminClient, slug: string): Promise<PublicGift | null> {
  const record = await loadGiftRecord(admin, slug);
  if (!record) return null;
  if (record.status === "revoked") return { state: "withdrawn" };
  if (!isLive(record)) return null;
  const [assets, style] = await Promise.all([
    signGiftAssets(admin, record),
    import("@/lib/kits/server").then((m) => m.publishedStyleCredit(record.artwork.style?.slug)),
  ]);
  return toPublicGift(record, assets, style);
}
