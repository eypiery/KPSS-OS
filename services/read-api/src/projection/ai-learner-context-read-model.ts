/**
 * @fileoverview W10-P — the AI Learner-Context READ MODEL (WAVE10_EXECUTION_BRIEF §4 "W10-P", D-W10-2, D-W10-13, D-W10-15,
 * D-W10-19): composes, for ONE learner, the `readApi.getAiLearnerContext` v1 response from the EXISTING event-fed L4
 * LearnerHome tables, SELECT-only, in ONE `REPEATABLE READ READ ONLY` transaction at the active projection version.
 *
 *  - No new table, no projector, no event, no write of any kind: the read model only reads rows the W4 runtime already
 *    maintains. The learner's Preparation scope comes from the scope cache the runtime writes (`learner_home_preparations`),
 *    read only; this file never records, clears or derives a scope.
 *  - The projection version, the fence check, the per-source checkpoints, the scope and every data row are read inside the
 *    SAME snapshot (§R7), so the watermarks describe exactly the rows served.
 *  - `today` is the Europe/Istanbul calendar date of the read (`app_today()` semantics, D-W10-7), the same rule as the
 *    LearnerHome read model.
 *  - `warming` (§R5.1): the Preparation is unresolved, or one of the four sources is still WARMING (no checkpoint counts as
 *    WARMING at watermark 0). Then NO data field is read or served — never a guess; the consumer falls back to its owner
 *    Queries.
 *  - A learner behind the local anti-resurrection fence is reported `fenced` (the route answers 404); nothing is composed.
 *  - Field semantics mirror the legacy owner reads verbatim (D-W10-13), each proven on the W10-P equivalence fixture:
 *      todayActivity  = progress `ai-context` `todayQuestions` / `todayStudyMinutes`: Σ `question_count` / Σ `duration_min`
 *                       of the sessions dated `today`. L4 holds `correct_count + wrong_count + blank_count` (the owner's
 *                       CHECK `correct + wrong + blank = question_count`), `duration_seconds = duration_min * 60` and
 *                       `completed_at` = the study date at 00:00 UTC (the study-session projector's mapping), so each sum
 *                       is exact;
 *      studySummary   = the same sums over EVERY session of the learner (ALL-TIME, no date window); `periodDays` is only the
 *                       legacy label 14 (D-W10-19);
 *      dueReviewsCount= progress `ai-context` `dueReviewsCount`: review items with status `aktif` and
 *                       `next_review_date <= today`;
 *      todayProgram   = planner `GET /v1/planner/today`: the program day dated `today` (lowest day number on a tie) and its
 *                       tasks by `sort_order`, then id; `dayNumber` null, `isRestDay` false and no task without a day;
 *      recentExams    = exams `ai-context` with the coach limit 5: newest first by date, then creation instant (then id, a
 *                       deterministic tie-break the legacy query leaves open), net = Σ subject nets (exact NUMERIC sum).
 *  - The composed response is checked with the contract predicate before it leaves (fail closed on any drift).
 */

import {
  AI_LEARNER_CONTEXT_MAX_EXAMS,
  AI_LEARNER_CONTEXT_SOURCE_NAMES,
  AI_LEARNER_CONTEXT_STUDY_SUMMARY_PERIOD_DAYS,
  aiLearnerContextFreshnessOf,
  isGetAiLearnerContextResponse,
  type AiLearnerContextExam,
  type AiLearnerContextSourceFreshness,
  type AiLearnerContextStudySummary,
  type AiLearnerContextTask,
  type AiLearnerContextTodayActivity,
  type AiLearnerContextTodayProgram,
  type AssessmentExamType,
  type GetAiLearnerContextResponse,
  type PlannerTaskStatus,
} from "@kpss/contracts";
import type postgres from "postgres";
import { isUserFenced } from "./checkpoint-store.js";
import { InvalidProjectionInputError } from "./errors.js";
import { istanbulCalendarDate } from "./learner-home-read-model.js";
import { assertProjectionIdentity, isUuid, type L4Transaction, type ProjectionIdentity } from "./model.js";
import { readActiveProjectionVersion } from "./projection-pointer.js";
import { LEARNER_HOME_PROJECTION } from "./study-session-source.js";

/** The one transaction mode of every read (also pinned by the read-api scope fence). */
export const AI_LEARNER_CONTEXT_TRANSACTION_MODE = "ISOLATION LEVEL REPEATABLE READ READ ONLY";

export interface ReadAiLearnerContextOptions {
  /** An explicit projection version (tests). Default: the version the read pointer names, read INSIDE the snapshot. */
  readonly projection?: ProjectionIdentity;
  /** The read instant (default: now). It fixes the Europe/Istanbul `today`. */
  readonly now?: Date;
}

export type AiLearnerContextReadOutcome =
  | { readonly status: "ok"; readonly response: GetAiLearnerContextResponse }
  /** The learner is behind the local anti-resurrection fence: nothing is composed. */
  | { readonly status: "fenced" };

/** The composed response failed the contract predicate (an L4 row outside the contract domain): never served. */
export class AiLearnerContextContractViolationError extends Error {
  constructor() {
    super("the composed AI learner context does not satisfy the readApi.getAiLearnerContext v1 contract");
    this.name = "AiLearnerContextContractViolationError";
  }
}

function str(value: unknown): string {
  return String(value);
}

function int(value: unknown): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new AiLearnerContextContractViolationError();
  return n;
}

async function readSourceFreshness(tx: L4Transaction, projection: ProjectionIdentity, userId: string): Promise<AiLearnerContextSourceFreshness[]> {
  const rows = await tx<{ source_name: string; last_applied_sequence: string; stream_state: string }[]>`
    SELECT source_name, last_applied_sequence::text AS last_applied_sequence, stream_state
    FROM projection_checkpoints
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND user_id = ${userId}::uuid
  `;
  const bySource = new Map(rows.map((r) => [str(r.source_name), r]));
  return AI_LEARNER_CONTEXT_SOURCE_NAMES.map((source) => {
    const row = bySource.get(source);
    if (!row) return { source, watermark: 0, freshness: "warming" as const };
    const freshness = aiLearnerContextFreshnessOf(str(row.stream_state));
    if (freshness === null) throw new AiLearnerContextContractViolationError();
    return { source, watermark: int(row.last_applied_sequence), freshness };
  });
}

async function readScope(tx: L4Transaction, projection: ProjectionIdentity, userId: string): Promise<string | null> {
  const rows = await tx<{ preparation_id: string }[]>`
    SELECT preparation_id::text AS preparation_id FROM learner_home_preparations
    WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid
  `;
  return rows.length === 0 ? null : str(rows[0].preparation_id);
}

interface StudySums {
  readonly todayActivity: AiLearnerContextTodayActivity;
  readonly studySummary: AiLearnerContextStudySummary;
}

/** One statement for both study fields: the all-time sums and the `today`-filtered sums (the legacy FILTER form). */
async function readStudySums(tx: L4Transaction, version: number, userId: string, today: string): Promise<StudySums> {
  const rows = await tx<{
    today_questions: string;
    today_minutes: string;
    total_questions: string;
    total_correct: string;
    total_wrong: string;
    total_blank: string;
    total_minutes: string;
  }[]>`
    SELECT
      COALESCE(SUM(correct_count + wrong_count + blank_count) FILTER (WHERE completed_at = (${today}::date)::timestamp AT TIME ZONE 'UTC'), 0)::text AS today_questions,
      COALESCE(SUM(duration_seconds / 60) FILTER (WHERE completed_at = (${today}::date)::timestamp AT TIME ZONE 'UTC'), 0)::text AS today_minutes,
      COALESCE(SUM(correct_count + wrong_count + blank_count), 0)::text AS total_questions,
      COALESCE(SUM(correct_count), 0)::text AS total_correct,
      COALESCE(SUM(wrong_count), 0)::text AS total_wrong,
      COALESCE(SUM(blank_count), 0)::text AS total_blank,
      COALESCE(SUM(duration_seconds / 60), 0)::text AS total_minutes
    FROM learner_home_study_sessions
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid
  `;
  const r = rows[0];
  if (!r) throw new AiLearnerContextContractViolationError();
  return {
    todayActivity: { questions: int(r.today_questions), studyMinutes: int(r.today_minutes) },
    studySummary: {
      periodDays: AI_LEARNER_CONTEXT_STUDY_SUMMARY_PERIOD_DAYS,
      totalQuestions: int(r.total_questions),
      correct: int(r.total_correct),
      wrong: int(r.total_wrong),
      blank: int(r.total_blank),
      studyMinutes: int(r.total_minutes),
    },
  };
}

async function readDueReviewsCount(tx: L4Transaction, version: number, userId: string, today: string): Promise<number> {
  const rows = await tx<{ due: string }[]>`
    SELECT COUNT(*)::text AS due
    FROM learner_home_review_items
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid
      AND status = 'aktif' AND next_review_date <= ${today}::date
  `;
  return int(rows[0]?.due ?? "0");
}

async function readTodayProgram(tx: L4Transaction, version: number, userId: string, today: string): Promise<AiLearnerContextTodayProgram> {
  const days = await tx<{ program_day_id: string; day_number: number; is_rest_day: boolean }[]>`
    SELECT program_day_id::text AS program_day_id, day_number, is_rest_day
    FROM learner_home_planner_days
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid AND day_date = ${today}::date
    ORDER BY day_number, program_day_id
    LIMIT 1
  `;
  const day = days[0];
  if (!day) return { dayNumber: null, isRestDay: false, tasks: [] };
  const tasks = await tx<{ title: string; subject_key: string | null; status: string }[]>`
    SELECT title, subject_key, status
    FROM learner_home_planner_tasks
    WHERE projection_version = ${version} AND user_id = ${userId}::uuid AND program_day_id = ${str(day.program_day_id)}::uuid
    ORDER BY sort_order, task_id
  `;
  return {
    dayNumber: int(day.day_number),
    isRestDay: day.is_rest_day === true,
    tasks: tasks.map(
      (t): AiLearnerContextTask => ({
        title: str(t.title),
        subjectKey: t.subject_key === null ? null : str(t.subject_key),
        status: str(t.status) as PlannerTaskStatus,
      }),
    ),
  };
}

async function readRecentExams(tx: L4Transaction, version: number, userId: string): Promise<AiLearnerContextExam[]> {
  const rows = await tx<{ exam_date: string; exam_type: string; total_net: string }[]>`
    SELECT to_char(e.exam_date, 'YYYY-MM-DD') AS exam_date, e.exam_type,
           COALESCE((
             SELECT SUM(r.net) FROM learner_home_exam_subject_results r
             WHERE r.projection_version = e.projection_version AND r.user_id = e.user_id AND r.exam_id = e.exam_id
           ), 0)::text AS total_net
    FROM learner_home_exams e
    WHERE e.projection_version = ${version} AND e.user_id = ${userId}::uuid
    ORDER BY e.exam_date DESC, e.exam_created_at DESC, e.exam_id
    LIMIT ${AI_LEARNER_CONTEXT_MAX_EXAMS}
  `;
  return rows.map((r) => {
    const totalNet = Number(r.total_net);
    if (!Number.isFinite(totalNet)) throw new AiLearnerContextContractViolationError();
    return { examDate: str(r.exam_date), examType: str(r.exam_type) as AssessmentExamType, totalNet };
  });
}

/**
 * Composes the learner's AI learner context in ONE read-only REPEATABLE READ transaction (one consistent snapshot of the
 * pointer, the fence, the checkpoints, the Preparation scope and every source's rows). Data rows are read only when the
 * response is `ready`.
 */
export async function readAiLearnerContext(sql: postgres.Sql, userId: string, options: ReadAiLearnerContextOptions = {}): Promise<AiLearnerContextReadOutcome> {
  if (options.projection !== undefined) assertProjectionIdentity(options.projection);
  if (!isUuid(userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  const today = istanbulCalendarDate(options.now ?? new Date());

  return sql.begin(AI_LEARNER_CONTEXT_TRANSACTION_MODE, async (tx): Promise<AiLearnerContextReadOutcome> => {
    const projection: ProjectionIdentity = options.projection ?? {
      name: LEARNER_HOME_PROJECTION.name,
      version: await readActiveProjectionVersion(tx, LEARNER_HOME_PROJECTION.name, LEARNER_HOME_PROJECTION.version),
    };
    const version = projection.version;
    if (await isUserFenced(tx, userId)) return { status: "fenced" };
    const sources = await readSourceFreshness(tx, projection, userId);
    const preparationId = await readScope(tx, projection, userId);

    const base = { preparationId, projectionVersion: version, today, sources };
    let response: GetAiLearnerContextResponse;
    if (preparationId === null || sources.some((s) => s.freshness === "warming")) {
      response = { status: "warming", ...base };
    } else {
      const study = await readStudySums(tx, version, userId, today);
      response = {
        status: "ready",
        ...base,
        todayActivity: study.todayActivity,
        studySummary: study.studySummary,
        dueReviewsCount: await readDueReviewsCount(tx, version, userId, today),
        todayProgram: await readTodayProgram(tx, version, userId, today),
        recentExams: await readRecentExams(tx, version, userId),
      };
    }
    if (!isGetAiLearnerContextResponse(response)) throw new AiLearnerContextContractViolationError();
    return { status: "ok", response };
  });
}
