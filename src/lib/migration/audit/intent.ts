/**
 * @fileoverview The privileged-migration audit-intent record (W0-C5 / §M39).
 *
 * A machine-readable, bounded, redacted record of a PRIVILEGED MIGRATION INTENT.
 *
 * WHAT THIS IS NOT:
 *   - It does not authorize or perform any migration action.
 *   - It does not change any M8 migration state, kill-switch state, writer
 *     fencing, or the one-authority invariant.
 *   - A built / validated / serialized intent is NOT a successful action.
 *
 * Designed so Wave 1 can transport these records verbatim into the central
 * cross-runtime audit store without redefining any field semantics.
 */

import { createHash } from "node:crypto";
import {
  isValidCausationId,
  isValidCorrelationId,
  sanitizeCausationId,
  sanitizeCorrelationId,
} from "@kpss/contracts";
import { isKnownMigrationContext } from "@/lib/migration/contexts";
import { isMigrationState, type MigrationState } from "@/lib/migration/types";
import {
  isMigrationActorClass,
  validateMigrationActor,
  type MigrationActor,
} from "./actor";
import {
  detectSecretInText,
  redactMetadata,
  scanForSecrets,
  REDACTED,
} from "./redaction";
import { isReconciliationOverrideRef, type ReconciliationOverrideRef } from "./reconciliation-ref";
import {
  actionAffectsMigrationState,
  isMigrationAuditAction,
  MIGRATION_AUDIT_ACTION_NAMES,
  resolveMigrationAuditAction,
  type MigrationAuditAction,
} from "./taxonomy";

export const AUDIT_INTENT_SCHEMA_VERSION = "1.0.0" as const;

/** A migration-context scope for a privileged action. */
export type MigrationAuditContext = string; // validated: a known migration context or `platform`

/** The pseudo-context for a genuinely cross-cutting privileged action. */
export const PLATFORM_AUDIT_CONTEXT = "platform" as const;

export type MigrationAuditStatus = "INTENDED" | "EXECUTED" | "FAILED" | "ABORTED";
export const MIGRATION_AUDIT_STATUSES: readonly MigrationAuditStatus[] = [
  "INTENDED",
  "EXECUTED",
  "FAILED",
  "ABORTED",
];

/** Bounded metadata: a shallow map of safe scalars. */
export type AuditMetadataValue = string | number | boolean | null;
export type AuditMetadata = Record<string, AuditMetadataValue | AuditMetadataValue[]>;

const MAX_METADATA_KEYS = 24;
const MAX_METADATA_VALUE_LENGTH = 1024;
const MAX_METADATA_SERIALIZED_BYTES = 8192;
const MAX_REASON_LENGTH = 512;
const TICKET_REF_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/** What a caller supplies to record an intent. */
export interface MigrationAuditIntentInput {
  /** Enum value or its dotted-namespace name. */
  action: MigrationAuditAction | string;
  /** A known migration context key, or `"platform"` for cross-cutting actions. */
  context: MigrationAuditContext;
  actor: MigrationActor;
  /** Root-operation lineage id (§O10). Required — every privileged action has a lineage. */
  correlationId: string;
  /** Immediate causal parent, when available (§O10). */
  causationId?: string | null;
  /** Optional bounded free-text reason. */
  reason?: string | null;
  /** Optional bounded ticket reference (e.g. `MIG-42`, `JIRA-1234`). */
  ticketRef?: string | null;
  /** The M8 state the context is in when the intent is formed (informational). */
  migrationStateBefore?: MigrationState | null;
  /** The M8 state the action would move the context to — ONLY for state-affecting actions. */
  requestedStateAfter?: MigrationState | null;
  status?: MigrationAuditStatus;
  /** Safe reference to a C4 reconciliation result — ONLY for MANUAL_RECONCILIATION_OVERRIDE. */
  reconciliationRef?: ReconciliationOverrideRef | null;
  /** Bounded, safe metadata. Sensitive keys / secret-shaped values are rejected. */
  metadata?: AuditMetadata | null;
  /** ISO 8601 UTC time the intent was formed. Defaults to now. */
  occurredAt?: string;
}

/** The persisted, immutable audit-intent record. */
export interface RecordedMigrationAuditIntent {
  schemaVersion: typeof AUDIT_INTENT_SCHEMA_VERSION;
  /** Stable audit-intent id (UUID v4). */
  id: string;
  action: MigrationAuditAction;
  /** The dotted-namespace name of `action` (denormalised for transport / logs). */
  actionName: string;
  context: MigrationAuditContext;
  actor: MigrationActor;
  correlationId: string;
  causationId: string | null;
  reason: string | null;
  ticketRef: string | null;
  migrationStateBefore: MigrationState | null;
  requestedStateAfter: MigrationState | null;
  affectsMigrationState: boolean;
  status: MigrationAuditStatus;
  reconciliationRef: ReconciliationOverrideRef | null;
  metadata: AuditMetadata;
  occurredAt: string;
  /** Set by the repository when the record is durably persisted. */
  recordedAt: string;
  /** SHA-256 over the canonical form of every field above `integrity`. */
  integrity: { algorithm: "sha256"; hash: string };
}

export interface AuditIntentValidationResult {
  valid: boolean;
  errors: string[];
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function validateContext(context: unknown, errors: string[]): void {
  if (typeof context !== "string" || context.trim().length === 0) {
    errors.push("context is required");
    return;
  }
  const trimmed = context.trim();
  if (trimmed !== PLATFORM_AUDIT_CONTEXT && !isKnownMigrationContext(trimmed)) {
    errors.push(
      `context "${trimmed}" is not a known migration context (or "${PLATFORM_AUDIT_CONTEXT}")`,
    );
  }
}

function validateLineage(input: MigrationAuditIntentInput, errors: string[]): void {
  if (!isValidCorrelationId(input.correlationId)) {
    errors.push("correlationId is required and must be a safe, bounded lineage id");
  }
  if (input.causationId != null && !isValidCausationId(input.causationId)) {
    errors.push("causationId, when present, must be a safe, bounded lineage id");
  }
  if (
    input.causationId != null &&
    isValidCorrelationId(input.correlationId) &&
    sanitizeCausationId(input.causationId) === sanitizeCorrelationId(input.correlationId)
  ) {
    // Not fatal, but a causation id equal to the correlation id usually means the
    // two concepts were confused (§O10). Flag it.
    errors.push("causationId equals correlationId — likely a lineage confusion (§O10)");
  }
}

function validateStateFields(
  action: MigrationAuditAction | null,
  input: MigrationAuditIntentInput,
  errors: string[],
): void {
  if (input.migrationStateBefore != null && !isMigrationState(input.migrationStateBefore)) {
    errors.push("migrationStateBefore must be a canonical M8 state");
  }
  if (input.requestedStateAfter != null && !isMigrationState(input.requestedStateAfter)) {
    errors.push("requestedStateAfter must be a canonical M8 state");
  }

  if (!action) return;
  const affects = actionAffectsMigrationState(action);

  if (!affects && input.requestedStateAfter != null) {
    errors.push(
      `action ${action} does not move the M8 state — requestedStateAfter must be omitted`,
    );
  }
  if (
    affects &&
    input.migrationStateBefore != null &&
    input.requestedStateAfter != null &&
    input.migrationStateBefore === input.requestedStateAfter
  ) {
    errors.push("requestedStateAfter must differ from migrationStateBefore for a state-affecting action");
  }
}

function validateReconciliationRef(
  action: MigrationAuditAction | null,
  input: MigrationAuditIntentInput,
  errors: string[],
): void {
  const present = input.reconciliationRef != null;
  if (present && !isReconciliationOverrideRef(input.reconciliationRef)) {
    errors.push("reconciliationRef is malformed (use buildReconciliationOverrideRef)");
  }
  if (action === "MANUAL_RECONCILIATION_OVERRIDE" && !present) {
    errors.push("MANUAL_RECONCILIATION_OVERRIDE requires a reconciliationRef");
  }
  if (action && action !== "MANUAL_RECONCILIATION_OVERRIDE" && present) {
    errors.push(`action ${action} must not carry a reconciliationRef`);
  }
}

function validateMetadata(metadata: unknown, errors: string[]): void {
  if (metadata == null) return;
  if (typeof metadata !== "object" || Array.isArray(metadata)) {
    errors.push("metadata must be a plain object");
    return;
  }
  const entries = Object.entries(metadata as Record<string, unknown>);
  if (entries.length > MAX_METADATA_KEYS) {
    errors.push(`metadata has too many keys (max ${MAX_METADATA_KEYS})`);
  }

  for (const [key, value] of entries) {
    const values = Array.isArray(value) ? value : [value];
    for (const v of values) {
      if (v === null) continue;
      const t = typeof v;
      if (t !== "string" && t !== "number" && t !== "boolean") {
        errors.push(`metadata.${key} must be a scalar or array of scalars (no nested objects)`);
      }
      if (t === "string" && (v as string).length > MAX_METADATA_VALUE_LENGTH) {
        errors.push(`metadata.${key} value is too long (max ${MAX_METADATA_VALUE_LENGTH} chars)`);
      }
      if (t === "number" && !Number.isFinite(v)) {
        errors.push(`metadata.${key} must be a finite number`);
      }
    }
  }

  const scan = scanForSecrets(metadata);
  for (const sensitiveKey of scan.sensitiveKeys) {
    errors.push(`metadata.${sensitiveKey} is a sensitive key — rejected (fail-closed)`);
  }
  for (const secret of scan.secretValues) {
    errors.push(`metadata.${secret.path} looks like a ${secret.pattern} secret — rejected (fail-closed)`);
  }

  try {
    const bytes = Buffer.byteLength(JSON.stringify(metadata), "utf8");
    if (bytes > MAX_METADATA_SERIALIZED_BYTES) {
      errors.push(`metadata is too large (${bytes} bytes, max ${MAX_METADATA_SERIALIZED_BYTES})`);
    }
  } catch {
    errors.push("metadata is not JSON-serializable");
  }
}

/**
 * Returns a copy of the input with sensitive metadata keys / secret-shaped
 * values redacted, and a secret-shaped `reason` blanked. Used only by the
 * recorder's opt-in `redactInsteadOfReject` path — the default path REJECTS.
 */
export function redactAuditIntentInput(input: MigrationAuditIntentInput): MigrationAuditIntentInput {
  return {
    ...input,
    reason:
      input.reason != null && detectSecretInText(input.reason) ? REDACTED : input.reason,
    metadata:
      input.metadata != null
        ? (redactMetadata(input.metadata) as AuditMetadata)
        : input.metadata,
  };
}

/** Validates a raw input WITHOUT persisting. Returns every problem found. */
export function validateAuditIntentInput(input: unknown): AuditIntentValidationResult {
  const errors: string[] = [];

  if (typeof input !== "object" || input === null) {
    return { valid: false, errors: ["audit intent input must be an object"] };
  }
  const candidate = input as MigrationAuditIntentInput;

  const action = resolveMigrationAuditAction(candidate.action);
  if (!action) {
    errors.push(
      `action "${String(candidate.action)}" is not a canonical M39 migration action`,
    );
  }

  validateContext(candidate.context, errors);

  const actorResult = validateMigrationActor(candidate.actor);
  errors.push(...actorResult.errors);

  validateLineage(candidate, errors);
  validateStateFields(action, candidate, errors);
  validateReconciliationRef(action, candidate, errors);
  validateMetadata(candidate.metadata, errors);

  if (candidate.reason != null) {
    if (typeof candidate.reason !== "string") {
      errors.push("reason must be a string");
    } else {
      if (candidate.reason.length > MAX_REASON_LENGTH) errors.push("reason is too long");
      if (detectSecretInText(candidate.reason)) errors.push("reason looks like it contains a secret — rejected");
    }
  }

  if (candidate.ticketRef != null) {
    if (typeof candidate.ticketRef !== "string" || !TICKET_REF_RE.test(candidate.ticketRef)) {
      errors.push("ticketRef must be a short slug (e.g. MIG-42)");
    }
  }

  if (candidate.status != null && !MIGRATION_AUDIT_STATUSES.includes(candidate.status)) {
    errors.push(`status must be one of ${MIGRATION_AUDIT_STATUSES.join(", ")}`);
  }

  if (candidate.occurredAt != null && Number.isNaN(Date.parse(candidate.occurredAt))) {
    errors.push("occurredAt must be an ISO 8601 timestamp");
  }

  return { valid: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

export interface BuildAuditIntentOptions {
  /** Injectable id generator (tests). */
  generateId?: () => string;
  /** Injectable clock (tests). */
  now?: () => Date;
}

export interface BuildAuditIntentResult {
  ok: boolean;
  intent?: RecordedMigrationAuditIntent;
  errors: string[];
}

/**
 * Validates + normalises an input into an immutable {@link RecordedMigrationAuditIntent}
 * (without `recordedAt` — that is stamped at persistence). `integrity.hash` is
 * computed over the canonical form.
 */
export function buildAuditIntent(
  input: MigrationAuditIntentInput,
  options: BuildAuditIntentOptions = {},
): BuildAuditIntentResult {
  const validation = validateAuditIntentInput(input);
  if (!validation.valid) return { ok: false, errors: validation.errors };

  const action = resolveMigrationAuditAction(input.action) as MigrationAuditAction;
  const now = (options.now ?? (() => new Date()))();
  const id = (options.generateId ?? (() => crypto.randomUUID()))();

  const withoutIntegrity = {
    schemaVersion: AUDIT_INTENT_SCHEMA_VERSION,
    id,
    action,
    actionName: MIGRATION_AUDIT_ACTION_NAMES[action],
    context: input.context.trim(),
    actor: { actorClass: input.actor.actorClass, actorRef: input.actor.actorRef.trim() },
    correlationId: sanitizeCorrelationId(input.correlationId) as string,
    causationId: input.causationId != null ? sanitizeCausationId(input.causationId) : null,
    reason: input.reason != null ? input.reason.trim() : null,
    ticketRef: input.ticketRef != null ? input.ticketRef : null,
    migrationStateBefore: input.migrationStateBefore ?? null,
    requestedStateAfter: input.requestedStateAfter ?? null,
    affectsMigrationState: actionAffectsMigrationState(action),
    status: input.status ?? "INTENDED",
    reconciliationRef: input.reconciliationRef ?? null,
    metadata: (input.metadata ?? {}) as AuditMetadata,
    occurredAt: input.occurredAt ?? now.toISOString(),
    recordedAt: "", // placeholder — set by the repository; excluded from the hash
  } satisfies Omit<RecordedMigrationAuditIntent, "integrity">;

  const hash = computeIntegrityHash(withoutIntegrity);

  return {
    ok: true,
    intent: { ...withoutIntegrity, integrity: { algorithm: "sha256", hash } },
    errors: [],
  };
}

// ---------------------------------------------------------------------------
// Deterministic serialization + integrity
// ---------------------------------------------------------------------------

/** Deterministic (key-sorted) JSON for one record — stable across runs / key order. */
export function serializeAuditIntent(record: RecordedMigrationAuditIntent): string {
  return stableStringify(record);
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, val) => {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      return Object.fromEntries(
        Object.entries(val as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }
    return val;
  });
}

function computeIntegrityHash(record: Omit<RecordedMigrationAuditIntent, "integrity">): string {
  // `recordedAt` is stamped later by the repository and is therefore excluded.
  const { recordedAt: _recordedAt, ...hashable } = record;
  void _recordedAt;
  return createHash("sha256").update(stableStringify(hashable), "utf8").digest("hex");
}

/**
 * Recomputes the integrity hash and confirms it matches (`recordedAt` excluded).
 * A mismatch means the record was altered after it was built.
 */
export function verifyAuditIntegrity(record: RecordedMigrationAuditIntent): boolean {
  if (!record?.integrity || record.integrity.algorithm !== "sha256") return false;
  const { integrity: _integrity, ...rest } = record;
  void _integrity;
  return computeIntegrityHash(rest) === record.integrity.hash;
}

export { isMigrationAuditAction, isMigrationActorClass };
