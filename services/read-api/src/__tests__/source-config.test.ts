/**
 * W4-D — the outbound source-client configuration: server-only, ZERO fallback, fail closed. Every value used here is an
 * arbitrary SYNTHETIC test value; no real credential, URL or identifier appears.
 */

import { describe, expect, it } from "vitest";

import {
  MAX_SOURCE_ATTEMPTS_CEILING,
  resolvePlatformApiBaseUrl,
  resolvePlatformServiceSecret,
  resolvePlatformSourceConfig,
  resolveSourceMaxAttempts,
  resolveSourceTimeoutMs,
} from "../index.js";

const VALID = {
  KPSS_PLATFORM_API_BASE_URL: "http://127.0.0.1:8080",
  KPSS_PLATFORM_SERVICE_SECRET: "synthetic-w4d-config-credential",
  READ_API_SOURCE_TIMEOUT_MS: "1500",
  READ_API_SOURCE_MAX_ATTEMPTS: "3",
};

const without = (name: keyof typeof VALID): Record<string, string> => Object.fromEntries(Object.entries(VALID).filter(([key]) => key !== name));

describe("W4-D source config — a valid configuration loads", () => {
  it("resolves exactly the four settings", () => {
    expect(resolvePlatformSourceConfig(VALID)).toEqual({
      baseUrl: "http://127.0.0.1:8080",
      credential: "synthetic-w4d-config-credential",
      timeoutMs: 1500,
      maxAttempts: 3,
    });
  });

  it("trims surrounding whitespace of every value (secret managers often append a newline)", () => {
    const cfg = resolvePlatformSourceConfig({
      KPSS_PLATFORM_API_BASE_URL: "  https://platform.internal.example:8443/api  ",
      KPSS_PLATFORM_SERVICE_SECRET: "synthetic-credential\n",
      READ_API_SOURCE_TIMEOUT_MS: " 20 ",
      READ_API_SOURCE_MAX_ATTEMPTS: " 1 ",
    });
    expect(cfg).toEqual({ baseUrl: "https://platform.internal.example:8443/api", credential: "synthetic-credential", timeoutMs: 20, maxAttempts: 1 });
  });
});

describe("W4-D source config — zero fallback: every setting is required and nothing else is consulted", () => {
  it("resolvePlatformSourceConfig({}) fails closed", () => {
    expect(() => resolvePlatformSourceConfig({})).toThrow();
  });

  it.each(Object.keys(VALID) as Array<keyof typeof VALID>)("a missing %s is rejected and named", (name) => {
    expect(() => resolvePlatformSourceConfig(without(name))).toThrow(new RegExp(name));
  });

  it("a blank value counts as missing", () => {
    for (const name of Object.keys(VALID) as Array<keyof typeof VALID>) {
      expect(() => resolvePlatformSourceConfig({ ...VALID, [name]: "   " }), name).toThrow(new RegExp(name));
    }
  });

  it("the base URL has NO fallback to any other variable (browser/NEXT_PUBLIC, another owner, a generic name)", () => {
    for (const other of [
      "NEXT_PUBLIC_KPSS_PLATFORM_API_BASE_URL",
      "NEXT_PUBLIC_API_BASE_URL",
      "PROGRESS_API_BASE_URL",
      "PLANNER_API_BASE_URL",
      "PLATFORM_API_BASE_URL",
      "API_BASE_URL",
      "KPSS_PLATFORM_URL",
      "KPSS_PLATFORM_BASE_URL",
    ]) {
      expect(() => resolvePlatformApiBaseUrl({ [other]: "http://127.0.0.1:8080" }), other).toThrow(/KPSS_PLATFORM_API_BASE_URL is required/);
    }
  });

  it("the credential has NO fallback: not the Progress secret, not the platform's Stage-0 universal secret, not a generic name", () => {
    for (const other of [
      "PROGRESS_SERVICE_SECRET",
      "PLANNER_SERVICE_SECRET",
      "KPSS_PLATFORM_LEGACY_SERVICE_SECRET",
      "KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON",
      "SERVICE_SECRET",
      "INTERNAL_SERVICE_SECRET",
      "NEXT_PUBLIC_KPSS_PLATFORM_SERVICE_SECRET",
    ]) {
      expect(() => resolvePlatformServiceSecret({ [other]: "synthetic-other-credential" }), other).toThrow(/KPSS_PLATFORM_SERVICE_SECRET is required/);
    }
  });

  it("a present Progress credential and base URL never leak into the platform configuration", () => {
    const cfg = resolvePlatformSourceConfig({
      ...VALID,
      PROGRESS_SERVICE_SECRET: "synthetic-progress-credential",
      PROGRESS_API_BASE_URL: "http://127.0.0.1:9999",
      KPSS_PLATFORM_LEGACY_SERVICE_SECRET: "synthetic-legacy-universal",
    });
    expect(JSON.stringify(cfg)).not.toMatch(/progress|legacy|9999/i);
    expect(cfg.credential).toBe(VALID.KPSS_PLATFORM_SERVICE_SECRET);
    expect(cfg.baseUrl).toBe(VALID.KPSS_PLATFORM_API_BASE_URL);
  });
});

describe("W4-D source config — the base URL fails closed", () => {
  it.each([
    ["not a url", /not a valid URL/],
    ["127.0.0.1:8080", /./],
    ["ftp://platform.example", /http\(s\)/],
    ["file:///etc/passwd", /http\(s\)/],
    ["javascript:alert(1)", /http\(s\)/],
    ["http://user:pass@platform.example", /credentials/],
    ["http://platform.example/?token=x", /query or a fragment/],
    ["http://platform.example/#frag", /query or a fragment/],
  ])("rejects %s", (value, message) => {
    expect(() => resolvePlatformApiBaseUrl({ KPSS_PLATFORM_API_BASE_URL: value })).toThrow(message);
  });

  it("accepts http and https, with or without a path prefix", () => {
    for (const value of ["http://127.0.0.1:8080", "https://platform.example", "https://platform.example/internal/", "http://localhost:3000/a/b"]) {
      expect(resolvePlatformApiBaseUrl({ KPSS_PLATFORM_API_BASE_URL: value }), value).toBe(value);
    }
  });

  it("an error never echoes the configured value (a URL may embed a credential)", () => {
    for (const value of ["http://user:pass-0xC0FFEE@platform.example", "ftp://secret-host-0xC0FFEE", "http://x/?token=0xC0FFEE"]) {
      let message = "";
      try {
        resolvePlatformApiBaseUrl({ KPSS_PLATFORM_API_BASE_URL: value });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).not.toBe("");
      expect(message).not.toContain("0xC0FFEE");
    }
  });
});

describe("W4-D source config — the timeout and the attempt bound are explicit positive integers", () => {
  it.each(["", "abc", "0", "-5", "1.5", "1e3", "0x10", "+5", "007", "2147483648", "NaN", "Infinity"])("timeout %j is rejected", (value) => {
    expect(() => resolveSourceTimeoutMs({ READ_API_SOURCE_TIMEOUT_MS: value }), value).toThrow(/READ_API_SOURCE_TIMEOUT_MS/);
  });

  it("accepts positive integers up to the runtime's timer limit", () => {
    expect(resolveSourceTimeoutMs({ READ_API_SOURCE_TIMEOUT_MS: "1" })).toBe(1);
    expect(resolveSourceTimeoutMs({ READ_API_SOURCE_TIMEOUT_MS: "2147483647" })).toBe(2147483647);
  });

  it.each(["", "abc", "0", "-1", "2.5", "1e1", "0x2", "+3", "011", String(MAX_SOURCE_ATTEMPTS_CEILING + 1), "999999"])("attempts %j is rejected", (value) => {
    expect(() => resolveSourceMaxAttempts({ READ_API_SOURCE_MAX_ATTEMPTS: value }), value).toThrow(/READ_API_SOURCE_MAX_ATTEMPTS/);
  });

  it("accepts 1 (no retry) up to the safety ceiling, which is not a default", () => {
    expect(resolveSourceMaxAttempts({ READ_API_SOURCE_MAX_ATTEMPTS: "1" })).toBe(1);
    expect(resolveSourceMaxAttempts({ READ_API_SOURCE_MAX_ATTEMPTS: String(MAX_SOURCE_ATTEMPTS_CEILING) })).toBe(MAX_SOURCE_ATTEMPTS_CEILING);
    expect(() => resolveSourceMaxAttempts({})).toThrow(/is required/);
    expect(() => resolveSourceTimeoutMs({})).toThrow(/is required/);
  });
});
