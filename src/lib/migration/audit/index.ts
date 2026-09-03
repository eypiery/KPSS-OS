/**
 * @fileoverview Privileged-migration audit-intent primitive (Wave 0 / W0-C5 / §M39).
 *
 * Local, durable, redacted recording of PRIVILEGED MIGRATION INTENT. It records
 * WHO intends WHAT against WHICH context, with lineage — it does NOT authorize
 * or perform anything, and a successful audit write is never equivalent to a
 * successful migration action.
 *
 *   taxonomy   - the closed M39 action list + dotted-namespace names
 *   actor      - bounded actor classes + opaque actor reference
 *   redaction  - sensitive-key / secret-value detection + redaction (fail-closed)
 *   intent     - the record model, validation, build, deterministic serialization, integrity
 *   reconciliation-ref - a safe reference to a C4 report (no raw rows)
 *   repository - append-only persistence contract
 *   in-memory / file repositories - a non-durable and a local-durable adapter
 *   recorder   - the recording seam (validate -> reject/redact -> persist)
 *
 * Wave 1 replaces the file adapter with one that also forwards to the central
 * cross-runtime audit store; NO field semantics change.
 */

export * from "./taxonomy";
export * from "./actor";
export * from "./redaction";
export * from "./reconciliation-ref";
export * from "./intent";
export * from "./repository";
export * from "./in-memory-repository";
export * from "./file-repository";
export * from "./recorder";
