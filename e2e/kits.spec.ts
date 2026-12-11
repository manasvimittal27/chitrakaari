import { expect, test } from "@playwright/test";

import { seedIntake, waitForStudio } from "./helpers/rekha-fixture";

/**
 * Phase 3: style picker → outline in a kit → scene (persona) → studio, plus a visual baseline of
 * every launch kit's outline at 360 px. The fixture's relationship is "parent".
 */
test.describe.configure({ timeout: 180_000 });

const KITS = ["madhubani", "warli", "pattachitra"] as const;
/** Each kit's ground (kit.json backgroundColor): Warli's white lines need their ochre wall. */
const GROUND: Record<(typeof KITS)[number], string> = {
  madhubani: "#F6EEDC",
  warli: "#8B3A2B",
  pattachitra: "#FAF7F0",
};

test("pick a style, read its story, choose a scene, paint", async ({ page }) => {
  const id = await seedIntake(page);
  await page.goto(`/create/${id}/style`);
  const cards = page.getByTestId("style-cards").locator("li");
  await expect(cards).toHaveCount(KITS.length);
  for (const k of KITS) await expect(page.getByTestId(`style-${k}`)).toBeVisible();
  // hidden kits (the house style and the test kit) are never offered
  await expect(page.getByTestId("style-zz-test")).toHaveCount(0);
  await expect(page.getByTestId("style-classic")).toHaveCount(0);

  await page.getByTestId("style-warli").getByRole("button", { name: "Story" }).click();
  const sheet = page.getByTestId("story-sheet");
  await expect(sheet.getByRole("heading", { name: "About Warli" })).toBeVisible();
  await expect(sheet).toContainText("Colours");
  await page.keyboard.press("Escape");

  await page.getByTestId("choose-madhubani").click();
  await page.waitForURL(`**/outline/${id}?style=madhubani`);
  await expect(page.getByTestId("outline-style")).toHaveText("Madhubani-inspired outline");
  const img = page.getByTestId("outline-image");
  await expect(img).toBeVisible({ timeout: 20_000 });

  // scenes are filtered by relationship: a parent gets the family scenes, not the couple ones
  const grid = page.getByTestId("persona-grid");
  await expect(grid.getByTestId("persona-portrait")).toHaveAttribute("aria-checked", "true");
  await expect(grid.getByTestId("persona-kitchen-queen")).toBeVisible();
  await expect(grid.getByTestId("persona-raja-rani")).toHaveCount(0);

  const before = await img.getAttribute("src");
  await grid.getByTestId("persona-kitchen-queen").click();
  await expect(grid.getByTestId("persona-kitchen-queen")).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveURL(/persona=kitchen-queen/);
  await expect.poll(() => img.getAttribute("src")).not.toBe(before);
  await expect(page.getByTestId("slider-detail")).toHaveCount(0);

  await page.getByRole("button", { name: "Use this" }).click();
  await page.waitForURL(`**/studio/${id}`, { timeout: 30_000 });
  await waitForStudio(page);
  // Madhubani enables the stamp and pattern tools
  await expect(page.getByRole("radio", { name: "Stamp a motif" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Pattern brush" })).toBeVisible();
});

test("try another style goes back to the picker", async ({ page }) => {
  const id = await seedIntake(page);
  await page.goto(`/outline/${id}?style=pattachitra`);
  await expect(page.getByTestId("outline-image")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("try-another-style").click();
  await page.waitForURL(`**/create/${id}/style`);
});

test.describe("outline baselines at 360 px", () => {
  test.use({ viewport: { width: 360, height: 780 } });
  for (const kit of KITS) {
    for (const persona of [null, "morning-newspaper"] as const) {
      test(`${kit}${persona ? ` × ${persona}` : ""}`, async ({ page }, info) => {
        // Pixel baselines are recorded for Chromium; WebKit rasterises SVG differently.
        test.skip(info.project.name !== "pixel-7", "baselines are Chromium-only");
        // a fixed artworkId: it seeds the hand-drawn wobble
        const id = await seedIntake(page, "3a3c8e51-2b0f-4d7c-9e55-5a1f0c7d9b20");
        await page.goto(`/outline/${id}?style=${kit}${persona ? `&persona=${persona}` : ""}`);
        const img = page.getByTestId("outline-image");
        await expect(img).toBeVisible({ timeout: 20_000 });
        await expect(page.getByRole("button", { name: "Use this" })).toBeEnabled();
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width).toBeLessThanOrEqual(360);
        // Compare the drawing itself at a fixed size and position: screenshots of the element in
        // the page vary by sub-pixel layout shifts (lazy thumbnails), not by the drawing.
        const svg = await img.evaluate(async (el) =>
          (await fetch((el as HTMLImageElement).src)).text(),
        );
        await page.setContent(
          `<body style="margin:0;background:${GROUND[kit]}"><img id="o" width="360" height="450" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"></body>`,
        );
        await expect(page.locator("#o")).toHaveScreenshot(
          `outline-${kit}${persona ? `-${persona}` : ""}.png`,
          { maxDiffPixelRatio: 0.002 },
        );
      });
    }
  }
});

test("a scene can be picked offline once the outline has loaded", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "service worker offline emulation is Chromium-only");
  const id = await seedIntake(page);
  await page.goto(`/outline/${id}?style=warli`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // second load is controlled by the service worker, so the templates it warms are cached
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const img = page.getByTestId("outline-image");
  await expect(img).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await (await caches.open("chitrakaari-kits")).keys()).some((r) =>
          /\/personas\/morning-newspaper\/[0-9a-f]{8}-warli\.json$/.test(r.url),
        ),
      ),
    )
    .toBe(true);

  await context.setOffline(true);
  const before = await img.getAttribute("src");
  await page.getByTestId("persona-morning-newspaper").click();
  await expect(page.getByTestId("persona-morning-newspaper")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect.poll(() => img.getAttribute("src")).not.toBe(before);
  await expect(page.getByText("needs a connection")).toHaveCount(0);
  await context.setOffline(false);
});
