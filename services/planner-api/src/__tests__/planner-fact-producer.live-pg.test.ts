/**
 * @fileoverview W8-P — the Planner fact producer on the LIVE PostgreSQL 17 lane (WAVE8_EXECUTION_BRIEF §4 W8-P live lane,
 * T4, T17). Lock and concurrency claims are never proven on PGlite (one embedded connection serializes everything).
 *
 *   W8_LIVE_PG_REQUIRED=1 W8_PLANNER_LIVE_PG_URL=<PG17 admin URL> npx vitest run <this file>
 *
 * Without `W8_LIVE_PG_REQUIRED` the describe is skipped (evidence of nothing); with it, a missing or unusable lane FAILS
 * (`support/w8-live-pg-lane.ts`, W8-B). Every run uses its own scratch database.
 *
 *  1. **Gapless under 8 concurrent writers**: 8 independent pools write the SAME learner at once (status changes on
 *     distinct tasks, appends to one shared day); both per-learner streams stay gapless (versions 1..N, no duplicate),
 *     the fact count equals `planner_fact_stream.last_sequence`, and every task's last fact equals its row.
 *  2. **200 mixed concurrent writes without deadlock**: all eight writers, interleaved over two learners and four pools;
 *     no transaction fails with a deadlock (SQLSTATE 40P01, the T4 lock order `planner_stream` → `planner_fact_stream`),
 *     both streams stay gapless, and W8-B's baseline page (`snapshot@W == replay(1..W)`) carries for EVERY row exactly
 *     the `rowSha256` of that row's last fact, at `plannerFactStreamPosition` = the last fact version.
 *  3. **Late commit**: a fact is invisible to another connection until its write commits.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { PlannerProgramDayDto } from "@kpss/contracts";
import { createPlannerScratchDatabase, W8_LIVE_PG_REQUIRED, type PlannerScratchDatabase } from "./support/w8-live-pg-lane.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { CanonicalPlannerCurriculumProvider, InMemoryPlannerProgressProvider } from "../adapters/providers.js";
import { createPlannerBaselineSource } from "../adapters/planner-baseline-source.js";
import { readPlannerFactStreamSequence } from "../events/planner-fact-stream.js";
import { readPlannerStreamSequence } from "../events/planner-stream.js";

interface FactRow {
  aggregateVersion: number;
  type: string;
  payload: { taskId?: string; programDayId: string; rowSha256: string };
}

describe.skipIf(!W8_LIVE_PG_REQUIRED)("W8-P producer — live PG17 lane", () => {
  let scratch: PlannerScratchDatabase;
  let sql: postgres.Sql;
  const curriculum = new CanonicalPlannerCurriculumProvider();

  beforeAll(async () => {
    scratch = await createPlannerScratchDatabase("w8p_producer", 10);
    sql = scratch.sql;
  }, 120_000);

  afterAll(async () => {
    await scratch?.drop();
  });

  /**
   * The stream's versions, read in JS: the shared `insertPlannerOutboxEvent` binds `${JSON.stringify(e)}::jsonb`, which
   * postgres.js stores as a jsonb STRING on PG17 (the WAVE7 §7 L-5 / F-JSONB pattern, readers tolerate both forms).
   */
  async function streamVersions(userId: string, aggregateType: string): Promise<number[]> {
    const rows = await sql<{ envelope: unknown }[]>`
      SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = ${aggregateType}
    `;
    return rows
      .map((r) => ((typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as { aggregateVersion: number }).aggregateVersion)
      .sort((a, b) => a - b);
  }

  async function expectGapless(userId: string): Promise<{ facts: number; days: number }> {
    const facts = await streamVersions(userId, "learner_planner_facts");
    expect(facts).toEqual(facts.map((_, i) => i + 1));
    expect(await readPlannerFactStreamSequence(sql, userId)).toBe(facts.length);
    const days = await streamVersions(userId, "learner_planner_days");
    expect(days).toEqual(days.map((_, i) => i + 1));
    expect(await readPlannerStreamSequence(sql, userId)).toBe(days.length);
    return { facts: facts.length, days: days.length };
  }

  async function lastFactPerRow(userId: string): Promise<Map<string, FactRow>> {
    const rows = await sql<{ envelope: unknown }[]>`
      SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_facts'
    `;
    const facts = rows
      .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as FactRow)
      .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
    const last = new Map<string, FactRow>();
    for (const f of facts) last.set(f.type === "planner.task.state.changed" ? `t:${f.payload.taskId}` : `d:${f.payload.programDayId}`, f);
    return last;
  }

  /** snapshot@W == replay(1..W) against W8-B's baseline page for the learner. */
  async function expectBaselineEqualsReplay(userId: string): Promise<void> {
    const baseline = createPlannerBaselineSource(sql);
    let after: string | undefined;
    for (let page = 0; page < 100; page++) {
      const res = await baseline.getPlannerBaselinePage({ limit: 10, ...(after ? { afterUserId: after } : {}) });
      const learner = res.learners.find((l) => l.userId === userId);
      if (learner) {
        const last = await lastFactPerRow(userId);
        expect(learner.plannerFactStreamPosition).toBe(await readPlannerFactStreamSequence(sql, userId));
        const sha = new Map<string, string>([
          ...learner.tasks.map((t) => [`t:${t.taskId}`, t.rowSha256] as [string, string]),
          ...learner.days.map((d) => [`d:${d.programDayId}`, d.rowSha256] as [string, string]),
        ]);
        expect(new Set(sha.keys())).toEqual(new Set(last.keys()));
        for (const [key, f] of last) expect(f.payload.rowSha256, key).toBe(sha.get(key));
        return;
      }
      if (res.nextAfterUserId === null) break;
      after = res.nextAfterUserId;
    }
    throw new Error("learner not found on any baseline page");
  }

  function isDeadlock(err: unknown): boolean {
    const e = err as { code?: string; message?: string };
    return e?.code === "40P01" || /deadlock/i.test(String(e?.message ?? err));
  }

  it("8 concurrent writers on ONE learner: both streams stay gapless and every row's last fact equals its baseline row", async () => {
    const userId = randomUUID();
    const dayA = randomUUID();
    const dayB = randomUUID();
    const mkTask = (programDayId: string, sortOrder: number) => ({
      id: randomUUID(),
      programDayId,
      userId,
      subjectKey: null,
      topicKey: null,
      type: "tekrar" as const,
      title: `W8-P eşzamanlı ${sortOrder}`,
      targetQuestions: null,
      status: "bekliyor" as const,
      cancelNote: null,
      carriedFromTaskId: null,
      carryCount: 0,
      sortOrder,
      completedAt: null,
    });
    const days: PlannerProgramDayDto[] = [
      { id: dayA, userId, date: "2026-08-01", dayNumber: 18, phase: "gelisim", isBuffer: false, isExamDay: false, isRestDay: false, note: null, closedAt: null, tasks: Array.from({ length: 64 }, (_, i) => mkTask(dayA, i + 1)) },
      { id: dayB, userId, date: "2026-08-02", dayNumber: 19, phase: "gelisim", isBuffer: false, isExamDay: false, isRestDay: false, note: null, closedAt: null, tasks: [] },
    ];
    await new PostgresPlannerRepository(sql).importProgram(userId, days);
    const before = await expectGapless(userId);

    const writers = Array.from({ length: 8 }, () => new PostgresPlannerRepository(scratch.connect(2)));
    const errors: unknown[] = [];
    await Promise.all(
      writers.map(async (repo, w) => {
        for (let i = 0; i < 8; i++) {
          const task = days[0].tasks[w * 8 + i];
          try {
            await repo.setTaskStatus(userId, task.id, i % 2 === 0 ? { status: "tamamlandi" } : { status: "iptal", cancelNote: `w8p-${w}-${i}` });
            await repo.appendTask(userId, "2026-08-02", { type: "tekrar", title: `W8-P ek ${w}-${i}` });
          } catch (err) {
            errors.push(err);
          }
        }
      }),
    );
    expect(errors).toEqual([]);
    const after = await expectGapless(userId);
    // one fact per written row: 64 status writes + 64 appends
    expect(after.facts - before.facts).toBe(128);
    await expectBaselineEqualsReplay(userId);
  }, 180_000);

  it("200 mixed concurrent writes over all eight writers: no deadlock, gapless streams, snapshot@W == replay(1..W)", async () => {
    const learners = [randomUUID(), randomUUID()];
    const base = new PostgresPlannerRepository(sql);
    for (const u of learners) await base.ensureProvisioned(u, "2026-07-15", curriculum);
    const progress = new InMemoryPlannerProgressProvider();
    const programs = new Map<string, PlannerProgramDayDto[]>();
    for (const u of learners) {
      const exported = await base.exportProgram(u);
      programs.set(u, exported.days);
      for (const d of exported.days) for (const t of d.tasks) progress.setTaskCount(t.id, (t.sortOrder * 7) % 50);
    }
    const pools = Array.from({ length: 4 }, () => new PostgresPlannerRepository(scratch.connect(5)));

    // deterministic op list (no Math.random): 200 ops cycling through the eight writers
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const ops: Array<(repo: PostgresPlannerRepository) => Promise<unknown>> = [];
    for (let i = 0; i < 200; i++) {
      const u = learners[i % 2];
      const days = programs.get(u)!;
      const d = days[rnd(days.length - 1)];
      const t = d.tasks.length > 0 ? d.tasks[rnd(d.tasks.length)] : undefined;
      switch (i % 8) {
        case 0:
          if (t) ops.push((r) => r.setTaskStatus(u, t.id, { status: "tamamlandi" }));
          break;
        case 1:
          ops.push((r) => r.appendTask(u, d.date, { type: "tekrar", title: `W8-P karışık ${i}` }));
          break;
        case 2:
          ops.push((r) => r.carryOverPendingTasks(u, d.date, progress));
          break;
        case 3:
          ops.push((r) => r.sealDay(u, d.date));
          break;
        case 4:
          ops.push((r) => r.reconcileTasks(u, d.tasks.map((x) => x.id), progress));
          break;
        case 5:
          ops.push((r) => r.declareRestDay(u, d.id));
          break;
        case 6:
          if (t) ops.push((r) => r.setTaskStatus(u, t.id, { status: "iptal", cancelNote: `w8p-${i}` }));
          break;
        default:
          ops.push((r) => r.importProgram(u, [d]));
          break;
      }
    }
    expect(ops.length).toBeGreaterThanOrEqual(190);

    const outcomes = await Promise.allSettled(ops.map((op, i) => op(pools[i % pools.length])));
    const failures = outcomes.filter((o): o is PromiseRejectedResult => o.status === "rejected").map((o) => o.reason);
    expect(failures.filter(isDeadlock), "no deadlock").toEqual([]);
    // the legitimate business refusals only (an already-declared rest day, a missing next day, a full day)
    for (const f of failures) expect(String((f as Error)?.message ?? f)).toMatch(/dinlenme günü|Ertesi gün|PLANNER_DAY_TASK_LIMIT|task limit|100/i);
    expect(outcomes.filter((o) => o.status === "fulfilled").length).toBeGreaterThan(100);

    for (const u of learners) {
      await expectGapless(u);
      await expectBaselineEqualsReplay(u);
    }
  }, 300_000);

  it("a fact is invisible to another connection until its write commits (late commit)", async () => {
    const repo = new PostgresPlannerRepository(sql);
    const userId = randomUUID();
    const dayId = randomUUID();
    await repo.importProgram(userId, [
      { id: dayId, userId, date: "2026-08-05", dayNumber: 22, phase: "temel", isBuffer: false, isExamDay: false, isRestDay: false, note: null, closedAt: null, tasks: [] },
    ]);
    const before = await readPlannerFactStreamSequence(sql, userId);
    const observer = scratch.connect(1);
    // a deferred trigger holds the write's COMMIT until the observer has looked
    await sql.unsafe(`
      CREATE OR REPLACE FUNCTION w8p_test_slow_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.title = 'w8p-slow-commit' THEN PERFORM pg_sleep(1.5); END IF;
        RETURN NULL;
      END $$
    `);
    await sql.unsafe(`DROP TRIGGER IF EXISTS w8p_test_slow_commit ON tasks`);
    await sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w8p_test_slow_commit AFTER INSERT ON tasks
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w8p_test_slow_commit()
    `);
    try {
      const write = repo.appendTask(userId, "2026-08-05", { type: "tekrar", title: "w8p-slow-commit" });
      await new Promise((r) => setTimeout(r, 600));
      const [{ n }] = await observer<{ n: number }[]>`
        SELECT count(*)::int AS n FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_facts'
      `;
      expect(Number(n)).toBe(before);
      expect(await readPlannerFactStreamSequence(observer, userId)).toBe(before);
      await write;
      expect(await readPlannerFactStreamSequence(observer, userId)).toBe(before + 1);
    } finally {
      await sql.unsafe(`DROP TRIGGER IF EXISTS w8p_test_slow_commit ON tasks`);
      await sql.unsafe(`DROP FUNCTION IF EXISTS w8p_test_slow_commit()`);
    }
  }, 60_000);
});
