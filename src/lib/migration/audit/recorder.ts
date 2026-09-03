/**
 * @fileoverview The local recording seam for privileged-migration audit intent (W0-C5).
 *
 * `record()` validates → (rejects OR redacts) → stamps → persists. Its result is
 * a discriminated union that CANNOT be read as "the migration action succeeded":
 *
 *   { recorded: true,  intent }                       -> the intent is durably audited
 *   { recorded: false, reason, errors }               -> NOT audited
 *
 * M8 SAFETY: recording an intent never authorizes or performs an action, never
 * changes an M8 state / kill-switch state / writer fence / the one-authority
 * invariant. A caller that gets `recorded: false` MUST treat the privileged
 * action as UN-audited (do not proceed; escalate for manual audit).
 */

import { applyAuditFilter, type AuditIntentFilter, type MigrationAuditIntentRepository } from "./repository";
import {
  buildAuditIntent,
  redactAuditIntentInput,
  type MigrationAuditIntentInput,
  type RecordedMigrationAuditIntent,
} from "./intent";

export type AuditRecordResult =
  | { recorded: true; intent: RecordedMigrationAuditIntent }
  | {
      recorded: false;
      reason: "VALIDATION_FAILED" | "PERSISTENCE_FAILED";
      errors: string[];
    };

export interface MigrationAuditRecorderOptions {
  /**
   * When true, known-sensitive metadata keys / secret-shaped values are REDACTED
   * and the record is still written. Default false — the primitive rejects
   * fail-closed instead.
   */
  redactInsteadOfReject?: boolean;
  /** Injectable clock (tests). */
  now?: () => Date;
  /** Injectable id generator (tests). */
  generateId?: () => string;
}

export class MigrationAuditRecorder {
  constructor(
    private readonly repository: MigrationAuditIntentRepository,
    private readonly options: MigrationAuditRecorderOptions = {},
  ) {}

  async record(input: MigrationAuditIntentInput): Promise<AuditRecordResult> {
    const prepared = this.options.redactInsteadOfReject
      ? redactAuditIntentInput(input)
      : input;

    const build = buildAuditIntent(prepared, {
      now: this.options.now,
      generateId: this.options.generateId,
    });
    if (!build.ok || !build.intent) {
      return { recorded: false, reason: "VALIDATION_FAILED", errors: build.errors };
    }

    const recordedAt = (this.options.now ?? (() => new Date()))().toISOString();
    const record: RecordedMigrationAuditIntent = { ...build.intent, recordedAt };

    try {
      await this.repository.append(record);
    } catch (err) {
      // Persistence failed -> the intent is NOT audited. Never surface anything
      // that could be read as action success.
      return {
        recorded: false,
        reason: "PERSISTENCE_FAILED",
        errors: [err instanceof Error ? err.message : "unknown persistence error"],
      };
    }

    return { recorded: true, intent: record };
  }

  async list(filter?: AuditIntentFilter): Promise<RecordedMigrationAuditIntent[]> {
    return this.repository.list(filter);
  }
}

export { applyAuditFilter };
