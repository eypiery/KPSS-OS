/**
 * @fileoverview The Planner-owned LEARNER PLANNER FACT STREAM (W8-P; WAVE8_EXECUTION_BRIEF §2 T4).
 *
 * The SECOND per-learner stream of the Planner database (`planner_fact_stream`, DDL by W8-B), next to the W4-L
 * `planner_stream` of `planner.day.changed`. One row per learner holds `last_sequence`: the producer-owned, gapless
 * ordering signal (`aggregateVersion`) of the learner's `learner_planner_facts` stream, which carries the FULL row state
 * of every `program_days` / `tasks` row a legacy Planner write really wrote (`planner.program-day.state.changed` v1 and
 * `planner.task.state.changed` v1).
 *
 * Rules every writer follows:
 *  - **upsert-then-lock** ({@link lockPlannerFactStream}): `INSERT … ON CONFLICT (user_id) DO NOTHING`, then
 *    `SELECT … FOR UPDATE`. A learner with no row yet is serialized exactly like one with a row.
 *  - **lock order** (T4): the fact-stream row is locked AFTER `emitPlannerDayChanges` (which takes the W4-L
 *    `planner_stream` lock after every row write), so the order is always `planner_stream` → `planner_fact_stream`.
 *    After this lock the transaction only READS (the fact rows) and INSERTS fresh outbox rows, so no cycle can form.
 *  - **gapless**: exactly one sequence per emitted fact ({@link allocatePlannerFactStreamSequences}); a write that
 *    wrote nothing allocates nothing; a rolled-back write consumes nothing.
 *  - it is never derived from a timestamp, an event id, relay or receipt order.
 *
 * Also the one envelope builder of the two fact materializers ({@link buildPlannerFactEnvelope}), so the stream
 * identity (`learner_planner_facts`, `aggregateId = userId`, producer, version) is stamped in one place.
 */

import type postgres from "postgres";
import {
  createEnrichedEventEnvelope,
  LEARNER_PLANNER_FACTS_AGGREGATE_TYPE,
  PLANNER_FACT_PRODUCER,
  PLANNER_FACT_V1_EVENT_VERSION,
  type EnrichedEventEnvelope,
} from "@kpss/contracts";
import type { PlannerEventContext } from "./event-write-context.js";

/** A transaction handle. These helpers MUST run inside the caller's authoritative transaction. */
export type PlannerFactStreamTransaction = postgres.TransactionSql;

/** The contiguous run of sequences one emission allocated: `first..last` inclusive. */
export interface AllocatedPlannerFactSequences {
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
 * Upsert-then-lock (T4): create the learner's fact-stream row at 0 if absent, take its ROW LOCK for the rest of the
 * transaction and return the current `last_sequence`. Does NOT advance it. Idempotent inside one transaction.
 */
export async function lockPlannerFactStream(tx: PlannerFactStreamTransaction, userId: string): Promise<number> {
  await tx`
    INSERT INTO planner_fact_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, 0)
    ON CONFLICT (user_id) DO NOTHING
  `;
  const rows = await tx`
    SELECT last_sequence FROM planner_fact_stream
    WHERE user_id = ${userId}::uuid
    FOR UPDATE
  `;
  if (rows.length !== 1) {
    throw new Error("lockPlannerFactStream: the learner fact-stream row is missing after upsert");
  }
  return toSafeNonNegativeInteger(rows[0].last_sequence, "lockPlannerFactStream");
}

/**
 * Allocate `count` (>= 1) consecutive fact sequences for the learner inside the caller's transaction (one upsert both
 * locks and increments). Returns `first..last`. Only real once the caller's transaction COMMITS.
 */
export async function allocatePlannerFactStreamSequences(
  tx: PlannerFactStreamTransaction,
  userId: string,
  count: number,
): Promise<AllocatedPlannerFactSequences> {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error("allocatePlannerFactStreamSequences: count must be a positive safe integer");
  }
  const rows = await tx`
    INSERT INTO planner_fact_stream (user_id, last_sequence)
    VALUES (${userId}::uuid, ${count})
    ON CONFLICT (user_id) DO UPDATE
      SET last_sequence = planner_fact_stream.last_sequence + EXCLUDED.last_sequence
    RETURNING last_sequence
  `;
  if (rows.length !== 1) {
    throw new Error("allocatePlannerFactStreamSequences: no sequence row returned");
  }
  const last = toSafeNonNegativeInteger(rows[0].last_sequence, "allocatePlannerFactStreamSequences");
  return { first: last - count + 1, last };
}

/** The learner's CURRENT fact-stream `last_sequence` (0 when the learner has no row yet), without locking or advancing it. */
export async function readPlannerFactStreamSequence(
  sql: postgres.Sql | postgres.TransactionSql,
  userId: string,
): Promise<number> {
  const rows = await sql`
    SELECT last_sequence FROM planner_fact_stream
    WHERE user_id = ${userId}::uuid
  `;
  return rows.length === 0 ? 0 : toSafeNonNegativeInteger(rows[0].last_sequence, "readPlannerFactStreamSequence");
}

/** What one materializer needs beyond its payload. */
export interface PlannerFactEnvelopeFacts<P> {
  /** The declared payload (already built field by field by the materializer). */
  readonly payload: P;
  /** The fact-stream sequence allocated for THIS fact in the SAME transaction (>= 1). */
  readonly streamSequence: number;
  /** Generated exactly once during the business transaction; never regenerated on a relay retry. */
  readonly eventId: string;
  /** When the write happened, captured ONCE per write. */
  readonly occurredAt: string;
}

/**
 * Build the strict enriched envelope of one Planner fact on the learner's `learner_planner_facts` stream. The caller
 * validates the result against its concrete contract.
 */
export function buildPlannerFactEnvelope<P extends { userId: string }>(
  type: string,
  facts: PlannerFactEnvelopeFacts<P>,
  context: PlannerEventContext,
): EnrichedEventEnvelope<P> {
  const { correlationId, causationId } = context;
  const traceparent = context.traceparent ?? undefined;
  const tracestate = context.tracestate ?? undefined;
  return createEnrichedEventEnvelope<P>({
    eventId: facts.eventId,
    type,
    version: PLANNER_FACT_V1_EVENT_VERSION,
    occurredAt: facts.occurredAt,
    // ONE root operation — the legacy compatibility field is not a second identifier.
    traceId: correlationId,
    producer: PLANNER_FACT_PRODUCER,
    payload: facts.payload,
    aggregateType: LEARNER_PLANNER_FACTS_AGGREGATE_TYPE,
    aggregateId: facts.payload.userId,
    aggregateVersion: facts.streamSequence,
    correlationId,
    causationId,
    ...(traceparent !== undefined ? { traceparent } : {}),
    ...(tracestate !== undefined ? { tracestate } : {}),
  });
}
