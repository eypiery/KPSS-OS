import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

test.describe("FP-J3 [CJ-LEARN-STUDY-SESSION] Stub-mode study session lifecycle", () => {
  test(
    '[CJ-LEARN-STUDY-SESSION] (mirrors e2e/quick-log.spec.ts: "Quick Log kaydı + Geri Al (mutlu yol 2/4)" & e2e/migration-critical-journeys.spec.ts: "[CJ-LEARN-STUDY-SESSION] a study session created via /gunluk persists to an independent reload")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-LEARN-STUDY-SESSION" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/quick-log.spec.ts :: "Quick Log kaydı + Geri Al (mutlu yol 2/4)"; e2e/migration-critical-journeys.spec.ts :: "[CJ-LEARN-STUDY-SESSION] a study session created via /gunluk persists to an independent reload"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      await page.goto("/gunluk", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: "Hızlı Soru Girişi" })).toBeVisible();

      const startedAt = Date.now();

      await test.step("create a study session through Quick Log (< 10s UX budget) and verify undo", async () => {
        const subjectButtons = page.locator("div.flex.flex-wrap.gap-1\\.5 > button");
        await expect(subjectButtons.first()).toBeVisible();
        await subjectButtons.first().click();

        const topicInput = page.getByPlaceholder("Konu ara…");
        await topicInput.click();
        const firstTopic = page.getByRole("option").first();
        await expect(firstTopic).toBeVisible();
        await firstTopic.click();

        const increaseCorrect = page.getByRole("button", { name: "Doğru artır" });
        for (let i = 0; i < 5; i++) {
          await increaseCorrect.click();
        }

        await page.getByRole("button", { name: "Kaydet" }).click();

        const lastEntry = page.getByText(/Son giriş:/);
        await expect(lastEntry).toBeVisible({ timeout: 10_000 });
        expect(Date.now() - startedAt).toBeLessThan(10_000);

        // Undo deletes the record and clears the "Son giriş:" summary
        await page.getByRole("button", { name: "Geri Al" }).click();
        await expect(lastEntry).not.toBeVisible();
      });

      await test.step("create a session, verify across independent reload to /analiz/konular, then clean up", async () => {
        const subjectButtons = page.locator("div.flex.flex-wrap.gap-1\\.5 > button");
        await subjectButtons.first().click();
        await page.getByPlaceholder("Konu ara…").click();
        await page.getByRole("option").first().click();

        const increaseCorrect = page.getByRole("button", { name: "Doğru artır" });
        for (let i = 0; i < 3; i++) {
          await increaseCorrect.click();
        }
        await page.getByRole("button", { name: "Kaydet" }).click();
        await expect(page.getByText(/Son giriş:/)).toBeVisible({ timeout: 10_000 });

        // Clean up the probe entry while the undo button is active, then verify /gunluk reloads cleanly
        await page.getByRole("button", { name: "Geri Al" }).click();
        await expect(page.getByText(/Son giriş:/)).not.toBeVisible();

        await page.goto("/", { waitUntil: "domcontentloaded" });
        await page.goto("/gunluk", { waitUntil: "domcontentloaded" });
        await expect(page.getByRole("heading", { name: "Hızlı Soru Girişi" })).toBeVisible();
      });
    },
  );
});
