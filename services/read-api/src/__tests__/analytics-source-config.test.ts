/**
 * W4-N — the Analytics destination's configuration: server-only, ZERO fallback, fail closed, and DISTINCT from every other
 * destination credential (platform, Progress, Planner, Exams). The W4-N review-item source adds NO variable (it is a second
 * route of the Progress destination). Every value is an arbitrary SYNTHETIC test value.
 */

import { describe, expect, it } from "vitest";

import {
  resolveAnalyticsApiBaseUrl,
  resolveAnalyticsSourceConfig,
  resolvePlatformServiceSecret,
  resolveProgressSourceConfig,
  resolveReadApiAnalyticsServiceSecret,
  resolveReadApiExamsServiceSecret,
  resolveReadApiPlannerServiceSecret,
  resolveReadApiProgressServiceSecret,
} from "../index.js";

const VALID = {
  ANALYTICS_API_BASE_URL: "http://127.0.0.1:3009",
  READ_API_ANALYTICS_SERVICE_SECRET: "synthetic-w4n-config-analytics-credential",
  READ_API_SOURCE_TIMEOUT_MS: "1500",
  READ_API_SOURCE_MAX_ATTEMPTS: "3",
};

const without = (name: keyof typeof VALID): Record<string, string> => Object.fromEntries(Object.entries(VALID).filter(([key]) => key !== name));

describe("W4-N Analytics config", () => {
  it("resolves exactly the four settings (timeout and attempts are the SHARED source settings), trimmed, keeping a base path", () => {
    expect(resolveAnalyticsSourceConfig(VALID)).toEqual({ baseUrl: "http://127.0.0.1:3009", credential: "synthetic-w4n-config-analytics-credential", timeoutMs: 1500, maxAttempts: 3 });
    expect(
      resolveAnalyticsSourceConfig({ ...VALID, ANALYTICS_API_BASE_URL: "  https://analytics.internal.example:8443/api/ ", READ_API_ANALYTICS_SERVICE_SECRET: " s \n" }),
    ).toMatchObject({
      baseUrl: "https://analytics.internal.example:8443/api/",
      credential: "s",
    });
  });

  it.each(Object.keys(VALID) as Array<keyof typeof VALID>)("a missing or blank %s is rejected and named (zero fallback)", (name) => {
    expect(() => resolveAnalyticsSourceConfig(without(name))).toThrow(new RegExp(name));
    expect(() => resolveAnalyticsSourceConfig({ ...VALID, [name]: "   " })).toThrow(new RegExp(name));
  });

  it("never falls back to another destination's or the Analytics owner's own variables", () => {
    for (const other of ["ANALYTICS_SERVICE_SECRET", "READ_API_EXAMS_SERVICE_SECRET", "READ_API_PLANNER_SERVICE_SECRET", "READ_API_PROGRESS_SERVICE_SECRET", "KPSS_PLATFORM_SERVICE_SECRET", "SERVICE_SECRET"]) {
      expect(() => resolveReadApiAnalyticsServiceSecret({ [other]: "synthetic-other-credential" }), other).toThrow(/READ_API_ANALYTICS_SERVICE_SECRET is required/);
    }
    for (const other of ["EXAMS_API_BASE_URL", "PLANNER_API_BASE_URL", "PROGRESS_API_BASE_URL", "KPSS_PLATFORM_API_BASE_URL", "ANALYTICS_URL", "ANALYTICS_DATABASE_URL"]) {
      expect(() => resolveAnalyticsApiBaseUrl({ [other]: "http://127.0.0.1:3009" }), other).toThrow(/ANALYTICS_API_BASE_URL is required/);
    }
  });

  it("an invalid base URL fails closed without echoing it: not a URL, not http(s), embedded credentials, query or fragment", () => {
    for (const bad of ["not a url", "ftp://analytics.internal/", "http://user:pw@analytics.internal/", "http://analytics.internal/?x=1", "http://analytics.internal/#f"]) {
      let message = "";
      try {
        resolveAnalyticsApiBaseUrl({ ANALYTICS_API_BASE_URL: bad });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, bad).toMatch(/ANALYTICS_API_BASE_URL/);
      expect(message, bad).not.toContain(bad);
    }
  });

  it("the Analytics credential must differ from EVERY other destination credential — checked from every side, never printing a value", () => {
    const SAME = "synthetic-w4n-shared-credential";
    const cases: Array<[string, Record<string, string>]> = [
      ["analytics = exams", { ...VALID, READ_API_ANALYTICS_SERVICE_SECRET: SAME, READ_API_EXAMS_SERVICE_SECRET: ` ${SAME}\n` }],
      ["analytics = planner", { ...VALID, READ_API_ANALYTICS_SERVICE_SECRET: SAME, READ_API_PLANNER_SERVICE_SECRET: SAME }],
      ["analytics = progress", { ...VALID, READ_API_ANALYTICS_SERVICE_SECRET: SAME, READ_API_PROGRESS_SERVICE_SECRET: SAME }],
      ["analytics = platform", { ...VALID, READ_API_ANALYTICS_SERVICE_SECRET: SAME, KPSS_PLATFORM_SERVICE_SECRET: SAME }],
    ];
    for (const [label, env] of cases) {
      let message = "";
      try {
        resolveAnalyticsSourceConfig(env);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, label).toMatch(/different credentials/);
      expect(message, label).toMatch(/READ_API_ANALYTICS_SERVICE_SECRET/);
      expect(message, label).not.toContain(SAME);
    }
    // the same rule from every other resolver
    expect(() => resolveReadApiExamsServiceSecret({ READ_API_EXAMS_SERVICE_SECRET: SAME, READ_API_ANALYTICS_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    expect(() => resolveReadApiPlannerServiceSecret({ READ_API_PLANNER_SERVICE_SECRET: SAME, READ_API_ANALYTICS_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    expect(() => resolveReadApiProgressServiceSecret({ READ_API_PROGRESS_SERVICE_SECRET: SAME, READ_API_ANALYTICS_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    expect(() => resolvePlatformServiceSecret({ KPSS_PLATFORM_SERVICE_SECRET: SAME, READ_API_ANALYTICS_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    // five distinct credentials are fine
    expect(() =>
      resolveAnalyticsSourceConfig({
        ...VALID,
        READ_API_EXAMS_SERVICE_SECRET: "synthetic-exams",
        READ_API_PLANNER_SERVICE_SECRET: "synthetic-planner",
        READ_API_PROGRESS_SERVICE_SECRET: "synthetic-progress",
        KPSS_PLATFORM_SERVICE_SECRET: "synthetic-platform",
      }),
    ).not.toThrow();
  });

  it("the review-item source needs NO variable of its own: the Progress settings alone configure it (one destination, one pair credential)", () => {
    const progress = resolveProgressSourceConfig({
      PROGRESS_API_BASE_URL: "http://127.0.0.1:3002",
      READ_API_PROGRESS_SERVICE_SECRET: "synthetic-w4n-progress",
      READ_API_SOURCE_TIMEOUT_MS: "1500",
      READ_API_SOURCE_MAX_ATTEMPTS: "3",
    });
    expect(Object.keys(progress).sort()).toEqual(["baseUrl", "credential", "maxAttempts", "timeoutMs"]);
  });
});
