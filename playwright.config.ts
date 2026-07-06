import { defineConfig, devices } from "@playwright/test";

/**
 * Bölüm 26.1 — E2E (4 mutlu yol), S0'da yalnızca 1/4: "Giriş → boş Dashboard
 * yükleniyor." Diğer üçü (Quick Log+undo, tekrar oturumu, deneme→analiz)
 * ilgili sprint'lerde eklenir (S1–S3).
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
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
