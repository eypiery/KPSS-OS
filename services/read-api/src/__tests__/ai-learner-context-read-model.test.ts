/**
 * @fileoverview W10-P — the AI learner-context READ MODEL over a real L4 store (embedded PGlite by default, the live lane
 * with `TEST_READ_API_DATABASE_URL`; WAVE10_EXECUTION_BRIEF §4 "W10-P" Tests → Read model):
 *  - statement capture: ONE transaction in `ISOLATION LEVEL REPEATABLE READ READ ONLY`, the pointer read and every other
 *    statement INSIDE it, SELECT only (no write, no DDL), and no data table read while `warming`;
 *  - the `warming` / `ready` coupling, the freshness mapping (LIVE → fresh, GAP / QUARANTINED → stale, no checkpoint →
 *    warming at 0) and the fence;
 *  - the legacy field semantics on L4 rows: all-time study sums under the label 14, `today`-filtered sums, the `aktif` due
 *    count, today's program day and task order, the five newest exams with their summed nets;
 *  - the active projection version is read from the pointer inside the snapshot.
 * Every composed response passes the W10-C contract predicate (the read model checks it before returning).
 */

import { randomUUID } from "node:crypto";
import { AI_LEARNER_CONTEXT_SOURCE_NAMES, isGetAiLearnerContextResponse, type GetAiLearnerContextResponse } from "@kpss/contracts";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AI_LEARNER_CONTEXT_TRANSACTION_MODE, readAiLearnerContext } from "../projection/ai-learner-context-read-model.js";
import { recordLearnerHomePreparation } from "../projection/learner-home-read-model.js";
import { LEARNER_HOME_PROJECTION } from "../projection/study-session-source.js";
import { fenceAndPurgeUser } from "../projection/subject-fence.js";
import { createTestL4Database, type TestDb } from "./test-db.js";

const PREP = "00000000-0000-4000-8000-00000000a1d0";
/** 2026-03-10 21:30 UTC = 2026-03-11 00:30 in Europe/Istanbul: the read's `today` is the Istanbul date. */
const NOW = new Date("2026-03-10T21:30:00Z");
const TODAY = "2026-03-11";
const V = LEARNER_HOME_PROJECTION.version;

let db: TestDb;

beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

// ---------------------------------------------------------------------------------------------------------------------
// Seeding helpers (plain L4 rows, as the W4 projectors write them)
// ---------------------------------------------------------------------------------------------------------------------

type State = "LIVE" | "GAP" | "QUARANTINED" | "WARMING";

async function checkpoint(userId: string, source: string, sequence: number, state: State, version = V): Promise<void> {
  await db.sql`
    INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode, baseline_attached, last_applied_sequence, highest_seen_sequence, stream_state)
    VALUES (${LEARNER_HOME_PROJECTION.name}, ${version}, ${source}, ${userId}, ${userId}::uuid, 'SNAPSHOT_REQUIRED', ${state !== "WARMING"}, ${sequence}, ${sequence}, ${state})
  `;
}

async function allLive(userId: string, version = V): Promise<void> {
  for (const [i, source] of AI_LEARNER_CONTEXT_SOURCE_NAMES.entries()) await checkpoint(userId, source, 10 + i, "LIVE", version);
}

async function session(userId: string, date: string, c: number, w: number, b: number, durationMin: number | null, version = V): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_study_sessions (projection_version, user_id, session_id, topic_id, subject_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at)
    VALUES (${version}, ${userId}::uuid, ${randomUUID()}::uuid, 'problemler', 'matematik', ${c}, ${w}, ${b}, ${durationMin === null ? null : durationMin * 60}, ${`${date}T00:00:00.000Z`}::timestamptz)
  `;
}

async function reviewItem(userId: string, nextReviewDate: string, status: string): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_review_items (projection_version, user_id, review_item_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count)
    VALUES (${V}, ${userId}::uuid, ${randomUUID()}::uuid, 'konu', 'paragraf', NULL, 1, ${nextReviewDate}::date, ${status}, 0)
  `;
}

async function day(userId: string, date: string, dayNumber: number, isRestDay = false): Promise<string> {
  const id = randomUUID();
  await db.sql`
    INSERT INTO learner_home_planner_days (projection_version, user_id, program_day_id, day_date, day_number, phase, is_buffer, is_rest_day, is_exam_day, closed)
    VALUES (${V}, ${userId}::uuid, ${id}::uuid, ${date}::date, ${dayNumber}, 'temel', false, ${isRestDay}, false, false)
  `;
  return id;
}

async function task(userId: string, dayId: string, taskId: string, title: string, sortOrder: number, status: string, subjectKey: string | null): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_planner_tasks (projection_version, user_id, task_id, program_day_id, task_type, status, title, subject_key, topic_key, target_questions, carried, sort_order)
    VALUES (${V}, ${userId}::uuid, ${taskId}::uuid, ${dayId}::uuid, 'konu_calisma', ${status}, ${title}, ${subjectKey}, NULL, NULL, false, ${sortOrder})
  `;
}

async function exam(userId: string, date: string, createdAt: string, nets: readonly string[], type = "genel_deneme"): Promise<string> {
  const id = randomUUID();
  await db.sql`
    INSERT INTO learner_home_exams (projection_version, user_id, exam_id, exam_date, exam_created_at, exam_type, total_questions)
    VALUES (${V}, ${userId}::uuid, ${id}::uuid, ${date}::date, ${createdAt}::timestamptz, ${type}, 120)
  `;
  for (const [i, net] of nets.entries()) {
    await db.sql`
      INSERT INTO learner_home_exam_subject_results (projection_version, user_id, exam_id, subject_id, correct, wrong, blank, net)
      VALUES (${V}, ${userId}::uuid, ${id}::uuid, ${`subject-${i}`}, 10, 0, 0, ${net}::numeric)
    `;
  }
  return id;
}

async function readyLearner(): Promise<string> {
  const userId = randomUUID();
  await allLive(userId);
  await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
  return userId;
}

async function read(userId: string, sql: postgres.Sql = db.sql): Promise<GetAiLearnerContextResponse> {
  const outcome = await readAiLearnerContext(sql, userId, { now: NOW });
  if (outcome.status !== "ok") throw new Error(`expected ok, got ${outcome.status}`);
  expect(isGetAiLearnerContextResponse(outcome.response)).toBe(true);
  return outcome.response;
}

// ---------------------------------------------------------------------------------------------------------------------
// Statement capture: every statement the read model issues, and whether it ran inside the transaction
// ---------------------------------------------------------------------------------------------------------------------

interface Captured {
  readonly sql: postgres.Sql;
  readonly begins: string[];
  readonly statements: Array<{ readonly inTransaction: boolean; readonly text: string }>;
}

function capturing(inner: postgres.Sql): Captured {
  const begins: string[] = [];
  const statements: Array<{ inTransaction: boolean; text: string }> = [];
  const tag =
    (target: postgres.Sql, inTransaction: boolean) =>
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      statements.push({ inTransaction, text: strings.join("$").replace(/\s+/g, " ").trim() });
      return (target as unknown as (s: TemplateStringsArray, ...v: unknown[]) => unknown)(strings, ...values);
    };
  const outer = Object.assign(tag(inner, false), {
    json: inner.json,
    unsafe: (...args: unknown[]) => {
      statements.push({ inTransaction: false, text: `UNSAFE ${String(args[0])}` });
      return (inner.unsafe as unknown as (...a: unknown[]) => unknown)(...args);
    },
    begin: (mode: string, callback: (tx: postgres.Sql) => Promise<unknown>) => {
      begins.push(mode);
      return (inner.begin as unknown as (m: string, cb: (tx: postgres.Sql) => Promise<unknown>) => Promise<unknown>)(mode, (tx) =>
        callback(Object.assign(tag(tx, true), { json: tx.json, unsafe: tx.unsafe }) as unknown as postgres.Sql),
      );
    },
  });
  return { sql: outer as unknown as postgres.Sql, begins, statements };
}

const DATA_TABLES = [
  "learner_home_study_sessions",
  "learner_home_review_items",
  "learner_home_planner_days",
  "learner_home_planner_tasks",
  "learner_home_exams",
  "learner_home_exam_subject_results",
] as const;

describe("W10-P AI learner-context read model — one read-only snapshot, SELECT only", () => {
  it("a ready read: ONE REPEATABLE READ READ ONLY transaction holding the pointer read and every statement; all SELECT", async () => {
    const userId = await readyLearner();
    await session(userId, TODAY, 5, 1, 0, 20);
    await day(userId, TODAY, 1); // so today's tasks are read too
    const cap = capturing(db.sql);
    await read(userId, cap.sql);
    expect(cap.begins).toEqual([AI_LEARNER_CONTEXT_TRANSACTION_MODE]);
    expect(AI_LEARNER_CONTEXT_TRANSACTION_MODE).toBe("ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(cap.statements.length).toBeGreaterThanOrEqual(8);
    expect(cap.statements.filter((s) => !s.inTransaction)).toEqual([]);
    for (const s of cap.statements) {
      expect(s.text, s.text).toMatch(/^SELECT\b/);
      expect(s.text, s.text).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|pg_advisory)\b/i);
    }
    // the pointer is the FIRST statement of the snapshot; the fence, the checkpoints and the scope follow; then the data
    expect(cap.statements[0].text).toMatch(/FROM projection_pointer\b/);
    const order = ["projection_subject_fence", "projection_checkpoints", "learner_home_preparations"].map((t) => cap.statements.findIndex((s) => new RegExp(`FROM ${t}\\b`).test(s.text)));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const table of DATA_TABLES) expect(cap.statements.some((s) => s.text.includes(table)), table).toBe(true);
    // the insight source is never read
    expect(cap.statements.some((s) => /learner_home_insights|analytics\.insights/.test(s.text))).toBe(false);
  });

  it("a warming read reads NO data table (never a guess): only the pointer, the fence, the checkpoints and the scope", async () => {
    const userId = randomUUID();
    await allLive(userId); // every source LIVE, but the scope is unresolved
    const cap = capturing(db.sql);
    expect((await read(userId, cap.sql)).status).toBe("warming");
    expect(cap.begins).toEqual([AI_LEARNER_CONTEXT_TRANSACTION_MODE]);
    expect(cap.statements.map((s) => /FROM (\w+)/.exec(s.text)?.[1])).toEqual(["projection_pointer", "projection_subject_fence", "projection_checkpoints", "learner_home_preparations"]);
    for (const table of DATA_TABLES) expect(cap.statements.some((s) => s.text.includes(table)), table).toBe(false);
  });

  it("a fenced learner is reported `fenced` and nothing past the fence is read", async () => {
    const userId = await readyLearner();
    await fenceAndPurgeUser(db.sql, userId);
    const cap = capturing(db.sql);
    expect(await readAiLearnerContext(cap.sql, userId, { now: NOW })).toEqual({ status: "fenced" });
    expect(cap.statements.map((s) => /FROM (\w+)/.exec(s.text)?.[1])).toEqual(["projection_pointer", "projection_subject_fence"]);
  });

  it("refuses a non-UUID learner id before touching the store", async () => {
    const cap = capturing(db.sql);
    await expect(readAiLearnerContext(cap.sql, "not-a-uuid", { now: NOW })).rejects.toThrow(/userId must be a UUID/);
    expect(cap.begins).toEqual([]);
    expect(cap.statements).toEqual([]);
  });
});

describe("W10-P AI learner-context read model — warming, freshness and scope", () => {
  it("unknown learner → warming, every source warming at watermark 0, no data field; today is the Europe/Istanbul date", async () => {
    const userId = randomUUID();
    expect(await read(userId)).toEqual({
      status: "warming",
      preparationId: null,
      projectionVersion: 1,
      today: TODAY,
      sources: AI_LEARNER_CONTEXT_SOURCE_NAMES.map((source) => ({ source, watermark: 0, freshness: "warming" })),
    });
  });

  it("a resolved scope with ONE source still WARMING (or without a checkpoint) is warming; the scope is still reported", async () => {
    const missing = randomUUID();
    for (const [i, source] of AI_LEARNER_CONTEXT_SOURCE_NAMES.entries()) if (source !== "assessment.exams") await checkpoint(missing, source, i + 1, "LIVE");
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, missing, PREP);
    const a = await read(missing);
    expect(a).toMatchObject({ status: "warming", preparationId: PREP });
    expect(a.sources.find((s) => s.source === "assessment.exams")).toEqual({ source: "assessment.exams", watermark: 0, freshness: "warming" });
    expect(Object.keys(a).sort()).toEqual(["preparationId", "projectionVersion", "sources", "status", "today"]);

    const warmingSource = randomUUID();
    for (const [i, source] of AI_LEARNER_CONTEXT_SOURCE_NAMES.entries()) await checkpoint(warmingSource, source, source === "planner.days" ? 0 : i + 1, source === "planner.days" ? "WARMING" : "LIVE");
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, warmingSource, PREP);
    expect(await read(warmingSource)).toMatchObject({ status: "warming", preparationId: PREP });
  });

  it("GAP and QUARANTINED sources are `stale` and still served (the last applied state), LIVE is `fresh`; insights are not a source", async () => {
    const userId = randomUUID();
    await checkpoint(userId, "progress.study_sessions", 7, "LIVE");
    await checkpoint(userId, "planner.days", 3, "GAP");
    await checkpoint(userId, "assessment.exams", 4, "QUARANTINED");
    await checkpoint(userId, "progress.review_items", 9, "LIVE");
    await checkpoint(userId, "analytics.insights", 1, "WARMING"); // not an AI source: it never makes the context warm
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    const r = await read(userId);
    expect(r.status).toBe("ready");
    expect(r.sources).toEqual([
      { source: "progress.study_sessions", watermark: 7, freshness: "fresh" },
      { source: "planner.days", watermark: 3, freshness: "stale" },
      { source: "assessment.exams", watermark: 4, freshness: "stale" },
      { source: "progress.review_items", watermark: 9, freshness: "fresh" },
    ]);
  });

  it("an empty ready learner: zero sums, no due item, no program day, no exam (never an omitted required field)", async () => {
    const userId = await readyLearner();
    expect(await read(userId)).toEqual({
      status: "ready",
      preparationId: PREP,
      projectionVersion: 1,
      today: TODAY,
      sources: AI_LEARNER_CONTEXT_SOURCE_NAMES.map((source, i) => ({ source, watermark: 10 + i, freshness: "fresh" })),
      todayActivity: { questions: 0, studyMinutes: 0 },
      studySummary: { periodDays: 14, totalQuestions: 0, correct: 0, wrong: 0, blank: 0, studyMinutes: 0 },
      dueReviewsCount: 0,
      todayProgram: { dayNumber: null, isRestDay: false, tasks: [] },
      recentExams: [],
    });
  });
});

describe("W10-P AI learner-context read model — legacy field semantics on L4 rows", () => {
  it("study sums: ALL-TIME summary under the label 14 (no date window), today-only activity, NULL durations ignored", async () => {
    const userId = await readyLearner();
    await session(userId, "2025-01-02", 30, 5, 5, 60); // more than a year ago: still in the all-time sums
    await session(userId, "2026-03-10", 10, 2, 1, 25); // yesterday in Istanbul (and today in UTC at NOW)
    await session(userId, TODAY, 7, 3, 0, 40);
    await session(userId, TODAY, 4, 0, 1, null); // no duration
    await session(userId, "2026-03-12", 2, 0, 0, 5); // tomorrow
    const r = await read(userId);
    expect(r.todayActivity).toEqual({ questions: 7 + 3 + 4 + 1, studyMinutes: 40 });
    expect(r.studySummary).toEqual({
      periodDays: 14,
      totalQuestions: 40 + 13 + 10 + 5 + 2,
      correct: 30 + 10 + 7 + 4 + 2,
      wrong: 5 + 2 + 3,
      blank: 5 + 1 + 1,
      studyMinutes: 60 + 25 + 40 + 5,
    });
  });

  it("dueReviewsCount counts `aktif` items due on or before today only", async () => {
    const userId = await readyLearner();
    await reviewItem(userId, "2026-03-01", "aktif"); // overdue
    await reviewItem(userId, TODAY, "aktif"); // due today
    await reviewItem(userId, "2026-03-12", "aktif"); // not yet due
    await reviewItem(userId, "2026-03-01", "tamamlandi"); // not active
    await reviewItem(userId, "2026-03-01", "active"); // the contract prose spelling is NOT the owner's status value
    expect((await read(userId)).dueReviewsCount).toBe(2);
  });

  it("todayProgram: the day dated today, its tasks by sort_order then id; another day's tasks never leak in", async () => {
    const userId = await readyLearner();
    const yesterday = await day(userId, "2026-03-10", 3);
    const today = await day(userId, TODAY, 4);
    await task(userId, yesterday, randomUUID(), "Dün", 0, "bekliyor", "turkce");
    const low = "00000000-0000-4000-8000-000000000001";
    const high = "ffffffff-0000-4000-8000-000000000001";
    await task(userId, today, high, "Bağlam tie-high", 1, "tamamlandi", null);
    await task(userId, today, low, "Bağlam tie-low", 1, "bekliyor", "matematik");
    await task(userId, today, randomUUID(), "İlk", -2, "devredildi", "tarih");
    await task(userId, today, randomUUID(), "Son", 9, "iptal", null);
    expect((await read(userId)).todayProgram).toEqual({
      dayNumber: 4,
      isRestDay: false,
      tasks: [
        { title: "İlk", subjectKey: "tarih", status: "devredildi" },
        { title: "Bağlam tie-low", subjectKey: "matematik", status: "bekliyor" },
        { title: "Bağlam tie-high", subjectKey: null, status: "tamamlandi" },
        { title: "Son", subjectKey: null, status: "iptal" },
      ],
    });
  });

  it("todayProgram: a rest day is reported as such", async () => {
    const userId = await readyLearner();
    await day(userId, TODAY, 5, true);
    expect((await read(userId)).todayProgram).toEqual({ dayNumber: 5, isRestDay: true, tasks: [] });
  });

  it("recentExams: the five newest (date DESC, creation instant DESC), net = Σ subject nets, an exam without results nets 0", async () => {
    const userId = await readyLearner();
    await exam(userId, "2026-01-01", "2026-01-01T08:00:00Z", ["10.25"]); // the oldest: dropped by the limit
    await exam(userId, "2026-02-01", "2026-02-01T08:00:00Z", ["30.50", "12.25", "-1.25"]);
    await exam(userId, "2026-02-10", "2026-02-10T08:00:00Z", []);
    await exam(userId, "2026-03-01", "2026-03-01T08:00:00.000001Z", ["20.00"], "gy_brans"); // same date, created later
    await exam(userId, "2026-03-01", "2026-03-01T08:00:00Z", ["19.75"], "gk_brans");
    await exam(userId, "2026-03-05", "2026-03-05T08:00:00Z", ["0.10", "0.20"], "konu_denemesi");
    expect((await read(userId)).recentExams).toEqual([
      { examDate: "2026-03-05", examType: "konu_denemesi", totalNet: 0.3 },
      { examDate: "2026-03-01", examType: "gy_brans", totalNet: 20 },
      { examDate: "2026-03-01", examType: "gk_brans", totalNet: 19.75 },
      { examDate: "2026-02-10", examType: "genel_deneme", totalNet: 0 },
      { examDate: "2026-02-01", examType: "genel_deneme", totalNet: 41.5 },
    ]);
  });

  it("another learner's rows never leak in", async () => {
    const userId = await readyLearner();
    const other = await readyLearner();
    await session(other, TODAY, 9, 9, 9, 99);
    await reviewItem(other, TODAY, "aktif");
    await exam(other, TODAY, `${TODAY}T08:00:00Z`, ["50.00"]);
    const otherDay = await day(other, TODAY, 1);
    await task(other, otherDay, randomUUID(), "Başkası", 0, "bekliyor", null);
    const r = await read(userId);
    expect(r.todayActivity).toEqual({ questions: 0, studyMinutes: 0 });
    expect(r.dueReviewsCount).toBe(0);
    expect(r.recentExams).toEqual([]);
    expect(r.todayProgram).toEqual({ dayNumber: null, isRestDay: false, tasks: [] });
  });
});

describe("W10-P AI learner-context read model — the active projection version", () => {
  it("reads the version the pointer names, inside the snapshot (rows of another version are never served)", async () => {
    const userId = randomUUID();
    await allLive(userId, 1);
    await allLive(userId, 2);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    await db.sql`
      INSERT INTO learner_home_preparations (projection_version, user_id, preparation_id) VALUES (2, ${userId}::uuid, ${PREP}::uuid)
    `;
    await session(userId, TODAY, 1, 0, 0, 1, 1);
    await session(userId, TODAY, 2, 0, 0, 2, 2);
    expect(await read(userId)).toMatchObject({ projectionVersion: 1, todayActivity: { questions: 1, studyMinutes: 1 } });
    await db.sql`INSERT INTO projection_pointer (projection_name, active_version) VALUES (${LEARNER_HOME_PROJECTION.name}, 2)`;
    try {
      expect(await read(userId)).toMatchObject({ projectionVersion: 2, todayActivity: { questions: 2, studyMinutes: 2 } });
      // an explicit version (the rebuild validation seam) reads exactly that version
      const v1 = await readAiLearnerContext(db.sql, userId, { now: NOW, projection: { name: LEARNER_HOME_PROJECTION.name, version: 1 } });
      expect(v1).toMatchObject({ status: "ok", response: { projectionVersion: 1, todayActivity: { questions: 1 } } });
    } finally {
      await db.sql`DELETE FROM projection_pointer WHERE projection_name = ${LEARNER_HOME_PROJECTION.name}`;
    }
  });
});
