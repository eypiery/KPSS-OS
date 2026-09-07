/**
 * @fileoverview MIGRATION_ROADMAP §M9.3 — Progress transactional outbox + Node
 * relay + local event backbone + logging/smoke consumer + relay-lag signal.
 *
 * Runs against the embedded PGlite engine under `npm test` (single connection —
 * the real two-worker `FOR UPDATE SKIP LOCKED` contention proof `return`s with a
 * notice), and against real local PostgreSQL 17 when both
 * `TEST_PROGRESS_DATABASE_URL` and `EVENT_BACKBONE_DATABASE_URL` point at the
 * `docker-compose.services.yml` `progress-db` container (distinct logical DBs).
 */

import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  validateStudySessionCompletedV2Event,
  type EnrichedEventEnvelope,
} from "@kpss/contracts";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "./test-backbone-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../domain/types.js";
import { PostgresEventBackbone } from "../events/postgres-event-backbone.js";
import type { EventBackbone, PublishResult } from "../events/event-backbone.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import {
  claimOutboxBatch,
  markOutboxProcessed,
  getOutboxLag,
  pruneProcessedOutbox,
} from "../events/progress-outbox-store.js";
import { LoggingSmokeConsumer, runConsumerLoop } from "../events/logging-consumer.js";
import { materializeStudySessionCompletedV2 } from "../events/materialize-study-session-completed.js";
import { sanitizeOutboxError } from "../events/sanitize-error.js";
import { resolveRelayConfig } from "../events/relay-config.js";
import { runRelayLoop } from "../events/relay-runner.js";

const SUBJECT = "matematik";
const TOPIC = "temel-kavramlar";

function facts(overrides: Partial<Parameters<typeof materializeStudySessionCompletedV2>[0]> = {}) {
  return {
    studySessionId: randomUUID(),
    userId: randomUUID(),
    subjectId: SUBJECT,
    topicId: TOPIC,
    eventId: randomUUID(),
    occurredAt: "2026-09-08T09:00:00.000Z",
    ...overrides,
  };
}

/** A backbone wrapper whose publish behaviour the test controls. */
class ProgrammableBackbone implements EventBackbone {
  failNext = 0;
  published: EnrichedEventEnvelope<unknown>[] = [];
  constructor(private readonly inner: EventBackbone) {}
  async publish(event: EnrichedEventEnvelope<unknown>): Promise<PublishResult> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error("simulated backbone publish failure at postgresql://user:secret@host/db bearer abc.def.ghi");
    }
    const r = await this.inner.publish(event);
    this.published.push(event);
    return r;
  }
}

let dbInstance: TestPostgresInstance;
let backboneInstance: TestBackboneInstance;
let repos: ProgressRepositories;
let realBackbone: PostgresEventBackbone;

beforeAll(async () => {
  dbInstance = await createTestProgressDatabase();
  backboneInstance = await createTestEventBackbone();
  repos = createPostgresProgressRepositories(dbInstance.sql);
  realBackbone = new PostgresEventBackbone(backboneInstance.sql);
});

afterAll(async () => {
  await dbInstance?.close();
  await backboneInstance?.close();
});

afterEach(async () => {
  await dbInstance.sql`DELETE FROM domain_outbox`;
  await dbInstance.sql`DELETE FROM study_sessions`;
  await backboneInstance.sql`DELETE FROM event_backbone.consumer_receipts`;
  await backboneInstance.sql`DELETE FROM event_backbone.messages`;
});

// ---------------------------------------------------------------------------
// 1-13, 34, 35 — same-transaction write + v2 materialization
// ---------------------------------------------------------------------------

describe("§M9.3 — same-transaction study_sessions + outbox (v2)", () => {
  const userId = randomUUID();

  it("(1,2,3) createStudySession writes the session row AND one outbox row atomically", async () => {
    const res = await repos.studySessions.createStudySession(userId, {
      subjectId: SUBJECT,
      topicId: TOPIC,
      questionCount: 10,
      correct: 7,
      wrong: 2,
      blank: 1,
    });
    const sessions = await dbInstance.sql`SELECT * FROM study_sessions WHERE id = ${res.summary.id}::uuid`;
    expect(sessions).toHaveLength(1);
    const outbox = await dbInstance.sql`SELECT * FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    expect(outbox).toHaveLength(1);
    expect(String(outbox[0].event_type)).toBe("study.session.completed");
    expect(String(outbox[0].contract_version)).toBe("2.0.0");
    expect(String(outbox[0].aggregate_type)).toBe("study_session");
  });

  it("(4,30-business-rollback) a failed outbox insert rolls back the study_sessions row (no dual write)", async () => {
    // Force the SAME-tx outbox insert to fail with a deterministic constraint
    // violation: pre-insert a row whose event_id the materializer will collide
    // with is impractical; instead drop the NOT NULL default and rely on a CHECK.
    // Simplest deterministic hook: a session-local trigger that raises on insert.
    await dbInstance.sql.unsafe(`
      CREATE OR REPLACE FUNCTION _m93_block_outbox() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'blocked outbox insert (test)'; END; $$ LANGUAGE plpgsql;
    `);
    await dbInstance.sql.unsafe(`
      CREATE TRIGGER _m93_block_outbox_trg BEFORE INSERT ON domain_outbox
      FOR EACH ROW EXECUTE FUNCTION _m93_block_outbox();
    `);
    try {
      await expect(
        repos.studySessions.createStudySession(userId, {
          subjectId: SUBJECT,
          topicId: TOPIC,
          questionCount: 4,
          correct: 4,
          wrong: 0,
          blank: 0,
        }),
      ).rejects.toThrow();
      const sessions = await dbInstance.sql`SELECT * FROM study_sessions WHERE user_id = ${userId}::uuid`;
      expect(sessions).toHaveLength(0);
    } finally {
      await dbInstance.sql.unsafe(`DROP TRIGGER IF EXISTS _m93_block_outbox_trg ON domain_outbox`);
      await dbInstance.sql.unsafe(`DROP FUNCTION IF EXISTS _m93_block_outbox()`);
    }
  });

  it("(5,6,7,8,9,10,11,12,13,34,35) the persisted envelope is a valid strict v2 event with the right stamps", async () => {
    const res = await repos.studySessions.createStudySession(userId, {
      subjectId: SUBJECT,
      topicId: TOPIC,
      questionCount: 3,
      correct: 3,
      wrong: 0,
      blank: 0,
    });
    const [row] = await dbInstance.sql`SELECT * FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    const env =
      typeof row.envelope === "string" ? JSON.parse(row.envelope) : (row.envelope as Record<string, unknown>);

    expect(validateStudySessionCompletedV2Event(env)).toBe(true);
    expect(env.type).toBe("study.session.completed"); // (5)
    expect(env.version).toBe("2.0.0"); // (6)
    expect(env.producer).toBe("kpss-progress-api"); // (7, 35)
    expect(env.payload).toEqual({
      studySessionId: res.summary.id,
      userId,
      subjectId: SUBJECT, // (8) real curriculum keys, unchanged
      topicId: TOPIC,
    }); // (9 validates v2)
    expect(env.aggregateType).toBe("study_session"); // (11, 35)
    expect(env.aggregateId).toBe(res.summary.id); // (12)
    expect(env).not.toHaveProperty("aggregateVersion"); // (13)
  });

  it("(10) the same real Progress payload would FAIL the historical v1 payload contract", async () => {
    // ajv-free structural proof: v1's subjectId domain is Uuid, v2's is a slug.
    const { resolveGraph } = await import("../../../../contracts/codegen/resolve.mjs");
    const { def } = await resolveGraph();
    const v1Payload = def("events/study-session-completed.v1.json", "StudySessionCompletedPayload");
    expect(v1Payload({ studySessionId: randomUUID(), userId: randomUUID(), subjectId: SUBJECT, topicId: TOPIC })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 14-20 — event id / occurredAt / lineage stability
// ---------------------------------------------------------------------------

describe("§M9.3 — event id / occurredAt / lineage", () => {
  it("(16) occurredAt is captured once (options.now) and is not publish time", async () => {
    const now = new Date("2026-01-02T03:04:05.000Z");
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    }, { now });
    const [row] = await dbInstance.sql`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    const env = typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope;
    expect(env.occurredAt).toBe("2026-01-02T03:04:05.000Z");
  });

  it("(14,15) relay publish preserves the persisted eventId + occurredAt exactly", async () => {
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 2, correct: 1, wrong: 1, blank: 0,
    }, { now: new Date("2026-03-03T03:03:03.000Z") });
    const [srcRow] = await dbInstance.sql`SELECT event_id, envelope FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    const persistedEventId = String(srcRow.event_id);

    await relayDrainOnce(dbInstance.sql, realBackbone);
    const [pub] = await backboneInstance.sql`SELECT event_id, envelope FROM event_backbone.messages WHERE event_id = ${persistedEventId}::uuid`;
    const pubEnv = typeof pub.envelope === "string" ? JSON.parse(pub.envelope) : pub.envelope;
    expect(String(pub.event_id)).toBe(persistedEventId);
    expect(pubEnv.eventId).toBe(persistedEventId);
    expect(pubEnv.occurredAt).toBe("2026-03-03T03:03:03.000Z");
  });

  it("(16-context,17) correlationId comes from the write context; a direct root has causationId null", () => {
    const withCtx = materializeStudySessionCompletedV2(facts(), {
      correlationId: "req-root-abc123",
      causationId: null,
      traceparent: null,
      tracestate: null,
    });
    expect(withCtx.correlationId).toBe("req-root-abc123");
    expect(withCtx.causationId).toBe(null); // (17) direct root

    const noCtx = materializeStudySessionCompletedV2(facts({ studySessionId: "00000000-0000-4000-8000-0000000000aa" }));
    // no ambient request context -> the creation is its OWN root (the session id), never a minted token
    expect(noCtx.correlationId).toBe("00000000-0000-4000-8000-0000000000aa");
    expect(noCtx.traceId).toBe(noCtx.correlationId); // one root operation, not two identifiers
  });

  it("(18,19) valid inbound traceparent + tracestate are preserved; (20) absent trace is not fabricated", () => {
    const tp = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    const withTrace = materializeStudySessionCompletedV2(facts(), {
      correlationId: "root_op-1", causationId: null, traceparent: tp, tracestate: "vendor=xyz",
    });
    expect(withTrace.traceparent).toBe(tp);
    expect(withTrace.tracestate).toBe("vendor=xyz");

    const noTrace = materializeStudySessionCompletedV2(facts(), {
      correlationId: "root_op-2", causationId: null, traceparent: null, tracestate: null,
    });
    expect(noTrace).not.toHaveProperty("traceparent");
    expect(noTrace).not.toHaveProperty("tracestate");
  });
});

// ---------------------------------------------------------------------------
// 21-30 — relay claim / publish-before-mark / failure / crash window / idempotency
// ---------------------------------------------------------------------------

describe("§M9.3 — relay", () => {
  async function seedOutbox(n: number): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const res = await repos.studySessions.createStudySession(randomUUID(), {
        subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
      });
      const [row] = await dbInstance.sql`SELECT event_id FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
      ids.push(String(row.event_id));
    }
    return ids;
  }

  it("(21) bounded claim — never returns more than the batch size", async () => {
    await seedOutbox(5);
    const claimed = await claimOutboxBatch(dbInstance.sql, 2);
    expect(claimed).toHaveLength(2);
    const all = await claimOutboxBatch(dbInstance.sql, 999);
    expect(all.length).toBe(5); // MAX cap not hit here, but the query is LIMIT-bounded
  });

  it("(24) publish-before-mark — success marks processed_at AFTER publish; a fresh drain sees 0", async () => {
    await seedOutbox(3);
    const before = await getOutboxLag(dbInstance.sql);
    expect(before.pendingCount).toBe(3);

    const r = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(r.claimed).toBe(3);
    expect(r.published).toBe(3);
    expect(r.failed).toBe(0);

    const after = await getOutboxLag(dbInstance.sql);
    expect(after.pendingCount).toBe(0);
    const rows = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages`;
    expect(Number(rows[0].c)).toBe(3);
  });

  it("(25,26) publish failure leaves processed_at NULL, increments attempt_count once, sanitizes last_error", async () => {
    const [eventId] = await seedOutbox(1);
    const prog = new ProgrammableBackbone(realBackbone);
    prog.failNext = 1;

    const r = await relayDrainOnce(dbInstance.sql, prog);
    expect(r.failed).toBe(1);
    expect(r.published).toBe(0);

    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull();
    expect(Number(row.attempt_count)).toBe(1);
    expect(String(row.last_error)).not.toMatch(/postgres(ql)?:\/\//i); // (26 last_error safety)
    expect(String(row.last_error)).not.toMatch(/bearer\s+\S/i);
    expect(String(row.last_error).length).toBeLessThanOrEqual(500);

    // a later run succeeds and marks it
    const r2 = await relayDrainOnce(dbInstance.sql, prog);
    expect(r2.published).toBe(1);
    const [after] = await dbInstance.sql`SELECT processed_at, attempt_count FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(after.processed_at).not.toBeNull();
    expect(Number(after.attempt_count)).toBe(1); // not re-incremented on success
  });

  it("(28) crash window — publish succeeds, source tx rolls back before mark, retry republishes SAME eventId", async () => {
    const [eventId] = await seedOutbox(1);

    // simulate: claim + publish, then the source transaction crashes before COMMIT
    await expect(
      dbInstance.sql.begin(async (tx) => {
        const rows = await claimOutboxBatch(tx, 10);
        expect(rows[0].eventId).toBe(eventId);
        await realBackbone.publish(rows[0].envelope as EnrichedEventEnvelope<unknown>);
        throw new Error("simulated crash before processed_at commit");
      }),
    ).rejects.toThrow(/simulated crash/);

    // backbone HAS the message; source row is still unprocessed
    const [src] = await dbInstance.sql`SELECT processed_at FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(src.processed_at).toBeNull();
    const [msg] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages WHERE event_id = ${eventId}::uuid`;
    expect(Number(msg.c)).toBe(1);

    // (29) next relay run re-publishes X -> ALREADY_PRESENT -> marks processed (at-least-once)
    const r = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(r.alreadyPresent).toBe(1);
    expect(r.published).toBe(0);
    const [after] = await dbInstance.sql`SELECT processed_at FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(after.processed_at).not.toBeNull();
    const [count] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages WHERE event_id = ${eventId}::uuid`;
    expect(Number(count.c)).toBe(1); // still exactly one row — no duplicate stored
  });

  it("(29) identical duplicate publish is idempotent; (30) a conflicting eventId fails closed", async () => {
    const event = materializeStudySessionCompletedV2(facts(), {
      correlationId: "root_dup-1", causationId: null, traceparent: null, tracestate: null,
    });
    const first = await realBackbone.publish(event);
    expect(first.outcome).toBe("PUBLISHED");
    const second = await realBackbone.publish(JSON.parse(JSON.stringify(event)));
    expect(second.outcome).toBe("ALREADY_PRESENT");

    const tampered = { ...event, payload: { ...event.payload, topicId: "paragraf" } };
    await expect(realBackbone.publish(tampered as EnrichedEventEnvelope<unknown>)).rejects.toThrow(/DIFFERENT content|fail closed/i);
  });

  it("(31) a malformed source envelope fails closed at the relay (poison event stays unprocessed)", async () => {
    const eventId = randomUUID();
    await dbInstance.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
      VALUES (${eventId}::uuid, 'study.session.completed', '2.0.0', 'study_session', ${randomUUID()}, ${'{"not":"an-envelope"}'}::jsonb)
    `;
    const r = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(r.failed).toBe(1);
    expect(r.failedEventIds).toContain(eventId);
    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull();
    expect(Number(row.attempt_count)).toBe(1);
    const [msg] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages WHERE event_id = ${eventId}::uuid`;
    expect(Number(msg.c)).toBe(0); // never entered transport
  });
});

// ---------------------------------------------------------------------------
// 22, 23 — REAL two-worker FOR UPDATE SKIP LOCKED (live PG only)
// ---------------------------------------------------------------------------

describe("§M9.3 — two-worker FOR UPDATE SKIP LOCKED", () => {
  it("(22,23) two simultaneous connections claim DISJOINT rows — real PostgreSQL", async () => {
    const url = process.env.TEST_PROGRESS_DATABASE_URL;
    if (dbInstance.engine !== "live-pg" || !url) {
      // PGlite is single-connection and cannot exercise lock contention. This
      // gate is proven against real local PostgreSQL 17 in the M9.3 run report.
      console.warn(
        "[m9.3] two-worker SKIP LOCKED proof requires TEST_PROGRESS_DATABASE_URL on a live PostgreSQL; PGlite skipped (not a real multi-connection engine).",
      );
      return;
    }

    // seed 5 rows via the real repo
    for (let i = 0; i < 5; i++) {
      await repos.studySessions.createStudySession(randomUUID(), {
        subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
      });
    }

    const poolA = postgres(url, { max: 1, prepare: false });
    const poolB = postgres(url, { max: 1, prepare: false });
    try {
      let claimedA: string[] = [];
      let releaseA: () => void = () => {};
      const aHold = poolA.begin(async (tx) => {
        const rows = await claimOutboxBatch(tx, 2);
        claimedA = rows.map((r) => r.eventId);
        await new Promise<void>((resolve) => {
          releaseA = resolve;
        });
      });

      // wait until A has claimed + is holding its transaction open
      const started = Date.now();
      while (claimedA.length < 2 && Date.now() - started < 5000) {
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(claimedA).toHaveLength(2);

      const claimedB = await poolB.begin(async (tx) => (await claimOutboxBatch(tx, 5)).map((r) => r.eventId));

      releaseA();
      await aHold;

      expect(claimedB).toHaveLength(3); // A holds 2 -> B skips them, gets the other 3
      const overlap = claimedA.filter((id) => claimedB.includes(id));
      expect(overlap).toEqual([]);

      console.warn(
        `[m9.3] SKIP LOCKED proof — engine=${dbInstance.engine} connA=[${claimedA.join(",")}] connB=[${claimedB.join(",")}] overlap=[]`,
      );
    } finally {
      await poolA.end({ timeout: 2 });
      await poolB.end({ timeout: 2 });
    }
  });
});

// ---------------------------------------------------------------------------
// 33-35 — logging / smoke consumer
// ---------------------------------------------------------------------------

describe("§M9.3 — logging / smoke consumer", () => {
  function makeLogger() {
    return {
      info: vi.fn(),
      warn: vi.fn(),
    };
  }

  it("(33,34) consumer receives a published event and logs ONLY safe fields (no raw payload / PII)", async () => {
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    });
    await relayDrainOnce(dbInstance.sql, realBackbone);

    const logger = makeLogger();
    const handled: EnrichedEventEnvelope<unknown>[] = [];
    const consumer = new LoggingSmokeConsumer(backboneInstance.sql, {
      logger,
      onHandled: (e) => handled.push(e),
    });
    const r = await consumer.consumeOnce();
    expect(r.handled).toBe(1);
    expect(handled).toHaveLength(1);

    expect(logger.info).toHaveBeenCalledWith("event_consumed", expect.any(Object));
    const meta = logger.info.mock.calls.find((c) => c[0] === "event_consumed")![1] as Record<string, unknown>;
    expect(meta.type).toBe("study.session.completed");
    expect(meta.version).toBe("2.0.0");
    expect(meta.producer).toBe("kpss-progress-api");
    expect(meta).not.toHaveProperty("payload");
    const flat = JSON.stringify(meta);
    expect(flat).not.toContain(res.summary.id === undefined ? "__never__" : "\"userId\"");
    expect(flat).not.toContain(SUBJECT);
    expect(flat).not.toContain(TOPIC);
  });

  it("(35) duplicate consumer delivery is tolerated (receipt makes the second run a no-op)", async () => {
    await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    });
    await relayDrainOnce(dbInstance.sql, realBackbone);
    const logger = makeLogger();
    const consumer = new LoggingSmokeConsumer(backboneInstance.sql, { logger });

    const r1 = await consumer.consumeOnce();
    const r2 = await consumer.consumeOnce();
    expect(r1.handled).toBe(1);
    expect(r2.handled).toBe(0); // already receipted
  });

  it("(32) a malformed backbone envelope fails closed — rejected, handler NOT invoked, no receipt", async () => {
    const badId = randomUUID();
    await backboneInstance.sql`
      INSERT INTO event_backbone.messages (event_id, event_type, contract_version, producer, envelope, envelope_hash)
      VALUES (${badId}::uuid, 'study.session.completed', '2.0.0', 'kpss-progress-api', ${'{"bogus":true}'}::jsonb, 'x')
    `;
    const logger = makeLogger();
    const handled: unknown[] = [];
    const consumer = new LoggingSmokeConsumer(backboneInstance.sql, { logger, onHandled: (e) => handled.push(e) });
    const r = await consumer.consumeOnce();
    expect(r.rejected).toBe(1);
    expect(r.handled).toBe(0);
    expect(handled).toHaveLength(0);
    expect(logger.warn).toHaveBeenCalledWith("consumer_rejected_invalid_event", expect.objectContaining({ eventId: badId }));
    const [receipt] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.consumer_receipts WHERE event_id = ${badId}::uuid`;
    expect(Number(receipt.c)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 36-40 — relay lag + pruning separation
// ---------------------------------------------------------------------------

describe("§M9.3 — relay lag + pruning", () => {
  it("(36,37) lag reports the pending count and the oldest unprocessed timestamp", async () => {
    const oldId = randomUUID();
    await dbInstance.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope, created_at)
      VALUES (${oldId}::uuid, 'study.session.completed', '2.0.0', 'study_session', ${randomUUID()}, ${'{}'}::jsonb, '2020-01-01T00:00:00Z')
    `;
    await dbInstance.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope, created_at)
      VALUES (${randomUUID()}::uuid, 'study.session.completed', '2.0.0', 'study_session', ${randomUUID()}, ${'{}'}::jsonb, '2020-06-01T00:00:00Z')
    `;
    const lag = await getOutboxLag(dbInstance.sql);
    expect(lag.pendingCount).toBe(2);
    expect(lag.oldestUnprocessedAt).toBe("2020-01-01T00:00:00.000Z");
    expect(lag.oldestAgeSeconds ?? 0).toBeGreaterThan(0);
  });

  it("(38) the relay itself never prunes / deletes source rows", async () => {
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    });
    await relayDrainOnce(dbInstance.sql, realBackbone);
    const [row] = await dbInstance.sql`SELECT processed_at FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    expect(row).toBeDefined(); // still present, just marked processed
    expect(row.processed_at).not.toBeNull();
  });

  it("(39,40) prune deletes ONLY processed rows older than the cutoff; unprocessed rows are untouchable", async () => {
    // one processed + old, one processed + recent, one unprocessed + old
    const oldProcessed = randomUUID();
    const recentProcessed = randomUUID();
    const oldUnprocessed = randomUUID();
    await dbInstance.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope, created_at, processed_at)
      VALUES
        (${oldProcessed}::uuid, 't', '2.0.0', 'a', 'x', ${'{}'}::jsonb, '2020-01-01Z', '2020-01-01T01:00:00Z'),
        (${recentProcessed}::uuid, 't', '2.0.0', 'a', 'x', ${'{}'}::jsonb, now(), now()),
        (${oldUnprocessed}::uuid, 't', '2.0.0', 'a', 'x', ${'{}'}::jsonb, '2020-01-01Z', NULL)
    `;
    const deleted = await pruneProcessedOutbox(dbInstance.sql, { before: new Date("2021-01-01T00:00:00Z"), limit: 100 });
    expect(deleted).toBe(1);
    const remaining = (await dbInstance.sql`SELECT event_id FROM domain_outbox`).map((r) => String(r.event_id));
    expect(remaining).toContain(recentProcessed);
    expect(remaining).toContain(oldUnprocessed); // never pruned
    expect(remaining).not.toContain(oldProcessed);

    await expect(pruneProcessedOutbox(dbInstance.sql, { before: new Date("nope"), limit: 5 })).rejects.toThrow();
    // @ts-expect-error — limit is required
    await expect(pruneProcessedOutbox(dbInstance.sql, { before: new Date() })).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// 41-42 + config — fences
// ---------------------------------------------------------------------------

describe("§M9.3 — fences + config", () => {
  it("(41) the Progress outbox path never writes the historical Core domain_outbox / imports src/application/outbox.ts", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const IMPORTS_CORE_OUTBOX = /\bfrom\s+["'][^"']*application\/outbox["']/;
    const dir = new URL("../events/", import.meta.url);
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".ts")) continue;
      const src = readFileSync(new URL(f, dir), "utf8");
      expect(src, f).not.toMatch(IMPORTS_CORE_OUTBOX);
      expect(src, f).not.toMatch(/\bdrizzle-orm\b/); // Core outbox is drizzle; the Progress path is raw postgres.js
    }
    const repoSrc = readFileSync(new URL("../adapters/postgres-progress-repository.ts", import.meta.url), "utf8");
    expect(repoSrc).not.toMatch(IMPORTS_CORE_OUTBOX);
  });

  it("(42) Progress emits v2 only — never version 1.x, never validates against v1", async () => {
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    });
    const [row] = await dbInstance.sql`SELECT contract_version, envelope FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    const env = typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope;
    expect(String(row.contract_version)).toMatch(/^2\./);
    expect(env.version).toMatch(/^2\./);
    expect(env.version).not.toMatch(/^1\./);
  });

  it("relay config fails closed without EVENT_BACKBONE_DATABASE_URL and rejects a shared DB", () => {
    expect(() => resolveRelayConfig("postgresql://u:p@127.0.0.1:5435/kpss_progress_db", {})).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
    expect(() =>
      resolveRelayConfig("postgresql://u:p@127.0.0.1:5435/kpss_progress_db", {
        EVENT_BACKBONE_DATABASE_URL: "postgresql://u:p@127.0.0.1:5435/kpss_progress_db",
      }),
    ).toThrow(/DISTINCT/);
    const ok = resolveRelayConfig("postgresql://u:p@127.0.0.1:5435/kpss_progress_db", {
      EVENT_BACKBONE_DATABASE_URL: "postgresql://u:p@127.0.0.1:5435/kpss_event_backbone_db",
    });
    expect(ok.eventBackboneDatabaseUrl).toContain("kpss_event_backbone_db");
  });

  it("sanitizeOutboxError strips db urls / bearer tokens / jwt and bounds length", () => {
    const dirty = `fail postgresql://user:pw@h:5432/db Authorization: Bearer eyJhbGc.eyJzdWI.sig ${"x".repeat(900)}`;
    const clean = sanitizeOutboxError(dirty);
    expect(clean).not.toMatch(/postgresql:\/\//);
    expect(clean).not.toMatch(/eyJhbGc\.eyJzdWI\.sig/);
    expect(clean.length).toBeLessThanOrEqual(500);
  });

  it("(53,54) the continuous relay runner drains then idles then stops gracefully on abort", async () => {
    await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    });
    const controller = new AbortController();
    const batches: number[] = [];
    const loop = runRelayLoop(dbInstance.sql, realBackbone, {
      signal: controller.signal,
      idleSleepMs: 20,
      onBatch: (r) => {
        batches.push(r.claimed);
        if (batches.filter((c) => c === 0).length >= 2) controller.abort(); // stop after it has idled twice
      },
    });
    const summary = await loop;
    expect(summary.published).toBe(1);
    expect(batches[0]).toBe(1); // first batch drained the seeded event
    expect(controller.signal.aborted).toBe(true);

    // the smoke consumer loop shares the same abort discipline
    const cc = new AbortController();
    const consumer = new LoggingSmokeConsumer(backboneInstance.sql, { logger: { info: vi.fn(), warn: vi.fn() } });
    const cLoop = runConsumerLoop(consumer, { signal: cc.signal, idleSleepMs: 20 });
    setTimeout(() => cc.abort(), 60);
    const cTotals = await cLoop;
    expect(cTotals.handled).toBe(1);
  });
});
