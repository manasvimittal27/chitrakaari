import { expect, type Page, test } from "@playwright/test";

/** Models download and compile on first use; CPU-only CI runners can be slow. */
export const INTAKE_TIMEOUT = 90_000;

export async function fillSubject(page: Page, name = "Asha", relationship = "Parent") {
  // Surface intake diagnostics (error strings only, never image data) in the test output.
  page.on("console", (msg) => {
    if (msg.text().includes("[rekha]")) console.log(`[${test.info().project.name}] ${msg.text()}`);
  });
  await page.goto("/create");
  await page.getByLabel("Their first name").fill(name);
  await page.getByText(relationship, { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Add a photo" })).toBeVisible();
}

export async function pickPhoto(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
) {
  await page.getByTestId("gallery-input").setInputFiles(file);
}

export async function expectFrameStep(page: Page) {
  const frame = page.getByRole("heading", { name: "Frame the face" });
  const rejected = page.getByTestId("intake-rejected");
  await expect(frame.or(rejected)).toBeVisible({ timeout: INTAKE_TIMEOUT });
  // If intake rejected the photo, fail with the message the person would have seen.
  await expect(rejected).toHaveCount(0);
  await expect(frame).toBeVisible();
}
