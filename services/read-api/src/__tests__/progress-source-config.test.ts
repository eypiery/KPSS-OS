/**
 * W4-F — the Progress destination's configuration: server-only, ZERO fallback, fail closed, and DISTINCT from the platform
 * destination's credential. Every value is an arbitrary SYNTHETIC test value; no real credential, URL or identifier appears.
 */

import { describe, expect, it } from "vitest";

import {
  resolvePlatformServiceSecret,
  resolvePlatformSourceConfig,
  resolveProgressApiBaseUrl,
  resolveProgressSourceConfig,
  resolveReadApiProgressServiceSecret,
} from "../index.js";

const VALID = {
  PROGRESS_API_BASE_URL: "http://127.0.0.1:3005",
  READ_API_PROGRESS_SERVICE_SECRET: "synthetic-w4f-config-progress-credential",
  READ_API_SOURCE_TIMEOUT_MS: "1500",
  READ_API_SOURCE_MAX_ATTEMPTS: "3",
};

const without = (name: keyof typeof VALID): Record<string, string> => Object.fromEntries(Object.entries(VALID).filter(([key]) => key !== name));

describe("W4-F Progress config — a valid configuration loads", () => {
  it("resolves exactly the four settings (the timeout and the attempt bound are the SHARED source settings)", () => {
    expect(resolveProgressSourceConfig(VALID)).toEqual({
      baseUrl: "http://127.0.0.1:3005",
      credential: "synthetic-w4f-config-progress-credential",
      timeoutMs: 1500,
      maxAttempts: 3,
    });
  });

  it("trims surrounding whitespace of every value and keeps an optional base path prefix", () => {
    const cfg = resolveProgressSourceConfig({
      PROGRESS_API_BASE_URL: "  https://progress.internal.example:8443/api/  ",
      READ_API_PROGRESS_SERVICE_SECRET: "synthetic-credential\n",
      READ_API_SOURCE_TIMEOUT_MS: " 20 ",
      READ_API_SOURCE_MAX_ATTEMPTS: " 1 ",
    });
    expect(cfg).toEqual({ baseUrl: "https://progress.internal.example:8443/api/", credential: "synthetic-credential", timeoutMs: 20, maxAttempts: 1 });
  });
});

describe("W4-F Progress config — zero fallback: every setting is required and nothing else is consulted", () => {
  it("resolveProgressSourceConfig({}) fails closed", () => {
    expect(() => resolveProgressSourceConfig({})).toThrow();
  });

  it.each(Object.keys(VALID) as Array<keyof typeof VALID>)("a missing %s is rejected and named", (name) => {
    expect(() => resolveProgressSourceConfig(without(name))).toThrow(new RegExp(name));
  });

  it("a blank value (including an empty secret) counts as missing", () => {
    for (const name of Object.keys(VALID) as Array<keyof typeof VALID>) {
      expect(() => resolveProgressSourceConfig({ ...VALID, [name]: "   " }), name).toThrow(new RegExp(name));
      expect(() => resolveProgressSourceConfig({ ...VALID, [name]: "" }), name).toThrow(new RegExp(name));
    }
  });

  it("the base URL has NO fallback: not the platform's, not a browser/NEXT_PUBLIC name, not another owner's, not a generic name", () => {
    for (const other of [
      "KPSS_PLATFORM_API_BASE_URL",
      "NEXT_PUBLIC_PROGRESS_API_BASE_URL",
      "NEXT_PUBLIC_API_BASE_URL",
      "PLANNER_API_BASE_URL",
      "ANALYTICS_API_BASE_URL",
      "PROGRESS_BASE_URL",
      "PROGRESS_URL",
      "API_BASE_URL",
    ]) {
      expect(() => resolveProgressApiBaseUrl({ [other]: "http://127.0.0.1:3005" }), other).toThrow(/PROGRESS_API_BASE_URL is required/);
    }
  });

  it("the credential has NO fallback: not Progress's own Stage-0 secret name, not the platform's credential, not a generic name", () => {
    for (const other of [
      "PROGRESS_SERVICE_SECRET", // the ambiguous callee-side name: Progress's OWN Stage-0 universal secret
      "PROGRESS_API_SERVICE_SECRET",
      "PROGRESS_SERVICE_AUTH_CALLERS_JSON",
      "KPSS_PLATFORM_SERVICE_SECRET",
      "KPSS_PLATFORM_LEGACY_SERVICE_SECRET",
      "PLANNER_SERVICE_SECRET",
      "INTERNAL_SERVICE_SECRET",
      "SERVICE_SECRET",
      "NEXT_PUBLIC_READ_API_PROGRESS_SERVICE_SECRET",
      "NEXT_PUBLIC_PROGRESS_SERVICE_SECRET",
    ]) {
      expect(() => resolveReadApiProgressServiceSecret({ [other]: "synthetic-other-credential" }), other).toThrow(/READ_API_PROGRESS_SERVICE_SECRET is required/);
    }
  });

  it("with PROGRESS_SERVICE_SECRET set but the destination secret missing, the whole configuration STILL fails closed", () => {
    expect(() => resolveProgressSourceConfig({ ...without("READ_API_PROGRESS_SERVICE_SECRET"), PROGRESS_SERVICE_SECRET: "synthetic-progress-stage0-secret" })).toThrow(
      /READ_API_PROGRESS_SERVICE_SECRET is required/,
    );
  });

  it("neither a present platform configuration nor Progress's own names leak into the Progress configuration", () => {
    const cfg = resolveProgressSourceConfig({
      ...VALID,
      KPSS_PLATFORM_API_BASE_URL: "http://127.0.0.1:8080",
      KPSS_PLATFORM_SERVICE_SECRET: "synthetic-platform-credential",
      PROGRESS_SERVICE_SECRET: "synthetic-progress-stage0-secret",
      INTERNAL_SERVICE_SECRET: "synthetic-internal",
      SERVICE_SECRET: "synthetic-generic",
    });
    expect(JSON.stringify(cfg)).not.toMatch(/platform|stage0|internal|generic|8080/i);
    expect(cfg.credential).toBe(VALID.READ_API_PROGRESS_SERVICE_SECRET);
    expect(cfg.baseUrl).toBe(VALID.PROGRESS_API_BASE_URL);
  });
});

describe("W4-F Progress config — the base URL fails closed", () => {
  it.each([
    ["not a url", /not a valid URL/],
    ["127.0.0.1:3005", /./],
    ["ftp://progress.example", /http\(s\)/],
    ["file:///etc/passwd", /http\(s\)/],
    ["javascript:alert(1)", /http\(s\)/],
    ["http://user:pass@progress.example", /credentials/],
    ["http://progress.example/?token=x", /query or a fragment/],
    ["http://progress.example/#frag", /query or a fragment/],
  ])("rejects %s", (value, message) => {
    expect(() => resolveProgressApiBaseUrl({ PROGRESS_API_BASE_URL: value })).toThrow(message);
  });

  it("accepts http and https, with or without a path prefix", () => {
    for (const value of ["http://127.0.0.1:3005", "https://progress.example", "https://progress.example/internal/", "http://localhost:3005/a/b"]) {
      expect(resolveProgressApiBaseUrl({ PROGRESS_API_BASE_URL: value }), value).toBe(value);
    }
  });

  it("an error never echoes the configured value (a URL may embed a credential)", () => {
    for (const value of ["http://user:pass-0xC0FFEE@progress.example", "ftp://secret-host-0xC0FFEE", "http://x/?token=0xC0FFEE"]) {
      let message = "";
      try {
        resolveProgressApiBaseUrl({ PROGRESS_API_BASE_URL: value });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).not.toBe("");
      expect(message).not.toContain("0xC0FFEE");
    }
  });
});

describe("W4-F Progress config — one DISTINCT pair credential per destination (M9.5)", () => {
  const PLATFORM = "synthetic-w4f-platform-destination-credential";

  it("fails closed when the Progress credential equals the platform credential — and never prints either value", () => {
    const env = { ...VALID, READ_API_PROGRESS_SERVICE_SECRET: PLATFORM, KPSS_PLATFORM_SERVICE_SECRET: PLATFORM };
    let message = "";
    try {
      resolveProgressSourceConfig(env);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/READ_API_PROGRESS_SERVICE_SECRET/);
    expect(message).toMatch(/KPSS_PLATFORM_SERVICE_SECRET/);
    expect(message).not.toContain(PLATFORM);
    expect(() => resolveReadApiProgressServiceSecret(env)).toThrow(/different credentials/);
  });

  it("the SAME rule holds from the platform side: the platform resolvers refuse a credential equal to the Progress one", () => {
    const env = { KPSS_PLATFORM_API_BASE_URL: "http://127.0.0.1:8080", KPSS_PLATFORM_SERVICE_SECRET: PLATFORM, READ_API_PROGRESS_SERVICE_SECRET: PLATFORM, READ_API_SOURCE_TIMEOUT_MS: "100", READ_API_SOURCE_MAX_ATTEMPTS: "1" };
    expect(() => resolvePlatformServiceSecret(env)).toThrow(/different credentials/);
    expect(() => resolvePlatformSourceConfig(env)).toThrow(/different credentials/);
  });

  it("equality is judged after the same trimming (a stray newline cannot make two equal secrets look distinct)", () => {
    expect(() => resolveReadApiProgressServiceSecret({ READ_API_PROGRESS_SERVICE_SECRET: `${PLATFORM}\n`, KPSS_PLATFORM_SERVICE_SECRET: `  ${PLATFORM}` })).toThrow(/different credentials/);
  });

  it("distinct credentials are fine from both sides, and a destination configured alone is never blocked by the other's absence", () => {
    const both = { ...VALID, KPSS_PLATFORM_API_BASE_URL: "http://127.0.0.1:8080", KPSS_PLATFORM_SERVICE_SECRET: PLATFORM };
    expect(resolveProgressSourceConfig(both).credential).toBe(VALID.READ_API_PROGRESS_SERVICE_SECRET);
    expect(resolvePlatformSourceConfig(both).credential).toBe(PLATFORM);
    expect(resolveProgressSourceConfig(VALID).credential).toBe(VALID.READ_API_PROGRESS_SERVICE_SECRET);
    expect(resolvePlatformServiceSecret({ KPSS_PLATFORM_SERVICE_SECRET: PLATFORM })).toBe(PLATFORM);
  });
});
