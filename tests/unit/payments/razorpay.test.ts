import { describe, expect, it, vi } from "vitest";

import { createRazorpayClient, RazorpayApiError } from "@/lib/payments/razorpay";

describe("Razorpay REST client", () => {
  it("creates orders with the server price only, Basic auth and gift notes", async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json({
        id: "order_Abc123456",
        amount: body.amount,
        currency: body.currency,
        status: "created",
      });
    });
    const rp = createRazorpayClient({
      keyId: "rzp_test_k",
      keySecret: "s",
      baseUrl: "https://fake/v1",
      fetch: fetchMock as typeof fetch,
    });
    const order = await rp.createOrder({ giftId: "g1", userId: "u1" });
    expect(order.id).toBe("order_Abc123456");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://fake/v1/orders");
    expect(JSON.parse(String(init?.body))).toEqual({
      amount: 1900,
      currency: "INR",
      receipt: "g1",
      notes: { gift_id: "g1", user_id: "u1" },
    });
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("rzp_test_k:s").toString("base64")}`,
    );
  });

  it("refuses an order the API returns with another amount", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ id: "order_X", amount: 100, currency: "INR", status: "created" }),
    );
    const rp = createRazorpayClient({
      keyId: "k",
      keySecret: "s",
      fetch: fetchMock as typeof fetch,
    });
    await expect(rp.createOrder({ giftId: "g", userId: "u" })).rejects.toBeInstanceOf(
      RazorpayApiError,
    );
  });

  it("surfaces API errors with their code", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ error: { code: "BAD_REQUEST_ERROR", description: "nope" } }, { status: 400 }),
    );
    const rp = createRazorpayClient({
      keyId: "k",
      keySecret: "s",
      fetch: fetchMock as typeof fetch,
    });
    await expect(rp.fetchOrderPayments("order_X")).rejects.toMatchObject({
      status: 400,
      code: "BAD_REQUEST_ERROR",
    });
  });

  it("refunds the full price", async () => {
    const fetchMock = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({ amount: 1900, speed: "normal" });
      return Response.json({ id: "rfnd_1", payment_id: "pay_1", amount: 1900, status: "pending" });
    });
    const rp = createRazorpayClient({
      keyId: "k",
      keySecret: "s",
      fetch: fetchMock as typeof fetch,
    });
    await expect(rp.refundPayment("pay_1", { gift_id: "g" })).resolves.toMatchObject({
      id: "rfnd_1",
    });
  });
});
