/**
 * @fileoverview Source vs target row-set comparison (W0-C4).
 *
 * Produces machine-readable {@link Mismatch}es:
 *   - COUNT_MISMATCH      : source row count != target row count
 *   - CHECKSUM_MISMATCH    : order-independent set checksums differ
 *   - DUPLICATE_ROW_KEY    : one logical identity appears more than once in a set
 *   - ROW_MISSING_TARGET   : a source row has no target row with the same identity
 *   - ROW_MISSING_SOURCE   : a target row has no source row with the same identity
 *   - ROW_HASH_MISMATCH    : same identity, different canonical content
 *
 * By default a hash mismatch reports only the NAMES of differing fields, never
 * their values (privacy — see PRIVACY / SECURITY in the task).
 */

import { canonicalize } from "./canonical";
import { canonicalRowHash, rowSetChecksum } from "./hash";
import { indexByIdentity } from "./identity";
import type {
  CanonicalOptions,
  Mismatch,
  ReconcilableRow,
  RowIdentity,
} from "./types";

export interface CompareOptions<TRow extends ReconcilableRow> {
  identity: RowIdentity<TRow>;
  /** Canonicalization rules applied to both sides. */
  canonical?: CanonicalOptions;
  /**
   * Include differing field VALUES (not just names) in `ROW_HASH_MISMATCH`
   * details. Default false. Never enable for row-sets that may carry
   * credentials, tokens, answer keys, or full learner content.
   */
  includeValues?: boolean;
}

export interface CompareResult {
  mismatches: Mismatch[];
  counts: {
    sourceRows: number;
    targetRows: number;
    comparedRows: number;
    matchedRows: number;
    mismatchedRows: number;
  };
  checksums: { source: string; target: string; match: boolean };
}

function topLevelFieldNames(row: ReconcilableRow): string[] {
  const canonical = canonicalize(row) as Record<string, unknown>;
  return Object.keys(canonical);
}

function differingFields(
  source: ReconcilableRow,
  target: ReconcilableRow,
  options: CanonicalOptions | undefined,
): string[] {
  const names = new Set<string>([...topLevelFieldNames(source), ...topLevelFieldNames(target)]);
  const differing: string[] = [];
  for (const name of names) {
    const sHash = canonicalRowHash((source as Record<string, never>)[name] ?? null, options);
    const tHash = canonicalRowHash((target as Record<string, never>)[name] ?? null, options);
    if (sHash !== tHash) differing.push(name);
  }
  return differing.sort();
}

function safeValue(value: unknown): string | number | boolean {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value === null || value === undefined) return String(value);
  return `<${typeof value}>`;
}

/** Compares two row-sets by caller-selected identity. Deterministic output. */
export function compareRowSets<TRow extends ReconcilableRow>(
  source: readonly TRow[],
  target: readonly TRow[],
  options: CompareOptions<TRow>,
): CompareResult {
  const { identity, canonical } = options;
  const mismatches: Mismatch[] = [];

  const sourceIndex = indexByIdentity(source, identity);
  const targetIndex = indexByIdentity(target, identity);

  for (const key of sourceIndex.duplicateKeys) {
    mismatches.push({ kind: "DUPLICATE_ROW_KEY", key, side: "source" });
  }
  for (const key of targetIndex.duplicateKeys) {
    mismatches.push({ kind: "DUPLICATE_ROW_KEY", key, side: "target" });
  }

  if (source.length !== target.length) {
    mismatches.push({
      kind: "COUNT_MISMATCH",
      key: "*",
      side: "both",
      detail: { source: source.length, target: target.length },
    });
  }

  const sourceChecksum = rowSetChecksum(source, canonical);
  const targetChecksum = rowSetChecksum(target, canonical);
  if (sourceChecksum !== targetChecksum) {
    mismatches.push({
      kind: "CHECKSUM_MISMATCH",
      key: "*",
      side: "both",
      detail: { source: sourceChecksum, target: targetChecksum },
    });
  }

  const allKeys = new Set<string>([...sourceIndex.byKey.keys(), ...targetIndex.byKey.keys()]);
  let comparedRows = 0;
  let matchedRows = 0;
  let mismatchedRows = 0;

  for (const key of [...allKeys].sort()) {
    const sourceRow = sourceIndex.byKey.get(key);
    const targetRow = targetIndex.byKey.get(key);

    if (sourceRow && !targetRow) {
      mismatches.push({ kind: "ROW_MISSING_TARGET", key, side: "source" });
      mismatchedRows += 1;
      continue;
    }
    if (!sourceRow && targetRow) {
      mismatches.push({ kind: "ROW_MISSING_SOURCE", key, side: "target" });
      mismatchedRows += 1;
      continue;
    }
    if (!sourceRow || !targetRow) continue;

    comparedRows += 1;
    const sourceHash = canonicalRowHash(sourceRow, canonical);
    const targetHash = canonicalRowHash(targetRow, canonical);
    if (sourceHash === targetHash) {
      matchedRows += 1;
      continue;
    }

    mismatchedRows += 1;
    const fields = differingFields(sourceRow, targetRow, canonical);
    const mismatch: Mismatch = {
      kind: "ROW_HASH_MISMATCH",
      key,
      side: "both",
      differingFields: fields,
      detail: { sourceHash, targetHash },
    };
    if (options.includeValues) {
      const valueDetail: Record<string, string | number | boolean> = { sourceHash, targetHash };
      for (const field of fields) {
        valueDetail[`source.${field}`] = safeValue((sourceRow as Record<string, unknown>)[field]);
        valueDetail[`target.${field}`] = safeValue((targetRow as Record<string, unknown>)[field]);
      }
      mismatch.detail = valueDetail;
    }
    mismatches.push(mismatch);
  }

  return {
    mismatches,
    counts: {
      sourceRows: source.length,
      targetRows: target.length,
      comparedRows,
      matchedRows,
      mismatchedRows,
    },
    checksums: { source: sourceChecksum, target: targetChecksum, match: sourceChecksum === targetChecksum },
  };
}
