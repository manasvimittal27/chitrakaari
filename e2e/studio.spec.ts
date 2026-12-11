import { expect, type Locator, type Page, type Request, test } from "@playwright/test";

import { dragArt, seedIntake, storedLog, tapArt, waitForStudio } from "./helpers/rekha-fixture";

test.describe.configure({ timeout: 240_000 });

/** Shapes in the fixture portrait, in artwork pixels: hair, face, clothes, collar, background. */
const SPOTS: [number, number][] = [
  [1024, 300],
  [1024, 1100],
  [1024, 2300],
  [820, 1950],
  [150, 150],
];
const COLOURS = ["Kohl Black", "Warm Skin", "Peacock Blue", "Silver", "Haldi Yellow"];

async function pickColour(page: Page, name: string) {
  await page.getByTestId("open-supplies").click();
  await page.getByRole("button", { name, exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("supplies-sheet")).toHaveCount(0);
}

/** Text once it has stopped changing (the progress label trails the paint worker). */
async function stableText(locator: Locator) {
  let last = await locator.textContent();
  await expect
    .poll(
      async () => {
        await locator.page().waitForTimeout(400);
        const now = await locator.textContent();
        const same = now === last;
        last = now;
        return same;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  return last;
}

async function waitForCursor(page: Page, id: string, cursor: number) {
  await expect
    .poll(async () => (await storedLog(page, id))?.cursor, { timeout: 10_000 })
    .toBe(cursor);
}

test("outline, paint, undo, reload and finish", async ({ page }) => {
  const id = await seedIntake(page);
  await page.goto(`/outline/${id}`);
  await expect(page.getByTestId("outline-image")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("slider-likeness").fill("1.3");
  await page.getByTestId("slider-detail").fill("0.5");
  await expect(page.getByTestId("outline-image")).toBeVisible();
  await page.getByRole("button", { name: "Use this" }).click();
  await page.waitForURL(`**/studio/${id}`, { timeout: 30_000 });
  await waitForStudio(page);
  await expect(page.getByTestId("progress")).toHaveText("0% painted");

  for (let i = 0; i < SPOTS.length; i++) {
    await pickColour(page, COLOURS[i]!);
    await tapArt(page, ...SPOTS[i]!);
    await waitForCursor(page, id, i + 1);
  }
  await expect(page.getByTestId("progress")).not.toHaveText("0% painted");

  await page.getByTestId("tool-brush").click();
  await pickColour(page, "Sindoor Red");
  await dragArt(page, [700, 1000], [1300, 1000]);
  await waitForCursor(page, id, 6);

  await page.getByTestId("undo").click();
  await page.getByTestId("undo").click();
  await waitForCursor(page, id, 4);
  const beforeReload = await page.getByTestId("progress").textContent();

  await page.reload();
  await waitForStudio(page);
  await expect(page.getByTestId("progress")).toHaveText(beforeReload!);
  await expect(page.getByTestId("redo")).toBeEnabled();
  expect(await storedLog(page, id)).toEqual({ cursor: 4, cmds: 6 });

  await page.getByTestId("redo").click();
  await waitForCursor(page, id, 5);

  await page.getByTestId("finish").click();
  await page.getByTestId("sign-name").fill("Mishu");
  await page.getByTestId("sign-confirm").click();
  // Needs Supabase (storage + auth); CI runs a local stack.
  test.skip(!!process.env.E2E_NO_SUPABASE, "finish needs Supabase");
  await page.waitForURL(`**/send/${id}`, { timeout: 30_000 });
});

test("closing the tab mid-painting loses nothing", async ({ page, context }) => {
  const id = await seedIntake(page);
  await page.goto(`/outline/${id}`);
  await expect(page.getByTestId("outline-image")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Use this" }).click();
  await waitForStudio(page);
  await tapArt(page, ...SPOTS[1]!);
  await tapArt(page, ...SPOTS[2]!);
  // IndexedDB is written per command: once it has both, close at once (no Storage flush yet).
  await waitForCursor(page, id, 2);
  const painted = await stableText(page.getByTestId("progress"));
  await page.close({ runBeforeUnload: true });

  const again = await context.newPage();
  await again.goto(`/studio/${id}`);
  await waitForStudio(again);
  await expect(again.getByTestId("progress")).toHaveText(painted!);
  expect((await storedLog(again, id))?.cursor).toBe(2);
});

test("drawing and painting make no network requests; uploads carry only outline and painting files", async ({
  page,
}) => {
  const id = await seedIntake(page);
  const requests: Request[] = [];
  page.context().on("request", (r) => {
    if (!r.url().startsWith("blob:") && !r.url().startsWith("data:")) requests.push(r);
  });

  await page.goto(`/outline/${id}`);
  await expect(page.getByTestId("outline-image")).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState("networkidle");
  const quiet = requests.length;
  await page.getByTestId("slider-likeness").fill("1.45");
  await page.getByTestId("slider-detail").fill("0.6");
  await page.waitForTimeout(1500);
  await page.getByTestId("slider-likeness").fill("1.0");
  await page.waitForTimeout(500);
  expect(requests.slice(quiet).map((r) => r.url())).toEqual([]);

  await page.getByRole("button", { name: "Use this" }).click();
  await waitForStudio(page);
  await page.waitForLoadState("networkidle");
  const studioStart = requests.length;
  await tapArt(page, ...SPOTS[1]!);
  await page.getByTestId("tool-brush").click();
  await dragArt(page, [700, 1000], [1300, 1000]);
  await page.waitForTimeout(300);
  // Painting itself is local. The only traffic allowed later is the debounced autosave and the
  // studio finishing an outline upload that did not complete on the outline page. That retry
  // always runs here: the seeded artwork has no server row, so logging the outline run fails.
  const painting = requests
    .slice(studioStart)
    .filter(
      (r) =>
        !/strokes\.json\.gz|\/rest\/v1\/artworks|\/storage\/v1\/object\/outlines\/|\/rest\/v1\/(art_styles|outline_runs)|\/auth\/v1\/user/.test(
          r.url(),
        ),
    );
  expect(painting.map((r) => r.url())).toEqual([]);

  const uploads = requests
    .filter((r) => r.method() !== "GET" && r.url().includes("/storage/v1/object/"))
    .map((r) => r.url().split("/").pop());
  for (const name of uploads) {
    expect([
      "outline.svg",
      "outline.png",
      "regions.png",
      "regions.json",
      "strokes.json.gz",
    ]).toContain(name);
  }
  for (const r of requests) {
    if (r.url().includes("/storage/v1/object/")) continue;
    const body = r.postDataBuffer();
    expect(body?.length ?? 0, `${r.method()} ${r.url()}`).toBeLessThan(16 * 1024);
  }
});

test("admin pages are hidden from everyone else", async ({ page }) => {
  // The check runs inside a streamed Suspense boundary, so the status can be 200; the content is
  // the not-found page and nothing of the tool.
  await page.goto("/admin/likeness");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByText("Likeness study")).toHaveCount(0);
});

test("an unknown likeness link shows a friendly message", async ({ page }) => {
  await page.goto("/likeness/t/not-a-real-token-but-long-enough");
  // "not valid" with Supabase running; "went wrong" when it cannot be reached.
  await expect(page.getByText(/link is not valid|Something went wrong/)).toBeVisible({
    timeout: 15_000,
  });
});
