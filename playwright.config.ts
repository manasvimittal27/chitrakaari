import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3000);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
// Optional: run Chromium tests with an installed Chrome (`PW_CHROMIUM_CHANNEL=chrome`).
const chromiumChannel = process.env.PW_CHROMIUM_CHANNEL;
// Optional: a preinstalled Chromium binary (sandboxes without `playwright install`).
const chromiumPath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    {
      name: "pixel-7",
      use: {
        ...devices["Pixel 7"],
        ...(chromiumChannel ? { channel: chromiumChannel } : {}),
        ...(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {}),
      },
    },
    { name: "iphone-14", use: { ...devices["iPhone 14"] } },
  ],
  // Against a deployed preview (E2E_BASE_URL) no local server is started.
  // Plus a fake Razorpay API on :4010 (gift.spec); the real Razorpay is never called in tests.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: `pnpm start -p ${PORT}`,
          url: `${baseURL}/api/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
        {
          command: "node e2e/helpers/fake-razorpay.mjs",
          url: "http://127.0.0.1:4010/__test/health",
          reuseExistingServer: !process.env.CI,
          env: { APP_URL: baseURL },
          timeout: 30_000,
        },
      ],
});
