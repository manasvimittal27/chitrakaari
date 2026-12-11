import "server-only";

import { ImageResponse } from "next/og";
import sharp from "sharp";

import type { AdminClient } from "@/lib/supabase/admin";

import { isLive, loadGiftRecord } from "./public";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_MAX_BYTES = 300 * 1024;

/** The painting is a surprise: the teaser shows it as big soft pixels. */
const TEASER_W = 300;
const TEASER_H = 375;
const PIXELS_ACROSS = 12;

/** preview.jpg → a 12×15-block pixelated PNG, already at display size (no scaling in Satori). */
export async function pixelateTeaser(preview: Buffer): Promise<string> {
  const tiny = await sharp(preview)
    .resize(PIXELS_ACROSS, Math.round((PIXELS_ACROSS * TEASER_H) / TEASER_W), { fit: "cover" })
    .toBuffer();
  const png = await sharp(tiny)
    .resize(TEASER_W, TEASER_H, { kernel: "nearest" })
    .png({ palette: true, colours: 64 })
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

/** 1200×630 envelope card: pixelated painting peeking out, the sender's name. */
export function renderGiftOg(input: {
  senderName: string;
  teaserDataUrl: string | null;
  styleLabel?: string;
}) {
  const name =
    input.senderName.length > 28 ? `${input.senderName.slice(0, 27)}…` : input.senderName;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#F6EBDD",
        padding: 48,
      }}
    >
      <div
        style={{
          display: "flex",
          width: 1080,
          height: 520,
          background: "#E9D3B6",
          border: "6px solid #8C3B2A",
          borderRadius: 28,
          alignItems: "center",
          padding: "0 56px",
          gap: 56,
          position: "relative",
        }}
      >
        <div
          style={{
            display: "flex",
            width: TEASER_W + 24,
            height: TEASER_H + 24,
            background: "#FFFDF8",
            padding: 12,
            borderRadius: 12,
            transform: "rotate(-4deg)",
            boxShadow: "0 12px 30px rgba(80, 40, 20, 0.25)",
          }}
        >
          {input.teaserDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={input.teaserDataUrl} width={TEASER_W} height={TEASER_H} alt="" />
          ) : (
            <div
              style={{ display: "flex", width: TEASER_W, height: TEASER_H, background: "#D9A066" }}
            />
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 18 }}>
          <div style={{ display: "flex", fontSize: 30, color: "#8C3B2A", letterSpacing: 2 }}>
            A HAND-PAINTED GIFT
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 64,
              lineHeight: 1.1,
              color: "#2B1B14",
              fontWeight: 700,
            }}
          >
            {`${name} painted something for you`}
          </div>
          <div style={{ display: "flex", fontSize: 30, color: "#5C4033" }}>
            {input.styleLabel
              ? `${input.styleLabel} · tap to open your envelope`
              : "Tap to open your envelope"}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 16,
              width: 84,
              height: 84,
              borderRadius: 42,
              background: "#B3261E",
              alignItems: "center",
              justifyContent: "center",
              color: "#FFF4E8",
              fontSize: 40,
              fontWeight: 700,
            }}
          >
            C
          </div>
        </div>
      </div>
    </div>,
    { width: OG_WIDTH, height: OG_HEIGHT },
  );
}

/** Rendered PNG bytes; re-encoded as palette PNG (then JPEG) if ever over 300 KB for WhatsApp. */
export async function renderGiftOgBytes(input: {
  senderName: string;
  preview: Buffer | null;
  styleLabel?: string;
}): Promise<{ bytes: Buffer; contentType: "image/png" | "image/jpeg" }> {
  const teaser = input.preview ? await pixelateTeaser(input.preview).catch(() => null) : null;
  const res = renderGiftOg({
    senderName: input.senderName,
    teaserDataUrl: teaser,
    styleLabel: input.styleLabel,
  });
  let bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length <= OG_MAX_BYTES) return { bytes, contentType: "image/png" };
  bytes = await sharp(bytes).png({ palette: true, colours: 128 }).toBuffer();
  if (bytes.length <= OG_MAX_BYTES) return { bytes, contentType: "image/png" };
  return {
    bytes: await sharp(bytes).jpeg({ quality: 80, mozjpeg: true }).toBuffer(),
    contentType: "image/jpeg",
  };
}

export const ogObjectPath = (senderId: string, giftId: string) => `${senderId}/${giftId}.png`;

/**
 * Returns the stored OG image for a live gift, generating and storing it on a miss.
 * Called after capture (warm) and by /api/og/[slug] (lazy). null when the gift is not live.
 */
export async function ensureGiftOgImage(
  admin: AdminClient,
  slug: string,
): Promise<{ bytes: Buffer; contentType: string } | null> {
  const record = await loadGiftRecord(admin, slug);
  if (!record || !isLive(record)) return null;
  const path = ogObjectPath(record.senderId, record.id);

  const existing = await admin.storage.from("og").download(path);
  if (existing.data) {
    return {
      bytes: Buffer.from(await existing.data.arrayBuffer()),
      contentType: existing.data.type || "image/png",
    };
  }

  let preview: Buffer | null = null;
  if (record.artwork.previewPath) {
    const { data } = await admin.storage.from("artworks").download(record.artwork.previewPath);
    if (data) preview = Buffer.from(await data.arrayBuffer());
  }
  const out = await renderGiftOgBytes({
    senderName: record.senderName,
    preview,
    // loaded here so the renderer stays importable without server env (unit tests)
    styleLabel: (
      await (await import("@/lib/kits/server")).publishedStyleCredit(record.artwork.style?.slug)
    ).label,
  });
  const { error } = await admin.storage.from("og").upload(path, out.bytes, {
    contentType: out.contentType,
    upsert: true,
    cacheControl: "31536000",
  });
  if (error) console.warn(JSON.stringify({ event: "og.upload_failed", message: error.message }));
  return out;
}
