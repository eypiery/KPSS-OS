import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

test.describe("FP-J3 [CJ-LEARN-QUESTION-ANSWER] Stub-mode question answer breakdown", () => {
  test(
    '[CJ-LEARN-QUESTION-ANSWER] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-LEARN-QUESTION-ANSWER] the recorded answer breakdown reflects the exact correct/wrong counts entered")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-LEARN-QUESTION-ANSWER" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-LEARN-QUESTION-ANSWER] the recorded answer breakdown reflects the exact correct/wrong counts entered"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      await page.goto("/gunluk", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: "Hızlı Soru Girişi" })).toBeVisible();

      const subjectButtons = page.locator("div.flex.flex-wrap.gap-1\\.5 > button");
      await expect(subjectButtons.first()).toBeVisible();
      await subjectButtons.first().click();

      await page.getByPlaceholder("Konu ara…").click();
      const firstTopic = page.getByRole("option").first();
      await expect(firstTopic).toBeVisible();
      await firstTopic.click();

      await page.getByRole("button", { name: "Doğru artır" }).click();
      await page.getByRole("button", { name: "Doğru artır" }).click();
      await page.getByRole("button", { name: "Yanlış artır" }).click();
      await page.getByRole("button", { name: "Kaydet" }).click();

      await test.step("persisted summary echoes the domain consequence (2 correct + 1 wrong = 3 answered)", async () => {
        const summary = page.getByText(/Son giriş:.*3\s*soru/i);
        await expect(summary).toBeVisible({ timeout: 10_000 });
      });

      await test.step("cleanup: undo the entry and verify /gunluk reloads cleanly", async () => {
        await page.getByRole("button", { name: "Geri Al" }).click();
        await expect(page.getByText(/Son giriş:/)).not.toBeVisible();

        await page.goto("/gunluk", { waitUntil: "domcontentloaded" });
        await expect(page.getByRole("heading", { name: "Hızlı Soru Girişi" })).toBeVisible();
      });
    },
  );
});
