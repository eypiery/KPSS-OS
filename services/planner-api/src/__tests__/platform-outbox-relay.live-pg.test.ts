/**
 * @fileoverview W8-T — the planner-api → `platform_event_backbone` relay on the LIVE PostgreSQL 17 lane
 * (WAVE8_EXECUTION_BRIEF §2 T5, T17, §4 W8-T; mirrors W7-T `services/progress-api/src/__tests__/platform-outbox-relay.live-pg.test.ts`).
 *
 *   W8_LIVE_PG_REQUIRED=1 W8_PLANNER_LIVE_PG_URL=<PG17 admin URL> npx vitest run \
 *     services/planner-api/src/__tests__/platform-outbox-relay.live-pg.test.ts
 *
 * Without `W8_LIVE_PG_REQUIRED=1` the describe SKIPS (evidence of nothing, T17); with it, an unusable lane FAILS in
 * `beforeAll` (never a PGlite fallback). Two scratch databases: the Planner source (`createPlannerScratchDatabase`) and
 * the platform backbone (`createBackboneScratchDatabase`, Spring `PostgresEventBackbone.ensureSchema()` DDL verbatim).
 *
 *  - a late-committing outbox row is delivered after a later one (anti-join, no cursor);
 *  - an idempotent re-run; a conflicting envelope under the same event id fails closed;
 *  - the single-flight lock: a pass while another holds it is `busy`;
 *  - an import emitting 1 200 facts for one learner lands in platform transactions of <= 500 rows per `append_xid`, all
 *    1 200 present in contiguous `aggregateVersion` prefixes;
 *  - `pruneProcessedOutbox` keeps a Node-processed but platform-undelivered fact of either type, prunes a delivered one
 *    and prunes `planner.day.changed` as before;
 *  - the worker entry `runPlatformRelayIfEnabled` against a real connection (disabled opens nothing; enabled delivers,
 *    stops on abort and closes its client).
 */

import { randomUUID } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE,
  PLANNER_TASK_STATE_CHANGED_EVENT_TYPE,
  type EnrichedEventEnvelope,
  type PlannerProgramDayDto,
  type PlannerTaskDto,
} from "@kpss/contracts";
import { createPlannerScratchDatabase, W8_LIVE_PG_REQUIRED, type PlannerScratchDatabase } from "./support/w8-live-pg-lane.js";
import { createBackboneScratchDatabase, type BackboneScratchDatabase } from "./support/platform-backbone-ddl.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import {
  PLATFORM_RELAY_EVENT_TYPES,
  PLATFORM_RELAY_LOCK_NAME,
  platformRelayDrainOnce,
  runPlatformRelayIfEnabled,
  type PlatformRelayDrainResult,
} from "../events/platform-outbox-relay.js";
import { pruneProcessedOutbox } from "../events/planner-outbox-store.js";
import { insertPlannerOutboxEvent } from "../events/planner-outbox-writer.js";

const learner = (): string => randomUUID();

describe.skipIf(!W8_LIVE_PG_REQUIRED)("W8-T live PG17 — platform relay", () => {
  let planner: PlannerScratchDatabase;
  let platform: BackboneScratchDatabase;
  let repo: PostgresPlannerRepository;

  beforeAll(async () => {
    planner = await createPlannerScratchDatabase("w8t_planner");
    platform = await createBackboneScratchDatabase("w8t_platform");
    repo = new PostgresPlannerRepository(planner.sql);
  }, 60_000);

  afterAll(async () => {
    await planner?.drop();
    await platform?.drop();
  });

  const ids = (sql: Sql, list: readonly string[]) => sql`(SELECT jsonb_array_elements_text(${sql.json(list as never)}::jsonb)::uuid)`;

  async function outboxOf(userId: string) {
    return planner.sql<{ event_id: string; event_type: string; envelope: unknown }[]>`
      SELECT event_id::text AS event_id, event_type, envelope FROM domain_outbox
      WHERE aggregate_id = ${userId} OR envelope->'payload'->>'userId' = ${userId}
    `;
  }

  async function drainAll(): Promise<PlatformRelayDrainResult[]> {
    const passes: PlatformRelayDrainResult[] = [];
    for (let i = 0; i < 100; i++) {
      const r = await platformRelayDrainOnce(planner.sql, platform.sql);
      passes.push(r);
      if (r.selected === 0 || r.delivered === 0) break;
    }
    return passes;
  }

  async function delivered(list: readonly string[]): Promise<string[]> {
    const rows = await planner.sql<{ event_id: string }[]>`
      SELECT event_id::text AS event_id FROM domain_outbox_platform_delivery WHERE event_id IN ${ids(planner.sql, list)}`;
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

  /** A valid fact envelope cloned from a real one under a fresh event id (passes `checkPlannerSourceRow`). */
  async function cloneFact(userId: string): Promise<EnrichedEventEnvelope<unknown> & { eventId: string }> {
    const [row] = (await outboxOf(userId)).filter((r) => r.event_type === PLANNER_TASK_STATE_CHANGED_EVENT_TYPE);
    const env = (typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope) as Record<string, unknown>;
    return { ...env, eventId: randomUUID() } as unknown as EnrichedEventEnvelope<unknown> & { eventId: string };
  }

  it("a late-committing outbox row is delivered after a later one (anti-join, no cursor)", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    await drainAll();
    const early = await cloneFact(u);
    const late = await cloneFact(u);
    const writer = planner.connect(1);

    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let inserted!: () => void;
    const insertedSignal = new Promise<void>((r) => (inserted = r));
    const slow = writer.begin(async (tx) => {
      await insertPlannerOutboxEvent(tx, early); // inserted FIRST, committed LAST
      inserted();
      await gate;
    });
    await insertedSignal;
    await planner.sql.begin((tx) => insertPlannerOutboxEvent(tx, late));

    const first = await platformRelayDrainOnce(planner.sql, platform.sql);
    expect(first).toMatchObject({ selected: 1, published: 1, delivered: 1 });
    expect(await delivered([early.eventId, late.eventId])).toEqual([late.eventId]);

    release();
    await slow;
    const second = await platformRelayDrainOnce(planner.sql, platform.sql);
    expect(second).toMatchObject({ selected: 1, published: 1, delivered: 1 });
    expect(await delivered([early.eventId, late.eventId])).toEqual([early.eventId, late.eventId].sort());
    const xids = await platform.sql<{ event_id: string; xid: string }[]>`
      SELECT event_id::text AS event_id, append_xid::text AS xid FROM platform_event_backbone WHERE event_id IN ${ids(platform.sql, [early.eventId, late.eventId])}`;
    const xidOf = (id: string) => BigInt(xids.find((x) => x.event_id === id)!.xid);
    expect(xidOf(early.eventId) > xidOf(late.eventId)).toBe(true);
  });

  it("an idempotent re-run publishes nothing; a lost delivery row is re-published as ALREADY_PRESENT", async () => {
    await drainAll();
    expect(await platformRelayDrainOnce(planner.sql, platform.sql)).toMatchObject({ selected: 0, platformTransactions: 0 });

    const u = learner();
    await writeEveryType(u);
    const first = await drainAll();
    expect(first[0].published).toBeGreaterThan(0);
    expect(await platformRelayDrainOnce(planner.sql, platform.sql)).toMatchObject({ selected: 0, platformTransactions: 0 });

    const relayed = (await outboxOf(u)).filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type)).map((r) => r.event_id);
    await planner.sql`DELETE FROM domain_outbox_platform_delivery WHERE event_id IN ${ids(planner.sql, relayed)}`;
    const replay = await platformRelayDrainOnce(planner.sql, platform.sql);
    expect(replay).toMatchObject({
      selected: relayed.length,
      published: 0,
      alreadyPresent: relayed.length,
      delivered: relayed.length,
      failures: [],
    });
    expect(await delivered(relayed)).toEqual([...relayed].sort());
  });

  it("a conflicting envelope under the same event id fails closed: never overwritten, never delivered, retried every pass", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    await drainAll();
    const victim = await cloneFact(u);
    await platform.sql`
      INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
      VALUES (${victim.eventId}::uuid, ${PLANNER_TASK_STATE_CHANGED_EVENT_TYPE}, '{"forged":true}', '{"forged":true}'::jsonb)`;
    await planner.sql.begin((tx) => insertPlannerOutboxEvent(tx, victim));
    for (let i = 0; i < 2; i++) {
      const r = await platformRelayDrainOnce(planner.sql, platform.sql);
      expect(r).toMatchObject({ selected: 1, conflicts: 1, delivered: 0 });
    }
    const [stored] = await platform.sql<{ c: string }[]>`SELECT canonical_envelope AS c FROM platform_event_backbone WHERE event_id = ${victim.eventId}::uuid`;
    expect(stored.c).toBe('{"forged":true}');
    expect(await delivered([victim.eventId])).toEqual([]);
    await planner.sql`DELETE FROM domain_outbox WHERE event_id = ${victim.eventId}::uuid`;
  });

  it("single-flight: a pass while another session holds the relay lock is busy and reads nothing", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    const holder = planner.connect(1);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const lockedSignal = new Promise<void>((r) => (locked = r));
    const holding = holder.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${PLATFORM_RELAY_LOCK_NAME}, 0))`;
      locked();
      await gate;
    });
    await lockedSignal;
    expect(await platformRelayDrainOnce(planner.sql, platform.sql)).toMatchObject({ busy: true, selected: 0, delivered: 0 });
    release();
    await holding;
    expect((await platformRelayDrainOnce(planner.sql, platform.sql)).delivered).toBeGreaterThan(0);
  });

  it("an import emitting 1 200 facts for one learner lands in platform transactions of <= 500 rows per append_xid, all 1 200 present", async () => {
    await drainAll();
    const u = learner();
    const days = Array.from({ length: 20 }, (_, dIdx) => {
      const dayId = randomUUID();
      const tasks = Array.from({ length: 59 }, (_, tIdx) => makeTask(u, dayId, tIdx + 1));
      return makeDay(u, isoDayAt(dIdx), dIdx + 1, tasks);
    });
    await repo.importProgram(u, days);
    const facts = (await outboxOf(u)).filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type)).map((r) => r.event_id);
    expect(facts).toHaveLength(1200);

    const passes = await drainAll();
    expect(passes.filter((p) => p.platformTransactions === 1).map((p) => p.delivered)).toEqual([500, 500, 200]);
    const groups = await platform.sql<{ xid: string; n: number; lo: number; hi: number; k: string }[]>`
      SELECT append_xid::text AS xid, count(*)::int AS n,
             min((envelope->>'aggregateVersion')::bigint)::int AS lo, max((envelope->>'aggregateVersion')::bigint)::int AS hi,
             min(jsonb_typeof(envelope)) AS k
      FROM platform_event_backbone WHERE event_id IN ${ids(platform.sql, facts)}
      GROUP BY append_xid ORDER BY min((envelope->>'aggregateVersion')::bigint)`;
    expect(groups.reduce((s, g) => s + g.n, 0)).toBe(1200);
    expect(Math.max(...groups.map((g) => g.n))).toBeLessThanOrEqual(500);
    expect(groups).toHaveLength(3);
    for (const g of groups) expect(g.k).toBe("object");
    for (let i = 1; i < groups.length; i++) expect(groups[i].lo).toBe(groups[i - 1].hi + 1);
    expect(await delivered(facts)).toHaveLength(1200);
  }, 180_000);

  it("pruneProcessedOutbox keeps Node-processed but platform-undelivered facts of both types, prunes delivered ones, and leaves other types as before", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    const outbox = await outboxOf(u);
    const dayFact = outbox.find((r) => r.event_type === PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE)!;
    const taskFacts = outbox.filter((r) => r.event_type === PLANNER_TASK_STATE_CHANGED_EVENT_TYPE);
    const others = outbox.filter((r) => !PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type));
    expect(dayFact).toBeDefined();
    expect(taskFacts.length).toBeGreaterThan(1);
    expect(others.length).toBeGreaterThan(0);

    const [deliveredFact, ...undeliveredTaskFacts] = taskFacts;
    const undelivered = [dayFact, ...undeliveredTaskFacts];
    await planner.sql`INSERT INTO domain_outbox_platform_delivery (event_id, delivered_at) VALUES (${deliveredFact.event_id}::uuid, NOW())`;
    await planner.sql`UPDATE domain_outbox SET processed_at = NOW() - interval '2 days' WHERE event_id IN ${ids(planner.sql, outbox.map((r) => r.event_id))}`;

    await pruneProcessedOutbox(planner.sql, { before: new Date(Date.now() - 24 * 3600 * 1000), limit: 5000 });
    const left = new Set((await outboxOf(u)).map((r) => r.event_id));
    expect(left.has(deliveredFact.event_id)).toBe(false);
    for (const r of undelivered) expect(left.has(r.event_id), r.event_type).toBe(true);
    for (const r of others) expect(left.has(r.event_id), r.event_type).toBe(false);
    await drainAll(); // the kept facts are still deliverable
    expect(await delivered(undelivered.map((r) => r.event_id))).toEqual(undelivered.map((r) => r.event_id).sort());
  });

  it("the worker entry against a real connection: disabled opens nothing; enabled delivers, stops on abort and closes its client", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    let connects = 0;
    const disabled = await runPlatformRelayIfEnabled(
      { enabled: false },
      {
        plannerSql: planner.sql,
        connect: () => {
          connects += 1;
          throw new Error("must not connect");
        },
        signal: new AbortController().signal,
      },
    );
    expect(disabled).toBeNull();
    expect(connects).toBe(0);

    const ctl = new AbortController();
    const opened: { sql: Sql | null } = { sql: null };
    const summary = await runPlatformRelayIfEnabled(
      { enabled: true, platformBackboneDatabaseUrl: platform.url },
      {
        plannerSql: planner.sql,
        connect: (url) => (opened.sql = postgres(url, { max: 2, onnotice: () => undefined })),
        signal: ctl.signal,
        loop: { idleSleepMs: 10, onBatch: (r) => (r.selected === 0 ? ctl.abort() : undefined) },
      },
    );
    expect(opened.sql).not.toBeNull();
    expect(summary?.published).toBeGreaterThan(0);
    const facts = (await outboxOf(u)).filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type)).map((r) => r.event_id);
    expect(await delivered(facts)).toEqual([...facts].sort());
    await expect(opened.sql!`SELECT 1`).rejects.toThrow();
  });
});
