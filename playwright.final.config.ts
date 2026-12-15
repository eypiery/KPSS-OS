import { defineConfig, devices } from "@playwright/test";

const BASE_URL =
  process.env.PLAYWRIGHT_FINAL_BASE_URL ??
  process.env.PLAYWRIGHT_BASE_URL ??
  "http://127.0.0.1:43100";

/**
 * D-FP-2 — Final Phase Playwright configuration.
 * Isolated from frozen `playwright.config.ts` and `e2e/*.spec.ts`.
 * - Width projects (`w375`, `w430`, `w768`, `w1440`, `w1920`) run `e2e/final/{visual,a11y,vitals}`.
 * - `journeys` runs `e2e/final/journeys` ONLY.
 * - Reports go to `playwright-report/final/`.
 */
export default defineConfig({
  testDir: "./e2e/final",
  globalSetup: "./e2e/final/support/global-setup.final.ts",
  outputDir: "test-results/final",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report/final/html", open: "never" }],
    ["json", { outputFile: "playwright-report/final/results.json" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "w375",
      testDir: "./e2e/final",
      testMatch: ["visual/**/*.spec.ts", "a11y/**/*.spec.ts", "vitals/**/*.spec.ts"],
      testIgnore: ["journeys/**"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 } },
    },
    {
      name: "w430",
      testDir: "./e2e/final",
      testMatch: ["visual/**/*.spec.ts"],
      testIgnore: ["journeys/**", "a11y/**", "vitals/**"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 430, height: 932 } },
    },
    {
      name: "w768",
      testDir: "./e2e/final",
      testMatch: ["visual/**/*.spec.ts"],
      testIgnore: ["journeys/**", "a11y/**", "vitals/**"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } },
    },
    {
      name: "w1440",
      testDir: "./e2e/final",
      testMatch: ["visual/**/*.spec.ts", "a11y/**/*.spec.ts", "vitals/**/*.spec.ts"],
      testIgnore: ["journeys/**"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "w1920",
      testDir: "./e2e/final",
      testMatch: ["visual/**/*.spec.ts"],
      testIgnore: ["journeys/**", "a11y/**", "vitals/**"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } },
    },
    {
      name: "journeys",
      testDir: "./e2e/final/journeys",
      testMatch: ["**/*.spec.ts"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: process.env.KPSS_FINAL_WEB_COMMAND ?? "npx next start -H 127.0.0.1 -p 43100",
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
