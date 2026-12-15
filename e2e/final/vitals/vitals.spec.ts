import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

interface SeedRoutesManifest {
  learners?: {
    learnerA?: {
      email?: string;
      password?: string;
      username?: string;
    };
  };
  routeParams?: {
    konularId?: string;
    faz?: string;
    isoHafta?: string;
    examId?: string;
    dersSlug?: string;
    konuSlug?: string;
    notlarDers?: string;
    notlarKonu?: string;
    dayNumber?: string;
    postId?: string;
    username?: string;
  };
}

interface RouteTarget {
  readonly id: string;
  readonly path: string;
  readonly authRequired: boolean;
}

interface VitalSample {
  readonly routeId: string;
  readonly path: string;
  readonly viewport: string;
  readonly pass: number;
  readonly lcpMs: number | null;
  readonly cls: number | null;
  readonly inpMs: number | null;
  readonly ttfbMs: number | null;
  readonly domContentLoadedMs: number | null;
  readonly loadEventEndMs: number | null;
  readonly mapTilesBlocked: boolean;
}

const REPO_ROOT = path.resolve(__dirname, "../../..");
const SEED_MANIFEST_PATH = path.join(REPO_ROOT, ".final-stack", "seed-routes.json");
const VITALS_REPORT_PATH = path.join(REPO_ROOT, "test-results", "final", "vitals.json");
// 32 routes × 2 viewports (w375, w1440) × 4 passes = 256 samples (>= MIN_SAMPLE_COUNT 200)
const DEFAULT_SAMPLE_PASSES = 4;

function resolveSamplePasses(): number {
  const raw = process.env.KPSS_FINAL_VITALS_PASSES;
  if (!raw) return DEFAULT_SAMPLE_PASSES;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : DEFAULT_SAMPLE_PASSES;
}

function loadSeedManifest(): SeedRoutesManifest {
  if (!fs.existsSync(SEED_MANIFEST_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(SEED_MANIFEST_PATH, "utf8")) as SeedRoutesManifest;
  } catch {
    return {};
  }
}

function buildLearnerRoutes(manifest: SeedRoutesManifest): RouteTarget[] {
  const params = manifest.routeParams ?? {};
  const konularId = params.konularId ?? "sozcukte-anlam";
  const faz = params.faz ?? "temel";
  const isoHafta = params.isoHafta ?? "2026-W29";
  const examId = params.examId ?? "00000000-0000-4000-8000-000000000001";
  const dersSlug = params.dersSlug ?? "cografya";
  const konuSlug = params.konuSlug ?? "turkiyenin-cografi-konumu";
  const notlarDers = params.notlarDers ?? "cografya";
  const notlarKonu = params.notlarKonu ?? "COG-01-turkiyenin-cografi-konumu";
  const dayNumber = params.dayNumber ?? "1";
  const postId = params.postId ?? "00000000-0000-4000-8000-000000000002";
  const username = params.username ?? manifest.learners?.learnerA?.username ?? "aday-bir";

  // All 32 learner routes (30 under (app) + 2 under (auth), excluding globe-test)
  return [
    { id: "auth-giris", path: "/giris", authRequired: false },
    { id: "auth-kayit", path: "/kayit", authRequired: false },
    { id: "home", path: "/", authRequired: true },
    { id: "analiz-dersler", path: "/analiz/dersler", authRequired: true },
    { id: "analiz-istatistik", path: "/analiz/istatistik", authRequired: true },
    { id: "analiz-konular", path: "/analiz/konular", authRequired: true },
    { id: "analiz-konular-detail", path: `/analiz/konular/${konularId}`, authRequired: true },
    { id: "analiz-rapor", path: "/analiz/rapor", authRequired: true },
    { id: "analiz-rapor-faz", path: `/analiz/rapor/faz/${faz}`, authRequired: true },
    { id: "analiz-rapor-hafta", path: `/analiz/rapor/hafta/${isoHafta}`, authRequired: true },
    { id: "ayarlar", path: "/ayarlar", authRequired: true },
    { id: "denemeler", path: "/denemeler", authRequired: true },
    { id: "denemeler-yeni", path: "/denemeler/yeni", authRequired: true },
    { id: "denemeler-analiz", path: `/denemeler/${examId}/analiz`, authRequired: true },
    { id: "denemeler-duzenle", path: `/denemeler/${examId}/duzenle`, authRequired: true },
    { id: "ders-konu", path: `/ders/${dersSlug}/${konuSlug}`, authRequired: true },
    { id: "gunluk", path: "/gunluk", authRequired: true },
    { id: "koc", path: "/koc", authRequired: true },
    { id: "notlar", path: "/notlar", authRequired: true },
    { id: "notlar-ders", path: `/notlar/${notlarDers}`, authRequired: true },
    { id: "notlar-ders-konu", path: `/notlar/${notlarDers}/${notlarKonu}`, authRequired: true },
    { id: "oyun", path: "/oyun", authRequired: true },
    { id: "oyun-hizli-tur", path: "/oyun/hizli-tur", authRequired: true },
    { id: "program", path: "/program", authRequired: true },
    { id: "program-day", path: `/program/${dayNumber}`, authRequired: true },
    { id: "sosyal", path: "/sosyal", authRequired: true },
    { id: "sosyal-bildirimler", path: "/sosyal/bildirimler", authRequired: true },
    { id: "sosyal-gonderi", path: `/sosyal/gonderi/${postId}`, authRequired: true },
    { id: "sosyal-kesfet", path: "/sosyal/kesfet", authRequired: true },
    { id: "sosyal-profil", path: `/sosyal/profil/${username}`, authRequired: true },
    { id: "tekrarlar", path: "/tekrarlar", authRequired: true },
    { id: "yanlislar", path: "/yanlislar", authRequired: true },
  ];
}

async function installWebVitalsObserver(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const store = {
      lcpMs: null as number | null,
      cls: 0,
      inpMs: 0,
    };
    (window as unknown as { __kpssVitals?: typeof store }).__kpssVitals = store;

    try {
      const lcpObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) {
          store.lcpMs = Math.round(last.startTime * 100) / 100;
        }
      });
      lcpObserver.observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      // LCP unsupported in environment
    }

    try {
      const clsObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
          if (!shift.hadRecentInput && typeof shift.value === "number") {
            store.cls = Math.round((store.cls + shift.value) * 10_000) / 10_000;
          }
        }
      });
      clsObserver.observe({ type: "layout-shift", buffered: true });
    } catch {
      // CLS unsupported
    }

    try {
      const eventObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration > store.inpMs) {
            store.inpMs = Math.round(entry.duration * 100) / 100;
          }
        }
      });
      eventObserver.observe({ type: "event", buffered: true } as PerformanceObserverInit);
    } catch {
      // Event Timing unsupported
    }
  });
}

async function blockExternalMapTiler(page: Page): Promise<void> {
  await page.route("**/*api.maptiler.com/**", (route) => route.abort("blockedbyclient"));
}

async function loginThroughGiris(page: Page, manifest: SeedRoutesManifest): Promise<void> {
  const email = manifest.learners?.learnerA?.email ?? "aday1@kpss.local";
  const password = manifest.learners?.learnerA?.password ?? "KpssFinal!2026A";

  await page.goto("/giris", { waitUntil: "domcontentloaded" });
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/giris"), { timeout: 20_000 }),
    page.locator('button[type="submit"]').click(),
  ]);
}

function mergeVitalsIntoReport(newSamples: VitalSample[], passesPerViewport: number): void {
  fs.mkdirSync(path.dirname(VITALS_REPORT_PATH), { recursive: true });
  let existing: VitalSample[] = [];
  if (fs.existsSync(VITALS_REPORT_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(VITALS_REPORT_PATH, "utf8")) as {
        samples?: VitalSample[];
      };
      if (Array.isArray(parsed.samples)) {
        existing = parsed.samples;
      }
    } catch {
      existing = [];
    }
  }

  const updatedViewports = new Set(newSamples.map((s) => s.viewport));
  const retained = existing.filter((s) => !updatedViewports.has(s.viewport));
  const key = (s: VitalSample) => `${s.viewport}::${s.pass ?? 1}::${s.routeId}`;
  const byKey = new Map<string, VitalSample>();
  for (const s of retained) byKey.set(key(s), s);
  for (const s of newSamples) byKey.set(key(s), s);

  const merged = Array.from(byKey.values());
  fs.writeFileSync(
    VITALS_REPORT_PATH,
    `${JSON.stringify(
      {
        reportVersion: "1.0.0",
        label: "INDICATIVE_LOCAL",
        capturedAt: new Date().toISOString(),
        thresholds: {
          lcpMs: 2500,
          inpMs: 200,
          cls: 0.1,
        },
        passesPerViewport,
        sampleCount: merged.length,
        samples: merged,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

test.describe("FP-PERF: Web Vitals & Navigation Timing (LCP / CLS / INP / TTFB)", () => {
  test("captures LCP, CLS, INP approximation and navigation timing across all 32 learner routes", async ({
    browser,
  }, testInfo) => {
    // D-FP-2 / FP-PERF: run vitals at w375 (4x CPU throttle) and w1440 only
    test.skip(
      !["w375", "w1440"].includes(testInfo.project.name),
      `Vitals run only on w375 and w1440 (skipping ${testInfo.project.name})`,
    );

    const samplePasses = resolveSamplePasses();
    test.setTimeout(Math.max(120_000, samplePasses * 90_000));

    const manifest = loadSeedManifest();
    const routes = buildLearnerRoutes(manifest);
    const viewport = testInfo.project.name === "w375" ? { width: 375, height: 812 } : { width: 1440, height: 900 };
    const collected: VitalSample[] = [];

    // 1. Unauthenticated routes (/giris, /kayit)
    const anonContext = await browser.newContext({
      viewport,
      baseURL: testInfo.project.use.baseURL,
    });
    const anonPage = await anonContext.newPage();
    await blockExternalMapTiler(anonPage);
    await installWebVitalsObserver(anonPage);

    if (testInfo.project.name === "w375") {
      const cdp = await anonContext.newCDPSession(anonPage);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }

    const unauthRoutes = routes.filter((r) => !r.authRequired);
    for (let pass = 1; pass <= samplePasses; pass += 1) {
      for (const route of unauthRoutes) {
        const sample = await measureRouteVitals(anonPage, route, testInfo.project.name, pass);
        collected.push(sample);
      }
    }
    await anonContext.close();

    // 2. Authenticated routes (30 (app) routes)
    const authContext = await browser.newContext({
      viewport,
      baseURL: testInfo.project.use.baseURL,
    });
    const authPage = await authContext.newPage();
    await blockExternalMapTiler(authPage);
    await installWebVitalsObserver(authPage);

    if (testInfo.project.name === "w375") {
      const cdp = await authContext.newCDPSession(authPage);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }

    await loginThroughGiris(authPage, manifest);

    const authRoutes = routes.filter((r) => r.authRequired);
    for (let pass = 1; pass <= samplePasses; pass += 1) {
      for (const route of authRoutes) {
        const sample = await measureRouteVitals(authPage, route, testInfo.project.name, pass);
        collected.push(sample);
      }
    }
    await authContext.close();

    mergeVitalsIntoReport(collected, samplePasses);

    expect(collected.length).toBe(routes.length * samplePasses);
    if (samplePasses >= DEFAULT_SAMPLE_PASSES) {
      expect(collected.length * 2).toBeGreaterThanOrEqual(200);
    }
    for (const sample of collected) {
      expect(sample.ttfbMs).not.toBeNull();
      expect(sample.ttfbMs!).toBeGreaterThanOrEqual(0);
    }
  });
});

async function measureRouteVitals(
  page: Page,
  route: RouteTarget,
  viewportName: string,
  pass: number,
): Promise<VitalSample> {
  await page.goto(route.path, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});

  // Trigger a benign interaction so Event Timing captures an INP sample
  await page.keyboard.press("Tab").catch(() => {});
  await page.waitForTimeout(250);

  const metrics = await page.evaluate(() => {
    const store = (window as unknown as {
      __kpssVitals?: { lcpMs: number | null; cls: number; inpMs: number };
    }).__kpssVitals;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;

    return {
      lcpMs: store?.lcpMs ?? null,
      cls: store?.cls ?? 0,
      inpMs: store?.inpMs ?? 0,
      ttfbMs: nav ? Math.max(0, Math.round((nav.responseStart - nav.requestStart) * 100) / 100) : null,
      domContentLoadedMs: nav
        ? Math.max(0, Math.round((nav.domContentLoadedEventEnd - nav.startTime) * 100) / 100)
        : null,
      loadEventEndMs: nav ? Math.max(0, Math.round((nav.loadEventEnd - nav.startTime) * 100) / 100) : null,
    };
  });

  return {
    routeId: route.id,
    path: route.path,
    viewport: viewportName,
    pass,
    lcpMs: metrics.lcpMs,
    cls: metrics.cls,
    inpMs: metrics.inpMs,
    ttfbMs: metrics.ttfbMs,
    domContentLoadedMs: metrics.domContentLoadedMs,
    loadEventEndMs: metrics.loadEventEndMs,
    mapTilesBlocked: route.path.startsWith("/notlar") || route.path.startsWith("/ders"),
  };
}
