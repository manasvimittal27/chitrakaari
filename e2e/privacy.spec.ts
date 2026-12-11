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
 * consent and the draft Server Action) is inspected. Any body over 16 KB, or containing image
 * signatures or long base64 runs, fails the test.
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
  await page.getByLabel(/permission to use their photo/).check();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: "Continue to styles" }).click();
  await expect(page.getByRole("heading", { name: "Pick a style" })).toBeVisible();

  // The flow really did talk to the server (the draft action), so the check is meaningful.
  const posts = seen.filter((r) => r.method !== "GET");
  expect(posts.length).toBeGreaterThan(0);
  expect(posts.every((r) => r.bytes < 2048)).toBe(true);
  expect(problems).toEqual([]);
});

test("the draft Server Action refuses a body over 16 KB", async ({ page }) => {
  await fillSubject(page);
  // Capture the real action id and headers from a genuine submit attempt...
  let action: { url: string; headers: Record<string, string> } | null = null;
  // Observe rather than route: WebKit does not always pass Server Action fetches through page.route.
  page.on("request", (req) => {
    if (req.method() !== "POST" || !new URL(req.url()).pathname.startsWith("/create")) return;
    void req.allHeaders().then((headers) => {
      if (headers["next-action"]) action = { url: req.url(), headers };
    });
  });
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/permission to use their photo/).check();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: "Continue to styles" }).click();
  await expect(page.getByRole("heading", { name: "Pick a style" })).toBeVisible();
  await expect.poll(() => action).not.toBeNull();

  // ...then replay it with a 40 KB payload smuggling a fake image.
  const { url, headers } = action!;
  const res = await page.request.post(url, {
    headers: { "next-action": headers["next-action"]!, "content-type": "text/plain;charset=UTF-8" },
    data: JSON.stringify([{ image: `data:image/jpeg;base64,/9j/${"A".repeat(40_000)}` }]),
    failOnStatusCode: false,
  });
  expect(res.status()).toBeGreaterThanOrEqual(400);
});
