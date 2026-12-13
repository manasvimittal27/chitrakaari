import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { expectFrameStep, fillSubject, pickPhoto } from "./create-flow";
import { PORTRAIT } from "./photos";

/**
 * Puts a finished Phase 1 intake (landmarks, mask and crop from tests/fixtures, plus the
 * public-domain fixture photo) straight into IndexedDB, so outline and studio tests do not
 * depend on running the vision models.
 */
const fixture = JSON.parse(
  readFileSync(path.join(__dirname, "../../tests/fixtures/portrait-intake.json"), "utf8"),
) as {
  landmarks: number[];
  mask: number[];
  width: number;
  height: number;
  maskSize: { width: number; height: number };
  crop: { x: number; y: number; w: number; h: number };
};
const photo = [...readFileSync(path.join(__dirname, "../fixtures/portrait.jpg"))];

/**
 * Fast path: write the fixture intake straight into IndexedDB. If the browser refuses that write
 * (Playwright's WebKit rejects it), fall back to the real /create flow, which reaches the same
 * state the way a person does.
 */
export async function seedIntake(page: Page, fixedId?: string): Promise<string> {
  try {
    return await seedIntakeDirect(page, fixedId);
  } catch (err) {
    console.log(
      `[${test.info().project.name}] direct intake seed failed (${String(err)}); using /create`,
    );
    return seedIntakeViaCreate(page);
  }
}

async function seedIntakeViaCreate(page: Page): Promise<string> {
  await fillSubject(page);
  await pickPhoto(page, PORTRAIT);
  await expectFrameStep(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/I have this person's permission/).check();
  await page.getByLabel("I am 18 or older").check();
  await page.getByRole("button", { name: "Draw my outline" }).click();
  await expect(page).toHaveURL(/\/outline\/[0-9a-f-]{36}/, { timeout: 30_000 });
  return page.url().split("/outline/")[1]!.split(/[/?]/)[0]!;
}

/** `fixedId` pins the artworkId, which seeds the hand-drawn wobble (visual baselines). */
async function seedIntakeDirect(page: Page, fixedId?: string): Promise<string> {
  await page.goto("/offline.html");
  return page.evaluate(
    ({ f, photo, fixedId }) =>
      new Promise<string>((resolve, reject) => {
        const fail = (where: string, e: unknown) =>
          reject(
            new Error(
              `${where}: ${e instanceof DOMException ? `${e.name} ${e.message}` : String(e)}`,
            ),
          );
        const artworkId = fixedId || crypto.randomUUID();
        const req = indexedDB.open("chitrakaari-intake", 1);
        req.onupgradeneeded = () => {
          req.result
            .createObjectStore("intakes", { keyPath: "artworkId" })
            .createIndex("updatedAt", "updatedAt");
          req.result.createObjectStore("meta");
        };
        req.onerror = () => fail("open", req.error);
        req.onsuccess = () => {
          try {
            write();
          } catch (e) {
            fail("put", e);
          }
        };
        const write = () => {
          const now = Date.now();
          const t = req.result.transaction(["intakes", "meta"], "readwrite");
          t.objectStore("intakes").put({
            artworkId,
            createdAt: now,
            updatedAt: now,
            step: "submitted",
            subject: { name: "Asha", relationship: "parent" },
            analysis: {
              // Bytes, not a Blob: WebKit refuses Blobs in IndexedDB (see intake/store.ts).
              image: { bytes: new Uint8Array(photo).buffer, type: "image/jpeg" },
              width: f.width,
              height: f.height,
              faceBox: { x: 0.29, y: 0.18, w: 0.42, h: 0.5 },
              pose: { yaw: 0, pitch: 0, roll: 0 },
              landmarks: new Float32Array(f.landmarks),
              mask: new Uint8Array(f.mask),
              maskSize: f.maskSize,
              // Plausible scores: the gift flow sends these (numbers only) in the artwork draft.
              quality: {
                faceCount: 1,
                faceWidth: 0.42,
                yaw: 0,
                pitch: 0,
                roll: 0,
                sharpness: 320,
                brightness: 128,
                bodySkinShare: 0.02,
              },
              suggestedCrop: f.crop,
              delegate: "CPU",
              ms: 0,
            },
            crop: f.crop,
            consent: { permission: true, adult: true },
            submitted: true,
          });
          t.objectStore("meta").put(artworkId, "current");
          t.oncomplete = () => resolve(artworkId);
          t.onerror = (ev) => fail("write", (ev.target as IDBRequest | null)?.error ?? t.error);
          t.onabort = () => fail("abort", t.error);
        };
      }),
    { f: fixture, photo, fixedId: fixedId ?? null },
  );
}

export async function waitForStudio(page: Page) {
  await expect(page.getByTestId("stage")).toHaveAttribute("aria-busy", "false", {
    timeout: 30_000,
  });
}

/** Tap a point given in artwork pixels (2048 x 2560). */
export async function tapArt(page: Page, x: number, y: number) {
  const box = await page.getByTestId("stage").boundingBox();
  if (!box) throw new Error("no stage");
  await page.mouse.click(box.x + (x / 2048) * box.width, box.y + (y / 2560) * box.height);
}

export async function dragArt(
  page: Page,
  from: [number, number],
  to: [number, number],
  steps = 25,
) {
  const box = await page.getByTestId("stage").boundingBox();
  if (!box) throw new Error("no stage");
  const at = ([x, y]: [number, number]) =>
    [box.x + (x / 2048) * box.width, box.y + (y / 2560) * box.height] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    await page.mouse.move(
      ...at([
        from[0] + (to[0] - from[0]) * k,
        from[1] + (to[1] - from[1]) * k + Math.sin(k * 6) * 40,
      ]),
    );
  }
  await page.mouse.up();
}

/** Applied command count and total commands from the studio's IndexedDB log. */
export async function storedLog(page: Page, artworkId: string) {
  return page.evaluate(
    (id) =>
      new Promise<{ cursor: number; cmds: number } | null>((resolve) => {
        const req = indexedDB.open("chitrakaari-studio", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("logs", { keyPath: "artworkId" });
        req.onsuccess = () => {
          const g = req.result.transaction("logs").objectStore("logs").get(id);
          g.onsuccess = () => {
            const rec = g.result as { json: string } | undefined;
            if (!rec) return resolve(null);
            const log = JSON.parse(rec.json) as { cursor: number; cmds: unknown[] };
            resolve({ cursor: log.cursor, cmds: log.cmds.length });
          };
        };
      }),
    artworkId,
  );
}
