/**
 * @fileoverview Canonical runtime surface of the W8-C `planner.getPlannerBaseline` v1 query
 * (`contracts/schema/queries/planner.get-planner-baseline.v1.json`; WAVE8_EXECUTION_BRIEF §2 T6, T19, T22, §4 "W8-C").
 *
 * One page of the COMBINED Planner baseline: per learner (ascending user id), every `program_days` and `tasks` row RAW
 * — free text raw PLUS its T19 digest, the topic key in its T2 / T19 form — with each row's `rowSha256`, and the two
 * stream positions read in the same `REPEATABLE READ READ ONLY` snapshot. Served by W8-B (internal GET, caller
 * `platform-planner` only), consumed by the Spring backfill (W8-E) through W8-H's client.
 *
 * The cross-field rules JSON Schema cannot express are exported for producers and consumers:
 *  - {@link hasPlannerBaselinePageOrder}: at most `limit` learners, strictly ascending, cursor = last learner;
 *  - {@link hasPlannerBaselineRowIntegrity}: every digest equals the digest of its raw value, the topic-key form is
 *    consistent, and every `rowSha256` equals the digest of the row state a fact of the same row carries.
 * Parity-locked in `src/__tests__/planner-baseline-snapshot.test.ts` and `neutral-parity.ts`.
 */

import {
  computeTextDigest,
  computeTextDigestOrNull,
  isLearningLegacyDate,
  isLearningLegacyKey128OrNull,
  isLearningLegacySmallint,
  isLearningLegacySmallintOrNull,
  isLearningLegacyTimestamp,
  isLearningLegacyTimestampOrNull,
  isLearningRecord,
  isLearningUuid,
  isLearningUuidOrNull,
  isTextDigest,
  isTextDigestOrNull,
  learningCodePointLength,
  type LearningLegacyDate,
  type LearningLegacyTimestamp,
  type TextDigest,
} from "./learning-text-digest.js";
import { isPlannerLegacyCode32, isPlannerRowSha256 } from "./planner-program-day-state-changed-events.js";
import {
  PLANNER_TOPIC_KEY_MAX_LENGTH,
  computePlannerProgramDayRowSha256,
  computePlannerTaskRowSha256,
  type PlannerProgramDayRowState,
  type PlannerTaskRowState,
} from "./planner-row-digest.js";

export const PLANNER_BASELINE_QUERY_NAME = "planner.getPlannerBaseline" as const;
/** The internal GET route (W8-B). */
export const PLANNER_BASELINE_PATH = "/v1/internal/planner/planner-baseline" as const;
/** The ONE caller the central ceiling `PLANNER_BASELINE_ONLY_CALLER_IDS` admits. */
export const PLANNER_BASELINE_CALLER_ID = "platform-planner" as const;
export const PLANNER_BASELINE_MIN_LIMIT = 1 as const;
export const PLANNER_BASELINE_MAX_LIMIT = 10 as const;

export const PLANNER_BASELINE_REQUEST_FIELDS = ["afterUserId", "limit"] as const;
export const PLANNER_BASELINE_RESPONSE_FIELDS = ["learners", "nextAfterUserId"] as const;
export const PLANNER_BASELINE_LEARNER_FIELDS = ["userId", "plannerStreamPosition", "plannerFactStreamPosition", "days", "tasks"] as const;
export const PLANNER_BASELINE_PROGRAM_DAY_FIELDS = [
  "programDayId",
  "dayDate",
  "dayNumber",
  "phase",
  "isBuffer",
  "isExamDay",
  "isRestDay",
  "note",
  "noteDigest",
  "editNote",
  "editNoteDigest",
  "editedAt",
  "closedAt",
  "createdAt",
  "updatedAt",
  "rowSha256",
] as const;
export const PLANNER_BASELINE_TASK_FIELDS = [
  "taskId",
  "programDayId",
  "subjectKey",
  "topicKey",
  "topicKeyOversize",
  "type",
  "title",
  "titleDigest",
  "targetQuestions",
  "status",
  "carriedFromTaskId",
  "carryCount",
  "sortOrder",
  "completedAt",
  "cancelNote",
  "cancelNoteDigest",
  "createdAt",
  "updatedAt",
  "rowSha256",
] as const;

export interface GetPlannerBaselineRequest {
  afterUserId?: string;
  limit: number;
}

export interface PlannerBaselineProgramDay {
  programDayId: string;
  dayDate: LearningLegacyDate;
  dayNumber: number;
  phase: string;
  isBuffer: boolean;
  isExamDay: boolean;
  isRestDay: boolean;
  note: string | null;
  noteDigest: TextDigest | null;
  editNote: string | null;
  editNoteDigest: TextDigest | null;
  editedAt: LearningLegacyTimestamp | null;
  closedAt: LearningLegacyTimestamp | null;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
  rowSha256: string;
}

export interface PlannerBaselineTask {
  taskId: string;
  programDayId: string;
  subjectKey: string | null;
  topicKey: string | null;
  topicKeyOversize: TextDigest | null;
  type: string;
  title: string;
  titleDigest: TextDigest;
  targetQuestions: number | null;
  status: string;
  carriedFromTaskId: string | null;
  carryCount: number;
  sortOrder: number;
  completedAt: LearningLegacyTimestamp | null;
  cancelNote: string | null;
  cancelNoteDigest: TextDigest | null;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
  rowSha256: string;
}

export interface PlannerBaselineLearner {
  userId: string;
  plannerStreamPosition: number;
  plannerFactStreamPosition: number;
  days: PlannerBaselineProgramDay[];
  tasks: PlannerBaselineTask[];
}

export interface GetPlannerBaselineResponse {
  learners: PlannerBaselineLearner[];
  nextAfterUserId: string | null;
}

type Check = (v: unknown) => boolean;

function closed<K extends string>(fields: readonly K[], checks: Record<K, Check>, optional: readonly K[] = []) {
  return (v: unknown): boolean => {
    if (!isLearningRecord(v)) return false;
    const present = Object.keys(v);
    if (present.some((k) => !(fields as readonly string[]).includes(k))) return false;
    for (const f of fields) {
      if (!(f in v)) {
        if (optional.includes(f)) continue;
        return false;
      }
      if (!checks[f](v[f])) return false;
    }
    return true;
  };
}

const arrayOf = (check: Check): Check => (v) => Array.isArray(v) && v.every(check);
const isBool: Check = (v) => typeof v === "boolean";
const isStringOrNull: Check = (v) => v === null || typeof v === "string";
const isPosition: Check = (v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export const isPlannerBaselineProgramDay = closed(PLANNER_BASELINE_PROGRAM_DAY_FIELDS, {
  programDayId: isLearningUuid,
  dayDate: isLearningLegacyDate,
  dayNumber: isLearningLegacySmallint,
  phase: isPlannerLegacyCode32,
  isBuffer: isBool,
  isExamDay: isBool,
  isRestDay: isBool,
  note: isStringOrNull,
  noteDigest: isTextDigestOrNull,
  editNote: isStringOrNull,
  editNoteDigest: isTextDigestOrNull,
  editedAt: isLearningLegacyTimestampOrNull,
  closedAt: isLearningLegacyTimestampOrNull,
  createdAt: isLearningLegacyTimestamp,
  updatedAt: isLearningLegacyTimestamp,
  rowSha256: isPlannerRowSha256,
}) as (v: unknown) => v is PlannerBaselineProgramDay;

export const isPlannerBaselineTask = closed(PLANNER_BASELINE_TASK_FIELDS, {
  taskId: isLearningUuid,
  programDayId: isLearningUuid,
  subjectKey: isLearningLegacyKey128OrNull,
  topicKey: isLearningLegacyKey128OrNull,
  topicKeyOversize: isTextDigestOrNull,
  type: isPlannerLegacyCode32,
  title: (v) => typeof v === "string",
  titleDigest: isTextDigest,
  targetQuestions: isLearningLegacySmallintOrNull,
  status: isPlannerLegacyCode32,
  carriedFromTaskId: isLearningUuidOrNull,
  carryCount: isLearningLegacySmallint,
  sortOrder: isLearningLegacySmallint,
  completedAt: isLearningLegacyTimestampOrNull,
  cancelNote: isStringOrNull,
  cancelNoteDigest: isTextDigestOrNull,
  createdAt: isLearningLegacyTimestamp,
  updatedAt: isLearningLegacyTimestamp,
  rowSha256: isPlannerRowSha256,
}) as (v: unknown) => v is PlannerBaselineTask;

export const isPlannerBaselineLearner = closed(PLANNER_BASELINE_LEARNER_FIELDS, {
  userId: isLearningUuid,
  plannerStreamPosition: isPosition,
  plannerFactStreamPosition: isPosition,
  days: arrayOf(isPlannerBaselineProgramDay),
  tasks: arrayOf(isPlannerBaselineTask),
}) as (v: unknown) => v is PlannerBaselineLearner;

/** True iff `v` is a valid CLOSED request (`limit` 1..10, optional uuid cursor, nothing else). */
export function isGetPlannerBaselineRequest(v: unknown): v is GetPlannerBaselineRequest {
  return closed(
    PLANNER_BASELINE_REQUEST_FIELDS,
    {
      afterUserId: isLearningUuid,
      limit: (l) => typeof l === "number" && Number.isInteger(l) && l >= PLANNER_BASELINE_MIN_LIMIT && l <= PLANNER_BASELINE_MAX_LIMIT,
    },
    ["afterUserId"],
  )(v);
}

/** True iff `v` is a valid CLOSED response page (the schema domain; ordering is {@link hasPlannerBaselinePageOrder}). */
export function isGetPlannerBaselineResponse(v: unknown): v is GetPlannerBaselineResponse {
  return closed(PLANNER_BASELINE_RESPONSE_FIELDS, {
    learners: arrayOf(isPlannerBaselineLearner),
    nextAfterUserId: isLearningUuidOrNull,
  })(v);
}

/**
 * The cross-element / cross-message page rules JSON Schema does not express: at most `limit` (<= 10) learners, strictly
 * ascending by user id (PostgreSQL uuid order = the order of the canonical lowercase text), and a non-null
 * `nextAfterUserId` equal to the last learner's id. The producer guarantees them; a consumer checks them.
 */
export function hasPlannerBaselinePageOrder(page: GetPlannerBaselineResponse, limit: number = PLANNER_BASELINE_MAX_LIMIT): boolean {
  if (page.learners.length > Math.min(limit, PLANNER_BASELINE_MAX_LIMIT)) return false;
  const ids = page.learners.map((l) => l.userId.toLowerCase());
  for (let i = 1; i < ids.length; i++) if (!(ids[i - 1]! < ids[i]!)) return false;
  if (page.nextAfterUserId !== null) return ids.length > 0 && page.nextAfterUserId.toLowerCase() === ids[ids.length - 1];
  return true;
}

/** The canonical row state of a baseline day row (the row state a `planner.program-day.state.changed` fact carries). */
export function plannerBaselineProgramDayRowState(userId: string, day: PlannerBaselineProgramDay): PlannerProgramDayRowState {
  return {
    userId,
    programDayId: day.programDayId,
    dayDate: day.dayDate,
    dayNumber: day.dayNumber,
    phase: day.phase,
    isBuffer: day.isBuffer,
    isExamDay: day.isExamDay,
    isRestDay: day.isRestDay,
    note: day.noteDigest,
    editNote: day.editNoteDigest,
    editedAt: day.editedAt,
    closedAt: day.closedAt,
    createdAt: day.createdAt,
    updatedAt: day.updatedAt,
  };
}

/** The canonical row state of a baseline task row (the row state a `planner.task.state.changed` fact carries). */
export function plannerBaselineTaskRowState(userId: string, task: PlannerBaselineTask): PlannerTaskRowState {
  return {
    userId,
    taskId: task.taskId,
    programDayId: task.programDayId,
    subjectKey: task.subjectKey,
    topicKey: task.topicKey,
    topicKeyOversize: task.topicKeyOversize,
    type: task.type,
    title: task.titleDigest,
    targetQuestions: task.targetQuestions,
    status: task.status,
    carriedFromTaskId: task.carriedFromTaskId,
    carryCount: task.carryCount,
    sortOrder: task.sortOrder,
    completedAt: task.completedAt,
    cancelNote: task.cancelNoteDigest,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

function sameDigest(a: TextDigest | null, b: TextDigest | null): boolean {
  if (a === null || b === null) return a === b;
  return a.sha256 === b.sha256 && a.length === b.length;
}

/**
 * The cross-field row rules of one learner (T6, T19): every digest is the digest of its raw value (`null` iff raw
 * `null`), an inline topic key has at most 128 code points and is never paired with an oversize digest, and every
 * `rowSha256` equals the digest of the row state a fact of the same legacy row carries.
 */
export function hasPlannerBaselineRowIntegrity(learner: PlannerBaselineLearner): boolean {
  for (const d of learner.days) {
    if (!sameDigest(d.noteDigest, computeTextDigestOrNull(d.note))) return false;
    if (!sameDigest(d.editNoteDigest, computeTextDigestOrNull(d.editNote))) return false;
    if (d.rowSha256 !== computePlannerProgramDayRowSha256(plannerBaselineProgramDayRowState(learner.userId, d))) return false;
  }
  for (const t of learner.tasks) {
    if (!sameDigest(t.titleDigest, computeTextDigest(t.title))) return false;
    if (!sameDigest(t.cancelNoteDigest, computeTextDigestOrNull(t.cancelNote))) return false;
    if (t.topicKey !== null && (t.topicKeyOversize !== null || learningCodePointLength(t.topicKey) > PLANNER_TOPIC_KEY_MAX_LENGTH)) return false;
    if (t.rowSha256 !== computePlannerTaskRowSha256(plannerBaselineTaskRowState(learner.userId, t))) return false;
  }
  return true;
}
