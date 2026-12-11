/**
 * Razorpay Standard Checkout, loaded only on /send and only when the person taps Pay.
 * No amount is passed: Checkout reads it from the server-created order.
 */
export const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

export interface CheckoutSuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export type CheckoutOutcome =
  | { kind: "success"; response: CheckoutSuccess }
  | { kind: "dismissed" }
  | { kind: "failed"; code: string | null };

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", cb: (resp: { error?: { code?: string } }) => void): void;
}
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayCtor;
  }
}

let loading: Promise<RazorpayCtor> | null = null;

export function loadCheckout(src = CHECKOUT_SRC): Promise<RazorpayCtor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ??= new Promise<RazorpayCtor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () =>
      window.Razorpay ? resolve(window.Razorpay) : reject(new Error("no Razorpay"));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("checkout.js failed to load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export async function openCheckout(input: {
  keyId: string;
  orderId: string;
  prefill: { name: string; email: string | null };
  brandColor: string;
  description: string;
}): Promise<CheckoutOutcome> {
  const Razorpay = await loadCheckout();
  return new Promise<CheckoutOutcome>((resolve) => {
    // Inside Checkout a failed attempt can be retried, so a failure is only reported if the
    // person then closes the modal.
    let lastFailure: string | null = null;
    let settled = false;
    const done = (o: CheckoutOutcome) => {
      if (settled) return;
      settled = true;
      resolve(o);
    };
    const rzp = new Razorpay({
      key: input.keyId,
      order_id: input.orderId,
      name: "Chitrakaari",
      description: input.description,
      prefill: { name: input.prefill.name, email: input.prefill.email ?? undefined },
      theme: { color: input.brandColor },
      // UPI first, then everything else Razorpay offers.
      config: {
        display: {
          blocks: { upi: { name: "Pay with UPI", instruments: [{ method: "upi" }] } },
          sequence: ["block.upi"],
          preferences: { show_default_blocks: true },
        },
      },
      retry: { enabled: true, max_count: 3 },
      handler: (response: CheckoutSuccess) => done({ kind: "success", response }),
      modal: {
        confirm_close: true,
        ondismiss: () =>
          done(lastFailure ? { kind: "failed", code: lastFailure } : { kind: "dismissed" }),
      },
    });
    rzp.on("payment.failed", (resp) => {
      lastFailure = resp.error?.code ?? "failed";
    });
    rzp.open();
  });
}
