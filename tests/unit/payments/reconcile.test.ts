import { describe, expect, it, vi } from "vitest";

import type { RazorpayClient, RazorpayPayment } from "@/lib/payments/razorpay";
import { reconcilePayments } from "@/lib/payments/reconcile";
import type { ApplyOutcome, PaymentEventInput } from "@/lib/payments/types";

const NOW = new Date("2026-12-11T12:00:00Z");

function razorpayWith(byOrder: Record<string, RazorpayPayment[]>): RazorpayClient {
  return {
    createOrder: vi.fn(),
    fetchOrderPayments: vi.fn(async (id: string) => byOrder[id] ?? []),
    refundPayment: vi.fn(),
  };
}

describe("reconcilePayments", () => {
  it("fixes a missed webhook: a captured payment pays the gift, deterministically keyed", async () => {
    const seen = new Set<string>();
    const apply = vi.fn(async (e: PaymentEventInput): Promise<ApplyOutcome> => {
      if (seen.has(e.eventId)) return "duplicate";
      seen.add(e.eventId);
      return "paid";
    });
    const listOpenOrders = vi.fn(async () => ["order_Missed00001", "order_Pending0001"]);
    const razorpay = razorpayWith({
      order_Missed00001: [
        { id: "pay_Failed000001", amount: 1900, currency: "INR", status: "failed" },
        { id: "pay_Captured0001", amount: 1900, currency: "INR", status: "captured" },
      ],
    });

    const first = await reconcilePayments({ listOpenOrders, razorpay, apply, now: () => NOW });
    expect(first).toMatchObject({ checked: 2, paid: 1, errors: 0 });
    expect(apply).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: "reconcile:pay_Captured0001:captured",
        eventType: "payment.captured",
        source: "reconcile",
        orderId: "order_Missed00001",
        amount: 1900,
      }),
    );
    // Only orders older than 10 minutes and newer than 7 days are asked for.
    const [olderThan, newerThan] = listOpenOrders.mock.calls[0] as unknown as [Date, Date];
    expect(olderThan.toISOString()).toBe("2026-12-11T11:50:00.000Z");
    expect(newerThan.toISOString()).toBe("2026-12-04T12:00:00.000Z");

    const second = await reconcilePayments({ listOpenOrders, razorpay, apply, now: () => NOW });
    expect(second.paid).toBe(0);
    expect(second.outcomes.duplicate).toBe(1);
  });

  it("never treats a wrong-amount capture as paid", async () => {
    const apply = vi.fn(async (): Promise<ApplyOutcome> => "paid");
    const razorpay = razorpayWith({
      order_Cheap000001: [
        { id: "pay_Cheap0000001", amount: 100, currency: "INR", status: "captured" },
      ],
    });
    const res = await reconcilePayments({
      listOpenOrders: async () => ["order_Cheap000001"],
      razorpay,
      apply,
      now: () => NOW,
    });
    expect(res.paid).toBe(0);
    expect(apply).not.toHaveBeenCalled();
  });

  it("counts API errors and carries on", async () => {
    const apply = vi.fn(async (): Promise<ApplyOutcome> => "paid");
    const razorpay = razorpayWith({});
    razorpay.fetchOrderPayments = vi
      .fn<RazorpayClient["fetchOrderPayments"]>()
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce([
        { id: "pay_Ok0000000001", amount: 1900, currency: "INR", status: "captured" },
      ]);
    const res = await reconcilePayments({
      listOpenOrders: async () => ["order_A0000001", "order_B0000001"],
      razorpay,
      apply,
      now: () => NOW,
    });
    expect(res).toMatchObject({ checked: 2, paid: 1, errors: 1 });
  });
});
