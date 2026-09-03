/**
 * @fileoverview Canonical privileged-migration action taxonomy (W0-C5 / MIGRATION_ROADMAP §M39).
 *
 * M39 requires privileged migration actions to be audited. This file is the
 * CLOSED list of those actions plus a stable dotted-namespace name for each.
 * Free-form action strings are NOT accepted anywhere in the audit primitive.
 *
 * Recording an audit intent does NOT authorize or perform the action — see
 * `intent.ts` / `recorder.ts`. This module only names the vocabulary.
 */

/** The canonical M39 privileged migration actions. */
export const MIGRATION_AUDIT_ACTIONS = [
  "START_BACKFILL",
  "PAUSE_BACKFILL",
  "RESUME_BACKFILL",
  "CUTOVER",
  "ROLLBACK",
  "WRITER_FENCE",
  "CREDENTIAL_GRANT",
  "CREDENTIAL_REVOKE",
  "MANUAL_RECONCILIATION_OVERRIDE",
  "DATA_CORRECTION",
  "LEGACY_RETIREMENT",
] as const;

export type MigrationAuditAction = (typeof MIGRATION_AUDIT_ACTIONS)[number];

/**
 * Stable dotted-namespace name for each action (for logs / a future central
 * audit transport). The enum value stays the source of truth; this is a view.
 */
export const MIGRATION_AUDIT_ACTION_NAMES = {
  START_BACKFILL: "migration.backfill.start",
  PAUSE_BACKFILL: "migration.backfill.pause",
  RESUME_BACKFILL: "migration.backfill.resume",
  CUTOVER: "migration.authority.cutover",
  ROLLBACK: "migration.authority.rollback",
  WRITER_FENCE: "migration.authority.writer_fence",
  CREDENTIAL_GRANT: "migration.credential.grant",
  CREDENTIAL_REVOKE: "migration.credential.revoke",
  MANUAL_RECONCILIATION_OVERRIDE: "migration.reconciliation.manual_override",
  DATA_CORRECTION: "migration.data.correction",
  LEGACY_RETIREMENT: "migration.legacy.retirement",
} as const satisfies Record<MigrationAuditAction, string>;

export function isMigrationAuditAction(value: unknown): value is MigrationAuditAction {
  return typeof value === "string" && (MIGRATION_AUDIT_ACTIONS as readonly string[]).includes(value);
}

/** Resolves an action from either its enum value or its dotted-namespace name. */
export function resolveMigrationAuditAction(value: unknown): MigrationAuditAction | null {
  if (isMigrationAuditAction(value)) return value;
  if (typeof value === "string") {
    const entry = Object.entries(MIGRATION_AUDIT_ACTION_NAMES).find(([, name]) => name === value);
    if (entry) return entry[0] as MigrationAuditAction;
  }
  return null;
}

/**
 * Actions that, when executed, move a context's canonical M8 migration state
 * (MIGRATION_ROADMAP §M8 state machine). For these, an audit intent MAY carry a
 * `requestedStateAfter`; for every other action it MUST NOT (see `intent.ts`).
 *
 *   START_BACKFILL     TARGET_BOOTSTRAPPING -> BACKFILLING
 *   CUTOVER            READY_FOR_CUTOVER    -> TARGET_AUTHORITY
 *   ROLLBACK           STABILIZING          -> READY_FOR_CUTOVER (traffic fallback window)
 *   LEGACY_RETIREMENT  LEGACY_READ_ONLY     -> LEGACY_RETIRED
 *
 * PAUSE/RESUME stay inside `BACKFILLING`; WRITER_FENCE / CREDENTIAL_* /
 * MANUAL_RECONCILIATION_OVERRIDE / DATA_CORRECTION do not change the state name.
 */
export const STATE_AFFECTING_ACTIONS: ReadonlySet<MigrationAuditAction> = new Set([
  "START_BACKFILL",
  "CUTOVER",
  "ROLLBACK",
  "LEGACY_RETIREMENT",
]);

export function actionAffectsMigrationState(action: MigrationAuditAction): boolean {
  return STATE_AFFECTING_ACTIONS.has(action);
}
