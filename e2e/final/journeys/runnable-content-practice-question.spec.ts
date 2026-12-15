import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";
import { loadSeedRouteParams } from "../support/routes";

test.describe("FP-J3 [CJ-CONTENT-PRACTICE-QUESTION] Stub-mode in-lesson practice question & answer-key safety", () => {
  test(
    '[CJ-CONTENT-PRACTICE-QUESTION] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-CONTENT-PRACTICE-QUESTION] the pinned lesson\'s practice question gives learner-safe feedback and never leaks the key")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-CONTENT-PRACTICE-QUESTION" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-CONTENT-PRACTICE-QUESTION] the pinned lesson\'s practice question gives learner-safe feedback and never leaks the key"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      const params = loadSeedRouteParams();
      const lessonUrl = `/notlar/${encodeURIComponent(params.notlarDers)}/${encodeURIComponent(params.notlarKonu)}`;
      await page.goto(lessonUrl, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(new RegExp(params.notlarKonu));

      const domBefore = await page.locator("#main-content").innerHTML();
      expect(domBefore, "answer key must not be pre-rendered in DOM").not.toMatch(
        /correctIndex|answer_?key|correctOptionId|data-correct=/i,
      );

      // Locate MiniQuestion prompt & option buttons on the pinned COG-01 lesson
      const questionPrompt = page.getByText(/36°-42°|Türkiye.*enlem|matematik konum/i).first();
      await expect(questionPrompt).toBeVisible();

      const optionButton = page
        .locator("div")
        .filter({ has: questionPrompt })
        .locator("button")
        .first();
      await expect(optionButton).toBeVisible();
      await optionButton.click();

      await expect(
        page.getByText(/Doğru\.|yeniden|tekrar dene|Yanlış/i).first(),
      ).toBeVisible();

      const domAfter = await page.locator("#main-content").innerHTML();
      expect(domAfter, "answer key must remain absent from DOM after interaction").not.toMatch(
        /correctIndex|answer_?key|correctOptionId|data-correct=/i,
      );
    },
  );
});
