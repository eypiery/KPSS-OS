/**
 * @fileoverview TEST-ONLY helpers for the Read API substrate suite: the test-only projector
 * (and its test-local effect table), the deterministic reference oracle, envelope / backbone
 * factories and a binding for a SYNTHETIC source.
 *
 * Nothing here is shipped as a business read model, and nothing here names a real source
 * (no Progress, no Learning, no Planner, no Preparation). The effect table is created by the
 * tests themselves, never by the production migration.
 */

import { randomUUID } from "node:crypto";
import { createEnrichedEventEnvelope } from "@kpss/contracts";
import type postgres from "postgres";
import {
  defineOrderedSourceBinding,
  type BootstrapMode,
  type L4Transaction,
  type OrderedProjector,
  type OrderedSourceBinding,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";

// ---------------------------------------------------------------------------------------------
// identities
// ---------------------------------------------------------------------------------------------

export const SOURCE = "w4b-test-source";
export const OTHER_SOURCE = "w4b-test-other-source";
export const TEST_EVENT_TYPE = "w4btest.stream.advanced";
export const TEST_CONTRACT_MAJOR = 1;

let counter = 0;
/** A fresh, collision-free projection execution per test. */
export function uniqueProjection(version = 1): ProjectionIdentity {
  counter += 1;
  return { name: `t${randomUUID().replace(/-/g, "").slice(0, 16)}x${counter}`, version };
}

/** A synthetic learner-like owner + its stream identity (the stream IS the user id). */
export function newOwner(): { userId: string; stream: string } {
  const userId = randomUUID();
  return { userId, stream: userId };
}

// ---------------------------------------------------------------------------------------------
// ordered events
// ---------------------------------------------------------------------------------------------

export function orderedEvent(
  owner: { userId: string; stream: string },
  sequence: number,
  over: Partial<OrderedStreamEvent> = {},
): OrderedStreamEvent {
  const eventId = over.eventId ?? randomUUID();
  return {
    eventId,
    sourceName: SOURCE,
    sourceStream: owner.stream,
    userId: owner.userId,
    sequence,
    occurredAt: "2026-09-08T09:00:00.000Z",
    envelope: { eventId, type: TEST_EVENT_TYPE, aggregateVersion: sequence, synthetic: true },
    ...over,
  };
}

// ---------------------------------------------------------------------------------------------
// the TEST-ONLY projector and its test-local effect table
// ---------------------------------------------------------------------------------------------

export const TEST_EFFECT_DDL = `
  CREATE TABLE IF NOT EXISTS w4b_test_effects (
    effect_id BIGSERIAL PRIMARY KEY,
    projection_name TEXT NOT NULL,
    projection_version INTEGER NOT NULL,
    source_name TEXT NOT NULL,
    source_stream TEXT NOT NULL,
    user_id UUID,
    sequence BIGINT NOT NULL,
    event_id UUID,
    kind TEXT NOT NULL DEFAULT 'EVENT'
  )`;

export async function createTestEffectTable(sql: postgres.Sql): Promise<void> {
  await sql.unsafe(TEST_EFFECT_DDL);
}

/** Effects the test projector wrote for one stream, in the order they were applied. */
export async function appliedEffects(
  sql: postgres.Sql,
  projection: ProjectionIdentity,
  stream: string,
  sourceName = SOURCE,
): Promise<Array<{ sequence: number; kind: string; eventId: string | null }>> {
  const rows = await sql`
    SELECT sequence, kind, event_id FROM w4b_test_effects
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${stream}
    ORDER BY effect_id
  `;
  return rows.map((r) => ({ sequence: Number(r.sequence), kind: String(r.kind), eventId: r.event_id === null ? null : String(r.event_id) }));
}

export type FailureRule = (event: OrderedStreamEvent, call: number) => Error | null;

export class TestProjector implements OrderedProjector {
  /** Every invocation (including failed ones), in order. */
  readonly calls: Array<{ sequence: number; eventId: string }> = [];
  constructor(
    private readonly projection: ProjectionIdentity,
    private readonly failureRule: FailureRule = () => null,
  ) {}

  async applyEvent(tx: L4Transaction, event: OrderedStreamEvent): Promise<void> {
    this.calls.push({ sequence: event.sequence, eventId: event.eventId });
    const failure = this.failureRule(event, this.calls.filter((c) => c.eventId === event.eventId).length);
    if (failure) throw failure;
    // the effect is written THROUGH the engine's transaction handle
    await tx`
      INSERT INTO w4b_test_effects (projection_name, projection_version, source_name, source_stream, user_id, sequence, event_id)
      VALUES (${this.projection.name}, ${this.projection.version}, ${event.sourceName}, ${event.sourceStream},
              ${event.userId}::uuid, ${event.sequence}, ${event.eventId}::uuid)
    `;
  }
}

/** Writes a snapshot marker effect through the transaction (stands in for a real baseline load). */
export function snapshotMarker(
  projection: ProjectionIdentity,
  owner: { userId: string; stream: string },
  watermark: number,
  failAfterWrite = false,
): (tx: L4Transaction) => Promise<void> {
  return async (tx) => {
    await tx`
      INSERT INTO w4b_test_effects (projection_name, projection_version, source_name, source_stream, user_id, sequence, kind)
      VALUES (${projection.name}, ${projection.version}, ${SOURCE}, ${owner.stream}, ${owner.userId}::uuid, ${watermark}, 'SNAPSHOT')
    `;
    if (failAfterWrite) throw new Error("snapshot callback failed after writing");
  };
}

/** The test-only purger: removes the test projector's rows for a user (as a real projection's purger would). */
export async function purgeTestEffects(tx: L4Transaction, userId: string): Promise<void> {
  await tx`DELETE FROM w4b_test_effects WHERE user_id = ${userId}::uuid`;
}

// ---------------------------------------------------------------------------------------------
// the deterministic REFERENCE ORACLE (R9 semantics, independent of the engine's SQL)
// ---------------------------------------------------------------------------------------------

export interface OracleResult {
  /** Sequences applied, in order (contiguous from `baseline + 1`). */
  applied: number[];
  /** Offered sequences above the applied prefix (they wait in the gap buffer). */
  buffered: number[];
  state: "LIVE" | "GAP";
}

/** Given a baseline watermark and any multiset of offered sequences, what R9 says must have happened. */
export function oracle(baseline: number, offered: readonly number[]): OracleResult {
  const set = new Set(offered.filter((s) => s > baseline));
  const applied: number[] = [];
  let next = baseline + 1;
  while (set.has(next)) {
    applied.push(next);
    set.delete(next);
    next += 1;
  }
  const buffered = [...set].sort((a, b) => a - b);
  return { applied, buffered, state: buffered.length > 0 ? "GAP" : "LIVE" };
}

/** A deterministic shuffle so out-of-order delivery is reproducible. */
export function shuffled<T>(items: readonly T[], seed = 1): T[] {
  const out = [...items];
  let s = seed >>> 0 || 1;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// backbone factories (a SYNTHETIC source — never a real one)
// ---------------------------------------------------------------------------------------------

let eventTypeCounter = 0;
/** A fresh synthetic event type per test, so messages never leak between tests on a persistent backbone DB. */
export function uniqueEventType(): string {
  eventTypeCounter += 1;
  return `w4btest.s${randomUUID().slice(0, 8)}n${eventTypeCounter}.advanced`;
}

export function testBinding(bootstrapMode: BootstrapMode = "FROM_ZERO", source = SOURCE, eventType = TEST_EVENT_TYPE): OrderedSourceBinding {
  return defineOrderedSourceBinding({
    sourceName: source,
    orderingModel: "PRODUCER_SEQUENCE",
    subscription: { eventType, contractMajor: TEST_CONTRACT_MAJOR },
    bootstrapMode,
    userIdOf: (e) => {
      const payload = e.payload as { userId?: unknown } | undefined;
      return typeof payload?.userId === "string" ? payload.userId : null;
    },
  });
}

export function testEnvelope(
  owner: { userId: string; stream: string },
  sequence: number | undefined,
  over: { type?: string; version?: string; eventId?: string } = {},
): Record<string, unknown> {
  const envelope = createEnrichedEventEnvelope({
    eventId: over.eventId ?? randomUUID(),
    type: over.type ?? TEST_EVENT_TYPE,
    version: over.version ?? "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4b-corr",
    producer: "w4b-test-producer",
    payload: { userId: owner.userId, sequence },
    aggregateType: "w4b_test_stream",
    aggregateId: owner.stream,
    ...(sequence === undefined ? {} : { aggregateVersion: sequence }),
    correlationId: "w4b-corr",
    causationId: null,
  });
  return envelope as unknown as Record<string, unknown>;
}

/** Insert a message into the backbone transport table (the producer's own column set). */
export async function publish(sql: postgres.Sql, envelope: Record<string, unknown>, publishedAt: string | null = null): Promise<string> {
  const eventId = String(envelope.eventId);
  await sql`
    INSERT INTO event_backbone.messages (event_id, event_type, contract_version, producer, aggregate_type, aggregate_id, envelope, envelope_hash, published_at)
    VALUES (${eventId}::uuid, ${String(envelope.type)}, ${String(envelope.version)}, ${String(envelope.producer)},
            ${envelope.aggregateType === undefined ? null : String(envelope.aggregateType)},
            ${envelope.aggregateId === undefined ? null : String(envelope.aggregateId)},
            ${sql.json(envelope as never)}::jsonb, ${"hash-" + eventId}, COALESCE(${publishedAt}::timestamptz, NOW()))
    ON CONFLICT (event_id) DO NOTHING
  `;
  return eventId;
}

/** Receipt count for one consumer (transport acks only). */
export async function receiptCount(sql: postgres.Sql, consumerName: string): Promise<number> {
  const [r] = await sql`SELECT count(*)::text AS n FROM event_backbone.consumer_receipts WHERE consumer_name = ${consumerName}`;
  return Number(r.n);
}

export async function hasReceipt(sql: postgres.Sql, consumerName: string, eventId: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM event_backbone.consumer_receipts WHERE consumer_name = ${consumerName} AND event_id = ${eventId}::uuid`;
  return rows.length === 1;
}

let consumerCounter = 0;
/** A fresh consumer name per test so receipts never leak between tests on a persistent DB. */
export function uniqueConsumer(): string {
  consumerCounter += 1;
  return `w4b.test.${randomUUID().slice(0, 8)}.${consumerCounter}`;
}
