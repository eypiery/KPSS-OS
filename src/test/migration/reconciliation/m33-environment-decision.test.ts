/**
 * @fileoverview X3-R2 MEDIUM-1 — the M33 environment/gate decision + bounded
 * connectivity probe. Pure decision logic covers A–E; the probe is exercised for
 * boundedness only (it never hits a real reachable DB here).
 *
 * The actual reconciliation engine is NOT mocked — its assertions live in
 * `test-environment-reconciliation.integration.test.ts` and only run when
 * the TEST DB is genuinely reachable.
 */

import { describe, expect, it } from "vitest";
import { decideM33Environment, probeTestDbConnectivity } from "./test-db-adapter";

describe("X3-R2 MEDIUM-1: decideM33Environment (A–E)", () => {
  it("A. non-gate + not configured -> SKIP", () => {
    const d = decideM33Environment({ configured: false, reachable: false, gate: false });
    expect(d.action).toBe("skip");
    expect(d).toHaveProperty("reason");
  });

  it("B. non-gate + configured but unreachable -> SKIP (BLOCKED_EXTERNAL)", () => {
    const d = decideM33Environment({
      configured: true,
      reachable: false,
      reachableReason: "connectivity probe exceeded 8000ms",
      gate: false,
    });
    expect(d.action).toBe("skip");
    expect((d as { reason: string }).reason).toMatch(/unreachable/i);
  });

  it("C. gate + not configured -> FAIL (fail-closed)", () => {
    const d = decideM33Environment({ configured: false, reachable: false, gate: true });
    expect(d.action).toBe("fail");
    expect((d as { reason: string }).reason).toMatch(/not configured/i);
  });

  it("D. gate + configured but unreachable -> FAIL (fail-closed)", () => {
    const d = decideM33Environment({
      configured: true,
      reachable: false,
      reachableReason: "ETIMEDOUT",
      gate: true,
    });
    expect(d.action).toBe("fail");
    expect((d as { reason: string }).reason).toMatch(/unreachable/i);
  });

  it("E. configured + reachable -> RUN (real M33 assertions execute)", () => {
    expect(decideM33Environment({ configured: true, reachable: true, gate: false })).toEqual({ action: "run" });
    expect(decideM33Environment({ configured: true, reachable: true, gate: true })).toEqual({ action: "run" });
  });

  it("gate mode NEVER converts an infra problem into a skip", () => {
    for (const [configured, reachable] of [
      [false, false],
      [true, false],
    ] as const) {
      expect(decideM33Environment({ configured, reachable, gate: true }).action).toBe("fail");
    }
  });
});

describe("X3-R2 MEDIUM-1: probeTestDbConnectivity is bounded and never throws", () => {
  it("returns { reachable: false } immediately when TEST_DATABASE_URL is absent", async () => {
    const saved = process.env.TEST_DATABASE_URL;
    try {
      delete process.env.TEST_DATABASE_URL;
      const r = await probeTestDbConnectivity(500);
      expect(r).toEqual({ reachable: false, reason: "TEST_DATABASE_URL not configured" });
    } finally {
      if (saved !== undefined) process.env.TEST_DATABASE_URL = saved;
    }
  });

  it("resolves within its own bound for an unroutable host (well under the 20s Vitest hookTimeout)", async () => {
    const saved = process.env.TEST_DATABASE_URL;
    try {
      // TEST-NET-3 (RFC 5737) — reserved, never routable. The probe's own timeout
      // must win regardless of OS TCP behaviour.
      process.env.TEST_DATABASE_URL = "postgresql://u:p@203.0.113.201:6543/kpss";
      const started = Date.now();
      const r = await probeTestDbConnectivity(1500);
      const elapsed = Date.now() - started;
      expect(r.reachable).toBe(false);
      expect(typeof r.reason).toBe("string");
      expect(elapsed, "probe must resolve well before Vitest's 20s hookTimeout").toBeLessThan(12_000);
    } finally {
      if (saved !== undefined) process.env.TEST_DATABASE_URL = saved;
    }
  }, 15_000);
});
