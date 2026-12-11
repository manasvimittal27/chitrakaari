import { expect, type Page, test } from "@playwright/test";

import {
  cronSecret,
  giftByArtwork,
  paintAndFinish,
  payInCheckout,
  stubCheckout,
  upgradeAccount,
  waitForCheckout,
} from "./helpers/gift";

// Paints with the studio fixture, so it needs the local Supabase stack and the fake Razorpay
// (playwright.config starts it). Chromium only: the WebKit path is covered by the studio specs.
test.describe.configure({ timeout: 300_000 });
test.skip(!!process.env.E2E_NO_SUPABASE, "needs Supabase");
test.skip(({ browserName }) => browserName !== "chromium", "purchase flow runs on Pixel 7");

async function composeAndReachPay(page: Page, email: string) {
  await expect(page.getByTestId("recipient-name")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("recipient-name").fill("Maa");
  await page.getByTestId("sender-name").fill("Mishu");
  await page.getByRole("button", { name: /Aapke bina ghar/ }).click();
  await expect(page.getByTestId("gift-message")).toHaveValue(/Aapke bina ghar/);
  await page.getByTestId("compose-continue").click();

  // Anonymous → asked to save the gift to an account first.
  await expect(page.getByRole("heading", { name: "Save your gift first" })).toBeVisible();
  await upgradeAccount(page.context(), email);
  await page.reload();
  await expect(page.getByTestId("pay")).toBeVisible({ timeout: 30_000 });
}

test("compose, pay (test mode), webhook, open the gift in a fresh browser, paint them back", async ({
  page,
  browser,
  request,
}) => {
  await stubCheckout(page);
  const artworkId = await paintAndFinish(page);
  await composeAndReachPay(page, `e2e-${Date.now()}@test.local`);

  await page.getByTestId("pay").click();
  const checkout = await waitForCheckout(page);
  expect(checkout.key).toMatch(/^rzp_test_/);
  expect(checkout.order_id).toMatch(/^order_/);
  expect(checkout.amount).toBeUndefined(); // the client never sends an amount
  expect(checkout.prefill.name).toBe("Mishu");

  // Pay like success@razorpay; the fake sends the signed payment.captured webhook.
  const paid = await payInCheckout(page, checkout.order_id, { webhook: true });
  expect(paid.webhookStatus).toBe(200);
  await expect(page.getByRole("heading", { name: "Your gift is ready" })).toBeVisible({
    timeout: 30_000,
  });
  const giftUrl = (await page.getByTestId("gift-url").textContent())!.trim();
  expect(giftUrl).toMatch(/\/g\/[A-Za-z0-9_-]{12}$/);
  expect((await giftByArtwork(artworkId)).status).toBe("paid");

  // Copy link counts as the first share: paid → sent.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("copy-link").click();
  await expect.poll(async () => (await giftByArtwork(artworkId)).status).toBe("sent");

  // WhatsApp's unfurler sees the teaser title and image, and is not counted as an open.
  const unfurl = await request.get(giftUrl, { headers: { "User-Agent": "WhatsApp/2.24.25.80 A" } });
  expect(unfurl.status()).toBe(200);
  const html = await unfurl.text();
  expect(html).toContain('property="og:title" content="Mishu painted something for you"');
  const ogImage = /property="og:image" content="([^"]+)"/.exec(html)?.[1];
  expect(ogImage).toMatch(/\/api\/og\//);
  expect(html).toMatch(/name="robots" content="noindex, nofollow/);
  const og = await request.get(ogImage!);
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toMatch(/image\/(png|jpeg)/);
  expect((await og.body()).length).toBeLessThan(300 * 1024);
  expect((await giftByArtwork(artworkId)).open_count).toBe(0);

  // The recipient: fresh browser, no account, no install.
  const recipient = await browser.newContext({ ...test.info().project.use });
  const gp = await recipient.newPage();
  await gp.goto(giftUrl);
  await expect(gp.getByRole("heading", { name: "Mishu painted something for you" })).toBeVisible();
  await gp.getByTestId("envelope").click();
  await expect(gp.getByTestId("final-painting")).toBeVisible({ timeout: 30_000 });
  await expect(gp.getByTestId("gift-message-text")).toContainText("Aapke bina ghar");
  await expect(gp.getByText("Outline by Chitrakaari, hand-painted by Mishu")).toBeVisible();
  await expect.poll(async () => (await giftByArtwork(artworkId)).status).toBe("opened");
  expect((await giftByArtwork(artworkId)).open_count).toBe(1);

  await gp.getByTestId("paint-back").click();
  await gp.waitForURL(/\/create\?reply=[A-Za-z0-9_-]{12}&for=Mishu/);
  await expect(gp.getByRole("textbox", { name: "Their first name" })).toHaveValue("Mishu");

  // The sender sees it opened, then withdraws it; the link then says so.
  await page.goto("/my-gifts");
  await expect(page.getByTestId("gift-status").first()).toHaveText("Opened");
  await page.getByTestId("revoke").first().click();
  await page.getByTestId("revoke-confirm").click();
  await expect(page.getByTestId("gift-status").first()).toHaveText("Withdrawn");
  await gp.goto(giftUrl);
  await expect(gp.getByRole("heading", { name: "This gift was withdrawn" })).toBeVisible();
  await recipient.close();
});

test("a missed webhook is fixed by reconciliation", async ({ page, request }) => {
  await stubCheckout(page);
  const artworkId = await paintAndFinish(page);
  await composeAndReachPay(page, `e2e-rc-${Date.now()}@test.local`);
  await page.getByTestId("pay").click();
  const checkout = await waitForCheckout(page);

  await payInCheckout(page, checkout.order_id, { webhook: false }); // webhook "fails"
  await expect(page.getByText("Confirming your payment…")).toBeVisible();
  expect((await giftByArtwork(artworkId)).status).toBe("awaiting_payment");

  // Orders are reconciled after 10 minutes; age this one so the job picks it up now.
  const { adminRest } = await import("./helpers/gift");
  await adminRest(`/rest/v1/payments?provider_order_id=eq.${checkout.order_id}`, {
    method: "PATCH",
    body: JSON.stringify({ created_at: new Date(Date.now() - 11 * 60_000).toISOString() }),
  });
  const run = await request.get("/api/cron/reconcile-payments", {
    headers: { Authorization: `Bearer ${cronSecret()}` },
  });
  expect(await run.json()).toMatchObject({ ok: true, paid: 1 });
  await expect(page.getByRole("heading", { name: "Your gift is ready" })).toBeVisible({
    timeout: 30_000,
  });
  expect((await giftByArtwork(artworkId)).status).toBe("paid");
});

test("unknown and unpaid gift links are 404; the gift API rejects bad ids", async ({ request }) => {
  expect((await request.get("/g/AAAAAAAAAAAA")).status()).toBe(404);
  expect(
    (
      await request.get("/g/AAAAAAAAAAAA", { headers: { "User-Agent": "WhatsApp/2.24 A" } })
    ).status(),
  ).toBe(404);
  expect((await request.get("/api/og/AAAAAAAAAAAA")).status()).toBe(404);
  expect((await request.post("/api/g/AAAAAAAAAAAA/assets")).status()).toBe(404);
  expect((await request.get("/api/gifts/not-a-uuid/status")).status()).toBe(404);
  const bad = await request.post("/api/webhooks/razorpay", {
    data: '{"event":"payment.captured"}',
    headers: { "x-razorpay-signature": "0".repeat(64), "x-razorpay-event-id": "evt_x" },
  });
  expect(bad.status()).toBe(401);
});
