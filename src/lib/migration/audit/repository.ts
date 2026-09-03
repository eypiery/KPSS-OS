/**
 * @fileoverview Local persistence contract for privileged-migration audit intents (W0-C5).
 *
 * APPEND-ONLY. No update, no delete — an audit record is immutable once written.
 * Wave 1 replaces the concrete adapter with one that also forwards to the
 * central cross-runtime audit store; the contract does not change.
 */

import type { MigrationAuditAction } from "./taxonomy";
import type { MigrationActorClass } from "./actor";
import type { RecordedMigrationAuditIntent } from "./intent";

export interface AuditIntentFilter {
  action?: MigrationAuditAction;
  context?: string;
  correlationId?: string;
  actorClass?: MigrationActorClass;
  /** Max records to return (newest first). */
  limit?: number;
}

export interface MigrationAuditIntentRepository {
  /**
   * Durably appends one record. MUST reject (throw) on any failure — a silent
   * success would let a caller believe a privileged action is audited when it
   * is not.
   */
  append(record: RecordedMigrationAuditIntent): Promise<void>;
  /** Returns matching records, newest first. */
  list(filter?: AuditIntentFilter): Promise<RecordedMigrationAuditIntent[]>;
}

/** Shared filter application for adapters. */
export function applyAuditFilter(
  records: readonly RecordedMigrationAuditIntent[],
  filter: AuditIntentFilter = {},
): RecordedMigrationAuditIntent[] {
  let result = records.filter((record) => {
    if (filter.action && record.action !== filter.action) return false;
    if (filter.context && record.context !== filter.context) return false;
    if (filter.correlationId && record.correlationId !== filter.correlationId) return false;
    if (filter.actorClass && record.actor.actorClass !== filter.actorClass) return false;
    return true;
  });

  result = [...result].sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : a.recordedAt > b.recordedAt ? -1 : 0));

  if (typeof filter.limit === "number" && filter.limit >= 0) {
    result = result.slice(0, filter.limit);
  }
  return result;
}
