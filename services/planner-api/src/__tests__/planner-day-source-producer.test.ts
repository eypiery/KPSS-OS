/**
 * @fileoverview W4-L — the Planner PRODUCER of `planner.day.changed` v1
 * (docs/architecture/W4L_PLANNER_SOURCE.md §3).
 *
 * Proves, against the real PostgreSQL repository (embedded PGlite under `npm test`,
 * a live PostgreSQL when `TEST_PLANNER_DATABASE_URL` is set), that EVERY one of the
 * eight write paths emits — in its OWN transaction — exactly one strictly valid event
 * per DISTINCT changed program day (ascending date, gapless learner stream sequence,
 * payload = the day's complete state after the write), emits NOTHING when nothing
 * changed, and rolls the event, the sequence and the write back together. Synthetic
 * learners only.
 *
 * The expected day states are NEVER built with the production row → state mapper
 * (`events/planner-day-state.ts`): they come from explicitly written fixture objects, or
 * from this file's OWN raw-SQL read of the planner tables with a hand-written column →
 * field mapping, so a wrong field mapping in the producer fails here.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  PLANNER_DAY_CHANGED_AGGREGATE_TYPE,
  PLANNER_DAY_CHANGED_EVENT_TYPE,
  PLANNER_DAY_CHANGED_PRODUCER,
  validatePlannerDayChangedEvent,
  type PlannerDayChangedEvent,
  type PlannerDayState,
  type PlannerPhase,
  type PlannerProgramDayDto,
  type PlannerTaskStatus,
  type PlannerTaskType,
} from "@kpss/contracts";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../adapters/providers.js";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { emitPlannerDayChanges } from "../events/planner-day-change-emitter.js";
import { createRootPlannerEventContext } from "../events/event-write-context.js";
import { MockPlannerClock } from "../domain/clock.js";
import { readPlannerStreamSequence } from "../events/planner-stream.js";
import { runPlannerMigrations } from "../db/migrate.js";

const curriculum = new CanonicalPlannerCurriculumProvider();

let db: TestPostgresInstance;
let repo: PostgresPlannerRepository;

beforeAll(async () => {
  db = await createTestPlannerDatabase();
  repo = new PostgresPlannerRepository(db.sql);
});

afterAll(async () => {
  await db?.close();
});

/** Every outbox event of the learner, in stream order. */
async function eventsOf(userId: string): Promise<PlannerDayChangedEvent[]> {
  const rows = await db.sql<{ envelope: unknown; event_type: string; aggregate_type: string; aggregate_id: string; contract_version: string }[]>`
    SELECT envelope, event_type, aggregate_type, aggregate_id, contract_version
    FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */
  `;
  const events = rows.map((r) => {
    const env = (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as PlannerDayChangedEvent;
    // the redundant source columns agree with the envelope
    expect(r.event_type).toBe(env.type);
    expect(r.aggregate_type).toBe(env.aggregateType);
    expect(r.aggregate_id).toBe(env.aggregateId);
    expect(r.contract_version).toBe(env.version);
    return env;
  });
  return events.sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

interface RawDayRow {
  id: string;
  user_id: string;
  day: string;
  day_number: number;
  phase: string;
  is_buffer: boolean;
  is_rest_day: boolean;
  is_exam_day: boolean;
  closed_at: string | null;
}

interface RawTaskRow {
  id: string;
  type: string;
  status: string;
  title: string;
  subject_key: string | null;
  topic_key: string | null;
  target_questions: number | null;
  carried_from_task_id: string | null;
  sort_order: number;
}

/**
 * The day's complete state as the database holds it NOW — an INDEPENDENT oracle: this file's own
 * `SELECT` of the raw planner columns (every column of interest, including the ones the contract
 * derives from) and a hand-written column → field mapping. It shares NO code with the producer's
 * mapper, so a swapped / mis-derived field there makes the producer's payload differ from this.
 */
async function sourceDayState(userId: string, programDayId: string): Promise<PlannerDayState> {
  const days = await db.sql<RawDayRow[]>`
    SELECT id::text AS id, user_id::text AS user_id, to_char(date, 'YYYY-MM-DD') AS day, day_number, phase,
           is_buffer, is_rest_day, is_exam_day, closed_at::text AS closed_at
    FROM program_days WHERE id = ${programDayId}::uuid
  `;
  expect(days, `program day ${programDayId}`).toHaveLength(1);
  const d = days[0];
  expect(d.user_id).toBe(userId);
  const tasks = await db.sql<RawTaskRow[]>`
    SELECT id::text AS id, type, status, title, subject_key, topic_key, target_questions,
           carried_from_task_id::text AS carried_from_task_id, sort_order
    FROM tasks WHERE program_day_id = ${programDayId}::uuid AND user_id = ${userId}::uuid
    ORDER BY sort_order ASC, id ASC
  `;
  return {
    userId: d.user_id,
    programDayId: d.id,
    date: d.day,
    dayNumber: Number(d.day_number),
    phase: d.phase as PlannerPhase,
    isBuffer: d.is_buffer,
    isRestDay: d.is_rest_day,
    isExamDay: d.is_exam_day,
    closed: d.closed_at !== null,
    tasks: tasks.map((t) => ({
      taskId: t.id,
      type: t.type as PlannerTaskType,
      status: t.status as PlannerTaskStatus,
      title: t.title,
      subjectKey: t.subject_key,
      topicKey: t.topic_key,
      targetQuestions: t.target_questions === null ? null : Number(t.target_questions),
      carried: t.carried_from_task_id !== null,
      sortOrder: Number(t.sort_order),
    })),
  };
}

/**
 * Assert the learner's WHOLE stream is gapless 1..N, every event strictly valid and
 * stream-keyed by the learner, and the stream row equals N. Returns the events.
 */
async function expectGaplessStream(userId: string): Promise<PlannerDayChangedEvent[]> {
  const events = await eventsOf(userId);
  events.forEach((e, i) => {
    expect(validatePlannerDayChangedEvent(e), `event #${i + 1} strictly valid`).toBe(true);
    expect(e.aggregateVersion).toBe(i + 1);
    expect(e.type).toBe(PLANNER_DAY_CHANGED_EVENT_TYPE);
    expect(e.version).toBe("1.0.0");
    expect(e.producer).toBe(PLANNER_DAY_CHANGED_PRODUCER);
    expect(e.aggregateType).toBe(PLANNER_DAY_CHANGED_AGGREGATE_TYPE);
    expect(e.aggregateId).toBe(userId);
    expect(e.payload.userId).toBe(userId);
    const sorted = [...e.payload.tasks].sort((a, b) => a.sortOrder - b.sortOrder || (a.taskId < b.taskId ? -1 : 1));
    expect(e.payload.tasks.map((t) => t.taskId)).toEqual(sorted.map((t) => t.taskId));
  });
  expect(await readPlannerStreamSequence(db.sql, userId)).toBe(events.length);
  return events;
}

/** The events a write emitted: everything after the stream position captured before it. */
async function emittedBy(userId: string, write: () => Promise<unknown>): Promise<PlannerDayChangedEvent[]> {
  const before = await readPlannerStreamSequence(db.sql, userId);
  await write();
  const all = await expectGaplessStream(userId);
  return all.filter((e) => e.aggregateVersion > before);
}

async function provisioned(): Promise<string> {
  const userId = randomUUID();
  await repo.ensureProvisioned(userId, "2026-07-15", curriculum);
  return userId;
}

async function dayByNumber(userId: string, dayNumber: number): Promise<PlannerProgramDayDto> {
  const day = await repo.getProgramDay(userId, dayNumber);
  if (!day) throw new Error(`day ${dayNumber} missing`);
  return day;
}

/** The first program day at or after `from` that has at least one task (some canonical days have none). */
async function dayWithTasks(userId: string, from: number): Promise<PlannerProgramDayDto> {
  for (let n = from; n < 82; n++) {
    const day = await dayByNumber(userId, n);
    if (day.tasks.length > 0) return day;
  }
  throw new Error("no program day with tasks");
}

describe("W4-L producer — schema", () => {
  it("the Planner DB holds exactly its two business tables plus the delivery-only outbox, the learner stream and the W8 planner_fact_stream / domain_outbox_platform_delivery", async () => {
    const tables = await db.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    expect(tables.map((t) => t.table_name).sort()).toEqual(["domain_outbox", "domain_outbox_platform_delivery", "planner_fact_stream", "planner_stream", "program_days", "tasks"]);
  });

  it("the migration is idempotent (re-running it keeps every row, sequence and constraint)", async () => {
    const userId = await provisioned();
    const before = await eventsOf(userId);
    await runPlannerMigrations(db.sql);
    expect(await eventsOf(userId)).toEqual(before);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(82);
    await expect(db.sql`INSERT INTO planner_stream (user_id, last_sequence) VALUES (${randomUUID()}::uuid, -1)`).rejects.toThrow();
  });
});

describe("W4-L producer — ensureProvisioned", () => {
  it("emits one event per created program day (82), ascending date, gapless 1..82, each the day's complete state", async () => {
    const userId = randomUUID();
    const events = await emittedBy(userId, () => repo.ensureProvisioned(userId, "2026-07-15", curriculum));
    expect(events).toHaveLength(82);
    expect(events.map((e) => e.aggregateVersion)).toEqual(Array.from({ length: 82 }, (_, i) => i + 1));
    const dates = events.map((e) => e.payload.date);
    expect(dates).toEqual([...dates].sort());
    expect(new Set(events.map((e) => e.payload.programDayId)).size).toBe(82);
    expect(events.reduce((n, e) => n + e.payload.tasks.length, 0)).toBe(399);
    for (const e of events) {
      expect(e.payload).toEqual(await sourceDayState(userId, e.payload.programDayId));
    }
  });

  it("an already-provisioned learner emits nothing (no sequence consumed)", async () => {
    const userId = await provisioned();
    const events = await emittedBy(userId, async () => {
      expect((await repo.ensureProvisioned(userId, "2026-07-15", curriculum)).status).toBe("already_provisioned");
    });
    expect(events).toEqual([]);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(82);
  });

  it("a learner outside the exam window emits nothing and has no stream row", async () => {
    const userId = randomUUID();
    expect((await repo.ensureProvisioned(userId, "2027-01-01", curriculum)).status).toBe("outside_exam_window");
    expect(await eventsOf(userId)).toEqual([]);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(0);
  });
});

describe("W4-L producer — setTaskStatus", () => {
  it("a status change emits exactly one event for the task's day; the same status again emits nothing", async () => {
    const userId = await provisioned();
    const day = await dayWithTasks(userId, 2);
    const task = day.tasks[0];

    const changed = await emittedBy(userId, () => repo.setTaskStatus(userId, task.id, { status: "tamamlandi" }));
    expect(changed).toHaveLength(1);
    expect(changed[0].aggregateVersion).toBe(83);
    expect(changed[0].payload.programDayId).toBe(day.id);
    expect(changed[0].payload.tasks.find((t) => t.taskId === task.id)?.status).toBe("tamamlandi");
    expect(changed[0].payload).toEqual(await sourceDayState(userId, day.id));

    const same = await emittedBy(userId, () => repo.setTaskStatus(userId, task.id, { status: "tamamlandi" }));
    expect(same).toEqual([]);
  });

  it("a cancel carries the status but never the cancel note (no free text beyond title)", async () => {
    const userId = await provisioned();
    const task = (await dayWithTasks(userId, 3)).tasks[0];
    const [event] = await emittedBy(userId, () =>
      repo.setTaskStatus(userId, task.id, { status: "iptal", cancelNote: "w4l-secret-cancel-note" }),
    );
    expect(event.payload.tasks.find((t) => t.taskId === task.id)?.status).toBe("iptal");
    expect(JSON.stringify(event)).not.toContain("w4l-secret-cancel-note");
  });

  it("an unknown task throws and emits nothing", async () => {
    const userId = await provisioned();
    const events = await emittedBy(userId, async () => {
      await expect(repo.setTaskStatus(userId, randomUUID(), { status: "tamamlandi" })).rejects.toThrow();
    });
    expect(events).toEqual([]);
  });
});

describe("W4-L producer — declareRestDay", () => {
  it("emits the rest day and the next day (which received carried tasks), ascending date", async () => {
    const userId = await provisioned();
    const day = await dayWithTasks(userId, 4);
    const next = await dayByNumber(userId, day.dayNumber + 1);
    const pending = day.tasks.filter((t) => t.status === "bekliyor");
    expect(pending.length).toBeGreaterThan(0);

    const events = await emittedBy(userId, () => repo.declareRestDay(userId, day.id));
    expect(events.map((e) => e.payload.programDayId)).toEqual([day.id, next.id]);
    expect(events[0].payload.isRestDay).toBe(true);
    expect(events[0].payload.tasks.every((t) => t.status !== "bekliyor")).toBe(true);
    expect(events[1].payload.tasks.filter((t) => t.carried)).toHaveLength(pending.length);
    for (const e of events) expect(e.payload).toEqual(await sourceDayState(userId, e.payload.programDayId));
  });

  it("a rest day with nothing pending emits only the rest day itself", async () => {
    const userId = await provisioned();
    const day = await dayByNumber(userId, 6);
    for (const t of day.tasks) await repo.setTaskStatus(userId, t.id, { status: "tamamlandi" });
    const events = await emittedBy(userId, () => repo.declareRestDay(userId, day.id));
    expect(events.map((e) => e.payload.programDayId)).toEqual([day.id]);
  });

  it("a refused rest day (already declared) rolls back and emits nothing", async () => {
    const userId = await provisioned();
    const day = await dayByNumber(userId, 7);
    await repo.declareRestDay(userId, day.id);
    const events = await emittedBy(userId, async () => {
      await expect(repo.declareRestDay(userId, day.id)).rejects.toThrow();
    });
    expect(events).toEqual([]);
  });
});

describe("W4-L producer — carryOverPendingTasks / sealDay (nightly closing)", () => {
  it("carryover emits the closing day and the receiving day; a re-run carries nothing and emits nothing", async () => {
    const userId = await provisioned();
    const progress = new InMemoryPlannerProgressProvider();
    const day = await dayWithTasks(userId, 8);
    const next = await dayByNumber(userId, day.dayNumber + 1);

    let carried = 0;
    const events = await emittedBy(userId, async () => {
      carried = await repo.carryOverPendingTasks(userId, day.date, progress);
    });
    expect(carried).toBeGreaterThan(0);
    expect(events.map((e) => e.payload.programDayId)).toEqual([day.id, next.id]);
    expect(events[0].payload.tasks.filter((t) => t.status === "devredildi")).toHaveLength(carried);
    expect(events[1].payload.tasks.filter((t) => t.carried)).toHaveLength(carried);
    for (const e of events) expect(e.payload).toEqual(await sourceDayState(userId, e.payload.programDayId));

    const rerun = await emittedBy(userId, async () => {
      expect(await repo.carryOverPendingTasks(userId, day.date, progress)).toBe(0);
    });
    expect(rerun).toEqual([]);
  });

  it("sealDay emits the sealed day (closed=true); sealing it again emits nothing", async () => {
    const userId = await provisioned();
    const day = await dayByNumber(userId, 10);
    const sealed = await emittedBy(userId, async () => {
      expect(await repo.sealDay(userId, day.date)).toBe(true);
    });
    expect(sealed).toHaveLength(1);
    expect(sealed[0].payload).toMatchObject({ programDayId: day.id, closed: true });
    expect(sealed[0].payload).toEqual(await sourceDayState(userId, day.id));

    const again = await emittedBy(userId, async () => {
      expect(await repo.sealDay(userId, day.date)).toBe(false);
    });
    expect(again).toEqual([]);
    const absent = await emittedBy(userId, async () => {
      expect(await repo.sealDay(userId, "2025-01-01")).toBe(false);
    });
    expect(absent).toEqual([]);
  });
});

describe("W4-L producer — reconcileTasks", () => {
  it("emits only when a soru_cozumu task's derived status really changes, in both directions", async () => {
    const userId = await provisioned();
    const progress = new InMemoryPlannerProgressProvider();
    let soru: { id: string; target: number; dayId: string } | null = null;
    for (let n = 1; n <= 82 && !soru; n++) {
      const d = await dayByNumber(userId, n);
      const t = d.tasks.find((x) => x.type === "soru_cozumu" && x.targetQuestions !== null);
      if (t) soru = { id: t.id, target: t.targetQuestions as number, dayId: d.id };
    }
    expect(soru).not.toBeNull();
    const { id, target, dayId } = soru!;

    progress.setTaskCount(id, target);
    const completed = await emittedBy(userId, async () => {
      const res = await repo.reconcileTasks(userId, [id], progress);
      expect(res.reconciled).toEqual([{ taskId: id, status: "tamamlandi", changed: true }]);
    });
    expect(completed.map((e) => e.payload.programDayId)).toEqual([dayId]);
    expect(completed[0].payload.tasks.find((t) => t.taskId === id)?.status).toBe("tamamlandi");
    expect(completed[0].payload).toEqual(await sourceDayState(userId, dayId));

    const noop = await emittedBy(userId, async () => {
      const res = await repo.reconcileTasks(userId, [id], progress);
      expect(res.reconciled[0].changed).toBe(false);
    });
    expect(noop).toEqual([]);

    progress.setTaskCount(id, 0);
    const reopened = await emittedBy(userId, () => repo.reconcileTasks(userId, [id], progress));
    expect(reopened).toHaveLength(1);
    expect(reopened[0].payload.tasks.find((t) => t.taskId === id)?.status).toBe("bekliyor");
  });
});

describe("W4-L producer — appendTask", () => {
  it("an appended task emits its day carrying EXACTLY the written task fields; a dedupe hit emits nothing", async () => {
    const userId = await provisioned();
    const day = await dayByNumber(userId, 11);
    const input = {
      type: "deneme_analizi" as const,
      title: "W4-L analiz — İş/Güç",
      subjectKey: "matematik",
      topicKey: "w4l-topic",
      targetQuestions: 37,
      date: day.date,
      dedupeByTitle: true,
    };
    let appendedId = "";
    const appended = await emittedBy(userId, async () => {
      appendedId = (await repo.appendTask(userId, "2026-07-15", input)).id;
    });
    expect(appended).toHaveLength(1);
    expect(appended[0].payload.programDayId).toBe(day.id);
    const maxSortBefore = Math.max(0, ...day.tasks.map((t) => t.sortOrder));
    // explicitly written expectation (every field from the INPUT, the documented defaults and the documented sort rule)
    expect(appended[0].payload.tasks.find((t) => t.taskId === appendedId)).toEqual({
      taskId: appendedId,
      type: "deneme_analizi",
      status: "bekliyor",
      title: "W4-L analiz — İş/Güç",
      subjectKey: "matematik",
      topicKey: "w4l-topic",
      targetQuestions: 37,
      carried: false,
      sortOrder: maxSortBefore + 1,
    });
    expect(appended[0].payload).toMatchObject({ userId, date: day.date, dayNumber: 11, closed: false });
    expect(appended[0].payload.tasks).toHaveLength(day.tasks.length + 1);
    expect(appended[0].payload).toEqual(await sourceDayState(userId, day.id));

    const dedupe = await emittedBy(userId, () => repo.appendTask(userId, "2026-07-15", input));
    expect(dedupe).toEqual([]);
  });
});

describe("W4-L producer — importProgram", () => {
  function syntheticProgram(userId: string): PlannerProgramDayDto[] {
    const mk = (date: string, dayNumber: number): PlannerProgramDayDto => {
      const id = randomUUID();
      return {
        id,
        userId,
        date,
        dayNumber,
        phase: "temel",
        isBuffer: false,
        isExamDay: false,
        isRestDay: false,
        note: "w4l-private-day-note",
        closedAt: null,
        tasks: [2, 1].map((sortOrder) => ({
          id: randomUUID(),
          programDayId: id,
          userId,
          subjectKey: null,
          topicKey: null,
          type: "tekrar" as const,
          title: `Görev ${sortOrder}`,
          targetQuestions: null,
          status: "bekliyor" as const,
          cancelNote: null,
          carriedFromTaskId: null,
          carryCount: 0,
          sortOrder,
          completedAt: null,
        })),
      };
    };
    // deliberately NOT in date order: the events must still be ascending by date
    return [mk("2026-08-02", 2), mk("2026-08-01", 1)];
  }

  it("emits one event per imported day ascending by date; a re-import emits nothing; a new task in an existing day emits that day", async () => {
    const userId = randomUUID();
    const program = syntheticProgram(userId);
    const events = await emittedBy(userId, () => repo.importProgram(userId, program));
    expect(events.map((e) => e.payload.date)).toEqual(["2026-08-01", "2026-08-02"]);
    expect(events[0].payload.tasks.map((t) => t.sortOrder)).toEqual([1, 2]);
    expect(JSON.stringify(events)).not.toContain("w4l-private-day-note");

    const reimport = await emittedBy(userId, async () => {
      expect(await repo.importProgram(userId, program)).toEqual({ daysImported: 0, tasksImported: 0 });
    });
    expect(reimport).toEqual([]);

    const day = program[0];
    const extra = { ...day.tasks[0], id: randomUUID(), sortOrder: 3, title: "Görev 3" };
    const grown = await emittedBy(userId, () => repo.importProgram(userId, [{ ...day, tasks: [...day.tasks, extra] }]));
    expect(grown.map((e) => e.payload.programDayId)).toEqual([day.id]);
    expect(grown[0].payload.tasks).toHaveLength(3);
  });

  it("every day / task field reaches the payload from ITS OWN column (distinct values per field, explicit expected objects)", async () => {
    const userId = randomUUID();
    // fresh ids (re-runnable on a live DB), sorted so the expected task order (sortOrder, then taskId) is known
    const [day1, day2] = [randomUUID(), randomUUID()];
    const [t1, t2, t3, t4] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()].sort();
    const base = { userId, note: "w4l-private-note", tasks: [] };
    const taskBase = { userId, cancelNote: null, carriedFromTaskId: null, carryCount: 0, completedAt: null };
    // every boolean differs from its neighbours, so a swapped flag cannot pass unnoticed
    const program: PlannerProgramDayDto[] = [
      {
        ...base,
        id: day2,
        date: "2026-08-04",
        dayNumber: 41,
        phase: "taper",
        isBuffer: false,
        isExamDay: true,
        isRestDay: false,
        closedAt: null,
        tasks: [
          { ...taskBase, id: t3, programDayId: day2, subjectKey: null, topicKey: null, type: "yanlis_analizi", title: "Yanlış analizi", targetQuestions: null, status: "iptal", cancelNote: "w4l-private-cancel", sortOrder: 9 },
          {
            ...taskBase,
            id: t4,
            programDayId: day2,
            subjectKey: "tarih",
            topicKey: "osmanli",
            type: "konu_calisma",
            title: "Devralınan konu",
            targetQuestions: 0,
            status: "bekliyor",
            carriedFromTaskId: t1,
            carryCount: 1,
            sortOrder: 9,
          },
        ],
      },
      {
        ...base,
        id: day1,
        date: "2026-08-03",
        dayNumber: 40,
        phase: "gelisim",
        isBuffer: true,
        isExamDay: false,
        isRestDay: true,
        closedAt: "2026-08-03T21:00:00.000Z",
        tasks: [
          { ...taskBase, id: t2, programDayId: day1, subjectKey: "matematik", topicKey: "problemler", type: "soru_cozumu", title: "Problemler — 40 soru", targetQuestions: 40, status: "tamamlandi", completedAt: "2026-08-03T10:00:00.000Z", sortOrder: 5 },
          { ...taskBase, id: t1, programDayId: day1, subjectKey: "turkce", topicKey: null, type: "tekrar", title: "Paragraf", targetQuestions: 12, status: "devredildi", sortOrder: -7 },
        ],
      },
    ];

    const events = await emittedBy(userId, () => repo.importProgram(userId, program));
    expect(events.map((e) => e.payload)).toEqual([
      {
        userId,
        programDayId: day1,
        date: "2026-08-03",
        dayNumber: 40,
        phase: "gelisim",
        isBuffer: true,
        isRestDay: true,
        isExamDay: false,
        closed: true,
        tasks: [
          // listed in the fixture AFTER t2, ordered BEFORE it by sortOrder (-7 < 5)
          { taskId: t1, type: "tekrar", status: "devredildi", title: "Paragraf", subjectKey: "turkce", topicKey: null, targetQuestions: 12, carried: false, sortOrder: -7 },
          { taskId: t2, type: "soru_cozumu", status: "tamamlandi", title: "Problemler — 40 soru", subjectKey: "matematik", topicKey: "problemler", targetQuestions: 40, carried: false, sortOrder: 5 },
        ],
      },
      {
        userId,
        programDayId: day2,
        date: "2026-08-04",
        dayNumber: 41,
        phase: "taper",
        isBuffer: false,
        isRestDay: false,
        isExamDay: true,
        closed: false,
        tasks: [
          // equal sortOrder 9 (an initial and a carried task may share it): ordered by taskId (t3 < t4)
          { taskId: t3, type: "yanlis_analizi", status: "iptal", title: "Yanlış analizi", subjectKey: null, topicKey: null, targetQuestions: null, carried: false, sortOrder: 9 },
          { taskId: t4, type: "konu_calisma", status: "bekliyor", title: "Devralınan konu", subjectKey: "tarih", topicKey: "osmanli", targetQuestions: 0, carried: true, sortOrder: 9 },
        ],
      },
    ]);
    // no free text beyond titles, no timestamps, no carry-chain id
    const wire = JSON.stringify(events.map((e) => e.payload));
    for (const leaked of ["w4l-private-note", "w4l-private-cancel", "2026-08-03T21:00", "2026-08-03T10:00"]) expect(wire).not.toContain(leaked);
    expect(wire.split(t1)).toHaveLength(2); // t1 appears once (as itself), never as t4's source
    // and the independent raw-SQL oracle agrees with the explicit expectation
    for (const e of events) expect(e.payload).toEqual(await sourceDayState(userId, e.payload.programDayId));
  });
});

describe("W4-L D5 — existing data never blocks a learner (a stored title over 200 code points is truncated on the wire)", () => {
  async function storedTitles(userId: string, programDayId: string): Promise<Map<string, string>> {
    const rows = await db.sql<{ id: string; title: string }[]>`
      SELECT id::text AS id, title FROM tasks WHERE user_id = ${userId}::uuid AND program_day_id = ${programDayId}::uuid
    `;
    return new Map(rows.map((r) => [r.id, r.title]));
  }

  it("appendTask with a title over 200 code points (bypassing the route guard) now COMMITS; the event carries the first 200 code points, the row keeps the full title", async () => {
    const userId = await provisioned();
    const day = await dayByNumber(userId, 12);
    const long = "x".repeat(201);
    const events = await emittedBy(userId, () => repo.appendTask(userId, "2026-07-15", { type: "tekrar", title: long, date: day.date }));
    expect(events).toHaveLength(1);
    expect((await dayByNumber(userId, 12)).tasks).toHaveLength(day.tasks.length + 1);
    const appended = (await dayByNumber(userId, 12)).tasks.find((t) => !day.tasks.some((o) => o.id === t.id));
    expect(appended).toBeDefined();
    const wire = events[0].payload.tasks.find((t) => t.taskId === appended?.id);
    expect(wire?.title).toBe("x".repeat(200));
    expect((await storedTitles(userId, day.id)).get(String(appended?.id))).toBe(long); // the owner's row is unchanged
  });

  it("a day holding a pre-contract long title (astral + Turkish) no longer blocks a status change: truncation keeps whole code points", async () => {
    const userId = await provisioned();
    const day = await dayWithTasks(userId, 14);
    // 199 Turkish 'ş' then astral characters: a UTF-16 cut at 200 units would split the first surrogate pair
    const legacy = "ş".repeat(199) + "\u{1F4DA}".repeat(300);
    const [inserted] = await db.sql<{ id: string }[]>`
      INSERT INTO tasks (user_id, program_day_id, type, title, sort_order)
      VALUES (${userId}::uuid, ${day.id}::uuid, 'tekrar', ${legacy}, 98)
      RETURNING id::text AS id
    `;
    const task = day.tasks[0];
    const events = await emittedBy(userId, () => repo.setTaskStatus(userId, task.id, { status: "tamamlandi" }));
    expect(events).toHaveLength(1);
    expect(events[0].payload.tasks.find((t) => t.taskId === task.id)?.status).toBe("tamamlandi");
    const wireTitle = events[0].payload.tasks.find((t) => t.taskId === inserted.id)?.title ?? "";
    expect(wireTitle).toBe("ş".repeat(199) + "\u{1F4DA}");
    expect(Array.from(wireTitle)).toHaveLength(200);
    expect(wireTitle.length).toBe(201); // 199 BMP units + one surrogate PAIR — never a lone half
    expect((await storedTitles(userId, day.id)).get(inserted.id)).toBe(legacy);
  });
});

describe("W4-L producer — atomicity (the event, the sequence and the write commit or roll back together)", () => {

  /**
   * A failure AFTER the event was emitted — at COMMIT, from a DEFERRED constraint trigger on the business
   * table — must take the already-inserted outbox row down with the write. It could only survive if the
   * event had been written outside the write transaction (another connection / an autocommit statement).
   */
  async function withCommitTimeFailure(run: () => Promise<void>): Promise<void> {
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4l_test_fail_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.title = 'w4l-fail-at-commit' OR NEW.cancel_note = 'w4l-fail-at-commit' THEN
          RAISE EXCEPTION 'w4l-fail-at-commit: injected commit-time failure';
        END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4l_test_fail_at_commit ON tasks`);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w4l_test_fail_at_commit AFTER INSERT OR UPDATE ON tasks
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w4l_test_fail_at_commit()
    `);
    try {
      await run();
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4l_test_fail_at_commit ON tasks`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4l_test_fail_at_commit()`);
    }
  }

  async function outboxCount(userId: string): Promise<number> {
    const [row] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */`;
    return Number(row.n);
  }

  it("a commit-time failure AFTER the emit (insert path) leaves no outbox row, no task and no consumed sequence", async () => {
    const userId = await provisioned();
    const day = await dayByNumber(userId, 22);
    const outboxBefore = await outboxCount(userId);
    await withCommitTimeFailure(async () => {
      const events = await emittedBy(userId, async () => {
        await expect(
          repo.appendTask(userId, "2026-07-15", { type: "tekrar", title: "w4l-fail-at-commit", date: day.date }),
        ).rejects.toThrow(/w4l-fail-at-commit/);
      });
      expect(events).toEqual([]);
    });
    expect(await outboxCount(userId)).toBe(outboxBefore);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(82);
    expect((await dayByNumber(userId, 22)).tasks).toHaveLength(day.tasks.length);
    // the same write without the injected failure commits the task AND its event together
    const ok = await emittedBy(userId, () => repo.appendTask(userId, "2026-07-15", { type: "tekrar", title: "w4l-commits", date: day.date }));
    expect(ok.map((e) => e.aggregateVersion)).toEqual([83]);
    expect(await outboxCount(userId)).toBe(outboxBefore + 1);
  });

  it("a commit-time failure AFTER the emit (update path) leaves no outbox row and the status unchanged", async () => {
    const userId = await provisioned();
    const day = await dayWithTasks(userId, 23);
    const task = day.tasks[0];
    const outboxBefore = await outboxCount(userId);
    await withCommitTimeFailure(async () => {
      await expect(
        repo.setTaskStatus(userId, task.id, { status: "iptal", cancelNote: "w4l-fail-at-commit" }),
      ).rejects.toThrow(/w4l-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(outboxBefore);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(82);
    expect((await dayByNumber(userId, day.dayNumber)).tasks.find((t) => t.id === task.id)?.status).toBe("bekliyor");
  });

  it("an emitted event is invisible to another connection until the write commits (live PostgreSQL only)", async () => {
    if (!db.isRealPostgres) {
      // PGlite is ONE embedded connection: no second session exists that could observe an uncommitted row, so
      // isolation cannot be shown here. The two commit-time-failure tests above carry the same-transaction proof.
      console.info("[w4l-producer] uncommitted-visibility proof skipped: needs TEST_PLANNER_DATABASE_URL (a real PostgreSQL)");
      return;
    }
    const userId = await provisioned();
    const day = await dayByNumber(userId, 24);
    const outboxBefore = await outboxCount(userId);
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4l_test_sleep_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.title = 'w4l-sleep-at-commit' THEN PERFORM pg_sleep(1.5); END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4l_test_sleep_at_commit ON tasks`);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w4l_test_sleep_at_commit AFTER INSERT ON tasks
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w4l_test_sleep_at_commit()
    `);
    try {
      // the writer emits its event, then sits in COMMIT (the deferred trigger sleeps) holding the row uncommitted
      const write = repo.appendTask(userId, "2026-07-15", { type: "tekrar", title: "w4l-sleep-at-commit", date: day.date });
      await new Promise((r) => setTimeout(r, 500));
      expect(await outboxCount(userId)).toBe(outboxBefore); // another pooled connection sees NO event yet
      await write;
      expect(await outboxCount(userId)).toBe(outboxBefore + 1);
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4l_test_sleep_at_commit ON tasks`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4l_test_sleep_at_commit()`);
    }
  });

  it("legacy rows the contract cannot represent DEGRADE instead of blocking the learner (W4-L D8): empty title, over-long key, >100 tasks", async () => {
    const userId = await provisioned();
    const day = await dayWithTasks(userId, 13);
    const longKey = "k".repeat(129);
    // a legacy empty title and a legacy over-long topic key (the database accepts both; no entry point does any more)
    await db.sql`
      INSERT INTO tasks (user_id, program_day_id, type, title, topic_key, sort_order)
      VALUES (${userId}::uuid, ${day.id}::uuid, 'tekrar', '', ${longKey}, 9000)
    `;
    // pad the day past 100 tasks with legacy rows (sort orders after everything else)
    const counted = await db.sql`SELECT count(*)::int AS n FROM tasks WHERE program_day_id = ${day.id}::uuid`;
    const existing = Number(counted[0].n);
    for (let i = 0; existing + i < 105; i += 1) {
      await db.sql`
        INSERT INTO tasks (user_id, program_day_id, type, title, sort_order)
        VALUES (${userId}::uuid, ${day.id}::uuid, 'tekrar', ${"legacy " + i}, ${10000 + i})
      `;
    }
    const task = day.tasks[0];
    const events = await emittedBy(userId, async () => {
      await repo.setTaskStatus(userId, task.id, { status: "tamamlandi" }); // must COMMIT, not throw
    });
    expect(events).toHaveLength(1);
    expect(validatePlannerDayChangedEvent(events[0])).toBe(true);
    const payload = events[0].payload as { tasks: Array<{ title: string; topicKey: string | null; sortOrder: number; taskId: string; status: string }> };
    expect(payload.tasks).toHaveLength(100); // the first 100 in contract order
    const orders = payload.tasks.map((t) => t.sortOrder);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    const legacy = payload.tasks.find((t) => t.sortOrder === 9000);
    expect(legacy?.title).toBe("(adsız görev)");
    expect(legacy?.topicKey).toBeNull();
    expect(payload.tasks.find((t) => t.taskId === task.id.toLowerCase())?.status).toBe("tamamlandi");
  });

  it("a legacy day whose date the contract cannot represent (year 10000) never blocks a write and is left out of stream and snapshot (W4-L D8)", async () => {
    const userId = await provisioned();
    const [legacyDay] = await db.sql`
      INSERT INTO program_days (user_id, date, day_number, phase)
      VALUES (${userId}::uuid, '10000-01-01'::date, 82, 'sinav')
      RETURNING id
    `;
    const [legacyTask] = await db.sql`
      INSERT INTO tasks (user_id, program_day_id, type, title, sort_order)
      VALUES (${userId}::uuid, ${legacyDay.id}::uuid, 'tekrar', 'legacy far-future task', 1)
      RETURNING id
    `;
    const before = Number((await db.sql`SELECT last_sequence FROM planner_stream WHERE user_id = ${userId}::uuid`)[0]?.last_sequence ?? 0);
    const events = await emittedBy(userId, async () => {
      await repo.setTaskStatus(userId, String(legacyTask.id), { status: "tamamlandi" }); // commits
    });
    expect(events).toEqual([]);
    const after = Number((await db.sql`SELECT last_sequence FROM planner_stream WHERE user_id = ${userId}::uuid`)[0]?.last_sequence ?? 0);
    expect(after).toBe(before); // no sequence consumed: the stream stays gapless
    const status = await db.sql`SELECT status FROM tasks WHERE id = ${legacyTask.id}::uuid`;
    expect(status[0].status).toBe("tamamlandi");
    // the snapshot leaves the day out instead of failing the learner
    const snapshot = await repo.getDaySnapshot({ userId, limit: 100 });
    expect(snapshot.days.some((d) => d.programDayId === String(legacyDay.id).toLowerCase())).toBe(false);
  });

  it("one emission over a representable day, a BC day and a year-10000 day emits ONE event and consumes exactly ONE sequence (W4-L D8)", async () => {
    const userId = await provisioned();
    const ok = await dayWithTasks(userId, 20);
    const [bc] = await db.sql`
      INSERT INTO program_days (user_id, date, day_number, phase) VALUES (${userId}::uuid, '0044-03-15 BC'::date, 81, 'sinav') RETURNING id
    `;
    const [far] = await db.sql`
      INSERT INTO program_days (user_id, date, day_number, phase) VALUES (${userId}::uuid, '10000-01-01'::date, 82, 'sinav') RETURNING id
    `;
    const seq = async () => Number((await db.sql`SELECT last_sequence FROM planner_stream WHERE user_id = ${userId}::uuid`)[0]?.last_sequence ?? 0);
    const before = await seq();
    const emitted = await db.sql.begin((tx) =>
      emitPlannerDayChanges(tx, { userId, programDayIds: [String(bc.id), ok.id, String(far.id)], context: createRootPlannerEventContext() }),
    );
    expect(emitted).toHaveLength(1);
    expect(emitted[0].payload.programDayId).toBe(ok.id.toLowerCase());
    expect(emitted[0].aggregateVersion).toBe(before + 1);
    expect(await seq()).toBe(before + 1);
    // the snapshot leaves both unrepresentable days out
    const snapshot = await repo.getDaySnapshot({ userId, limit: 100 });
    const ids = snapshot.days.map((d) => d.programDayId);
    expect(ids).not.toContain(String(bc.id).toLowerCase());
    expect(ids).not.toContain(String(far.id).toLowerCase());
  });

  it("a mixed sequence of writes leaves one gapless stream whose LAST event per day equals the day's current state", async () => {
    const userId = await provisioned();
    const progress = new InMemoryPlannerProgressProvider();
    const d14 = await dayWithTasks(userId, 14);
    await repo.setTaskStatus(userId, d14.tasks[0].id, { status: "tamamlandi" });
    await repo.appendTask(userId, d14.date, { type: "tekrar", title: "ek" });
    await repo.carryOverPendingTasks(userId, d14.date, progress);
    await repo.sealDay(userId, d14.date);
    await repo.declareRestDay(userId, (await dayByNumber(userId, 16)).id);

    const events = await expectGaplessStream(userId);
    const last = new Map<string, PlannerDayState>();
    for (const e of events) last.set(e.payload.programDayId, e.payload);
    expect(last.size).toBe(82);
    for (const [programDayId, state] of last) {
      expect(state).toEqual(await sourceDayState(userId, programDayId));
    }
  });
});

describe("W4-L producer — lineage", () => {
  it("a write stamps the caller's lineage; without one it is its own root (fresh correlation id, null causation)", async () => {
    const userId = await provisioned();
    const [a, b] = (await dayWithTasks(userId, 20)).tasks;
    const ctx = { correlationId: "w4l-corr-1", causationId: "w4l-cause-1", traceparent: null, tracestate: null };
    const [stamped] = await emittedBy(userId, () =>
      repo.setTaskStatus(userId, a.id, { status: "tamamlandi" }, { eventContext: ctx }),
    );
    expect(stamped.correlationId).toBe("w4l-corr-1");
    expect(stamped.causationId).toBe("w4l-cause-1");
    expect(stamped.traceId).toBe("w4l-corr-1");

    const [root] = await emittedBy(userId, () => repo.setTaskStatus(userId, b.id, { status: "tamamlandi" }));
    expect(root.correlationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(root.correlationId).not.toBe(userId);
    expect(root.causationId).toBeNull();
  });

  it("the HTTP routes thread the ingress lineage into the repository write", async () => {
    const userId = await provisioned();
    const token = "w4l-producer-jwt";
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(token, { sub: userId, role: "authenticated" });
    const app: PlannerAppInstance = createPlannerApp({
      config: { port: 0, environment: "test", serviceName: "kpss-planner-w4l-producer" },
      verifier,
      repository: repo,
      clock: new MockPlannerClock("2026-07-15"),
      progressProvider: new InMemoryPlannerProgressProvider(),
      settingsProvider: new InMemoryPlannerSettingsProvider(),
      curriculumProvider: curriculum,
    });
    try {
      const base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
      const task = (await dayWithTasks(userId, 21)).tasks[0];
      const events = await emittedBy(userId, async () => {
        const res = await fetch(`${base}/v1/planner/tasks/${task.id}/status`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
            [HEADER_CORRELATION_ID]: "w4l-http-corr",
            [HEADER_CAUSATION_ID]: "w4l-http-cause",
          },
          body: JSON.stringify({ status: "tamamlandi" }),
        });
        expect(res.status).toBe(200);
      });
      expect(events).toHaveLength(1);
      expect(events[0].correlationId).toBe("w4l-http-corr");
      expect(events[0].causationId).toBe("w4l-http-cause");

      // an over-long title is refused at the route (400) before any write or event
      const refused = await emittedBy(userId, async () => {
        const res = await fetch(`${base}/v1/planner/tasks/append`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ type: "tekrar", title: "ğ".repeat(201) }),
        });
        expect(res.status).toBe(400);
      });
      expect(refused).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
