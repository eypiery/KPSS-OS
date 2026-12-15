/**
 * W13-J1 (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-7, §4 W13-J1) — Live PostgreSQL 17 F-JSONB shape & relay parity tests
 * for `services/analytics-api`.
 *
 *   W13_LIVE_PG_REQUIRED=1 W13_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/analytics-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts
 *
 * Proves on real PostgreSQL 17 (`w13_scratch_*` databases; never PGlite):
 *  1. Real writer (`insertAnalyticsOutboxEvent` / `PostgresInsightsRepository` + `PostgresEventBackbone`) stores
 *     `jsonb_typeof(envelope) = 'object'` in both `domain_outbox` and `event_backbone.messages`.
 *  2. A legacy string-scalar row stored as `to_jsonb($1::text)` is claimed & parsed by the existing tolerant
 *     `parseEnvelope` reader to a deep-equal envelope object and relayed to `event_backbone.messages`.
 *  3. For a fixed event, the stored `envelope_hash` equals the constant pinned before the writer change (`canonicalHash`).
 *  4. Relay round-trip of an object row and a legacy string row yields byte-identical published envelopes.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  INSIGHT_CHANGED_AGGREGATE_TYPE,
  INSIGHT_CHANGED_EVENT_TYPE,
  INSIGHT_CHANGED_PRODUCER,
  INSIGHT_CHANGED_V1_EVENT_VERSION,
  createEnrichedEventEnvelope,
  type InsightChangedEvent,
  type InsightState,
} from "@kpss/contracts";
import { PostgresInsightsRepository } from "../adapters/postgres-insights-repository.js";
import { runAnalyticsMigrations } from "../db/migrate.js";
import { claimOutboxBatch } from "../events/analytics-outbox-store.js";
import { insertAnalyticsOutboxEvent } from "../events/analytics-outbox-writer.js";
import { runEventBackboneMigrations } from "../events/backbone-migrate.js";
import { canonicalHash } from "../events/canonical-json.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import { PostgresEventBackbone } from "../events/postgres-event-backbone.js";
import { W13LivePg, W13_LIVE_PG_REQUIRED, type W13ScratchDatabase } from "./support/w13-live-pg.js";

const FIXED_USER_ID = "11111111-1111-4111-8111-111111111111";
const FIXED_INSIGHT_ID = "22222222-2222-4222-8222-222222222222";
const FIXED_EVENT_ID = "33333333-3333-4333-8333-333333333333";
const FIXED_CORRELATION_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_OCCURRED_AT = "2026-11-20T12:00:00.000Z";
const FIXED_CREATED_AT = "2026-11-20T12:00:00.000Z";

const FIXED_EVENT = createEnrichedEventEnvelope<InsightState>({
  eventId: FIXED_EVENT_ID,
  type: INSIGHT_CHANGED_EVENT_TYPE,
  version: INSIGHT_CHANGED_V1_EVENT_VERSION,
  occurredAt: FIXED_OCCURRED_AT,
  traceId: FIXED_CORRELATION_ID,
  producer: INSIGHT_CHANGED_PRODUCER,
  payload: {
    userId: FIXED_USER_ID,
    insightId: FIXED_INSIGHT_ID,
    deleted: false,
    type: "dusus_trendi",
    severity: "uyari",
    status: "aktif",
    title: "W13-J1 sabit icgoru",
    body: "W13-J1 sabit JSONB sekil testi govdesi",
    subjectId: "turkce",
    topicId: null,
    createdAt: FIXED_CREATED_AT,
  },
  correlationId: FIXED_CORRELATION_ID,
  causationId: null,
  aggregateType: INSIGHT_CHANGED_AGGREGATE_TYPE,
  aggregateId: FIXED_USER_ID,
  aggregateVersion: 1,
}) as InsightChangedEvent;

/** Computed with `canonicalHash(FIXED_EVENT)` prior to the W13-J1 writer change. */
const PINNED_FIXED_EVENT_HASH = "9e318888220e882920099de6a8223cf0ca3c7bab5f9aecedf33b8fe6dac41c4f";

function makeInsightEvent(overrides?: {
  userId?: string;
  insightId?: string;
  eventId?: string;
  aggregateVersion?: number;
}): InsightChangedEvent {
  const userId = overrides?.userId ?? randomUUID();
  const insightId = overrides?.insightId ?? randomUUID();
  const eventId = overrides?.eventId ?? randomUUID();
  const correlationId = randomUUID();
  const timestamp = "2026-11-20T12:34:56.789Z";

  return createEnrichedEventEnvelope<InsightState>({
    eventId,
    type: INSIGHT_CHANGED_EVENT_TYPE,
    version: INSIGHT_CHANGED_V1_EVENT_VERSION,
    occurredAt: timestamp,
    traceId: correlationId,
    producer: INSIGHT_CHANGED_PRODUCER,
    payload: {
      userId,
      insightId,
      deleted: false,
      type: "dusus_trendi",
      severity: "kritik",
      status: "aktif",
      title: "W13-J1 JSONB parity",
      body: "Analytics outbox and backbone round-trip verification",
      subjectId: "matematik",
      topicId: null,
      createdAt: timestamp,
    },
    correlationId,
    causationId: null,
    aggregateType: INSIGHT_CHANGED_AGGREGATE_TYPE,
    aggregateId: userId,
    aggregateVersion: overrides?.aggregateVersion ?? 1,
  }) as InsightChangedEvent;
}

function normalizeJsonb(raw: unknown): unknown {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

let pg: W13LivePg | undefined;
let sourceDb: W13ScratchDatabase | undefined;
let backboneDb: W13ScratchDatabase | undefined;

describe.skipIf(!W13_LIVE_PG_REQUIRED)("W13-J1 Analytics F-JSONB writer & relay parity (live PG17)", () => {
  beforeAll(async () => {
    pg = await W13LivePg.open();
    sourceDb = await pg.create("j1_an_src");
    backboneDb = await pg.create("j1_an_bb");
    await runAnalyticsMigrations(sourceDb.sql);
    await runEventBackboneMigrations(backboneDb.sql);
  });

  afterAll(async () => {
    await pg?.dropAll();
  });

  it("1. real writer stores jsonb_typeof(envelope) = 'object' in domain_outbox and event_backbone.messages", async () => {
    const repo = new PostgresInsightsRepository(sourceDb!.sql);
    const backbone = new PostgresEventBackbone(backboneDb!.sql);
    const userId = randomUUID();

    await repo.createInsight(userId, {
      type: "zayif_konu",
      severity: "uyari",
      title: "W13-J1 real writer check",
      body: "Verifies real PostgreSQL 17 jsonb object encoding",
      subjectId: "tarih",
      topicId: null,
      ruleKey: "W13-J1",
      dedupeKey: `W13-J1:${userId}`,
    });

    const outboxRows = await sourceDb!.sql<{ event_id: string; envelope_type: string }[]>`
      SELECT event_id::text AS event_id, jsonb_typeof(envelope) AS envelope_type
      FROM domain_outbox
      WHERE aggregate_id = ${userId}
    `;
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0]!.envelope_type).toBe("object");

    const drain = await relayDrainOnce(sourceDb!.sql, backbone, { batchSize: 10 });
    expect(drain.claimed).toBe(1);
    expect(drain.published).toBe(1);
    expect(drain.failed).toBe(0);

    const bbRows = await backboneDb!.sql<{ envelope_type: string }[]>`
      SELECT jsonb_typeof(envelope) AS envelope_type
      FROM event_backbone.messages
      WHERE event_id = ${outboxRows[0]!.event_id}::uuid
    `;
    expect(bbRows).toHaveLength(1);
    expect(bbRows[0]!.envelope_type).toBe("object");
  });

  it("2. legacy string-scalar row stored via to_jsonb($1::text) is read back by parseEnvelope and relayed cleanly", async () => {
    const backbone = new PostgresEventBackbone(backboneDb!.sql);
    const legacyEvent = makeInsightEvent();

    // Seed a legacy string-scalar jsonb row without touching other pending rows.
    await sourceDb!.sql`
      INSERT INTO domain_outbox (
        event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope
      ) VALUES (
        ${legacyEvent.eventId}::uuid, ${legacyEvent.type}, ${legacyEvent.version},
        ${legacyEvent.aggregateType}, ${legacyEvent.aggregateId},
        to_jsonb(${JSON.stringify(legacyEvent)}::text)
      )
    `;

    const [beforeRelay] = await sourceDb!.sql<{ envelope_type: string }[]>`
      SELECT jsonb_typeof(envelope) AS envelope_type
      FROM domain_outbox
      WHERE event_id = ${legacyEvent.eventId}::uuid
    `;
    expect(beforeRelay?.envelope_type).toBe("string");

    // Verify existing parseEnvelope in claimOutboxBatch decodes the legacy string row into a deep-equal object.
    class RollbackSentinel extends Error {}
    let claimedEnvelope: unknown;
    try {
      await sourceDb!.sql.begin(async (tx) => {
        const claimed = await claimOutboxBatch(tx, 50);
        const match = claimed.find((row) => row.eventId === legacyEvent.eventId);
        claimedEnvelope = match?.envelope;
        throw new RollbackSentinel();
      });
    } catch (err) {
      if (!(err instanceof RollbackSentinel)) throw err;
    }
    expect(claimedEnvelope).toEqual(legacyEvent);

    const drain = await relayDrainOnce(sourceDb!.sql, backbone, { batchSize: 20 });
    expect(drain.published).toBeGreaterThanOrEqual(1);
    expect(drain.failed).toBe(0);

    const [publishedRow] = await backboneDb!.sql<{ envelope_type: string; envelope: unknown }[]>`
      SELECT jsonb_typeof(envelope) AS envelope_type, envelope
      FROM event_backbone.messages
      WHERE event_id = ${legacyEvent.eventId}::uuid
    `;
    expect(publishedRow).toBeDefined();
    expect(publishedRow!.envelope_type).toBe("object");
    expect(normalizeJsonb(publishedRow!.envelope)).toEqual(legacyEvent);
  });

  it("3. fixed event produces the exact pinned canonicalHash in event_backbone.messages.envelope_hash", async () => {
    expect(canonicalHash(FIXED_EVENT)).toBe(PINNED_FIXED_EVENT_HASH);

    const backbone = new PostgresEventBackbone(backboneDb!.sql);
    const result = await backbone.publish(FIXED_EVENT);
    expect(result).toEqual({ outcome: "PUBLISHED", eventId: FIXED_EVENT.eventId });

    const [row] = await backboneDb!.sql<{ envelope_hash: string; envelope_type: string }[]>`
      SELECT envelope_hash, jsonb_typeof(envelope) AS envelope_type
      FROM event_backbone.messages
      WHERE event_id = ${FIXED_EVENT.eventId}::uuid
    `;
    expect(row).toBeDefined();
    expect(row!.envelope_type).toBe("object");
    expect(row!.envelope_hash).toBe(PINNED_FIXED_EVENT_HASH);
  });

  it("4. relay round-trip of an object row and a legacy string row yields byte-identical published envelopes", async () => {
    const sharedEvent = makeInsightEvent();

    const objSrc = await pg!.create("j1_obj_s");
    const objBb = await pg!.create("j1_obj_b");
    const strSrc = await pg!.create("j1_str_s");
    const strBb = await pg!.create("j1_str_b");

    await runAnalyticsMigrations(objSrc.sql);
    await runEventBackboneMigrations(objBb.sql);
    await runAnalyticsMigrations(strSrc.sql);
    await runEventBackboneMigrations(strBb.sql);

    // Path A: new object writer
    await objSrc.sql.begin(async (tx) => {
      await insertAnalyticsOutboxEvent(tx, sharedEvent);
    });
    const objDrain = await relayDrainOnce(objSrc.sql, new PostgresEventBackbone(objBb.sql), { batchSize: 10 });
    expect(objDrain).toMatchObject({ claimed: 1, published: 1, failed: 0 });

    // Path B: legacy string-scalar row for the exact same event
    await strSrc.sql`
      INSERT INTO domain_outbox (
        event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope
      ) VALUES (
        ${sharedEvent.eventId}::uuid, ${sharedEvent.type}, ${sharedEvent.version},
        ${sharedEvent.aggregateType}, ${sharedEvent.aggregateId},
        to_jsonb(${JSON.stringify(sharedEvent)}::text)
      )
    `;
    const strDrain = await relayDrainOnce(strSrc.sql, new PostgresEventBackbone(strBb.sql), { batchSize: 10 });
    expect(strDrain).toMatchObject({ claimed: 1, published: 1, failed: 0 });

    const [objRow] = await objBb.sql<{ envelope_text: string; envelope_hash: string; envelope_type: string }[]>`
      SELECT envelope::text AS envelope_text, envelope_hash, jsonb_typeof(envelope) AS envelope_type
      FROM event_backbone.messages
      WHERE event_id = ${sharedEvent.eventId}::uuid
    `;
    const [strRow] = await strBb.sql<{ envelope_text: string; envelope_hash: string; envelope_type: string }[]>`
      SELECT envelope::text AS envelope_text, envelope_hash, jsonb_typeof(envelope) AS envelope_type
      FROM event_backbone.messages
      WHERE event_id = ${sharedEvent.eventId}::uuid
    `;

    expect(objRow?.envelope_type).toBe("object");
    expect(strRow?.envelope_type).toBe("object");
    expect(objRow?.envelope_hash).toBe(strRow?.envelope_hash);
    expect(objRow?.envelope_text).toBe(strRow?.envelope_text);
  });
});
