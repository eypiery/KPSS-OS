/**
 * @fileoverview W4-L D6 — 100 tasks per program day is a DOMAIN rule (docs/architecture/W4L_PLANNER_SOURCE.md §6.1):
 *
 *  - `appendTask` refuses the 101st task with 409 CONFLICT + the typed detail `PLANNER_DAY_TASK_LIMIT_REACHED`,
 *    checked inside the transaction BEFORE the insert (nothing written, nothing emitted);
 *  - `importProgram` refuses a payload day with more than 100 tasks with 400 before any write, and a merge that
 *    would push an existing day past 100 with 409 (the whole import rolls back);
 *  - carry-over (`carryOverPendingTasks` and the `declareRestDay` carry) moves only as many tasks as fit into the
 *    target day; the rest stay `bekliyor` in their own day (NOT `devredildi`).
 *
 * Every write that does commit emits strictly valid events — no write fails at event time. Real HTTP server over the
 * real PostgreSQL repository (embedded PGlite under `npm test`). Synthetic learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PLANNER_DAY_MAX_TASKS,
  validatePlannerDayChangedEvent,
  type PlannerDayChangedEvent,
  type PlannerProgramDayDto,
} from "@kpss/contracts";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { InMemoryPlannerRepository } from "../adapters/in-memory-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../adapters/providers.js";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { MockPlannerClock } from "../domain/clock.js";
import { readPlannerStreamSequence } from "../events/planner-stream.js";
import {
  PLANNER_DAY_TASK_LIMIT,
  PLANNER_DAY_TASK_LIMIT_REACHED,
  PlannerDayTaskLimitError,
  remainingDayTaskCapacity,
} from "../domain/day-task-capacity.js";

const curriculum = new CanonicalPlannerCurriculumProvider();
const verifier = new TestTokenVerifier();
const APPENDER = randomUUID();
const IMPORTER = randomUUID();
const MERGER = randomUUID();
const TOKENS: Record<string, string> = {
  [APPENDER]: "w4l-capacity-jwt-appender",
  [IMPORTER]: "w4l-capacity-jwt-importer",
  [MERGER]: "w4l-capacity-jwt-merger",
};

let db: TestPostgresInstance;
let repo: PostgresPlannerRepository;
let app: PlannerAppInstance;
let base: string;

beforeAll(async () => {
  db = await createTestPlannerDatabase();
  repo = new PostgresPlannerRepository(db.sql);
  for (const [sub, token] of Object.entries(TOKENS)) verifier.registerMockToken(token, { sub, role: "authenticated" });
  await repo.ensureProvisioned(APPENDER, "2026-07-15", curriculum);
  app = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-w4l-capacity" },
    verifier,
    repository: repo,
    clock: new MockPlannerClock("2026-07-15"),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

async function footprint(userId: string): Promise<{ days: number; tasks: number; outbox: number; sequence: number }> {
  const [days] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM program_days WHERE user_id = ${userId}::uuid`;
  const [tasks] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tasks WHERE user_id = ${userId}::uuid`;
  const [outbox] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */`;
  return { days: Number(days.n), tasks: Number(tasks.n), outbox: Number(outbox.n), sequence: await readPlannerStreamSequence(db.sql, userId) };
}

/** The events a write emitted (stream positions after `before`), each asserted strictly valid. */
async function eventsAfter(userId: string, before: number): Promise<PlannerDayChangedEvent[]> {
  const rows = await db.sql<{ envelope: unknown }[]>`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */`;
  const events = rows
    .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as PlannerDayChangedEvent)
    .filter((e) => e.aggregateVersion > before)
    .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
  for (const e of events) expect(validatePlannerDayChangedEvent(e), `event #${e.aggregateVersion} strictly valid`).toBe(true);
  return events;
}

async function post(userId: string, path: string, body: unknown): Promise<{ status: number; code: string; details: Array<{ code?: string }> }> {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKENS[userId]}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { error?: { code?: string; details?: Array<{ code?: string }> } };
  return { status: res.status, code: String(json.error?.code ?? ""), details: json.error?.details ?? [] };
}

async function dayRow(userId: string, dayNumber: number): Promise<{ id: string; date: string }> {
  const [row] = await db.sql<{ id: string; date: string }[]>`
    SELECT id::text AS id, date::text AS date FROM program_days WHERE user_id = ${userId}::uuid AND day_number = ${dayNumber}
  `;
  if (!row) throw new Error(`day ${dayNumber} missing`);
  return row;
}

async function taskCount(userId: string, programDayId: string, status?: string): Promise<number> {
  const [row] =
    status === undefined
      ? await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tasks WHERE user_id = ${userId}::uuid AND program_day_id = ${programDayId}::uuid`
      : await db.sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM tasks
          WHERE user_id = ${userId}::uuid AND program_day_id = ${programDayId}::uuid AND status = ${status}
        `;
  return Number(row.n);
}

/** Top a day up to exactly `target` tasks with synthetic rows (some cancelled: every status counts). */
async function fillDayTo(userId: string, programDayId: string, target: number): Promise<void> {
  const missing = target - (await taskCount(userId, programDayId));
  expect(missing).toBeGreaterThanOrEqual(0);
  if (missing === 0) return;
  await db.sql`
    INSERT INTO tasks (user_id, program_day_id, type, title, status, cancel_note, sort_order)
    SELECT ${userId}::uuid, ${programDayId}::uuid, 'tekrar', 'Dolgu ' || g::text,
           CASE WHEN g % 2 = 0 THEN 'iptal' ELSE 'bekliyor' END,
           CASE WHEN g % 2 = 0 THEN 'dolgu' ELSE NULL END,
           1000 + g
    FROM generate_series(1, ${missing}::int) AS g
  `;
}

/** Add `n` pending (`bekliyor`) carry candidates to a day. */
async function addPending(userId: string, programDayId: string, n: number): Promise<void> {
  await db.sql`
    INSERT INTO tasks (user_id, program_day_id, type, title, sort_order)
    SELECT ${userId}::uuid, ${programDayId}::uuid, 'tekrar', 'Bekleyen ' || g::text, 2000 + g
    FROM generate_series(1, ${n}::int) AS g
  `;
}

function importedDay(
  userId: string,
  date: string,
  dayNumber: number,
  taskTotal: number,
  id: string = randomUUID(),
  sortOffset = 0,
): PlannerProgramDayDto {
  return {
    id,
    userId,
    date,
    dayNumber,
    phase: "temel",
    isBuffer: false,
    isExamDay: false,
    isRestDay: false,
    note: null,
    closedAt: null,
    tasks: Array.from({ length: taskTotal }, (_, i) => ({
      id: randomUUID(),
      programDayId: id,
      userId,
      subjectKey: null,
      topicKey: null,
      type: "tekrar" as const,
      title: `Görev ${i + 1}`,
      targetQuestions: null,
      status: "bekliyor" as const,
      cancelNote: null,
      carriedFromTaskId: null,
      carryCount: 0,
      sortOrder: sortOffset + i,
      completedAt: null,
    })),
  };
}

describe("W4-L D6 — the domain bound", () => {
  it("is the contract's per-day maximum and capacity never goes negative", () => {
    expect(PLANNER_DAY_TASK_LIMIT).toBe(PLANNER_DAY_MAX_TASKS);
    expect(PLANNER_DAY_TASK_LIMIT).toBe(100);
    expect(remainingDayTaskCapacity(0)).toBe(100);
    expect(remainingDayTaskCapacity(99)).toBe(1);
    expect(remainingDayTaskCapacity(100)).toBe(0);
    expect(remainingDayTaskCapacity(140)).toBe(0); // a legacy over-full day takes nothing
  });
});

describe("W4-L D6 — appendTask", () => {
  it("the 100th task is accepted; the 101st is a 409 CONFLICT with the typed detail, before any write", async () => {
    const day = await dayRow(APPENDER, 30);
    await fillDayTo(APPENDER, day.id, PLANNER_DAY_TASK_LIMIT - 1);

    const before = await footprint(APPENDER);
    const hundredth = await post(APPENDER, "/v1/planner/tasks/append", { type: "tekrar", title: "Yüzüncü", date: day.date });
    expect(hundredth.status).toBe(200);
    expect(await taskCount(APPENDER, day.id)).toBe(PLANNER_DAY_TASK_LIMIT);
    const events = await eventsAfter(APPENDER, before.sequence);
    expect(events).toHaveLength(1);
    expect(events[0].payload.tasks).toHaveLength(PLANNER_DAY_TASK_LIMIT);

    const full = await footprint(APPENDER);
    const refused = await post(APPENDER, "/v1/planner/tasks/append", { type: "tekrar", title: "Yüz birinci", date: day.date });
    expect(refused.status).toBe(409);
    expect(refused.code).toBe("CONFLICT");
    expect(refused.details.map((d) => d.code)).toEqual([PLANNER_DAY_TASK_LIMIT_REACHED]);
    expect(await footprint(APPENDER)).toEqual(full);
  });

  it("the repository itself refuses with the typed domain error (not an event-time failure)", async () => {
    const day = await dayRow(APPENDER, 30); // full from the previous test
    const before = await footprint(APPENDER);
    await expect(repo.appendTask(APPENDER, "2026-07-15", { type: "tekrar", title: "Doğrudan", date: day.date })).rejects.toBeInstanceOf(
      PlannerDayTaskLimitError,
    );
    expect(await footprint(APPENDER)).toEqual(before);
  });

  it("a dedupe hit on a full day is still answered (it adds nothing)", async () => {
    const day = await dayRow(APPENDER, 30);
    const res = await post(APPENDER, "/v1/planner/tasks/append", { type: "tekrar", title: "Yüzüncü", date: day.date, dedupeByTitle: true });
    expect(res.status).toBe(200);
    expect(await taskCount(APPENDER, day.id)).toBe(PLANNER_DAY_TASK_LIMIT);
  });

  it("the in-memory repository enforces the same bound", async () => {
    const memory = new InMemoryPlannerRepository();
    const userId = randomUUID();
    await memory.ensureProvisioned(userId, "2026-07-15", curriculum);
    const day = await memory.getProgramDay(userId, 30);
    if (!day) throw new Error("day 30 missing");
    for (let i = day.tasks.length; i < PLANNER_DAY_TASK_LIMIT; i++) {
      await memory.appendTask(userId, "2026-07-15", { type: "tekrar", title: `Görev ${i}`, date: day.date });
    }
    await expect(memory.appendTask(userId, "2026-07-15", { type: "tekrar", title: "Fazla", date: day.date })).rejects.toBeInstanceOf(
      PlannerDayTaskLimitError,
    );
  });
});

describe("W4-L D6 — importProgram", () => {
  it("a day of exactly 100 tasks imports; a day of 101 is a 400 (typed detail) before any write", async () => {
    const refused = await post(IMPORTER, "/v1/planner/import", {
      days: [importedDay(IMPORTER, "2026-08-01", 1, 3), importedDay(IMPORTER, "2026-08-02", 2, PLANNER_DAY_TASK_LIMIT + 1)],
    });
    expect(refused.status).toBe(400);
    expect(refused.details.map((d) => d.code)).toEqual([PLANNER_DAY_TASK_LIMIT_REACHED]);
    expect(await footprint(IMPORTER)).toEqual({ days: 0, tasks: 0, outbox: 0, sequence: 0 });

    const ok = await post(IMPORTER, "/v1/planner/import", { days: [importedDay(IMPORTER, "2026-08-02", 2, PLANNER_DAY_TASK_LIMIT)] });
    expect(ok.status).toBe(200);
    expect(await footprint(IMPORTER)).toEqual({ days: 1, tasks: PLANNER_DAY_TASK_LIMIT, outbox: 1, sequence: 1 });
    expect((await eventsAfter(IMPORTER, 0))[0].payload.tasks).toHaveLength(PLANNER_DAY_TASK_LIMIT);
  });

  it("a re-import that MERGES new tasks into an existing day past 100 is a 409 and rolls back entirely", async () => {
    const dayId = randomUUID();
    const first = await post(MERGER, "/v1/planner/import", { days: [importedDay(MERGER, "2026-08-05", 5, 60, dayId)] });
    expect(first.status).toBe(200);
    const before = await footprint(MERGER);
    // the same day id again with 60 NEW task ids at new sort orders (each payload day is within the bound; the merged
    // day would hold 120)
    const merged = await post(MERGER, "/v1/planner/import", {
      days: [importedDay(MERGER, "2026-08-06", 6, 2), importedDay(MERGER, "2026-08-05", 5, 60, dayId, 100)],
    });
    expect(merged.status).toBe(409);
    expect(merged.details.map((d) => d.code)).toEqual([PLANNER_DAY_TASK_LIMIT_REACHED]);
    expect(await footprint(MERGER)).toEqual(before);
  });
});

describe("W4-L D6 — carry-over moves only what fits", () => {
  it("carryOverPendingTasks fills the next day to exactly 100; the rest stay `bekliyor` (not `devredildi`); a re-run moves nothing", async () => {
    const userId = randomUUID();
    await repo.ensureProvisioned(userId, "2026-07-15", curriculum);
    const progress = new InMemoryPlannerProgressProvider();
    const closing = await dayRow(userId, 40);
    const next = await dayRow(userId, 41);
    await addPending(userId, closing.id, 5);
    const pendingBefore = await taskCount(userId, closing.id, "bekliyor");
    expect(pendingBefore).toBeGreaterThanOrEqual(5);
    await fillDayTo(userId, next.id, PLANNER_DAY_TASK_LIMIT - 2);

    const before = await readPlannerStreamSequence(db.sql, userId);
    expect(await repo.carryOverPendingTasks(userId, closing.date, progress)).toBe(2);
    expect(await taskCount(userId, next.id)).toBe(PLANNER_DAY_TASK_LIMIT);
    expect(await taskCount(userId, closing.id, "devredildi")).toBe(2);
    expect(await taskCount(userId, closing.id, "bekliyor")).toBe(pendingBefore - 2);
    const events = await eventsAfter(userId, before);
    expect(events.map((e) => e.payload.programDayId)).toEqual([closing.id, next.id]);
    expect(events[1].payload.tasks).toHaveLength(PLANNER_DAY_TASK_LIMIT);

    const rerunFrom = await readPlannerStreamSequence(db.sql, userId);
    expect(await repo.carryOverPendingTasks(userId, closing.date, progress)).toBe(0);
    expect(await taskCount(userId, closing.id, "bekliyor")).toBe(pendingBefore - 2);
    expect(await eventsAfter(userId, rerunFrom)).toEqual([]);
  });

  it("carryOverPendingTasks into a FULL day moves nothing, marks nothing and emits nothing", async () => {
    const userId = randomUUID();
    await repo.ensureProvisioned(userId, "2026-07-15", curriculum);
    const closing = await dayRow(userId, 42);
    const next = await dayRow(userId, 43);
    await addPending(userId, closing.id, 3);
    const pendingBefore = await taskCount(userId, closing.id, "bekliyor");
    await fillDayTo(userId, next.id, PLANNER_DAY_TASK_LIMIT);
    const before = await readPlannerStreamSequence(db.sql, userId);
    expect(await repo.carryOverPendingTasks(userId, closing.date, new InMemoryPlannerProgressProvider())).toBe(0);
    expect(await taskCount(userId, closing.id, "bekliyor")).toBe(pendingBefore);
    expect(await taskCount(userId, closing.id, "devredildi")).toBe(0);
    expect(await eventsAfter(userId, before)).toEqual([]);
  });

  it("declareRestDay carries only what fits; the rest stay `bekliyor` on the rest day; the write commits with valid events", async () => {
    const userId = randomUUID();
    await repo.ensureProvisioned(userId, "2026-07-15", curriculum);
    const rest = await dayRow(userId, 50);
    const next = await dayRow(userId, 51);
    await addPending(userId, rest.id, 4);
    const pendingBefore = await taskCount(userId, rest.id, "bekliyor");
    await fillDayTo(userId, next.id, PLANNER_DAY_TASK_LIMIT - 1);

    const before = await readPlannerStreamSequence(db.sql, userId);
    await repo.declareRestDay(userId, rest.id);
    expect(await taskCount(userId, next.id)).toBe(PLANNER_DAY_TASK_LIMIT);
    expect(await taskCount(userId, rest.id, "devredildi")).toBe(1);
    expect(await taskCount(userId, rest.id, "bekliyor")).toBe(pendingBefore - 1);
    const events = await eventsAfter(userId, before);
    expect(events.map((e) => e.payload.programDayId)).toEqual([rest.id, next.id]);
    expect(events[0].payload.isRestDay).toBe(true);
    expect(events[1].payload.tasks).toHaveLength(PLANNER_DAY_TASK_LIMIT);
  });

  it("declareRestDay with a FULL next day still declares the rest day and keeps every pending task `bekliyor`", async () => {
    const userId = randomUUID();
    await repo.ensureProvisioned(userId, "2026-07-15", curriculum);
    const rest = await dayRow(userId, 52);
    const next = await dayRow(userId, 53);
    await addPending(userId, rest.id, 2);
    const pendingBefore = await taskCount(userId, rest.id, "bekliyor");
    await fillDayTo(userId, next.id, PLANNER_DAY_TASK_LIMIT);
    const before = await readPlannerStreamSequence(db.sql, userId);
    await repo.declareRestDay(userId, rest.id);
    expect(await taskCount(userId, rest.id, "bekliyor")).toBe(pendingBefore);
    expect(await taskCount(userId, next.id)).toBe(PLANNER_DAY_TASK_LIMIT);
    const events = await eventsAfter(userId, before);
    expect(events.map((e) => e.payload.programDayId)).toEqual([rest.id]);
  });
});
