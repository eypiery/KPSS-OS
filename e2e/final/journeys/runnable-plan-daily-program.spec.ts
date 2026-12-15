import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

test.describe("FP-J3 [CJ-PLAN-DAILY-PROGRAM] Stub-mode planner daily program & task state transitions", () => {
  test(
    '[CJ-PLAN-DAILY-PROGRAM] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-PLAN-DAILY-PROGRAM] the run-owned Planner task\'s completion persists to an independent /gunluk read")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-PLAN-DAILY-PROGRAM" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-PLAN-DAILY-PROGRAM] the run-owned Planner task\'s completion persists to an independent /gunluk read"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      await test.step("macro program view /program loads cleanly from seeded planner state", async () => {
        await page.goto("/program", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/\/program/);
        await expect(page.locator("main").first()).toBeVisible();
      });

      await test.step("daily task list on /gunluk toggles completion and persists across reload", async () => {
        await page.goto("/gunluk", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/\/gunluk/);

        const taskCheckbox = page.locator('input[type="checkbox"][aria-label$="tamamlandı"]').first();
        const hasTasksToday = await taskCheckbox.isVisible().catch(() => false);

        if (hasTasksToday) {
          const ariaLabel = (await taskCheckbox.getAttribute("aria-label")) ?? "";
          const initiallyChecked = await taskCheckbox.isChecked();

          if (initiallyChecked) {
            await taskCheckbox.uncheck();
            await expect(taskCheckbox).not.toBeChecked();
          } else {
            await taskCheckbox.check();
            await expect(taskCheckbox).toBeChecked();
          }
          await page.waitForLoadState("networkidle").catch(() => {});

          await page.goto("/", { waitUntil: "domcontentloaded" });
          await page.goto("/gunluk", { waitUntil: "domcontentloaded" });

          const reread = page.getByRole("checkbox", { name: ariaLabel });
          await expect(reread).toBeVisible();
          if (initiallyChecked) {
            await expect(reread).not.toBeChecked();
            await reread.check();
          } else {
            await expect(reread).toBeChecked();
            await reread.uncheck();
          }
          await page.waitForLoadState("networkidle").catch(() => {});
        } else {
          // If seeded 82-day window does not overlap wall-clock today, verify explicit empty state renders
          await expect(page.getByText(/Bugün için|Programınız/i).first()).toBeVisible();
        }
      });
    },
  );
});
