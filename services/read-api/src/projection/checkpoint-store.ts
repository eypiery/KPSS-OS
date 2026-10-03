/**
 * @fileoverview L4 data access of the consumer substrate (W4-B): checkpoints, the
 * durable gap buffer, the quarantine and the local user guard / fence. Every function
 * takes the CALLER'S transaction handle — nothing here opens its own transaction, so
 * the apply engine can keep the projector effect, the checkpoint advance, the buffer
 * and the quarantine in ONE L4 transaction.
 *
 * Every projection-execution row carries (projection_name, projection_version), and
 * every WHERE / ON CONFLICT below includes BOTH, so `v_old` and `v_next` coexist
 * without collisions.
 */

import {
  type BootstrapMode,
  type L4Transaction,
  type OrderedStreamEvent,
  type ProjectionIdentity,
  type QuarantineState,
  type StreamAddress,
  type StreamState,
} from "./model.js";
import { BootstrapModeMismatchError } from "./errors.js";

function toSafeNumber(value: unknown, what: string): number {
  const n = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${what}: value is not a safe non-negative integer`);
  return n;
}

function iso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

function parseEnvelope(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

// ---------------------------------------------------------------------------------------------
// user guard + local fence
// ---------------------------------------------------------------------------------------------

/**
 * Take the SHARED per-user guard for the rest of the transaction. {@link fenceAndPurgeUser}
 * takes the EXCLUSIVE one, so a purge waits for every in-flight apply of that user and every
 * later apply observes the committed fence — no late event can slip a row in behind a purge.
 * Different streams of one user share the lock (no serialization); different users never
 * conflict. A hash collision only adds harmless serialization.
 */
export async function acquireUserGuard(tx: L4Transaction, userId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock_shared(hashtextextended(${userGuardKey(userId)}::text, 0))`;
}

/** The lock key shared by the SHARED apply guard and the EXCLUSIVE purge guard. */
export function userGuardKey(userId: string): string {
  return "projection-user:" + userId.toLowerCase();
}

export async function isUserFenced(tx: L4Transaction, userId: string): Promise<boolean> {
  const rows = await tx`SELECT 1 FROM projection_subject_fence WHERE user_id = ${userId}::uuid`;
  return rows.length > 0;
}

// ---------------------------------------------------------------------------------------------
// checkpoints
// ---------------------------------------------------------------------------------------------

export interface CheckpointRow {
  readonly userId: string | null;
  readonly bootstrapMode: BootstrapMode;
  readonly baselineAttached: boolean;
  readonly lastAppliedSequence: number;
  readonly highestSeenSequence: number;
  readonly streamState: StreamState;
  readonly lastAppliedAt: string | null;
  readonly asOf: string | null;
}

function mapCheckpoint(r: Record<string, unknown>): CheckpointRow {
  return {
    userId: r.user_id === null || r.user_id === undefined ? null : String(r.user_id).toLowerCase(),
    bootstrapMode: String(r.bootstrap_mode) as BootstrapMode,
    baselineAttached: Boolean(r.baseline_attached),
    lastAppliedSequence: toSafeNumber(r.last_applied_sequence, "last_applied_sequence"),
    highestSeenSequence: toSafeNumber(r.highest_seen_sequence, "highest_seen_sequence"),
    streamState: String(r.stream_state) as StreamState,
    lastAppliedAt: iso(r.last_applied_at),
    asOf: iso(r.as_of),
  };
}

/**
 * Find-or-create the stream's checkpoint and take its ROW LOCK for the rest of the
 * transaction (concurrent appliers of the SAME stream serialize here; other streams
 * are untouched). A new row starts WARMING (`SNAPSHOT_REQUIRED`) or LIVE@0 (`FROM_ZERO`).
 */
export async function lockCheckpoint(
  tx: L4Transaction,
  addr: StreamAddress,
  userId: string | null,
  bootstrapMode: BootstrapMode,
): Promise<CheckpointRow> {
  const { projection, sourceName, sourceStream } = addr;
  const fromZero = bootstrapMode === "FROM_ZERO";
  await tx`
    INSERT INTO projection_checkpoints (
      projection_name, projection_version, source_name, source_stream, user_id,
      bootstrap_mode, baseline_attached, last_applied_sequence, highest_seen_sequence, stream_state
    ) VALUES (
      ${projection.name}, ${projection.version}, ${sourceName}, ${sourceStream}, ${userId}::uuid,
      ${bootstrapMode}, ${fromZero}, 0, 0, ${fromZero ? "LIVE" : "WARMING"}
    )
    ON CONFLICT (projection_name, projection_version, source_name, source_stream) DO NOTHING
  `;
  const rows = await tx`
    SELECT user_id, bootstrap_mode, baseline_attached, last_applied_sequence, highest_seen_sequence,
           stream_state, last_applied_at, as_of
    FROM projection_checkpoints
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${sourceStream}
    FOR UPDATE
  `;
  if (rows.length !== 1) throw new Error("lockCheckpoint: the checkpoint row is missing after upsert");
  const row = mapCheckpoint(rows[0]);
  if (row.bootstrapMode !== bootstrapMode) throw new BootstrapModeMismatchError();
  return row;
}

export interface CheckpointPatch {
  readonly streamState: StreamState;
  readonly lastAppliedSequence?: number;
  readonly baselineAttached?: boolean;
  /** Raise `highest_seen_sequence` to at least this (never lowers it). */
  readonly highestSeenAtLeast: number;
  /** True when at least one event / snapshot was applied (refreshes last_applied_at and as_of). */
  readonly applied: boolean;
  /** The freshness timestamp to fold into `as_of` (ISO); `now()` when absent and `applied`. */
  readonly asOf?: string | null;
}

export async function updateCheckpoint(tx: L4Transaction, addr: StreamAddress, patch: CheckpointPatch): Promise<void> {
  const { projection, sourceName, sourceStream } = addr;
  const last = patch.lastAppliedSequence ?? null;
  const attached = patch.baselineAttached ?? null;
  const asOf = patch.asOf ?? null;
  await tx`
    UPDATE projection_checkpoints SET
      stream_state = ${patch.streamState},
      last_applied_sequence = COALESCE(${last}::bigint, last_applied_sequence),
      baseline_attached = COALESCE(${attached}::boolean, baseline_attached),
      highest_seen_sequence = GREATEST(
        highest_seen_sequence, ${patch.highestSeenAtLeast}::bigint, COALESCE(${last}::bigint, last_applied_sequence)
      ),
      last_applied_at = CASE WHEN ${patch.applied}::boolean THEN now() ELSE last_applied_at END,
      as_of = CASE
        WHEN ${patch.applied}::boolean
          THEN GREATEST(COALESCE(as_of, 'epoch'::timestamptz), COALESCE(${asOf}::timestamptz, now()))
        ELSE as_of
      END,
      updated_at = now()
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${sourceStream}
  `;
}

// ---------------------------------------------------------------------------------------------
// gap buffer
// ---------------------------------------------------------------------------------------------

/** Durably buffer an ordered event. Identity includes the sequence: a duplicate copy changes nothing. */
export async function bufferEvent(tx: L4Transaction, addr: StreamAddress, event: OrderedStreamEvent): Promise<void> {
  const { projection, sourceName, sourceStream } = addr;
  await tx`
    INSERT INTO projection_gap_buffer (
      projection_name, projection_version, source_name, source_stream, sequence, event_id, user_id, occurred_at, envelope
    ) VALUES (
      ${projection.name}, ${projection.version}, ${sourceName}, ${sourceStream}, ${event.sequence}, ${event.eventId}::uuid,
      ${event.userId}::uuid, ${event.occurredAt}::timestamptz, ${tx.json(event.envelope as never)}::jsonb
    )
    ON CONFLICT (projection_name, projection_version, source_name, source_stream, sequence) DO NOTHING
  `;
}

/** Remove and return the buffered event for exactly this sequence, if any (one atomic DELETE … RETURNING). */
export async function takeBufferedEvent(
  tx: L4Transaction,
  addr: StreamAddress,
  sequence: number,
): Promise<OrderedStreamEvent | null> {
  const { projection, sourceName, sourceStream } = addr;
  const rows = await tx`
    DELETE FROM projection_gap_buffer
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${sourceStream} AND sequence = ${sequence}
    RETURNING event_id, user_id, occurred_at, envelope
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    eventId: String(r.event_id),
    sourceName,
    sourceStream,
    userId: r.user_id === null || r.user_id === undefined ? null : String(r.user_id).toLowerCase(),
    sequence,
    occurredAt: iso(r.occurred_at),
    envelope: parseEnvelope(r.envelope),
  };
}

/** Drop every buffered event with sequence <= `watermark` (a snapshot at W already covers them). */
export async function deleteBufferedUpTo(tx: L4Transaction, addr: StreamAddress, watermark: number): Promise<number> {
  const { projection, sourceName, sourceStream } = addr;
  const rows = await tx`
    DELETE FROM projection_gap_buffer
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${sourceStream} AND sequence <= ${watermark}
    RETURNING sequence
  `;
  return rows.length;
}

export async function countBuffered(tx: L4Transaction, addr: StreamAddress): Promise<number> {
  const { projection, sourceName, sourceStream } = addr;
  const rows = await tx`
    SELECT count(*)::text AS n FROM projection_gap_buffer
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${sourceStream}
  `;
  return Number(rows[0]?.n ?? 0);
}

// ---------------------------------------------------------------------------------------------
// quarantine
// ---------------------------------------------------------------------------------------------

export interface QuarantineRecord {
  readonly state: QuarantineState;
  readonly sourceStream: string | null;
  readonly userId: string | null;
  readonly sequence: number | null;
  readonly attemptCount: number;
  readonly errorCode: string;
  readonly envelope: unknown | null;
}

export async function getQuarantine(
  tx: L4Transaction,
  projection: ProjectionIdentity,
  sourceName: string,
  eventId: string,
  lock = false,
): Promise<QuarantineRecord | null> {
  const rows = lock
    ? await tx`
        SELECT state, source_stream, user_id, sequence, attempt_count, error_code, envelope
        FROM projection_quarantine
        WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
          AND source_name = ${sourceName} AND event_id = ${eventId}::uuid
        FOR UPDATE
      `
    : await tx`
        SELECT state, source_stream, user_id, sequence, attempt_count, error_code, envelope
        FROM projection_quarantine
        WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
          AND source_name = ${sourceName} AND event_id = ${eventId}::uuid
      `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    state: String(r.state) as QuarantineState,
    sourceStream: r.source_stream === null || r.source_stream === undefined ? null : String(r.source_stream),
    userId: r.user_id === null || r.user_id === undefined ? null : String(r.user_id).toLowerCase(),
    sequence: r.sequence === null || r.sequence === undefined ? null : toSafeNumber(r.sequence, "sequence"),
    attemptCount: toSafeNumber(r.attempt_count, "attempt_count"),
    errorCode: String(r.error_code),
    envelope: r.envelope === null || r.envelope === undefined ? null : parseEnvelope(r.envelope),
  };
}

export interface QuarantineWrite {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly eventId: string;
  /** Present ONLY when the stream / sequence are trustworthy (a ROUTABLE poison event). */
  readonly routable: { readonly sourceStream: string; readonly sequence: number; readonly userId: string | null; readonly envelope: unknown } | null;
  readonly errorCode: string;
  readonly errorMessage: string;
  readonly attempts: number;
}

/**
 * Record (or re-record) a poison event. ONE row per (projection, version, source, event): a
 * redelivery UPSERTs — it never duplicates — and accumulates the attempt metadata. An
 * UNROUTABLE event stores sanitized metadata only: no stream, no user, no payload.
 */
export async function upsertQuarantine(tx: L4Transaction, w: QuarantineWrite): Promise<void> {
  const r = w.routable;
  await tx`
    INSERT INTO projection_quarantine (
      projection_name, projection_version, source_name, event_id, source_stream, user_id, sequence,
      error_code, error_message, state, attempt_count, envelope
    ) VALUES (
      ${w.projection.name}, ${w.projection.version}, ${w.sourceName}, ${w.eventId}::uuid,
      ${r ? r.sourceStream : null}, ${r ? r.userId : null}::uuid, ${r ? r.sequence : null}::bigint,
      ${w.errorCode}, ${w.errorMessage}, 'QUARANTINED', ${w.attempts},
      ${r ? tx.json(r.envelope as never) : null}::jsonb
    )
    ON CONFLICT (projection_name, projection_version, source_name, event_id) DO UPDATE SET
      state = 'QUARANTINED',
      attempt_count = projection_quarantine.attempt_count + EXCLUDED.attempt_count,
      last_attempt_at = now(),
      error_code = EXCLUDED.error_code,
      error_message = EXCLUDED.error_message
  `;
}

export async function resolveQuarantine(
  tx: L4Transaction,
  projection: ProjectionIdentity,
  sourceName: string,
  eventId: string,
  state: Exclude<QuarantineState, "QUARANTINED">,
): Promise<void> {
  await tx`
    UPDATE projection_quarantine SET state = ${state}, last_attempt_at = now()
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND event_id = ${eventId}::uuid
  `;
}

/** A snapshot at W supersedes every ACTIVE quarantine of the stream at sequence <= W. */
export async function resolveQuarantineUpTo(tx: L4Transaction, addr: StreamAddress, watermark: number): Promise<number> {
  const { projection, sourceName, sourceStream } = addr;
  const rows = await tx`
    UPDATE projection_quarantine SET state = 'RESOLVED_BY_SNAPSHOT', last_attempt_at = now()
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${sourceStream}
      AND state = 'QUARANTINED' AND sequence <= ${watermark}
    RETURNING event_id
  `;
  return rows.length;
}

export async function countActiveQuarantine(tx: L4Transaction, addr: StreamAddress): Promise<number> {
  const { projection, sourceName, sourceStream } = addr;
  const rows = await tx`
    SELECT count(*)::text AS n FROM projection_quarantine
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${sourceStream} AND state = 'QUARANTINED'
  `;
  return Number(rows[0]?.n ?? 0);
}
