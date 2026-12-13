import { expect, test } from "@playwright/test";

for (const [path, heading] of [
  ["/terms", "Terms of Service"],
  ["/privacy", "Privacy Policy"],
  ["/refunds", "Refund and Cancellation Policy"],
  ["/contact", "Contact us"],
] as const) {
  test(`${path} renders with TODO-LEGAL markers`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByText("TODO-LEGAL:").first()).toBeVisible();
  });
}

test("app placeholders render", async ({ page }) => {
  await page.goto("/create");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/studio/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { level: 1, name: "Studio" })).toBeVisible();
});

// These routes stream (Partial Prerendering), so the status is already 200 when the param is
// validated; Next.js then renders the not-found UI with a noindex tag (a "soft 404").
test("invalid ids and slugs show the not-found page", async ({ page }) => {
  for (const path of ["/studio/not-a-uuid", "/send/123", "/g/bad"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  }
});

// The tuning lab is a dev tool: in a production build without LAB_ENABLED=1 it does not exist.
test("the tuning lab is off in production", async ({ page, request }) => {
  await page.goto("/lab");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  for (const path of ["/lab/fixtures", "/lab/fixtures/portrait.jpg"])
    expect((await request.get(path)).status(), path).toBe(404);
});

test("gift pages are not indexable", async ({ page }) => {
  await page.goto("/g/Abcdefghij12");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("PWA manifest and offline page are served", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  expect((await manifest.json()).theme_color).toBe("#a33a22");
  expect((await request.get("/offline.html")).ok()).toBe(true);
  expect((await request.get("/sw.js")).ok()).toBe(true);
});
