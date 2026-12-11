import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  hmacSha256Hex,
  timingSafeEqualHex,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from "@/lib/payments/signature";

const SECRET = "whsec_test_fixture_secret";
const raw = readFileSync(new URL("./fixtures/payment-captured.json", import.meta.url), "utf8");
const sign = (body: string, secret = SECRET) =>
  createHmac("sha256", secret).update(body).digest("hex");

describe("webhook signature (raw body)", () => {
  it("accepts a valid signature over the exact raw body", () => {
    expect(verifyWebhookSignature(raw, sign(raw), SECRET)).toBe(true);
  });

  it("accepts an uppercase hex signature", () => {
    expect(verifyWebhookSignature(raw, sign(raw).toUpperCase(), SECRET)).toBe(true);
  });

  it("rejects a tampered body (amount changed)", () => {
    const tampered = raw.replace(/"amount": ?1900/, '"amount": 100');
    expect(tampered).not.toBe(raw);
    expect(verifyWebhookSignature(tampered, sign(raw), SECRET)).toBe(false);
  });

  it("rejects a re-serialised body (whitespace differs)", () => {
    const reserialised = JSON.stringify(JSON.parse(raw), null, 2);
    expect(verifyWebhookSignature(reserialised, sign(raw), SECRET)).toBe(false);
  });

  it("rejects a tampered signature", () => {
    const sig = sign(raw);
    const flipped = (sig[0] === "a" ? "b" : "a") + sig.slice(1);
    expect(verifyWebhookSignature(raw, flipped, SECRET)).toBe(false);
  });

  it("rejects a signature made with the wrong secret", () => {
    expect(verifyWebhookSignature(raw, sign(raw, "another_secret"), SECRET)).toBe(false);
  });

  it("rejects missing, short, long and non-hex signatures", () => {
    const sig = sign(raw);
    expect(verifyWebhookSignature(raw, null, SECRET)).toBe(false);
    expect(verifyWebhookSignature(raw, "", SECRET)).toBe(false);
    expect(verifyWebhookSignature(raw, sig.slice(0, 63), SECRET)).toBe(false);
    expect(verifyWebhookSignature(raw, sig + "00", SECRET)).toBe(false);
    expect(verifyWebhookSignature(raw, "z".repeat(64), SECRET)).toBe(false);
  });

  it("refuses everything when the secret is empty", () => {
    expect(verifyWebhookSignature(raw, hmacSha256Hex("", raw), "")).toBe(false);
  });
});

describe("checkout signature (order_id|payment_id)", () => {
  const keySecret = "test_key_secret";
  const sig = createHmac("sha256", keySecret).update("order_ABC123|pay_DEF456").digest("hex");

  it("accepts the signature Razorpay Checkout returns", () => {
    expect(verifyCheckoutSignature("order_ABC123", "pay_DEF456", sig, keySecret)).toBe(true);
  });

  it("rejects swapped ids, another payment and the wrong secret", () => {
    expect(verifyCheckoutSignature("pay_DEF456", "order_ABC123", sig, keySecret)).toBe(false);
    expect(verifyCheckoutSignature("order_ABC123", "pay_OTHER1", sig, keySecret)).toBe(false);
    expect(verifyCheckoutSignature("order_ABC123", "pay_DEF456", sig, "wrong")).toBe(false);
  });
});

describe("timingSafeEqualHex", () => {
  it("compares equal-length hex only", () => {
    expect(timingSafeEqualHex("ab", "ab")).toBe(true);
    expect(timingSafeEqualHex("ab", "abcd")).toBe(false);
    expect(timingSafeEqualHex(undefined, "ab")).toBe(false);
  });
});
