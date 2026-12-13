import { readFileSync } from "node:fs";

import { expect, type Locator, type Page, type Request, test } from "@playwright/test";

import { dragArt, seedIntake, storedLog, tapArt, waitForStudio } from "./helpers/rekha-fixture";

/**
 * Kamalini end to end on the phone: fixture photo → outline (Lotus pond) → fill 5 regions with
 * suggested colours → brush → stamp → undo ×2 → reload restores → finish → time-lapse → download.
 * Every request of the whole flow is inspected: nothing image-shaped (or anything at all, apart
 * from page and asset GETs) may be sent.
 */
test.describe.configure({ timeout: 240_000 });

/** Shapes of the Lotus pond template with the fixture face, in artwork pixels. */
const SPOTS: Record<string, [number, number]> = {
  face: [1021, 800],
  hair: [1710, 1612],
  saree: [868, 1834],
  background: [162, 162],
  lotus: [299, 2099],
};

const IMAGE_SIGNS: [string, (b: Buffer) => boolean][] = [
  ["JPEG", (b) => b.includes(Buffer.from([0xff, 0xd8, 0xff]))],
  ["PNG", (b) => b.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["WebP", (b) => /RIFF[\s\S]{4}WEBP/.test(b.toString("latin1"))],
  ["data URL", (b) => /data:image\//i.test(b.toString("latin1"))],
  ["long base64", (b) => /[A-Za-z0-9+/=_-]{2000,}/.test(b.toString("latin1"))],
];

function watchRequests(page: Page) {
  const sent: string[] = [];
  const all: Request[] = [];
  page.context().on("request", (r) => {
    const url = r.url();
    if (url.startsWith("blob:") || url.startsWith("data:")) return;
    all.push(r);
    const body = r.postDataBuffer();
    if (r.method() !== "GET" && r.method() !== "HEAD") sent.push(`${r.method()} ${url}`);
    if (body?.length)
      for (const [name, test] of IMAGE_SIGNS)
        if (test(body)) sent.push(`${r.method()} ${url}: contains ${name}`);
  });
  return { sent, all };
}

async function waitForCursor(page: Page, id: string, cursor: number) {
  await expect
    .poll(async () => (await storedLog(page, id))?.cursor, { timeout: 10_000 })
    .toBe(cursor);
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

async function openLotusPond(page: Page, id: string) {
  await page.goto(`/outline/${id}?style=kamalini&persona=kamalini-lotus-pond&debug=1`);
  await expect(page.getByTestId("outline-image")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Use this" })).toBeEnabled();
}

function pngSize(buf: Buffer) {
  expect(buf.subarray(1, 4).toString("latin1")).toBe("PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test("outline, fill from suggestions, brush, stamp, undo, reload, finish, download", async ({
  page,
}) => {
  const net = watchRequests(page);
  const id = await seedIntake(page);
  await openLotusPond(page, id);
  const debug = await page.getByTestId("outline-debug").textContent();
  const first = Number(/first (\d+) ms/.exec(debug ?? "")?.[1]);
  console.log(`[${test.info().project.name}] outline first render: ${first} ms (${debug})`);
  await page.getByTestId("slider-likeness").fill("1.3");
  await page.getByRole("button", { name: "Use this" }).click();
  await page.waitForURL(`**/studio/${id}`, { timeout: 30_000 });
  await waitForStudio(page);
  await expect(page.getByTestId("progress")).toHaveText("0% painted");
  await expect(page.getByTestId("save-status")).toHaveText("Saved on this phone");

  // Fill five regions, each with its first suggested colour (a tap fills with the current
  // colour; the chip then repaints only that region).
  let cursor = 0;
  for (const spot of Object.values(SPOTS)) {
    await tapArt(page, ...spot);
    await waitForCursor(page, id, ++cursor);
    const chip = page.getByTestId("suggestion-0");
    await expect(chip).toBeVisible();
    await chip.click();
    await waitForCursor(page, id, ++cursor);
  }
  await expect(page.getByTestId("progress")).not.toHaveText("0% painted");

  await page.getByTestId("tool-brush").click();
  await dragArt(page, [700, 1900], [1100, 1900]);
  await waitForCursor(page, id, ++cursor);

  await page.getByTestId("tool-stamp").click();
  await tapArt(page, 400, 500);
  await waitForCursor(page, id, ++cursor);

  await page.getByTestId("undo").click();
  await page.getByTestId("undo").click();
  cursor -= 2;
  await waitForCursor(page, id, cursor);
  const beforeReload = await stableText(page.getByTestId("progress"));

  await page.reload();
  await waitForStudio(page);
  await expect(page.getByTestId("progress")).toHaveText(beforeReload!);
  await expect(page.getByTestId("redo")).toBeEnabled();
  expect(await storedLog(page, id)).toEqual({ cursor, cmds: cursor + 2 });
  await page.getByTestId("redo").click();
  await waitForCursor(page, id, ++cursor);

  await page.getByTestId("finish").click();
  await page.getByTestId("sign-name").fill("Mishu");
  await page.getByTestId("sign-confirm").click();
  await page.waitForURL(`**/finish/${id}`, { timeout: 60_000 });
  await expect(page.getByTestId("final-painting")).toBeVisible();
  await expect(page.getByTestId("finish-style")).toHaveText("Kamalini style by Chitrakaari");

  await page.getByTestId("watch-replay").click();
  await expect(page.getByTestId("replay")).toBeVisible();
  await page.getByRole("button", { name: "Skip to the painting" }).click();
  await expect(page.getByTestId("final-painting")).toBeVisible({ timeout: 15_000 });

  console.log(`[${test.info().project.name}] finish page reached`);
  const downloading = page.waitForEvent("download", { timeout: 20_000 });
  await page.getByTestId("download").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("kamalini-painted-by-mishu.png");
  const file = readFileSync((await download.path())!);
  expect(pngSize(file)).toEqual({ width: 2048, height: 2560 });

  if (process.env.NEXT_PUBLIC_GIFTING_ENABLED !== "true") {
    await expect(page.getByTestId("send-gift")).toContainText("Coming soon");
    await page.getByTestId("send-gift").click();
    await expect(page.getByText("Sending as a gift is coming soon.")).toBeVisible();
  }

  // Zero image bytes, and nothing at all sent, over the whole flow.
  expect(net.sent).toEqual([]);
});

test("closing the tab mid-painting loses nothing", async ({ page, context }) => {
  const id = await seedIntake(page);
  await openLotusPond(page, id);
  await page.getByRole("button", { name: "Use this" }).click();
  await waitForStudio(page);
  await tapArt(page, ...SPOTS.face!);
  await tapArt(page, ...SPOTS.saree!);
  // IndexedDB is written per command: once it has both, close at once.
  await waitForCursor(page, id, 2);
  const painted = await stableText(page.getByTestId("progress"));
  await page.close({ runBeforeUnload: true });

  const again = await context.newPage();
  await again.goto(`/studio/${id}`);
  await waitForStudio(again);
  await expect(again.getByTestId("progress")).toHaveText(painted!);
  expect((await storedLog(again, id))?.cursor).toBe(2);
});

test("drawing and painting make no network requests", async ({ page }) => {
  const id = await seedIntake(page);
  const net = watchRequests(page);
  await openLotusPond(page, id);
  await page.waitForLoadState("networkidle");
  const quiet = net.all.length;
  await page.getByTestId("slider-likeness").fill("1.45");
  await page.getByTestId("eyes-closed").click();
  await page.waitForTimeout(1500);
  await page.getByTestId("slider-likeness").fill("1.0");
  await page.waitForTimeout(500);
  expect(net.all.slice(quiet).map((r) => r.url())).toEqual([]);

  await page.getByRole("button", { name: "Use this" }).click();
  await waitForStudio(page);
  await page.waitForLoadState("networkidle");
  const studioStart = net.all.length;
  await tapArt(page, ...SPOTS.face!);
  await page.getByTestId("suggestion-0").click();
  await page.getByTestId("tool-wash").click();
  await dragArt(page, [700, 1900], [1300, 1900]);
  await page.getByTestId("tool-hatch").click();
  await dragArt(page, [300, 400], [900, 500]);
  await page.waitForTimeout(500);
  expect(net.all.slice(studioStart).map((r) => r.url())).toEqual([]);
  expect(net.sent).toEqual([]);
});

test("the studio fits 360 px and More holds the finer tools", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const id = await seedIntake(page);
  await openLotusPond(page, id);
  await page.getByRole("button", { name: "Use this" }).click();
  await waitForStudio(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByTestId("open-more").click();
  const more = page.getByTestId("more-sheet");
  await expect(more.getByTestId("brush-pencil")).toBeVisible();
  await expect(more.getByTestId("gold-toggle")).toBeVisible();
  await expect(more.getByTestId("tool-eyedropper")).toBeVisible();
  await more.getByTestId("brush-pencil").click();
  await expect(more).toHaveCount(0);
  await expect(page.getByTestId("open-more")).toHaveClass(/bg-foreground/);
  // the colour drawer names the Kamalini palette
  await page.getByTestId("open-supplies").click();
  const sheet = page.getByTestId("supplies-sheet");
  for (const name of [
    "Cream",
    "Ink black",
    "Terracotta",
    "Ochre",
    "Sage",
    "Deep leaf",
    "Blush",
    "Gold",
  ])
    await expect(sheet.getByRole("button", { name, exact: true })).toBeVisible();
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
