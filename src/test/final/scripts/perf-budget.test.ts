import fs from "node:fs";
import path from "node:path";
import { createServerClient } from "@supabase/ssr";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  BUDGET_SOURCE_PATTERN,
  CANONICAL_O36_ROW_IDS,
  MEASURED_BUDGETS,
  MIN_SAMPLE_COUNT,
  PERF_REPORT_LABEL,
  computeNearestRankPercentile,
  evaluateBudgetSamples,
} from "../../../../scripts/final/budgets";
import {
  buildPerfReportFromMeasurements,
  buildSupabaseSessionCookies,
  formatSupabaseCookieHeader,
  measureCoreRoutesTtfb,
  resolveCorePerfRoutes,
  runFixedConcurrencyLoad,
  type StubSessionBundle,
} from "../../../../scripts/final/perf-budget";
import { REPO_ROOT } from "../../../../scripts/final/stack-topology.mjs";

describe("FP-PERF: Performance budgets and nearest-rank percentile maths", () => {
  it("1. computes nearest-rank percentiles accurately on known arrays (p95 of 1..100 == 95)", () => {
    const oneToHundred = Array.from({ length: 100 }, (_, i) => i + 1);
    // Shuffled copy to verify order-independence
    const reversed = [...oneToHundred].reverse();

    expect(computeNearestRankPercentile(oneToHundred, 95)).toBe(95);
    expect(computeNearestRankPercentile(reversed, 95)).toBe(95);
    expect(computeNearestRankPercentile(oneToHundred, 50)).toBe(50);
    expect(computeNearestRankPercentile(oneToHundred, 99)).toBe(99);
    expect(computeNearestRankPercentile(oneToHundred, 100)).toBe(100);
    expect(computeNearestRankPercentile([42], 95)).toBe(42);

    expect(() => computeNearestRankPercentile([], 95)).toThrow();
    expect(() => computeNearestRankPercentile([1, 2], 0)).toThrow();
    expect(() => computeNearestRankPercentile([1, 2], 101)).toThrow();
  });

  it("2. every budget cites a §O36 row or design-rule source and declares kind MEASURED | PROXY", () => {
    expect(MEASURED_BUDGETS.length).toBeGreaterThanOrEqual(10);

    for (const budget of MEASURED_BUDGETS) {
      expect(
        BUDGET_SOURCE_PATTERN.test(budget.source),
        `Budget ${budget.id} has invalid source '${budget.source}'`,
      ).toBe(true);
      expect(
        /^§O36 #\d+(-[a-z]+)?|^design-rule:(LCP|INP|CLS)$/.test(budget.source),
        `Budget ${budget.id} source '${budget.source}' failed brief regex`,
      ).toBe(true);
      expect(["MEASURED", "PROXY"]).toContain(budget.kind);
      expect(budget.minSamples).toBe(MIN_SAMPLE_COUNT);
      expect(budget.minSamples).toBe(200);
    }

    const coreTtfb = MEASURED_BUDGETS.find((b) => b.id === "o36-2-core-ttfb");
    expect(coreTtfb?.kind).toBe("PROXY");
    expect(coreTtfb?.source).toBe("§O36 #2");
  });

  it("3. enforces INDICATIVE_LOCAL label, commit, and >= 200 sample requirement (smaller is INSUFFICIENT_SAMPLE, never PASS)", () => {
    const coreBudget = MEASURED_BUDGETS.find((b) => b.id === "o36-2-core-ttfb")!;

    // 199 fast samples must NEVER pass
    const underSampled = evaluateBudgetSamples(coreBudget, Array.from({ length: 199 }, () => 25));
    expect(underSampled.status).toBe("INSUFFICIENT_SAMPLE");
    expect(underSampled.sampleCount).toBe(199);
    expect(underSampled.label).toBe("INDICATIVE_LOCAL");

    // 200 fast samples pass
    const sufficientPass = evaluateBudgetSamples(coreBudget, Array.from({ length: 200 }, () => 120));
    expect(sufficientPass.status).toBe("PASS");
    expect(sufficientPass.sampleCount).toBe(200);
    expect(sufficientPass.measuredValue).toBe(120);

    // 200 slow samples miss (never fake pass)
    const sufficientMiss = evaluateBudgetSamples(coreBudget, Array.from({ length: 200 }, () => 650));
    expect(sufficientMiss.status).toBe("MISS");
    expect(sufficientMiss.measuredValue).toBe(650);

    const report = buildPerfReportFromMeasurements({
      commit: "deadbeef1234",
      sampleCountTarget: 200,
      concurrency: 4,
      measurementsByBudgetId: {
        "o36-2-core-ttfb": { samples: Array.from({ length: 50 }, () => 20) },
        "o36-3-learning-mutation": { samples: Array.from({ length: 200 }, () => 100) },
      },
    });

    expect(report.label).toBe(PERF_REPORT_LABEL);
    expect(report.label).toBe("INDICATIVE_LOCAL");
    expect(report.commit).toBe("deadbeef1234");
    expect(report.status).toBe("PARTIAL");

    const coreRow = report.budgets.find((b) => b.budgetId === "o36-2-core-ttfb");
    expect(coreRow?.status).toBe("INSUFFICIENT_SAMPLE");
    const learningRow = report.budgets.find((b) => b.budgetId === "o36-3-learning-mutation");
    expect(learningRow?.status).toBe("PASS");
  });

  it("4. every §O36 row id appears in the report with a value or its §5.2 disposition", () => {
    const report = buildPerfReportFromMeasurements({
      commit: "abc123",
      measurementsByBudgetId: {},
    });

    const reportedRowIds = report.o36Rows.map((r) => r.rowId);
    expect(reportedRowIds).toEqual([...CANONICAL_O36_ROW_IDS]);

    const byId = new Map(report.o36Rows.map((r) => [r.rowId, r]));
    expect(byId.get("1")?.disposition).toBe("EXTERNAL");
    expect(byId.get("2")?.disposition).toBe("PROXY");
    expect(byId.get("3-inv")?.disposition).toBe("COVERED_BY_CORRECTNESS_TEST");
    expect(byId.get("4-inv")?.disposition).toBe("COVERED_BY_CORRECTNESS_TEST");
    expect(byId.get("5-inv")?.disposition).toBe("NOT_EXECUTED");
    expect(byId.get("10")?.disposition).toBe("NOT_APPLICABLE");
    expect(byId.get("11-inv")?.disposition).toBe("COVERED_BY_CORRECTNESS_TEST");
    expect(byId.get("12-B")?.disposition).toBe("EXTERNAL");
    expect(byId.get("12-Q")?.disposition).toBe("NOT_APPLICABLE");
    expect(byId.get("LCP")?.disposition).toBe("MEASURED");
    expect(byId.get("INP")?.disposition).toBe("MEASURED");
    expect(byId.get("CLS")?.disposition).toBe("MEASURED");
  });

  it("5. fixed-concurrency load runner executes exactly N tasks with bounded concurrency", async () => {
    let active = 0;
    let peak = 0;
    const results = await runFixedConcurrencyLoad({
      count: 25,
      concurrency: 4,
      task: async (idx) => {
        active += 1;
        if (active > peak) peak = active;
        await new Promise((r) => setTimeout(r, 2));
        active -= 1;
        return { ok: true, durationMs: idx + 1 };
      },
    });

    expect(results).toHaveLength(25);
    expect(peak).toBeLessThanOrEqual(4);
    expect(results.map((r) => r.durationMs)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
  });

  it("6. budgets.ts and perf-budget.ts pass D-FP-17 static hygiene (no DATABASE_URL, no dynamic env, no auth-census hits)", () => {
    for (const rel of ["scripts/final/budgets.ts", "scripts/final/perf-budget.ts"]) {
      const fullPath = path.join(REPO_ROOT, rel);
      const sourceText = fs.readFileSync(fullPath, "utf8");
      const sourceFile = ts.createSourceFile(fullPath, sourceText, ts.ScriptTarget.Latest, true);
      const violations: string[] = [];

      function visit(node: ts.Node): void {
        if (ts.isIdentifier(node) && /database_url/i.test(node.text)) {
          violations.push(`Identifier containing DATABASE_URL: ${node.text}`);
        }
        if (
          (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
          (/database_url/i.test(node.text) ||
            node.text.toLowerCase() === "x-service-auth" ||
            node.text.toLowerCase() === "x-user-id" ||
            /(?:^|_)service_role(?:$|_)/i.test(node.text))
        ) {
          violations.push(`Forbidden literal in ${rel}: ${node.text}`);
        }
        if (
          ts.isElementAccessExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === "process" &&
          node.expression.name.text === "env" &&
          !ts.isStringLiteral(node.argumentExpression) &&
          !ts.isNoSubstitutionTemplateLiteral(node.argumentExpression)
        ) {
          violations.push(`Dynamic process.env access in ${rel}: ${node.getText(sourceFile)}`);
        }
        ts.forEachChild(node, visit);
      }

      visit(sourceFile);
      expect(/database_url/i.test(sourceText), `${rel} contains DATABASE_URL text`).toBe(false);
      expect(violations, `${rel} violated D-FP-17`).toEqual([]);
    }
  });

  it("7. resolveCorePerfRoutes covers all 32 learner routes (2 auth + 30 protected app, excluding /globe-test)", () => {
    const routes = resolveCorePerfRoutes();
    expect(routes).toHaveLength(32);

    const authRoutes = routes.filter((r) => !r.authRequired);
    const appRoutes = routes.filter((r) => r.authRequired);
    expect(authRoutes.map((r) => r.urlPath).sort()).toEqual(["/giris", "/kayit"]);
    expect(appRoutes).toHaveLength(30);

    for (const route of routes) {
      expect(route.urlPath).not.toContain("[");
      expect(route.urlPath).not.toContain("globe-test");
    }
  });

  it("8. buildSupabaseSessionCookies emits @supabase/ssr sb-<host>-auth-token cookies (single and chunked)", async () => {
    const stubUrl = "http://127.0.0.1:43101";
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    const mockSession = {
      access_token: "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEifQ.sig",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: expiresAt,
      refresh_token: "stub_rt_test",
      user: {
        id: "11111111-1111-4111-8111-111111111111",
        email: "aday1@kpss.local",
      },
    };

    const cookies = buildSupabaseSessionCookies(stubUrl, mockSession);
    expect(cookies).toHaveLength(1);
    expect(cookies[0].name).toBe("sb-127-auth-token");
    expect(cookies[0].value.startsWith("base64-")).toBe(true);

    const ssrClient = createServerClient(stubUrl, "local-dev-only-stub-anon-key", {
      cookies: {
        getAll: () => cookies.map((c) => ({ name: c.name, value: c.value })),
        setAll: () => {},
      },
    });
    const { data, error } = await ssrClient.auth.getSession();
    expect(error).toBeNull();
    expect(data.session?.access_token).toBe(mockSession.access_token);
    expect(data.session?.user?.id).toBe(mockSession.user.id);

    // Large payload (> 3180 bytes) splits into .0 / .1 chunks cleanly
    const largeSession = {
      ...mockSession,
      user: {
        ...mockSession.user,
        user_metadata: { padding: "x".repeat(4000) },
      },
    };
    const chunkedCookies = buildSupabaseSessionCookies(stubUrl, largeSession);
    expect(chunkedCookies.length).toBeGreaterThan(1);
    expect(chunkedCookies.map((c) => c.name)).toEqual(
      chunkedCookies.map((_, idx) => `sb-127-auth-token.${idx}`),
    );
    expect(formatSupabaseCookieHeader(chunkedCookies)).toContain("sb-127-auth-token.0=");
  });

  it("9. measureCoreRoutesTtfb probes all 32 routes >= 200 samples with auth cookie on (app) only and rejects 307 redirects", async () => {
    const routes = resolveCorePerfRoutes();
    const cookies = buildSupabaseSessionCookies("http://127.0.0.1:43101", {
      access_token: "tok",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: "rt",
      user: { id: "11111111-1111-4111-8111-111111111111" },
    });
    const session: StubSessionBundle = {
      accessToken: "tok",
      userId: "11111111-1111-4111-8111-111111111111",
      cookies,
      cookieHeader: formatSupabaseCookieHeader(cookies),
    };

    // Missing session must refuse rather than measuring 307 redirects
    const noSessionResult = await measureCoreRoutesTtfb({
      coreBaseUrl: "http://127.0.0.1:43100",
      routes,
      session: null,
      samplesPerTarget: MIN_SAMPLE_COUNT,
      concurrency: 4,
      fetchImpl: (async () => new Response("ok", { status: 200 })) as typeof fetch,
    });
    expect(noSessionResult.notExecutedReason).toMatch(/session cookie/i);

    const seenByPath = new Map<string, number>();
    const authCookieByPath = new Map<string, boolean>();

    const measured = await measureCoreRoutesTtfb({
      coreBaseUrl: "http://127.0.0.1:43100",
      routes,
      session,
      samplesPerTarget: MIN_SAMPLE_COUNT,
      concurrency: 4,
      fetchImpl: (async (input, init) => {
        const url = new URL(String(input));
        expect(init?.redirect).toBe("manual");
        const headers = new Headers(init?.headers);
        const hasCookie = (headers.get("cookie") ?? "").includes("sb-127-auth-token=");
        if (url.pathname !== "/giris" || seenByPath.has("/giris")) {
          seenByPath.set(url.pathname, (seenByPath.get(url.pathname) ?? 0) + 1);
          authCookieByPath.set(url.pathname, hasCookie);
        } else {
          // distinguish initial reachability probe from load pass? Count all and check >= 7 on /giris
          seenByPath.set(url.pathname, (seenByPath.get(url.pathname) ?? 0) + 1);
        }
        return new Response("ok", { status: 200 });
      }) as typeof fetch,
    });

    // 32 routes * 7 passes = 224 samples (>= MIN_SAMPLE_COUNT 200)
    expect(measured.notExecutedReason).toBeUndefined();
    expect(measured.samples).toHaveLength(224);
    for (const route of routes) {
      const count = seenByPath.get(route.urlPath) ?? 0;
      expect(count).toBeGreaterThanOrEqual(7);
      expect(authCookieByPath.get(route.urlPath)).toBe(route.authRequired);
    }

    const coreBudget = MEASURED_BUDGETS.find((b) => b.id === "o36-2-core-ttfb")!;
    const evalResult = evaluateBudgetSamples(coreBudget, measured.samples!);
    expect(evalResult.status).toBe("PASS");
    expect(evalResult.sampleCount).toBe(224);

    // 307 redirects must be rejected (never counted as valid TTFB samples)
    let probeDone = false;
    const redirected = await measureCoreRoutesTtfb({
      coreBaseUrl: "http://127.0.0.1:43100",
      routes,
      session,
      samplesPerTarget: MIN_SAMPLE_COUNT,
      concurrency: 4,
      fetchImpl: (async () => {
        if (!probeDone) {
          probeDone = true;
          return new Response("ok", { status: 200 });
        }
        return new Response(null, { status: 307, headers: { location: "/giris" } });
      }) as typeof fetch,
    });
    expect(redirected.samples).toEqual([]);
    expect(evaluateBudgetSamples(coreBudget, redirected.samples ?? []).status).toBe("INSUFFICIENT_SAMPLE");
  });
});
