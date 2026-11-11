/**
 * W4-M — the Exams destination's configuration: server-only, ZERO fallback, fail closed, and DISTINCT from every other
 * destination credential (platform, Progress, Planner). Every value is an arbitrary SYNTHETIC test value.
 */

import { describe, expect, it } from "vitest";

import {
  resolveExamsApiBaseUrl,
  resolveExamsSourceConfig,
  resolvePlatformServiceSecret,
  resolveReadApiExamsServiceSecret,
  resolveReadApiPlannerServiceSecret,
  resolveReadApiProgressServiceSecret,
} from "../index.js";

const VALID = {
  EXAMS_API_BASE_URL: "http://127.0.0.1:3008",
  READ_API_EXAMS_SERVICE_SECRET: "synthetic-w4m-config-exams-credential",
  READ_API_SOURCE_TIMEOUT_MS: "1500",
  READ_API_SOURCE_MAX_ATTEMPTS: "3",
};

const without = (name: keyof typeof VALID): Record<string, string> => Object.fromEntries(Object.entries(VALID).filter(([key]) => key !== name));

describe("W4-M Exams config", () => {
  it("resolves exactly the four settings (timeout and attempts are the SHARED source settings), trimmed, keeping a base path", () => {
    expect(resolveExamsSourceConfig(VALID)).toEqual({ baseUrl: "http://127.0.0.1:3008", credential: "synthetic-w4m-config-exams-credential", timeoutMs: 1500, maxAttempts: 3 });
    expect(resolveExamsSourceConfig({ ...VALID, EXAMS_API_BASE_URL: "  https://exams.internal.example:8443/api/ ", READ_API_EXAMS_SERVICE_SECRET: " s \n" })).toMatchObject({
      baseUrl: "https://exams.internal.example:8443/api/",
      credential: "s",
    });
  });

  it.each(Object.keys(VALID) as Array<keyof typeof VALID>)("a missing or blank %s is rejected and named (zero fallback)", (name) => {
    expect(() => resolveExamsSourceConfig(without(name))).toThrow(new RegExp(name));
    expect(() => resolveExamsSourceConfig({ ...VALID, [name]: "   " })).toThrow(new RegExp(name));
  });

  it("never falls back to another destination's or the Exams owner's own variables", () => {
    for (const other of ["EXAMS_SERVICE_SECRET", "READ_API_PLANNER_SERVICE_SECRET", "READ_API_PROGRESS_SERVICE_SECRET", "KPSS_PLATFORM_SERVICE_SECRET", "SERVICE_SECRET"]) {
      expect(() => resolveReadApiExamsServiceSecret({ [other]: "synthetic-other-credential" }), other).toThrow(/READ_API_EXAMS_SERVICE_SECRET is required/);
    }
    for (const other of ["PLANNER_API_BASE_URL", "PROGRESS_API_BASE_URL", "KPSS_PLATFORM_API_BASE_URL", "EXAMS_URL"]) {
      expect(() => resolveExamsApiBaseUrl({ [other]: "http://127.0.0.1:3008" }), other).toThrow(/EXAMS_API_BASE_URL is required/);
    }
  });

  it("an invalid base URL fails closed without echoing it: not a URL, not http(s), embedded credentials, query or fragment", () => {
    for (const bad of ["not a url", "ftp://exams.internal/", "http://user:pw@exams.internal/", "http://exams.internal/?x=1", "http://exams.internal/#f"]) {
      let message = "";
      try {
        resolveExamsApiBaseUrl({ EXAMS_API_BASE_URL: bad });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, bad).toMatch(/EXAMS_API_BASE_URL/);
      expect(message, bad).not.toContain(bad);
    }
  });

  it("the Exams credential must differ from EVERY other destination credential — checked from every side, never printing a value", () => {
    const SAME = "synthetic-w4m-shared-credential";
    const cases: Array<[string, Record<string, string>]> = [
      ["exams = planner", { ...VALID, READ_API_EXAMS_SERVICE_SECRET: SAME, READ_API_PLANNER_SERVICE_SECRET: ` ${SAME}\n` }],
      ["exams = progress", { ...VALID, READ_API_EXAMS_SERVICE_SECRET: SAME, READ_API_PROGRESS_SERVICE_SECRET: SAME }],
      ["exams = platform", { ...VALID, READ_API_EXAMS_SERVICE_SECRET: SAME, KPSS_PLATFORM_SERVICE_SECRET: SAME }],
    ];
    for (const [label, env] of cases) {
      let message = "";
      try {
        resolveExamsSourceConfig(env);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, label).toMatch(/different credentials/);
      expect(message, label).toMatch(/READ_API_EXAMS_SERVICE_SECRET/);
      expect(message, label).not.toContain(SAME);
    }
    // the same rule from every other resolver
    expect(() => resolveReadApiPlannerServiceSecret({ READ_API_PLANNER_SERVICE_SECRET: SAME, READ_API_EXAMS_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    expect(() => resolveReadApiProgressServiceSecret({ READ_API_PROGRESS_SERVICE_SECRET: SAME, READ_API_EXAMS_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    expect(() => resolvePlatformServiceSecret({ KPSS_PLATFORM_SERVICE_SECRET: SAME, READ_API_EXAMS_SERVICE_SECRET: SAME })).toThrow(/different credentials/);
    // four distinct credentials are fine
    expect(() =>
      resolveExamsSourceConfig({
        ...VALID,
        READ_API_PLANNER_SERVICE_SECRET: "synthetic-planner",
        READ_API_PROGRESS_SERVICE_SECRET: "synthetic-progress",
        KPSS_PLATFORM_SERVICE_SECRET: "synthetic-platform",
      }),
    ).not.toThrow();
  });
});
