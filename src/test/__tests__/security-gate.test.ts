/**
 * @fileoverview W0-C3 — CI/security-gate fail-closed decision (unit, no infra).
 */

import { describe, expect, it } from "vitest";
import { SecurityGateFailure, isSecurityGateMode, securityGateOrSkip } from "../security-gate";

describe("isSecurityGateMode", () => {
  it("is on under CI=true or KPSS_SECURITY_GATE=1", () => {
    expect(isSecurityGateMode({ CI: "true" })).toBe(true);
    expect(isSecurityGateMode({ KPSS_SECURITY_GATE: "1" })).toBe(true);
    expect(isSecurityGateMode({ CI: "true", KPSS_SECURITY_GATE: "0" })).toBe(true);
  });

  it("is off for a plain local environment", () => {
    expect(isSecurityGateMode({})).toBe(false);
    expect(isSecurityGateMode({ CI: "false" })).toBe(false);
    expect(isSecurityGateMode({ CI: "" })).toBe(false);
    expect(isSecurityGateMode({ KPSS_SECURITY_GATE: "yes" })).toBe(false);
  });
});

describe("securityGateOrSkip", () => {
  it("FAILS CLOSED in gate mode — throws SecurityGateFailure", () => {
    expect(() => securityGateOrSkip("TEST project unreachable", { CI: "true" })).toThrow(SecurityGateFailure);
    expect(() => securityGateOrSkip("could not create two TEST identities", { KPSS_SECURITY_GATE: "1" })).toThrow(
      /SECURITY GATE FAILURE/,
    );
  });

  it("returns the reason (caller skips) in a local run", () => {
    expect(securityGateOrSkip("TEST project unreachable", {})).toBe("TEST project unreachable");
  });

  it("the failure message names the exact env prerequisite for CI wiring", () => {
    try {
      securityGateOrSkip("x", { CI: "true" });
      expect.unreachable();
    } catch (err) {
      const message = (err as Error).message;
      expect(message).toContain("KPSS_TEST_ENV=true");
      expect(message).toContain("TEST_SUPABASE_URL");
      expect(message).toContain("TEST_DATABASE_URL");
    }
  });
});
