/**
 * W13-J3 (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-7, §4 W13-J) — Live PostgreSQL 17 F-JSONB shape & relay parity tests
 * for `services/exams-api`.
 *
 *   W13_LIVE_PG_REQUIRED=1 W13_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/exams-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts
 *
 * Proves on real PostgreSQL 17 (`w13_scratch_*` databases; never PGlite):
 *  1. Real writer (`insertExamsOutboxEvent` / `PostgresExamsRepository` + `PostgresEventBackbone`) stores
 *     `jsonb_typeof(envelope) = 'object'` in both `domain_outbox` and `event_backbone.messages`.
 *  2. A legacy string-scalar row stored as `to_jsonb($1::text)` is claimed & parsed by the existing tolerant
 *     `parseEnvelope` reader to a deep-equal envelope object and relayed to `event_backbone.messages`.
 *  3. For a fixed event, the stored `envelope_hash` equals the constant pinned before the writer change (`canonicalHash`).
 *  4. Relay round-trip of an object row and a legacy string row yields byte-identical published envelopes.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
  ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
  ASSESSMENT_EXAM_CHANGED_PRODUCER,
  ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION,
  createEnrichedEventEnvelope,
  type AssessmentExamChangedEvent,
  type AssessmentExamState,
} from "@kpss/contracts";
import { PostgresExamsRepository } from "../adapters/postgres-exams-repository.js";
import { runExamsMigrations } from "../db/migrate.js";
import { claimOutboxBatch } from "../events/exams-outbox-store.js";
import { insertExamsOutboxEvent } from "../events/exams-outbox-writer.js";
import { runEventBackboneMigrations } from "../events/backbone-migrate.js";
import { canonicalHash } from "../events/canonical-json.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import { PostgresEventBackbone } from "../events/postgres-event-backbone.js";
import { W13LivePg, W13_LIVE_PG_REQUIRED, type W13ScratchDatabase } from "./support/w13-live-pg.js";

const FIXED_USER_ID = "11111111-1111-4111-8111-111111111111";
const FIXED_EXAM_ID = "22222222-2222-4222-8222-222222222222";
const FIXED_EVENT_ID = "33333333-3333-4333-8333-333333333333";
const FIXED_CORRELATION_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_OCCURRED_AT = "2026-11-20T12:00:00.000Z";
const FIXED_CREATED_AT = "2026-11-20T12:00:00.000Z";

const FIXED_EVENT = createEnrichedEventEnvelope<AssessmentExamState>({
  eventId: FIXED_EVENT_ID,
  type: ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
  version: ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION,
  occurredAt: FIXED_OCCURRED_AT,
  traceId: FIXED_CORRELATION_ID,
  producer: ASSESSMENT_EXAM_CHANGED_PRODUCER,
  payload: {
    userId: FIXED_USER_ID,
    examId: FIXED_EXAM_ID,
    deleted: false,
    date: "2026-11-20",
    createdAt: FIXED_CREATED_AT,
    type: "genel_deneme",
    totalQuestions: 120,
    subjectResults: [
      { subjectId: "matematik", correct: 20, wrong: 4, blank: 6, net: 19 },
      { subjectId: "turkce", correct: 24, wrong: 4, blank: 2, net: 23 },
    ],
  },
  correlationId: FIXED_CORRELATION_ID,
  causationId: null,
  aggregateType: ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
  aggregateId: FIXED_USER_ID,
  aggregateVersion: 1,
}) as AssessmentExamChangedEvent;

/** Computed with `canonicalHash(FIXED_EVENT)` prior to the W13-J3 writer change. */
const PINNED_FIXED_EVENT_HASH = "fc80ba37c4e0fc7e0c7c0043f2de68824c77f129f21649837d8b5dccd6040b5e";

function makeExamEvent(overrides?: {
  userId?: string;
  examId?: string;
  eventId?: string;
  aggregateVersion?: number;
}): AssessmentExamChangedEvent {
  const userId = overrides?.userId ?? randomUUID();
  const examId = overrides?.examId ?? randomUUID();
  const eventId = overrides?.eventId ?? randomUUID();
  const correlationId = randomUUID();
  const timestamp = "2026-11-20T12:34:56.789Z";

  return createEnrichedEventEnvelope<AssessmentExamState>({
    eventId,
    type: ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
    version: ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION,
    occurredAt: timestamp,
    traceId: correlationId,
    producer: ASSESSMENT_EXAM_CHANGED_PRODUCER,
    payload: {
      userId,
      examId,
      deleted: false,
      date: "2026-11-20",
      createdAt: timestamp,
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [
        { subjectId: "matematik", correct: 22, wrong: 4, blank: 4, net: 21 },
        { subjectId: "turkce", correct: 28, wrong: 4, blank: 8, net: 27 },
      ],
    },
    correlationId,
    causationId: null,
    aggregateType: ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
    aggregateId: userId,
    aggregateVersion: overrides?.aggregateVersion ?? 1,
  }) as AssessmentExamChangedEvent;
}

function normalizeJsonb(raw: unknown): unknown {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

let pg: W13LivePg | undefined;
let sourceDb: W13ScratchDatabase | undefined;
let backboneDb: W13ScratchDatabase | undefined;

describe.skipIf(!W13_LIVE_PG_REQUIRED)("W13-J3 Exams F-JSONB writer & relay parity (live PG17)", () => {
  beforeAll(async () => {
    pg = await W13LivePg.open();
    sourceDb = await pg.create("j3_ex_src");
    backboneDb = await pg.create("j3_ex_bb");
    await runExamsMigrations(sourceDb.sql);
    await runEventBackboneMigrations(backboneDb.sql);
  });

  afterAll(async () => {
    await pg?.dropAll();
  });

  it("1. real writer stores jsonb_typeof(envelope) = 'object' in domain_outbox and event_backbone.messages", async () => {
    const repo = new PostgresExamsRepository(sourceDb!.sql);
    const backbone = new PostgresEventBackbone(backboneDb!.sql);
    const userId = randomUUID();

    await repo.createExam(userId, {
      date: "2026-11-20",
      name: "W13-J3 real writer check",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [
        { subjectId: "matematik", correct: 20, wrong: 4, blank: 6 },
        { subjectId: "turkce", correct: 24, wrong: 4, blank: 2 },
      ],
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
    const legacyEvent = makeExamEvent();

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
    const sharedEvent = makeExamEvent();

    const objSrc = await pg!.create("j3_obj_s");
    const objBb = await pg!.create("j3_obj_b");
    const strSrc = await pg!.create("j3_str_s");
    const strBb = await pg!.create("j3_str_b");

    await runExamsMigrations(objSrc.sql);
    await runEventBackboneMigrations(objBb.sql);
    await runExamsMigrations(strSrc.sql);
    await runEventBackboneMigrations(strBb.sql);

    // Path A: new object writer
    await objSrc.sql.begin(async (tx) => {
      await insertExamsOutboxEvent(tx, sharedEvent);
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
