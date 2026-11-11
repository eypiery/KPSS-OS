/**
 * @fileoverview W4-N Analytics mirror of Progress `events/canonical-json.ts` — Deterministic canonical JSON + hash for backbone idempotency
 * (MIGRATION_ROADMAP §M9.3 Phase 17). Two envelopes that are SEMANTICALLY equal
 * (same keys / values, any key order) produce the same hash; any real
 * difference produces a different hash.
 */

import { createHash } from "node:crypto";

/** Stable stringify: object keys sorted recursively, arrays kept in order. */
export function canonicalJsonStringify(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortDeep((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/** sha256 hex of the canonical JSON form. */
export function canonicalHash(value: unknown): string {
  return createHash("sha256").update(canonicalJsonStringify(value), "utf8").digest("hex");
}
