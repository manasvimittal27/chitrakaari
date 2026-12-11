import "server-only";

import type { RazorpayClient } from "./razorpay";

/** What createOrder needs from the database. Implemented over Supabase in store.ts. */
export interface OrderStore {
  /** The caller's own gift with its artwork, or null (missing or someone else's: same answer). */
  getOwnGift(
    giftId: string,
    userId: string,
  ): Promise<{
    id: string;
    status: string;
    artworkId: string;
    artworkCompleted: boolean;
    artworkUpdatedAt: string;
  } | null>;
  /** Latest safety decision for the artwork. */
  latestSafetyDecision(
    artworkId: string,
  ): Promise<{ verdict: "allow" | "block"; createdAt: string } | null>;
  findOpenOrder(giftId: string): Promise<string | null>;
  /** Inserts a payments row in `created`. Returns false on the one-open-order-per-gift conflict. */
  insertCreatedPayment(row: { giftId: string; userId: string; orderId: string }): Promise<boolean>;
  markAwaitingPayment(giftId: string): Promise<void>;
}

export type CreateOrderResult =
  | { ok: true; orderId: string; reused: boolean }
  | {
      ok: false;
      reason:
        | "not_found"
        | "not_completed"
        | "already_paid"
        | "withdrawn"
        | "safety_pending"
        | "safety_blocked"
        | "conflict";
    };

/**
 * Idempotent: an open order for the gift is reused (no double charge). The amount is never an
 * input; razorpay.createOrder reads the server constant.
 */
export async function createOrderForGift(
  deps: { store: OrderStore; razorpay: RazorpayClient },
  input: { giftId: string; userId: string },
): Promise<CreateOrderResult> {
  const { store, razorpay } = deps;
  const gift = await store.getOwnGift(input.giftId, input.userId);
  if (!gift) return { ok: false, reason: "not_found" };
  if (!gift.artworkCompleted) return { ok: false, reason: "not_completed" };
  if (gift.status === "revoked") return { ok: false, reason: "withdrawn" };
  if (gift.status !== "draft" && gift.status !== "awaiting_payment") {
    return { ok: false, reason: "already_paid" };
  }

  const decision = await store.latestSafetyDecision(gift.artworkId);
  if (!decision || Date.parse(decision.createdAt) < Date.parse(gift.artworkUpdatedAt)) {
    return { ok: false, reason: "safety_pending" };
  }
  if (decision.verdict !== "allow") return { ok: false, reason: "safety_blocked" };

  const open = await store.findOpenOrder(gift.id);
  if (open) {
    if (gift.status === "draft") await store.markAwaitingPayment(gift.id);
    return { ok: true, orderId: open, reused: true };
  }

  const order = await razorpay.createOrder({ giftId: gift.id, userId: input.userId });
  const inserted = await store.insertCreatedPayment({
    giftId: gift.id,
    userId: input.userId,
    orderId: order.id,
  });
  if (!inserted) {
    // A concurrent request won the race; use its order. Ours is never shown to Checkout.
    const winner = await store.findOpenOrder(gift.id);
    return winner ? { ok: true, orderId: winner, reused: true } : { ok: false, reason: "conflict" };
  }
  await store.markAwaitingPayment(gift.id);
  return { ok: true, orderId: order.id, reused: false };
}
