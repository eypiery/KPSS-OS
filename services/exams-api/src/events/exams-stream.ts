/**
 * @fileoverview The Exams-owned LEARNER EXAMS STREAM SEQUENCE (W4-M,
 * docs/architecture/W4M_ASSESSMENT_SOURCE.md §1/§3; PLATFORM_ARCHITECTURE §C9
 * `aggregate_version`, §C10 `stream_sequence`, §R9, §R10). Mirrors the Planner
 * `planner-stream.ts` (W4-L).
 *
 * One `exams_stream` row per learner holds `last_sequence`: the producer-owned
 * ordering signal of the learner's `assessment.exam.changed` stream AND the snapshot
 * watermark W. Every exams write that changes exams advances it INSIDE its own
 * authoritative transaction by the number of emitted exam events, so it is a real
 * committed-change counter:
 *
 *   - first committed change:        0 -> n
 *   - every further one:             N -> N + n
 *   - a rolled-back write:           consumes NOTHING (the increment rolls back)
 *   - a write that changes nothing:  allocates nothing
 *   - concurrent same-learner writers: serialized by the learner's stream ROW lock
 *     (assigned under the lock => gapless AND commit-ordered for that learner)
 *   - different learners:            independent rows — no global sequence
 *
 * LOCK-ORDER INVARIANT (deadlock freedom), exactly as the Planner: a write takes the
 * learner's stream row lock LAST, after its row writes; after the lock the transaction
 * only READS (materialization) and INSERTS fresh outbox rows (random event ids) — it
 * never waits on another row lock while holding the stream lock, so no lock cycle can
 * form. The exam state is read AFTER the lock, so a writer that got sequence N+1 always
 * observes the committed state of the writer that got N.
 */

import type postgres from "postgres";

/** A transaction handle. These helpers MUST run inside the caller's authoritative transaction. */
export type StreamTransaction = postgres.TransactionSql;

function toSafeNonNegativeInteger(value: unknown, what: string): number {
  // BIGINT arrives as a string (postgres.js), a bigint or a number depending on the driver.
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`${what}: value is not a safe non-negative integer`);
  }
  return n;
}

/** The contiguous run of sequences one write allocated: `first..last` inclusive. */
export interface AllocatedExamsStreamSequences {
  readonly first: number;
  readonly last: number;
}

/**
 * Allocate `count` (>= 1) consecutive learner exams stream sequences inside the
 * caller's transaction: create the row at `count` if absent (0 -> count) or take
 * the row lock and advance `last_sequence` by `count`, in ONE statement (the
 * upsert both locks and increments). Returns `first..last`.
 *
 * The sequences are only real once the caller's transaction COMMITS; a rollback
 * (including an event-materialization failure) releases them with it.
 */
export async function allocateExamsStreamSequences(
  tx: StreamTransaction,
  userId: string,
  count: number,
): Promise<AllocatedExamsStreamSequences> {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error("allocateExamsStreamSequences: count must be a positive safe integer");
  }
  const rows = await tx`
    INSERT INTO exams_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, ${count})
    ON CONFLICT (user_id) DO UPDATE
      SET last_sequence = exams_stream.last_sequence + EXCLUDED.last_sequence
    RETURNING last_sequence
  `;
  if (rows.length !== 1) {
    throw new Error("allocateExamsStreamSequences: no sequence row returned");
  }
  const last = toSafeNonNegativeInteger(rows[0].last_sequence, "allocateExamsStreamSequences");
  return { first: last - count + 1, last };
}

/**
 * Take the learner's stream ROW LOCK for the rest of the transaction WITHOUT advancing the sequence (creates the row
 * at 0 when missing). The emitter takes it before reading exam state, so it can decide how many exams are representable
 * and then allocate exactly that many sequences — never leaving a gap (W4-L D8, carried by W4-M).
 */
export async function lockExamsStream(tx: StreamTransaction, userId: string): Promise<void> {
  await tx`
    INSERT INTO exams_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, 0)
    ON CONFLICT (user_id) DO UPDATE SET last_sequence = exams_stream.last_sequence
  `;
}

/**
 * Read the learner's CURRENT `last_sequence` (0 when the learner has no stream row
 * yet) WITHOUT locking or advancing it. The snapshot reads this watermark W in the
 * SAME REPEATABLE READ transaction as the page rows.
 */
export async function readExamsStreamSequence(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: string,
): Promise<number> {
  const rows = await sql`
    SELECT last_sequence FROM exams_stream
    WHERE user_id = ${userId}::uuid
  `;
  return rows.length === 0 ? 0 : toSafeNonNegativeInteger(rows[0].last_sequence, "readExamsStreamSequence");
}
