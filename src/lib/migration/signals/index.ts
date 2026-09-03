/**
 * @fileoverview M38 Migration Observability Signal System (Wave 0 / W0-G5).
 *
 * Exposes:
 * - 17 canonical M38 migration signal definitions & registry
 * - Cardinality & privacy lock (zero user_id / preparation_id / business IDs)
 * - Safe structured shadow comparison signaling
 * - Integration with C4 ReconciliationReport
 * - Integration with M8 MigrationState
 * - Derivation adapter for common RED metrics
 */

export * from "./types";
export * from "./registry";
export * from "./shadow-comparison";
export * from "./red-adapter";
export * from "./emitter";
