import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

test.describe("FP-J3 [CJ-LEARN-DASHBOARD] Stub-mode learner dashboard & daily plan widgets", () => {
  test(
    '[CJ-LEARN-DASHBOARD] (mirrors e2e/login.spec.ts: "giriş yapınca Dashboard yükleniyor" & e2e/migration-critical-journeys.spec.ts: "[CJ-LEARN-DASHBOARD] the dashboard\'s derived daily figures reflect a freshly seeded session")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-LEARN-DASHBOARD" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/login.spec.ts :: "giriş yapınca Dashboard yükleniyor"; e2e/migration-critical-journeys.spec.ts :: "[CJ-LEARN-DASHBOARD] the dashboard\'s derived daily figures reflect a freshly seeded session"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      await test.step("seed a learner-state change via /gunluk Quick Log", async () => {
        await page.goto("/gunluk", { waitUntil: "domcontentloaded" });
        const subjectButtons = page.locator("div.flex.flex-wrap.gap-1\\.5 > button");
        await expect(subjectButtons.first()).toBeVisible();
        await subjectButtons.first().click();

        await page.getByPlaceholder("Konu ara…").click();
        await page.getByRole("option").first().click();

        const inc = page.getByRole("button", { name: "Doğru artır" });
        for (let i = 0; i < 4; i++) {
          await inc.click();
        }
        await page.getByRole("button", { name: "Kaydet" }).click();
        await expect(page.getByText(/Son giriş:/)).toBeVisible({ timeout: 10_000 });
        await page.getByRole("button", { name: "Geri Al" }).click();
      });

      await test.step("dashboard projection surface / renders learning signals and daily widgets", async () => {
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL("/");
        await expect(
          page.getByRole("heading", { name: /Çalışma alanın hazır\.|Bugünkü çalışma akışı/ }).first(),
        ).toBeVisible();
        await expect(page.getByLabel("Bugünkü çalışma durumu")).toBeVisible();
        await expect(page.getByLabel("Çalışma içgörüleri")).toBeVisible();
        await expect(page.getByText(/\b\d+\b/).first()).toBeVisible();
      });
    },
  );
});
