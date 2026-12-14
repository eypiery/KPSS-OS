/**
 * @fileoverview Canonical runtime surface of the W9-C `assessment.getHistoricalResultsBaseline` v1 query
 * (`contracts/schema/queries/assessment.get-historical-results-baseline.v1.json`; WAVE9_EXECUTION_BRIEF §2 T7, T8, T9,
 * §4 "W9-C" / "W9-B").
 *
 * One keyset page of the exams-api historical results baseline: per user of `exams.user_id ∪ exams_stream.user_id`
 * (ascending), the FULL exam set (possibly `[]`) with every subject and topic result, and the user's `watermark`
 * (`exams_stream.last_sequence`, 0 when absent), read in ONE `REPEATABLE READ READ ONLY` transaction. Served by W9-B
 * (internal GET, caller `platform-assessment` only), consumed by the Spring backfill (W9-H) and the parity (W9-R).
 *
 *  - schema-domain predicates: {@link isGetHistoricalResultsBaselineRequest}, {@link isGetHistoricalResultsBaselineResponse};
 *  - the cross-element rules JSON Schema does not express: {@link hasHistoricalResultsBaselinePageOrder} (keyset) and
 *    {@link hasHistoricalResultsBaselineRecordOrder} (per user: unique exams of that user, subjects / topics unique and
 *    sorted in ordinal UTF-16 code-unit order);
 *  - the T7 per-record canonical hash: {@link assessmentHistoricalRecordOf} (the exact T7 members and encodings — `net`
 *    as a 2-fraction-digit string) and {@link computeAssessmentHistoricalRecordHash} = `sha256(JCS(record))`, lowercase
 *    hex (browser-safe: no `node:crypto`). Java computes the same value from the Assessment store (W9-D).
 * Parity-locked in `src/__tests__/assessment-historical-baseline.test.ts` and `neutral-parity.ts`.
 */

import { isAssessmentIsoDate, isAssessmentNet, isAssessmentUtcTimestamp } from "./assessment-exam-changed-events.js";
import { keCanonicalJson } from "./knowledge-engine-canonical-json.js";
import { learningSha256Hex, learningUtf8Bytes } from "./learning-text-digest.js";

export const ASSESSMENT_HISTORICAL_BASELINE_QUERY_NAME = "assessment.getHistoricalResultsBaseline" as const;
/** The internal GET route (W9-B). */
export const ASSESSMENT_HISTORICAL_BASELINE_PATH = "/v1/internal/exams/historical-results-baseline" as const;
/** The ONE caller the central ceiling `ASSESSMENT_BASELINE_ONLY_CALLER_IDS` admits. */
export const ASSESSMENT_HISTORICAL_BASELINE_CALLER_ID = "platform-assessment" as const;
export const ASSESSMENT_HISTORICAL_BASELINE_MIN_LIMIT = 1 as const;
export const ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT = 20 as const;
/** The T7 timestamp form: RFC 3339 UTC, exactly 6 fraction digits, `Z` (formatted in SQL by the producer). */
export const ASSESSMENT_HISTORICAL_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{6}Z$/;

export const HISTORICAL_BASELINE_REQUEST_FIELDS = ["afterUserId", "limit"] as const;
export const HISTORICAL_BASELINE_RESPONSE_FIELDS = ["users", "nextAfterUserId"] as const;
export const HISTORICAL_BASELINE_USER_FIELDS = ["userId", "watermark", "exams"] as const;
/** Exactly the T7 record members. */
export const HISTORICAL_BASELINE_EXAM_FIELDS = [
  "id",
  "userId",
  "date",
  "name",
  "publisher",
  "note",
  "type",
  "durationMin",
  "totalQuestions",
  "createdAt",
  "updatedAt",
  "subjects",
  "topics",
] as const;
export const HISTORICAL_BASELINE_SUBJECT_RESULT_FIELDS = ["subjectId", "correct", "wrong", "blank", "net"] as const;
export const HISTORICAL_BASELINE_TOPIC_RESULT_FIELDS = ["topicId", "correctCount", "wrongCount", "blankCount"] as const;

export interface GetHistoricalResultsBaselineRequestV1 {
  afterUserId?: string;
  limit: number;
}

export interface HistoricalBaselineSubjectResultV1 {
  subjectId: string;
  correct: number;
  wrong: number;
  blank: number;
  net: number;
}

export interface HistoricalBaselineTopicResultV1 {
  topicId: string;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
}

export interface HistoricalBaselineExamV1 {
  id: string;
  userId: string;
  date: string;
  name: string;
  publisher: string | null;
  note: string | null;
  type: string;
  durationMin: number | null;
  totalQuestions: number;
  createdAt: string;
  updatedAt: string;
  subjects: HistoricalBaselineSubjectResultV1[];
  topics: HistoricalBaselineTopicResultV1[];
}

export interface HistoricalBaselineUserV1 {
  userId: string;
  watermark: number;
  exams: HistoricalBaselineExamV1[];
}

export interface GetHistoricalResultsBaselineResponseV1 {
  users: HistoricalBaselineUserV1[];
  nextAfterUserId: string | null;
}

/** The T7 canonical record of one exam: the wire record with `net` as a 2-fraction-digit string. */
export type AssessmentHistoricalRecord = Omit<HistoricalBaselineExamV1, "subjects"> & {
  subjects: Array<Omit<HistoricalBaselineSubjectResultV1, "net"> & { net: string }>;
};

type Check = (v: unknown) => boolean;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function closed<K extends string>(fields: readonly K[], checks: Record<K, Check>, optional: readonly K[] = []): (v: unknown) => boolean {
  return (v: unknown): boolean => {
    if (!isRecord(v)) return false;
    if (Object.keys(v).some((k) => !(fields as readonly string[]).includes(k))) return false;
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

const codePoints = (s: string): number => [...s].length;
const isUuid: Check = (v) => typeof v === "string" && UUID_RE.test(v);
const isSmallintCount: Check = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 32767;
const boundedString = (max: number): Check => (v) => typeof v === "string" && codePoints(v) <= max;
const isStringOrNull: Check = (v) => v === null || typeof v === "string";
const arrayOf = (check: Check): Check => (v) => Array.isArray(v) && v.every(check);

/** True iff `v` is a T7 timestamp (6 fraction digits, `Z`) on a real calendar date. */
export function isAssessmentHistoricalTimestamp(v: unknown): v is string {
  return typeof v === "string" && ASSESSMENT_HISTORICAL_TIMESTAMP_PATTERN.test(v) && isAssessmentUtcTimestamp(v);
}

export const isHistoricalBaselineSubjectResult = closed(HISTORICAL_BASELINE_SUBJECT_RESULT_FIELDS, {
  subjectId: boundedString(128),
  correct: isSmallintCount,
  wrong: isSmallintCount,
  blank: isSmallintCount,
  net: isAssessmentNet,
}) as (v: unknown) => v is HistoricalBaselineSubjectResultV1;

export const isHistoricalBaselineTopicResult = closed(HISTORICAL_BASELINE_TOPIC_RESULT_FIELDS, {
  topicId: boundedString(128),
  correctCount: isSmallintCount,
  wrongCount: isSmallintCount,
  blankCount: isSmallintCount,
}) as (v: unknown) => v is HistoricalBaselineTopicResultV1;

export const isHistoricalBaselineExam = closed(HISTORICAL_BASELINE_EXAM_FIELDS, {
  id: isUuid,
  userId: isUuid,
  date: isAssessmentIsoDate,
  name: (v) => typeof v === "string",
  publisher: isStringOrNull,
  note: isStringOrNull,
  type: boundedString(32),
  durationMin: (v) => v === null || (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 32767),
  totalQuestions: (v) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 32767,
  createdAt: isAssessmentHistoricalTimestamp,
  updatedAt: isAssessmentHistoricalTimestamp,
  subjects: arrayOf(isHistoricalBaselineSubjectResult),
  topics: arrayOf(isHistoricalBaselineTopicResult),
}) as (v: unknown) => v is HistoricalBaselineExamV1;

export const isHistoricalBaselineUser = closed(HISTORICAL_BASELINE_USER_FIELDS, {
  userId: isUuid,
  watermark: (v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0,
  exams: arrayOf(isHistoricalBaselineExam),
}) as (v: unknown) => v is HistoricalBaselineUserV1;

/** True iff `v` is a valid CLOSED request (`limit` 1..20, optional uuid cursor, nothing else). */
export function isGetHistoricalResultsBaselineRequest(v: unknown): v is GetHistoricalResultsBaselineRequestV1 {
  return closed(
    HISTORICAL_BASELINE_REQUEST_FIELDS,
    {
      afterUserId: isUuid,
      limit: (l) =>
        typeof l === "number" && Number.isInteger(l) && l >= ASSESSMENT_HISTORICAL_BASELINE_MIN_LIMIT && l <= ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT,
    },
    ["afterUserId"],
  )(v);
}

/** True iff `v` is a valid CLOSED response page (schema domain; ordering: {@link hasHistoricalResultsBaselinePageOrder}). */
export function isGetHistoricalResultsBaselineResponse(v: unknown): v is GetHistoricalResultsBaselineResponseV1 {
  return closed(HISTORICAL_BASELINE_RESPONSE_FIELDS, {
    users: (u) => Array.isArray(u) && u.length <= ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT && u.every(isHistoricalBaselineUser),
    nextAfterUserId: (n) => n === null || isUuid(n),
  })(v);
}

/**
 * The keyset rules: at most `limit` (<= 20) users, strictly ascending by user id (PostgreSQL uuid order = the order of
 * the canonical lowercase text), and a non-null `nextAfterUserId` equal to the last user's id.
 */
export function hasHistoricalResultsBaselinePageOrder(page: GetHistoricalResultsBaselineResponseV1, limit: number = ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT): boolean {
  if (page.users.length > Math.min(limit, ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT)) return false;
  const ids = page.users.map((u) => u.userId.toLowerCase());
  for (let i = 1; i < ids.length; i++) if (!(ids[i - 1]! < ids[i]!)) return false;
  if (page.nextAfterUserId !== null) return ids.length > 0 && page.nextAfterUserId.toLowerCase() === ids[ids.length - 1];
  return true;
}

/**
 * The per-user record rules: every exam belongs to the user and appears once; inside an exam, subjects are unique and
 * strictly ascending by `subjectId` and topics by `topicId`, in ordinal UTF-16 code-unit order (T7: JS `<` / `sort()` =
 * Java `String.compareTo`).
 */
export function hasHistoricalResultsBaselineRecordOrder(user: HistoricalBaselineUserV1): boolean {
  const ids = new Set<string>();
  for (const e of user.exams) {
    if (e.userId.toLowerCase() !== user.userId.toLowerCase() || ids.has(e.id.toLowerCase())) return false;
    ids.add(e.id.toLowerCase());
    for (let i = 1; i < e.subjects.length; i++) if (!(e.subjects[i - 1]!.subjectId < e.subjects[i]!.subjectId)) return false;
    for (let i = 1; i < e.topics.length; i++) if (!(e.topics[i - 1]!.topicId < e.topics[i]!.topicId)) return false;
  }
  return true;
}

/** T7 `net`: exactly two fraction digits (`"7.50"`, `"-1.25"`, `"0.00"`), TS `Number(net).toFixed(2)`; refuses a non-net. */
export function assessmentHistoricalNetString(net: number): string {
  if (!isAssessmentNet(net)) throw new RangeError("net is not a NUMERIC(5,2) value with at most two decimals");
  return Number(net).toFixed(2);
}

/**
 * The T7 canonical record of one baseline exam: the same members and values, ids lowercased, `net` as a 2-fraction-digit
 * string, subjects sorted by `subjectId` and topics by `topicId` (ordinal UTF-16). Any absent value is a defect
 * (the exam must satisfy {@link isHistoricalBaselineExam}); nothing is defaulted.
 */
export function assessmentHistoricalRecordOf(exam: HistoricalBaselineExamV1): AssessmentHistoricalRecord {
  if (!isHistoricalBaselineExam(exam)) throw new TypeError("not a valid historical baseline exam");
  const ordinal = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  return {
    id: exam.id.toLowerCase(),
    userId: exam.userId.toLowerCase(),
    date: exam.date,
    name: exam.name,
    publisher: exam.publisher,
    note: exam.note,
    type: exam.type,
    durationMin: exam.durationMin,
    totalQuestions: exam.totalQuestions,
    createdAt: exam.createdAt,
    updatedAt: exam.updatedAt,
    subjects: exam.subjects
      .map((s) => ({ subjectId: s.subjectId, correct: s.correct, wrong: s.wrong, blank: s.blank, net: assessmentHistoricalNetString(s.net) }))
      .sort((a, b) => ordinal(a.subjectId, b.subjectId)),
    topics: exam.topics
      .map((t) => ({ topicId: t.topicId, correctCount: t.correctCount, wrongCount: t.wrongCount, blankCount: t.blankCount }))
      .sort((a, b) => ordinal(a.topicId, b.topicId)),
  };
}

/** The RFC 8785 canonical JSON of the T7 record of `exam`. */
export function assessmentHistoricalRecordCanonicalJson(exam: HistoricalBaselineExamV1): string {
  return keCanonicalJson(assessmentHistoricalRecordOf(exam));
}

/** T7: `sha256(JCS(record))`, UTF-8, lowercase hex. */
export function computeAssessmentHistoricalRecordHash(exam: HistoricalBaselineExamV1): string {
  return learningSha256Hex(learningUtf8Bytes(assessmentHistoricalRecordCanonicalJson(exam)));
}
