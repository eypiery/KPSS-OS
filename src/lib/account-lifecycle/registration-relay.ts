/**
 * @fileoverview W2-N1 — the Core `account.registered` RELAY: Core `domain_outbox` → the local platform event backbone
 * (`platform_event_backbone`, the Wave-1 transport the Spring Account Lifecycle registration shadow consumer reads).
 *
 * Producer side (migration 0053): `handle_new_user()` writes ONE `account.registered` outbox row in the same transaction
 * that creates the profile. This module turns each such row into the M9.2 ENRICHED envelope of the neutral contract
 * (`account.registered` v1, typed by `@kpss/contracts`) and publishes it:
 *
 *  - DETERMINISTIC: every envelope field comes from the persisted row — `eventId` = outbox row id, `occurredAt` = the
 *    committing transaction time, `aggregateId` / `payload.userId` = the Supabase Auth `sub`, `correlationId` derived from
 *    the event id (a registration is a ROOT operation, so `causationId` is `null`). Re-relaying a row yields the SAME
 *    envelope byte for byte, which is what makes publication idempotent.
 *  - IDEMPOTENT + FAIL-CLOSED publish: `INSERT … ON CONFLICT (event_id) DO NOTHING`; an existing row with the same
 *    canonical envelope is ALREADY_PRESENT, a different one is a conflict (never overwritten).
 *  - AT-LEAST-ONCE: rows are claimed `FOR UPDATE SKIP LOCKED` (bounded batch) inside a Core transaction, published, then
 *    marked processed; a publish failure leaves the row unprocessed with a bounded, sanitised `last_error` and an
 *    incremented `attempt_count` (retried by the next run). Only `account.registered` rows are touched.
 *  - The optional non-nullable envelope fields (`aggregateVersion`, `traceparent`, `tracestate`) are OMITTED, never
 *    `null` — the wire rule the Spring consumer's validator enforces.
 *
 * COMPOSITION-ABSENT on purpose (the same posture as the Spring relays): this is a library over two injected SQL
 * runners. No deployed worker, schedule or environment variable is added; running it outside a local / disposable setup
 * is an EXTERNAL item. The real Supabase Auth-hook producer stays EXTERNAL as well.
 */

import { generated } from "@kpss/contracts";

/** The account.registered envelope as the neutral contract generates it. */
export type AccountRegisteredEnvelope = generated.AccountRegisteredEvent;

export const ACCOUNT_REGISTERED_EVENT_TYPE = "account.registered" as const;
export const ACCOUNT_REGISTERED_ENVELOPE_VERSION = "1.0.0" as const;
export const CORE_PRODUCER = "kpss-core" as const;

const DEFAULT_BATCH = 50;
const MAX_BATCH = 200;
const MAX_LAST_ERROR = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A minimal SQL runner (postgres.js / PGlite adapters). Parameters are always bound, never interpolated. */
export interface SqlRunner {
  query<T extends Record<string, unknown>>(text: string, params?: readonly unknown[]): Promise<T[]>;
  transaction<R>(fn: (tx: SqlRunner) => Promise<R>): Promise<R>;
}

/** The persisted outbox row the envelope is built from. */
export interface RegistrationOutboxRow {
  readonly id: string;
  readonly aggregateId: string;
  readonly payloadUserId: unknown;
  readonly createdAt: Date | string;
}

export class RegistrationOutboxRowError extends Error {
  constructor(reason: string) {
    super(`account.registered outbox row is not publishable: ${reason}`);
    this.name = "RegistrationOutboxRowError";
  }
}

export class BackbonePublishConflictError extends Error {
  constructor(readonly eventId: string) {
    super("the backbone already holds a DIFFERENT envelope under this event id");
    this.name = "BackbonePublishConflictError";
  }
}

/** Root-operation correlation id derived from the event id (bounded LineageId: `^[A-Za-z0-9_-]+$`, ≤ 64). */
export function registrationCorrelationId(eventId: string): string {
  return `acct-reg-${eventId.replace(/-/g, "")}`;
}

/** Builds the M9.2 envelope from the persisted row; throws on a row that cannot be a valid fact. */
export function buildAccountRegisteredEnvelope(row: RegistrationOutboxRow): AccountRegisteredEnvelope {
  const eventId = String(row.id).toLowerCase();
  const userId = String(row.aggregateId).toLowerCase();
  if (!UUID_RE.test(eventId)) throw new RegistrationOutboxRowError("event id is not a UUID");
  if (!UUID_RE.test(userId)) throw new RegistrationOutboxRowError("aggregate id is not a UUID");
  if (typeof row.payloadUserId !== "string" || row.payloadUserId.toLowerCase() !== userId) {
    throw new RegistrationOutboxRowError("payload userId does not match the aggregate id");
  }
  const created = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt);
  if (Number.isNaN(created.getTime())) throw new RegistrationOutboxRowError("created_at is not a timestamp");
  const correlationId = registrationCorrelationId(eventId);
  return {
    eventId,
    type: ACCOUNT_REGISTERED_EVENT_TYPE,
    version: ACCOUNT_REGISTERED_ENVELOPE_VERSION,
    occurredAt: created.toISOString(),
    traceId: correlationId,
    producer: CORE_PRODUCER,
    payload: { userId },
    correlationId,
    causationId: null,
    aggregateType: "account",
    aggregateId: userId,
  };
}

/** Canonical JSON: object keys sorted recursively, no whitespace — the idempotency comparison form. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export type PublishOutcome = "PUBLISHED" | "ALREADY_PRESENT";

/**
 * Publishes one envelope to `platform_event_backbone` (the table the Spring foundation provisions).
 *
 * The envelope parameter is bound as TEXT and cast in SQL (`$4::text::jsonb`): a driver that serialises `jsonb`
 * parameters itself (postgres.js JSON-encodes a value bound to a `jsonb` slot) would otherwise store the already
 * serialised string as a JSON string scalar, which the Spring consumer rightly rejects. Found by the cross-runtime
 * proof `CrossRuntimeRegistrationRelayIT` (real PostgreSQL + postgres.js); PGlite does not re-encode.
 */
export async function publishToPlatformBackbone(backbone: SqlRunner, envelope: AccountRegisteredEnvelope): Promise<PublishOutcome> {
  const canonical = canonicalJson(envelope);
  const inserted = await backbone.query<{ event_id: string }>(
    `INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
     VALUES ($1::uuid, $2, $3, $4::text::jsonb)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id::text AS event_id`,
    [envelope.eventId, envelope.type, canonical, JSON.stringify(envelope)],
  );
  if (inserted.length === 1) return "PUBLISHED";
  const existing = await backbone.query<{ canonical_envelope: string }>(
    "SELECT canonical_envelope FROM platform_event_backbone WHERE event_id = $1::uuid",
    [envelope.eventId],
  );
  if (existing.length === 1 && existing[0].canonical_envelope === canonical) return "ALREADY_PRESENT";
  throw new BackbonePublishConflictError(envelope.eventId);
}

export interface RelayResult {
  readonly claimed: number;
  readonly published: number;
  readonly alreadyPresent: number;
  readonly failed: number;
}

function sanitizeError(err: unknown): string {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : "relay failure";
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_LAST_ERROR);
}

/**
 * One bounded relay pass. Claims up to `batchSize` unprocessed `account.registered` rows (oldest first, SKIP LOCKED),
 * publishes each, and marks it processed; a failure is recorded on the row and the pass continues with the next row.
 */
export async function relayAccountRegisteredOnce(
  core: SqlRunner,
  backbone: SqlRunner,
  options: { batchSize?: number } = {},
): Promise<RelayResult> {
  const limit = Math.min(Math.max(1, Math.trunc(options.batchSize ?? DEFAULT_BATCH)), MAX_BATCH);
  return core.transaction(async (tx) => {
    const rows = await tx.query<{ id: string; aggregate_id: string; payload_user_id: unknown; created_at: Date | string }>(
      `SELECT id::text AS id, aggregate_id, payload->>'userId' AS payload_user_id, created_at
       FROM public.domain_outbox
       WHERE event_type = 'account.registered' AND processed_at IS NULL
       ORDER BY created_at, id
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [limit],
    );
    let published = 0;
    let alreadyPresent = 0;
    let failed = 0;
    for (const row of rows) {
      try {
        const envelope = buildAccountRegisteredEnvelope({
          id: row.id,
          aggregateId: row.aggregate_id,
          payloadUserId: row.payload_user_id,
          createdAt: row.created_at,
        });
        const outcome = await publishToPlatformBackbone(backbone, envelope);
        if (outcome === "PUBLISHED") published++;
        else alreadyPresent++;
        await tx.query("UPDATE public.domain_outbox SET processed_at = now() WHERE id = $1::uuid AND processed_at IS NULL", [row.id]);
      } catch (err) {
        failed++;
        await tx.query("UPDATE public.domain_outbox SET attempt_count = attempt_count + 1, last_error = $2 WHERE id = $1::uuid", [
          row.id,
          sanitizeError(err),
        ]);
      }
    }
    return { claimed: rows.length, published, alreadyPresent, failed };
  });
}
