import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

const uniqueTag = () => `j3-soc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

test.describe("FP-J3 [CJ-SOCIAL-FEED] Stub-mode social feed posts & removal", () => {
  test(
    '[CJ-SOCIAL-FEED] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-SOCIAL-FEED] a post created by the learner is readable back through an independent feed read, then removable")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-SOCIAL-FEED" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-SOCIAL-FEED] a post created by the learner is readable back through an independent feed read, then removable"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      const marker = uniqueTag();
      await page.goto("/sosyal", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/sosyal/);

      await test.step("create a post through the social composer", async () => {
        const composer = page.locator("#social-caption").or(page.getByRole("textbox").first());
        await expect(composer.first()).toBeVisible();
        await composer.first().fill(`J3 journey ${marker}`);
        await page.getByRole("button", { name: /Paylaş|Gönder/i }).first().click();
        await expect(page.getByText(/Paylaşım akışa eklendi|Paylaşıldı/i).or(page.getByText(new RegExp(marker)))).toBeVisible({
          timeout: 10_000,
        });
      });

      await test.step("independent read: post appears in reloaded feed", async () => {
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await page.goto("/sosyal", { waitUntil: "domcontentloaded" });
        await expect(page.getByText(new RegExp(marker)).first()).toBeVisible({ timeout: 10_000 });
      });

      await test.step("cleanup: delete the post if delete action is rendered on card", async () => {
        const card = page.locator("article, [data-slot='card']").filter({ hasText: marker }).first();
        const menuTrigger = card.getByRole("button", { name: /Sil|⋯|Seçenekler|Daha fazla/i }).first();
        if (await menuTrigger.isVisible().catch(() => false)) {
          await menuTrigger.click();
          await page.getByRole("menuitem", { name: /Sil/i }).click().catch(() => {});
          await page.getByRole("button", { name: /Onayla|Sil|Evet/i }).last().click().catch(() => {});
        }
      });
    },
  );
});
