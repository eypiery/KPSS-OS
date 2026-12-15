/**
 * W13-J2 (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-7, §4 W13-J) — Live PostgreSQL 17 F-JSONB shape & relay parity tests
 * for `services/planner-api`.
 *
 *   W13_LIVE_PG_REQUIRED=1 W13_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/planner-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts
 *
 * Proves on real PostgreSQL 17 (`w13_scratch_*` databases; never PGlite):
 *  1. Real writer (`insertPlannerOutboxEvent` / `PostgresPlannerRepository` + `PostgresEventBackbone`) stores
 *     `jsonb_typeof(envelope) = 'object'` in both `domain_outbox` and `event_backbone.messages`.
 *  2. A legacy string-scalar row stored as `to_jsonb($1::text)` is claimed & parsed by the existing tolerant
 *     `parseEnvelope` reader to a deep-equal envelope object and relayed to `event_backbone.messages`.
 *  3. For a fixed event, the stored `envelope_hash` equals the constant pinned before the writer change (`canonicalHash`).
 *  4. Relay round-trip of an object row and a legacy string row yields byte-identical published envelopes.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PLANNER_DAY_CHANGED_AGGREGATE_TYPE,
  PLANNER_DAY_CHANGED_EVENT_TYPE,
  PLANNER_DAY_CHANGED_PRODUCER,
  PLANNER_DAY_CHANGED_V1_EVENT_VERSION,
  createEnrichedEventEnvelope,
  type PlannerDayChangedEvent,
  type PlannerDayState,
  type PlannerProgramDayDto,
} from "@kpss/contracts";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { runPlannerMigrations } from "../db/migrate.js";
import { claimOutboxBatch } from "../events/planner-outbox-store.js";
import { insertPlannerOutboxEvent } from "../events/planner-outbox-writer.js";
import { runEventBackboneMigrations } from "../events/backbone-migrate.js";
import { canonicalHash } from "../events/canonical-json.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import { PostgresEventBackbone } from "../events/postgres-event-backbone.js";
import { W13LivePg, W13_LIVE_PG_REQUIRED, type W13ScratchDatabase } from "./support/w13-live-pg.js";

const FIXED_USER_ID = "11111111-1111-4111-8111-111111111111";
const FIXED_PROGRAM_DAY_ID = "22222222-2222-4222-8222-222222222222";
const FIXED_EVENT_ID = "33333333-3333-4333-8333-333333333333";
const FIXED_CORRELATION_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TASK_ID = "55555555-5555-4555-8555-555555555555";
const FIXED_OCCURRED_AT = "2026-11-20T12:00:00.000Z";

const FIXED_EVENT = createEnrichedEventEnvelope<PlannerDayState>({
  eventId: FIXED_EVENT_ID,
  type: PLANNER_DAY_CHANGED_EVENT_TYPE,
  version: PLANNER_DAY_CHANGED_V1_EVENT_VERSION,
  occurredAt: FIXED_OCCURRED_AT,
  traceId: FIXED_CORRELATION_ID,
  producer: PLANNER_DAY_CHANGED_PRODUCER,
  payload: {
    userId: FIXED_USER_ID,
    programDayId: FIXED_PROGRAM_DAY_ID,
    date: "2026-11-20",
    dayNumber: 1,
    phase: "temel",
    isBuffer: false,
    isRestDay: false,
    isExamDay: false,
    closed: false,
    tasks: [
      {
        taskId: FIXED_TASK_ID,
        type: "soru_cozumu",
        status: "bekliyor",
        title: "W13-J2 sabit gorev",
        subjectKey: "turkce",
        topicKey: null,
        targetQuestions: 20,
        carried: false,
        sortOrder: 1,
      },
    ],
  },
  correlationId: FIXED_CORRELATION_ID,
  causationId: null,
  aggregateType: PLANNER_DAY_CHANGED_AGGREGATE_TYPE,
  aggregateId: FIXED_USER_ID,
  aggregateVersion: 1,
}) as PlannerDayChangedEvent;

/** Computed with `canonicalHash(FIXED_EVENT)` prior to the W13-J2 writer change. */
const PINNED_FIXED_EVENT_HASH = "e90b35bd348a283892578e96d0835af7c3f9fd62adcafbad15ab71e98818e0ae";

function makePlannerDayEvent(overrides?: {
  userId?: string;
  programDayId?: string;
  taskId?: string;
  eventId?: string;
  aggregateVersion?: number;
}): PlannerDayChangedEvent {
  const userId = overrides?.userId ?? randomUUID();
  const programDayId = overrides?.programDayId ?? randomUUID();
  const taskId = overrides?.taskId ?? randomUUID();
  const eventId = overrides?.eventId ?? randomUUID();
  const correlationId = randomUUID();
  const timestamp = "2026-11-20T12:34:56.789Z";

  return createEnrichedEventEnvelope<PlannerDayState>({
    eventId,
    type: PLANNER_DAY_CHANGED_EVENT_TYPE,
    version: PLANNER_DAY_CHANGED_V1_EVENT_VERSION,
    occurredAt: timestamp,
    traceId: correlationId,
    producer: PLANNER_DAY_CHANGED_PRODUCER,
    payload: {
      userId,
      programDayId,
      date: "2026-11-20",
      dayNumber: 1,
      phase: "temel",
      isBuffer: false,
      isRestDay: false,
      isExamDay: false,
      closed: false,
      tasks: [
        {
          taskId,
          type: "soru_cozumu",
          status: "bekliyor",
          title: "W13-J2 JSONB parity",
          subjectKey: "matematik",
          topicKey: null,
          targetQuestions: 25,
          carried: false,
          sortOrder: 1,
        },
      ],
    },
    correlationId,
    causationId: null,
    aggregateType: PLANNER_DAY_CHANGED_AGGREGATE_TYPE,
    aggregateId: userId,
    aggregateVersion: overrides?.aggregateVersion ?? 1,
  }) as PlannerDayChangedEvent;
}

function normalizeJsonb(raw: unknown): unknown {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

let pg: W13LivePg | undefined;
let sourceDb: W13ScratchDatabase | undefined;
let backboneDb: W13ScratchDatabase | undefined;

describe.skipIf(!W13_LIVE_PG_REQUIRED)("W13-J2 Planner F-JSONB writer & relay parity (live PG17)", () => {
  beforeAll(async () => {
    pg = await W13LivePg.open();
    sourceDb = await pg.create("j2_pl_src");
    backboneDb = await pg.create("j2_pl_bb");
    await runPlannerMigrations(sourceDb.sql);
    await runEventBackboneMigrations(backboneDb.sql);
  });

  afterAll(async () => {
    await pg?.dropAll();
  });

  it("1. real writer stores jsonb_typeof(envelope) = 'object' in domain_outbox and event_backbone.messages", async () => {
    const repo = new PostgresPlannerRepository(sourceDb!.sql);
    const backbone = new PostgresEventBackbone(backboneDb!.sql);
    const userId = randomUUID();
    const programDayId = randomUUID();
    const taskId = randomUUID();

    const day: PlannerProgramDayDto = {
      id: programDayId,
      userId,
      date: "2026-07-15",
      dayNumber: 1,
      phase: "temel",
      isBuffer: false,
      isExamDay: false,
      isRestDay: false,
      note: null,
      closedAt: null,
      tasks: [
        {
          id: taskId,
          programDayId,
          userId,
          subjectKey: "turkce",
          topicKey: null,
          type: "soru_cozumu",
          title: "W13-J2 real writer check",
          targetQuestions: 20,
          status: "bekliyor",
          cancelNote: null,
          carriedFromTaskId: null,
          carryCount: 0,
          sortOrder: 1,
          completedAt: null,
        },
      ],
    };

    await repo.importProgram(userId, [day]);

    const outboxRows = await sourceDb!.sql<{ event_id: string; envelope_type: string }[]>`
      SELECT event_id::text AS event_id, jsonb_typeof(envelope) AS envelope_type
      FROM domain_outbox
      WHERE aggregate_id = ${userId}
    `;
    expect(outboxRows).toHaveLength(3);
    for (const row of outboxRows) {
      expect(row.envelope_type).toBe("object");
    }

    const drain = await relayDrainOnce(sourceDb!.sql, backbone, { batchSize: 10 });
    expect(drain.claimed).toBe(3);
    expect(drain.published).toBe(3);
    expect(drain.failed).toBe(0);

    const bbRows = await backboneDb!.sql<{ event_id: string; envelope_type: string }[]>`
      SELECT event_id::text AS event_id, jsonb_typeof(envelope) AS envelope_type
      FROM event_backbone.messages
      WHERE aggregate_id = ${userId}
    `;
    expect(bbRows).toHaveLength(3);
    for (const row of bbRows) {
      expect(row.envelope_type).toBe("object");
    }
  });

  it("2. legacy string-scalar row stored via to_jsonb($1::text) is read back by parseEnvelope and relayed cleanly", async () => {
    const backbone = new PostgresEventBackbone(backboneDb!.sql);
    const legacyEvent = makePlannerDayEvent();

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
    const sharedEvent = makePlannerDayEvent();

    const objSrc = await pg!.create("j2_obj_s");
    const objBb = await pg!.create("j2_obj_b");
    const strSrc = await pg!.create("j2_str_s");
    const strBb = await pg!.create("j2_str_b");

    await runPlannerMigrations(objSrc.sql);
    await runEventBackboneMigrations(objBb.sql);
    await runPlannerMigrations(strSrc.sql);
    await runEventBackboneMigrations(strBb.sql);

    // Path A: new object writer
    await objSrc.sql.begin(async (tx) => {
      await insertPlannerOutboxEvent(tx, sharedEvent);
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
