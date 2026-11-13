import { sql } from "drizzle-orm";
import { bigint, check, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

/**
 * W5-D1 (WAVE5_EXECUTION_BRIEF §4 "W5-D1", migration 0054) — the Core Knowledge Engine AUTHORING FACT outbox.
 *
 * Every committed KE write op writes exactly ONE `knowledge_engine.legacy.mutation_recorded` v1 fact here, in the
 * SAME transaction as the op (`src/application/ke-authoring-facts.ts`). Shape: the `domain_outbox` columns (see
 * `../outbox.ts`) plus the global stream `sequence`, the envelope `event_id`, the full `envelope` and its exact
 * contract size measure `envelope_bytes` (UTF-8 bytes of `JSON.stringify(envelope)`, CHECK <= 262144 — the producer
 * fails closed with `ENVELOPE_OVERSIZE` before it ever gets here). `envelope::text` is a looser backstop (twice the
 * limit) because jsonb text output adds whitespace; it is not provably never stricter (jsonb expands exponent-form
 * numbers), and such a fact fails closed — see the migration header.
 *
 * Core-only: the W5-A manifest generator classifies this table and `ke_authoring_stream` under `coreOnlyTables`
 * (they are the shadow producer's plumbing, never mirrored into Spring). No FK to any KE table — a fact outlives
 * the rows it describes and the effects carry row identities as canonical keys, not references.
 */
export const keAuthoringFact = pgTable(
  "ke_authoring_fact",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventType: text("event_type").notNull(),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: text("aggregate_id").notNull(),
    actorUserId: uuid("actor_user_id"),
    payload: jsonb("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastError: text("last_error"),
    sequence: bigint("sequence", { mode: "number" }).notNull(),
    eventId: uuid("event_id").notNull(),
    envelope: jsonb("envelope").notNull(),
    envelopeBytes: integer("envelope_bytes").notNull(),
  },
  (table) => [
    unique("ke_authoring_fact_sequence_key").on(table.sequence),
    unique("ke_authoring_fact_event_id_key").on(table.eventId),
    check("ke_authoring_fact_event_type_check", sql`${table.eventType} = 'knowledge_engine.legacy.mutation_recorded'`),
    check("ke_authoring_fact_aggregate_type_check", sql`${table.aggregateType} = 'knowledge_engine_authoring'`),
    check("ke_authoring_fact_aggregate_id_check", sql`${table.aggregateId} = 'global'`),
    check("ke_authoring_fact_sequence_check", sql`${table.sequence} >= 1`),
    check("ke_authoring_fact_attempt_count_check", sql`${table.attemptCount} >= 0`),
    check("ke_authoring_fact_last_error_length_check", sql`char_length(${table.lastError}) <= 500`),
    check("ke_authoring_fact_envelope_bytes_check", sql`${table.envelopeBytes} >= 2 AND ${table.envelopeBytes} <= 262144`),
    check("ke_authoring_fact_envelope_size_check", sql`octet_length(${table.envelope}::text) <= 524288`),
    // The relay (W5-E) reads unprocessed facts in stream order.
    index("ke_authoring_fact_unprocessed_idx").on(table.sequence).where(sql`${table.processedAt} is null`),
  ],
);

/**
 * W5-D1 (WAVE5_EXECUTION_BRIEF §4 "W5-D1", WAVE5_KE_QB_PLAN §2.3) — the ONE global authoring stream
 * (`stream = 'global'`, seeded by migration 0054). `last_sequence` is
 * advanced by `UPDATE ... SET last_sequence = last_sequence + 1 ... RETURNING` as the last statements of an op's
 * transaction: the row lock it takes is held to commit, so commit order equals sequence order and a rolled-back op
 * consumes nothing (gapless).
 */
export const keAuthoringStream = pgTable(
  "ke_authoring_stream",
  {
    stream: text("stream").primaryKey(),
    lastSequence: bigint("last_sequence", { mode: "number" }).notNull().default(0),
  },
  (table) => [
    check("ke_authoring_stream_stream_check", sql`${table.stream} = 'global'`),
    check("ke_authoring_stream_last_sequence_check", sql`${table.lastSequence} >= 0`),
  ],
);
