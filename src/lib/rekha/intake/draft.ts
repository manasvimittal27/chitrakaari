/**
 * The metadata-only artwork draft for the server (photo size, face box, quality numbers, consent).
 * Built only when a painting is sent; nothing here can carry pixels.
 */
import { CONSENT_VERSION, type CreateArtworkDraftInput } from "../../validation/intake";
import type { IntakeRecord } from "./store";

export function draftPayload(record: IntakeRecord): CreateArtworkDraftInput | null {
  const a = record.analysis;
  if (!a || !record.subject) return null;
  return {
    artworkId: record.artworkId,
    subjectName: record.subject.name,
    relationship: record.subject.relationship,
    photo: {
      width: a.width,
      height: a.height,
      faceBox: {
        x: round4(a.faceBox.x),
        y: round4(a.faceBox.y),
        w: round4(a.faceBox.w),
        h: round4(a.faceBox.h),
      },
      quality: { ...a.quality, faceCount: 1 },
    },
    consent: { permission: true, adult: true, version: CONSENT_VERSION },
  };
}

function round4(n: number) {
  return Math.round(n * 10000) / 10000;
}
