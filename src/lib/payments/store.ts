import "server-only";

import type { Database, Json } from "@/lib/supabase/database.types";
import type { AdminClient } from "@/lib/supabase/admin";

import type { OrderStore } from "./orders";
import { GIFT_PRICE_PAISE } from "./price";
import type { ApplyOutcome, ApplyPaymentEvent } from "./types";

/** apply_payment_event() over the service role. Throws on database errors (→ webhook 500). */
export function createApplyPaymentEvent(admin: AdminClient): ApplyPaymentEvent {
  return async (e) => {
    // SQL accepts NULLs for the optional fields; the generated Args type marks every arg required.
    type Args = Database["public"]["Functions"]["apply_payment_event"]["Args"];
    const args = {
      p_event_id: e.eventId,
      p_event_type: e.eventType,
      p_source: e.source,
      p_order_id: e.orderId ?? "",
      p_payment_id: e.paymentId,
      p_amount: e.amount,
      p_currency: e.currency,
      p_error_code: e.errorCode,
      p_error_reason: e.errorReason,
      p_refund_id: e.refundId,
      p_payload: (e.payload ?? {}) as Json,
    } as unknown as Args;
    const { data, error } = await admin.rpc("apply_payment_event", args);
    if (error) throw new Error(`apply_payment_event failed: ${error.message}`);
    return data as ApplyOutcome;
  };
}

/** Order bookkeeping. Ownership is checked explicitly (sender_id = userId) on every read. */
export function createOrderStore(admin: AdminClient): OrderStore {
  return {
    async getOwnGift(giftId, userId) {
      const { data } = await admin
        .from("gifts")
        .select("id, status, artwork_id, artworks!inner(status, updated_at, final_path)")
        .eq("id", giftId)
        .eq("sender_id", userId)
        .maybeSingle();
      if (!data) return null;
      const artwork = data.artworks;
      return {
        id: data.id,
        status: data.status,
        artworkId: data.artwork_id,
        artworkCompleted: artwork.status === "completed" && !!artwork.final_path,
        artworkUpdatedAt: artwork.updated_at,
      };
    },
    async latestSafetyDecision(artworkId) {
      const { data } = await admin
        .from("moderation_decisions")
        .select("verdict, created_at")
        .eq("artwork_id", artworkId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!data) return null;
      return { verdict: data.verdict === "allow" ? "allow" : "block", createdAt: data.created_at };
    },
    async findOpenOrder(giftId) {
      const { data } = await admin
        .from("payments")
        .select("provider_order_id")
        .eq("gift_id", giftId)
        .in("status", ["created", "failed", "authorized"])
        .maybeSingle();
      return data?.provider_order_id ?? null;
    },
    async insertCreatedPayment({ giftId, userId, orderId }) {
      const { error } = await admin.from("payments").insert({
        gift_id: giftId,
        user_id: userId,
        provider_order_id: orderId,
        amount_paise: GIFT_PRICE_PAISE,
      });
      if (!error) return true;
      if (error.code === "23505") return false;
      throw new Error(`insert payment failed: ${error.message}`);
    },
    async markAwaitingPayment(giftId) {
      const { error } = await admin
        .from("gifts")
        .update({ status: "awaiting_payment" })
        .eq("id", giftId)
        .eq("status", "draft");
      if (error) throw new Error(`mark awaiting failed: ${error.message}`);
    },
  };
}

export async function listOpenOrders(
  admin: AdminClient,
  olderThan: Date,
  newerThan: Date,
  limit: number,
): Promise<string[]> {
  const { data, error } = await admin
    .from("payments")
    .select("provider_order_id")
    .in("status", ["created", "failed", "authorized"])
    .lt("created_at", olderThan.toISOString())
    .gt("created_at", newerThan.toISOString())
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`list open orders failed: ${error.message}`);
  return data.map((r) => r.provider_order_id);
}
