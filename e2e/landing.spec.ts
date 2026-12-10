import { expect, test } from "@playwright/test";

test.describe("landing page", () => {
  test("shows the hero and a working Start painting CTA", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const cta = page.getByRole("link", { name: "Start painting" });
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute("href", "/create");
    await cta.click();
    await expect(page).toHaveURL(/\/create$/);
  });

  test("signs the visitor in anonymously on first visit", async ({ page, context }) => {
    await page.goto("/");
    const cookies = await context.cookies();
    const auth = cookies.find((c) => /^sb-.*-auth-token/.test(c.name));
    expect(auth, "Supabase auth cookie should be set").toBeDefined();
  });

  test("fits a 360px-wide phone without horizontal scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("footer shows the contact email and legal links", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("link", { name: /@/ })).toBeVisible();
    for (const name of ["Terms", "Privacy", "Refunds", "Contact"]) {
      await expect(footer.getByRole("link", { name })).toBeVisible();
    }
  });
});
