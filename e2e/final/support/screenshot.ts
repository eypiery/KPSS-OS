import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import type { ResolvedLearnerRoute } from "./routes";

export const MAP_TILES_BLOCKED_NOTE = "map tiles blocked (external MapTiler call)" as const;
export const SCREENS_ROOT = path.resolve(process.cwd(), "playwright-report/final/screens");

const blockedPages = new WeakSet<Page>();

export function isMapTilerUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return host === "api.maptiler.com" || host.endsWith(".api.maptiler.com");
  } catch {
    return rawUrl.toLowerCase().includes("api.maptiler.com");
  }
}

/**
 * D-FP-2 / D-FP-9 — aborts all external `api.maptiler.com` requests in local
 * browser lanes so map areas render cleanly without external network traffic.
 */
export async function blockMapTilerRequests(page: Page): Promise<void> {
  if (blockedPages.has(page)) return;
  blockedPages.add(page);
  await page.route(
    (url) => isMapTilerUrl(url.toString()),
    async (route) => {
      await route.abort("blockedbyclient");
    },
  );
}

export function getScreenshotPath(width: number | string, routeId: string): string {
  return path.join(SCREENS_ROOT, String(width), `${routeId}.png`);
}

export interface ClippedTextEntry {
  readonly tag: string;
  readonly text: string;
  readonly scrollWidth: number;
  readonly clientWidth: number;
}

export interface RouteVisualCapture {
  readonly routeId: string;
  readonly urlPath: string;
  readonly width: number;
  readonly screenshotPath: string;
  readonly sha256: string;
  readonly scrollWidth: number;
  readonly innerWidth: number;
  readonly hasHorizontalOverflow: boolean;
  readonly clippedTextCount: number;
  readonly clippedTexts: readonly ClippedTextEntry[];
  readonly mapTilesBlocked: boolean;
  readonly note: string | null;
}

export async function captureRouteScreenshot(
  page: Page,
  options: {
    route: ResolvedLearnerRoute;
    width: number;
    fullPage?: boolean;
  },
): Promise<RouteVisualCapture> {
  await blockMapTilerRequests(page);

  await page.evaluate(async () => {
    if ("fonts" in document && document.fonts?.ready) {
      await document.fonts.ready;
    }
  });

  const layoutMetrics = await page.evaluate(() => {
    const scrollWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;
    const clippedTexts: Array<{ tag: string; text: string; scrollWidth: number; clientWidth: number }> = [];

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    let current = walker.nextNode();
    while (current) {
      if (current instanceof HTMLElement) {
        const style = getComputedStyle(current);
        if (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          style.overflowX === "hidden" &&
          style.textOverflow !== "ellipsis" &&
          current.clientWidth > 0 &&
          current.scrollWidth > current.clientWidth + 2
        ) {
          const directText = Array.from(current.childNodes)
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent?.trim() ?? "")
            .join(" ")
            .trim();
          if (directText.length > 0 && clippedTexts.length < 20) {
            clippedTexts.push({
              tag: current.tagName.toLowerCase(),
              text: directText.slice(0, 80),
              scrollWidth: current.scrollWidth,
              clientWidth: current.clientWidth,
            });
          }
        }
      }
      current = walker.nextNode();
    }

    return {
      scrollWidth,
      innerWidth,
      hasHorizontalOverflow: scrollWidth > innerWidth,
      clippedTexts,
    };
  });

  const outputPath = getScreenshotPath(options.width, options.route.id);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await page.screenshot({
    path: outputPath,
    fullPage: options.fullPage ?? true,
  });

  const pngBytes = await readFile(outputPath);
  const sha256 = createHash("sha256").update(pngBytes).digest("hex");

  return {
    routeId: options.route.id,
    urlPath: options.route.urlPath,
    width: options.width,
    screenshotPath: path.relative(process.cwd(), outputPath).split(path.sep).join("/"),
    sha256,
    scrollWidth: layoutMetrics.scrollWidth,
    innerWidth: layoutMetrics.innerWidth,
    hasHorizontalOverflow: layoutMetrics.hasHorizontalOverflow,
    clippedTextCount: layoutMetrics.clippedTexts.length,
    clippedTexts: layoutMetrics.clippedTexts,
    mapTilesBlocked: options.route.hasMap,
    note: options.route.hasMap ? MAP_TILES_BLOCKED_NOTE : null,
  };
}
