/**
 * @fileoverview Canonical runtime surface of the W10-C AI Learner-Context READ MODEL contract
 * (`contracts/schema/queries/read-api.get-ai-learner-context.v1.json`; WAVE10_EXECUTION_BRIEF §4 "W10-C", D-W10-2,
 * D-W10-13, D-W10-15, D-W10-19): the `readApi.getAiLearnerContext` v1 query served by read-api (W10-P) at
 * `GET /v1/internal/ai-learner-context?userId=` to exactly one caller, `ai-api` (consumed by W10-A2's projection source).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is kept equivalent to the RESOLVED schema
 * (field lists and predicates parity-locked in `src/__tests__/ai-learner-context-contract.test.ts`, types in
 * `neutral-parity.ts`; the services have no `ajv` dependency). Every object is CLOSED. The predicate additionally
 * enforces the one rule JSON Schema does not express here: `sources` lists EVERY {@link AI_LEARNER_CONTEXT_SOURCE_NAMES}
 * entry exactly once, in that order. The `ready` / `warming` coupling is expressed in the schema too and mirrored here:
 *  - `warming` ⇔ the Preparation is unresolved (`preparationId` null) or a source is `warming`; then NO data field;
 *  - `ready` ⇒ `preparationId` is a UUID, no source is `warming`, and `dueReviewsCount` / `todayProgram` / `recentExams`
 *    are present (`todayActivity` / `studySummary` stay optional: W10-P may leave them out of v1, WAVE10 §3.7 risk 4).
 *
 * `studySummary.periodDays` is the legacy LABEL 14 (`AI_COACH_CONTEXT_DAYS`); its sums are ALL-TIME (D-W10-19).
 */

import { ASSESSMENT_EXAM_TYPES, type AssessmentExamType } from "./assessment-exam-changed-events.js";
import { isLearnerHomeIsoDate } from "./learner-home-read-model.js";
import { PLANNER_TASK_STATUSES } from "./planner-day-changed-events.js";
import type { PlannerTaskStatus } from "./planner.js";

/** The query name (`x-contract.name`) and its version. */
export const AI_LEARNER_CONTEXT_QUERY_NAME = "readApi.getAiLearnerContext" as const;
export const AI_LEARNER_CONTEXT_QUERY_VERSION = 1 as const;

/** The internal read route (read-api) and the ONLY caller allowed to use it (the `CON/learner-home-read-model.ts` pattern). */
export const AI_LEARNER_CONTEXT_ROUTE_PATH = "/v1/internal/ai-learner-context" as const;
export const AI_LEARNER_CONTEXT_CALLER = "ai-api" as const;

/** The legacy label of `studySummary.periodDays` (`AI_COACH_CONTEXT_DAYS`); the sums are all-time (D-W10-19). */
export const AI_LEARNER_CONTEXT_STUDY_SUMMARY_PERIOD_DAYS = 14 as const;
/** At most this many recent exams (`AI_COACH_CONTEXT_MAX_EXAMS`). */
export const AI_LEARNER_CONTEXT_MAX_EXAMS = 5 as const;
/** At most this many tasks of today's program day (the LearnerHome bound). */
export const AI_LEARNER_CONTEXT_TASKS_MAX = 100 as const;
export const AI_LEARNER_CONTEXT_TASK_TITLE_MAX_LENGTH = 200 as const;
export const AI_LEARNER_CONTEXT_SUBJECT_KEY_MAX_LENGTH = 128 as const;
export const AI_LEARNER_CONTEXT_DAY_NUMBER_MIN = 1 as const;
export const AI_LEARNER_CONTEXT_DAY_NUMBER_MAX = 82 as const;

/** The response status, in schema order. */
export const AI_LEARNER_CONTEXT_STATUSES = ["ready", "warming"] as const;
export type AiLearnerContextStatus = (typeof AI_LEARNER_CONTEXT_STATUSES)[number];

/** The L4 sources the context is composed from — exactly the read-api source names, in schema order. */
export const AI_LEARNER_CONTEXT_SOURCE_NAMES = [
  "progress.study_sessions",
  "planner.days",
  "assessment.exams",
  "progress.review_items",
] as const;
export type AiLearnerContextSourceName = (typeof AI_LEARNER_CONTEXT_SOURCE_NAMES)[number];

/** A source's freshness, in schema order (`LIVE` → fresh, `GAP` / `QUARANTINED` → stale, `WARMING` → warming). */
export const AI_LEARNER_CONTEXT_FRESHNESS_VALUES = ["fresh", "stale", "warming"] as const;
export type AiLearnerContextFreshness = (typeof AI_LEARNER_CONTEXT_FRESHNESS_VALUES)[number];

/** Maps a read-api `projection_checkpoints.stream_state` to the contract freshness; `null` for an unknown state. */
export function aiLearnerContextFreshnessOf(streamState: string): AiLearnerContextFreshness | null {
  switch (streamState) {
    case "LIVE":
      return "fresh";
    case "GAP":
    case "QUARANTINED":
      return "stale";
    case "WARMING":
      return "warming";
    default:
      return null;
  }
}

/** Exact property lists of every closed object, in schema order (parity-locked against the schema). */
export const AI_LEARNER_CONTEXT_REQUEST_FIELDS = ["userId"] as const;
export const AI_LEARNER_CONTEXT_RESPONSE_FIELDS = [
  "status",
  "preparationId",
  "projectionVersion",
  "today",
  "sources",
  "todayActivity",
  "studySummary",
  "dueReviewsCount",
  "todayProgram",
  "recentExams",
] as const;
/** The response fields present ONLY when `status` is `ready` (absent while `warming`). */
export const AI_LEARNER_CONTEXT_DATA_FIELDS = ["todayActivity", "studySummary", "dueReviewsCount", "todayProgram", "recentExams"] as const;
/** The data fields a `ready` response MUST carry (the other two may be left out of v1 by W10-P). */
export const AI_LEARNER_CONTEXT_READY_REQUIRED_FIELDS = ["dueReviewsCount", "todayProgram", "recentExams"] as const;
export const AI_LEARNER_CONTEXT_SOURCE_FRESHNESS_FIELDS = ["source", "watermark", "freshness"] as const;
export const AI_LEARNER_CONTEXT_TODAY_ACTIVITY_FIELDS = ["questions", "studyMinutes"] as const;
export const AI_LEARNER_CONTEXT_STUDY_SUMMARY_FIELDS = ["periodDays", "totalQuestions", "correct", "wrong", "blank", "studyMinutes"] as const;
export const AI_LEARNER_CONTEXT_TODAY_PROGRAM_FIELDS = ["dayNumber", "isRestDay", "tasks"] as const;
export const AI_LEARNER_CONTEXT_TASK_FIELDS = ["title", "subjectKey", "status"] as const;
export const AI_LEARNER_CONTEXT_EXAM_FIELDS = ["examDate", "examType", "totalNet"] as const;

export interface GetAiLearnerContextRequest {
  userId: string;
}

export interface AiLearnerContextSourceFreshness {
  source: AiLearnerContextSourceName;
  /** The learner's last applied stream sequence of this source; 0 when nothing has been applied. */
  watermark: number;
  freshness: AiLearnerContextFreshness;
}

export interface AiLearnerContextTodayActivity {
  questions: number;
  studyMinutes: number;
}

export interface AiLearnerContextStudySummary {
  /** Legacy label; the sums are all-time (D-W10-19). */
  periodDays: 14;
  totalQuestions: number;
  correct: number;
  wrong: number;
  blank: number;
  studyMinutes: number;
}

export interface AiLearnerContextTask {
  /** 1–200 code points; the only free text of the contract. */
  title: string;
  /** At most 128 code points, or `null`. */
  subjectKey: string | null;
  status: PlannerTaskStatus;
}

export interface AiLearnerContextTodayProgram {
  dayNumber: number | null;
  isRestDay: boolean;
  tasks: AiLearnerContextTask[];
}

export interface AiLearnerContextExam {
  examDate: string;
  examType: AssessmentExamType;
  totalNet: number;
}

export interface GetAiLearnerContextResponse {
  status: AiLearnerContextStatus;
  preparationId: string | null;
  projectionVersion: number;
  today: string;
  sources: AiLearnerContextSourceFreshness[];
  todayActivity?: AiLearnerContextTodayActivity;
  studySummary?: AiLearnerContextStudySummary;
  dueReviewsCount?: number;
  todayProgram?: AiLearnerContextTodayProgram;
  recentExams?: AiLearnerContextExam[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Predicates (schema domain + the predicate-level rule)
// ---------------------------------------------------------------------------------------------------------------------

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const STATUS_SET: ReadonlySet<unknown> = new Set(AI_LEARNER_CONTEXT_STATUSES);
const SOURCE_SET: ReadonlySet<unknown> = new Set(AI_LEARNER_CONTEXT_SOURCE_NAMES);
const FRESHNESS_SET: ReadonlySet<unknown> = new Set(AI_LEARNER_CONTEXT_FRESHNESS_VALUES);
const TASK_STATUS_SET: ReadonlySet<unknown> = new Set(PLANNER_TASK_STATUSES);
const EXAM_TYPE_SET: ReadonlySet<unknown> = new Set(ASSESSMENT_EXAM_TYPES);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Closed object: every own key is one of `fields` and every `required` key is present. */
function hasExactlyKnownKeys(o: Record<string, unknown>, fields: readonly string[], required: readonly string[]): boolean {
  for (const key of Object.keys(o)) if (!fields.includes(key)) return false;
  for (const key of required) if (!Object.prototype.hasOwnProperty.call(o, key)) return false;
  return true;
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function isNonNegativeInt(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

/** String length in Unicode code points (the JSON Schema measure). */
function codePointLength(v: string): number {
  return Array.from(v).length;
}

/** True iff `value` is a valid `GetAiLearnerContextRequest` (closed: exactly `userId`). */
export function isGetAiLearnerContextRequest(value: unknown): value is GetAiLearnerContextRequest {
  return isRecord(value) && hasExactlyKnownKeys(value, AI_LEARNER_CONTEXT_REQUEST_FIELDS, AI_LEARNER_CONTEXT_REQUEST_FIELDS) && isUuid(value.userId);
}

/** True iff `value` is a valid `AiLearnerContextSourceFreshness`. */
export function isAiLearnerContextSourceFreshness(value: unknown): value is AiLearnerContextSourceFreshness {
  if (!isRecord(value)) return false;
  if (!hasExactlyKnownKeys(value, AI_LEARNER_CONTEXT_SOURCE_FRESHNESS_FIELDS, AI_LEARNER_CONTEXT_SOURCE_FRESHNESS_FIELDS)) return false;
  return SOURCE_SET.has(value.source) && isNonNegativeInt(value.watermark) && FRESHNESS_SET.has(value.freshness);
}

/** True iff `value` is a valid `AiLearnerContextTodayActivity`. */
export function isAiLearnerContextTodayActivity(value: unknown): value is AiLearnerContextTodayActivity {
  if (!isRecord(value)) return false;
  if (!hasExactlyKnownKeys(value, AI_LEARNER_CONTEXT_TODAY_ACTIVITY_FIELDS, AI_LEARNER_CONTEXT_TODAY_ACTIVITY_FIELDS)) return false;
  return isNonNegativeInt(value.questions) && isNonNegativeInt(value.studyMinutes);
}

/** True iff `value` is a valid `AiLearnerContextStudySummary` (`periodDays` is exactly the legacy label 14). */
export function isAiLearnerContextStudySummary(value: unknown): value is AiLearnerContextStudySummary {
  if (!isRecord(value)) return false;
  if (!hasExactlyKnownKeys(value, AI_LEARNER_CONTEXT_STUDY_SUMMARY_FIELDS, AI_LEARNER_CONTEXT_STUDY_SUMMARY_FIELDS)) return false;
  return (
    value.periodDays === AI_LEARNER_CONTEXT_STUDY_SUMMARY_PERIOD_DAYS &&
    isNonNegativeInt(value.totalQuestions) &&
    isNonNegativeInt(value.correct) &&
    isNonNegativeInt(value.wrong) &&
    isNonNegativeInt(value.blank) &&
    isNonNegativeInt(value.studyMinutes)
  );
}

/** True iff `value` is a valid `AiLearnerContextTask`. */
export function isAiLearnerContextTask(value: unknown): value is AiLearnerContextTask {
  if (!isRecord(value)) return false;
  if (!hasExactlyKnownKeys(value, AI_LEARNER_CONTEXT_TASK_FIELDS, AI_LEARNER_CONTEXT_TASK_FIELDS)) return false;
  if (typeof value.title !== "string") return false;
  const titleLength = codePointLength(value.title);
  if (titleLength < 1 || titleLength > AI_LEARNER_CONTEXT_TASK_TITLE_MAX_LENGTH) return false;
  const subjectKeyOk =
    value.subjectKey === null ||
    (typeof value.subjectKey === "string" && codePointLength(value.subjectKey) <= AI_LEARNER_CONTEXT_SUBJECT_KEY_MAX_LENGTH);
  return subjectKeyOk && TASK_STATUS_SET.has(value.status);
}

/** True iff `value` is a valid `AiLearnerContextTodayProgram`. */
export function isAiLearnerContextTodayProgram(value: unknown): value is AiLearnerContextTodayProgram {
  if (!isRecord(value)) return false;
  if (!hasExactlyKnownKeys(value, AI_LEARNER_CONTEXT_TODAY_PROGRAM_FIELDS, AI_LEARNER_CONTEXT_TODAY_PROGRAM_FIELDS)) return false;
  const dayNumberOk =
    value.dayNumber === null ||
    (typeof value.dayNumber === "number" &&
      Number.isSafeInteger(value.dayNumber) &&
      value.dayNumber >= AI_LEARNER_CONTEXT_DAY_NUMBER_MIN &&
      value.dayNumber <= AI_LEARNER_CONTEXT_DAY_NUMBER_MAX);
  return (
    dayNumberOk &&
    typeof value.isRestDay === "boolean" &&
    Array.isArray(value.tasks) &&
    value.tasks.length <= AI_LEARNER_CONTEXT_TASKS_MAX &&
    value.tasks.every(isAiLearnerContextTask)
  );
}

/** True iff `value` is a valid `AiLearnerContextExam`. */
export function isAiLearnerContextExam(value: unknown): value is AiLearnerContextExam {
  if (!isRecord(value)) return false;
  if (!hasExactlyKnownKeys(value, AI_LEARNER_CONTEXT_EXAM_FIELDS, AI_LEARNER_CONTEXT_EXAM_FIELDS)) return false;
  return (
    isLearnerHomeIsoDate(value.examDate) &&
    EXAM_TYPE_SET.has(value.examType) &&
    typeof value.totalNet === "number" &&
    Number.isFinite(value.totalNet)
  );
}

/** True iff `sources` lists every {@link AI_LEARNER_CONTEXT_SOURCE_NAMES} entry exactly once, in that order. */
export function hasAiLearnerContextSourceOrder(sources: readonly AiLearnerContextSourceFreshness[]): boolean {
  return sources.length === AI_LEARNER_CONTEXT_SOURCE_NAMES.length && sources.every((s, i) => s.source === AI_LEARNER_CONTEXT_SOURCE_NAMES[i]);
}

/**
 * True iff `value` is a valid `GetAiLearnerContextResponse`: the schema domain (closed at every level), the `ready` /
 * `warming` coupling, and the source-order rule.
 */
export function isGetAiLearnerContextResponse(value: unknown): value is GetAiLearnerContextResponse {
  if (!isRecord(value)) return false;
  if (!hasExactlyKnownKeys(value, AI_LEARNER_CONTEXT_RESPONSE_FIELDS, ["status", "preparationId", "projectionVersion", "today", "sources"])) {
    return false;
  }
  if (!STATUS_SET.has(value.status)) return false;
  if (value.preparationId !== null && !isUuid(value.preparationId)) return false;
  if (typeof value.projectionVersion !== "number" || !Number.isSafeInteger(value.projectionVersion) || value.projectionVersion < 1) return false;
  if (!isLearnerHomeIsoDate(value.today)) return false;
  if (!Array.isArray(value.sources) || !value.sources.every(isAiLearnerContextSourceFreshness)) return false;
  if (!hasAiLearnerContextSourceOrder(value.sources)) return false;

  if (value.todayActivity !== undefined && !isAiLearnerContextTodayActivity(value.todayActivity)) return false;
  if (value.studySummary !== undefined && !isAiLearnerContextStudySummary(value.studySummary)) return false;
  if (value.dueReviewsCount !== undefined && !isNonNegativeInt(value.dueReviewsCount)) return false;
  if (value.todayProgram !== undefined && !isAiLearnerContextTodayProgram(value.todayProgram)) return false;
  if (value.recentExams !== undefined) {
    if (!Array.isArray(value.recentExams) || value.recentExams.length > AI_LEARNER_CONTEXT_MAX_EXAMS) return false;
    if (!value.recentExams.every(isAiLearnerContextExam)) return false;
  }

  const anyWarmingSource = value.sources.some((s) => s.freshness === "warming");
  if (value.status === "ready") {
    if (value.preparationId === null || anyWarmingSource) return false;
    return AI_LEARNER_CONTEXT_READY_REQUIRED_FIELDS.every((f) => Object.prototype.hasOwnProperty.call(value, f));
  }
  // warming: unresolved Preparation or a warming source, and never a data field (never a guess).
  if (value.preparationId !== null && !anyWarmingSource) return false;
  return AI_LEARNER_CONTEXT_DATA_FIELDS.every((f) => !Object.prototype.hasOwnProperty.call(value, f));
}
