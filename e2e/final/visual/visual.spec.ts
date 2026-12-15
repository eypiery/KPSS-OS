import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";
import { resolveLearnerRoutes } from "../support/routes";
import {
  blockMapTilerRequests,
  captureRouteScreenshot,
  type RouteVisualCapture,
} from "../support/screenshot";

const routes = resolveLearnerRoutes({
  sliceFilter: process.env.KPSS_FINAL_SLICE,
});
const authRoutes = routes.filter((r) => !r.authRequired);
const appRoutes = routes.filter((r) => r.authRequired);

test.describe("FP-A3 Visual Capture (5 widths, MapTiler blocked)", () => {
  const captures: RouteVisualCapture[] = [];

  test.afterAll(async ({}, testInfo) => {
    const outPath = path.resolve(
      process.cwd(),
      "test-results/final",
      `visual-${testInfo.project.name}.json`,
    );
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(
      outPath,
      `${JSON.stringify(
        {
          project: testInfo.project.name,
          width: testInfo.project.use.viewport?.width ?? null,
          capturedAt: new Date().toISOString(),
          routeCount: captures.length,
          captures,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
  });

  test.describe("Unauthenticated (auth) routes", () => {
    for (const route of authRoutes) {
      test(`visual [${route.id}] ${route.urlPath}`, async ({ page }, testInfo) => {
        const width = testInfo.project.use.viewport?.width ?? 1440;
        await blockMapTilerRequests(page);

        const response = await page.goto(route.urlPath, { waitUntil: "domcontentloaded" });
        expect(response?.status() ?? 200).toBeLessThan(400);
        await page.waitForLoadState("networkidle").catch(() => {});

        const capture = await captureRouteScreenshot(page, { route, width });
        captures.push(capture);

        expect(
          capture.hasHorizontalOverflow,
          `Horizontal overflow on ${route.urlPath} at ${width}px: scrollWidth=${capture.scrollWidth} > innerWidth=${capture.innerWidth}`,
        ).toBe(false);
      });
    }
  });

  test.describe("Authenticated (app) routes", () => {
    let savedState:
      | Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>
      | undefined;

    test.beforeAll(async ({ browser }, testInfo) => {
      if (appRoutes.length === 0) return;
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
      test(`visual [${route.id}] ${route.urlPath}`, async ({ browser }, testInfo) => {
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

          const capture = await captureRouteScreenshot(page, { route, width });
          captures.push(capture);

          expect(
            capture.hasHorizontalOverflow,
            `Horizontal overflow on ${route.urlPath} at ${width}px: scrollWidth=${capture.scrollWidth} > innerWidth=${capture.innerWidth}`,
          ).toBe(false);
        } finally {
          await ctx.close();
        }
      });
    }
  });
});
