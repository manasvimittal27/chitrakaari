import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { OG_HEIGHT, OG_MAX_BYTES, OG_WIDTH, renderGiftOgBytes } from "@/lib/gifts/og";

describe("gift OG image", () => {
  it("is 1200×630, under 300 KB, with a noisy painting as input", async () => {
    // Worst case for compression: random noise as the "painting".
    const noise = Buffer.alloc(1080 * 1350 * 3);
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) % 256;
    const preview = await sharp(noise, { raw: { width: 1080, height: 1350, channels: 3 } })
      .jpeg()
      .toBuffer();

    const out = await renderGiftOgBytes({ senderName: "Asha Kumari Venkataraman", preview });
    const meta = await sharp(out.bytes).metadata();
    expect(meta.width).toBe(OG_WIDTH);
    expect(meta.height).toBe(OG_HEIGHT);
    expect(out.bytes.length).toBeLessThan(OG_MAX_BYTES);
    expect(out.contentType).toBe("image/png");
  }, 30_000);
});
