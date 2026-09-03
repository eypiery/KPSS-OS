/**
 * @fileoverview A safe, bounded reference to a C4 reconciliation result, for use
 * inside a `MANUAL_RECONCILIATION_OVERRIDE` audit intent (W0-C5).
 *
 * Carries ONLY safe fields from the C4 `ReconciliationReport` — the scope label,
 * the opaque SHA-256 checksums, the status, and the mismatch-count summary. It
 * NEVER copies `report.mismatches[]` (those carry row-identity keys) or any raw
 * row data. C4 core is not modified — this only reads its public types.
 */

import {
  sha256Hex,
  type MismatchKind,
  type ReconciliationReport,
  type ReconciliationStatus,
} from "@/lib/migration/reconciliation";
import { detectSecretInText } from "./redaction";

const MAX_JUSTIFICATION_LENGTH = 1024;
const MAX_REPORT_REF_LENGTH = 128;

export interface ReconciliationOverrideRef {
  /** A caller-supplied stable id/reference for the reconciliation run being overridden. */
  reportRef: string;
  /** The scope label from the report (a table / stream name — never a user id). */
  scope: string;
  /** The report's status (`CLEAN` / `MISMATCH` / `INVARIANT_VIOLATION` / `MIXED`). */
  status: ReconciliationStatus;
  /** Opaque SHA-256 checksums from the report — safe to persist. */
  checksums: { source: string; target: string; match: boolean };
  /** Mismatch-count summary from the report (counts only — no keys, no rows). */
  mismatchSummary: Record<MismatchKind, number> & { invariantViolations: number };
  /** A deterministic digest of the safe subset above — a stable join key. */
  digest: string;
  /** Bounded free-text justification for the override (secret-scanned). */
  justification: string;
}

export interface BuildReconciliationRefOptions {
  reportRef: string;
  justification: string;
}

export interface ReconciliationRefResult {
  ok: boolean;
  ref?: ReconciliationOverrideRef;
  errors: string[];
}

/**
 * Builds a {@link ReconciliationOverrideRef} from a C4 report, extracting only
 * safe fields. Fails (returns errors) if the justification is missing, too long,
 * or looks like it contains a secret.
 */
export function buildReconciliationOverrideRef(
  report: ReconciliationReport,
  options: BuildReconciliationRefOptions,
): ReconciliationRefResult {
  const errors: string[] = [];

  const reportRef = typeof options.reportRef === "string" ? options.reportRef.trim() : "";
  if (!reportRef) errors.push("reportRef is required");
  else if (reportRef.length > MAX_REPORT_REF_LENGTH) errors.push("reportRef is too long");

  const justification = typeof options.justification === "string" ? options.justification.trim() : "";
  if (!justification) errors.push("justification is required for a manual reconciliation override");
  else if (justification.length > MAX_JUSTIFICATION_LENGTH) errors.push("justification is too long");
  else if (detectSecretInText(justification)) errors.push("justification looks like it contains a secret — rejected");

  if (!report || typeof report !== "object" || typeof report.scope !== "string" || !report.checksums) {
    errors.push("report does not look like a C4 ReconciliationReport");
  }

  if (errors.length > 0) return { ok: false, errors };

  const safeSubset = {
    reportRef,
    scope: report.scope,
    status: report.status,
    checksums: {
      source: report.checksums.source,
      target: report.checksums.target,
      match: report.checksums.match,
    },
    mismatchSummary: { ...report.summary },
  };

  const ref: ReconciliationOverrideRef = {
    ...safeSubset,
    digest: sha256Hex(stableStringify(safeSubset)),
    justification,
  };

  return { ok: true, ref, errors: [] };
}

/** True iff `value` is a well-formed {@link ReconciliationOverrideRef}. */
export function isReconciliationOverrideRef(value: unknown): value is ReconciliationOverrideRef {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<ReconciliationOverrideRef>;
  return (
    typeof candidate.reportRef === "string" &&
    typeof candidate.scope === "string" &&
    typeof candidate.status === "string" &&
    typeof candidate.digest === "string" &&
    typeof candidate.justification === "string" &&
    typeof candidate.checksums === "object" &&
    candidate.checksums !== null
  );
}

/** Minimal deterministic (key-sorted) JSON — local to keep this module self-contained. */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, val) => {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      return Object.fromEntries(
        Object.entries(val as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }
    return val;
  });
}
