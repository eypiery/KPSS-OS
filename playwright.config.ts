import { defineConfig, devices } from "@playwright/test";

/**
 * Bölüm 26.1 — E2E (4 mutlu yol), S0'da yalnızca 1/4: "Giriş → boş Dashboard
 * yükleniyor." Diğer üçü (Quick Log+undo, tekrar oturumu, deneme→analiz)
 * ilgili sprint'lerde eklenir (S1–S3).
 */
export default defineConfig({
  testDir: "./e2e",
  // W0-X3 — deterministic run-scoped fixture lifecycle for the 14
  // CURRENTLY_RUNNABLE critical journeys. globalSetup provisions an isolated,
  // run-owned disposable deletion user + due SR item + Planner task + pinned
  // practice lesson (fail-closed against the TEST project); globalTeardown
  // removes ONLY that run-owned state. See e2e/support/critical-journey-fixtures.ts.
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  // Fixture journeys mutate shared learner state — run serially so run-owned
  // rows are not raced by parallel workers.
  fullyParallel: !process.env.CI,
  workers: process.env.CI ? 1 : undefined,
  retries: process.env.CI ? 2 : 0,
  // `list` for humans; `json` so the Wave-0 critical-journey gate can map each
  // real Playwright result onto a canonical M38 gate id (W0-X3 HIGH-1) via
  // `scripts/assert-critical-journey-coverage.ts` — a test merely existing never
  // counts as a PASS.
  reporter: [["list"], ["json", { outputFile: "playwright-report/results.json" }]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Bölüm 26.2 DoD: "Mobil (375 px) ve masaüstünde kontrol" — gerçek cihaz
    // motoru değil, 375 px viewport genişliği aranan şey; Chromium yeterli.
    {
      name: "mobile-375",
      use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
