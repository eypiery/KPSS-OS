/**
 * @fileoverview W8-T — the planner-api → `platform_event_backbone` relay on the embedded engine (WAVE8_EXECUTION_BRIEF
 * §2 T5, §3.6, §4 W8-T; mirrors W7-T `services/progress-api/src/__tests__/platform-outbox-relay.test.ts`).
 *
 * Late commits, the single-flight lock and the real postgres.js driver are proven on the live PG17 lane
 * (`platform-outbox-relay.live-pg.test.ts`); this file proves the logic: exact type filter (never `planner.day.changed`),
 * off by default, anti-join delivery, idempotency, fail-closed conflicts / rejections, <= 500 rows per platform
 * transaction, the narrowed prune, the 8 192-byte bound, and tolerant reads of jsonb string-scalar envelopes.
 */

import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  PLANNER_DAY_CHANGED_EVENT_TYPE,
  PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE,
  PLANNER_TASK_STATE_CHANGED_EVENT_TYPE,
  type PlannerProgramDayDto,
  type PlannerTaskDto,
} from "@kpss/contracts";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { ensurePlatformBackboneSchema } from "./support/platform-backbone-ddl.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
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
import { pruneProcessedOutbox } from "../events/planner-outbox-store.js";

let db: TestPostgresInstance;
let platform: TestPostgresInstance;
let repo: PostgresPlannerRepository;

beforeAll(async () => {
  db = await createTestPlannerDatabase();
  platform = await createTestPlannerDatabase();
  await ensurePlatformBackboneSchema(platform.sql);
  repo = new PostgresPlannerRepository(db.sql);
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

function makeDay(userId: string, date: string, dayNumber: number, tasks: PlannerTaskDto[]): PlannerProgramDayDto {
  const dayId = tasks[0]?.programDayId ?? randomUUID();
  return {
    id: dayId,
    userId,
    date,
    dayNumber,
    phase: "temel",
    isBuffer: false,
    isExamDay: false,
    isRestDay: false,
    note: null,
    closedAt: null,
    tasks,
  };
}

function makeTask(userId: string, programDayId: string, sortOrder: number): PlannerTaskDto {
  return {
    id: randomUUID(),
    programDayId,
    userId,
    subjectKey: "matematik",
    topicKey: "temel-kavramlar",
    type: "soru_cozumu",
    title: `W8-T görev ${sortOrder}`,
    targetQuestions: 20,
    status: "bekliyor",
    cancelNote: null,
    carriedFromTaskId: null,
    carryCount: 0,
    sortOrder,
    completedAt: null,
  };
}

/** Writes through the real repository: both `learner_planner_facts` types plus the W4-L `planner.day.changed` projection. */
async function writeEveryType(userId: string): Promise<void> {
  const dayId = randomUUID();
  const task = makeTask(userId, dayId, 1);
  await repo.importProgram(userId, [makeDay(userId, "2026-07-15", 1, [task])]);
  await repo.setTaskStatus(userId, task.id, { status: "tamamlandi" });
  await repo.sealDay(userId, "2026-07-15");
}

function isoDayAt(offsetDays: number): string {
  const d = new Date(Date.UTC(2026, 6, 15 + offsetDays));
  return d.toISOString().slice(0, 10);
}

describe("W8-T — the exact type filter", () => {
  it("relays exactly the two learner_planner_facts types — never planner.day.changed", () => {
    expect([...PLATFORM_RELAY_EVENT_TYPES]).toEqual([
      PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE,
      PLANNER_TASK_STATE_CHANGED_EVENT_TYPE,
    ]);
    expect(PLATFORM_RELAY_EVENT_TYPES).not.toContain(PLANNER_DAY_CHANGED_EVENT_TYPE);
    expect(Object.isFrozen(PLATFORM_RELAY_EVENT_TYPES)).toBe(true);
  });

  it("real writes: only the two fact types reach the platform backbone and get a delivery row; the Node relay's state is untouched", async () => {
    const u = learner();
    await writeEveryType(u);
    const outbox = await outboxOf(u);
    const types = new Set(outbox.map((r) => r.event_type));
    for (const t of [...PLATFORM_RELAY_EVENT_TYPES, PLANNER_DAY_CHANGED_EVENT_TYPE]) {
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

describe("W8-T — off by default (§3.6 rollback)", () => {
  it("disabled → resolves null, opens NO platform connection and writes NO delivery row", async () => {
    const u = learner();
    await writeEveryType(u);
    const before = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox_platform_delivery`;
    let connects = 0;
    const result = await runPlatformRelayIfEnabled(
      { enabled: false },
      {
        plannerSql: db.sql,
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
    const empty = await createTestPlannerDatabase();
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
          { plannerSql: db.sql, connect: () => client, signal: new AbortController().signal },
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

  it("repeated statement timeouts surface as platform_relay_stalled, never silently", async () => {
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
    expect(stalled).toEqual([]);
  });
});

describe("W8-T — anti-join delivery, idempotency and fail-closed outcomes", () => {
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

  it("a row of the two types failing the source-authority fence is rejected: never published, never delivered", async () => {
    const u = learner();
    const eventId = randomUUID();
    await db.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
      VALUES (${eventId}::uuid, ${PLANNER_TASK_STATE_CHANGED_EVENT_TYPE}, '1.0.0', 'learner_planner_facts', ${u},
              ${db.sql.json({ eventId, type: PLANNER_TASK_STATE_CHANGED_EVENT_TYPE } as never)}::jsonb)
    `;
    const r = await platformRelayDrainOnce(db.sql, platform.sql);
    expect(r).toMatchObject({ selected: 1, rejected: 1, published: 0, delivered: 0, platformTransactions: 0 });
    expect(r.failures[0]).toMatchObject({ eventId, reason: expect.stringMatching(/^source-authority:/) });
    expect(await backboneTypesOf([eventId])).toEqual([]);
    expect(await deliveredIds([eventId])).toEqual([]);
    await db.sql`DELETE FROM domain_outbox WHERE event_id = ${eventId}::uuid`;
  });

  it("a jsonb STRING-scalar envelope is read tolerantly and relayed as an object", async () => {
    const u = learner();
    await writeEveryType(u);
    const [row] = (await outboxOf(u)).filter((r) => r.event_type === PLANNER_TASK_STATE_CHANGED_EVENT_TYPE);
    await db.sql`UPDATE domain_outbox SET envelope = to_jsonb(envelope::text) WHERE event_id = ${row.event_id}::uuid`;
    const [kind] = await db.sql<{ k: string }[]>`SELECT jsonb_typeof(envelope) AS k FROM domain_outbox WHERE event_id = ${row.event_id}::uuid`;
    expect(kind.k).toBe("string");
    await drainAll();
    expect(await deliveredIds([row.event_id])).toEqual([row.event_id]);
    const [stored] = await platform.sql<{ k: string; t: string }[]>`
      SELECT jsonb_typeof(envelope) AS k, event_type AS t FROM platform_event_backbone WHERE event_id = ${row.event_id}::uuid`;
    expect(stored).toEqual({ k: "object", t: PLANNER_TASK_STATE_CHANGED_EVENT_TYPE });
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

describe("W8-T — at most 500 envelopes per platform transaction", () => {
  it("the batch size clamps to 1..500 and the publisher refuses a 501-row transaction (nothing written)", async () => {
    expect(clampPlatformBatchSize(undefined)).toBe(500);
    expect(clampPlatformBatchSize(0)).toBe(500);
    expect(clampPlatformBatchSize(10_000)).toBe(500);
    expect(clampPlatformBatchSize(7)).toBe(7);
    const many = Array.from({ length: PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES + 1 }, () => ({
      eventId: randomUUID(),
      type: PLANNER_TASK_STATE_CHANGED_EVENT_TYPE,
    }));
    await expect(publishPlatformTransaction(platform.sql, many)).rejects.toThrow(PlatformBackboneTransactionTooLargeError);
  });

  it("an import emitting 1 200 facts for one learner reaches the backbone in transactions of <= 500 rows, all 1 200 present", async () => {
    await drainAll();
    const u = learner();
    // 20 days × (1 day + 59 tasks) = 1 200 facts in one importProgram call
    const days = Array.from({ length: 20 }, (_, dIdx) => {
      const dayId = randomUUID();
      const tasks = Array.from({ length: 59 }, (_, tIdx) => makeTask(u, dayId, tIdx + 1));
      return makeDay(u, isoDayAt(dIdx), dIdx + 1, tasks);
    });
    await repo.importProgram(u, days);
    const facts = (await outboxOf(u)).filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type));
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

describe("W8-T — pruneProcessedOutbox keeps an undelivered platform fact (T5 anti-join)", () => {
  it("never prunes a Node-processed but platform-undelivered fact of the two types; prunes a delivered one; other types as before", async () => {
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

describe("W8-T — the 8 192-byte bound (T4)", () => {
  it("an envelope above the 8 192-byte bound is rejected before any write; one at the bound passes", () => {
    const base = { eventId: randomUUID(), type: PLANNER_TASK_STATE_CHANGED_EVENT_TYPE, payload: { pad: "" } };
    const overhead = Buffer.byteLength(JSON.stringify(base), "utf8");
    const at = { ...base, payload: { pad: "x".repeat(PLATFORM_RELAY_MAX_ENVELOPE_BYTES - overhead) } };
    expect(preparePlatformEnvelope(at).bytes).toBe(PLATFORM_RELAY_MAX_ENVELOPE_BYTES);
    const over = { ...base, payload: { pad: "x".repeat(PLATFORM_RELAY_MAX_ENVELOPE_BYTES - overhead + 1) } };
    expect(() => preparePlatformEnvelope(over)).toThrow(PlatformEnvelopeRejectedError);
    expect(() => preparePlatformEnvelope({ eventId: randomUUID(), type: "x", n: Number.NaN })).toThrow(/NOT_CANONICALIZABLE/);
  });
});
