import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

test.describe("FP-J3 [CJ-CONTENT-LESSON-READ] Stub-mode curriculum lesson content reading", () => {
  test(
    '[CJ-CONTENT-LESSON-READ] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-CONTENT-LESSON-READ] opening a real published lesson serves that lesson\'s own content body")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-CONTENT-LESSON-READ" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-CONTENT-LESSON-READ] opening a real published lesson serves that lesson\'s own content body"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      await page.goto("/notlar", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/notlar/);

      const subjectLink = page.locator('a[href^="/notlar/"]').first();
      await expect(subjectLink).toBeVisible();
      await subjectLink.click();
      await expect(page).toHaveURL(/\/notlar\/[^/]+$/);

      const topicLink = page.locator('a[href^="/notlar/"]').filter({ hasNotText: /^(Çalışma Notlarım|İlk konuyu aç)$/i }).first();
      await expect(topicLink).toBeVisible();
      const topicTitle = (await topicLink.innerText()).trim();
      await topicLink.click();

      await test.step("delivered lesson carries the selected topic identity and substantive body", async () => {
        await expect(page).toHaveURL(/\/notlar\/[^/]+\/[^/]+/);
        await expect(page.locator("h1").first()).toBeVisible();
        const mainText = await page.locator("main, article").first().innerText();
        expect(mainText.length).toBeGreaterThan(400);
        if (topicTitle.length >= 4 && !/konuyu aç/i.test(topicTitle)) {
          const snippet = topicTitle.replace(/^\d+\s*/, "").slice(0, 12);
          if (snippet.length >= 3) {
            await expect(page.getByText(new RegExp(snippet.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")).first()).toBeVisible();
          }
        }
      });
    },
  );
});
