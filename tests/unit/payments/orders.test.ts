import { describe, expect, it, vi } from "vitest";

import { createOrderForGift, type OrderStore } from "@/lib/payments/orders";
import type { RazorpayClient } from "@/lib/payments/razorpay";

const USER = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f";
const GIFT = "5b2f0a8e-1c7d-4d1e-9a3b-2c4d5e6f7a8b";

function setup(
  over: Partial<{ status: string; verdict: "allow" | "block" | null; open: string | null }> = {},
) {
  let open = over.open ?? null;
  let status = over.status ?? "draft";
  const store: OrderStore = {
    getOwnGift: vi.fn(async (giftId, userId) =>
      giftId === GIFT && userId === USER
        ? {
            id: GIFT,
            status,
            artworkId: "art",
            artworkCompleted: true,
            artworkUpdatedAt: "2026-12-10T00:00:00Z",
          }
        : null,
    ),
    latestSafetyDecision: vi.fn(async () =>
      over.verdict === null
        ? null
        : { verdict: over.verdict ?? "allow", createdAt: "2026-12-11T00:00:00Z" },
    ),
    findOpenOrder: vi.fn(async () => open),
    insertCreatedPayment: vi.fn(async ({ orderId }) => {
      if (open) return false;
      open = orderId;
      return true;
    }),
    markAwaitingPayment: vi.fn(async () => {
      status = "awaiting_payment";
    }),
  };
  let n = 0;
  const razorpay: RazorpayClient = {
    createOrder: vi.fn(async () => ({
      id: `order_New${++n}xxxxx`,
      amount: 1900,
      currency: "INR",
      status: "created",
    })),
    fetchOrderPayments: vi.fn(),
    refundPayment: vi.fn(),
  };
  return { store, razorpay };
}

describe("createOrderForGift", () => {
  it("creates one order and marks the gift awaiting payment", async () => {
    const deps = setup();
    const res = await createOrderForGift(deps, { giftId: GIFT, userId: USER });
    expect(res).toEqual({ ok: true, orderId: "order_New1xxxxx", reused: false });
    expect(deps.razorpay.createOrder).toHaveBeenCalledWith({ giftId: GIFT, userId: USER });
    expect(deps.store.markAwaitingPayment).toHaveBeenCalled();
  });

  it("reuses the open order on retry (no second order, no double charge)", async () => {
    const deps = setup();
    const a = await createOrderForGift(deps, { giftId: GIFT, userId: USER });
    const b = await createOrderForGift(deps, { giftId: GIFT, userId: USER });
    expect(a.ok && b.ok && a.orderId === b.orderId).toBe(true);
    expect(deps.razorpay.createOrder).toHaveBeenCalledTimes(1);
  });

  it("IDOR: another user's gift is not found and no order is created", async () => {
    const deps = setup();
    const res = await createOrderForGift(deps, {
      giftId: GIFT,
      userId: "00000000-0000-4000-8000-000000000000",
    });
    expect(res).toEqual({ ok: false, reason: "not_found" });
    expect(deps.razorpay.createOrder).not.toHaveBeenCalled();
  });

  it("refuses paid, withdrawn, unchecked and blocked gifts", async () => {
    expect(
      await createOrderForGift(setup({ status: "paid" }), { giftId: GIFT, userId: USER }),
    ).toMatchObject({ reason: "already_paid" });
    expect(
      await createOrderForGift(setup({ status: "revoked" }), { giftId: GIFT, userId: USER }),
    ).toMatchObject({ reason: "withdrawn" });
    expect(
      await createOrderForGift(setup({ verdict: null }), { giftId: GIFT, userId: USER }),
    ).toMatchObject({ reason: "safety_pending" });
    expect(
      await createOrderForGift(setup({ verdict: "block" }), { giftId: GIFT, userId: USER }),
    ).toMatchObject({ reason: "safety_blocked" });
  });

  it("loses a race gracefully: returns the winner's order", async () => {
    const deps = setup();
    deps.store.findOpenOrder = vi
      .fn<OrderStore["findOpenOrder"]>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("order_Winner0001");
    deps.store.insertCreatedPayment = vi.fn(async () => false);
    const res = await createOrderForGift(deps, { giftId: GIFT, userId: USER });
    expect(res).toEqual({ ok: true, orderId: "order_Winner0001", reused: true });
  });
});
