/**
 * @fileoverview W4-O — the LearnerHome read model over real L4 rows (PGlite, or the live lane when configured).
 *
 * Every expected value below is written by hand from the fixture (the arithmetic is spelled out next to it), NOT computed
 * with the shared formulas, so a drift in either the composition or the formulas fails here. Covered: the full tile set,
 * the Europe/Istanbul midnight edge, both week-window edges, warming sources (§R5.1), the unresolved Preparation scope
 * (§R5.2), an unknown learner, a fenced learner, and the review-queue double-count regression.
 */

import { randomUUID } from "node:crypto";
import { isLearnerHomeResponse, type LearnerHomeResponse } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  MAX_SCOPE_REPAIR_BATCH,
  istanbulCalendarDate,
  listLearnersMissingPreparationScope,
  readLearnerHome,
  recordLearnerHomePreparation,
} from "../projection/learner-home-read-model.js";
import { LEARNER_HOME_PROJECTION } from "../projection/study-session-source.js";
import { fenceAndPurgeUser } from "../projection/subject-fence.js";
import { createTestL4Database, type TestDb } from "./test-db.js";

let db: TestDb;

beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

const V = LEARNER_HOME_PROJECTION.version;
const PREP = "00000000-0000-4000-8000-00000000a0a0";
type State = "WARMING" | "LIVE" | "GAP" | "QUARANTINED";
const SOURCES = ["progress.study_sessions", "planner.days", "assessment.exams", "progress.review_items", "analytics.insights"] as const;

/** A deterministic UUID whose last block is `n` (so id order is numeric order). */
const id = (prefix: string, n: number): string => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function checkpoint(userId: string, source: string, state: State, watermark: number): Promise<void> {
  await db.sql`
    INSERT INTO projection_checkpoints
      (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode, baseline_attached,
       last_applied_sequence, highest_seen_sequence, stream_state)
    VALUES (${LEARNER_HOME_PROJECTION.name}, ${V}, ${source}, ${userId}, ${userId}::uuid, 'SNAPSHOT_REQUIRED', ${state !== "WARMING"},
            ${watermark}, ${watermark}, ${state})
  `;
}

async function allCheckpoints(userId: string, states: Partial<Record<(typeof SOURCES)[number], State>> = {}): Promise<void> {
  const watermarks = [3, 7, 2, 5, 9];
  for (const [i, source] of SOURCES.entries()) {
    const state = states[source] ?? "LIVE";
    await checkpoint(userId, source, state, state === "WARMING" ? 0 : watermarks[i]);
  }
}

async function day(userId: string, dayId: string, n: number, date: string, opts: { phase?: string; buffer?: boolean; rest?: boolean } = {}): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_planner_days (projection_version, user_id, program_day_id, day_date, day_number, phase, is_buffer, is_rest_day, is_exam_day, closed)
    VALUES (${V}, ${userId}::uuid, ${dayId}::uuid, ${date}::date, ${n}, ${opts.phase ?? "temel"}, ${opts.buffer ?? false}, ${opts.rest ?? false}, false, false)
  `;
}

async function task(
  userId: string,
  dayId: string,
  taskId: string,
  t: { type: string; status: string; title?: string; target?: number | null; carried?: boolean; sort?: number },
): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_planner_tasks (projection_version, user_id, task_id, program_day_id, task_type, status, title, subject_key, topic_key, target_questions, carried, sort_order)
    VALUES (${V}, ${userId}::uuid, ${taskId}::uuid, ${dayId}::uuid, ${t.type}, ${t.status}, ${t.title ?? `Görev ${taskId.slice(-2)}`}, NULL, NULL,
            ${t.target ?? null}, ${t.carried ?? false}, ${t.sort ?? 0})
  `;
}

/** A study session on `date` (the projector stores the study date as 00:00 UTC). */
async function session(userId: string, date: string, correct: number, wrong: number, blank: number): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_study_sessions (projection_version, user_id, session_id, topic_id, subject_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at)
    VALUES (${V}, ${userId}::uuid, ${randomUUID()}::uuid, 'topic', 'subject', ${correct}, ${wrong}, ${blank}, NULL, ${`${date}T00:00:00.000Z`}::timestamptz)
  `;
}

async function reviewItem(userId: string, itemId: string, status: string, next: string, topicId: string | null): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_review_items (projection_version, user_id, review_item_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count)
    VALUES (${V}, ${userId}::uuid, ${itemId}::uuid, 'konu', ${topicId}, NULL, 1, ${next}::date, ${status}, 0)
  `;
}

async function exam(userId: string, examId: string, date: string, createdAt: string, nets: number[]): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_exams (projection_version, user_id, exam_id, exam_date, exam_created_at, exam_type, total_questions)
    VALUES (${V}, ${userId}::uuid, ${examId}::uuid, ${date}::date, ${createdAt}::timestamptz, 'genel_deneme', 120)
  `;
  for (const [i, net] of nets.entries()) {
    await db.sql`
      INSERT INTO learner_home_exam_subject_results (projection_version, user_id, exam_id, subject_id, correct, wrong, blank, net)
      VALUES (${V}, ${userId}::uuid, ${examId}::uuid, ${`subject-${i}`}, 0, 0, 0, ${net})
    `;
  }
}

async function insight(userId: string, insightId: string, status: string, severity: string, createdAt: string): Promise<void> {
  await db.sql`
    INSERT INTO learner_home_insights (projection_version, user_id, insight_id, insight_type, severity, status, title, body, subject_id, topic_id, insight_created_at)
    VALUES (${V}, ${userId}::uuid, ${insightId}::uuid, 'zayif_konu', ${severity}, ${status}, ${`Başlık ${insightId.slice(-2)}`}, ${`Gövde ${insightId.slice(-2)}`}, NULL, NULL, ${createdAt}::timestamptz)
  `;
}

const D = { A: id("0000000d", 1), B: id("0000000d", 2), C: id("0000000d", 3), DD: id("0000000d", 4), E: id("0000000d", 5), F: id("0000000d", 6), G: id("0000000d", 7) };
const T = (n: number): string => id("0000000e", n);
const R = (n: number): string => id("0000000f", n);
const X = (n: number): string => id("000000aa", n);
const I = (n: number): string => id("000000bb", n);

/**
 * The full fixture ("today" = 2026-11-11 in Europe/Istanbul; week window 2026-11-04 .. 2026-11-10):
 *
 *   day A #1 11-02  tA konu bekliyor                        -> no activity: breaks the streak
 *   day B #2 11-03  tB soru 50 bekliyor; 10 questions       -> active (questions); today-8: OUTSIDE the week
 *   day C #3 11-04  t2 konu tamamlandi; t3 soru 40 bekliyor carried    (week START edge, inside)
 *   day D #4 11-05  rest day                                -> neutral
 *   day E #5 11-10  t4 soru 30 tamamlandi; t5 tekrar devredildi        (week END edge, inside)
 *   day F #6 11-11  t7 konu tamamlandi (sort 1); t6 soru 20 bekliyor (sort 2); t8 soru (no target) iptal (sort 3)   (today)
 *   day G #7 11-12  t9 soru 99 tamamlandi                   -> future: neither week nor streak
 *   sessions: 11-03: 10 | 11-04: 12 | 11-07: 8 (no program day) | 11-10: 20 + 5 | 11-11: 7
 */
async function seedFull(userId: string): Promise<void> {
  await day(userId, D.A, 1, "2026-11-02");
  await day(userId, D.B, 2, "2026-11-03");
  await day(userId, D.C, 3, "2026-11-04");
  await day(userId, D.DD, 4, "2026-11-05", { rest: true });
  await day(userId, D.E, 5, "2026-11-10");
  await day(userId, D.F, 6, "2026-11-11");
  await day(userId, D.G, 7, "2026-11-12");
  await task(userId, D.A, T(10), { type: "konu_calisma", status: "bekliyor" });
  await task(userId, D.B, T(11), { type: "soru_cozumu", status: "bekliyor", target: 50 });
  await task(userId, D.C, T(2), { type: "konu_calisma", status: "tamamlandi" });
  await task(userId, D.C, T(3), { type: "soru_cozumu", status: "bekliyor", target: 40, carried: true });
  await task(userId, D.E, T(4), { type: "soru_cozumu", status: "tamamlandi", target: 30 });
  await task(userId, D.E, T(5), { type: "tekrar", status: "devredildi" });
  await task(userId, D.F, T(6), { type: "soru_cozumu", status: "bekliyor", target: 20, sort: 2, title: "Paragraf 20 soru" });
  await task(userId, D.F, T(7), { type: "konu_calisma", status: "tamamlandi", sort: 1, title: "Üslü sayılar" });
  await task(userId, D.F, T(8), { type: "soru_cozumu", status: "iptal", target: null, sort: 3, title: "İptal edilen" });
  await task(userId, D.G, T(9), { type: "soru_cozumu", status: "tamamlandi", target: 99 });
  await session(userId, "2026-11-03", 5, 3, 2);
  await session(userId, "2026-11-04", 10, 2, 0);
  await session(userId, "2026-11-07", 4, 4, 0);
  await session(userId, "2026-11-10", 15, 5, 0);
  await session(userId, "2026-11-10", 5, 0, 0);
  await session(userId, "2026-11-11", 7, 0, 0);
  // review items: due = aktif AND next <= today
  await reviewItem(userId, R(1), "aktif", "2026-11-09", "mat-1"); // overdue
  await reviewItem(userId, R(2), "aktif", "2026-11-11", null); // due today
  await reviewItem(userId, R(3), "aktif", "2026-11-12", "trk-1"); // future
  await reviewItem(userId, R(4), "arsiv", "2026-11-01", "tar-1"); // not aktif
  await reviewItem(userId, R(5), "aktif", "2026-11-10", ""); // overdue, empty topic key
  await reviewItem(userId, R(6), "aktif", "2026-11-09", "cog-1"); // overdue, same date as R1 (id tie-break)
  // exams: e2 and e3 share a date; e2 was created 1 µs later, so it is the newest
  await exam(userId, X(1), "2026-11-01", "2026-11-01T10:00:00Z", [10.25, 20.5]); // 30.75
  await exam(userId, X(2), "2026-11-08", "2026-11-08T08:00:00.000001Z", [0.1, 0.2]); // 0.30 (no float noise)
  await exam(userId, X(3), "2026-11-08", "2026-11-08T08:00:00Z", [50]); // 50
  // insights: the strip is the first aktif by severity, then the most recent
  await insight(userId, I(1), "aktif", "uyari", "2026-11-10T12:00:00Z");
  await insight(userId, I(2), "aktif", "bilgi", "2026-11-11T00:00:00Z");
  await insight(userId, I(3), "okundu", "kritik", "2026-11-11T01:00:00Z");
  await insight(userId, I(4), "aktif", "uyari", "2026-11-10T12:00:00.5Z");
}

async function read(userId: string, now: string): Promise<LearnerHomeResponse> {
  const outcome = await readLearnerHome(db.sql, userId, { now: new Date(now) });
  if (outcome.status !== "ok") throw new Error(`expected ok, got ${outcome.status}`);
  expect(isLearnerHomeResponse(outcome.response)).toBe(true);
  return outcome.response;
}

const WARMING = { status: "warming" };

describe("W4-O istanbulCalendarDate — the dashboard's trtToday rule", () => {
  it("turns at 21:00 UTC (00:00 in Istanbul, UTC+3 all year), not at UTC midnight", () => {
    expect(istanbulCalendarDate(new Date("2026-11-10T20:59:59.999Z"))).toBe("2026-11-10");
    expect(istanbulCalendarDate(new Date("2026-11-10T21:00:00.000Z"))).toBe("2026-11-11");
    expect(istanbulCalendarDate(new Date("2026-11-11T00:30:00.000Z"))).toBe("2026-11-11");
    expect(istanbulCalendarDate(new Date("2026-12-31T21:00:00.000Z"))).toBe("2027-01-01");
    expect(istanbulCalendarDate(new Date("2026-07-15T20:59:59.000Z"))).toBe("2026-07-15");
  });
});

describe("W4-O readLearnerHome — every tile from the L4 rows", () => {
  it("composes exactly the dashboard values (hand-computed) with per-source freshness", async () => {
    const userId = randomUUID();
    await seedFull(userId);
    await allCheckpoints(userId, { "assessment.exams": "GAP" });
    expect(await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP)).toBe("recorded");

    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home).toEqual({
      userId,
      preparationId: PREP,
      projectionVersion: 1,
      asOf: "2026-11-11T09:00:00.000Z",
      today: "2026-11-11",
      sources: [
        { source: "progress.study_sessions", watermark: 3, streamState: "LIVE" },
        { source: "planner.days", watermark: 7, streamState: "LIVE" },
        { source: "assessment.exams", watermark: 2, streamState: "GAP" }, // GAP serves the last applied state
        { source: "progress.review_items", watermark: 5, streamState: "LIVE" },
        { source: "analytics.insights", watermark: 9, streamState: "LIVE" },
      ],
      tiles: {
        // day F by sort order: t7 (1), t6 (2), t8 (3)
        todayTasks: {
          status: "ready",
          value: [
            { id: T(7), title: "Üslü sayılar", type: "konu_calisma", status: "tamamlandi" },
            { id: T(6), title: "Paragraf 20 soru", type: "soru_cozumu", status: "bekliyor" },
            { id: T(8), title: "İptal edilen", type: "soru_cozumu", status: "iptal" },
          ],
        },
        // the first day (11-02) is before today
        programStart: { status: "ready", value: null },
        // week 11-04..11-10 = days C, D, E: tasks t2 t3 t4 t5 -> total 4, completed (t2, t4) 2, carried (t3) 1,
        // target soru 40 + 30 = 70; questions 11-04: 12 + 11-07: 8 + 11-10: 25 = 45 (11-03 and 11-11 are outside)
        weekSummary: {
          status: "ready",
          value: { tasksCompleted: 2, tasksTotal: 4, tasksCarried: 1, questionsActual: 45, questionsTarget: 70, reviewsDone: 0, reviewsDue: 0 },
        },
        // due by date then id: R1 (11-09), R6 (11-09), R5 (11-10), R2 (11-11) -> the first three
        atRiskTopics: {
          status: "ready",
          value: [
            { id: R(1), topicId: "mat-1" },
            { id: R(6), topicId: "cog-1" },
            { id: R(5), topicId: "" },
          ],
        },
        // R1, R2, R5, R6 — each ONCE (the fan-out's dueToday 1 + overdue 3 + overdue again 3 would say 7)
        reviewQueueCount: { status: "ready", value: 4 },
        // newest e2 (0.1 + 0.2 = 0.30), then e3 (50); e1 is older
        examTrend: { status: "ready", value: { latestNet: 0.3, previousNet: 50 } },
        // uyari beats bilgi; I4 is 0.5 s newer than I1; I3 is not aktif
        activeInsight: { status: "ready", value: { id: I(4), title: "Başlık 04", body: "Gövde 04", severity: "uyari" } },
        // today: 3 tasks, 1 done, soru target 20, 7 answered: 0.5 * 1/3 + 0.3 * 7/20 + 0.2 * 1 = 0.47166… -> 47
        disciplineScore: { status: "ready", value: 47 },
        // F +1, E +1, D (rest) skipped, C +1, B +1 (questions), A breaks -> 4
        streak: { status: "ready", value: 4 },
      },
    });
  });

  it("the review queue counts every due item once — the double-count regression", async () => {
    const userId = randomUUID();
    await allCheckpoints(userId);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    // 2 overdue + 1 due today; the fan-out reported dueTodayCount (1) + overdueCount (2) on top of a list that already held them
    await reviewItem(userId, R(1), "aktif", "2026-11-01", "a");
    await reviewItem(userId, R(2), "aktif", "2026-11-05", "b");
    await reviewItem(userId, R(3), "aktif", "2026-11-11", "c");
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home.tiles.reviewQueueCount).toEqual({ status: "ready", value: 3 });
    expect(home.tiles.atRiskTopics).toEqual({ status: "ready", value: [{ id: R(1), topicId: "a" }, { id: R(2), topicId: "b" }, { id: R(3), topicId: "c" }] });
  });

  it("the Europe/Istanbul midnight edge: one millisecond before 21:00 UTC is still the previous day for every tile", async () => {
    const userId = randomUUID();
    await seedFull(userId);
    await allCheckpoints(userId);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);

    const before = await read(userId, "2026-11-10T20:59:59.999Z");
    expect(before.today).toBe("2026-11-10");
    // today = day E; week 11-03..11-09 = days B, C, D: tB t2 t3 -> total 3, done 1, carried 1, target 50 + 40 = 90,
    // questions 11-03: 10 + 11-04: 12 + 11-07: 8 = 30
    expect(before.tiles.todayTasks).toEqual({
      status: "ready",
      value: [
        { id: T(4), title: "Görev 04", type: "soru_cozumu", status: "tamamlandi" },
        { id: T(5), title: "Görev 05", type: "tekrar", status: "devredildi" },
      ],
    });
    expect(before.tiles.weekSummary).toEqual({
      status: "ready",
      value: { tasksCompleted: 1, tasksTotal: 3, tasksCarried: 1, questionsActual: 30, questionsTarget: 90, reviewsDone: 0, reviewsDue: 0 },
    });
    // due at 11-10: R1, R6 (11-09), R5 (11-10) = 3
    expect(before.tiles.reviewQueueCount).toEqual({ status: "ready", value: 3 });
    // day E: 2 tasks, 1 done, target 30, 25 answered: 0.5 * 0.5 + 0.3 * 25/30 + 0.2 = 0.70 -> 70
    expect(before.tiles.disciplineScore).toEqual({ status: "ready", value: 70 });
    // E +1, D skipped, C +1, B +1, A breaks -> 3
    expect(before.tiles.streak).toEqual({ status: "ready", value: 3 });

    const after = await read(userId, "2026-11-10T21:00:00.000Z");
    expect(after.today).toBe("2026-11-11");
    expect(after.tiles.reviewQueueCount).toEqual({ status: "ready", value: 4 });
    expect(after.tiles.streak).toEqual({ status: "ready", value: 4 });
    expect(after.tiles.disciplineScore).toEqual({ status: "ready", value: 47 });
  });

  it("the week window is today-7 .. today-1, both ends inclusive (today-8 and today are out)", async () => {
    const userId = randomUUID();
    await allCheckpoints(userId);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    // today 2026-03-01 (after a non-leap February): window 02-22 .. 02-28
    await day(userId, D.A, 1, "2026-02-21"); // today-8
    await day(userId, D.B, 2, "2026-02-22"); // today-7
    await day(userId, D.C, 3, "2026-02-28"); // today-1
    await day(userId, D.DD, 4, "2026-03-01"); // today
    await task(userId, D.A, T(1), { type: "soru_cozumu", status: "tamamlandi", target: 1000 });
    await task(userId, D.B, T(2), { type: "soru_cozumu", status: "tamamlandi", target: 10 });
    await task(userId, D.C, T(3), { type: "soru_cozumu", status: "bekliyor", target: 5, carried: true });
    await task(userId, D.DD, T(4), { type: "soru_cozumu", status: "tamamlandi", target: 2000 });
    await session(userId, "2026-02-21", 100, 0, 0);
    await session(userId, "2026-02-22", 3, 0, 0);
    await session(userId, "2026-02-28", 0, 1, 1);
    await session(userId, "2026-03-01", 900, 0, 0);
    const home = await read(userId, "2026-03-01T10:00:00Z");
    expect(home.tiles.weekSummary).toEqual({
      status: "ready",
      value: { tasksCompleted: 1, tasksTotal: 2, tasksCarried: 1, questionsActual: 5, questionsTarget: 15, reviewsDone: 0, reviewsDue: 0 },
    });
  });

  it("no week data (no planned task and no target in the window) is a null week summary, like the dashboard", async () => {
    const userId = randomUUID();
    await allCheckpoints(userId);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    await session(userId, "2026-11-05", 40, 0, 0); // questions alone do not make week data
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home.tiles.weekSummary).toEqual({ status: "ready", value: null });
    expect(home.tiles.todayTasks).toEqual({ status: "ready", value: [] });
    expect(home.tiles.disciplineScore).toEqual({ status: "ready", value: null }); // no task today
    expect(home.tiles.streak).toEqual({ status: "ready", value: 0 });
    expect(home.tiles.examTrend).toEqual({ status: "ready", value: null });
    expect(home.tiles.activeInsight).toEqual({ status: "ready", value: null });
    expect(home.tiles.atRiskTopics).toEqual({ status: "ready", value: [] });
    expect(home.tiles.reviewQueueCount).toEqual({ status: "ready", value: 0 });
  });

  it("a program that has not started yet: startsInDays to the first day; one exam has no previous net", async () => {
    const userId = randomUUID();
    await allCheckpoints(userId);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    await day(userId, D.B, 2, "2026-11-20");
    await day(userId, D.A, 1, "2026-11-14"); // day number 1 is the first day, whatever the insert order
    await exam(userId, X(1), "2026-11-01", "2026-11-01T10:00:00Z", [12.5, -1.25]);
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home.tiles.programStart).toEqual({ status: "ready", value: { startsInDays: 3, startDate: "2026-11-14" } });
    expect(home.tiles.examTrend).toEqual({ status: "ready", value: { latestNet: 11.25, previousNet: null } });
  });

  it("a neutral day today (buffer, rest or the exam phase) has no discipline score and does not break the streak", async () => {
    for (const neutral of [{ buffer: true }, { rest: true }, { phase: "sinav" }]) {
      const userId = randomUUID();
      await allCheckpoints(userId);
      await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
      await day(userId, D.A, 1, "2026-11-10");
      await day(userId, D.B, 2, "2026-11-11", neutral);
      await task(userId, D.A, T(1), { type: "konu_calisma", status: "tamamlandi" });
      await task(userId, D.B, T(2), { type: "konu_calisma", status: "bekliyor" });
      const home = await read(userId, "2026-11-11T09:00:00Z");
      expect(home.tiles.disciplineScore, JSON.stringify(neutral)).toEqual({ status: "ready", value: null });
      expect(home.tiles.streak, JSON.stringify(neutral)).toEqual({ status: "ready", value: 1 });
    }
  });
});

describe("W4-O readLearnerHome — warming, Preparation scope, unknown and fenced learners", () => {
  it("an unresolved Preparation scope serves EVERY tile warming, whatever the stream states (§R5.2)", async () => {
    const userId = randomUUID();
    await seedFull(userId);
    await allCheckpoints(userId);
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home.preparationId).toBeNull();
    expect(home.sources.map((s) => s.streamState)).toEqual(["LIVE", "LIVE", "LIVE", "LIVE", "LIVE"]);
    expect(Object.values(home.tiles)).toEqual(Array(9).fill(WARMING));
  });

  it("a WARMING source warms exactly its own tiles; the rest are served (§R5.1)", async () => {
    const userId = randomUUID();
    await seedFull(userId);
    await allCheckpoints(userId, { "progress.study_sessions": "WARMING", "progress.review_items": "WARMING" });
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home.sources[0]).toEqual({ source: "progress.study_sessions", watermark: 0, streamState: "WARMING" });
    expect(home.sources[3]).toEqual({ source: "progress.review_items", watermark: 0, streamState: "WARMING" });
    // study sessions feed the week summary, the discipline score and the streak; review items the two review tiles
    for (const tile of ["weekSummary", "disciplineScore", "streak", "atRiskTopics", "reviewQueueCount"] as const) expect(home.tiles[tile], tile).toEqual(WARMING);
    expect(home.tiles.todayTasks.status).toBe("ready");
    expect(home.tiles.programStart).toEqual({ status: "ready", value: null });
    expect(home.tiles.examTrend).toEqual({ status: "ready", value: { latestNet: 0.3, previousNet: 50 } });
    expect(home.tiles.activeInsight.status).toBe("ready");
  });

  it("a source with no checkpoint yet is reported WARMING at watermark 0 and its tiles are warming", async () => {
    const userId = randomUUID();
    await seedFull(userId);
    await checkpoint(userId, "progress.study_sessions", "LIVE", 3);
    await checkpoint(userId, "planner.days", "QUARANTINED", 7);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home.sources).toEqual([
      { source: "progress.study_sessions", watermark: 3, streamState: "LIVE" },
      { source: "planner.days", watermark: 7, streamState: "QUARANTINED" },
      { source: "assessment.exams", watermark: 0, streamState: "WARMING" },
      { source: "progress.review_items", watermark: 0, streamState: "WARMING" },
      { source: "analytics.insights", watermark: 0, streamState: "WARMING" },
    ]);
    for (const tile of ["examTrend", "activeInsight", "atRiskTopics", "reviewQueueCount"] as const) expect(home.tiles[tile], tile).toEqual(WARMING);
    // QUARANTINED serves the last applied state
    expect(home.tiles.streak).toEqual({ status: "ready", value: 4 });
  });

  it("ignores another learner's rows and another projection version's checkpoint", async () => {
    const userId = randomUUID();
    const other = randomUUID();
    await seedFull(other);
    await allCheckpoints(other);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, other, PREP);
    await allCheckpoints(userId);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    await db.sql`
      INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode, baseline_attached, last_applied_sequence, highest_seen_sequence, stream_state)
      VALUES (${LEARNER_HOME_PROJECTION.name}, 2, 'planner.days', ${userId}, ${userId}::uuid, 'SNAPSHOT_REQUIRED', true, 99, 99, 'LIVE')
    `;
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home.sources[1]).toEqual({ source: "planner.days", watermark: 7, streamState: "LIVE" });
    expect(home.tiles.todayTasks).toEqual({ status: "ready", value: [] });
    expect(home.tiles.reviewQueueCount).toEqual({ status: "ready", value: 0 });
    expect(home.tiles.examTrend).toEqual({ status: "ready", value: null });
  });

  it("an unknown learner is a valid all-warming response (never an error)", async () => {
    const userId = randomUUID();
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home).toEqual({
      userId,
      preparationId: null,
      projectionVersion: 1,
      asOf: "2026-11-11T09:00:00.000Z",
      today: "2026-11-11",
      sources: SOURCES.map((source) => ({ source, watermark: 0, streamState: "WARMING" })),
      tiles: {
        todayTasks: WARMING,
        programStart: WARMING,
        weekSummary: WARMING,
        atRiskTopics: WARMING,
        reviewQueueCount: WARMING,
        examTrend: WARMING,
        activeInsight: WARMING,
        disciplineScore: WARMING,
        streak: WARMING,
      },
    });
  });

  it("the Preparation scope: recorded, refreshed (newest owner answer wins), cleared on a proven absence", async () => {
    const userId = randomUUID();
    const other = "00000000-0000-4000-8000-00000000b0b0";
    await allCheckpoints(userId);
    expect(await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP)).toBe("recorded");
    expect((await read(userId, "2026-11-11T09:00:00Z")).preparationId).toBe(PREP);
    expect(await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, other)).toBe("recorded");
    expect((await read(userId, "2026-11-11T09:00:00Z")).preparationId).toBe(other);
    expect(await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, null)).toBe("cleared");
    const home = await read(userId, "2026-11-11T09:00:00Z");
    expect(home.preparationId).toBeNull();
    expect(Object.values(home.tiles)).toEqual(Array(9).fill(WARMING));
    await expect(recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, "not-a-uuid")).rejects.toThrow(/UUID/);
    await expect(recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, "nope", PREP)).rejects.toThrow(/UUID/);
  });

  it("a fenced learner is reported fenced, the purge removes the scope row, and a late bootstrap cannot recreate it", async () => {
    const userId = randomUUID();
    await seedFull(userId);
    await allCheckpoints(userId);
    await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
    await fenceAndPurgeUser(db.sql, userId);
    expect(await readLearnerHome(db.sql, userId, { now: new Date("2026-11-11T09:00:00Z") })).toEqual({ status: "fenced" });
    expect(await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP)).toBe("fenced");
    const rows = await db.sql`SELECT 1 FROM learner_home_preparations WHERE user_id = ${userId}::uuid`;
    expect(rows).toHaveLength(0);
  });

  it("refuses a non-UUID learner before touching the store", async () => {
    await expect(readLearnerHome(db.sql, "not-a-uuid")).rejects.toThrow(/UUID/);
  });
});

describe("W4-O listLearnersMissingPreparationScope — the scope-repair work list (attached learners without a scope)", () => {
  // its own projection identity, so the other tests' learners of this file (and of a persistent live lane) never interfere
  const P = { name: `w4o_scope_repair_${randomUUID().slice(0, 8)}`, version: 1000 + Math.floor(Math.random() * 100_000) };
  const at = async (userId: string, source: string, state: State, updatedAt: string, projection = P): Promise<void> => {
    await db.sql`
      INSERT INTO projection_checkpoints
        (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode, baseline_attached, stream_state, updated_at)
      VALUES (${projection.name}, ${projection.version}, ${source}, ${userId}, ${userId}::uuid, 'SNAPSHOT_REQUIRED', ${state !== "WARMING"}, ${state},
              ${updatedAt}::timestamptz)
    `;
  };
  const list = (limit: number, excludeUserIds?: string[]) =>
    listLearnersMissingPreparationScope(db.sql, { projection: P, limit, ...(excludeUserIds ? { excludeUserIds } : {}) });
  const [A, B, C, D, E, F, G, H] = Array.from({ length: 8 }, () => randomUUID());

  beforeAll(async () => {
    // matching: A (attached on two sources, listed ONCE, at its oldest), B (a GAP stream is still attached), E (quarantined)
    await at(A, SOURCES[0], "LIVE", "2026-01-03T00:00:00Z");
    await at(A, SOURCES[1], "LIVE", "2026-01-01T00:00:00Z");
    await at(B, SOURCES[0], "GAP", "2026-01-02T00:00:00Z");
    await at(E, SOURCES[2], "QUARANTINED", "2026-01-04T00:00:00Z");
    // non-matching, each older than every match so the ORDER BY cannot hide them:
    await at(C, SOURCES[0], "WARMING", "2025-01-01T00:00:00Z"); // never attached: the bootstrap sweep owns it
    await at(D, SOURCES[0], "LIVE", "2025-01-01T00:00:00Z"); // scope already recorded
    expect(await recordLearnerHomePreparation(db.sql, P, D, PREP)).toBe("recorded");
    // fenced: the purge removes the learner's rows, so a checkpoint is planted AFTER it to prove the fence predicate itself
    await fenceAndPurgeUser(db.sql, F);
    await at(F, SOURCES[0], "LIVE", "2025-01-01T00:00:00Z");
    await at(G, SOURCES[0], "LIVE", "2025-01-01T00:00:00Z", { name: `${P.name}_other`, version: P.version }); // another projection
    await at(H, SOURCES[0], "LIVE", "2025-01-01T00:00:00Z", { name: P.name, version: P.version + 1 }); // another version
  });

  it("lists every attached, unscoped, unfenced learner of this projection version exactly once, oldest-attached first", async () => {
    expect(await list(50)).toEqual([A, B, E]);
  });

  it("a scope recorded under ANOTHER projection version does not count; recording it here removes the learner", async () => {
    expect(await recordLearnerHomePreparation(db.sql, { name: P.name, version: P.version + 7 }, B, PREP)).toBe("recorded");
    expect(await list(50)).toEqual([A, B, E]);
    expect(await recordLearnerHomePreparation(db.sql, P, B, PREP)).toBe("recorded");
    expect(await list(50)).toEqual([A, E]);
    expect(await recordLearnerHomePreparation(db.sql, P, B, null)).toBe("cleared"); // a proven absence puts it back
    expect(await list(50)).toEqual([A, B, E]);
  });

  it("honours the limit and the (case-insensitive) exclusions, so the learners behind backed-off ones surface", async () => {
    expect(await list(1)).toEqual([A]);
    expect(await list(1, [A.toUpperCase()])).toEqual([B]);
    expect(await list(50, ["not-a-uuid"])).toEqual([A, B, E]);
  });

  it("rejects an out-of-range limit", async () => {
    for (const limit of [0, -1, 1.5, MAX_SCOPE_REPAIR_BATCH + 1]) await expect(list(limit)).rejects.toBeInstanceOf(RangeError);
  });
});
