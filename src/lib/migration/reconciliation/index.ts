/**
 * @fileoverview M33 reconciliation core (Wave 0 / W0-C4).
 *
 * Deterministic, reusable primitives for comparing a source row-set against a
 * shadow / candidate row-set. Generic migration infrastructure — it moves no
 * authority and couples to no domain schema.
 *
 * Primitives:
 *   canonicalize / canonicalStringify - canonical value normalization
 *   canonicalRowHash                  - deterministic per-row content hash
 *   rowSetChecksum                    - order-independent set checksum
 *   resolveRowKey / indexByIdentity   - caller-controlled row identity
 *   compareRowSets                    - count + checksum + row-level comparison
 *   evaluateInvariants                - generic invariant evaluation
 *   reconcile / summarizeReport       - deterministic machine-readable report
 *
 * Supports FULL and SAMPLED comparison (the caller samples; the core records the
 * sample metadata) without being a migration framework.
 */

export * from "./types";
export * from "./canonical";
export * from "./hash";
export * from "./identity";
export * from "./compare";
export * from "./invariants";
export * from "./report";
