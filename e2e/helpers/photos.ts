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
        if (variant === "blurry") ctx.filter = "blur(10px)";
        if (variant === "dark") ctx.filter = "brightness(0.12)";
        ctx.drawImage(img, 0, 0);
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
