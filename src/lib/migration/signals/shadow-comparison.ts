/**
 * @fileoverview Structured Shadow-Comparison Signaling (W0-G5).
 *
 * Consumes C4 ReconciliationReport and produces safe, bounded shadow comparison
 * events (MATCH / MISMATCH) without exposing row contents, user IDs, preparation IDs,
 * or raw differing values.
 *
 * Suitable for consumption by:
 * - Structured audit logs
 * - Metrics backends / Alerting
 * - Dashboards
 * - Phase 15 Cutover Gates (M34/M35)
 */

import type {
  MismatchKind,
  ReconciliationMode,
  ReconciliationReport,
} from "../reconciliation/types";
import { MISMATCH_KINDS } from "../reconciliation/types";
import {
  type MigrationContextKey,
  isKnownMigrationContext,
} from "../contexts";
import {
  validateSignalDimensions,
  MigrationSignalValidationError,
} from "./types";

export type ShadowComparisonResult = "MATCH" | "MISMATCH";

/**
 * Structured, bounded event representing one migration shadow comparison run.
 * Strictly free of row bodies, learner content, PII, or raw field values.
 */
export interface ShadowComparisonEvent {
  /** Canonical signal name. */
  signal: "migration.shadow.comparison";
  /** The migration context under shadow test (e.g. "learning", "planner", "assessment"). */
  context: MigrationContextKey | string;
  /** Bounded scope label (e.g. "curriculum_subjects", "planner_tasks", "exams"). */
  scope: string;
  /** Whether the comparison was comprehensive or sampled. */
  mode: ReconciliationMode;
  /** High-level operational verdict: MATCH iff clean, MISMATCH on discrepancies. */
  result: ShadowComparisonResult;
  /** Total rows present on the source side. */
  totalSourceRows: number;
  /** Total rows present on the candidate target side. */
  totalTargetRows: number;
  /** Total rows compared by key. */
  comparedRows: number;
  /** Total rows whose content hash matched exactly. */
  matchedRows: number;
  /** Total rows with hash or presence mismatch. */
  mismatchedRows: number;
  /** Order-independent checksum equality boolean. */
  checksumMatch: boolean;
  /** Count of domain invariants that failed evaluation. */
  invariantViolations: number;
  /** Fixed-key breakdown of mismatch counts by bounded MismatchKind. */
  mismatchCounts: Record<MismatchKind, number>;
  /** Event generation timestamp (ISO 8601). */
  timestamp: string;
}

/**
 * Creates an empty mismatch count map initialized to zero for all canonical kinds.
 */
export function createEmptyMismatchCounts(): Record<MismatchKind, number> {
  return MISMATCH_KINDS.reduce(
    (acc, kind) => {
      acc[kind] = 0;
      return acc;
    },
    {} as Record<MismatchKind, number>,
  );
}

/**
 * Transforms a C4 ReconciliationReport into a safe, bounded ShadowComparisonEvent.
 *
 * Invariants enforced:
 * - report.status === "CLEAN" maps to "MATCH"
 * - report.status !== "CLEAN" maps to "MISMATCH"
 * - Individual mismatches array (which might contain row keys) is NEVER passed through.
 * - Only aggregate counts by bounded MismatchKind are preserved.
 * - Row bodies, user IDs, and raw diffs are completely stripped.
 */
export function createShadowComparisonFromReconciliation(
  context: string,
  report: ReconciliationReport,
  options?: { timestamp?: string },
): ShadowComparisonEvent {
  if (!context || typeof context !== "string") {
    throw new MigrationSignalValidationError("context must be a non-empty string.");
  }

  // Validate dimensions
  validateSignalDimensions(
    "migration.shadow.comparison",
    {
      context,
      scope: report.scope,
      comparison_mode: report.mode,
      comparison_result: report.status === "CLEAN" ? "MATCH" : "MISMATCH",
    },
    ["context", "scope", "comparison_mode", "comparison_result"],
  );

  const result: ShadowComparisonResult = report.status === "CLEAN" ? "MATCH" : "MISMATCH";

  // Build strictly bounded mismatch counts from report summary
  const mismatchCounts = createEmptyMismatchCounts();
  for (const kind of MISMATCH_KINDS) {
    mismatchCounts[kind] = report.summary[kind] ?? 0;
  }

  return {
    signal: "migration.shadow.comparison",
    context: isKnownMigrationContext(context) ? (context as MigrationContextKey) : context,
    scope: report.scope,
    mode: report.mode,
    result,
    totalSourceRows: report.counts.sourceRows,
    totalTargetRows: report.counts.targetRows,
    comparedRows: report.counts.comparedRows,
    matchedRows: report.counts.matchedRows,
    mismatchedRows: report.counts.mismatchedRows,
    checksumMatch: report.checksums.match,
    invariantViolations: report.summary.invariantViolations ?? 0,
    mismatchCounts,
    timestamp: options?.timestamp ?? new Date().toISOString(),
  };
}

/**
 * In-process accumulator for shadow comparison runs across contexts.
 */
export interface ShadowComparisonSummary {
  totalRuns: number;
  totalMatches: number;
  totalMismatches: number;
  matchRate: number;
  byContext: Record<
    string,
    {
      totalRuns: number;
      matches: number;
      mismatches: number;
      matchRate: number;
    }
  >;
  mismatchCounts: Record<MismatchKind, number>;
  invariantViolations: number;
}

export class ShadowComparisonAccumulator {
  private runs: ShadowComparisonEvent[] = [];

  public record(event: ShadowComparisonEvent): void {
    this.runs.push(event);
  }

  public getEvents(): readonly ShadowComparisonEvent[] {
    return [...this.runs];
  }

  public getSummary(): ShadowComparisonSummary {
    const totalRuns = this.runs.length;
    let totalMatches = 0;
    let totalMismatches = 0;
    let invariantViolations = 0;
    const mismatchCounts = createEmptyMismatchCounts();
    const byContext: ShadowComparisonSummary["byContext"] = {};

    for (const event of this.runs) {
      if (event.result === "MATCH") {
        totalMatches++;
      } else {
        totalMismatches++;
      }

      invariantViolations += event.invariantViolations;

      for (const kind of MISMATCH_KINDS) {
        mismatchCounts[kind] += event.mismatchCounts[kind] ?? 0;
      }

      if (!byContext[event.context]) {
        byContext[event.context] = {
          totalRuns: 0,
          matches: 0,
          mismatches: 0,
          matchRate: 1.0,
        };
      }

      const ctxEntry = byContext[event.context];
      ctxEntry.totalRuns++;
      if (event.result === "MATCH") {
        ctxEntry.matches++;
      } else {
        ctxEntry.mismatches++;
      }
      ctxEntry.matchRate = ctxEntry.matches / ctxEntry.totalRuns;
    }

    const matchRate = totalRuns > 0 ? totalMatches / totalRuns : 1.0;

    return {
      totalRuns,
      totalMatches,
      totalMismatches,
      matchRate,
      byContext,
      mismatchCounts,
      invariantViolations,
    };
  }

  public reset(): void {
    this.runs = [];
  }
}
