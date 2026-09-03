/**
 * @fileoverview In-memory audit-intent repository (W0-C5) — for tests and
 * ephemeral / non-durable contexts. NOT durable: process exit loses records.
 */

import { applyAuditFilter, type AuditIntentFilter, type MigrationAuditIntentRepository } from "./repository";
import { verifyAuditIntegrity, type RecordedMigrationAuditIntent } from "./intent";

export class InMemoryMigrationAuditIntentRepository implements MigrationAuditIntentRepository {
  private readonly records: RecordedMigrationAuditIntent[] = [];

  async append(record: RecordedMigrationAuditIntent): Promise<void> {
    if (!verifyAuditIntegrity(record)) {
      throw new Error("Refusing to append an audit record with an invalid integrity hash");
    }
    this.records.push(record);
  }

  async list(filter?: AuditIntentFilter): Promise<RecordedMigrationAuditIntent[]> {
    return applyAuditFilter(this.records, filter);
  }

  /** Test helper: total appended so far. */
  size(): number {
    return this.records.length;
  }
}
