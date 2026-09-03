/**
 * @fileoverview Canonical row hashing + order-independent row-set checksum (W0-C4).
 *
 * Uses Node standard-library `crypto` (SHA-256). No dependency. The hash input
 * is a documented canonical string (see canonical.ts), so the scheme can be
 * re-implemented in another runtime later: canonicalize -> JSON -> UTF-8 ->
 * SHA-256 -> lowercase hex.
 */

import { createHash } from "node:crypto";
import { canonicalStringify } from "./canonical";
import type { CanonicalOptions, ReconcilableRow, ReconcilableValue } from "./types";

const HASH_ALGORITHM = "sha256" as const;

/** Lowercase hex SHA-256 of an arbitrary UTF-8 string. */
export function sha256Hex(input: string): string {
  return createHash(HASH_ALGORITHM).update(input, "utf8").digest("hex");
}

/**
 * Deterministic content hash of one row (or any canonicalizable value).
 * Independent of object key insertion order.
 */
export function canonicalRowHash(value: ReconcilableValue, options?: CanonicalOptions): string {
  return sha256Hex(canonicalStringify(value, options));
}

/**
 * Deterministic checksum of a whole row-set, INDEPENDENT of row order.
 *
 * Each row is hashed; the row hashes are sorted; the sorted list is joined and
 * hashed again. Two sets with the same multiset of row contents produce the
 * same checksum regardless of iteration order. Duplicate rows are retained
 * (the checksum reflects multiplicity) — detecting duplicates is the job of the
 * row-level comparison, not the checksum.
 */
export function rowSetChecksum(
  rows: Iterable<ReconcilableRow>,
  options?: CanonicalOptions,
): string {
  const rowHashes: string[] = [];
  for (const row of rows) {
    rowHashes.push(canonicalRowHash(row, options));
  }
  rowHashes.sort();
  return sha256Hex(`${rowHashes.length}:${rowHashes.join("\n")}`);
}
