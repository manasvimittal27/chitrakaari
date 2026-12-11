import { expect, test } from "@playwright/test";

import { expectFrameStep, fillSubject, pickPhoto } from "./helpers/create-flow";
import { PORTRAIT } from "./helpers/photos";

test.describe.configure({ timeout: 180_000 });

test("after one visit, intake works offline from the service worker cache", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "service worker offline emulation is Chromium-only");

  await fillSubject(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);

  // Second visit, now controlled by the service worker: everything it loads gets cached.
  await page.getByRole("button", { name: "Start over" }).click();
  // Start over clears IndexedDB before the subject step shows; reloading earlier resumes step 3.
  await expect(page.getByLabel("Their first name")).toBeVisible();
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await fillSubject(page);
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  const cached = await page.evaluate(async () => {
    const cache = await caches.open("chitrakaari-models-v1");
    return (await cache.keys()).map((r) => new URL(r.url).pathname).sort();
  });
  expect(cached).toEqual(
    expect.arrayContaining([
      "/models/v1/face_landmarker.task",
      "/models/v1/selfie_multiclass_256x256_fp16.tflite",
      "/models/v1/wasm/vision_wasm_internal.wasm",
    ]),
  );

  // Offline: the page, the worker and the models all come from the cache.
  await context.setOffline(true);
  await page.getByRole("button", { name: "Start over" }).click();
  // Start over clears IndexedDB before the subject step shows; reloading earlier resumes step 3.
  await expect(page.getByLabel("Their first name")).toBeVisible();
  await page.reload();
  await page.getByLabel("Their first name").fill("Meera");
  await page.getByText("Friend", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  await context.setOffline(false);
});

test("intake never blocks the main thread for more than 50 ms", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the Long Tasks API is Chromium-only");
  await fillSubject(page);
  await page.evaluate(() => {
    const w = window as unknown as { __longTasks: number[] };
    w.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__longTasks.push(Math.round(e.duration));
    }).observe({ type: "longtask" });
  });
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  await page.waitForTimeout(300);
  const longTasks = await page.evaluate(
    () => (window as unknown as { __longTasks: number[] }).__longTasks,
  );
  // The Long Tasks API reports tasks over 50 ms, so any entry is a failure.
  expect(longTasks).toEqual([]);
});
