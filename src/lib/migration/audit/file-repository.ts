/**
 * @fileoverview File-backed append-only audit-intent repository (W0-C5).
 *
 * Wave-0 local append-only filesystem adapter: one JSON object per line (JSONL),
 * appended with `O_APPEND` (`flag: 'a'`) via `node:fs/promises` `appendFile`.
 *
 * Durability & Production Constraints:
 * - No power-loss/fsync durability guarantee (relies on standard OS filesystem write buffering without explicit fsync).
 * - Not production deployment durability (unsuitable for ephemeral, stateless, or serverless execution environments).
 * - Survives normal process restarts, but lacks crash-consistency against ungraceful host power termination.
 *
 * There is no existing general-purpose local audit store in the repo (`audit_log` is Knowledge-Engine-scoped;
 * `domain_outbox` is trigger-only with a closed enum), and adding a table is a schema change out
 * of scope for C5 — see the C5 report's "deferred Wave-1 central transport".
 *
 * The file path is a deployment decision — the caller supplies it. Wave 1 swaps
 * this adapter for one that also forwards to the central audit store.
 */

import { appendFile, mkdir, readFile, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { applyAuditFilter, type AuditIntentFilter, type MigrationAuditIntentRepository } from "./repository";
import {
  serializeAuditIntent,
  verifyAuditIntegrity,
  type RecordedMigrationAuditIntent,
} from "./intent";

/** Refuse to read a pathologically large log (protects `list`). */
const MAX_READ_BYTES = 32 * 1024 * 1024;

export class FileMigrationAuditIntentRepository implements MigrationAuditIntentRepository {
  constructor(private readonly filePath: string) {
    if (typeof filePath !== "string" || filePath.trim().length === 0) {
      throw new Error("FileMigrationAuditIntentRepository requires a file path");
    }
  }

  async append(record: RecordedMigrationAuditIntent): Promise<void> {
    if (!verifyAuditIntegrity(record)) {
      throw new Error("Refusing to append an audit record with an invalid integrity hash");
    }
    await mkdir(dirname(this.filePath), { recursive: true });
    // One line per record; `serializeAuditIntent` is deterministic + newline-free.
    await appendFile(this.filePath, `${serializeAuditIntent(record)}\n`, { encoding: "utf8", flag: "a" });
  }

  async list(filter?: AuditIntentFilter): Promise<RecordedMigrationAuditIntent[]> {
    let raw: string;
    try {
      const info = await stat(this.filePath);
      if (info.size > MAX_READ_BYTES) {
        throw new Error(`audit log is too large to list (${info.size} bytes) — use a bounded transport`);
      }
      raw = await readFile(this.filePath, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }

    const records: RecordedMigrationAuditIntent[] = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as RecordedMigrationAuditIntent;
        // Skip corrupt / tampered lines rather than throwing the whole read.
        if (verifyAuditIntegrity(parsed)) records.push(parsed);
      } catch {
        // ignore an unparseable line
      }
    }
    return applyAuditFilter(records, filter);
  }
}
