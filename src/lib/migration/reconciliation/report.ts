/**
 * @fileoverview Deterministic reconciliation report assembly (W0-C4).
 *
 * `reconcile()` composes count / checksum / row-level comparison with optional
 * invariant evaluation into one machine-readable {@link ReconciliationReport}.
 *
 * The report contains NO timestamp and NO raw row bodies, so repeated runs over
 * the same inputs produce byte-identical output.
 */

import { compareRowSets, type CompareOptions } from "./compare";
import { evaluateInvariants } from "./invariants";
import type {
  InvariantCheck,
  InvariantResult,
  Mismatch,
  MismatchKind,
  ReconciliationMode,
  ReconciliationReport,
  ReconciliationStatus,
  ReconcilableRow,
} from "./types";
import { MISMATCH_KINDS } from "./types";

export interface ReconcileInput<TRow extends ReconcilableRow, TContext = unknown> {
  /** Scope label — a table / stream name. MUST NOT be a user id or preparation id. */
  scope: string;
  source: readonly TRow[];
  target: readonly TRow[];
  compare: CompareOptions<TRow>;
  mode?: ReconciliationMode;
  /** For a SAMPLED run, describe how the caller sampled (the core does not sample). */
  sampled?: ReconciliationReport["sampled"];
  /** Optional invariants evaluated against `invariantContext`. */
  invariants?: readonly InvariantCheck<TContext>[];
  invariantContext?: TContext;
}

const MISMATCH_KIND_ORDER: Record<MismatchKind, number> = {
  COUNT_MISMATCH: 0,
  CHECKSUM_MISMATCH: 1,
  DUPLICATE_ROW_KEY: 2,
  ROW_MISSING_SOURCE: 3,
  ROW_MISSING_TARGET: 4,
  ROW_HASH_MISMATCH: 5,
  INVARIANT_VIOLATION: 6,
};

function sortMismatches(mismatches: Mismatch[]): Mismatch[] {
  return [...mismatches].sort((a, b) => {
    const byKind = MISMATCH_KIND_ORDER[a.kind] - MISMATCH_KIND_ORDER[b.kind];
    if (byKind !== 0) return byKind;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
}

function emptySummary(): Record<MismatchKind, number> & { invariantViolations: number } {
  const summary = { invariantViolations: 0 } as Record<MismatchKind, number> & {
    invariantViolations: number;
  };
  for (const kind of MISMATCH_KINDS) summary[kind] = 0;
  return summary;
}

function resolveStatus(
  mismatches: Mismatch[],
  invariants: InvariantResult[],
): ReconciliationStatus {
  const hasDataMismatch = mismatches.length > 0;
  const hasInvariantViolation = invariants.some((result) => !result.satisfied);

  if (hasDataMismatch && hasInvariantViolation) return "MIXED";
  if (hasInvariantViolation) return "INVARIANT_VIOLATION";
  if (hasDataMismatch) return "MISMATCH";
  return "CLEAN";
}

/** Runs a full reconciliation and returns a deterministic, machine-readable report. */
export function reconcile<TRow extends ReconcilableRow, TContext = unknown>(
  input: ReconcileInput<TRow, TContext>,
): ReconciliationReport {
  const comparison = compareRowSets(input.source, input.target, input.compare);

  const invariantResults = input.invariants
    ? evaluateInvariants(input.invariants, input.invariantContext as TContext)
    : [];

  const invariantMismatches: Mismatch[] = invariantResults
    .filter((result) => !result.satisfied)
    .map((result) => ({
      kind: "INVARIANT_VIOLATION" as const,
      key: result.name,
      ...(result.detail ? { detail: { reason: result.detail } } : {}),
    }));

  const allMismatches = sortMismatches([...comparison.mismatches, ...invariantMismatches]);

  const summary = emptySummary();
  for (const mismatch of allMismatches) summary[mismatch.kind] += 1;
  summary.invariantViolations = invariantResults.filter((r) => !r.satisfied).length;

  return {
    schemaVersion: "1.0.0",
    mode: input.mode ?? "FULL",
    scope: input.scope,
    ...(input.sampled ? { sampled: input.sampled } : {}),
    counts: comparison.counts,
    checksums: comparison.checksums,
    mismatches: allMismatches,
    invariants: invariantResults,
    status: resolveStatus(comparison.mismatches, invariantResults),
    summary,
  };
}

/** A compact one-line-friendly summary of a report (safe metadata only). */
export function summarizeReport(report: ReconciliationReport): {
  scope: string;
  status: ReconciliationStatus;
  mode: ReconciliationMode;
  matched: number;
  mismatched: number;
  invariantViolations: number;
  checksumMatch: boolean;
} {
  return {
    scope: report.scope,
    status: report.status,
    mode: report.mode,
    matched: report.counts.matchedRows,
    mismatched: report.counts.mismatchedRows,
    invariantViolations: report.summary.invariantViolations,
    checksumMatch: report.checksums.match,
  };
}
