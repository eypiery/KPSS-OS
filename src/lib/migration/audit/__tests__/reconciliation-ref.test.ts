/**
 * @fileoverview W0-C5 — MANUAL_RECONCILIATION_OVERRIDE references a C4 result
 * without copying raw row data.
 */

import { describe, expect, it } from "vitest";
import { reconcile } from "@/lib/migration/reconciliation";
import {
  buildAuditIntent,
  buildReconciliationOverrideRef,
  isReconciliationOverrideRef,
  validateAuditIntentInput,
  type MigrationAuditIntentInput,
} from "../index";

function reportWithMismatch() {
  const source = [
    { userId: "u1", topicId: "t1", score: 70 },
    { userId: "u1", topicId: "t2", score: 40 },
    { userId: "u2", topicId: "t1", score: 55 },
  ];
  const target = source.map((r) => ({ ...r }));
  target[0] = { ...target[0], score: 71 }; // one drift
  target.pop(); // one missing
  return reconcile({
    scope: "user_topic_progress",
    source,
    target,
    compare: { identity: ["userId", "topicId"] },
  });
}

describe("buildReconciliationOverrideRef", () => {
  it("extracts ONLY safe fields — no mismatches[] / row keys / raw rows", () => {
    const report = reportWithMismatch();
    const { ok, ref } = buildReconciliationOverrideRef(report, {
      reportRef: "recon-run-2026-09-02-01",
      justification: "topic t1 drift is a rounding artifact in the legacy net calc; accepted",
    });
    expect(ok).toBe(true);
    expect(isReconciliationOverrideRef(ref)).toBe(true);

    const serialized = JSON.stringify(ref);
    // the safe subset only
    expect(ref).toMatchObject({
      reportRef: "recon-run-2026-09-02-01",
      scope: "user_topic_progress",
      status: report.status,
      checksums: { source: report.checksums.source, target: report.checksums.target },
    });
    expect(ref!.digest).toMatch(/^[0-9a-f]{64}$/);
    // NO row identity keys or raw values leaked
    expect(serialized).not.toContain("userId=");
    expect(serialized).not.toContain("topicId");
    expect(serialized).not.toMatch(/"key":/);
    expect(serialized).not.toContain("differingFields");
    // counts are fine
    expect(ref!.mismatchSummary.ROW_HASH_MISMATCH).toBeGreaterThanOrEqual(1);
  });

  it("rejects a missing / oversized / secret-shaped justification", () => {
    const report = reportWithMismatch();
    expect(buildReconciliationOverrideRef(report, { reportRef: "r", justification: "" }).ok).toBe(false);
    expect(buildReconciliationOverrideRef(report, { reportRef: "r", justification: "x".repeat(2000) }).ok).toBe(false);
    expect(
      buildReconciliationOverrideRef(report, {
        reportRef: "r",
        justification: "overrode after checking postgres://u:p@h/db by hand",
      }).ok,
    ).toBe(false);
  });
});

describe("MANUAL_RECONCILIATION_OVERRIDE intent wiring", () => {
  const ref = buildReconciliationOverrideRef(reportWithMismatch(), {
    reportRef: "recon-run-1",
    justification: "accepted drift after domain-owner review",
  }).ref!;

  function overrideInput(over: Partial<MigrationAuditIntentInput> = {}): MigrationAuditIntentInput {
    return {
      action: "MANUAL_RECONCILIATION_OVERRIDE",
      context: "learning",
      actor: { actorClass: "HUMAN_ADMIN", actorRef: "admin:okta:7c1f" },
      correlationId: "corr-recon-1",
      reconciliationRef: ref,
      ...over,
    };
  }

  it("MANUAL_RECONCILIATION_OVERRIDE requires a reconciliationRef", () => {
    expect(validateAuditIntentInput(overrideInput({ reconciliationRef: null })).valid).toBe(false);
    expect(validateAuditIntentInput(overrideInput()).valid).toBe(true);
  });

  it("no other action may carry a reconciliationRef", () => {
    const result = validateAuditIntentInput(overrideInput({ action: "DATA_CORRECTION" }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/must not carry a reconciliationRef/);
  });

  it("a built override record carries only the safe reference", () => {
    const { ok, intent } = buildAuditIntent(overrideInput());
    expect(ok).toBe(true);
    expect(intent!.reconciliationRef?.reportRef).toBe("recon-run-1");
    expect(JSON.stringify(intent)).not.toMatch(/"mismatches":/);
  });
});
