import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import type { ApplyOutcome, PaymentEventInput } from "@/lib/payments/types";
import { handleRazorpayWebhook } from "@/lib/payments/webhook";
import { normalizeWebhookEvent } from "@/lib/payments/webhook-event";

const SECRET = "whsec_test_fixture_secret";
const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8");
const sign = (body: string) => createHmac("sha256", SECRET).update(body).digest("hex");

/** An in-memory stand-in for apply_payment_event's dedupe (the SQL version is pgTAP-tested). */
function fakeApply() {
  const seen = new Set<string>();
  const applied: PaymentEventInput[] = [];
  const apply = vi.fn(async (e: PaymentEventInput): Promise<ApplyOutcome> => {
    if (seen.has(e.eventId)) return "duplicate";
    seen.add(e.eventId);
    applied.push(e);
    return e.eventType === "payment.captured" ? "paid" : "failed";
  });
  return { apply, applied };
}

describe("handleRazorpayWebhook", () => {
  it("rejects a bad signature before parsing or touching the database", async () => {
    const { apply } = fakeApply();
    const raw = fixture("payment-captured");
    const res = await handleRazorpayWebhook(
      { rawBody: raw, signature: sign(raw + " "), eventId: "evt_1" },
      { webhookSecret: SECRET, apply },
    );
    expect(res.status).toBe(401);
    expect(apply).not.toHaveBeenCalled();
  });

  it("requires the event id header", async () => {
    const { apply } = fakeApply();
    const raw = fixture("payment-captured");
    const res = await handleRazorpayWebhook(
      { rawBody: raw, signature: sign(raw), eventId: null },
      { webhookSecret: SECRET, apply },
    );
    expect(res.status).toBe(400);
    expect(apply).not.toHaveBeenCalled();
  });

  it("applies a capture once; the same event twice changes state once", async () => {
    const { apply, applied } = fakeApply();
    const raw = fixture("payment-captured");
    const req = { rawBody: raw, signature: sign(raw), eventId: "evt_dup" };
    const first = await handleRazorpayWebhook(req, { webhookSecret: SECRET, apply });
    const second = await handleRazorpayWebhook(req, { webhookSecret: SECRET, apply });
    expect(first).toMatchObject({ status: 200, body: { outcome: "paid" } });
    expect(second).toMatchObject({ status: 200, body: { outcome: "duplicate" } });
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({
      eventType: "payment.captured",
      orderId: "order_TestOrder00001",
      paymentId: "pay_TestPay000001",
      amount: 1900,
      currency: "INR",
      source: "webhook",
    });
  });

  it("returns 500 when applying fails, so Razorpay retries", async () => {
    const raw = fixture("payment-captured");
    const res = await handleRazorpayWebhook(
      { rawBody: raw, signature: sign(raw), eventId: "evt_err" },
      { webhookSecret: SECRET, apply: async () => Promise.reject(new Error("db down")) },
    );
    expect(res.status).toBe(500);
  });

  it("acknowledges signed bodies it does not understand", async () => {
    const { apply } = fakeApply();
    const raw = JSON.stringify({ hello: "world" });
    const res = await handleRazorpayWebhook(
      { rawBody: raw, signature: sign(raw), eventId: "evt_x" },
      { webhookSecret: SECRET, apply },
    );
    expect(res).toMatchObject({ status: 200, body: { outcome: "unparsed" } });
    expect(apply).not.toHaveBeenCalled();
  });
});

describe("normalizeWebhookEvent", () => {
  it("reads payment.failed error details", () => {
    expect(normalizeWebhookEvent(JSON.parse(fixture("payment-failed")))).toMatchObject({
      eventType: "payment.failed",
      orderId: "order_TestOrder00001",
      paymentId: "pay_TestPay000002",
      errorCode: "BAD_REQUEST_ERROR",
    });
  });

  it("reads refund.processed with the payment's order", () => {
    expect(normalizeWebhookEvent(JSON.parse(fixture("refund-processed")))).toMatchObject({
      eventType: "refund.processed",
      orderId: "order_TestOrder00001",
      paymentId: "pay_TestPay000001",
      refundId: "rfnd_TestRefund0001",
    });
  });

  it("reads order.paid with the payment amount", () => {
    expect(normalizeWebhookEvent(JSON.parse(fixture("order-paid")))).toMatchObject({
      eventType: "order.paid",
      orderId: "order_TestOrder00001",
      amount: 1900,
      currency: "INR",
    });
  });
});
