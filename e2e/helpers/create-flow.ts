import { expect, type Page } from "@playwright/test";

/** Models download and compile on first use; CPU-only CI runners can be slow. */
export const INTAKE_TIMEOUT = 90_000;

export async function fillSubject(page: Page, name = "Asha", relationship = "Parent") {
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
  await expect(page.getByRole("heading", { name: "Frame the face" })).toBeVisible({
    timeout: INTAKE_TIMEOUT,
  });
}
