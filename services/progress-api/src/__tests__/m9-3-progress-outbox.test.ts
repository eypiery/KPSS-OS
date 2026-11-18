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
import { readFileSync } from "node:fs";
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
import {
  PublishAbortedError,
  type EventBackbone,
  type EventBackbonePublishOptions,
  type PublishResult,
} from "../events/event-backbone.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import {
  claimOutboxBatch,
  markOutboxProcessed,
  getOutboxLag,
  pruneProcessedOutbox,
} from "../events/progress-outbox-store.js";
import {
  RELAY_SOURCE_SQL,
  SourceQueryAbortedError,
  clampSourceStatementTimeoutMs,
  clampSourceLockTimeoutMs,
} from "../events/source-query.js";
import { LoggingSmokeConsumer, runConsumerLoop } from "../events/logging-consumer.js";
import { materializeStudySessionCompletedV2 } from "../events/materialize-study-session-completed.js";
import { createRootStudySessionEventContext } from "../events/event-write-context.js";
import { sanitizeOutboxError } from "../events/sanitize-error.js";
import { resolveRelayConfig, resolveBackboneUrl, resolveSourceSqlSafety } from "../events/relay-config.js";
import { runRelayLoop } from "../events/relay-runner.js";
import { checkProgressSourceRow } from "../events/progress-source-contract.js";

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
  async publish(event: EnrichedEventEnvelope<unknown>, options?: EventBackbonePublishOptions): Promise<PublishResult> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error("simulated backbone publish failure at postgresql://user:secret@host/db bearer abc.def.ghi");
    }
    const r = await this.inner.publish(event, options);
    this.published.push(event);
    return r;
  }
}

/** A backbone that never resolves — it only settles when `options.signal` aborts. */
class HangingBackbone implements EventBackbone {
  started = 0;
  publish(_event: EnrichedEventEnvelope<unknown>, options?: EventBackbonePublishOptions): Promise<PublishResult> {
    this.started += 1;
    return new Promise((_resolve, reject) => {
      const s = options?.signal;
      const bail = () => reject(new PublishAbortedError("hanging publish aborted"));
      if (s?.aborted) return bail();
      s?.addEventListener("abort", bail, { once: true });
    });
  }
}

/**
 * FINDING-M93-01 adversary — publishes every event through a real backbone,
 * EXCEPT the `hangCall`-th publish (1-based), which hangs until its signal
 * aborts. Records the eventId of every call it actually received so a test can
 * prove the batch suffix was never handed to the transport.
 */
class HangOnNthBackbone implements EventBackbone {
  readonly calls: string[] = [];
  constructor(
    private readonly inner: EventBackbone,
    private readonly hangCall: number,
  ) {}
  publish(event: EnrichedEventEnvelope<unknown>, options?: EventBackbonePublishOptions): Promise<PublishResult> {
    this.calls.push(event.eventId);
    if (this.calls.length === this.hangCall) {
      return new Promise((_resolve, reject) => {
        const s = options?.signal;
        const bail = () => reject(new PublishAbortedError("hang-on-nth publish aborted"));
        if (s?.aborted) return bail();
        s?.addEventListener("abort", bail, { once: true });
      });
    }
    return this.inner.publish(event, options);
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
  // W4-A — since W4-A a create ALSO writes a `study.session.changed` v1 outbox row. These
  // M9.3 tests pin the relay / transport / consumer mechanics of the accepted
  // `study.session.completed` v2 pipeline, ONE occurrence row per create, so their
  // producer isolates that occurrence event. The changed event, its relay path and the
  // fence are pinned in `study-session-source-contract.test.ts`. W7-P: a create also writes a
  // `study.session.state.changed` v1 Learning fact (`learner_learning_facts` stream); it is isolated the same way
  // (pinned in `learning-fact-producer.test.ts`).
  const createWithChangedEventIsolated = repos.studySessions.createStudySession.bind(repos.studySessions);
  repos.studySessions.createStudySession = async (...args) => {
    const res = await createWithChangedEventIsolated(...args);
    await dbInstance.sql`DELETE FROM domain_outbox WHERE event_type = 'study.session.changed' OR aggregate_type = 'learner_learning_facts'`;
    return res;
  };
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

    // R3 — a system/direct root uses a freshly minted LineageId, NEVER the aggregate id.
    const rootCtx = createRootStudySessionEventContext();
    const sid = "00000000-0000-4000-8000-0000000000aa";
    const noHttp = materializeStudySessionCompletedV2(facts({ studySessionId: sid }), rootCtx);
    expect(noHttp.correlationId).toBe(rootCtx.correlationId);
    expect(noHttp.correlationId).not.toBe(sid); // NOT the aggregate id
    expect(noHttp.correlationId).not.toBe(noHttp.aggregateId);
    expect(/^[A-Za-z0-9_-]{1,64}$/.test(noHttp.correlationId)).toBe(true); // strict LineageId
    expect(noHttp.causationId).toBe(null);
    expect(noHttp.traceId).toBe(noHttp.correlationId); // one root operation, not two identifiers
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

// ===========================================================================
// AUDIT REMEDIATION — R1 runnable consumer / R2 bounded publish / R3 root
// lineage / R4 Progress source-authority fence.
// ===========================================================================

describe("§M9.3 R1 — runnable logging/smoke consumer worker", () => {
  const pkg = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  ) as { scripts: Record<string, string> };
  const consumerSrc = readFileSync(new URL("../consumer-index.ts", import.meta.url), "utf8");

  it("R1a — dedicated consumer entrypoint + package scripts exist", () => {
    expect(consumerSrc).toMatch(/runConsumerLoop\(/);
    expect(consumerSrc).toMatch(/LoggingSmokeConsumer/);
    expect(pkg.scripts.consumer).toMatch(/consumer-index\.ts/);
    expect(pkg.scripts["consumer:start"]).toMatch(/dist\/consumer-index\.js/);
  });

  it("R1b — consumer worker fails closed without EVENT_BACKBONE_DATABASE_URL (zero fallback)", () => {
    expect(() => resolveBackboneUrl({})).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
    expect(() => resolveBackboneUrl({ PROGRESS_DATABASE_URL: "postgresql://x/y", DATABASE_URL: "postgresql://x/z" })).toThrow();
    expect(resolveBackboneUrl({ EVENT_BACKBONE_DATABASE_URL: "postgresql://u@h/kpss_event_backbone_db" })).toContain("event_backbone");
  });

  it("R1c — consumer worker connects to the backbone DB only (never the Progress business DB)", () => {
    expect(consumerSrc).not.toMatch(/PROGRESS_DATABASE_URL/);
    expect(consumerSrc).not.toMatch(/TEST_PROGRESS_DATABASE_URL/);
    expect(consumerSrc).not.toMatch(/createProgressDbClient|postgres-progress-repository|runProgressMigrations/);
    expect(consumerSrc).toMatch(/resolveBackboneUrl\(\)/);
    // relay and consumer are separate authorities / processes
    expect(consumerSrc).not.toMatch(/relayDrainOnce|runRelayLoop|PostgresEventBackbone/);
  });

  it("R1d — SIGTERM/SIGINT wired for graceful shutdown", () => {
    expect(consumerSrc).toMatch(/process\.on\("SIGTERM"/);
    expect(consumerSrc).toMatch(/process\.on\("SIGINT"/);
    expect(consumerSrc).toMatch(/AbortController/);
  });
});

describe("§M9.3 R2 — bounded / abortable backbone publish", () => {
  async function seedOne(): Promise<string> {
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    });
    const [row] = await dbInstance.sql`SELECT event_id FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    return String(row.event_id);
  }

  it("R2a — EventBackbone.publish rejects when its signal aborts (contract is abort-aware)", async () => {
    const hb = new HangingBackbone();
    const ctl = new AbortController();
    const p = hb.publish({} as EnrichedEventEnvelope<unknown>, { signal: ctl.signal });
    setTimeout(() => ctl.abort(), 20);
    await expect(p).rejects.toBeInstanceOf(PublishAbortedError);
  });

  it("R2b — publish TIMEOUT (no external shutdown) terminates the source tx; row stays retryable, attempt++ once", async () => {
    const eventId = await seedOne();
    const r = await relayDrainOnce(dbInstance.sql, new HangingBackbone(), { publishTimeoutMs: 150 });
    expect(r.timedOut).toBe(1);
    expect(r.failed).toBe(1);
    expect(r.published).toBe(0);
    expect(r.aborted).toBe(false);
    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull();
    expect(Number(row.attempt_count)).toBe(1);
    expect(String(row.last_error)).toMatch(/timeout|cancelled/i);
  });

  it("R2c — worker ABORT during an in-flight publish exits the source tx; the row is left pristine + claimable", async () => {
    const eventId = await seedOne();
    const ctl = new AbortController();
    const drain = relayDrainOnce(dbInstance.sql, new HangingBackbone(), { signal: ctl.signal, publishTimeoutMs: 60_000 });
    setTimeout(() => ctl.abort(), 40);
    const r = await Promise.race([drain, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("drain did not exit within 3s")), 3000))]);
    expect((r as { aborted: boolean }).aborted).toBe(true);
    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull();
    expect(Number(row.attempt_count)).toBe(0); // an abort is not a failure — row is pristine
    // and a fresh drain can claim it
    const again = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(again.published).toBe(1);
  });

  it("R2d — runRelayLoop shutdown while a publish hangs completes within a bounded window", async () => {
    await seedOne();
    const ctl = new AbortController();
    const loop = runRelayLoop(dbInstance.sql, new HangingBackbone(), {
      signal: ctl.signal, publishTimeoutMs: 60_000, idleSleepMs: 20, failureSleepMs: 20,
    });
    setTimeout(() => ctl.abort(), 50);
    const summary = await Promise.race([
      loop,
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("relay loop did not stop within 3s")), 3000)),
    ]);
    expect((summary as { batches: number }).batches).toBeGreaterThanOrEqual(0);
    expect(ctl.signal.aborted).toBe(true);
  });

  it("R2e — REAL Postgres query cancellation: a blocked backbone INSERT is truly interrupted on timeout", async () => {
    if (backboneInstance.engine !== "live-pg") {
      console.warn("[m9.3 R2] real Postgres publish-cancellation proof requires EVENT_BACKBONE_DATABASE_URL on a live PG; PGlite skipped (no cross-connection cancel).");
      return;
    }
    const eventId = await seedOne();
    await backboneInstance.sql.unsafe(`
      CREATE OR REPLACE FUNCTION _m93_hang_publish() RETURNS trigger AS $$
      BEGIN PERFORM pg_sleep(30); RETURN NEW; END; $$ LANGUAGE plpgsql;
    `);
    await backboneInstance.sql.unsafe(`
      CREATE TRIGGER _m93_hang_publish_trg BEFORE INSERT ON event_backbone.messages
      FOR EACH ROW EXECUTE FUNCTION _m93_hang_publish();
    `);
    try {
      const startedAt = Date.now();
      const r = await relayDrainOnce(dbInstance.sql, realBackbone, { publishTimeoutMs: 800 });
      const elapsed = Date.now() - startedAt;
      expect(r.timedOut).toBe(1);
      expect(elapsed).toBeLessThan(10_000); // the pg_sleep(30) was really cancelled
      const [row] = await dbInstance.sql`SELECT processed_at, attempt_count FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
      expect(row.processed_at).toBeNull();
      expect(Number(row.attempt_count)).toBe(1);

      // (R2 gate) — the outbox row's lock is released: a second connection claims it.
      const other = postgres(process.env.TEST_PROGRESS_DATABASE_URL!, { max: 1, prepare: false });
      try {
        const claimed = await other.begin(async (tx) => (await claimOutboxBatch(tx, 5)).map((x) => x.eventId));
        expect(claimed).toContain(eventId);
      } finally {
        await other.end({ timeout: 2 });
      }
    } finally {
      await backboneInstance.sql.unsafe(`DROP TRIGGER IF EXISTS _m93_hang_publish_trg ON event_backbone.messages`);
      await backboneInstance.sql.unsafe(`DROP FUNCTION IF EXISTS _m93_hang_publish()`);
    }

    // (R2 gate) — no wedged backend: a normal publish now succeeds on the same client.
    const r2 = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(r2.published).toBe(1);
  });
});

// ===========================================================================
// FINDING-M93-01 — publish-timeout BATCH BOUNDEDNESS
// A publish timeout is a downstream transport hang past the worker-safety bound.
// After recording that one row's failure the relay CUTS the batch: the Progress
// source transaction commits and every remaining claimed row lock releases at
// once. Sequential hung publishes can no longer hold locks for ~N × timeout.
// The cut is timeout-ONLY — source-authority / ordinary publish failures keep
// their per-row `continue`, and a worker abort keeps its own pristine-row exit.
// ===========================================================================

describe("§M9.3 FINDING-M93-01 — publish-timeout batch boundedness", () => {
  /** RELAY_PUBLISH_TIMEOUT.MIN_MS — the shortest bound the clamp allows. */
  const TIMEOUT_MS = 1000;

  async function seedN(n: number): Promise<string[]> {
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

  it("(M93-01 t1) an all-hung batch is CUT after the FIRST timeout — duration ≈ one window, not N×", async () => {
    const ids = await seedN(3);
    const hb = new HangingBackbone();

    const startedAt = Date.now();
    const r = await relayDrainOnce(dbInstance.sql, hb, { batchSize: 3, publishTimeoutMs: TIMEOUT_MS });
    const elapsed = Date.now() - startedAt;

    expect(r.claimed).toBe(3);
    expect(r.published).toBe(0);
    expect(r.failed).toBe(1);
    expect(r.timedOut).toBe(1);
    expect(r.failedEventIds).toHaveLength(1);
    expect(ids).toContain(r.failedEventIds[0]);
    expect(hb.started).toBe(1); // only the first row was ever handed to the backbone

    // OLD behaviour: 3 × 1000ms ≈ 3000ms+ of held row locks. NEW: one window.
    // Generous CI-safe bound — not a fragile millisecond equality.
    expect(elapsed).toBeLessThan(2.5 * TIMEOUT_MS);
  });

  it("(M93-01 t2) the two claimed-but-unattempted rows keep completely pristine state", async () => {
    await seedN(3);
    await relayDrainOnce(dbInstance.sql, new HangingBackbone(), { batchSize: 3, publishTimeoutMs: TIMEOUT_MS });

    const rows = await dbInstance.sql`
      SELECT event_id, processed_at, attempt_count, last_error
      FROM domain_outbox ORDER BY created_at, event_id
    `;
    expect(rows).toHaveLength(3);

    // row 0 — the timed-out row: failure accounting committed, still retryable.
    expect(rows[0].processed_at).toBeNull();
    expect(Number(rows[0].attempt_count)).toBe(1);
    expect(String(rows[0].last_error)).toMatch(/timeout|worker-safety|cancelled/i);

    // rows 1,2 — claimed by the batch, never attempted: NO state mutation at all.
    for (const row of [rows[1], rows[2]]) {
      expect(row.processed_at).toBeNull();
      expect(Number(row.attempt_count)).toBe(0);
      expect(row.last_error).toBeNull();
    }
  });

  it("(M93-01 t3) every remaining row lock releases immediately — real PG, second connection", async () => {
    const url = process.env.TEST_PROGRESS_DATABASE_URL;
    if (dbInstance.engine !== "live-pg" || !url) {
      console.warn(
        "[m9.3 FINDING-M93-01] lock-release proof needs TEST_PROGRESS_DATABASE_URL on a live PostgreSQL; PGlite skipped (single connection — cannot exercise cross-connection lock release).",
      );
      return;
    }
    const ids = await seedN(3);
    await relayDrainOnce(dbInstance.sql, new HangingBackbone(), { batchSize: 3, publishTimeoutMs: TIMEOUT_MS });

    // relayDrainOnce has returned → its Progress transaction committed → no row lock is held.
    const other = postgres(url, { max: 1, prepare: false });
    try {
      const claimed = await other.begin(async (tx) => (await claimOutboxBatch(tx, 10)).map((x) => x.eventId));
      // all three rows are processed_at NULL and unlocked — a fresh worker claims every one,
      // with no FOR UPDATE SKIP LOCKED row still held by the drained transaction.
      expect([...claimed].sort()).toEqual([...ids].sort());
    } finally {
      await other.end({ timeout: 2 });
    }
  });

  it("(M93-01 t4) successful PREFIX commits, timeout row commits, SUFFIX never attempted, next pass recovers", async () => {
    const ids = await seedN(3);
    const backbone = new HangOnNthBackbone(realBackbone, 2); // A publishes, B hangs, C would-publish

    const r = await relayDrainOnce(dbInstance.sql, backbone, { batchSize: 3, publishTimeoutMs: TIMEOUT_MS });
    expect(r.claimed).toBe(3);
    expect(r.published).toBe(1);
    expect(r.timedOut).toBe(1);
    expect(r.failed).toBe(1);
    expect(backbone.calls).toHaveLength(2); // C was NEVER handed to the backbone

    // claim order == publish order == ORDER BY created_at, event_id
    const rows = await dbInstance.sql`
      SELECT event_id, processed_at, attempt_count
      FROM domain_outbox ORDER BY created_at, event_id
    `;
    expect(rows[0].processed_at).not.toBeNull();          // A — successful prefix committed
    expect(Number(rows[0].attempt_count)).toBe(0);
    expect(rows[1].processed_at).toBeNull();              // B — timeout failure committed
    expect(Number(rows[1].attempt_count)).toBe(1);
    expect(rows[2].processed_at).toBeNull();              // C — suffix untouched
    expect(Number(rows[2].attempt_count)).toBe(0);

    expect(backbone.calls[0]).toBe(String(rows[0].event_id));
    expect(backbone.calls[1]).toBe(String(rows[1].event_id));
    expect([...ids].sort()).toEqual([rows[0].event_id, rows[1].event_id, rows[2].event_id].map(String).sort());

    // a fresh healthy pass recovers B and C under their ORIGINAL persisted eventIds
    // (at-least-once — ALREADY_PRESENT is acceptable, no exactly-once claim).
    const bId = String(rows[1].event_id);
    const cId = String(rows[2].event_id);
    const r2 = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(r2.published + r2.alreadyPresent).toBe(2);
    const doneIds = (await dbInstance.sql`SELECT event_id FROM domain_outbox WHERE processed_at IS NOT NULL`)
      .map((x) => String(x.event_id));
    expect(doneIds).toEqual(expect.arrayContaining([bId, cId]));
    const [bMsg] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages WHERE event_id = ${bId}::uuid`;
    expect(Number(bMsg.c)).toBe(1);
  });

  it("(M93-01 t5) nonregression — a FAST ordinary publish failure still CONTINUES the batch", async () => {
    await seedN(3);
    const prog = new ProgrammableBackbone(realBackbone);
    prog.failNext = 1; // the first publish throws a plain Error immediately — NOT a timeout

    const r = await relayDrainOnce(dbInstance.sql, prog, { batchSize: 3, publishTimeoutMs: TIMEOUT_MS });
    expect(r.claimed).toBe(3);
    expect(r.failed).toBe(1);
    expect(r.timedOut).toBe(0);   // classified as an ordinary failure, not a timeout
    expect(r.published).toBe(2);  // the batch was NOT cut — rows 2 and 3 still published
  });
});

// ===========================================================================
// FINDING-M93-02 — SOURCE-SIDE TRANSACTION BOUNDEDNESS
// (independent Codex GPT-5.6 Sol High adversarial audit)
// While the relay holds `FOR UPDATE SKIP LOCKED` row locks, EVERY blocking
// source operation — the claim, the processed / failed marks, and DEFERRED
// work drained before COMMIT — must have a finite mechanical bound and be
// interruptible by a worker shutdown. Two complementary protections:
//   1. transaction-local `statement_timeout` + `lock_timeout` (server-side
//      deadline, fires even if the app signal is lost);
//   2. real `PendingQuery.cancel()` on the worker shutdown signal.
// The publish-timeout signal is NEVER reused for source marks (R7).
// ===========================================================================

describe("§M9.3 FINDING-M93-02 — source transaction boundedness (config)", () => {
  it("(M93-02 config) source-SQL safety clamps reject NaN / Infinity / negative and bound the range", () => {
    // NaN / Infinity / ≤0 → finite default
    for (const bad of [undefined, Number.NaN, Number.POSITIVE_INFINITY, -1, 0, Number.NEGATIVE_INFINITY]) {
      expect(clampSourceStatementTimeoutMs(bad)).toBe(RELAY_SOURCE_SQL.STATEMENT_TIMEOUT.DEFAULT_MS);
      expect(clampSourceLockTimeoutMs(bad)).toBe(RELAY_SOURCE_SQL.LOCK_TIMEOUT.DEFAULT_MS);
    }
    // in range → preserved (truncated); out of range → clamped to min / max
    expect(clampSourceStatementTimeoutMs(1000)).toBe(1000);
    expect(clampSourceStatementTimeoutMs(10)).toBe(RELAY_SOURCE_SQL.STATEMENT_TIMEOUT.MIN_MS);
    expect(clampSourceStatementTimeoutMs(999_999)).toBe(RELAY_SOURCE_SQL.STATEMENT_TIMEOUT.MAX_MS);
    expect(clampSourceLockTimeoutMs(800)).toBe(800);
    expect(clampSourceLockTimeoutMs(1)).toBe(RELAY_SOURCE_SQL.LOCK_TIMEOUT.MIN_MS);
    expect(clampSourceLockTimeoutMs(999_999)).toBe(RELAY_SOURCE_SQL.LOCK_TIMEOUT.MAX_MS);

    // both bounds are finite
    for (const b of [RELAY_SOURCE_SQL.STATEMENT_TIMEOUT, RELAY_SOURCE_SQL.LOCK_TIMEOUT]) {
      expect(Number.isFinite(b.DEFAULT_MS) && Number.isFinite(b.MIN_MS) && Number.isFinite(b.MAX_MS)).toBe(true);
    }
  });

  it("(M93-02 config) resolveSourceSqlSafety reads env, never falls back to a business SLA", () => {
    const d = resolveSourceSqlSafety({});
    expect(d.sourceStatementTimeoutMs).toBe(RELAY_SOURCE_SQL.STATEMENT_TIMEOUT.DEFAULT_MS);
    expect(d.sourceLockTimeoutMs).toBe(RELAY_SOURCE_SQL.LOCK_TIMEOUT.DEFAULT_MS);

    const set = resolveSourceSqlSafety({
      RELAY_SOURCE_STATEMENT_TIMEOUT_MS: "1200",
      RELAY_SOURCE_LOCK_TIMEOUT_MS: "900",
    });
    expect(set.sourceStatementTimeoutMs).toBe(1200);
    expect(set.sourceLockTimeoutMs).toBe(900);

    const junk = resolveSourceSqlSafety({
      RELAY_SOURCE_STATEMENT_TIMEOUT_MS: "not-a-number",
      RELAY_SOURCE_LOCK_TIMEOUT_MS: "   ",
    });
    expect(junk.sourceStatementTimeoutMs).toBe(RELAY_SOURCE_SQL.STATEMENT_TIMEOUT.DEFAULT_MS);
    expect(junk.sourceLockTimeoutMs).toBe(RELAY_SOURCE_SQL.LOCK_TIMEOUT.DEFAULT_MS);
  });
});

describe("§M9.3 FINDING-M93-02 — source transaction boundedness (real PostgreSQL)", () => {
  const PROGRESS_URL = process.env.TEST_PROGRESS_DATABASE_URL;
  const LIVE = () => dbInstance.engine === "live-pg" && !!PROGRESS_URL;
  const SHORT_MS = 1000; // a short, allowed source-SQL safety window for the audit

  function skipUnlessLive(): boolean {
    if (LIVE()) return false;
    console.warn(
      "[m9.3 FINDING-M93-02] source statement/lock/COMMIT boundedness + real cancellation require TEST_PROGRESS_DATABASE_URL on a live PostgreSQL 17; PGlite skipped (no cross-connection cancel / enforced timeouts).",
    );
    return true;
  }

  async function seedOne(): Promise<string> {
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    });
    const [row] = await dbInstance.sql`SELECT event_id FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    return String(row.event_id);
  }

  /** Install a BEFORE UPDATE row trigger on `domain_outbox` that hangs when the named column advances. */
  async function installUpdateBlocker(on: "processed" | "failed"): Promise<void> {
    const cond =
      on === "processed"
        ? "NEW.processed_at IS NOT NULL AND OLD.processed_at IS NULL"
        : "NEW.attempt_count > OLD.attempt_count";
    await dbInstance.sql.unsafe(`
      CREATE OR REPLACE FUNCTION _m93_block_src() RETURNS trigger AS $$
      BEGIN IF ${cond} THEN PERFORM pg_sleep(30); END IF; RETURN NEW; END; $$ LANGUAGE plpgsql;
    `);
    await dbInstance.sql.unsafe(`
      CREATE TRIGGER _m93_block_src_trg BEFORE UPDATE ON domain_outbox
      FOR EACH ROW EXECUTE FUNCTION _m93_block_src();
    `);
  }

  /** Install a DEFERRABLE INITIALLY DEFERRED constraint trigger that hangs at SET CONSTRAINTS / COMMIT. */
  async function installDeferredCommitBlocker(): Promise<void> {
    await dbInstance.sql.unsafe(`
      CREATE OR REPLACE FUNCTION _m93_defer_commit() RETURNS trigger AS $$
      BEGIN PERFORM pg_sleep(30); RETURN NULL; END; $$ LANGUAGE plpgsql;
    `);
    await dbInstance.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER _m93_defer_commit_trg
      AFTER UPDATE ON domain_outbox
      DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION _m93_defer_commit();
    `);
  }

  async function dropBlockers(): Promise<void> {
    await dbInstance.sql.unsafe(`DROP TRIGGER IF EXISTS _m93_block_src_trg ON domain_outbox`);
    await dbInstance.sql.unsafe(`DROP TRIGGER IF EXISTS _m93_defer_commit_trg ON domain_outbox`);
    await dbInstance.sql.unsafe(`DROP FUNCTION IF EXISTS _m93_block_src()`);
    await dbInstance.sql.unsafe(`DROP FUNCTION IF EXISTS _m93_defer_commit()`);
  }

  /** Hold a table lock on `domain_outbox` from a SEPARATE connection while `fn` runs. Always released. */
  async function withTableLock(mode: string, fn: () => Promise<void>): Promise<void> {
    const blocker = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    let release: () => void = () => {};
    const held = blocker
      .begin(async (tx) => {
        // self-heal: a transaction-local `idle_in_transaction_session_timeout` on
        // this BLOCKER connection (a test fixture, NOT the relay source tx)
        // guarantees the lock is never held forever if the test process is killed.
        await tx`SELECT set_config('idle_in_transaction_session_timeout', '15000', true),
                        set_config('statement_timeout', '20000', true)`;
        await tx.unsafe(`LOCK TABLE domain_outbox IN ${mode} MODE`);
        await new Promise<void>((r) => {
          release = r;
        });
      })
      .catch(() => {});
    await new Promise((r) => setTimeout(r, 150)); // let the LOCK land
    try {
      await fn();
    } finally {
      release();
      await held;
      await blocker.end({ timeout: 2 });
    }
  }

  afterEach(async () => {
    if (LIVE()) await dropBlockers();
  });

  it("(M93-02 t1) blocked CLAIM + worker abort → real cancellation, prompt exit, tx rolled back", async () => {
    if (skipUnlessLive()) return;
    await seedOne();
    await withTableLock("ACCESS EXCLUSIVE", async () => {
      const ctl = new AbortController();
      const startedAt = Date.now();
      setTimeout(() => ctl.abort(), 100);
      const r = await relayDrainOnce(dbInstance.sql, realBackbone, {
        signal: ctl.signal,
        sourceStatementTimeoutMs: 30_000,
        sourceLockTimeoutMs: 30_000,
      });
      const elapsed = Date.now() - startedAt;
      expect(r.aborted).toBe(true);
      expect(r.published).toBe(0);
      expect(elapsed).toBeLessThan(5_000); // cancelled ~100ms + cancel latency — NOT waiting on the lock
    });
    // backbone never touched, row still claimable, and a healthy pass now drains it
    const healthy = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(healthy.published).toBe(1);
  });

  it("(M93-02 t2) blocked CLAIM + source lock_timeout (no worker abort) → query fails, relay rejects, no publish", async () => {
    if (skipUnlessLive()) return;
    await seedOne();
    await withTableLock("ACCESS EXCLUSIVE", async () => {
      const startedAt = Date.now();
      await expect(
        relayDrainOnce(dbInstance.sql, realBackbone, {
          sourceStatementTimeoutMs: 30_000,
          sourceLockTimeoutMs: SHORT_MS,
        }),
      ).rejects.toThrow(/lock timeout|canceling statement/i);
      expect(Date.now() - startedAt).toBeLessThan(5_000);
    });
    const [msg] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages`;
    expect(Number(msg.c)).toBe(0); // claim never completed → nothing published
    const healthy = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(healthy.published).toBe(1);
  });

  it("(M93-02 t3) blocked MARK-PROCESSED + worker abort → real cancel, rollback, processed_at NULL, ALREADY_PRESENT recovery", async () => {
    if (skipUnlessLive()) return;
    const eventId = await seedOne();
    await installUpdateBlocker("processed");

    const ctl = new AbortController();
    const startedAt = Date.now();
    setTimeout(() => ctl.abort(), 100); // the exact Codex failure mode: abort ~100ms into a blocked mark
    const r = await relayDrainOnce(dbInstance.sql, realBackbone, {
      signal: ctl.signal,
      sourceStatementTimeoutMs: 30_000, // prove the ABORT (not the timeout) is what interrupts it
    });
    const elapsed = Date.now() - startedAt;
    expect(r.aborted).toBe(true);
    expect(elapsed).toBeLessThan(5_000); // NOT ~2.2s+ and NOT 30s

    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull();           // source tx rolled back
    expect(Number(row.attempt_count)).toBe(0);
    const [msg] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages WHERE event_id = ${eventId}::uuid`;
    expect(Number(msg.c)).toBe(1);                 // publish-before-mark: the backbone HAS it

    await dropBlockers();
    // another connection claims the row immediately, and a retry recovers via ALREADY_PRESENT (SAME eventId)
    const other = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const claimed = await other.begin(async (tx) => (await claimOutboxBatch(tx, 5)).map((x) => x.eventId));
      expect(claimed).toContain(eventId);
    } finally {
      await other.end({ timeout: 2 });
    }
    const recovery = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(recovery.alreadyPresent).toBe(1);
    expect(recovery.published).toBe(0);
    const [after] = await dbInstance.sql`SELECT processed_at FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(after.processed_at).not.toBeNull();
  });

  it("(M93-02 t4) blocked MARK-PROCESSED + source statement_timeout (NO worker abort) → ~1 window, rollback, dedup recovery", async () => {
    if (skipUnlessLive()) return;
    const eventId = await seedOne();
    await installUpdateBlocker("processed");

    const startedAt = Date.now();
    await expect(
      relayDrainOnce(dbInstance.sql, realBackbone, { sourceStatementTimeoutMs: SHORT_MS }),
    ).rejects.toThrow(/canceling statement due to statement timeout/i);
    const elapsed = Date.now() - startedAt;
    expect(elapsed).toBeGreaterThan(SHORT_MS * 0.5);
    expect(elapsed).toBeLessThan(SHORT_MS * 6); // ~one source statement window, NOT pg_sleep(30)

    const [row] = await dbInstance.sql`SELECT processed_at FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull(); // no false processed_at success
    const [msg] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages WHERE event_id = ${eventId}::uuid`;
    expect(Number(msg.c)).toBe(1);

    await dropBlockers();
    const recovery = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(recovery.alreadyPresent).toBe(1);
  });

  it("(M93-02 t5) blocked MARK-FAILED + worker abort → real cancel, rollback, attempt_count unchanged", async () => {
    if (skipUnlessLive()) return;
    const eventId = await seedOne();
    const prog = new ProgrammableBackbone(realBackbone);
    prog.failNext = 1; // ordinary fast publish failure → relay tries to write failure accounting
    await installUpdateBlocker("failed");

    const ctl = new AbortController();
    const startedAt = Date.now();
    setTimeout(() => ctl.abort(), 100);
    const r = await relayDrainOnce(dbInstance.sql, prog, { signal: ctl.signal, sourceStatementTimeoutMs: 30_000 });
    expect(r.aborted).toBe(true);
    expect(Date.now() - startedAt).toBeLessThan(5_000);

    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull();
    expect(Number(row.attempt_count)).toBe(0); // failure accounting itself rolled back — row stays retryable
  });

  it("(M93-02 t6) blocked MARK-FAILED + source statement_timeout → relay rejects ~1 window, no fake failure accounting", async () => {
    if (skipUnlessLive()) return;
    const eventId = await seedOne();
    const prog = new ProgrammableBackbone(realBackbone);
    prog.failNext = 1;
    await installUpdateBlocker("failed");

    const startedAt = Date.now();
    await expect(
      relayDrainOnce(dbInstance.sql, prog, { sourceStatementTimeoutMs: SHORT_MS }),
    ).rejects.toThrow(/statement timeout/i);
    expect(Date.now() - startedAt).toBeLessThan(SHORT_MS * 6);

    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull();
    expect(Number(row.attempt_count)).toBe(0); // R13 — correct: the failure UPDATE could not commit
    expect(row.last_error).toBeNull();
  });

  it("(M93-02 t7) DEFERRED COMMIT blocker + source statement_timeout → SET CONSTRAINTS drains it, bounded rollback", async () => {
    if (skipUnlessLive()) return;
    const eventId = await seedOne();
    await installDeferredCommitBlocker();

    const startedAt = Date.now();
    // publish + markProcessed succeed inside the tx; the deferred trigger only fires
    // at `SET CONSTRAINTS ALL IMMEDIATE` — which runs INSIDE the bounded region.
    await expect(
      relayDrainOnce(dbInstance.sql, realBackbone, { sourceStatementTimeoutMs: SHORT_MS }),
    ).rejects.toThrow(/statement timeout/i);
    const elapsed = Date.now() - startedAt;
    expect(elapsed).toBeLessThan(SHORT_MS * 8); // bounded — NOT the pg_sleep(30) COMMIT hang

    const [row] = await dbInstance.sql`SELECT processed_at FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull(); // COMMIT work rolled back — processed mark did NOT commit
    const [msg] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages WHERE event_id = ${eventId}::uuid`;
    expect(Number(msg.c)).toBe(1);

    await dropBlockers();
    const recovery = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(recovery.alreadyPresent).toBe(1);
  });

  it("(M93-02 t8) a source timeout releases EVERY claimed row lock to a second connection", async () => {
    if (skipUnlessLive()) return;
    const ids = [await seedOne(), await seedOne(), await seedOne()];
    await installUpdateBlocker("processed");

    // batch of 3: row 1 publishes then its mark blocks → source statement_timeout → whole tx rolls back
    await expect(
      relayDrainOnce(dbInstance.sql, realBackbone, { batchSize: 3, sourceStatementTimeoutMs: SHORT_MS }),
    ).rejects.toThrow(/statement timeout/i);

    await dropBlockers();
    // a fresh connection claims ALL three rows — no FOR UPDATE lock retained by the rolled-back tx
    const other = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const claimed = await other.begin(async (tx) => (await claimOutboxBatch(tx, 10)).map((x) => x.eventId));
      expect([...claimed].sort()).toEqual([...ids].sort());
    } finally {
      await other.end({ timeout: 2 });
    }
  });

  it("(M93-02 t9) the relay pool recovers after a cancelled source query — a later healthy pass drains cleanly", async () => {
    if (skipUnlessLive()) return;
    await seedOne();
    await installUpdateBlocker("processed");
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 100);
    const aborted = await relayDrainOnce(dbInstance.sql, realBackbone, { signal: ctl.signal, sourceStatementTimeoutMs: 30_000 });
    expect(aborted.aborted).toBe(true);
    await dropBlockers();

    // no orphan backend query left pinning any row; the SAME pool drains every
    // pending event (the first event was published-before-mark then rolled back
    // at the mark → it recovers via ALREADY_PRESENT, the two fresh ones publish).
    await seedOne();
    await seedOne();
    const healthy = await relayDrainOnce(dbInstance.sql, realBackbone, { batchSize: 10 });
    expect(healthy.published + healthy.alreadyPresent).toBe(3);
    const lag = await getOutboxLag(dbInstance.sql);
    expect(lag.pendingCount).toBe(0);
  });

  it("(M93-02 t10) R7 nonregression — a PUBLISH timeout still commits its failure accounting under the source limits", async () => {
    // runs on PGlite too: the publish-timeout signal must NOT leak into markOutboxFailed.
    const eventId = await seedOne();
    const r = await relayDrainOnce(dbInstance.sql, new HangingBackbone(), {
      publishTimeoutMs: 1000,
      sourceStatementTimeoutMs: 5000,
    });
    expect(r.timedOut).toBe(1);
    expect(r.failed).toBe(1);
    expect(r.aborted).toBe(false);

    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(row.processed_at).toBeNull();
    expect(Number(row.attempt_count)).toBe(1);      // failure accounting COMMITTED — the worker signal never fired
    expect(String(row.last_error)).toMatch(/timeout|worker-safety|cancelled/i);
  });

  it("(M93-02 t11) SourceQueryAbortedError is the shutdown class — not thrown for a plain source failure", () => {
    const e = new SourceQueryAbortedError("x");
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("SOURCE_QUERY_ABORTED");
    expect(e.name).toBe("SourceQueryAbortedError");
  });
});

describe("§M9.3 R3 — root-operation lineage (no aggregateId fallback)", () => {
  it("R3a — HTTP-style ingress correlationId is preserved byte-for-byte", async () => {
    const res = await repos.studySessions.createStudySession(
      randomUUID(),
      { subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0 },
      { eventContext: { correlationId: "corr-http-Root_9", causationId: null, traceparent: null, tracestate: null } },
    );
    const [row] = await dbInstance.sql`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    const env = typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope;
    expect(env.correlationId).toBe("corr-http-Root_9");
    expect(env.traceId).toBe("corr-http-Root_9");
    expect(env.causationId).toBe(null);
  });

  it("R3b — a contextless/system create never uses aggregateId as correlationId — a real root LineageId is minted", async () => {
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0,
    });
    const [row] = await dbInstance.sql`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    const env = typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope;
    expect(env.correlationId).not.toBe(env.aggregateId);
    expect(env.correlationId).not.toBe(env.payload.studySessionId);
    expect(/^[A-Za-z0-9_-]{1,64}$/.test(env.correlationId)).toBe(true);
    expect(env.causationId).toBe(null); // genuine root
    expect(env).not.toHaveProperty("traceparent");
  });

  it("R3c — materializer requires an explicit context and never infers lineage from the aggregate id", () => {
    const rootA = createRootStudySessionEventContext();
    const rootB = createRootStudySessionEventContext();
    expect(rootA.correlationId).not.toBe(rootB.correlationId); // a fresh root each call
    expect(rootA.causationId).toBe(null);
    const ev = materializeStudySessionCompletedV2(facts({ studySessionId: "00000000-0000-4000-8000-00000000abcd" }), rootA);
    expect(ev.correlationId).toBe(rootA.correlationId);
    expect(ev.correlationId).not.toBe("00000000-0000-4000-8000-00000000abcd");
  });

  it("R3d — relay retry preserves the persisted correlationId unchanged", async () => {
    const res = await repos.studySessions.createStudySession(
      randomUUID(),
      { subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0 },
      { eventContext: { correlationId: "corr-stable-1", causationId: null, traceparent: null, tracestate: null } },
    );
    const [src] = await dbInstance.sql`SELECT event_id FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    await relayDrainOnce(dbInstance.sql, realBackbone);
    const [pub] = await backboneInstance.sql`SELECT envelope FROM event_backbone.messages WHERE event_id = ${String(src.event_id)}::uuid`;
    const env = typeof pub.envelope === "string" ? JSON.parse(pub.envelope) : pub.envelope;
    expect(env.correlationId).toBe("corr-stable-1");
  });
});

describe("§M9.3 R4 — Progress source-authority fence", () => {
  /** A real, valid v2 envelope to corrupt copies of. */
  function baseEnvelope(): Record<string, unknown> {
    return materializeStudySessionCompletedV2(facts(), {
      correlationId: "root_r4-1", causationId: null, traceparent: null, tracestate: null,
    }) as unknown as Record<string, unknown>;
  }
  /** The source-row columns that a correctly-persisted row would carry for `env`. */
  function rowFor(env: Record<string, unknown>, over: Partial<OutboxRowShape> = {}): OutboxRowShape {
    return {
      eventId: String(env.eventId),
      eventType: String(env.type),
      contractVersion: String(env.version),
      aggregateType: String(env.aggregateType),
      aggregateId: String(env.aggregateId),
      envelope: env,
      createdAt: "2026-09-08T00:00:00.000Z",
      attemptCount: 0,
      ...over,
    };
  }
  type OutboxRowShape = Parameters<typeof checkProgressSourceRow>[0];

  it("R4-pure — every unsupported / corrupt / mismatched row is rejected; a clean row passes", () => {
    const env = baseEnvelope();
    expect(checkProgressSourceRow(rowFor(env)).ok).toBe(true); // R4-valid

    const cases: Array<[string, OutboxRowShape, RegExp]> = [
      // (8) v1 / (9) v3 unsupported version
      ["v1", rowFor({ ...env, version: "1.0.0" }, { contractVersion: "1.0.0" }), /contract_version .*(1\.0\.0|v2 only)/i],
      ["v3", rowFor({ ...env, version: "3.0.0" }, { contractVersion: "3.0.0" }), /contract_version .*(3\.0\.0|v2 only)/i],
      // (10) unknown event type
      ["unknown-type", rowFor({ ...env, type: "study.session.other" }, { eventType: "study.session.other" }), /unsupported source event_type/i],
      // (11) wrong producer
      ["wrong-producer", rowFor({ ...env, producer: "kpss-core" }), /producer.*kpss-progress-api/i],
      // (12) wrong aggregateType (row + envelope agree)
      ["wrong-aggtype", rowFor({ ...env, aggregateType: "widget" }, { aggregateType: "widget" }), /aggregateType.*study_session/i],
      // (13) row event_type != envelope.type (row stays a registry-known type)
      ["row/env event_type", { ...rowFor(env), envelope: { ...env, type: "study.session.foo" } }, /event_type .* != envelope\.type/i],
      // (14) row contract_version != envelope.version
      ["row/env version", rowFor(env, { contractVersion: "2.9.9" }), /contract_version .* != envelope\.version/i],
      // (15) row aggregate_type != envelope.aggregateType
      ["row/env aggregate_type", rowFor(env, { aggregateType: "elsewhere" }), /aggregate_type .* != envelope\.aggregateType/i],
      // (16) row aggregate_id != envelope.aggregateId
      ["row/env aggregate_id", rowFor(env, { aggregateId: "ROW-DIFFERENT" }), /aggregate_id .* != envelope\.aggregateId/i],
      // (6/26) row event_id != envelope.eventId
      ["row/env event_id", rowFor(env, { eventId: randomUUID() }), /event_id .* != envelope\.eventId/i],
      // missing / non-object envelope
      ["null envelope", rowFor(env, { envelope: null }), /envelope is missing/i],
      // envelope that fails concrete v2 validation
      ["bad payload", rowFor({ ...env, payload: { studySessionId: randomUUID(), userId: randomUUID(), subjectId: "matematik", topicId: null } }), /failed concrete/i],
    ];
    for (const [name, row, re] of cases) {
      const r = checkProgressSourceRow(row);
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.reason, name).toMatch(re);
    }
  });

  it("R4-integration — a rejected source row: attempt_count++ exactly once, processed_at NULL, NOT published", async () => {
    const env = baseEnvelope();
    const id = randomUUID();
    await dbInstance.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
      VALUES (${id}::uuid, 'study.session.completed', '1.0.0', 'study_session', ${String(env.aggregateId)},
              ${JSON.stringify({ ...env, eventId: id, version: "1.0.0" })}::jsonb)
    `;
    const r = await relayDrainOnce(dbInstance.sql, realBackbone);
    expect(r.rejectedBySourceAuthority).toBe(1);
    expect(r.failed).toBe(1);
    expect(r.published).toBe(0);
    const [row] = await dbInstance.sql`SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${id}::uuid`;
    expect(row.processed_at).toBeNull();          // gate 32
    expect(Number(row.attempt_count)).toBe(1);     // gate 31 — exactly once
    expect(String(row.last_error)).toMatch(/source-authority/);
    const [msg] = await backboneInstance.sql`SELECT count(*)::int AS c FROM event_backbone.messages WHERE event_id = ${id}::uuid`;
    expect(Number(msg.c)).toBe(0);                 // backbone.publish never called — no fabricated conversion, no delete
    // still present for remediation
    const [still] = await dbInstance.sql`SELECT count(*)::int AS c FROM domain_outbox WHERE event_id = ${id}::uuid`;
    expect(Number(still.c)).toBe(1);
  });

  it("R4 — the fence is a registry (future contracts add to it; it is never loosened to generic-only)", async () => {
    const { SOURCE_CONTRACTS } = await import("../events/progress-source-contract.js");
    expect(SOURCE_CONTRACTS.map((c) => c.eventType)).toContain("study.session.completed");
    expect(SOURCE_CONTRACTS.length).toBeGreaterThanOrEqual(1);
  });

  it("R4 — backbone genericity is preserved: PostgresEventBackbone still accepts a non-study-session enriched event", async () => {
    // a synthetic but strictly-valid EnrichedEventEnvelope of a DIFFERENT type
    const other = {
      eventId: randomUUID(),
      type: "planner.week.rescheduled",
      version: "1.0.0",
      occurredAt: "2026-09-08T00:00:00.000Z",
      traceId: "root_generic-1",
      producer: "kpss-planner-api",
      payload: { ok: true },
      correlationId: "root_generic-1",
      causationId: null,
      aggregateType: "planner_week",
      aggregateId: randomUUID(),
    };
    const pr = await realBackbone.publish(other as never);
    expect(pr.outcome).toBe("PUBLISHED"); // the shared backbone is NOT a study-session-only broker
    await backboneInstance.sql`DELETE FROM event_backbone.messages WHERE event_id = ${other.eventId}::uuid`;
  });
});

describe("§M9.3 — end-to-end through the dedicated consumer path", () => {
  it("create → outbox → relay → backbone → LoggingSmokeConsumer (the consumer worker's core) → receipt → lag drops", async () => {
    const logger = { info: vi.fn(), warn: vi.fn() };
    const res = await repos.studySessions.createStudySession(randomUUID(), {
      subjectId: SUBJECT, topicId: TOPIC, questionCount: 4, correct: 2, wrong: 1, blank: 1,
    });
    const [srcRow] = await dbInstance.sql`SELECT event_id FROM domain_outbox WHERE aggregate_id = ${res.summary.id}`;
    const eventId = String(srcRow.event_id); // (2) outbox row

    const rr = await relayDrainOnce(dbInstance.sql, realBackbone); // (3) relay publishes
    expect(rr.published).toBe(1);
    const [msg] = await backboneInstance.sql`SELECT event_id FROM event_backbone.messages WHERE event_id = ${eventId}::uuid`;
    expect(String(msg.event_id)).toBe(eventId); // (4) backbone, SAME eventId

    const consumer = new LoggingSmokeConsumer(backboneInstance.sql, { logger }); // the consumer worker's core
    const cr = await consumer.consumeOnce();
    expect(cr.handled).toBe(1);
    const logMeta = logger.info.mock.calls.find((c: unknown[]) => c[0] === "event_consumed")![1] as Record<string, unknown>;
    expect(logMeta.eventId).toBe(eventId); // (5) safe log, SAME eventId
    expect(logMeta).not.toHaveProperty("payload");

    const [receipt] = await backboneInstance.sql`SELECT event_id FROM event_backbone.consumer_receipts WHERE event_id = ${eventId}::uuid`;
    expect(String(receipt.event_id)).toBe(eventId); // (6) receipt

    const [after] = await dbInstance.sql`SELECT processed_at FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
    expect(after.processed_at).not.toBeNull(); // (7) source processed_at set
    const lag = await getOutboxLag(dbInstance.sql);
    expect(lag.pendingCount).toBe(0); // (8) lag no longer counts it
  });
});
