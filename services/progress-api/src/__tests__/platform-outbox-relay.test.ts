/**
 * @fileoverview W7-T — the progress-api → `platform_event_backbone` relay on the embedded engine (WAVE7_EXECUTION_BRIEF
 * §2 T5, §3.6, §4 W7-T), plus the embedded F-JSONB guard (§7 L-5): the `domain_outbox` and Node backbone envelope
 * writers bind the envelope ONCE, so postgres.js typing stores a jsonb OBJECT.
 *
 * Late commits, the single-flight lock and the real postgres.js driver are proven on the live PG17 lane
 * (`platform-outbox-relay.live-pg.test.ts`); this file proves the logic: exact type filter, off by default, anti-join
 * delivery, idempotency, fail-closed conflicts / rejections, <= 500 rows per platform transaction, the narrowed prune,
 * the 8 192-byte bound and tolerant reads of legacy string-scalar envelopes.
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  REVIEW_ITEM_CHANGED_EVENT_TYPE,
  STUDY_SESSION_CHANGED_EVENT_TYPE,
  STUDY_SESSION_COMPLETED_EVENT_TYPE,
  type EnrichedEventEnvelope,
  type ProgressImportRequest,
} from "@kpss/contracts";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../domain/types.js";
import {
  PLATFORM_RELAY_EVENT_TYPES,
  PLATFORM_RELAY_STALL_AFTER_FAILURES,
  assertPlatformBackboneProvisioned,
  clampPlatformBatchSize,
  platformRelayDrainOnce,
  runPlatformRelayIfEnabled,
  runPlatformRelayLoop,
  type PlatformRelayDrainResult,
} from "../events/platform-outbox-relay.js";
import {
  PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES,
  PLATFORM_RELAY_MAX_ENVELOPE_BYTES,
  PlatformBackboneTransactionTooLargeError,
  PlatformEnvelopeRejectedError,
  preparePlatformEnvelope,
  publishPlatformTransaction,
} from "../events/platform-backbone-publisher.js";
import { pruneProcessedOutbox } from "../events/progress-outbox-store.js";
import { insertProgressOutboxEvent } from "../events/progress-outbox-writer.js";
import { PostgresEventBackbone } from "../events/postgres-event-backbone.js";
import { runEventBackboneMigrations } from "../events/backbone-migrate.js";

/** PostgresEventBackbone.ensureSchema() (Spring platform-foundation), verbatim. */
async function ensurePlatformBackboneSchema(sql: postgres.Sql): Promise<void> {
  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS platform_event_backbone (
      event_id           UUID PRIMARY KEY,
      event_type         TEXT NOT NULL,
      canonical_envelope TEXT NOT NULL,
      envelope           JSONB NOT NULL,
      published_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await sql.unsafe("ALTER TABLE platform_event_backbone ADD COLUMN IF NOT EXISTS append_xid xid8");
  await sql.unsafe("UPDATE platform_event_backbone SET append_xid = pg_current_xact_id() WHERE append_xid IS NULL");
  await sql.unsafe("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET DEFAULT pg_current_xact_id()");
  await sql.unsafe("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET NOT NULL");
}

let db: TestPostgresInstance;
let platform: TestPostgresInstance;
let repos: ProgressRepositories;

beforeAll(async () => {
  db = await createTestProgressDatabase();
  platform = await createTestProgressDatabase();
  await ensurePlatformBackboneSchema(platform.sql);
  repos = createPostgresProgressRepositories(db.sql);
});

afterAll(async () => {
  await db?.close();
  await platform?.close();
});

const learner = (): string => randomUUID();

/** Drains until a pass selects nothing; returns every pass result. */
async function drainAll(batchSize?: number): Promise<PlatformRelayDrainResult[]> {
  const passes: PlatformRelayDrainResult[] = [];
  for (let i = 0; i < 100; i++) {
    const r = await platformRelayDrainOnce(db.sql, platform.sql, { batchSize });
    passes.push(r);
    if (r.selected === 0 || r.delivered === 0) break;
  }
  return passes;
}

async function outboxOf(userId: string): Promise<Array<{ event_id: string; event_type: string }>> {
  return db.sql<{ event_id: string; event_type: string }[]>`
    SELECT event_id::text AS event_id, event_type FROM domain_outbox
    WHERE aggregate_id = ${userId} OR envelope->'payload'->>'userId' = ${userId}
  `;
}

async function backboneTypesOf(eventIds: readonly string[]): Promise<string[]> {
  if (eventIds.length === 0) return [];
  const rows = await platform.sql<{ event_type: string }[]>`
    SELECT event_type FROM platform_event_backbone
    WHERE event_id IN (SELECT jsonb_array_elements_text(${platform.sql.json(eventIds as never)}::jsonb)::uuid)
  `;
  return rows.map((r) => r.event_type).sort();
}

async function deliveredIds(eventIds: readonly string[]): Promise<string[]> {
  if (eventIds.length === 0) return [];
  const rows = await db.sql<{ event_id: string }[]>`
    SELECT event_id::text AS event_id FROM domain_outbox_platform_delivery
    WHERE event_id IN (SELECT jsonb_array_elements_text(${db.sql.json(eventIds as never)}::jsonb)::uuid)
  `;
  return rows.map((r) => r.event_id).sort();
}

/** Writes through the real repositories: every `learning_fact_stream` type plus the W4-A / W4-N facts. */
async function writeEveryType(userId: string): Promise<void> {
  await repos.progress.setTopicCompleted(userId, "paragraf");
  const { id: waId } = await repos.wrongAnswers.createWrongAnswer(userId, {
    subjectId: "matematik",
    topicId: "temel-kavramlar",
    mistakeReason: "işlem hatası",
    correctReasoning: "önce parantez",
    source: null,
    difficulty: "orta",
    tags: [],
  } as never);
  const [{ id: itemId }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_items WHERE wrong_answer_id = ${waId}::uuid`;
  await repos.sr.recordReview(userId, itemId, "kismen", "2026-09-05");
  await repos.studySessions.createStudySession(userId, {
    subjectId: "matematik",
    topicId: "temel-kavramlar",
    questionCount: 4,
    correct: 3,
    wrong: 1,
    blank: 0,
    durationMin: 20,
    source: null,
    date: "2026-09-08",
  } as never);
}

describe("W7-T — the exact type filter", () => {
  it("relays exactly the five learning_fact_stream types — never study.session.* v1/v2 or review.item.changed", () => {
    expect([...PLATFORM_RELAY_EVENT_TYPES]).toEqual([
      "sr.item.state.changed",
      "sr.review.recorded",
      "study.session.state.changed",
      "topic.progress.changed",
      "wrong.answer.changed",
    ]);
    for (const t of [STUDY_SESSION_COMPLETED_EVENT_TYPE, STUDY_SESSION_CHANGED_EVENT_TYPE, REVIEW_ITEM_CHANGED_EVENT_TYPE]) {
      expect(PLATFORM_RELAY_EVENT_TYPES).not.toContain(t);
    }
    expect(Object.isFrozen(PLATFORM_RELAY_EVENT_TYPES)).toBe(true);
  });

  it("real writes: only the five types reach the platform backbone and get a delivery row; the Node relay's state is untouched", async () => {
    const u = learner();
    await writeEveryType(u);
    const outbox = await outboxOf(u);
    const types = new Set(outbox.map((r) => r.event_type));
    for (const t of [...PLATFORM_RELAY_EVENT_TYPES, STUDY_SESSION_COMPLETED_EVENT_TYPE, STUDY_SESSION_CHANGED_EVENT_TYPE, REVIEW_ITEM_CHANGED_EVENT_TYPE]) {
      expect(types.has(t), t).toBe(true);
    }
    await drainAll();
    const ids = outbox.map((r) => r.event_id);
    const relayed = outbox.filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type));
    expect(await backboneTypesOf(ids)).toEqual(relayed.map((r) => r.event_type).sort());
    expect(await deliveredIds(ids)).toEqual(relayed.map((r) => r.event_id).sort());
    const [state] = await db.sql<{ processed: number; attempts: number }[]>`
      SELECT count(*) FILTER (WHERE processed_at IS NOT NULL)::int AS processed, coalesce(sum(attempt_count), 0)::int AS attempts
      FROM domain_outbox WHERE event_id IN (SELECT jsonb_array_elements_text(${db.sql.json(ids as never)}::jsonb)::uuid)
    `;
    expect(state).toEqual({ processed: 0, attempts: 0 });
  });
});

describe("W7-T — off by default (§3.6 rollback)", () => {
  it("disabled → resolves null, opens NO platform connection and writes NO delivery row", async () => {
    const u = learner();
    await writeEveryType(u);
    const before = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox_platform_delivery`;
    let connects = 0;
    const result = await runPlatformRelayIfEnabled(
      { enabled: false },
      {
        progressSql: db.sql,
        connect: () => {
          connects += 1;
          throw new Error("must not connect");
        },
        signal: new AbortController().signal,
      },
    );
    expect(result).toBeNull();
    expect(connects).toBe(0);
    const after = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox_platform_delivery`;
    expect(after[0].n).toBe(before[0].n);
    expect(await deliveredIds((await outboxOf(u)).map((r) => r.event_id))).toEqual([]);
  });

  it("enabled → connects once, refuses an unprovisioned backbone (fail closed) and closes its client", async () => {
    const empty = await createTestProgressDatabase();
    let ended = 0;
    const client = Object.assign(((strings: TemplateStringsArray, ...values: unknown[]) => empty.sql(strings, ...(values as never[]))) as never, {
      end: async () => {
        ended += 1;
      },
    }) as unknown as postgres.Sql;
    try {
      await expect(
        runPlatformRelayIfEnabled(
          { enabled: true, platformBackboneDatabaseUrl: "postgres://u:p@127.0.0.1/kpss_platform_backbone" },
          { progressSql: db.sql, connect: () => client, signal: new AbortController().signal },
        ),
      ).rejects.toThrow(/not provisioned/);
      expect(ended).toBe(1);
      await expect(assertPlatformBackboneProvisioned(platform.sql)).resolves.toBeUndefined();
    } finally {
      await empty.close();
    }
  });

  it("enabled + an aborted signal → the loop runs no pass", async () => {
    const ctl = new AbortController();
    ctl.abort();
    const summary = await runPlatformRelayLoop(db.sql, platform.sql, { signal: ctl.signal });
    expect(summary.passes).toBe(0);
  });

  it("repeated statement timeouts surface as platform_relay_stalled (known stop condition), never silently", async () => {
    const ctl = new AbortController();
    let attempts = 0;
    const timingOut = {
      begin: async () => {
        attempts += 1;
        throw Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
      },
    } as unknown as postgres.Sql;
    const errors: { event: string; meta?: Record<string, unknown> }[] = [];
    const logger = {
      info: () => undefined,
      warn: () => undefined,
      error: (event: string, _err?: unknown, meta?: Record<string, unknown>) => {
        errors.push({ event, meta });
        if (attempts >= 2 * PLATFORM_RELAY_STALL_AFTER_FAILURES) ctl.abort();
      },
    };
    const summary = await runPlatformRelayLoop(timingOut, platform.sql, { signal: ctl.signal, failureSleepMs: 0, logger });
    expect(summary.passes).toBe(0);
    const passErrors = errors.filter((e) => e.event === "platform_relay_pass_error");
    expect(passErrors.map((e) => e.meta?.consecutiveFailures)).toEqual(
      Array.from({ length: 2 * PLATFORM_RELAY_STALL_AFTER_FAILURES }, (_, i) => i + 1),
    );
    expect(passErrors.every((e) => e.meta?.statementTimeout === true)).toBe(true);
    const stalled = errors.filter((e) => e.event === "platform_relay_stalled");
    expect(stalled.map((e) => e.meta?.consecutiveFailures)).toEqual([
      PLATFORM_RELAY_STALL_AFTER_FAILURES,
      2 * PLATFORM_RELAY_STALL_AFTER_FAILURES,
    ]);
  });

  it("a successful pass resets the stall counter", async () => {
    const ctl = new AbortController();
    let attempts = 0;
    const flaky = {
      begin: async (fn: (tx: unknown) => unknown) => {
        attempts += 1;
        if (attempts === PLATFORM_RELAY_STALL_AFTER_FAILURES) return db.sql.begin(fn as never);
        if (attempts >= 2 * PLATFORM_RELAY_STALL_AFTER_FAILURES - 1) ctl.abort();
        throw Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
      },
    } as unknown as postgres.Sql;
    const stalled: unknown[] = [];
    const logger = {
      info: () => undefined,
      warn: () => undefined,
      error: (event: string) => {
        if (event === "platform_relay_stalled") stalled.push(event);
      },
    };
    const summary = await runPlatformRelayLoop(flaky, platform.sql, { signal: ctl.signal, failureSleepMs: 0, idleSleepMs: 0, logger });
    expect(summary.passes).toBe(1);
    // 4 failures, 1 success (reset), then 4 more failures: the threshold of 5 consecutive is never reached.
    expect(stalled).toEqual([]);
  });
});

describe("W7-T — anti-join delivery, idempotency and fail-closed outcomes", () => {
  beforeEach(async () => {
    await drainAll(); // start every case from a fully delivered outbox
  });

  it("an idempotent re-run selects nothing; a lost delivery row is re-published as ALREADY_PRESENT", async () => {
    const u = learner();
    await writeEveryType(u);
    const first = await drainAll();
    expect(first[0].published).toBeGreaterThan(0);
    const again = await platformRelayDrainOnce(db.sql, platform.sql);
    expect(again).toMatchObject({ selected: 0, published: 0, platformTransactions: 0 });

    const relayed = (await outboxOf(u)).filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type)).map((r) => r.event_id);
    await db.sql`DELETE FROM domain_outbox_platform_delivery WHERE event_id IN (SELECT jsonb_array_elements_text(${db.sql.json(relayed as never)}::jsonb)::uuid)`;
    const replay = await platformRelayDrainOnce(db.sql, platform.sql);
    expect(replay).toMatchObject({ selected: relayed.length, published: 0, alreadyPresent: relayed.length, delivered: relayed.length, failures: [] });
    expect(await deliveredIds(relayed)).toEqual([...relayed].sort());
  });

  it("a DIFFERENT envelope already stored under the event id fails closed: never overwritten, never delivered, retried every pass", async () => {
    const u = learner();
    await writeEveryType(u);
    const relayed = (await outboxOf(u)).filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type));
    const victim = relayed[0];
    await platform.sql`
      INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
      VALUES (${victim.event_id}::uuid, ${victim.event_type}, '{"forged":true}', '{"forged":true}'::jsonb)
    `;
    const passes = [await platformRelayDrainOnce(db.sql, platform.sql), await platformRelayDrainOnce(db.sql, platform.sql)];
    expect(passes[0]).toMatchObject({ conflicts: 1, delivered: relayed.length - 1 });
    expect(passes[0].failures).toEqual([expect.objectContaining({ eventId: victim.event_id, reason: expect.stringMatching(/^CONFLICT/) })]);
    expect(passes[1]).toMatchObject({ selected: 1, conflicts: 1, delivered: 0 });
    const [stored] = await platform.sql<{ canonical_envelope: string }[]>`SELECT canonical_envelope FROM platform_event_backbone WHERE event_id = ${victim.event_id}::uuid`;
    expect(stored.canonical_envelope).toBe('{"forged":true}');
    expect(await deliveredIds([victim.event_id])).toEqual([]);
    await platform.sql`DELETE FROM platform_event_backbone WHERE event_id = ${victim.event_id}::uuid`;
    expect(await platformRelayDrainOnce(db.sql, platform.sql)).toMatchObject({ published: 1, delivered: 1, conflicts: 0 });
  });

  it("a row of the five types failing the source-authority fence is rejected: never published, never delivered", async () => {
    const u = learner();
    const eventId = randomUUID();
    await db.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
      VALUES (${eventId}::uuid, 'wrong.answer.changed', '1.0.0', 'learner_learning_facts', ${u}, ${db.sql.json({ eventId, type: "wrong.answer.changed" } as never)}::jsonb)
    `;
    const r = await platformRelayDrainOnce(db.sql, platform.sql);
    expect(r).toMatchObject({ selected: 1, rejected: 1, published: 0, delivered: 0, platformTransactions: 0 });
    expect(r.failures[0]).toMatchObject({ eventId, reason: expect.stringMatching(/^source-authority:/) });
    expect(await backboneTypesOf([eventId])).toEqual([]);
    expect(await deliveredIds([eventId])).toEqual([]);
    await db.sql`DELETE FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
  });

  it("a legacy jsonb STRING-scalar envelope (pre-F-JSONB writer) is read tolerantly and relayed as an object", async () => {
    const u = learner();
    await writeEveryType(u);
    const [row] = (await outboxOf(u)).filter((r) => r.event_type === "wrong.answer.changed");
    // rewrite it exactly as the pre-fix postgres.js binding stored it on PG17: a jsonb string holding the JSON text
    await db.sql`UPDATE domain_outbox SET envelope = to_jsonb(envelope::text) WHERE event_id = ${row.event_id}::uuid`;
    const [kind] = await db.sql<{ k: string }[]>`SELECT jsonb_typeof(envelope) AS k FROM domain_outbox WHERE event_id = ${row.event_id}::uuid`;
    expect(kind.k).toBe("string");
    await drainAll();
    expect(await deliveredIds([row.event_id])).toEqual([row.event_id]);
    const [stored] = await platform.sql<{ k: string; t: string }[]>`
      SELECT jsonb_typeof(envelope) AS k, event_type AS t FROM platform_event_backbone WHERE event_id = ${row.event_id}::uuid`;
    expect(stored).toEqual({ k: "object", t: "wrong.answer.changed" });
  });

  it("the stored platform row: canonical_envelope is the RFC 8785 text, envelope a jsonb OBJECT, both <= 8 192 bytes", async () => {
    const u = learner();
    await writeEveryType(u);
    await drainAll();
    const ids = (await outboxOf(u)).filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type)).map((r) => r.event_id);
    const rows = await platform.sql<{ canonical_envelope: string; k: string; bytes: number }[]>`
      SELECT canonical_envelope, jsonb_typeof(envelope) AS k, octet_length(envelope::text)::int AS bytes FROM platform_event_backbone
      WHERE event_id IN (SELECT jsonb_array_elements_text(${platform.sql.json(ids as never)}::jsonb)::uuid)
    `;
    expect(rows).toHaveLength(ids.length);
    for (const r of rows) {
      expect(r.k).toBe("object");
      expect(Buffer.byteLength(r.canonical_envelope, "utf8")).toBeLessThanOrEqual(PLATFORM_RELAY_MAX_ENVELOPE_BYTES);
      expect(r.bytes).toBeLessThanOrEqual(PLATFORM_RELAY_MAX_ENVELOPE_BYTES);
      expect(preparePlatformEnvelope(JSON.parse(r.canonical_envelope)).canonical).toBe(r.canonical_envelope);
    }
  });
});

describe("W7-T — at most 500 envelopes per platform transaction", () => {
  it("the batch size clamps to 1..500 and the publisher refuses a 501-row transaction (nothing written)", async () => {
    expect(clampPlatformBatchSize(undefined)).toBe(500);
    expect(clampPlatformBatchSize(0)).toBe(500);
    expect(clampPlatformBatchSize(10_000)).toBe(500);
    expect(clampPlatformBatchSize(7)).toBe(7);
    const many = Array.from({ length: PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES + 1 }, () => ({ eventId: randomUUID(), type: "wrong.answer.changed" }));
    await expect(publishPlatformTransaction(platform.sql, many)).rejects.toThrow(PlatformBackboneTransactionTooLargeError);
  });

  it("an import emitting 1 200 facts for one learner reaches the backbone in transactions of <= 500 rows, all 1 200 present", async () => {
    await drainAll();
    const u = learner();
    const sessions = Array.from({ length: 1200 }, (_, i) => ({
      id: randomUUID(), userId: u, date: "2026-09-01", subjectId: "matematik", topicId: "kumeler", taskId: null,
      questionCount: 2, correct: 1, wrong: 1, blank: 0, durationMin: null, source: null, createdAt: `2026-09-01T08:${String(i % 60).padStart(2, "0")}:00.000Z`,
    }));
    await repos.backup.importBackup(u, { studySessions: sessions } as unknown as ProgressImportRequest);
    const facts = (await outboxOf(u)).filter((r) => r.event_type === "study.session.state.changed");
    expect(facts).toHaveLength(1200);

    const passes = await drainAll();
    expect(passes.filter((p) => p.platformTransactions === 1).map((p) => p.delivered)).toEqual([500, 500, 200]);
    const groups = await platform.sql<{ xid: string; n: number }[]>`
      SELECT append_xid::text AS xid, count(*)::int AS n FROM platform_event_backbone
      WHERE event_id IN (SELECT jsonb_array_elements_text(${platform.sql.json(facts.map((f) => f.event_id) as never)}::jsonb)::uuid)
      GROUP BY append_xid ORDER BY append_xid
    `;
    expect(groups.reduce((s, g) => s + g.n, 0)).toBe(1200);
    expect(Math.max(...groups.map((g) => g.n))).toBeLessThanOrEqual(500);
    expect(groups.length).toBeGreaterThanOrEqual(3);
    // contiguous per-learner prefixes: transaction k carries exactly the versions after transaction k-1's
    const versions = await platform.sql<{ xid: string; lo: number; hi: number }[]>`
      SELECT append_xid::text AS xid, min((envelope->>'aggregateVersion')::bigint)::int AS lo, max((envelope->>'aggregateVersion')::bigint)::int AS hi
      FROM platform_event_backbone
      WHERE event_id IN (SELECT jsonb_array_elements_text(${platform.sql.json(facts.map((f) => f.event_id) as never)}::jsonb)::uuid)
      GROUP BY append_xid ORDER BY min((envelope->>'aggregateVersion')::bigint)
    `;
    for (let i = 1; i < versions.length; i++) expect(versions[i].lo).toBe(versions[i - 1].hi + 1);
  }, 180_000);
});

describe("W7-T — pruneProcessedOutbox keeps an undelivered platform fact (T5 anti-join)", () => {
  it("never prunes a Node-processed but platform-undelivered fact of the five types; prunes a delivered one; other types as before", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    const outbox = await outboxOf(u);
    const facts = outbox.filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type));
    const others = outbox.filter((r) => !PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type));
    expect(facts.length).toBeGreaterThan(1);
    expect(others.length).toBeGreaterThan(0);
    const [delivered, ...undelivered] = facts;
    await db.sql`INSERT INTO domain_outbox_platform_delivery (event_id, delivered_at) VALUES (${delivered.event_id}::uuid, NOW())`;
    const all = outbox.map((r) => r.event_id);
    // mark every row Node-relay processed in the past
    await db.sql`UPDATE domain_outbox SET processed_at = NOW() - interval '2 days' WHERE event_id IN (SELECT jsonb_array_elements_text(${db.sql.json(all as never)}::jsonb)::uuid)`;

    await pruneProcessedOutbox(db.sql, { before: new Date(Date.now() - 24 * 3600 * 1000), limit: 5000 });
    const left = new Set((await outboxOf(u)).map((r) => r.event_id));
    expect(left.has(delivered.event_id)).toBe(false);
    for (const r of undelivered) expect(left.has(r.event_id), r.event_type).toBe(true);
    for (const r of others) expect(left.has(r.event_id), r.event_type).toBe(false);
    await db.sql`DELETE FROM domain_outbox WHERE event_id IN (SELECT jsonb_array_elements_text(${db.sql.json(undelivered.map((r) => r.event_id) as never)}::jsonb)::uuid)`;
  });
});

describe("W7-T — the 8 192-byte bound (C35)", () => {
  it("an envelope above the domain_outbox bound is rejected before any write; one at the bound passes", () => {
    const base = { eventId: randomUUID(), type: "wrong.answer.changed", payload: { pad: "" } };
    const overhead = Buffer.byteLength(JSON.stringify(base), "utf8");
    const at = { ...base, payload: { pad: "x".repeat(PLATFORM_RELAY_MAX_ENVELOPE_BYTES - overhead) } };
    expect(preparePlatformEnvelope(at).bytes).toBe(PLATFORM_RELAY_MAX_ENVELOPE_BYTES);
    const over = { ...base, payload: { pad: "x".repeat(PLATFORM_RELAY_MAX_ENVELOPE_BYTES - overhead + 1) } };
    expect(() => preparePlatformEnvelope(over)).toThrow(PlatformEnvelopeRejectedError);
    expect(() => preparePlatformEnvelope({ eventId: randomUUID(), type: "x", n: Number.NaN })).toThrow(/NOT_CANONICALIZABLE/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W7 F-JSONB (embedded guard) — envelopes are stored as jsonb OBJECTS under postgres.js parameter typing", () => {
  /** postgres.js's OWN serializers by type OID (a lazy client: nothing connects). */
  const pgjs = postgres({ host: "127.0.0.1", port: 1, max: 1 });
  const serializers = pgjs.options.serializers as unknown as Record<number, (x: unknown) => string>;
  const OID: Record<string, number> = { json: 114, jsonb: 3802 };
  afterAll(async () => {
    await pgjs.end({ timeout: 0 });
  });

  /**
   * On the embedded engine: the client under postgres.js's typing — a tagged-template STRING value right before
   * `::json` / `::jsonb` is serialized with that type's serializer (encoded a second time, as postgres.js does once the
   * server types the slot); a `sql.json(x)` value is encoded once. On live PostgreSQL the real client is used as is.
   */
  function postgresJsTypedClient(inst: TestPostgresInstance): postgres.Sql {
    if (inst.engine === "live-pg") return inst.sql;
    const wrap = (inner: postgres.Sql): postgres.Sql => {
      const tag = (strings: TemplateStringsArray, ...values: unknown[]) =>
        inner(
          strings,
          ...values.map((v, i) => {
            const cast = /^::(jsonb?)(?![a-z_])/.exec(strings[i + 1] ?? "")?.[1];
            return (cast !== undefined && typeof v === "string" ? serializers[OID[cast]](v) : v) as never;
          }),
        );
      const begin = (a: unknown, b?: unknown) => {
        const cb = (typeof a === "string" ? b : a) as (tx: postgres.Sql) => Promise<unknown>;
        const run = (tx: postgres.Sql) => cb(wrap(tx));
        return typeof a === "string" ? inner.begin(a, run as never) : inner.begin(run as never);
      };
      return Object.assign(tag, { json: inner.json, unsafe: inner.unsafe, begin, end: inner.end }) as unknown as postgres.Sql;
    };
    return wrap(inst.sql);
  }

  const kindOf = async (sql: postgres.Sql, table: string, eventId: string): Promise<string> => {
    const [row] = await sql.unsafe(`SELECT jsonb_typeof(envelope) AS k FROM ${table} WHERE event_id = $1::uuid`, [eventId]);
    return String(row?.k);
  };

  it("the emulation bites: the pre-fix `${JSON.stringify(x)}::jsonb` binding stores a jsonb STRING scalar", async () => {
    const typed = postgresJsTypedClient(db);
    const [pre] = await typed`SELECT jsonb_typeof(${JSON.stringify({ a: 1 })}::jsonb) AS k`;
    const [fixed] = await typed`SELECT jsonb_typeof(${typed.json({ a: 1 })}::jsonb) AS k`;
    expect(pre.k).toBe("string");
    expect(fixed.k).toBe("object");
  });

  it("insertProgressOutboxEvent, the study.session.completed v2 insert and the learning facts store OBJECTS", async () => {
    const typed = postgresJsTypedClient(db);
    const typedRepos = createPostgresProgressRepositories(typed);
    const u = learner();
    await typedRepos.studySessions.createStudySession(u, {
      subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 2, correct: 1, wrong: 1, blank: 0, durationMin: 10, source: null, date: "2026-09-08",
    } as never);
    await typedRepos.progress.setTopicCompleted(u, "paragraf");
    const rows = await db.sql<{ event_type: string; k: string }[]>`
      SELECT event_type, jsonb_typeof(envelope) AS k FROM domain_outbox WHERE aggregate_id = ${u} OR envelope->'payload'->>'userId' = ${u}
    `;
    const types = new Set(rows.map((r) => r.event_type));
    expect(types.has(STUDY_SESSION_COMPLETED_EVENT_TYPE)).toBe(true); // postgres-progress-repository.ts envelope insert
    expect(types.has(STUDY_SESSION_CHANGED_EVENT_TYPE)).toBe(true); // progress-outbox-writer.ts
    expect(types.has("study.session.state.changed")).toBe(true); // learning facts (progress-outbox-writer.ts)
    for (const r of rows) expect(r.k, r.event_type).toBe("object");

    const eventId = randomUUID();
    const envelope = { eventId, type: "x.y", version: "1.0.0", occurredAt: new Date().toISOString(), traceId: "t", producer: "p", payload: {}, correlationId: "c", causationId: null, aggregateType: "a", aggregateId: u };
    await typed.begin(async (tx) => insertProgressOutboxEvent(tx as unknown as postgres.TransactionSql, envelope as unknown as EnrichedEventEnvelope<unknown>));
    expect(await kindOf(db.sql, "domain_outbox", eventId)).toBe("object");
    await db.sql`DELETE FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
  });

  it("the Node backbone (PostgresEventBackbone.publish) stores an OBJECT and still detects a conflicting re-publish", async () => {
    await runEventBackboneMigrations(platform.sql);
    const typed = postgresJsTypedClient(platform);
    const backbone = new PostgresEventBackbone(typed);
    const u = learner();
    await repos.studySessions.createStudySession(u, {
      subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 2, correct: 1, wrong: 1, blank: 0, durationMin: 10, source: null, date: "2026-09-08",
    } as never);
    const [row] = await db.sql<{ envelope: unknown }[]>`
      SELECT envelope FROM domain_outbox WHERE event_type = ${STUDY_SESSION_COMPLETED_EVENT_TYPE} AND envelope->'payload'->>'userId' = ${u}`;
    const envelope = (typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope) as EnrichedEventEnvelope<unknown> & { eventId: string };
    expect(await backbone.publish(envelope)).toMatchObject({ outcome: "PUBLISHED" });
    expect(await kindOf(platform.sql, "event_backbone.messages", envelope.eventId)).toBe("object");
    expect(await backbone.publish(envelope)).toMatchObject({ outcome: "ALREADY_PRESENT" });
    await expect(backbone.publish({ ...envelope, traceId: "different-trace" } as never)).rejects.toThrow(/DIFFERENT content/);
  });

  it("source guard: none of the three envelope writers binds `${JSON.stringify(…)}::jsonb` (a second encoding)", () => {
    const PRE_FIX = /\$\{\s*JSON\.stringify\([^}]*\)\s*\}::jsonb?\b/;
    const files = [
      "../events/progress-outbox-writer.ts",
      "../events/postgres-event-backbone.ts",
      "../adapters/postgres-progress-repository.ts",
    ];
    for (const f of files) {
      // code only: the fix's own comments quote the pre-fix text
      const source = readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      expect(PRE_FIX.exec(source)?.[0], f).toBeUndefined();
    }
    // bite: the pre-fix text is detected, the fixed forms are not
    expect(PRE_FIX.test("${JSON.stringify(event)}::jsonb")).toBe(true);
    expect(PRE_FIX.test("${tx.json(event as never)}::jsonb")).toBe(false);
    expect(PRE_FIX.test("${JSON.stringify(event)}::text::jsonb")).toBe(false);
  });
});
