import { createHash } from "node:crypto";

import { z } from "zod";

import { recordEvent } from "@/lib/analytics/server-events";
import { serverEnv } from "@/lib/env/server";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { createNsfwChecker } from "@/lib/safety/nsfw-checker";
import type { Json } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Node.js runtime (the default; segment `runtime` config is not allowed with Cache Components).
export const maxDuration = 60;

/**
 * Server-side image-safety check of the sender's own final.png before payment. Stores the
 * decision (with scores) in moderation_decisions; createOrder refuses without a fresh `allow`.
 * The same file (by sha256) is never classified twice.
 */
export async function POST(
  _request: Request,
  ctx: RouteContext<"/api/gifts/[giftId]/safety-check">,
) {
  const { giftId } = await ctx.params;
  if (!z.uuid().safeParse(giftId).success)
    return Response.json({ error: "not found" }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthenticated" }, { status: 401 });

  // RLS: only the caller's own gift (and its artwork) is visible.
  const { data: gift } = await supabase
    .from("gifts")
    .select("id, artwork_id, artworks!inner(final_path, status)")
    .eq("id", giftId)
    .maybeSingle();
  if (!gift || gift.artworks.status !== "completed" || !gift.artworks.final_path) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  const admin = createAdminClient();
  try {
    const limit = await consumeRateLimit(admin, `safety:${user.id}`, RATE_LIMITS.safetyChecks);
    if (!limit.allowed) return Response.json({ error: "rate_limited" }, { status: 429 });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503 });
  }

  const { data: file } = await admin.storage.from("artworks").download(gift.artworks.final_path);
  if (!file) return Response.json({ error: "missing painting" }, { status: 409 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const sha = createHash("sha256").update(bytes).digest("hex");

  const { data: previous } = await admin
    .from("moderation_decisions")
    .select("verdict")
    .eq("artwork_id", gift.artwork_id)
    .eq("file_sha256", sha)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (previous) {
    // Touch a fresh row so createOrder sees a decision newer than the artwork's last update.
    await admin.from("moderation_decisions").insert({
      artwork_id: gift.artwork_id,
      user_id: user.id,
      file_sha256: sha,
      checker: "cache",
      model_version: "same-file",
      verdict: previous.verdict,
    });
    return Response.json({ verdict: previous.verdict });
  }

  try {
    const result = await createNsfwChecker(serverEnv.SAFETY_BLOCK_THRESHOLD).check(bytes);
    await admin.from("moderation_decisions").insert({
      artwork_id: gift.artwork_id,
      user_id: user.id,
      file_sha256: sha,
      checker: result.checker,
      model_version: result.modelVersion,
      verdict: result.verdict,
      scores: result.scores as NonNullable<Json>,
    });
    console.info(
      JSON.stringify({ event: "safety.decision", verdict: result.verdict, scores: result.scores }),
    );
    if (result.verdict === "block") {
      await recordEvent(admin, { name: "painting_blocked", userId: user.id, props: {} });
    }
    return Response.json({ verdict: result.verdict });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "safety.failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return Response.json({ error: "check failed" }, { status: 503 });
  }
}
