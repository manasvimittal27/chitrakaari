import { expect, test } from "@playwright/test";

test.describe("landing page", () => {
  test("shows the promise and the two ways in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "See yourself as art.Paint it, keep it, gift it.",
    );
    const self = page.getByRole("link", { name: "Paint yourself" });
    const loved = page.getByRole("link", { name: "Paint someone you love" });
    await expect(self).toHaveAttribute("href", "/create?who=self");
    await expect(loved).toHaveAttribute("href", "/create?who=loved");
    await self.click();
    await expect(page).toHaveURL(/\/create\?who=self$/);
    // Painting yourself asks only your first name (it goes in the signature).
    await expect(page.getByRole("heading", { name: "What's your first name?" })).toBeVisible();
    await expect(page.getByLabel("Your first name")).toBeVisible();
    await expect(page.getByText("They are your…")).toBeHidden();
  });

  test("Paint someone you love asks who they are to you", async ({ page }) => {
    await page.goto("/create?who=loved");
    await expect(page.getByRole("heading", { name: "Who are you painting?" })).toBeVisible();
    await expect(page.getByText("They are your…")).toBeVisible();
    await expect(page.getByText("Myself", { exact: true })).toHaveCount(0);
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
