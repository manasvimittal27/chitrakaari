"use server";

import { z } from "zod";

import { recordEvent } from "@/lib/analytics/server-events";
import { getPaymentsConfig, getRazorpayClient } from "@/lib/payments/config";
import { createOrderForGift } from "@/lib/payments/orders";
import { createOrderStore } from "@/lib/payments/store";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { giftDraftSchema } from "@/lib/validation/gift";

const giftIdSchema = z.uuid();

export type SaveDraftResult =
  | { ok: true; giftId: string; status: string }
  | { ok: false; error: "invalid" | "unauthenticated" | "not_found" | "not_finished" | "failed" };

/** Creates or updates the sender's gift for an artwork (create_gift_draft, run as the user). */
export async function saveGiftDraft(input: unknown): Promise<SaveDraftResult> {
  const parsed = giftDraftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const d = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "unauthenticated" };

  const { data, error } = await supabase.rpc("create_gift_draft", {
    p_artwork_id: d.artworkId,
    p_sender_name: d.senderName,
    p_recipient_name: d.recipientName,
    p_message: d.message,
    // NULL = no reply (the generated Args type marks every SQL arg as required).
    p_reply_slug: d.replySlug as string,
  });
  if (error?.code === "P0002") return { ok: false, error: "not_found" };
  if (error?.code === "22023") return { ok: false, error: "not_finished" };
  const row = data?.[0];
  if (error || !row) {
    console.error(JSON.stringify({ event: "gift_draft.failed", code: error?.code ?? null }));
    return { ok: false, error: "failed" };
  }
  // Keep the profile name in step (also used to prefill the studio signature).
  await supabase.from("profiles").update({ display_name: d.senderName }).eq("id", user.id);
  return { ok: true, giftId: row.gift_id, status: row.status };
}

export type StartPaymentResult =
  | {
      ok: true;
      orderId: string;
      keyId: string;
      prefill: { name: string; email: string | null };
    }
  | {
      ok: false;
      error:
        | "invalid"
        | "unauthenticated"
        | "link_account"
        | "unavailable"
        | "not_found"
        | "not_completed"
        | "already_paid"
        | "withdrawn"
        | "safety_pending"
        | "safety_blocked"
        | "conflict"
        | "failed";
    };

/**
 * createOrder(giftId). Takes ONLY a gift id: the amount comes from the server constant inside
 * the Razorpay client. Reuses an open order for the gift, so retries never double charge.
 */
export async function startPayment(giftId: unknown): Promise<StartPaymentResult> {
  const id = giftIdSchema.safeParse(giftId);
  if (!id.success) return { ok: false, error: "invalid" };
  const config = getPaymentsConfig();
  if (!config) return { ok: false, error: "unavailable" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "unauthenticated" };
  if (user.is_anonymous) return { ok: false, error: "link_account" };

  const admin = createAdminClient();
  try {
    const result = await createOrderForGift(
      { store: createOrderStore(admin), razorpay: getRazorpayClient(config) },
      { giftId: id.data, userId: user.id },
    );
    if (!result.ok) return { ok: false, error: result.reason };

    const { data: gift } = await admin
      .from("gifts")
      .select("sender_name")
      .eq("id", id.data)
      .single();
    if (!result.reused) {
      await recordEvent(admin, { name: "payment_started", userId: user.id, props: {} });
    }
    return {
      ok: true,
      orderId: result.orderId,
      keyId: config.keyId,
      prefill: { name: gift?.sender_name ?? "", email: user.email ?? null },
    };
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "payment.start_failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return { ok: false, error: "failed" };
  }
}

/** First share click: paid → sent (mark_gift_shared checks ownership). */
export async function markGiftShared(giftId: unknown): Promise<{ ok: boolean }> {
  const id = giftIdSchema.safeParse(giftId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_gift_shared", { p_gift_id: id.data });
  return { ok: !error };
}

const voicePathSchema = z
  .string()
  .regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webm|m4a)$/)
  .nullable();

/** Attach (or remove) an uploaded voice note. RLS + column grant + DB checks guard the path. */
export async function setGiftVoiceNote(giftId: unknown, path: unknown): Promise<{ ok: boolean }> {
  const id = giftIdSchema.safeParse(giftId);
  const p = voicePathSchema.safeParse(path);
  if (!id.success || !p.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase
    .from("gifts")
    .update({ voice_note_path: p.data })
    .eq("id", id.data);
  return { ok: !error };
}

/** Sender withdraws a paid gift (revoke_my_gift checks ownership). */
export async function revokeGift(giftId: unknown): Promise<{ ok: boolean }> {
  const id = giftIdSchema.safeParse(giftId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_my_gift", { p_gift_id: id.data });
  if (!error) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    await recordEvent(createAdminClient(), {
      name: "gift_revoked",
      userId: user?.id ?? null,
      props: {},
    });
  }
  return { ok: !error };
}
