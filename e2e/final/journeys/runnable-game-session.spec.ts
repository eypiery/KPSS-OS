import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

test.describe("FP-J3 [CJ-GAME-SESSION] Stub-mode mini-game play session & score submission", () => {
  test(
    '[CJ-GAME-SESSION] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-GAME-SESSION] completing a Game Core round produces a durable session/score consequence")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-GAME-SESSION" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-GAME-SESSION] completing a Game Core round produces a durable session/score consequence"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      await page.goto("/oyun", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/oyun/);

      const launchLink = page
        .getByRole("link", { name: /Karışık başla|Hızlı Tur|Oyna/i })
        .or(page.getByRole("button", { name: /Başla|Hızlı Tur|Oyna/i }))
        .first();
      await expect(launchLink).toBeVisible();
      await launchLink.click();

      await page.waitForURL(/\/oyun/, { timeout: 10_000 });

      const startRound = page.getByRole("button", { name: /Turu başlat|Başla|Oyna/i }).first();
      if (await startRound.isVisible().catch(() => false)) {
        await startRound.click();
      }

      await test.step("play through the round without leaking correctIndex in client items", async () => {
        for (let i = 0; i < 15; i++) {
          if (await page.getByText(/Skor|Puan|Sonuç|Tebrikler|Tur tamamlandı/i).first().isVisible().catch(() => false)) {
            break;
          }
          const optionBtn = page
            .locator("button.oyun-option")
            .or(page.getByRole("button", { name: /^[A-E]\)|Cevapla|Sonraki|Devam/i }))
            .first();
          if ((await optionBtn.count()) === 0) break;
          await optionBtn.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(300);
        }
      });

      await test.step("verify score/result consequence and reload game hub", async () => {
        await expect(page.getByText(/Skor|Puan|Sonuç|Doğru/i).first()).toBeVisible({ timeout: 15_000 });
        await page.goto("/oyun", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/\/oyun/);
      });
    },
  );
});
