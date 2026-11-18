/**
 * @fileoverview The Progress-owned LEARNER LEARNING-FACT STREAM (W7-P; WAVE7_EXECUTION_BRIEF T4, T20).
 *
 * The THIRD per-learner stream of the Progress database (`learning_fact_stream`, DDL by W7-B), next to
 * `study_session_stream` (W4-A) and `review_item_stream` (W4-N). One row per learner holds `last_sequence`: the
 * producer-owned, gapless ordering signal (`aggregateVersion`) of the learner's `learner_learning_facts` stream, which
 * carries the FULL row state of all five learner datasets (`topic.progress.changed`, `wrong.answer.changed`,
 * `sr.review.recorded`, `study.session.state.changed`, `sr.item.state.changed`, all v1).
 *
 * Rules every writer follows:
 *  - **upsert-then-lock** ({@link lockLearningFactStream}): `INSERT … ON CONFLICT (user_id) DO NOTHING`, then
 *    `SELECT … FOR UPDATE`. A learner with no row yet (every learner existing at deployment until their first write)
 *    is serialized exactly like one with a row; a bare `SELECT … FOR UPDATE` would lock nothing for them (T4, T20).
 *  - **lock order** (T4): the learning-fact row is locked AFTER every W4-A / W4-N stream lock the path takes and BEFORE
 *    any table row lock; a path that takes no other stream lock takes it first. A path that writes facts for several
 *    learners locks their rows in ascending user id ({@link lockLearningFactStreams}), after all W4-N locks.
 *  - **gapless**: exactly one sequence per emitted fact ({@link allocateLearningFactStreamSequences}); a write that
 *    changes nothing allocates nothing; a rolled-back write consumes nothing.
 *  - it is never derived from `published_at`, `created_at`, `event_id`, relay or receipt order, or a timestamp.
 *
 * Also the one envelope builder of the five fact materializers ({@link buildLearningFactEnvelope}), so the stream
 * identity (`learner_learning_facts`, `aggregateId = userId`, producer, version) is stamped in one place.
 */

import type postgres from "postgres";
import {
  createEnrichedEventEnvelope,
  hasLearningFactAggregateIdentity,
  LEARNER_LEARNING_FACTS_AGGREGATE_TYPE,
  LEARNING_FACT_PRODUCER,
  LEARNING_FACT_V1_EVENT_VERSION,
  type EnrichedEventEnvelope,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";

/** A transaction handle. These helpers MUST run inside the caller's authoritative transaction. */
export type LearningFactStreamTransaction = postgres.TransactionSql;

/** The contiguous run of sequences one emission allocated: `first..last` inclusive. */
export interface AllocatedLearningFactSequences {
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
 * Upsert-then-lock (T4): create the learner's learning-fact stream row at 0 if absent, take its ROW LOCK for the rest
 * of the transaction and return the current `last_sequence`. Does NOT advance it. Idempotent inside one transaction.
 */
export async function lockLearningFactStream(tx: LearningFactStreamTransaction, userId: string): Promise<number> {
  await tx`
    INSERT INTO learning_fact_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, 0)
    ON CONFLICT (user_id) DO NOTHING
  `;
  const rows = await tx`
    SELECT last_sequence FROM learning_fact_stream
    WHERE user_id = ${userId}::uuid
    FOR UPDATE
  `;
  if (rows.length !== 1) {
    throw new Error("lockLearningFactStream: the learner stream row is missing after upsert");
  }
  return toSafeNonNegativeInteger(rows[0].last_sequence, "lockLearningFactStream");
}

/**
 * Lock several learners' learning-fact stream rows in ONE deterministic order (distinct, lower-cased, ascending), each
 * by upsert-then-lock. Returns the locked ids in that order.
 */
export async function lockLearningFactStreams(
  tx: LearningFactStreamTransaction,
  userIds: Iterable<string>,
): Promise<string[]> {
  const ordered = [...new Set([...userIds].map((u) => u.toLowerCase()))].sort();
  for (const userId of ordered) {
    await lockLearningFactStream(tx, userId);
  }
  return ordered;
}

/**
 * Allocate `count` (>= 1) consecutive learning-fact sequences for the learner inside the caller's transaction (one
 * upsert both locks and increments). Returns `first..last`. Only real once the caller's transaction COMMITS.
 */
export async function allocateLearningFactStreamSequences(
  tx: LearningFactStreamTransaction,
  userId: string,
  count: number,
): Promise<AllocatedLearningFactSequences> {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error("allocateLearningFactStreamSequences: count must be a positive safe integer");
  }
  const rows = await tx`
    INSERT INTO learning_fact_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, ${count})
    ON CONFLICT (user_id) DO UPDATE
      SET last_sequence = learning_fact_stream.last_sequence + EXCLUDED.last_sequence
    RETURNING last_sequence
  `;
  if (rows.length !== 1) {
    throw new Error("allocateLearningFactStreamSequences: no sequence row returned");
  }
  const last = toSafeNonNegativeInteger(rows[0].last_sequence, "allocateLearningFactStreamSequences");
  return { first: last - count + 1, last };
}

/** The learner's CURRENT `last_sequence` (0 when the learner has no row yet), without locking or advancing it. */
export async function readLearningFactStreamSequence(
  tx: postgres.TransactionSql | postgres.Sql,
  userId: string,
): Promise<number> {
  const rows = await tx`
    SELECT last_sequence FROM learning_fact_stream
    WHERE user_id = ${userId}::uuid
  `;
  return rows.length === 0 ? 0 : toSafeNonNegativeInteger(rows[0].last_sequence, "readLearningFactStreamSequence");
}

/** What one materializer needs beyond its payload. */
export interface LearningFactEnvelopeFacts<P> {
  /** The declared payload (already copied field by field by the materializer). */
  readonly payload: P;
  /** The learning-fact stream sequence allocated for THIS fact in the SAME transaction (>= 1). */
  readonly streamSequence: number;
  /** Generated exactly once during the business transaction; never regenerated on a relay retry. */
  readonly eventId: string;
  /** When the write happened, captured ONCE per write. */
  readonly occurredAt: string;
}

/**
 * Build the strict enriched envelope of one Learning fact on the learner's `learner_learning_facts` stream. The caller
 * validates the result against its concrete contract.
 */
export function buildLearningFactEnvelope<P extends { userId: string }>(
  type: string,
  facts: LearningFactEnvelopeFacts<P>,
  context: StudySessionEventContext,
): EnrichedEventEnvelope<P> {
  const { correlationId, causationId } = context;
  const traceparent = context.traceparent ?? undefined;
  const tracestate = context.tracestate ?? undefined;
  return createEnrichedEventEnvelope<P>({
    eventId: facts.eventId,
    type,
    version: LEARNING_FACT_V1_EVENT_VERSION,
    occurredAt: facts.occurredAt,
    // ONE root operation — the legacy compatibility field is not a second identifier.
    traceId: correlationId,
    producer: LEARNING_FACT_PRODUCER,
    payload: facts.payload,
    aggregateType: LEARNER_LEARNING_FACTS_AGGREGATE_TYPE,
    aggregateId: facts.payload.userId,
    aggregateVersion: facts.streamSequence,
    correlationId,
    causationId,
    ...(traceparent !== undefined ? { traceparent } : {}),
    ...(tracestate !== undefined ? { tracestate } : {}),
  });
}

/** The cross-field rules shared by every fact materializer (JSON Schema cannot express them). */
export function hasLearningFactIdentity(envelope: { aggregateId: string; aggregateVersion?: number; payload: { userId: string } }): boolean {
  return hasLearningFactAggregateIdentity(envelope) && typeof envelope.aggregateVersion === "number" && envelope.aggregateVersion >= 1;
}
