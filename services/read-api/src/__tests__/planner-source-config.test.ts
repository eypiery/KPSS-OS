/**
 * W4-L — the Planner destination's configuration: server-only, ZERO fallback, fail closed, and DISTINCT from every other
 * destination credential (platform, Progress). Every value is an arbitrary SYNTHETIC test value.
 */

import { describe, expect, it } from "vitest";

import {
  resolvePlannerApiBaseUrl,
  resolvePlannerSourceConfig,
  resolvePlatformServiceSecret,
  resolveReadApiPlannerServiceSecret,
  resolveReadApiProgressServiceSecret,
} from "../index.js";

const VALID = {
  PLANNER_API_BASE_URL: "http://127.0.0.1:3007",
  READ_API_PLANNER_SERVICE_SECRET: "synthetic-w4l-config-planner-credential",
  READ_API_SOURCE_TIMEOUT_MS: "1500",
  READ_API_SOURCE_MAX_ATTEMPTS: "3",
};

const without = (name: keyof typeof VALID): Record<string, string> => Object.fromEntries(Object.entries(VALID).filter(([key]) => key !== name));

describe("W4-L Planner config", () => {
  it("resolves exactly the four settings (timeout and attempts are the SHARED source settings), trimmed, keeping a base path", () => {
    expect(resolvePlannerSourceConfig(VALID)).toEqual({ baseUrl: "http://127.0.0.1:3007", credential: "synthetic-w4l-config-planner-credential", timeoutMs: 1500, maxAttempts: 3 });
    expect(resolvePlannerSourceConfig({ ...VALID, PLANNER_API_BASE_URL: "  https://planner.internal.example:8443/api/ ", READ_API_PLANNER_SERVICE_SECRET: " s \n" })).toMatchObject({
      baseUrl: "https://planner.internal.example:8443/api/",
      credential: "s",
    });
  });

  it.each(Object.keys(VALID) as Array<keyof typeof VALID>)("a missing or blank %s is rejected and named (zero fallback)", (name) => {
    expect(() => resolvePlannerSourceConfig(without(name))).toThrow(new RegExp(name));
    expect(() => resolvePlannerSourceConfig({ ...VALID, [name]: "   " })).toThrow(new RegExp(name));
  });

  it("never falls back to another destination's or the Planner's own variables", () => {
    for (const other of ["PLANNER_SERVICE_SECRET", "READ_API_PROGRESS_SERVICE_SECRET", "KPSS_PLATFORM_SERVICE_SECRET", "SERVICE_SECRET"]) {
      expect(() => resolveReadApiPlannerServiceSecret({ [other]: "synthetic-other-credential" }), other).toThrow(/READ_API_PLANNER_SERVICE_SECRET is required/);
    }
    for (const other of ["PROGRESS_API_BASE_URL", "KPSS_PLATFORM_API_BASE_URL", "PLANNER_URL"]) {
      expect(() => resolvePlannerApiBaseUrl({ [other]: "http://127.0.0.1:3007" }), other).toThrow(/PLANNER_API_BASE_URL is required/);
    }
  });

  it("an invalid base URL fails closed without echoing it: not a URL, not http(s), embedded credentials, query or fragment", () => {
    for (const bad of ["not a url", "ftp://planner.internal/", "http://user:pw@planner.internal/", "http://planner.internal/?x=1", "http://planner.internal/#f"]) {
      let message = "";
      try {
        resolvePlannerApiBaseUrl({ PLANNER_API_BASE_URL: bad });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, bad).toMatch(/PLANNER_API_BASE_URL/);
      expect(message, bad).not.toContain(bad);
    }
  });

  it("the Planner credential must differ from BOTH other destination credentials — checked from every side, never printing a value", () => {
    const SAME = "synthetic-w4l-shared-credential";
    const cases: Array<[string, Record<string, string>]> = [
      ["planner = progress", { ...VALID, READ_API_PLANNER_SERVICE_SECRET: SAME, READ_API_PROGRESS_SERVICE_SECRET: ` ${SAME}\n` }],
      ["planner = platform", { ...VALID, READ_API_PLANNER_SERVICE_SECRET: SAME, KPSS_PLATFORM_SERVICE_SECRET: SAME }],
    ];
    for (const [label, env] of cases) {
      let message = "";
      try {
        resolvePlannerSourceConfig(env);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, label).toMatch(/different credentials/);
      expect(message, label).toMatch(/READ_API_PLANNER_SERVICE_SECRET/);
      expect(message, label).not.toContain(SAME);
    }
    // the same rule from the other resolvers
    expect(() => resolveReadApiProgressServiceSecret({ READ_API_PROGRESS_SERVICE_SECRET: SAME, READ_API_PLANNER_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    expect(() => resolvePlatformServiceSecret({ KPSS_PLATFORM_SERVICE_SECRET: SAME, READ_API_PLANNER_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    // three distinct credentials are fine
    expect(() =>
      resolvePlannerSourceConfig({ ...VALID, READ_API_PROGRESS_SERVICE_SECRET: "synthetic-progress", KPSS_PLATFORM_SERVICE_SECRET: "synthetic-platform" }),
    ).not.toThrow();
  });
});
