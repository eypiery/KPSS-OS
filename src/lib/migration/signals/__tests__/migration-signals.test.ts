/**
 * @fileoverview Unit & Integration Tests for M38 Migration Observability Signals (W0-G5).
 *
 * Verifies all 11 acceptance requirements:
 * 1. All 17 canonical M38 signals exist exactly once in the registry.
 * 2. user_id and preparation_id are forbidden dimensions everywhere.
 * 3. Arbitrary IDs / UUIDs cannot become labels.
 * 4. authority_state accepts only canonical M8 MigrationState vocabulary.
 * 5. C4 clean reconciliation → MATCH shadow comparison event.
 * 6. C4 mismatch → MISMATCH with bounded counts only.
 * 7. Raw row contents never enter signal payload.
 * 8. Mismatch kinds are bounded strictly to canonical MismatchKind.
 * 9. Future-substrate signals are not falsely emitted as zero/current.
 * 10. Deterministic snapshot / event structure.
 * 11. RED-derived target latency/error semantics do not create a second RED store.
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  CANONICAL_M38_SIGNALS,
  M38_SIGNAL_REGISTRY,
  getAllSignalDescriptors,
  getEmittableSignals,
  getFutureSignals,
  getSignalDescriptor,
  validateSignalDimensions,
  MigrationSignalValidationError,
  FutureSubstrateRequiredError,
  MigrationSignalEmitter,
  createShadowComparisonFromReconciliation,
  ShadowComparisonAccumulator,
  deriveTargetRedMetrics,
} from "../index";
import { reconcile } from "../../reconciliation/report";
import { MIGRATION_STATES, type MigrationState } from "../../types";
import { MISMATCH_KINDS } from "../../reconciliation/types";
import { RedMetricsRegistry } from "@/lib/observability/red-metrics";

describe("W0-G5: M38 Migration Observability Signals & Structured Shadow Comparison", () => {
  let emitter: MigrationSignalEmitter;

  beforeEach(() => {
    emitter = new MigrationSignalEmitter();
  });

  describe("1. Canonical M38 Signal Set Completeness", () => {
    it("proves all 17 canonical M38 signals exist exactly once in the registry", () => {
      expect(CANONICAL_M38_SIGNALS).toHaveLength(17);

      const registryKeys = Object.keys(M38_SIGNAL_REGISTRY);
      expect(registryKeys).toHaveLength(17);

      const allDescriptors = getAllSignalDescriptors();
      expect(allDescriptors).toHaveLength(17);

      // Every canonical signal must have a corresponding descriptor
      for (const signalName of CANONICAL_M38_SIGNALS) {
        const descriptor = getSignalDescriptor(signalName);
        expect(descriptor).toBeDefined();
        expect(descriptor.name).toBe(signalName);
        expect(["gauge", "counter", "histogram", "event"]).toContain(descriptor.type);
        expect(["CRITICAL", "HIGH", "MEDIUM", "LOW"]).toContain(descriptor.criticality);
        expect(descriptor.description.length).toBeGreaterThan(10);
        expect(descriptor.allowedDimensions.length).toBeGreaterThan(0);
      }

      // Explicitly verifies signals with currently real substrates vs future substrates
      const emittable = getEmittableSignals();
      const future = getFutureSignals();

      expect(emittable.length + future.length).toBe(17);
      expect(emittable.map((s) => s.name).sort()).toEqual([
        "migration.authority_state",
        "migration.isolation.failures",
        "migration.reconciliation.mismatch.count",
        "migration.shadow.comparison",
      ].sort());

      expect(future).toHaveLength(13);
    });
  });

  describe("2 & 3. Cardinality / Privacy Lock", () => {
    it("proves user_id and preparation_id are forbidden dimensions everywhere", () => {
      const forbiddenKeys = [
        "user_id",
        "userId",
        "preparation_id",
        "preparationId",
        "record_id",
        "request_id",
        "correlation_id",
        "session_id",
        "email",
        "token",
        "secret",
        "raw_value",
      ];

      for (const forbiddenKey of forbiddenKeys) {
        expect(() => {
          validateSignalDimensions(
            "migration.authority_state",
            { context: "planner", [forbiddenKey]: "any-value" },
            ["context", "authority_state"],
          );
        }).toThrow(MigrationSignalValidationError);
      }
    });

    it("proves arbitrary UUIDs and emails cannot become dimension values", () => {
      // UUID value in scope
      expect(() => {
        validateSignalDimensions(
          "migration.reconciliation.mismatch.count",
          {
            context: "learning",
            scope: "123e4567-e89b-12d3-a456-426614174000",
            mismatch_kind: "ROW_HASH_MISMATCH",
          },
          ["context", "scope", "mismatch_kind"],
        );
      }).toThrow(MigrationSignalValidationError);

      // Email value in context
      expect(() => {
        validateSignalDimensions(
          "migration.authority_state",
          {
            context: "student@kpss.test",
            authority_state: "LEGACY_AUTHORITY",
          },
          ["context", "authority_state"],
        );
      }).toThrow(MigrationSignalValidationError);
    });

    it("proves dimensions not in the whitelist are rejected", () => {
      expect(() => {
        validateSignalDimensions(
          "migration.authority_state",
          {
            context: "planner",
            authority_state: "LEGACY_AUTHORITY",
            random_unapproved_label: "bad",
          },
          ["context", "authority_state"],
        );
      }).toThrow(/not in the allowed dimensions whitelist/);
    });
  });

  describe("4. M8 Authority State Vocabulary Integration", () => {
    it("proves authority_state accepts only canonical M8 states", () => {
      // Valid canonical M8 states succeed
      for (const validState of MIGRATION_STATES) {
        emitter.reset();
        expect(() => {
          emitter.emitAuthorityState("planner", validState);
        }).not.toThrow();

        const snapshot = emitter.getSnapshot();
        expect(snapshot.authorityStates["planner"]).toBe(validState);
      }

      // Non-canonical state is rejected
      expect(() => {
        emitter.emitAuthorityState("planner", "HALF_MIGRATED" as unknown as MigrationState);
      }).toThrow(/canonical M8 MigrationState/);
    });
  });

  describe("5, 6, 7 & 8. C4 Reconciliation & Structured Shadow Comparison", () => {
    it("proves clean C4 reconciliation produces MATCH shadow comparison with bounded summary", () => {
      const sourceRows = [
        { id: "row-1", name: "Topic A", count: 10 },
        { id: "row-2", name: "Topic B", count: 20 },
      ];
      const targetRows = [
        { id: "row-1", name: "Topic A", count: 10 },
        { id: "row-2", name: "Topic B", count: 20 },
      ];

      const report = reconcile({
        scope: "curriculum_topics",
        source: sourceRows,
        target: targetRows,
        compare: { identity: "id" },
      });

      expect(report.status).toBe("CLEAN");

      const shadowEvent = createShadowComparisonFromReconciliation("learning", report, {
        timestamp: "2026-09-02T12:00:00.000Z",
      });

      expect(shadowEvent.signal).toBe("migration.shadow.comparison");
      expect(shadowEvent.context).toBe("learning");
      expect(shadowEvent.scope).toBe("curriculum_topics");
      expect(shadowEvent.result).toBe("MATCH");
      expect(shadowEvent.totalSourceRows).toBe(2);
      expect(shadowEvent.totalTargetRows).toBe(2);
      expect(shadowEvent.matchedRows).toBe(2);
      expect(shadowEvent.mismatchedRows).toBe(0);
      expect(shadowEvent.checksumMatch).toBe(true);
      expect(shadowEvent.invariantViolations).toBe(0);

      // Verify all mismatch counts are 0
      for (const kind of MISMATCH_KINDS) {
        expect(shadowEvent.mismatchCounts[kind]).toBe(0);
      }

      // Raw rows must not be present
      const rawJson = JSON.stringify(shadowEvent);
      expect(rawJson).not.toContain("Topic A");
      expect(rawJson).not.toContain("Topic B");
      expect(rawJson).not.toContain("row-1");
    });

    it("proves discrepancy C4 reconciliation produces MISMATCH with bounded counts only", () => {
      const sourceRows = [
        { id: "row-1", name: "Original", secret_field: "super-secret" },
        { id: "row-2", name: "Extra Source", secret_field: "source-secret" },
      ];
      const targetRows = [
        { id: "row-1", name: "Mutated Target", secret_field: "mutated-secret" },
        { id: "row-3", name: "Extra Target", secret_field: "target-secret" },
      ];

      const report = reconcile({
        scope: "exam_records",
        source: sourceRows,
        target: targetRows,
        compare: { identity: "id" },
      });

      expect(report.status).toBe("MISMATCH");

      const shadowEvent = createShadowComparisonFromReconciliation("assessment", report);

      expect(shadowEvent.result).toBe("MISMATCH");
      expect(shadowEvent.context).toBe("assessment");
      expect(shadowEvent.scope).toBe("exam_records");
      expect(shadowEvent.totalSourceRows).toBe(2);
      expect(shadowEvent.totalTargetRows).toBe(2);
      expect(shadowEvent.checksumMatch).toBe(false);

      // Bounded mismatch counts check
      expect(shadowEvent.mismatchCounts.ROW_HASH_MISMATCH).toBe(1);
      expect(shadowEvent.mismatchCounts.ROW_MISSING_SOURCE).toBe(1);
      expect(shadowEvent.mismatchCounts.ROW_MISSING_TARGET).toBe(1);

      // Crucial: Raw contents or row keys never leak into the event payload
      const rawJson = JSON.stringify(shadowEvent);
      expect(rawJson).not.toContain("super-secret");
      expect(rawJson).not.toContain("source-secret");
      expect(rawJson).not.toContain("mutated-secret");
      expect(rawJson).not.toContain("target-secret");
      expect(rawJson).not.toContain("Original");
      expect(rawJson).not.toContain("Mutated Target");
      expect(rawJson).not.toContain("row-1");
      expect(rawJson).not.toContain("row-2");
      expect(rawJson).not.toContain("row-3");
    });

    it("aggregates multiple shadow comparison runs across contexts into deterministic summary", () => {
      const accumulator = new ShadowComparisonAccumulator();

      const reportMatch = reconcile({
        scope: "planner_days",
        source: [{ id: "p1", day: "2026-09-01" }],
        target: [{ id: "p1", day: "2026-09-01" }],
        compare: { identity: "id" },
      });

      const reportMismatch = reconcile({
        scope: "planner_tasks",
        source: [{ id: "t1", status: "open" }],
        target: [{ id: "t1", status: "done" }],
        compare: { identity: "id" },
      });

      accumulator.record(createShadowComparisonFromReconciliation("planner", reportMatch));
      accumulator.record(createShadowComparisonFromReconciliation("planner", reportMismatch));

      const summary = accumulator.getSummary();
      expect(summary.totalRuns).toBe(2);
      expect(summary.totalMatches).toBe(1);
      expect(summary.totalMismatches).toBe(1);
      expect(summary.matchRate).toBe(0.5);

      expect(summary.byContext["planner"].totalRuns).toBe(2);
      expect(summary.byContext["planner"].matches).toBe(1);
      expect(summary.byContext["planner"].mismatches).toBe(1);
      expect(summary.byContext["planner"].matchRate).toBe(0.5);
      expect(summary.mismatchCounts.ROW_HASH_MISMATCH).toBe(1);
    });
  });

  describe("9. Future-Substrate Enforcement (No Fabricated Metrics)", () => {
    it("refuses to emit signals marked FUTURE_SUBSTRATE_REQUIRED", () => {
      const futureSignals = getFutureSignals();
      expect(futureSignals.length).toBeGreaterThan(0);

      for (const sig of futureSignals) {
        expect(() => {
          emitter.emit(sig.name, 0, { context: "learning" });
        }).toThrow(FutureSubstrateRequiredError);
      }
    });

    it("verifies deriveTargetRedMetrics returns null when target service has not run (no fake zeros)", () => {
      const emptyRegistry = new RedMetricsRegistry();
      const result = deriveTargetRedMetrics("spring-planner-target", emptyRegistry);

      // Must be null, NOT fabricated 0 requests or 0ms latency
      expect(result).toBeNull();
    });
  });

  describe("10. Deterministic Snapshot & Event Structure", () => {
    it("produces a structured snapshot of emittable signals and registry metadata", () => {
      emitter.emitAuthorityState("learning", "LEGACY_AUTHORITY");
      emitter.emitAuthorityState("planner", "SHADOWING");

      emitter.emitReconciliationMismatches("learning", "study_sessions", {
        ROW_HASH_MISMATCH: 2,
        ROW_MISSING_TARGET: 1,
      });

      emitter.emitIsolationFailures("account-lifecycle", "cross_user_isolation_gate", 0);

      const snapshot = emitter.getSnapshot();
      expect(snapshot).toHaveProperty("timestamp");
      expect(snapshot.authorityStates["learning"]).toBe("LEGACY_AUTHORITY");
      expect(snapshot.authorityStates["planner"]).toBe("SHADOWING");

      expect(
        snapshot.reconciliationMismatches["learning"]["study_sessions"]["ROW_HASH_MISMATCH"],
      ).toBe(2);
      expect(
        snapshot.reconciliationMismatches["learning"]["study_sessions"]["ROW_MISSING_TARGET"],
      ).toBe(1);

      expect(snapshot.isolationFailures["account-lifecycle"]["cross_user_isolation_gate"]).toBe(0);

      expect(snapshot.registrySummary.totalSignals).toBe(17);
      expect(snapshot.registrySummary.currentlyEmittable).toBe(4);
      expect(snapshot.registrySummary.futureSubstrateRequired).toBe(13);
    });
  });

  describe("11. RED-Derived Target Semantics (No Duplicate Storage)", () => {
    it("derives target error rate and latency directly from common RED observations when present", () => {
      const registry = new RedMetricsRegistry();

      // Record observations on simulated target service in RED registry
      registry.record({
        service: "kpss-target-planner-test",
        operation: "/v1/planner/today",
        method: "GET",
        statusClass: "2xx",
        durationMs: 15,
      });
      registry.record({
        service: "kpss-target-planner-test",
        operation: "/v1/planner/today",
        method: "GET",
        statusClass: "5xx",
        durationMs: 45,
      });

      const derived = deriveTargetRedMetrics("kpss-target-planner-test", registry);
      expect(derived).not.toBeNull();
      expect(derived!.totalRequests).toBe(2);
      expect(derived!.totalErrors).toBe(1);
      expect(derived!.errorRate).toBe(0.5);
      expect(derived!.latency.count).toBe(2);
      expect(derived!.latency.avgMs).toBe(30);
      expect(derived!.latency.minMs).toBe(15);
      expect(derived!.latency.maxMs).toBe(45);
    });
  });
});
