"use server";

import { headers } from "next/headers";

import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createArtworkDraftSchema, DRAFT_BODY_LIMIT_BYTES } from "@/lib/validation/intake";

export type CreateArtworkDraftResult =
  | { ok: true; artworkId: string }
  | { ok: false; error: "invalid" | "too_large" | "unauthenticated" | "rate_limited" | "failed" };

/**
 * Creates the photo METADATA row, the artwork draft and both consent rows in one transaction
 * (public.create_artwork_draft, run as the user so RLS applies).
 *
 * Accepts no image data: the Zod schema is strict and holds only numbers, a uuid, a short name
 * and enums; next.config.ts caps Server Action bodies at 16 KB and this checks again.
 */
export async function createArtworkDraft(input: unknown): Promise<CreateArtworkDraftResult> {
  const length = Number((await headers()).get("content-length") ?? "0");
  if (length > DRAFT_BODY_LIMIT_BYTES) return { ok: false, error: "too_large" };

  const parsed = createArtworkDraftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const draft = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "unauthenticated" };

  try {
    const limit = await consumeRateLimit(
      createAdminClient(),
      `drafts:${user.id}`,
      RATE_LIMITS.artworkDrafts,
    );
    if (!limit.allowed) return { ok: false, error: "rate_limited" };
  } catch {
    console.error(JSON.stringify({ event: "create_draft.rate_limit_unavailable" }));
    return { ok: false, error: "failed" };
  }

  const { data, error } = await supabase.rpc("create_artwork_draft", {
    p_artwork_id: draft.artworkId,
    p_subject_name: draft.subjectName,
    p_relationship: draft.relationship,
    p_width: draft.photo.width,
    p_height: draft.photo.height,
    p_face_box: draft.photo.faceBox,
    p_quality: draft.photo.quality,
    p_consent_version: draft.consent.version,
  });

  if (error?.code === "23505") {
    // Retried submit (double tap, reload after success): the draft already exists. RLS means this
    // only finds it when it belongs to the caller.
    const { data: existing } = await supabase
      .from("artworks")
      .select("id")
      .eq("id", draft.artworkId)
      .maybeSingle();
    if (existing) return { ok: true, artworkId: existing.id };
  }
  if (error || !data) {
    // Never log the payload (it contains a name); the code is enough to debug.
    console.error(JSON.stringify({ event: "create_draft.failed", code: error?.code ?? null }));
    return { ok: false, error: "failed" };
  }
  return { ok: true, artworkId: data };
}
