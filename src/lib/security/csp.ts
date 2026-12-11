/**
 * Content-Security-Policy for the payment page (/send) and the public gift page (/g).
 *
 * Host allowlists, not nonces: Next.js only injects nonces into fully dynamic renders, and this
 * app runs Cache Components / Partial Prerendering, whose static shell cannot carry a nonce. So
 * inline scripts stay allowed ('unsafe-inline', needed by the RSC payload) while every script
 * ORIGIN other than our own (and, on /send, Razorpay Checkout) is blocked.
 */
export const RAZORPAY_SCRIPT = "https://checkout.razorpay.com";
export const RAZORPAY_FRAMES = ["https://api.razorpay.com", "https://checkout.razorpay.com"];
export const RAZORPAY_CONNECT = [
  "https://api.razorpay.com",
  "https://checkout.razorpay.com",
  "https://lumberjack.razorpay.com",
];

const join = (directives: Record<string, string[]>) =>
  Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(" ")}`)
    .join("; ");

function base(supabaseOrigin: string, dev: boolean) {
  const ws = supabaseOrigin.replace(/^http/, "ws");
  return {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", supabaseOrigin],
    "media-src": ["'self'", "blob:", supabaseOrigin],
    "font-src": ["'self'"],
    "connect-src": ["'self'", supabaseOrigin, ws],
    "worker-src": ["'self'", "blob:"],
    "frame-src": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
}

/** /send: scripts only from us and Razorpay Checkout; frames only Razorpay. */
export function sendPageCsp(supabaseOrigin: string, dev = false): string {
  const d = base(supabaseOrigin, dev);
  d["script-src"].push(RAZORPAY_SCRIPT);
  d["frame-src"] = [...RAZORPAY_FRAMES];
  d["connect-src"].push(...RAZORPAY_CONNECT);
  d["img-src"].push("https://*.razorpay.com");
  // Google sign-in for account linking leaves via a top-level redirect, which CSP does not limit.
  return join(d);
}

/** /g: no third parties at all. */
export function giftPageCsp(supabaseOrigin: string, dev = false): string {
  return join(base(supabaseOrigin, dev));
}
