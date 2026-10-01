/**
 * @fileoverview The Progress-owned LEARNER STUDY-SESSION STREAM SEQUENCE (W4-A,
 * MIGRATION_ROADMAP §M14 Step 1 / PLATFORM_ARCHITECTURE §C9 `aggregate_version`,
 * §C10 `stream_sequence`, §R9, §R10).
 *
 * One `study_session_stream` row per learner holds `last_sequence`: the
 * producer-owned ordering signal of the learner's `study.session.changed` stream
 * AND the snapshot watermark W. Every runtime `study_sessions` mutation advances
 * it INSIDE the caller's own authoritative transaction, so it is a real
 * committed-mutation counter:
 *
 *   - first committed mutation:      0 -> 1
 *   - every further one:             N -> N + 1
 *   - a rolled-back mutation:        consumes NOTHING (the increment rolls back)
 *   - concurrent same-learner writers: serialized by the learner's stream ROW lock
 *     (assigned under the lock => gapless AND commit-ordered for that learner)
 *   - different learners:            independent rows — no global sequence, no
 *     global lock
 *
 * It is never derived from `published_at`, `created_at`, `event_id`, relay or
 * receipt order, a database `nextval` / global sequence, a timestamp or an
 * advisory-lock hash.
 *
 * LOCK-ORDER INVARIANT (deadlock freedom). Every `study_sessions` mutation path
 * acquires the learner's stream row lock FIRST — via
 * {@link allocateStudySessionStreamSequences} (one-statement lock + increment) or
 * {@link lockStudySessionStream} (lock now, allocate later) — and only THEN
 * touches `study_sessions` rows (themselves in ascending `id` order). create,
 * update, delete and import all follow it, so there is no lock cycle between them.
 * A source-write-path regression guard (`study-session-source-contract.test.ts`)
 * asserts the order textually and a live-PostgreSQL test exercises it concurrently.
 *
 * NO lock timeout is invented here: bounds, if any, come from the existing
 * connection / role / statement configuration, not from a new architectural
 * constant.
 */

import type postgres from "postgres";

/** A transaction handle. These helpers MUST run inside the caller's authoritative transaction. */
export type StreamTransaction = postgres.TransactionSql;

function toSafeNonNegativeInteger(value: unknown, what: string): number {
  // BIGINT arrives as a string (postgres.js), a bigint or a number depending on the driver.
  const n = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`${what}: value is not a safe non-negative integer`);
  }
  return n;
}

/** The contiguous run of sequences one operation allocated: `first..last` inclusive. */
export interface AllocatedStreamSequences {
  readonly first: number;
  readonly last: number;
}

/**
 * Create the learner's stream row at 0 if absent, then take its ROW LOCK for the
 * rest of the transaction, and return the current `last_sequence`. Does NOT
 * advance it. Used by an operation that must read state under the lock before it
 * knows how many sequences it needs (import).
 */
export async function lockStudySessionStream(tx: StreamTransaction, userId: string): Promise<number> {
  await tx`
    INSERT INTO study_session_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, 0)
    ON CONFLICT (user_id) DO NOTHING
  `;
  const rows = await tx`
    SELECT last_sequence FROM study_session_stream
    WHERE user_id = ${userId}::uuid
    FOR UPDATE
  `;
  if (rows.length !== 1) {
    throw new Error("lockStudySessionStream: the learner stream row is missing after upsert");
  }
  return toSafeNonNegativeInteger(rows[0].last_sequence, "lockStudySessionStream");
}

/**
 * Allocate `count` (>= 1) consecutive learner stream sequences inside the caller's
 * transaction: create the row at `count` if absent (0 -> count) or take the row
 * lock and advance `last_sequence` by `count`, in ONE statement (the upsert both
 * locks and increments). Returns `first..last`.
 *
 * The sequences are only real once the caller's transaction COMMITS; a rollback
 * (including an event-materialization failure) releases them with it.
 */
export async function allocateStudySessionStreamSequences(
  tx: StreamTransaction,
  userId: string,
  count: number,
): Promise<AllocatedStreamSequences> {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error("allocateStudySessionStreamSequences: count must be a positive safe integer");
  }
  const rows = await tx`
    INSERT INTO study_session_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, ${count})
    ON CONFLICT (user_id) DO UPDATE
      SET last_sequence = study_session_stream.last_sequence + EXCLUDED.last_sequence
    RETURNING last_sequence
  `;
  if (rows.length !== 1) {
    throw new Error("allocateStudySessionStreamSequences: no sequence row returned");
  }
  const last = toSafeNonNegativeInteger(rows[0].last_sequence, "allocateStudySessionStreamSequences");
  return { first: last - count + 1, last };
}

/**
 * Read the learner's CURRENT `last_sequence` (0 when the learner has no stream row
 * yet) WITHOUT locking or advancing it. The snapshot reads this watermark W in the
 * SAME REPEATABLE READ transaction as the page rows.
 */
export async function readStudySessionStreamSequence(
  tx: postgres.TransactionSql,
  userId: string,
): Promise<number> {
  const rows = await tx`
    SELECT last_sequence FROM study_session_stream
    WHERE user_id = ${userId}::uuid
  `;
  return rows.length === 0 ? 0 : toSafeNonNegativeInteger(rows[0].last_sequence, "readStudySessionStreamSequence");
}
