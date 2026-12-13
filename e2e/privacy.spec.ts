import { readFileSync } from "node:fs";

import { expect, type Request, test } from "@playwright/test";

import { expectFrameStep, fillSubject, pickPhoto } from "./helpers/create-flow";
import { PORTRAIT } from "./helpers/photos";

test.describe.configure({ timeout: 180_000 });

const LIMIT = 16 * 1024;

const SIGNATURES: [string, (b: Buffer) => boolean][] = [
  ["JPEG", (b) => b.includes(Buffer.from([0xff, 0xd8, 0xff]))],
  ["PNG", (b) => b.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["WebP", (b) => /RIFF[\s\S]{4}WEBP/.test(b.toString("latin1"))],
  ["HEIC", (b) => /ftyp(heic|heix|mif1|msf1|hevc)/.test(b.toString("latin1"))],
  ["data URL", (b) => /data:image\//i.test(b.toString("latin1"))],
  ["base64 JPEG", (b) => b.toString("latin1").includes("/9j/")],
  ["base64 PNG", (b) => b.toString("latin1").includes("iVBORw0KGgo")],
  // Any long base64 run (an encoded image or mask would need thousands of characters).
  ["long base64", (b) => /[A-Za-z0-9+/=_-]{2000,}/.test(b.toString("latin1"))],
];

/**
 * Zero image bytes reach the server: every request made during the whole flow (intake, framing,
 * consent, the outline) is inspected. Any body over 16 KB, or containing image signatures or long
 * base64 runs, fails the test. Since the Kamalini slice nothing is sent at all before Send.
 * (e2e/kamalini.spec.ts runs the same check over outline, studio and finish.)
 */
test("no request during intake carries image data or exceeds 16 KB", async ({ page }) => {
  const seen: { method: string; url: string; bytes: number }[] = [];
  const problems: string[] = [];

  const inspect = (req: Request) => {
    const url = req.url();
    if (url.startsWith("blob:") || url.startsWith("data:")) return; // local only, never sent
    const body = req.postDataBuffer() ?? Buffer.alloc(0);
    seen.push({ method: req.method(), url, bytes: body.length });
    if (body.length > LIMIT) problems.push(`${req.method()} ${url}: body ${body.length} bytes`);
    for (const [name, test] of SIGNATURES) {
      if (body.length && test(body)) problems.push(`${req.method()} ${url}: contains ${name}`);
    }
    if (url.length > 2048)
      problems.push(`very long URL (${url.length} chars): ${url.slice(0, 80)}`);
  };
  page.context().on("request", inspect);

  await fillSubject(page);
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/I have this person's permission/).check();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: "Draw my outline" }).click();
  await expect(page.getByTestId("outline-image")).toBeVisible({ timeout: 30_000 });

  // The pages and models did load over the network, so the check is meaningful...
  expect(seen.length).toBeGreaterThan(0);
  // ...and nothing was sent: the consent and the photo's numbers stay on the phone until Send.
  expect(seen.filter((r) => r.method !== "GET" && r.method !== "HEAD")).toEqual([]);
  expect(problems).toEqual([]);
});

/**
 * The draft Server Action now runs only when a painting is sent, so its id is read from the build's
 * server manifest instead of a live submit. Skipped against a deployed preview (no local build).
 */
test("the draft Server Action refuses a body over 16 KB", async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL, "needs the local build's server manifest");
  const manifest = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  ) as { node: Record<string, { workers: Record<string, unknown>; exportedName: string }> };
  const entry = Object.entries(manifest.node).find(
    ([, v]) => v.exportedName === "createArtworkDraft",
  );
  expect(entry, "createArtworkDraft is in the server manifest").toBeDefined();
  const [id, info] = entry!;
  const worker = Object.keys(info.workers)[0]!; // e.g. app/(app)/finish/[artworkId]/page
  const path = worker
    .replace(/^app/, "")
    .replace(/\/page$/, "")
    .replace(/\/\([^)]+\)/g, "")
    .replace(/\[[^\]]+\]/g, "00000000-0000-4000-8000-000000000001");
  await page.goto("/");
  // A 40 KB payload smuggling a fake image.
  const res = await page.request.post(path, {
    headers: { "next-action": id, "content-type": "text/plain;charset=UTF-8" },
    data: JSON.stringify([{ image: `data:image/jpeg;base64,/9j/${"A".repeat(40_000)}` }]),
    failOnStatusCode: false,
  });
  expect(res.status()).toBeGreaterThanOrEqual(400);
});
