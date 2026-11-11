/**
 * @fileoverview The Progress-owned LEARNER REVIEW-ITEM STREAM SEQUENCE (W4-N,
 * docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1; PLATFORM_ARCHITECTURE §C9 /
 * §C10 / §R9 / §R10).
 *
 * The SECOND per-learner stream of the Progress database, separate from
 * `study_session_stream` (a learner has one stream per aggregate type). One
 * `review_item_stream` row per learner holds `last_sequence`: the producer-owned
 * ordering signal of the learner's `review.item.changed` stream AND the snapshot
 * watermark W of `progress.getReviewItemSnapshot`.
 *
 *   - every runtime `sr_items` write path locks the learner's row FIRST
 *     ({@link lockReviewItemStream}), inside its own transaction, before it touches
 *     any `sr_items` / `wrong_answers` row;
 *   - it then allocates EXACTLY as many sequences as it emits events
 *     ({@link allocateReviewItemStreamSequences}) — a write that changes nothing
 *     allocates nothing (gapless);
 *   - a rolled-back write consumes nothing (the increment rolls back with it);
 *   - concurrent writers of one learner serialize on that learner's row lock
 *     (commit-ordered); different learners are independent (no global sequence).
 *
 * A write that removes ANOTHER learner's review items (an item linked to a wrong
 * answer of the caller — a cross-learner link only legacy / out-of-band rows can
 * hold, since no runtime path creates one any more, W4-N §6 D1) locks that
 * learner's row too and emits the tombstones on that learner's stream. LOCK ORDER
 * (W4-N §6 D2): such a write learns the linked owners first (a plain read takes no
 * lock), then locks EVERY involved stream row — the caller's and the foreign
 * owners' — in ascending user id ({@link lockReviewItemStreams}) BEFORE any
 * `sr_items` / `wrong_answers` row lock. It re-reads the owners under the
 * wrong-answer row lock; an owner it did not lock aborts the attempt with
 * {@link ReviewItemOwnerSetChangedError} and the write retries with the larger set
 * ({@link withReviewItemOwnerRetry}). So the "stream row before any sr_items row"
 * rule holds for every learner the write touches, and two multi-stream writers
 * always lock in the same order.
 *
 * It is never derived from `published_at`, `created_at`, `event_id`, relay or
 * receipt order, a database global sequence or a timestamp.
 */

import type postgres from "postgres";

/** A transaction handle. These helpers MUST run inside the caller's authoritative transaction. */
export type ReviewItemStreamTransaction = postgres.TransactionSql;

/** The contiguous run of sequences one emission allocated: `first..last` inclusive. */
export interface AllocatedReviewItemSequences {
  readonly first: number;
  readonly last: number;
}

function toSafeNonNegativeInteger(value: unknown, what: string): number {
  // BIGINT arrives as a string (postgres.js), a bigint or a number depending on the driver.
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`${what}: value is not a safe non-negative integer`);
  }
  return n;
}

/**
 * Create the learner's review-item stream row at 0 if absent, take its ROW LOCK
 * for the rest of the transaction and return the current `last_sequence`. Does NOT
 * advance it. Idempotent inside one transaction (re-locking a held row is a no-op).
 */
export async function lockReviewItemStream(tx: ReviewItemStreamTransaction, userId: string): Promise<number> {
  await tx`
    INSERT INTO review_item_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, 0)
    ON CONFLICT (user_id) DO NOTHING
  `;
  const rows = await tx`
    SELECT last_sequence FROM review_item_stream
    WHERE user_id = ${userId}::uuid
    FOR UPDATE
  `;
  if (rows.length !== 1) {
    throw new Error("lockReviewItemStream: the learner stream row is missing after upsert");
  }
  return toSafeNonNegativeInteger(rows[0].last_sequence, "lockReviewItemStream");
}

/**
 * Lock several learners' review-item stream rows in ONE deterministic order: distinct, lower-cased, ascending (the
 * lock order every multi-stream writer shares, so two of them never wait on each other in a cycle). Returns the
 * locked ids in that order.
 */
export async function lockReviewItemStreams(
  tx: ReviewItemStreamTransaction,
  userIds: Iterable<string>,
): Promise<string[]> {
  const ordered = [...new Set([...userIds].map((u) => u.toLowerCase()))].sort();
  for (const userId of ordered) {
    await lockReviewItemStream(tx, userId);
  }
  return ordered;
}

/**
 * Thrown inside a multi-stream write when, under the wrong-answer row lock, an owner of a linked review item turns up
 * whose stream row the attempt did not lock up front (a link appeared between the unlocked owner read and the row
 * lock). The transaction rolls back (nothing changed, no sequence); {@link withReviewItemOwnerRetry} retries with the
 * enlarged owner set.
 */
export class ReviewItemOwnerSetChangedError extends Error {
  constructor(readonly owners: readonly string[]) {
    super("review-item owner set changed under the wrong-answer lock; the write is retried");
    this.name = "ReviewItemOwnerSetChangedError";
  }
}

/** Attempts a multi-stream write makes before an owner-set change surfaces as an error. */
export const REVIEW_ITEM_OWNER_RETRY_ATTEMPTS = 3;

/**
 * Run `attempt(knownOwners)` (one whole transaction) and retry it when it reports an owner-set change, each time with
 * the owners learned so far. Any other error propagates unchanged.
 */
export async function withReviewItemOwnerRetry<T>(attempt: (knownOwners: readonly string[]) => Promise<T>): Promise<T> {
  let known: string[] = [];
  for (let n = 1; ; n++) {
    try {
      return await attempt(known);
    } catch (e) {
      if (!(e instanceof ReviewItemOwnerSetChangedError) || n >= REVIEW_ITEM_OWNER_RETRY_ATTEMPTS) throw e;
      known = [...new Set([...known, ...e.owners])];
    }
  }
}

/**
 * Inside the attempt: every owner in `owners` must be one whose stream row was locked up front; otherwise throw
 * {@link ReviewItemOwnerSetChangedError} with the missing ones.
 */
export function assertReviewItemOwnersLocked(locked: readonly string[], owners: Iterable<string>): void {
  const lockedSet = new Set(locked.map((u) => u.toLowerCase()));
  const missing = [...new Set([...owners].map((u) => u.toLowerCase()))].filter((u) => !lockedSet.has(u)).sort();
  if (missing.length > 0) throw new ReviewItemOwnerSetChangedError(missing);
}

/**
 * Allocate `count` (>= 1) consecutive learner review-item stream sequences inside
 * the caller's transaction (one upsert both locks and increments). Returns
 * `first..last`. Only real once the caller's transaction COMMITS.
 */
export async function allocateReviewItemStreamSequences(
  tx: ReviewItemStreamTransaction,
  userId: string,
  count: number,
): Promise<AllocatedReviewItemSequences> {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error("allocateReviewItemStreamSequences: count must be a positive safe integer");
  }
  const rows = await tx`
    INSERT INTO review_item_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, ${count})
    ON CONFLICT (user_id) DO UPDATE
      SET last_sequence = review_item_stream.last_sequence + EXCLUDED.last_sequence
    RETURNING last_sequence
  `;
  if (rows.length !== 1) {
    throw new Error("allocateReviewItemStreamSequences: no sequence row returned");
  }
  const last = toSafeNonNegativeInteger(rows[0].last_sequence, "allocateReviewItemStreamSequences");
  return { first: last - count + 1, last };
}

/**
 * Read the learner's CURRENT review-item `last_sequence` (0 when the learner has no
 * stream row yet) WITHOUT locking or advancing it. The snapshot reads W in the SAME
 * REPEATABLE READ transaction as its page rows.
 */
export async function readReviewItemStreamSequence(
  tx: postgres.TransactionSql | postgres.Sql,
  userId: string,
): Promise<number> {
  const rows = await tx`
    SELECT last_sequence FROM review_item_stream
    WHERE user_id = ${userId}::uuid
  `;
  return rows.length === 0 ? 0 : toSafeNonNegativeInteger(rows[0].last_sequence, "readReviewItemStreamSequence");
}
