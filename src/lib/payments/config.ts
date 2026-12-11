import "server-only";

import { serverEnv } from "@/lib/env/server";

import { createRazorpayClient, type RazorpayClient } from "./razorpay";

export interface PaymentsConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

/** Null when Razorpay is not configured: /send then shows "payments are not available yet". */
export function getPaymentsConfig(): PaymentsConfig | null {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = serverEnv;
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET || !RAZORPAY_WEBHOOK_SECRET) return null;
  return {
    keyId: RAZORPAY_KEY_ID,
    keySecret: RAZORPAY_KEY_SECRET,
    webhookSecret: RAZORPAY_WEBHOOK_SECRET,
  };
}

export function getRazorpayClient(config: PaymentsConfig): RazorpayClient {
  return createRazorpayClient({
    keyId: config.keyId,
    keySecret: config.keySecret,
    baseUrl: serverEnv.RAZORPAY_API_BASE,
  });
}
