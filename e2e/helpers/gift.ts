import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, type BrowserContext, type Page } from "@playwright/test";

import { dragArt, seedIntake, tapArt, waitForStudio } from "./rekha-fixture";

/** Env for the local stack: CI exports it; locally it is read from .env.local. */
export function env(name: string): string {
  if (process.env[name]) return process.env[name]!;
  try {
    const file = readFileSync(path.join(__dirname, "../../.env.local"), "utf8");
    const line = file.split("\n").find((l) => l.startsWith(`${name}=`));
    if (line) return line.slice(name.length + 1).trim();
  } catch {
    // no .env.local
  }
  throw new Error(`${name} is not set`);
}

export const FAKE_RAZORPAY = `http://127.0.0.1:${process.env.FAKE_RAZORPAY_PORT ?? 4010}`;
const supabaseUrl = () => env("NEXT_PUBLIC_SUPABASE_URL").replace(/\/$/, "");
const serviceKey = () => env("SUPABASE_SERVICE_ROLE_KEY");
export const cronSecret = () => env("CRON_SECRET");

export async function adminRest<T = unknown>(
  pathAndQuery: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${supabaseUrl()}${pathAndQuery}`, {
    ...init,
    headers: {
      apikey: serviceKey(),
      Authorization: `Bearer ${serviceKey()}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`${pathAndQuery}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** The signed-in user id from the @supabase/ssr cookie (possibly chunked). */
export async function currentUserId(context: BrowserContext): Promise<string> {
  const cookies = (await context.cookies()).filter((c) =>
    /^sb-.*-auth-token(\.\d+)?$/.test(c.name),
  );
  cookies.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  let raw = cookies.map((c) => c.value).join("");
  if (raw.startsWith("base64-")) raw = Buffer.from(raw.slice(7), "base64url").toString("utf8");
  const session = JSON.parse(decodeURIComponent(raw)) as { user: { id: string } };
  return session.user.id;
}

/** Stands in for "link email + OTP" (no inbox in CI): confirms an email on the same user id. */
export async function upgradeAccount(context: BrowserContext, email: string) {
  const id = await currentUserId(context);
  await adminRest(`/auth/v1/admin/users/${id}`, {
    method: "PUT",
    body: JSON.stringify({ email, email_confirm: true }),
  });
  return id;
}

/** Studio → finished painting → /send, using the same fixture path as studio.spec. */
export async function paintAndFinish(page: Page): Promise<string> {
  const id = await seedIntake(page);
  await page.goto(`/outline/${id}`);
  await expect(page.getByTestId("outline-image")).toBeVisible({ timeout: 30_000 });
  // The direct IndexedDB seed skips /create's consent step, which is what inserts the artwork
  // row; add it the way createArtworkDraft would (owned by this browser's anonymous user).
  const userId = await currentUserId(page.context());
  await adminRest(`/rest/v1/artworks`, {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates" },
    body: JSON.stringify({
      id,
      user_id: userId,
      subject_name: "Maa",
      relationship: "parent",
      status: "draft",
    }),
  });
  await page.getByRole("button", { name: "Use this" }).click();
  await page.waitForURL(`**/studio/${id}`, { timeout: 30_000 });
  await waitForStudio(page);
  await tapArt(page, 1024, 1100);
  await tapArt(page, 1024, 2300);
  await page.getByTestId("tool-brush").click();
  await dragArt(page, [700, 1000], [1300, 1000]);
  await page.waitForTimeout(500);
  await page.getByTestId("finish").click();
  await page.getByTestId("sign-name").fill("Mishu");
  await page.getByTestId("sign-confirm").click();
  await page.waitForURL(`**/send/${id}`, { timeout: 60_000 });
  return id;
}

/** Replaces checkout.js with a stub that records the options instead of opening Razorpay. */
export async function stubCheckout(page: Page) {
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
        window.Razorpay = function (opts) { this.opts = opts; this.handlers = {}; };
        window.Razorpay.prototype.on = function (e, cb) { this.handlers[e] = cb; };
        window.Razorpay.prototype.open = function () { window.__rzp = this; };
      `,
    }),
  );
}

export interface CheckoutOptions {
  key: string;
  order_id: string;
  amount?: unknown;
  prefill: { name: string; email?: string };
}

export async function waitForCheckout(page: Page): Promise<CheckoutOptions> {
  await page.waitForFunction(() => !!(window as unknown as { __rzp?: unknown }).__rzp, null, {
    timeout: 90_000,
  });
  return page.evaluate(() => {
    const o = (window as unknown as { __rzp: { opts: Record<string, unknown> } }).__rzp.opts;
    return {
      key: o.key,
      order_id: o.order_id,
      amount: o.amount,
      prefill: o.prefill,
    } as CheckoutOptions;
  });
}

/** Pays in the fake Razorpay (like the test UPI id success@razorpay) and runs the success handler. */
export async function payInCheckout(page: Page, orderId: string, opts: { webhook: boolean }) {
  const res = await fetch(`${FAKE_RAZORPAY}/__test/pay`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ order_id: orderId, outcome: "captured", webhook: opts.webhook }),
  });
  const paid = (await res.json()) as {
    payment_id: string;
    signature: string;
    webhookStatus: number | null;
  };
  await page.evaluate(
    ({ orderId: o, p, s }) =>
      (
        window as unknown as { __rzp: { opts: { handler: (r: Record<string, string>) => void } } }
      ).__rzp.opts.handler({ razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: s }),
    { orderId, p: paid.payment_id, s: paid.signature },
  );
  return paid;
}

export async function giftByArtwork(artworkId: string) {
  const rows = await adminRest<
    { id: string; status: string; open_count: number; share_slug: string }[]
  >(`/rest/v1/gifts?artwork_id=eq.${artworkId}&select=id,status,open_count,share_slug`);
  return rows[0]!;
}
