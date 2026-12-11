import { readFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";

export const PORTRAIT = path.join(__dirname, "..", "fixtures", "portrait.jpg");

export type Variant = "two_faces" | "no_face" | "blurry" | "dark";

/**
 * Derives test photos from the portrait with a canvas in the browser (no image libraries in Node).
 * Runs on about:blank in a separate page, so it never shows up in the privacy test's traffic.
 */
export async function makeVariant(page: Page, variant: Variant) {
  const src = readFileSync(PORTRAIT).toString("base64");
  const helper = await page.context().newPage();
  const b64 = await helper.evaluate(
    async ({ src, variant }) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${src}`;
      await img.decode();
      const w = variant === "two_faces" ? img.width * 2 : img.width;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      if (variant === "no_face") {
        const g = ctx.createLinearGradient(0, 0, 0, img.height);
        g.addColorStop(0, "#8fb8de");
        g.addColorStop(1, "#d9c7a3");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, img.height);
        ctx.fillStyle = "#5d7a3a";
        ctx.beginPath();
        ctx.ellipse(w / 2, img.height, w * 0.7, img.height * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // No ctx.filter: WebKit's canvas ignores it, which left the "blurry" and "dark" photos sharp.
        if (variant === "blurry") {
          // Shrink then stretch back with smoothing: a strong, engine-independent blur.
          const small = document.createElement("canvas");
          small.width = Math.max(1, Math.round(img.width / 12));
          small.height = Math.max(1, Math.round(img.height / 12));
          const sctx = small.getContext("2d")!;
          sctx.imageSmoothingQuality = "high";
          sctx.drawImage(img, 0, 0, small.width, small.height);
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(small, 0, 0, img.width, img.height);
        } else {
          ctx.drawImage(img, 0, 0);
        }
        if (variant === "dark") {
          // Same as brightness(0.12): black at 88% over the photo keeps 12% of every channel.
          ctx.fillStyle = "rgba(0, 0, 0, 0.88)";
          ctx.fillRect(0, 0, w, img.height);
        }
        if (variant === "two_faces") ctx.drawImage(img, img.width, 0);
      }
      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.92));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (const b of bytes) s += String.fromCharCode(b);
      return btoa(s);
    },
    { src, variant },
  );
  await helper.close();
  return { name: `${variant}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") };
}
