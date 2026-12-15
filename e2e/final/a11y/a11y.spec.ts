import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { runInHouseA11yAudit, type A11yAuditResult } from "../support/a11y";
import { loginAsStubLearner } from "../support/login";
import { resolveLearnerRoutes } from "../support/routes";
import { blockMapTilerRequests } from "../support/screenshot";

const routes = resolveLearnerRoutes({
  sliceFilter: process.env.KPSS_FINAL_SLICE,
});
const authRoutes = routes.filter((r) => !r.authRequired);
const appRoutes = routes.filter((r) => r.authRequired);

interface AxeAuditSummary {
  readonly status: "not_run_oa2_open" | "passed" | "failed";
  readonly violationCount: number;
}

async function maybeRunAxe(page: Page): Promise<AxeAuditSummary> {
  if (process.env.KPSS_FINAL_AXE !== "1") {
    return { status: "not_run_oa2_open", violationCount: 0 };
  }
  const dynamicImport = Function("specifier", "return import(specifier)") as (
    specifier: string,
  ) => Promise<{
    default?: new (opts: { page: Page }) => { analyze: () => Promise<{ violations: unknown[] }> };
    AxeBuilder?: new (opts: { page: Page }) => { analyze: () => Promise<{ violations: unknown[] }> };
  }>;
  try {
    const mod = await dynamicImport("@axe-core/playwright");
    const Builder = mod.AxeBuilder ?? mod.default;
    if (!Builder) return { status: "not_run_oa2_open", violationCount: 0 };
    const results = await new Builder({ page }).analyze();
    return {
      status: results.violations.length === 0 ? "passed" : "failed",
      violationCount: results.violations.length,
    };
  } catch {
    return { status: "not_run_oa2_open", violationCount: 0 };
  }
}

test.describe("FP-A3 In-house Accessibility Audit (D-FP-9, w375 & w1440)", () => {
  const results: Array<A11yAuditResult & { axe: AxeAuditSummary }> = [];

  test.afterAll(async ({}, testInfo) => {
    if (testInfo.project.name !== "w375" && testInfo.project.name !== "w1440") return;
    const outPath = path.resolve(
      process.cwd(),
      "test-results/final",
      `a11y-${testInfo.project.name}.json`,
    );
    await mkdir(path.dirname(outPath), { recursive: true });
    const undeterminedTotal = results.reduce(
      (sum, item) => sum + item.contrast.undeterminedCount,
      0,
    );
    await writeFile(
      outPath,
      `${JSON.stringify(
        {
          project: testInfo.project.name,
          width: testInfo.project.use.viewport?.width ?? null,
          auditedAt: new Date().toISOString(),
          routeCount: results.length,
          undeterminedContrastTotal: undeterminedTotal,
          results,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
  });

  test.describe("Unauthenticated (auth) routes", () => {
    for (const route of authRoutes) {
      test(`a11y [${route.id}] ${route.urlPath}`, async ({ page }, testInfo) => {
        if (testInfo.project.name !== "w375" && testInfo.project.name !== "w1440") return;
        const width = testInfo.project.use.viewport?.width ?? 1440;
        await blockMapTilerRequests(page);

        const response = await page.goto(route.urlPath, { waitUntil: "domcontentloaded" });
        expect(response?.status() ?? 200).toBeLessThan(400);
        await page.waitForLoadState("networkidle").catch(() => {});

        const audit = await runInHouseA11yAudit(page, { route, width });
        const axe = await maybeRunAxe(page);
        results.push({ ...audit, axe });

        expect(audit.headings.ok, `Heading hierarchy failed on ${route.urlPath}: ${JSON.stringify(audit.headings)}`).toBe(true);
        expect(audit.accessibleNames.ok, `Missing accessible names on ${route.urlPath}: ${JSON.stringify(audit.accessibleNames.missing)}`).toBe(true);
        expect(audit.focus.ok, `Focus ring / reachability failed on ${route.urlPath}: ${JSON.stringify(audit.focus)}`).toBe(true);
        expect(audit.touchTargets.ok, `Touch targets < 24px on ${route.urlPath}: ${JSON.stringify(audit.touchTargets.below24)}`).toBe(true);
        expect(audit.reducedMotion.ok, `Reduced motion violations on ${route.urlPath}: ${JSON.stringify(audit.reducedMotion.violations)}`).toBe(true);
        expect(audit.contrast.ok, `Contrast failures on ${route.urlPath}: ${JSON.stringify(audit.contrast.failures)}`).toBe(true);
        expect(axe.status).not.toBe("failed");
      });
    }
  });

  test.describe("Authenticated (app) routes", () => {
    let savedState:
      | Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>
      | undefined;

    test.beforeAll(async ({ browser }, testInfo) => {
      if (appRoutes.length === 0) return;
      if (testInfo.project.name !== "w375" && testInfo.project.name !== "w1440") return;
      const ctx = await browser.newContext({
        baseURL: testInfo.project.use.baseURL,
        viewport: testInfo.project.use.viewport,
      });
      const page = await ctx.newPage();
      try {
        await loginAsStubLearner(page);
        savedState = await ctx.storageState();
      } finally {
        await ctx.close();
      }
    });

    for (const route of appRoutes) {
      test(`a11y [${route.id}] ${route.urlPath}`, async ({ browser }, testInfo) => {
        if (testInfo.project.name !== "w375" && testInfo.project.name !== "w1440") return;
        const width = testInfo.project.use.viewport?.width ?? 1440;
        const ctx = await browser.newContext({
          baseURL: testInfo.project.use.baseURL,
          viewport: testInfo.project.use.viewport,
          storageState: savedState,
        });
        const page = await ctx.newPage();
        try {
          await blockMapTilerRequests(page);
          const response = await page.goto(route.urlPath, { waitUntil: "domcontentloaded" });
          expect(response?.status() ?? 200).toBeLessThan(400);
          expect(new URL(page.url()).pathname).not.toMatch(/^\/giris/);
          await page.waitForLoadState("networkidle").catch(() => {});

          const audit = await runInHouseA11yAudit(page, { route, width });
          const axe = await maybeRunAxe(page);
          results.push({ ...audit, axe });

          expect(audit.headings.ok, `Heading hierarchy failed on ${route.urlPath}: ${JSON.stringify(audit.headings)}`).toBe(true);
          expect(audit.accessibleNames.ok, `Missing accessible names on ${route.urlPath}: ${JSON.stringify(audit.accessibleNames.missing)}`).toBe(true);
          expect(audit.focus.ok, `Focus ring / reachability failed on ${route.urlPath}: ${JSON.stringify(audit.focus)}`).toBe(true);
          expect(audit.touchTargets.ok, `Touch targets < 24px on ${route.urlPath}: ${JSON.stringify(audit.touchTargets.below24)}`).toBe(true);
          expect(audit.reducedMotion.ok, `Reduced motion violations on ${route.urlPath}: ${JSON.stringify(audit.reducedMotion.violations)}`).toBe(true);
          expect(audit.contrast.ok, `Contrast failures on ${route.urlPath}: ${JSON.stringify(audit.contrast.failures)}`).toBe(true);
          expect(axe.status).not.toBe("failed");
        } finally {
          await ctx.close();
        }
      });
    }
  });
});
