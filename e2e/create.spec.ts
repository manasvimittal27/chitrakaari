import { expect, test } from "@playwright/test";

import { expectFrameStep, fillSubject, INTAKE_TIMEOUT, pickPhoto } from "./helpers/create-flow";
import { makeVariant, PORTRAIT } from "./helpers/photos";

test.describe.configure({ timeout: 180_000 });

test("full flow: name, photo, frame, consent, style picker", async ({ page }) => {
  await fillSubject(page);
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  await expect(page.getByRole("img", { name: /Photo of Asha/ })).toBeVisible();

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Consent is required: the button stays disabled until both boxes are ticked.
  const submit = page.getByRole("button", { name: "Continue to styles" });
  await expect(page.getByText("Your photo stays on your phone.")).toBeVisible();
  await expect(submit).toBeDisabled();
  await page.getByLabel("I have this person's permission to use their photo").check();
  await expect(submit).toBeDisabled();
  await page.getByLabel("I am 18 or older").check();
  await expect(submit).toBeEnabled();
  await submit.click();

  await expect(page).toHaveURL(/\/create\/[0-9a-f-]{36}\/style$/);
  await expect(page.getByRole("heading", { name: "Pick a style" })).toBeVisible();
});

test("reload mid-flow restores the step, name and photo from IndexedDB", async ({ page }) => {
  await fillSubject(page, "Ravi", "Sibling");
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);

  await page.reload();
  await expectFrameStep(page);
  await expect(page.getByRole("img", { name: /Photo of Ravi/ })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("I am 18 or older").check();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Before we begin" })).toBeVisible();
  await expect(page.getByLabel("I am 18 or older")).toBeChecked();
  await expect(page.getByLabel(/permission to use their photo/)).not.toBeChecked();
});

test("start over, then reload, begins a fresh creation", async ({ page }) => {
  await fillSubject(page, "Ravi", "Sibling");
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  await page.getByRole("button", { name: "Start over" }).click();
  // Start over clears IndexedDB before it shows the first step; reload only once that is done.
  await expect(page.getByLabel("Their first name")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Their first name")).toHaveValue("");
});

for (const [variant, title] of [
  ["two_faces", "We see more than one face"],
  ["no_face", "We couldn't find a face"],
  ["blurry", "This photo is a little blurry"],
  ["dark", "This photo is too dark"],
] as const) {
  test(`rejects a ${variant.replace("_", " ")} photo with a friendly fix`, async ({ page }) => {
    const file = await makeVariant(page, variant);
    await fillSubject(page);
    await pickPhoto(page, file);
    const alert = page.getByTestId("intake-rejected");
    await expect(alert).toBeVisible({ timeout: INTAKE_TIMEOUT });
    await expect(alert.getByRole("heading")).toHaveText(title);
    await expect(page.getByRole("button", { name: "Try another photo" })).toBeVisible();
  });
}

test("rejects files that are not images", async ({ page }) => {
  await fillSubject(page);
  await pickPhoto(page, {
    name: "notes.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("hello"),
  });
  await expect(page.getByTestId("intake-rejected")).toContainText("We couldn't open this file", {
    timeout: INTAKE_TIMEOUT,
  });
});

test("the on-page fallback (for engines without WebGL in workers) completes intake", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("rekha:intake", "page"));
  await fillSubject(page);
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  await expect(page.getByRole("img", { name: /Photo of Asha/ })).toBeVisible();
});
