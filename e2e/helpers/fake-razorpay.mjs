// A tiny stand-in for the Razorpay REST API, for e2e in CI and local runs (the real API is never
// called in tests). Speaks the three endpoints the app uses plus test controls:
//   POST /v1/orders, GET /v1/orders/:id/payments, POST /v1/payments/:id/refund
//   POST /__test/pay    { order_id, outcome: "captured" | "failed", webhook: true|false }
//        → { payment_id, signature } (checkout signature) and, unless webhook=false, sends the
//          signed webhook (payment.captured / payment.failed) to the app like Razorpay does.
//   GET  /__test/health
// Env: FAKE_RAZORPAY_PORT (4010), RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, APP_URL.
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.FAKE_RAZORPAY_PORT ?? 4010);
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "e2e_fake_key_secret_not_real";
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET ?? "e2e_fake_webhook_secret_not_real";
const APP_URL = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

const orders = new Map(); // id -> { order, payments: [] }
const id = (prefix) => `${prefix}_${randomBytes(7).toString("hex").slice(0, 14)}`;
const hmac = (secret, data) => createHmac("sha256", secret).update(data).digest("hex");

async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function send(res, status, json) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(json));
}

async function sendWebhook(event, payload) {
  const raw = JSON.stringify({
    entity: "event",
    account_id: "acc_fake",
    event,
    contains: Object.keys(payload),
    payload,
    created_at: Math.floor(Date.now() / 1000),
  });
  const res = await fetch(`${APP_URL}/api/webhooks/razorpay`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Razorpay-Signature": hmac(WEBHOOK_SECRET, raw),
      "x-razorpay-event-id": id("evt"),
    },
    body: raw,
  });
  return res.status;
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
    const auth = req.headers.authorization ?? "";
    const isApi = url.pathname.startsWith("/v1/");
    if (isApi && !auth.startsWith("Basic "))
      return send(res, 401, { error: { code: "BAD_REQUEST_ERROR", description: "auth" } });

    if (req.method === "GET" && url.pathname === "/__test/health")
      return send(res, 200, { ok: true });

    if (req.method === "POST" && url.pathname === "/v1/orders") {
      const b = await body(req);
      const order = {
        id: id("order"),
        entity: "order",
        amount: b.amount,
        amount_paid: 0,
        currency: b.currency,
        receipt: b.receipt,
        notes: b.notes,
        status: "created",
      };
      orders.set(order.id, { order, payments: [] });
      return send(res, 200, order);
    }

    const pays = url.pathname.match(/^\/v1\/orders\/([^/]+)\/payments$/);
    if (req.method === "GET" && pays) {
      const o = orders.get(pays[1]);
      if (!o)
        return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "no order" } });
      return send(res, 200, { entity: "collection", count: o.payments.length, items: o.payments });
    }

    const refund = url.pathname.match(/^\/v1\/payments\/([^/]+)\/refund$/);
    if (req.method === "POST" && refund) {
      const b = await body(req);
      for (const o of orders.values()) {
        const p = o.payments.find((x) => x.id === refund[1]);
        if (p) {
          p.status = "refunded";
          const r = {
            id: id("rfnd"),
            entity: "refund",
            amount: b.amount,
            payment_id: p.id,
            status: "processed",
          };
          void sendWebhook("refund.processed", { refund: { entity: r }, payment: { entity: p } });
          return send(res, 200, r);
        }
      }
      return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "no payment" } });
    }

    if (req.method === "POST" && url.pathname === "/__test/pay") {
      const b = await body(req);
      const o = orders.get(b.order_id);
      if (!o) return send(res, 404, { error: "no order" });
      const captured = (b.outcome ?? "captured") === "captured";
      const p = {
        id: id("pay"),
        entity: "payment",
        amount: o.order.amount,
        currency: o.order.currency,
        status: captured ? "captured" : "failed",
        order_id: o.order.id,
        method: "upi",
        vpa: captured ? "success@razorpay" : "failure@razorpay",
        error_code: captured ? null : "BAD_REQUEST_ERROR",
        error_description: captured ? null : "Payment failed",
      };
      o.payments.push(p);
      if (captured) o.order.status = "paid";
      let webhookStatus = null;
      if (b.webhook !== false)
        webhookStatus = await sendWebhook(captured ? "payment.captured" : "payment.failed", {
          payment: { entity: p },
        });
      return send(res, 200, {
        payment_id: p.id,
        signature: hmac(KEY_SECRET, `${o.order.id}|${p.id}`),
        webhookStatus,
      });
    }

    send(res, 404, { error: { code: "NOT_FOUND", description: url.pathname } });
  } catch (e) {
    send(res, 500, { error: { code: "SERVER_ERROR", description: String(e) } });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`fake razorpay on :${PORT}`));
