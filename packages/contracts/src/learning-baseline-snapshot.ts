/**
 * @fileoverview Canonical runtime surface of the W7-C `progress.getLearningBaseline` v1 query
 * (`contracts/schema/queries/progress.get-learning-baseline.v1.json`; WAVE7_EXECUTION_BRIEF §4 "W7-C", T6, T19, T22, C5,
 * C21, D-W7-18).
 *
 * One page of the COMBINED Learning baseline of progress-api: per learner (ascending user id) the five datasets RAW —
 * free text and `masteryComponentsText` included, because the response is not an outbox envelope — with `hasPhoto`
 * instead of `photo_path`, plus the three per-stream positions, all read in ONE `REPEATABLE READ READ ONLY` transaction.
 * Every date / code / SMALLINT column uses the SAME T22 projection as the five facts, so `snapshot@W == replay(1..W)`
 * holds in canonical mirror form. Caller `platform-learning` only (central ceiling, authorized before parsing). No
 * Preparation key anywhere (T8).
 *
 * The neutral JSON Schema is the source of truth; the predicates below are parity-locked to the RESOLVED schema in
 * `src/__tests__/learning-baseline-snapshot.test.ts` and at compile time in `neutral-parity.ts`. Served by W7-B
 * (`services/progress-api/src/routes/learning-baseline.ts`), consumed by W7-H's `HttpProgressBaselineClient`.
 */

import {
  hasLearningExactKeys,
  isLearningLegacyCode24,
  isLearningLegacyDate,
  isLearningLegacyKey128,
  isLearningLegacyKey128OrNull,
  isLearningLegacySmallint,
  isLearningLegacySmallintOrNull,
  isLearningLegacyTags,
  isLearningLegacyTimestamp,
  isLearningLegacyTimestampOrNull,
  isLearningRecord,
  isLearningUuid,
  isLearningUuidOrNull,
  type LearningLegacyDate,
  type LearningLegacyTagsElement,
  type LearningLegacyTimestamp,
} from "./learning-text-digest.js";

export const LEARNING_BASELINE_QUERY_NAME = "progress.getLearningBaseline" as const;
/** The internal route (W7-B). */
export const LEARNING_BASELINE_PATH = "/v1/internal/progress/learning-baseline" as const;
/** The only caller (`LEARNING_BASELINE_ONLY_CALLER_IDS`). */
export const LEARNING_BASELINE_CALLER_ID = "platform-learning" as const;
/** Page-size bounds (learners per page). */
export const LEARNING_BASELINE_MIN_LIMIT = 1 as const;
export const LEARNING_BASELINE_MAX_LIMIT = 20 as const;

export const LEARNING_BASELINE_REQUEST_FIELDS = ["afterUserId", "limit"] as const;
export const LEARNING_BASELINE_RESPONSE_FIELDS = ["learners", "nextAfterUserId"] as const;
export const LEARNING_BASELINE_LEARNER_FIELDS = ["userId", "watermark", "studySessions", "wrongAnswers", "srItems", "srReviews", "topicProgress"] as const;
export const LEARNING_BASELINE_WATERMARK_FIELDS = ["studySessionStream", "reviewItemStream", "learningFactStream"] as const;
export const LEARNING_BASELINE_STUDY_SESSION_FIELDS = [
  "studySessionId",
  "date",
  "subjectId",
  "topicId",
  "taskId",
  "questionCount",
  "correct",
  "wrong",
  "blank",
  "durationMin",
  "source",
  "createdAt",
] as const;
export const LEARNING_BASELINE_WRONG_ANSWER_FIELDS = [
  "wrongAnswerId",
  "subjectId",
  "topicId",
  "hasPhoto",
  "source",
  "difficulty",
  "mistakeReason",
  "correctReasoning",
  "tags",
  "status",
  "consecutiveCorrect",
  "examId",
  "createdAt",
  "updatedAt",
] as const;
export const LEARNING_BASELINE_SR_ITEM_FIELDS = [
  "reviewItemId",
  "refType",
  "topicId",
  "wrongAnswerId",
  "currentStep",
  "nextReviewDate",
  "status",
  "lapseCount",
  "createdAt",
  "updatedAt",
] as const;
export const LEARNING_BASELINE_SR_REVIEW_FIELDS = ["srReviewId", "reviewItemId", "result", "stepBefore", "stepAfter", "reviewedAt"] as const;
export const LEARNING_BASELINE_TOPIC_PROGRESS_FIELDS = [
  "progressId",
  "topicKey",
  "isCompleted",
  "masteryScore",
  "masteryComponentsText",
  "masteryCalculatedAt",
  "masteryInputVersion",
  "createdAt",
  "updatedAt",
] as const;

export interface GetLearningBaselineRequest {
  afterUserId?: string;
  limit: number;
}

export interface LearningBaselineWatermark {
  studySessionStream: number;
  reviewItemStream: number;
  learningFactStream: number;
}

export interface LearningBaselineStudySession {
  studySessionId: string;
  date: LearningLegacyDate;
  subjectId: string;
  topicId: string;
  taskId: string | null;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
  durationMin: number | null;
  source: string | null;
  createdAt: LearningLegacyTimestamp;
}

export interface LearningBaselineWrongAnswer {
  wrongAnswerId: string;
  subjectId: string;
  topicId: string;
  hasPhoto: boolean;
  source: string | null;
  difficulty: string;
  mistakeReason: string;
  correctReasoning: string;
  tags: LearningLegacyTagsElement[];
  status: string;
  consecutiveCorrect: number;
  examId: string | null;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
}

export interface LearningBaselineSrItem {
  reviewItemId: string;
  refType: string;
  topicId: string | null;
  wrongAnswerId: string | null;
  currentStep: number;
  nextReviewDate: LearningLegacyDate;
  status: string;
  lapseCount: number;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
}

export interface LearningBaselineSrReview {
  srReviewId: string;
  reviewItemId: string;
  result: string;
  stepBefore: number;
  stepAfter: number;
  reviewedAt: LearningLegacyTimestamp;
}

export interface LearningBaselineTopicProgress {
  progressId: string;
  topicKey: string;
  isCompleted: boolean;
  masteryScore: number;
  masteryComponentsText: string | null;
  masteryCalculatedAt: LearningLegacyTimestamp | null;
  /** BIGINT as decimal text (lossless). */
  masteryInputVersion: string;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
}

export interface LearningBaselineLearner {
  userId: string;
  watermark: LearningBaselineWatermark;
  studySessions: LearningBaselineStudySession[];
  wrongAnswers: LearningBaselineWrongAnswer[];
  srItems: LearningBaselineSrItem[];
  srReviews: LearningBaselineSrReview[];
  topicProgress: LearningBaselineTopicProgress[];
}

export interface GetLearningBaselineResponse {
  learners: LearningBaselineLearner[];
  nextAfterUserId: string | null;
}

type Check = (v: unknown) => boolean;
const isString: Check = (v) => typeof v === "string";
const isStringOrNull: Check = (v) => v === null || typeof v === "string";
const isBool: Check = (v) => typeof v === "boolean";
const isPosition: Check = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isBigintText: Check = (v) => typeof v === "string" && /^-?\d{1,19}$/.test(v);
const isMistakeReason: Check = isLearningLegacyKey128;

function closed(fields: readonly string[], spec: Record<string, Check>): Check {
  return (v) => isLearningRecord(v) && hasLearningExactKeys(v, fields) && fields.every((k) => spec[k]!(v[k]));
}
const arrayOf = (c: Check): Check => (v) => Array.isArray(v) && v.every(c);

export const isLearningBaselineWatermark = closed(LEARNING_BASELINE_WATERMARK_FIELDS, {
  studySessionStream: isPosition,
  reviewItemStream: isPosition,
  learningFactStream: isPosition,
}) as (v: unknown) => v is LearningBaselineWatermark;

export const isLearningBaselineStudySession = closed(LEARNING_BASELINE_STUDY_SESSION_FIELDS, {
  studySessionId: isLearningUuid,
  date: isLearningLegacyDate,
  subjectId: isLearningLegacyKey128,
  topicId: isLearningLegacyKey128,
  taskId: isLearningUuidOrNull,
  questionCount: isLearningLegacySmallint,
  correct: isLearningLegacySmallint,
  wrong: isLearningLegacySmallint,
  blank: isLearningLegacySmallint,
  durationMin: isLearningLegacySmallintOrNull,
  source: isStringOrNull,
  createdAt: isLearningLegacyTimestamp,
}) as (v: unknown) => v is LearningBaselineStudySession;

export const isLearningBaselineWrongAnswer = closed(LEARNING_BASELINE_WRONG_ANSWER_FIELDS, {
  wrongAnswerId: isLearningUuid,
  subjectId: isLearningLegacyKey128,
  topicId: isLearningLegacyKey128,
  hasPhoto: isBool,
  source: isStringOrNull,
  difficulty: isLearningLegacyCode24,
  mistakeReason: isMistakeReason,
  correctReasoning: isString,
  tags: isLearningLegacyTags,
  status: isLearningLegacyCode24,
  consecutiveCorrect: isLearningLegacySmallint,
  examId: isLearningUuidOrNull,
  createdAt: isLearningLegacyTimestamp,
  updatedAt: isLearningLegacyTimestamp,
}) as (v: unknown) => v is LearningBaselineWrongAnswer;

export const isLearningBaselineSrItem = closed(LEARNING_BASELINE_SR_ITEM_FIELDS, {
  reviewItemId: isLearningUuid,
  refType: isLearningLegacyCode24,
  topicId: isLearningLegacyKey128OrNull,
  wrongAnswerId: isLearningUuidOrNull,
  currentStep: isLearningLegacySmallint,
  nextReviewDate: isLearningLegacyDate,
  status: isLearningLegacyCode24,
  lapseCount: isLearningLegacySmallint,
  createdAt: isLearningLegacyTimestamp,
  updatedAt: isLearningLegacyTimestamp,
}) as (v: unknown) => v is LearningBaselineSrItem;

export const isLearningBaselineSrReview = closed(LEARNING_BASELINE_SR_REVIEW_FIELDS, {
  srReviewId: isLearningUuid,
  reviewItemId: isLearningUuid,
  result: isLearningLegacyCode24,
  stepBefore: isLearningLegacySmallint,
  stepAfter: isLearningLegacySmallint,
  reviewedAt: isLearningLegacyTimestamp,
}) as (v: unknown) => v is LearningBaselineSrReview;

export const isLearningBaselineTopicProgress = closed(LEARNING_BASELINE_TOPIC_PROGRESS_FIELDS, {
  progressId: isLearningUuid,
  topicKey: isLearningLegacyKey128,
  isCompleted: isBool,
  masteryScore: isLearningLegacySmallint,
  masteryComponentsText: isStringOrNull,
  masteryCalculatedAt: isLearningLegacyTimestampOrNull,
  masteryInputVersion: isBigintText,
  createdAt: isLearningLegacyTimestamp,
  updatedAt: isLearningLegacyTimestamp,
}) as (v: unknown) => v is LearningBaselineTopicProgress;

export const isLearningBaselineLearner = closed(LEARNING_BASELINE_LEARNER_FIELDS, {
  userId: isLearningUuid,
  watermark: isLearningBaselineWatermark,
  studySessions: arrayOf(isLearningBaselineStudySession),
  wrongAnswers: arrayOf(isLearningBaselineWrongAnswer),
  srItems: arrayOf(isLearningBaselineSrItem),
  srReviews: arrayOf(isLearningBaselineSrReview),
  topicProgress: arrayOf(isLearningBaselineTopicProgress),
}) as (v: unknown) => v is LearningBaselineLearner;

/** True iff `v` is a valid CLOSED request: `limit` 1..20, optional UUID `afterUserId`, nothing else. */
export function isGetLearningBaselineRequest(v: unknown): v is GetLearningBaselineRequest {
  if (!isLearningRecord(v)) return false;
  const keys = Object.keys(v);
  if (!keys.every((k) => (LEARNING_BASELINE_REQUEST_FIELDS as readonly string[]).includes(k)) || !keys.includes("limit")) return false;
  if ("afterUserId" in v && !isLearningUuid(v.afterUserId)) return false;
  return typeof v.limit === "number" && Number.isInteger(v.limit) && v.limit >= LEARNING_BASELINE_MIN_LIMIT && v.limit <= LEARNING_BASELINE_MAX_LIMIT;
}

/** True iff `v` is a valid CLOSED response page (the schema domain; ordering is {@link hasLearningBaselinePageOrder}). */
export function isGetLearningBaselineResponse(v: unknown): v is GetLearningBaselineResponse {
  return closed(LEARNING_BASELINE_RESPONSE_FIELDS, {
    learners: arrayOf(isLearningBaselineLearner),
    nextAfterUserId: isLearningUuidOrNull,
  })(v);
}

/**
 * The cross-element / cross-message page rules JSON Schema does not express: at most `limit` (<= 20) learners, strictly
 * ascending by user id (PostgreSQL uuid order = the order of the canonical lowercase text), and a non-null
 * `nextAfterUserId` equal to the last learner's id. The producer guarantees them; a consumer checks them.
 */
export function hasLearningBaselinePageOrder(page: GetLearningBaselineResponse, limit: number = LEARNING_BASELINE_MAX_LIMIT): boolean {
  if (page.learners.length > Math.min(limit, LEARNING_BASELINE_MAX_LIMIT)) return false;
  const ids = page.learners.map((l) => l.userId.toLowerCase());
  for (let i = 1; i < ids.length; i++) if (!(ids[i - 1]! < ids[i]!)) return false;
  if (page.nextAfterUserId !== null) return ids.length > 0 && page.nextAfterUserId.toLowerCase() === ids[ids.length - 1];
  return true;
}
