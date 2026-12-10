import { describe, expect, it } from "vitest";

import { CONSENT_VERSION, createArtworkDraftSchema } from "@/lib/validation/intake";

const valid = {
  artworkId: "6f1c2a4e-7a3b-4c2d-9e1f-0a1b2c3d4e5f",
  subjectName: "Asha",
  relationship: "parent",
  photo: {
    width: 1200,
    height: 1600,
    faceBox: { x: 0.31, y: 0.18, w: 0.38, h: 0.29 },
    quality: {
      faceCount: 1,
      faceWidth: 0.38,
      yaw: 3.2,
      pitch: -4.1,
      roll: 1.5,
      sharpness: 312.4,
      brightness: 0.54,
      bodySkinShare: 0.04,
    },
  },
  consent: { permission: true, adult: true, version: CONSENT_VERSION },
};

const fakeJpegBase64 = `/9j/4AAQSkZJRgABAQ${"A".repeat(2000)}`;

describe("createArtworkDraft schema", () => {
  it("accepts the metadata-only payload, which is tiny", () => {
    expect(createArtworkDraftSchema.safeParse(valid).success).toBe(true);
    expect(JSON.stringify(valid).length).toBeLessThan(1024);
  });

  it.each([
    ["an extra top-level image field", { ...valid, image: fakeJpegBase64 }],
    [
      "a data URL in the photo object",
      { ...valid, photo: { ...valid.photo, dataUrl: `data:image/jpeg;base64,${fakeJpegBase64}` } },
    ],
    ["landmarks", { ...valid, photo: { ...valid.photo, landmarks: [0.1, 0.2, 0.3] } }],
    [
      "a mask in quality",
      { ...valid, photo: { ...valid.photo, quality: { ...valid.photo.quality, mask: "AAAA" } } },
    ],
    ["base64 in the name", { ...valid, subjectName: fakeJpegBase64 }],
    ["digits in the name", { ...valid, subjectName: "Asha123" }],
    [
      "two faces",
      { ...valid, photo: { ...valid.photo, quality: { ...valid.photo.quality, faceCount: 2 } } },
    ],
    ["an unknown relationship", { ...valid, relationship: "boss" }],
    ["missing consent", { ...valid, consent: { ...valid.consent, adult: false } }],
    ["an old consent version", { ...valid, consent: { ...valid.consent, version: "v0" } }],
    ["a non-uuid id", { ...valid, artworkId: "1; drop table" }],
    ["an oversized image", { ...valid, photo: { ...valid.photo, width: 4000 } }],
    [
      "a face box outside the image",
      { ...valid, photo: { ...valid.photo, faceBox: { x: 2, y: 0, w: 1, h: 1 } } },
    ],
  ])("rejects %s", (_label, input) => {
    expect(createArtworkDraftSchema.safeParse(input).success).toBe(false);
  });

  it("accepts names in Devanagari and with spaces or apostrophes", () => {
    for (const name of ["आशा", "Mary Jo", "D'Souza", "Ananya-Rao"]) {
      expect(createArtworkDraftSchema.safeParse({ ...valid, subjectName: name }).success).toBe(
        true,
      );
    }
  });
});
