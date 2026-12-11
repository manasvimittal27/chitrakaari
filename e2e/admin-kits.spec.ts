import { expect, test } from "@playwright/test";

import { signInAsAdmin } from "./helpers/admin";

/** Admin kit editing: a draft is validated by the build rules, published, and audited. */
test.skip(!!process.env.E2E_NO_SUPABASE, "needs Supabase");
test.skip(({ browserName }) => browserName !== "chromium", "admin flow runs on Pixel 7");
test.describe.configure({ timeout: 120_000 });

test("edit a kit: refuse a broken draft, publish a good one, restore, audit", async ({
  page,
  context,
  baseURL,
}) => {
  await signInAsAdmin(context, baseURL!);
  await page.goto("/admin/kits");
  const list = page.getByTestId("content-list");
  await expect(list).toContainText("warli");
  await page.goto("/admin/kits/warli");
  await page.waitForLoadState("networkidle"); // the editor is a client component: wait for hydration
  const versions = page.getByTestId("version-list");
  await expect(versions).toContainText("published");
  const repoVersion = (await versions
    .locator("li")
    .filter({ hasText: "published" })
    .locator(".font-mono")
    .textContent())!;

  const editor = page.getByTestId("content-json");
  const original = await editor.inputValue();

  // a kit the build would refuse is refused here too
  await editor.fill(original.replace('"labelSuffix": "-inspired"', '"labelSuffix": "-style"'));
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "need fixing" })).toContainText(
    "labelSuffix",
  );

  // a valid edit becomes a draft, then the live version
  const story = JSON.parse(original).story as string;
  await editor.fill(original.replace(story, `${story} Painted with a bamboo stick.`));
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByTestId("draft-saved")).toBeVisible({ timeout: 30_000 });
  const draft = (await page.getByTestId("draft-saved").textContent())!.match(/[0-9a-f]{8}/)![0];
  const draftRow = versions.locator("li").filter({ hasText: draft });
  await expect(draftRow).toContainText("draft");
  await draftRow.getByRole("button", { name: "Publish" }).click();
  await expect(draftRow).toContainText("published");

  // put the repo version back
  const repoRow = versions.locator("li").filter({ hasText: repoVersion });
  await repoRow.getByRole("button", { name: "Publish" }).click();
  await expect(repoRow).toContainText("published");

  // hiding a style removes it from the picker; showing it brings it back
  await page.goto("/admin/kits");
  const row = page.getByTestId("content-list").locator("li").filter({ hasText: "warli ·" });
  await row.getByRole("button", { name: "Hide" }).click();
  await expect(row).toContainText("Hidden");
  await page.goto("/create/00000000-0000-4000-8000-000000000001/style");
  await expect(page.getByTestId("style-madhubani")).toBeVisible();
  await expect(page.getByTestId("style-warli")).toHaveCount(0);
  await page.goto("/admin/kits");
  await row.getByRole("button", { name: "Show to people" }).click();
  await expect(row).toContainText("Active");
  await page.goto("/create/00000000-0000-4000-8000-000000000001/style");
  await expect(page.getByTestId("style-warli")).toBeVisible();

  await page.goto("/admin/audit");
  const audit = page.getByTestId("audit-list");
  await expect(audit).toContainText(`kit.save_draft · kit:warli`);
  await expect(audit).toContainText(`kit.publish · kit:warli {"version":"${draft}"}`);
  await expect(audit).toContainText("kit.deactivate · kit:warli");
});

test("admin content pages are hidden from everyone else", async ({ page }) => {
  // Streamed pages can answer 200; what matters is that only the not-found page renders.
  for (const p of ["/admin", "/admin/kits", "/admin/personas/raja-rani", "/admin/audit"]) {
    await page.goto(p);
    await expect(page.getByRole("heading", { name: "Page not found" }), p).toBeVisible();
    await expect(page.getByTestId("content-list")).toHaveCount(0);
  }
  const res = await page.request.post("/api/admin/content", {
    multipart: { kind: "kit", slug: "warli", json: "{}" },
  });
  expect(res.status()).toBe(403);
});
