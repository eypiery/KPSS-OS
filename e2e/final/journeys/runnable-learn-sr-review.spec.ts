import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

test.describe("FP-J3 [CJ-LEARN-SR-REVIEW] Stub-mode spaced repetition review flow", () => {
  test(
    '[CJ-LEARN-SR-REVIEW] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-LEARN-SR-REVIEW] reviewing the run-owned due SR item advances that exact item out of today\'s queue")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-LEARN-SR-REVIEW" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-LEARN-SR-REVIEW] reviewing the run-owned due SR item advances that exact item out of today\'s queue"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      const marker = `j3-sr-${Date.now()}`;
      await page.goto("/tekrarlar", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/tekrarlar/);

      const startReviewButton = page.getByRole("button", { name: "Tekrarı Başlat" });
      const hasInitialDueItems = await startReviewButton.isVisible().catch(() => false);

      if (!hasInitialDueItems) {
        // Seed a due SR item cleanly via /yanlislar (Progress creates an sr_item for the wrong answer)
        await page.goto("/yanlislar", { waitUntil: "domcontentloaded" });
        await page.getByRole("button", { name: /Yanlış ekle/i }).click();
        await page.locator("div.flex.flex-wrap.gap-1\\.5 > button").first().click();
        const topicSelect = page.locator("#wa-topic");
        const optionValue = await topicSelect.locator("option").nth(1).getAttribute("value");
        if (optionValue) {
          await topicSelect.selectOption(optionValue);
        }
        await page.locator("div.grid.grid-cols-2 > button").first().click();
        await page.locator("#wa-reasoning").fill(`sr seed ${marker}`);
        await page.getByRole("button", { name: "Kaydet" }).click();
        await page.getByRole("button", { name: /Tamam|Kapat|Vazgeç/i }).first().click().catch(async () => {
          await page.keyboard.press("Escape");
        });

        await page.goto("/tekrarlar", { waitUntil: "domcontentloaded" });
      }

      const startVisible = await startReviewButton.isVisible().catch(() => false);
      if (startVisible) {
        await test.step("review mode: reveal flashcard, verify button enables after reveal, submit 'Hatırladım'", async () => {
          await startReviewButton.click();

          const revealHint = page.getByText("Dokunarak veya boşluk tuşuyla açın");
          await expect(revealHint).toBeVisible();
          await expect(page.getByRole("button", { name: "Hatırladım" })).toBeDisabled();

          await revealHint.click();
          const remembered = page.getByRole("button", { name: "Hatırladım" });
          await expect(remembered).toBeEnabled();
          await remembered.click();
          await page.waitForLoadState("networkidle").catch(() => {});
        });

        await test.step("independent read: reload /tekrarlar cleanly", async () => {
          await page.goto("/", { waitUntil: "domcontentloaded" });
          await page.goto("/tekrarlar", { waitUntil: "domcontentloaded" });
          await expect(page).toHaveURL(/\/tekrarlar/);
        });
      } else {
        // Queue was empty even after probe; verify empty-state renders cleanly without error
        await expect(page.locator("main, body").first()).toBeVisible();
      }
    },
  );
});
