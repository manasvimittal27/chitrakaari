/**
 * Draws a subject's outlines at every study factor on the admin's device and uploads only the
 * SVGs to the admin's own outlines folder.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { decodeMask } from "../rekha/intake/mask";
import type { IntakeAnalysis } from "../rekha/intake/protocol";
import { renderOutline } from "../rekha/engine";
import { defaultKit } from "../rekha/kits";
import { fnv1aString } from "../rekha/math/hash";
import { REKHA_VERSION } from "../rekha/version";
import type { Database } from "../supabase/database.types";
import { LIKENESS_FACTORS } from "./assign";
import { likenessRenderPath } from "./paths";
import { canonicalMesh, shapeSignature } from "./shape";

const classicKit = defaultKit();

export async function renderAndUpload(
  supabase: SupabaseClient<Database>,
  {
    studyId,
    subjectId,
    analysis,
  }: { studyId: string; subjectId: string; analysis: IntakeAnalysis },
) {
  const { data } = await supabase.auth.getUser();
  const uid = data.user?.id;
  if (!uid) throw new Error("not signed in");
  const mask = decodeMask(analysis.mask);
  const shape = shapeSignature(canonicalMesh(analysis.landmarks, analysis.width, analysis.height));
  const renders: { factor: number; shape: number[] }[] = [];
  for (const factor of LIKENESS_FACTORS) {
    const out = renderOutline({
      landmarks: analysis.landmarks,
      image: { width: analysis.width, height: analysis.height },
      mask,
      crop: analysis.suggestedCrop,
      kit: classicKit,
      persona: null,
      options: { caricature: factor, detail: 0 },
      seed: fnv1aString(`${subjectId}:classic`),
    });
    const { error } = await supabase.storage
      .from("outlines")
      .upload(
        likenessRenderPath(uid, studyId, subjectId, factor),
        new Blob([out.svg], { type: "image/svg+xml" }),
        {
          upsert: true,
          contentType: "image/svg+xml",
        },
      );
    if (error) throw new Error("upload failed");
    renders.push({ factor, shape });
  }
  return { studyId, subjectId, engineVersion: REKHA_VERSION, renders };
}
