/**
 * @fileoverview Canonical value normalization + deterministic serialization (W0-C4).
 *
 * NORMALIZATION RULES (explicit, testable, safe for cross-runtime reimplementation):
 *
 *   string    - kept as-is (optionally trimmed via `trimStrings`).
 *   number    - `-0` -> `0`; optionally rounded via `numberPrecision`.
 *               `NaN` / `Infinity` are REJECTED (non-deterministic, not data).
 *   boolean   - kept as-is.
 *   bigint    - serialized as `{"$bigint":"<decimal>"}` (JSON has no bigint).
 *   null      - a real, PRESENT value. It canonicalizes to `null` and is NEVER
 *               merged with "missing" unless the caller opts in with
 *               `treatNullAsAbsent` (object properties only).
 *   undefined - "missing", NOT a value. Locked semantics:
 *                 * object property, default (`dropUndefined: true`)  -> the key
 *                   is DROPPED. Therefore
 *                     hash({ a: undefined }) === hash({})
 *                     hash({ a: null })      !== hash({})
 *                 * object property, `dropUndefined: false`           -> the key
 *                   is KEPT as the explicit marker `{"$undefined":true}`, which
 *                   is distinct from both `null` and "absent".
 *                 * array element (any option)                        -> the
 *                   explicit marker `{"$undefined":true}` at that index (position
 *                   is preserved; indexes never shift; distinct from `null`).
 *                 * bare top-level `undefined`                        -> the
 *                   explicit marker `{"$undefined":true}`.
 *   Date      - normalized to its UTC ISO-8601 string (`toISOString()`). A Date
 *               and the equivalent ISO string therefore hash identically — this
 *               is deliberate; compare timestamps as ISO strings.
 *   array     - element order is SIGNIFICANT. Normalize the collection yourself
 *               before hashing if order must not matter.
 *   object    - plain objects only. KEY ORDER IS NOT SIGNIFICANT — keys are
 *               sorted lexicographically (by UTF-16 code unit) before serialization.
 *
 *   functions, symbols, class instances (other than Date) - REJECTED.
 *
 * Domain semantics (e.g. "these two statuses are equivalent") must be applied by
 * the caller BEFORE canonicalization — never hidden in here.
 */

import type { CanonicalOptions, ReconcilableValue } from "./types";

const DEFAULTS: Required<CanonicalOptions> = {
  dropUndefined: true,
  treatNullAsAbsent: false,
  trimStrings: false,
  numberPrecision: Number.NaN, // sentinel: "no rounding"
};

/** A fully-normalized value: JSON-serializable, key-sorted, marker-wrapped. */
export type CanonicalValue =
  | null
  | string
  | number
  | boolean
  | CanonicalValue[]
  | { readonly [key: string]: CanonicalValue };

/** Internal marker for "absent" so object canonicalization can drop the key. */
const ABSENT = Symbol("reconciliation.absent");
type Normalized = CanonicalValue | typeof ABSENT;

/**
 * The canonical representation of an `undefined` that is RETAINED (an array
 * element, or an object property when `dropUndefined` is false). Distinct from
 * `null` and from a dropped key. A fresh object each call so callers can't
 * accidentally share a reference.
 */
function undefinedMarker(): CanonicalValue {
  return { $undefined: true };
}

function resolveOptions(options?: CanonicalOptions): Required<CanonicalOptions> {
  return { ...DEFAULTS, ...options };
}

function normalizeNumber(value: number, precision: number): number {
  if (!Number.isFinite(value)) {
    throw new TypeError(`Cannot canonicalize a non-finite number (${value}).`);
  }
  const zeroed = value === 0 ? 0 : value; // collapse -0
  if (Number.isNaN(precision)) return zeroed;
  const factor = 10 ** precision;
  return Math.round(zeroed * factor) / factor;
}

function normalize(value: ReconcilableValue, opts: Required<CanonicalOptions>): Normalized {
  if (value === undefined) {
    // Sentinel — the calling context (object property / array element / root)
    // decides how a "missing" is represented.
    return ABSENT;
  }
  if (value === null) {
    return opts.treatNullAsAbsent ? ABSENT : null;
  }

  const kind = typeof value;

  if (kind === "string") {
    return opts.trimStrings ? (value as string).trim() : (value as string);
  }
  if (kind === "number") {
    return normalizeNumber(value as number, opts.numberPrecision);
  }
  if (kind === "boolean") {
    return value as boolean;
  }
  if (kind === "bigint") {
    return { $bigint: (value as bigint).toString() };
  }
  if (kind === "function" || kind === "symbol") {
    throw new TypeError(`Cannot canonicalize a ${kind}.`);
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new TypeError("Cannot canonicalize an invalid Date.");
    }
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    // Array order is significant — indexes must never shift. An `undefined`
    // element is represented by the explicit `{"$undefined":true}` marker
    // (distinct from a `null` element). `treatNullAsAbsent` is object-scoped and
    // does not remove array elements.
    return value.map((element) => {
      if (element === undefined) return undefinedMarker();
      const normalized = normalize(element, opts);
      return normalized === ABSENT ? null : normalized;
    });
  }

  if (kind === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype) {
      throw new TypeError(
        "Cannot canonicalize a non-plain object (class instances other than Date are not supported).",
      );
    }
    const source = value as Record<string, ReconcilableValue>;
    const out: Record<string, CanonicalValue> = {};
    for (const key of Object.keys(source).sort()) {
      const raw = source[key];
      if (raw === undefined) {
        // "missing" property: dropped by default, kept as an explicit marker
        // only when the caller opts out of dropping.
        if (!opts.dropUndefined) out[key] = undefinedMarker();
        continue;
      }
      const normalized = normalize(raw, opts);
      if (normalized === ABSENT) continue; // treatNullAsAbsent: a null property is dropped
      out[key] = normalized;
    }
    return out;
  }

  throw new TypeError(`Cannot canonicalize value of type ${kind}.`);
}

/**
 * Normalizes a value to its canonical, key-sorted, JSON-serializable form.
 * Object key order does not affect the result; array order does.
 */
export function canonicalize(value: ReconcilableValue, options?: CanonicalOptions): CanonicalValue {
  // A bare top-level `null` is always the present value `null` — `treatNullAsAbsent`
  // is object-property-scoped and never applies at the root or in arrays.
  if (value === null) return null;
  const normalized = normalize(value, resolveOptions(options));
  // A bare top-level `undefined` has no enclosing key to drop — represent it explicitly.
  return normalized === ABSENT ? undefinedMarker() : normalized;
}

/**
 * Deterministic serialization of a canonical value. Because {@link canonicalize}
 * already sorts object keys, a plain `JSON.stringify` of its output is stable
 * across runs and insertion orders.
 */
export function canonicalStringify(value: ReconcilableValue, options?: CanonicalOptions): string {
  return JSON.stringify(canonicalize(value, options));
}
