/**
 * The one moment a painting leaves the phone: the person taps "Send as a gift". Until then
 * everything (photo, outline, strokes, final painting) lives in IndexedDB on the device.
 *
 * Order: artwork draft + consent rows (metadata only, server action, rate limited) → outline
 * files → stroke log → final.png + preview.jpg (marks the artwork completed). Every step is an
 * upsert, so a retry after a dropped connection is safe. The photo is never part of it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { createArtworkDraft } from "../../app/(app)/create/actions";
import { uploadFinal } from "../canvas/finish";
import type { FinishedPainting } from "../canvas/finished";
import { uploadStrokeLog } from "../canvas/save";
import type { StoredLog } from "../canvas/store";
import type { DeviceClass } from "../rekha/intake/device";
import type { StoredOutline } from "../rekha/store";
import { uploadOutline } from "../rekha/upload";
import type { Database } from "../supabase/database.types";

type Client = SupabaseClient<Database>;

export type PrepareSendError = "expired" | "rate_limited" | "failed";

export class PrepareSendFailure extends Error {
  constructor(readonly reason: PrepareSendError) {
    super(reason);
  }
}

export async function prepareSend(
  supabase: Client,
  {
    finished,
    outline,
    log,
    deviceClass,
  }: {
    finished: FinishedPainting;
    outline: StoredOutline;
    log: StoredLog;
    deviceClass: DeviceClass;
  },
): Promise<void> {
  if (!finished.draft) throw new PrepareSendFailure("expired");
  const res = await createArtworkDraft(finished.draft).catch(() => null);
  if (!res?.ok)
    throw new PrepareSendFailure(res?.error === "rate_limited" ? "rate_limited" : "failed");
  const { artworkId } = finished;
  await uploadOutline(supabase, {
    artworkId,
    outline: {
      svg: outline.svg,
      linePng: outline.linePng,
      regionsPng: finished.regionsPng,
      regionsRle: outline.regionsRle,
      regionsJson: outline.regionsJson,
      options: outline.options,
      engineVersion: outline.engineVersion,
    },
    durationMs: 0,
    deviceClass,
  });
  await uploadStrokeLog(supabase, {
    artworkId,
    json: log.json,
    paintSeconds: finished.paintSeconds,
    strokeCount: finished.strokeCount,
  });
  await uploadFinal(supabase, {
    artworkId,
    finalPng: finished.finalPng,
    previewJpg: finished.previewJpg,
    paintSeconds: finished.paintSeconds,
    strokeCount: finished.strokeCount,
    signature: finished.signature,
  });
}
