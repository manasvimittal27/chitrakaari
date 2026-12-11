import { z } from "zod";

/** Razorpay ids are short alphanumerics with an underscore prefix (order_…, pay_…, rfnd_…). */
export const razorpayOrderId = z.string().regex(/^order_[A-Za-z0-9]{6,40}$/);
export const razorpayPaymentId = z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/);
export const razorpayRefundId = z.string().regex(/^rfnd_[A-Za-z0-9]{6,40}$/);
export const razorpaySignature = z.string().regex(/^[0-9a-f]{64}$/i);
