/**
 * @fileoverview M33 reconciliation core — shared types (W0-C4).
 *
 * A deterministic, reusable foundation for comparing a source row-set against a
 * shadow / candidate row-set:
 *   source vs shadow-target · old authority vs candidate authority ·
 *   backfill verification · pre-cutover comparison.
 *
 * This is generic migration infrastructure. It moves NO authority, couples to
 * NO domain schema, and knows nothing about Preparation / Spring / Go.
 */

/** A JSON-like value the canonicalizer accepts. `Date` is normalised to an ISO string. */
export type ReconcilableValue =
  | string
  | number
  | boolean
  | bigint
  | null
  | undefined
  | Date
  | ReconcilableValue[]
  | { [key: string]: ReconcilableValue };

/** One row under reconciliation. */
export type ReconcilableRow = Record<string, ReconcilableValue>;

/**
 * Caller-controlled stable logical identity for a row. Not every table uses
 * `id`; a caller may pick one column, a composite, or a full extractor.
 */
export type RowIdentity<TRow extends ReconcilableRow = ReconcilableRow> =
  | string
  | readonly string[]
  | ((row: TRow) => string);

/** Explicit canonicalization rules. Defaults are the conservative choice. */
export interface CanonicalOptions {
  /**
   * Default true. An object key whose value is `undefined` is DROPPED, so
   * `hash({ a: undefined }) === hash({})` while `hash({ a: null }) !== hash({})`.
   * Set false to KEEP such a key as the explicit marker `{"$undefined":true}`,
   * which stays distinct from both `null` and a dropped key.
   *
   * This is object-property-scoped: an `undefined` ARRAY element is always the
   * `{"$undefined":true}` marker at its index (positions never shift), regardless
   * of this option. `null` is never affected by it.
   */
  dropUndefined?: boolean;
  /**
   * Default false. When true, a `null` OBJECT PROPERTY is also dropped (merged
   * with "missing") — opt in only when a domain deliberately defines them as
   * equivalent. Does not affect a bare top-level `null` or `null` array elements.
   */
  treatNullAsAbsent?: boolean;
  /** Trim leading/trailing whitespace on strings before hashing. Default false. */
  trimStrings?: boolean;
  /**
   * Round finite numbers to this many decimal places before hashing (stabilises
   * float drift across runtimes). Default: no rounding.
   */
  numberPrecision?: number;
}

/** Machine-readable mismatch classes. */
export type MismatchKind =
  | "ROW_MISSING_TARGET"
  | "ROW_MISSING_SOURCE"
  | "ROW_HASH_MISMATCH"
  | "DUPLICATE_ROW_KEY"
  | "COUNT_MISMATCH"
  | "CHECKSUM_MISMATCH"
  | "INVARIANT_VIOLATION";

export const MISMATCH_KINDS: readonly MismatchKind[] = [
  "ROW_MISSING_TARGET",
  "ROW_MISSING_SOURCE",
  "ROW_HASH_MISMATCH",
  "DUPLICATE_ROW_KEY",
  "COUNT_MISMATCH",
  "CHECKSUM_MISMATCH",
  "INVARIANT_VIOLATION",
];

/**
 * A single mismatch. Carries only what is needed to diagnose migration
 * correctness — never raw row contents by default.
 */
export interface Mismatch {
  kind: MismatchKind;
  /** The row identity this mismatch concerns, or a scope label for set-level kinds. */
  key: string;
  /** Which side the offending row lives on, where meaningful. */
  side?: "source" | "target" | "both";
  /** For `ROW_HASH_MISMATCH`: the field NAMES that differ (never their values by default). */
  differingFields?: string[];
  /** Safe, bounded diagnostic context (counts, hashes) — no credentials, no row bodies. */
  detail?: Record<string, string | number | boolean>;
}

/** The outcome a single invariant reports. */
export interface InvariantOutcome {
  satisfied: boolean;
  /** Short, safe explanation (no row bodies, no secrets). */
  detail?: string;
  /** Row identities implicated in a violation. */
  offendingKeys?: string[];
}

/** A generic, reusable invariant. */
export interface InvariantCheck<TContext = unknown> {
  /** Stable machine-readable name (used for sorting + de-dup). */
  name: string;
  /** Human description of what correctness property this protects. */
  description: string;
  evaluate: (context: TContext) => InvariantOutcome;
}

/** The evaluated result of one invariant. */
export interface InvariantResult {
  name: string;
  description: string;
  satisfied: boolean;
  detail?: string;
  offendingKeys?: string[];
}

export type ReconciliationMode = "FULL" | "SAMPLED";

export type ReconciliationStatus =
  | "CLEAN"
  | "MISMATCH"
  | "INVARIANT_VIOLATION"
  | "MIXED";

/** Deterministic, machine-readable reconciliation report. Contains no timestamp. */
export interface ReconciliationReport {
  schemaVersion: "1.0.0";
  mode: ReconciliationMode;
  /** Caller-provided scope label (e.g. a table / stream name). NOT a user id. */
  scope: string;
  /** For a SAMPLED run: how the sample was taken (the core does not sample). */
  sampled?: { totalSource: number; totalTarget: number; comparedKeys: number; strategy: string };
  counts: {
    sourceRows: number;
    targetRows: number;
    comparedRows: number;
    matchedRows: number;
    mismatchedRows: number;
  };
  checksums: { source: string; target: string; match: boolean };
  /** Sorted by (kind, key) for determinism. */
  mismatches: Mismatch[];
  /** Sorted by name for determinism. */
  invariants: InvariantResult[];
  status: ReconciliationStatus;
  /** Fixed-key count map — one entry per {@link MismatchKind} plus `invariantViolations`. */
  summary: Record<MismatchKind, number> & { invariantViolations: number };
}
