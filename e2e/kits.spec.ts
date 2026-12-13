import { expect, test } from "@playwright/test";

import { seedIntake, waitForStudio } from "./helpers/rekha-fixture";

/**
 * Kamalini slice: one offered style, so the style picker is skipped; the outline offers the two
 * Kamalini templates and the Eyes toggle. Visual baselines of both templates × both eye modes at
 * 360 px. The folk-art kits stay built and tested in unit tests (tests/unit/rekha/kits-render).
 */
test.describe.configure({ timeout: 180_000 });

const TEMPLATES = ["kamalini-lotus-pond", "kamalini-dreaming"] as const;
const GROUND = "#FBF6EC"; // the Kamalini kit's paper

test("the style picker is skipped and Kamalini draws into a template", async ({ page }) => {
  const id = await seedIntake(page);
  await page.goto(`/create/${id}/style`);
  await page.waitForURL(`**/outline/${id}?style=kamalini`);
  await expect(page.getByTestId("outline-style")).toHaveText("Kamalini style by Chitrakaari");
  const img = page.getByTestId("outline-image");
  await expect(img).toBeVisible({ timeout: 20_000 });

  // two templates, no "Portrait only", no detail slider, no "Try another style"
  const grid = page.getByTestId("persona-grid");
  for (const t of TEMPLATES) await expect(grid.getByTestId(`persona-${t}`)).toBeVisible();
  await expect(grid.getByTestId("persona-portrait")).toHaveCount(0);
  await expect(grid.getByRole("radio")).toHaveCount(2);
  await expect(page.getByTestId("slider-detail")).toHaveCount(0);
  await expect(page.getByTestId("try-another-style")).toHaveCount(0);

  const before = await img.getAttribute("src");
  await grid.getByTestId("persona-kamalini-lotus-pond").click();
  await expect(grid.getByTestId("persona-kamalini-lotus-pond")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page).toHaveURL(/persona=kamalini-lotus-pond/);
  await expect.poll(() => img.getAttribute("src")).not.toBe(before);

  // Eyes: as in photo / dreamy closed re-draws on the phone
  const eyes = page.getByTestId("eyes-toggle");
  await expect(eyes.getByTestId("eyes-photo")).toHaveAttribute("aria-checked", "true");
  const open = await img.getAttribute("src");
  await eyes.getByTestId("eyes-closed").click();
  await expect(eyes.getByTestId("eyes-closed")).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => img.getAttribute("src")).not.toBe(open);

  await page.getByRole("button", { name: "Use this" }).click();
  await page.waitForURL(`**/studio/${id}`, { timeout: 30_000 });
  await waitForStudio(page);
  for (const name of ["Fill", "Brush", "Watercolour", "Line pattern", "Stamps", "Eraser", "More"])
    await expect(page.getByRole(name === "More" ? "button" : "radio", { name })).toBeVisible();
});

test("an old link to a folk-art style opens Kamalini", async ({ page }) => {
  const id = await seedIntake(page);
  await page.goto(`/outline/${id}?style=madhubani`);
  await expect(page.getByTestId("outline-style")).toHaveText("Kamalini style by Chitrakaari");
});

test.describe("outline baselines at 360 px", () => {
  test.use({ viewport: { width: 360, height: 780 } });
  for (const persona of TEMPLATES) {
    for (const eyes of ["photo", "closed"] as const) {
      test(`${persona} × eyes ${eyes}`, async ({ page }, info) => {
        // Pixel baselines are recorded for Chromium; WebKit rasterises SVG differently.
        test.skip(info.project.name !== "pixel-7", "baselines are Chromium-only");
        // a fixed artworkId: it seeds the hand-drawn wobble
        const id = await seedIntake(page, "3a3c8e51-2b0f-4d7c-9e55-5a1f0c7d9b20");
        await page.goto(`/outline/${id}?style=kamalini&persona=${persona}`);
        const img = page.getByTestId("outline-image");
        await expect(img).toBeVisible({ timeout: 20_000 });
        await expect(page.getByRole("button", { name: "Use this" })).toBeEnabled();
        if (eyes === "closed") {
          const open = await img.getAttribute("src");
          await page.getByTestId("eyes-closed").click();
          await expect.poll(() => img.getAttribute("src")).not.toBe(open);
        }
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width).toBeLessThanOrEqual(360);
        // Compare the drawing itself at a fixed size and position (see Phase 3 notes).
        const svg = await img.evaluate(async (el) =>
          (await fetch((el as HTMLImageElement).src)).text(),
        );
        await page.setContent(
          `<body style="margin:0;background:${GROUND}"><img id="o" width="360" height="450" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"></body>`,
        );
        await expect(page.locator("#o")).toHaveScreenshot(`outline-${persona}-${eyes}.png`, {
          maxDiffPixelRatio: 0.002,
        });
      });
    }
  }
});

test("a template can be switched offline once the outline has loaded", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "service worker offline emulation is Chromium-only");
  const id = await seedIntake(page);
  await page.goto(`/outline/${id}?style=kamalini&persona=kamalini-dreaming`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const img = page.getByTestId("outline-image");
  await expect(img).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await (await caches.open("chitrakaari-kits")).keys()).some((r) =>
          /\/personas\/kamalini-lotus-pond\/[0-9a-f]{8}-default\.json$/.test(r.url),
        ),
      ),
    )
    .toBe(true);

  await context.setOffline(true);
  const before = await img.getAttribute("src");
  await page.getByTestId("persona-kamalini-lotus-pond").click();
  await expect(page.getByTestId("persona-kamalini-lotus-pond")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect.poll(() => img.getAttribute("src")).not.toBe(before);
  await expect(page.getByText("needs a connection")).toHaveCount(0);
  await context.setOffline(false);
});
