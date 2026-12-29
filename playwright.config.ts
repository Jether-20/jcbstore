import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  // Auth flows hash passwords (scrypt) on the dev server and talk to a remote Neon database; with
  // parallel workers a single step can take longer than the 5 s default.
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    // Of the attempt that failed: a flaky test passes on retry, so the retry's trace shows nothing.
    trace: "retain-on-first-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
