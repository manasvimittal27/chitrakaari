import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3000);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
// Optional: run Chromium tests with an installed Chrome (`PW_CHROMIUM_CHANNEL=chrome`).
const chromiumChannel = process.env.PW_CHROMIUM_CHANNEL;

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
      use: { ...devices["Pixel 7"], ...(chromiumChannel ? { channel: chromiumChannel } : {}) },
    },
    { name: "iphone-14", use: { ...devices["iPhone 14"] } },
  ],
  // Against a deployed preview (E2E_BASE_URL) no local server is started.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm start -p ${PORT}`,
        url: `${baseURL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
