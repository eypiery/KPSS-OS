import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

const uniqueTag = () => `j3-wa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

test.describe("FP-J3 [CJ-LEARN-WRONG-ANSWER] Stub-mode wrong answer logging & removal", () => {
  test(
    '[CJ-LEARN-WRONG-ANSWER] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-LEARN-WRONG-ANSWER] a wrong-answer entry is readable in the learner\'s notebook then removable")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-LEARN-WRONG-ANSWER" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-LEARN-WRONG-ANSWER] a wrong-answer entry is readable in the learner\'s notebook then removable"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      const marker = uniqueTag();
      await page.goto("/yanlislar", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/yanlislar/);

      await test.step("create a wrong-answer entry through the real dialog form", async () => {
        await page.getByRole("button", { name: /Yanlış ekle|Yeni|Ekle/i }).first().click();

        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeVisible();

        // Select first subject chip
        await dialog.locator("div.flex.flex-wrap.gap-1\\.5 > button").first().click();

        // Select first topic in #wa-topic
        const topicSelect = dialog.locator("#wa-topic");
        const firstOptionVal = await topicSelect.locator("option").nth(1).getAttribute("value");
        expect(firstOptionVal).toBeTruthy();
        await topicSelect.selectOption(firstOptionVal!);

        // Select first mistake reason chip
        await dialog.locator("div.grid.grid-cols-2 > button").first().click();

        // Fill correct reasoning with unique marker
        await dialog.locator("#wa-reasoning").fill(`doğru ${marker}`);
        await dialog.getByRole("button", { name: "Kaydet" }).click();

        // Close dialog after save (dialog may stay open to expose optional photo upload)
        const closeBtn = dialog.getByRole("button", { name: /Tamam|Kapat|Vazgeç/i }).first();
        if (await closeBtn.isVisible().catch(() => false)) {
          await closeBtn.click();
        } else {
          await page.keyboard.press("Escape");
        }
      });

      await test.step("independent read: entry appears in the notebook list after reload", async () => {
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await page.goto("/yanlislar", { waitUntil: "domcontentloaded" });
        await expect(page.getByText(new RegExp(marker))).toBeVisible({ timeout: 10_000 });
      });

      await test.step("cleanup: delete the entry and confirm it is gone on reload", async () => {
        const card = page.locator('[data-slot="card"], article').filter({ hasText: marker }).first();
        await card.getByRole("button", { name: /Sil|Kaldır/i }).first().click();
        await page.getByRole("button", { name: /Onayla|Sil|Evet/i }).last().click().catch(() => {});
        await page.waitForLoadState("networkidle").catch(() => {});

        await page.goto("/yanlislar", { waitUntil: "domcontentloaded" });
        await expect(page.getByText(new RegExp(marker))).toHaveCount(0);
      });
    },
  );
});
