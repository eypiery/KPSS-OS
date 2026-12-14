/**
 * @fileoverview W4-L Planner mirror of Progress `events/progress-outbox-store.ts` — Infrastructure adapter for the Planner-owned source
 * `domain_outbox` (MIGRATION_ROADMAP §M9.3 Phase 19). Isolated SQL: the relay
 * only calls these narrow operations.
 *
 * This is NOT `src/application/outbox.ts` — that module drives the producerless
 * historical Core outbox in the Core DB and is fenced off from this path.
 */

import type postgres from "postgres";
import { sanitizeOutboxError } from "./sanitize-error.js";
import { runCancellableSourceQuery } from "./source-query.js";
import { PLATFORM_RELAY_EVENT_TYPES } from "./platform-outbox-relay.js";

/** A `postgres.Sql` client or an in-flight transaction handle — both are callable. */
export type SqlExecutor = postgres.Sql | postgres.TransactionSql;

const DEFAULT_BATCH_SIZE = 50;
const MAX_BATCH_SIZE = 200;
const DEFAULT_PRUNE_LIMIT = 500;
const MAX_PRUNE_LIMIT = 5000;

function clampBatch(limit: number | undefined): number {
  if (!limit || !Number.isFinite(limit) || limit < 1) return DEFAULT_BATCH_SIZE;
  return Math.min(Math.trunc(limit), MAX_BATCH_SIZE);
}

export interface OutboxRow {
  eventId: string;
  eventType: string;
  contractVersion: string;
  aggregateType: string;
  aggregateId: string;
  /** The persisted canonical enriched envelope — replayed verbatim, never rebuilt. */
  envelope: unknown;
  createdAt: string;
  attemptCount: number;
}

export interface OutboxLag {
  /** Rows with `processed_at IS NULL`. */
  pendingCount: number;
  /** `created_at` of the oldest unprocessed row (ISO), or null when the queue is empty. */
  oldestUnprocessedAt: string | null;
  /** Age of the oldest unprocessed row in whole seconds, or null. */
  oldestAgeSeconds: number | null;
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

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

/**
 * Bounded claim of relay-eligible rows. `FOR UPDATE SKIP LOCKED` — a concurrent
 * worker skips a locked row rather than blocking; two workers can never claim
 * the same row. Ordering is `created_at, event_id` (local convenience only — NO
 * global ordering promise). Must run inside a transaction that stays open for
 * the publish + mark cycle.
 *
 * `signal` (FINDING-M93-02) is the WORKER shutdown signal — when it fires the
 * real backend statement is cancelled (SQLSTATE `57014`) so the source
 * transaction rolls back and its row locks release promptly.
 */
export async function claimOutboxBatch(
  sql: SqlExecutor,
  limit?: number,
  signal?: AbortSignal,
): Promise<OutboxRow[]> {
  const n = clampBatch(limit);
  const rows = await runCancellableSourceQuery<Record<string, unknown>[]>(
    sql`
      SELECT event_id, event_type, contract_version, aggregate_type, aggregate_id,
             envelope, created_at, attempt_count
      FROM domain_outbox
      WHERE processed_at IS NULL
      ORDER BY created_at, event_id
      FOR UPDATE SKIP LOCKED
      LIMIT ${n}
    `,
    signal,
  );
  return rows.map((r) => ({
    eventId: String(r.event_id),
    eventType: String(r.event_type),
    contractVersion: String(r.contract_version),
    aggregateType: String(r.aggregate_type),
    aggregateId: String(r.aggregate_id),
    envelope: parseEnvelope(r.envelope),
    createdAt: toIso(r.created_at),
    attemptCount: Number(r.attempt_count ?? 0),
  }));
}

/**
 * Idempotent — `processed_at` is written only while still NULL, so the first
 * processing time is preserved and a duplicate mark is a no-op. `signal`
 * (FINDING-M93-02) is the WORKER shutdown signal: an in-flight mark blocked on a
 * lock / trigger is really cancelled and the whole source transaction rolls
 * back (`processed_at` stays NULL — the backbone copy is recovered next pass
 * via `ALREADY_PRESENT`).
 */
export async function markOutboxProcessed(
  sql: SqlExecutor,
  eventId: string,
  at: Date = new Date(),
  signal?: AbortSignal,
): Promise<void> {
  await runCancellableSourceQuery(
    sql`
      UPDATE domain_outbox
      SET processed_at = ${at.toISOString()}::timestamptz
      WHERE event_id = ${eventId}::uuid AND processed_at IS NULL
    `,
    signal,
  );
}

/**
 * Failure accounting: `processed_at` stays NULL (a later run re-claims), the
 * attempt counter increments EXACTLY once, `last_error` gets a bounded /
 * sanitized message. No automatic infinite-retry loop, no DLQ (that is M9.4).
 *
 * `signal` (FINDING-M93-02) is the WORKER shutdown signal — NEVER a per-publish
 * timeout signal: after a publish times out we still persist this row's failure
 * accounting (bounded by the source `statement_timeout`). If the mark itself is
 * cancelled / times out the whole source transaction rolls back and
 * `attempt_count` is left unchanged — the row stays retryable.
 */
export async function markOutboxFailed(
  sql: SqlExecutor,
  eventId: string,
  error: unknown,
  signal?: AbortSignal,
): Promise<void> {
  await runCancellableSourceQuery(
    sql`
      UPDATE domain_outbox
      SET attempt_count = attempt_count + 1,
          last_error = ${sanitizeOutboxError(error)}
      WHERE event_id = ${eventId}::uuid AND processed_at IS NULL
    `,
    signal,
  );
}

/** Observable source relay-lag (Phase 30). Low cardinality — counts + one timestamp. */
export async function getOutboxLag(sql: SqlExecutor): Promise<OutboxLag> {
  const [row] = await sql<{ pending: string; oldest: unknown; age_seconds: string | null }[]>`
    SELECT
      count(*)::text AS pending,
      min(created_at) AS oldest,
      EXTRACT(EPOCH FROM (now() - min(created_at)))::bigint::text AS age_seconds
    FROM domain_outbox
    WHERE processed_at IS NULL
  `;
  const pendingCount = Number(row?.pending ?? 0);
  return {
    pendingCount,
    oldestUnprocessedAt: pendingCount > 0 && row?.oldest ? toIso(row.oldest) : null,
    oldestAgeSeconds: pendingCount > 0 && row?.age_seconds != null ? Number(row.age_seconds) : null,
  };
}

/**
 * Pruning — a COMPLETELY separate operation the relay never calls (Phase 31).
 * Deletes ONLY processed rows older than an EXPLICIT cutoff, up to an EXPLICIT
 * bounded limit. An unprocessed row can never be pruned.
 */
export async function pruneProcessedOutbox(
  sql: SqlExecutor,
  options: { before: Date; limit: number },
): Promise<number> {
  const { before } = options;
  if (!(before instanceof Date) || Number.isNaN(before.getTime())) {
    throw new Error("pruneProcessedOutbox: an explicit `before` cutoff Date is required");
  }
  const limit = options.limit;
  if (!Number.isFinite(limit) || limit < 1) {
    throw new Error("pruneProcessedOutbox: an explicit positive `limit` is required");
  }
  const bounded = Math.min(Math.trunc(limit), MAX_PRUNE_LIMIT);
  // W8-T (T5) — a row of the two platform-relayed Planner fact types is pruned only once the platform relay delivered
  // it (anti-join on `domain_outbox_platform_delivery`); unconditional, so it errs towards retention while that relay is
  // disabled. Every other event type prunes exactly as before.
  const [p0, p1] = PLATFORM_RELAY_EVENT_TYPES;
  const deleted = await sql<{ event_id: string }[]>`
    DELETE FROM domain_outbox
    WHERE event_id IN (
      SELECT o.event_id FROM domain_outbox o
      WHERE o.processed_at IS NOT NULL AND o.processed_at < ${before.toISOString()}::timestamptz
        AND (
          o.event_type NOT IN (${p0}, ${p1})
          OR EXISTS (SELECT 1 FROM domain_outbox_platform_delivery d WHERE d.event_id = o.event_id)
        )
      ORDER BY o.processed_at
      LIMIT ${bounded}
    )
    RETURNING event_id
  `;
  return deleted.length;
}

export const OUTBOX_STORE_LIMITS = {
  DEFAULT_BATCH_SIZE,
  MAX_BATCH_SIZE,
  DEFAULT_PRUNE_LIMIT,
  MAX_PRUNE_LIMIT,
} as const;
