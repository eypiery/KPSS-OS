/**
 * @fileoverview Request correlation and distributed trace context contracts.
 *
 * Canonical semantics (PLATFORM_ARCHITECTURE §O8–§O11, MIGRATION_ROADMAP §M9.2):
 *
 *   correlation_id — the stable lineage / join ID for ONE root operation
 *                    (user request, scheduler occurrence, webhook, system
 *                    workflow, admin command, integration callback). Minted at
 *                    the root and propagated UNCHANGED through every descendant.
 *
 *   causation_id   — the id of the IMMEDIATE causal parent of a step. Set at
 *                    each hop; forms a causal chain, not a flat group.
 *
 *   W3C Trace Context — `traceparent` + `tracestate` propagate across every
 *                    synchronous BFF -> service hop.
 *
 * This module is dependency-free on purpose (it is imported by the BFF, every
 * Node service, and — as types — client bundles). ID *generation* lives in the
 * BFF-side lineage module, not here.
 */

export const HEADER_REQUEST_ID = "x-request-id" as const;
export const HEADER_TRACE_ID = "x-trace-id" as const;
export const HEADER_CORRELATION_ID = "x-correlation-id" as const;
export const HEADER_CAUSATION_ID = "x-causation-id" as const;
export const HEADER_TRACEPARENT = "traceparent" as const;
export const HEADER_TRACESTATE = "tracestate" as const;

export interface TraceContext {
  requestId: string;
  traceId?: string;
  parentSpanId?: string;
  sampled?: boolean;
}

/**
 * Validates whether a request ID string is safe and bounded.
 * Criteria: 1-64 characters, alphanumeric, hyphen, underscore only.
 */
export function isValidRequestId(id: unknown): id is string {
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  if (trimmed.length < 1 || trimmed.length > 64) return false;
  return /^[a-zA-Z0-9_-]+$/.test(trimmed);
}

/**
 * Sanitizes an incoming request ID header.
 * Returns the valid request ID or null if invalid/unsafe.
 */
export function sanitizeRequestId(id: unknown): string | null {
  if (isValidRequestId(id)) {
    return id.trim();
  }
  return null;
}

// ---------------------------------------------------------------------------
// Correlation / causation lineage IDs
//
// Same safe, bounded shape as a request ID (1-64 chars, `[A-Za-z0-9_-]`), which
// also accepts UUIDs. Kept as distinct named helpers so call sites read as the
// concept they mean and can diverge later without a churny rename.
// ---------------------------------------------------------------------------

/** A correlation ID is valid iff it is a safe, bounded lineage token. */
export function isValidCorrelationId(id: unknown): id is string {
  return isValidRequestId(id);
}

/** Returns the trimmed correlation ID, or null when missing/unsafe. */
export function sanitizeCorrelationId(id: unknown): string | null {
  return sanitizeRequestId(id);
}

/** A causation ID is valid iff it is a safe, bounded lineage token. */
export function isValidCausationId(id: unknown): id is string {
  return isValidRequestId(id);
}

/** Returns the trimmed causation ID, or null when missing/unsafe. */
export function sanitizeCausationId(id: unknown): string | null {
  return sanitizeRequestId(id);
}

// ---------------------------------------------------------------------------
// W3C Trace Context (https://www.w3.org/TR/trace-context/)
// ---------------------------------------------------------------------------

/** A parsed W3C `traceparent` header. */
export interface TraceParent {
  /** 2 hex digits. `"00"` for the current spec. */
  version: string;
  /** 32 hex digits, not all-zero — the trace this span belongs to. */
  traceId: string;
  /** 16 hex digits, not all-zero — the span id of the caller (this span's parent). */
  parentId: string;
  /** 2 hex digits — trace-flags (bit 0 = sampled). */
  flags: string;
}

const TRACEPARENT_RE =
  /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})(-.*)?$/;

const ALL_ZERO_RE = /^0+$/;

/**
 * Parses a W3C `traceparent` field VALUE. Returns null for anything malformed,
 * the "invalid" version `ff`, an all-zero trace-id / parent-id, or trailing data
 * on a version-`00` value (forbidden by the spec). Forward-compatible: a future
 * version may carry extra `-`-delimited fields.
 *
 * The W3C Trace Context spec defines field-value hex digits as lowercase
 * (`HEXDIGLC`). This is a VALUE, not an HTTP header NAME — it is NOT
 * lower-cased or trimmed here; an uppercase or padded value is invalid, and the
 * canonical JSON Schema `W3CTraceparent` enforces exactly the same domain.
 */
export function parseTraceparent(value: unknown): TraceParent | null {
  if (typeof value !== "string") return null;
  const match = TRACEPARENT_RE.exec(value);
  if (!match) return null;

  const [, version, traceId, parentId, flags, trailing] = match;
  if (version === "ff") return null;
  if (version === "00" && trailing) return null;
  if (ALL_ZERO_RE.test(traceId) || ALL_ZERO_RE.test(parentId)) return null;

  return { version, traceId, parentId, flags };
}

/** True iff `value` is a well-formed, propagatable `traceparent` string. */
export function isValidTraceparent(value: unknown): value is string {
  return parseTraceparent(value) !== null;
}

/** Serializes a {@link TraceParent} back to header form. */
export function formatTraceparent(tp: TraceParent): string {
  return `${tp.version}-${tp.traceId}-${tp.parentId}-${tp.flags}`;
}

/**
 * The ONE exact `tracestate` acceptance domain — shared byte-for-byte by the
 * Node validator ({@link isValidTracestate}), the event-envelope factory
 * (`events.ts`), and the canonical JSON Schema
 * (`shared/scalars.v1.json#/$defs/Tracestate`), parity-locked in the contracts
 * test suite against the RESOLVED schema.
 *
 * KPSS-OS treats `tracestate` as an OPAQUE pass-through token — it is never
 * parsed into W3C list members. The domain is deliberately conservative:
 *
 *   - a string of 1..512 RAW characters (no trimming, no normalization);
 *   - printable ASCII only, U+0020 (space) through U+007E (`~`);
 *   - at least one non-space character (whitespace-only is rejected);
 *   - tabs, CR, LF, other C0 / C1 controls, DEL and every non-ASCII code point
 *     are rejected;
 *   - leading / trailing U+0020 spaces are tolerated (opaque — not ours to
 *     touch) and are carried through UNCHANGED.
 *
 * An accepted value is propagated CHARACTER-FOR-CHARACTER — nothing here mutates
 * it (no `trim`, no case-fold, no canonicalization).
 */
const TRACESTATE_MAX_RAW_LENGTH = 512;

// `[ -~]` = printable ASCII U+0020..U+007E; `[!-~]` = the same minus the space.
// The mandatory middle `[!-~]` forces "at least one non-space character". The
// literal-character ranges parse identically with or without the RegExp `u`
// flag, so this matches the canonical JSON Schema `pattern` exactly.
const TRACESTATE_RE = /^[ -~]*[!-~][ -~]*$/;

/** True iff `value` is exactly within the opaque `tracestate` acceptance domain. */
export function isValidTracestate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length < 1 || value.length > TRACESTATE_MAX_RAW_LENGTH) return false;
  return TRACESTATE_RE.test(value);
}

/**
 * Returns the incoming `tracestate` header VALUE UNCHANGED when it is within
 * {@link isValidTracestate}, or `null` when it is absent / out of domain — the
 * trace still propagates via `traceparent`.
 *
 * NON-MUTATING by contract: it never trims, case-folds or canonicalizes. `" x "`
 * stays `" x "`. (Kept as a named helper so header call sites read as intent; the
 * validation predicate is {@link isValidTracestate}.)
 */
export function sanitizeTracestate(value: unknown): string | null {
  return isValidTracestate(value) ? value : null;
}
