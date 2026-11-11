/**
 * @fileoverview Canonical runtime surface for the W4-M Assessment (practice exams) PROJECTION SOURCE CONTRACT
 * (docs/architecture/W4M_ASSESSMENT_SOURCE.md §2; PLATFORM_ARCHITECTURE §R8–§R10):
 *
 *  - the `assessment.exam.changed` v1 event
 *    (`contracts/schema/events/assessment-exam-changed.v1.json`), and
 *  - the `assessment.getExamSnapshot` v1 query
 *    (`contracts/schema/queries/assessment.get-exam-snapshot.v1.json`).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is kept equivalent to the RESOLVED schemas
 * and parity-locked in `src/__tests__/assessment-exam-source-contract.test.ts` (same pattern as
 * `planner-day-changed-events.ts` for W4-L — the services have no `ajv` dependency).
 *
 * The event is an ORDERED learner stream (`aggregateType` `learner_exams`, `aggregateId` = the learner's user id,
 * `aggregateVersion` = the gapless per-learner exams stream sequence). One event per changed exam, carrying that exam's
 * COMPLETE live state (the exam plus all of its subject results) or, after a delete, a TOMBSTONE (`deleted: true` with
 * only `userId`, `examId`, `deleted`). It does NOT use the §R9 self-contained-replacement exception — a consumer that
 * has applied sequence N and receives N+2 must treat N+1 as a GAP.
 *
 * The live state, the tombstone and the subject result are CLOSED (`additionalProperties: false`,
 * contracts/VERSIONING.md): the predicates reject any undeclared key there. The envelope and the query request /
 * response objects stay open.
 *
 * Beyond the schema domain, the state predicates also check three PRODUCER GUARANTEES JSON Schema cannot express
 * exactly (and the parity test pins each one as a deliberate, documented difference):
 *  - `subjectResults` are ordered by `subjectId` ascending in Unicode code point order (PostgreSQL `COLLATE "C"`);
 *  - `subjectId` is unique within an exam (implied by the strict order);
 *  - `net` is EXACTLY a decimal with at most two fraction digits (schema validators check `multipleOf: 0.01` with a
 *    floating-point tolerance; e.g. `0.1 + 0.2` passes Ajv but serializes as `0.30000000000000004`).
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";
import type { ExamTypeDto } from "./exams.js";

/** The semantic event type — the authoritative state of one practice exam of a learner changed (or it was deleted). */
export const ASSESSMENT_EXAM_CHANGED_EVENT_TYPE = "assessment.exam.changed" as const;

/** The v1 contract MAJOR (`x-contract.version` / `envelopeMajor`). */
export const ASSESSMENT_EXAM_CHANGED_V1_CONTRACT_MAJOR = 1 as const;

/** The concrete envelope version a NEW v1 producer stamps. Callers never choose it. */
export const ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION = "1.0.0" as const;

/** The ordered aggregate: the learner's set of practice exams. */
export const ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE = "learner_exams" as const;

/** The producer identity stamped on the envelope (`x-contract.producer`). */
export const ASSESSMENT_EXAM_CHANGED_PRODUCER = "kpss-exams-api" as const;

/** Page-size bounds of the snapshot query (exams per page); the maximum is also the default. */
export const ASSESSMENT_EXAM_SNAPSHOT_MIN_LIMIT = 1 as const;
export const ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT = 100 as const;

/** The maximum number of subject results one exam carries on the wire. */
export const ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS = 64 as const;

/** `subjectId` bounds in Unicode code points — the owner's `subject_id VARCHAR(128)`, never empty on the wire. */
export const ASSESSMENT_SUBJECT_ID_MIN_LENGTH = 1 as const;
export const ASSESSMENT_SUBJECT_ID_MAX_LENGTH = 128 as const;

/** Bounds of an answer count (`correct` / `wrong` / `blank`): the owner's SMALLINT with CHECK >= 0. */
export const ASSESSMENT_COUNT_MIN = 0 as const;
export const ASSESSMENT_COUNT_MAX = 32767 as const;

/** Bounds of `totalQuestions`: the owner's SMALLINT with CHECK > 0. */
export const ASSESSMENT_TOTAL_QUESTIONS_MIN = 1 as const;
export const ASSESSMENT_TOTAL_QUESTIONS_MAX = 32767 as const;

/** Bounds of `net`: the owner's NUMERIC(5,2) — at most two fraction digits within -999.99..999.99. */
export const ASSESSMENT_NET_MIN = -999.99 as const;
export const ASSESSMENT_NET_MAX = 999.99 as const;
export const ASSESSMENT_NET_FRACTION_DIGITS = 2 as const;

/** The typed failures of the snapshot query (neutral `GetAssessmentExamSnapshotFailureCode`). */
export const ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES = ["SNAPSHOT_STALE", "INVALID_CURSOR"] as const;
export type AssessmentExamSnapshotFailureCode = (typeof ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES)[number];

/** The closed exam-type domain (the Exams `ExamTypeDto` set), in schema order. */
export const ASSESSMENT_EXAM_TYPES = ["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"] as const satisfies readonly ExamTypeDto[];
export type AssessmentExamType = (typeof ASSESSMENT_EXAM_TYPES)[number];

/** The declared (and only permitted) keys of a live state / tombstone / subject result, in schema order. */
export const ASSESSMENT_EXAM_LIVE_STATE_FIELDS = [
  "userId",
  "examId",
  "deleted",
  "date",
  "createdAt",
  "type",
  "totalQuestions",
  "subjectResults",
] as const;
export const ASSESSMENT_EXAM_TOMBSTONE_FIELDS = ["userId", "examId", "deleted"] as const;
export const ASSESSMENT_EXAM_SUBJECT_RESULT_FIELDS = ["subjectId", "correct", "wrong", "blank", "net"] as const;

const CURSOR_MAX_LENGTH = 512;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** The schema's `createdAt` pattern (RFC 3339 UTC, `Z`, up to microseconds); the calendar date is checked separately. */
const UTC_TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?Z$/;
const V1_ENVELOPE_VERSION_RE = /^1\.\d+\.\d+$/;

const LIVE_FIELD_SET: ReadonlySet<string> = new Set(ASSESSMENT_EXAM_LIVE_STATE_FIELDS);
const TOMBSTONE_FIELD_SET: ReadonlySet<string> = new Set(ASSESSMENT_EXAM_TOMBSTONE_FIELDS);
const SUBJECT_RESULT_FIELD_SET: ReadonlySet<string> = new Set(ASSESSMENT_EXAM_SUBJECT_RESULT_FIELDS);
const EXAM_TYPE_SET: ReadonlySet<string> = new Set(ASSESSMENT_EXAM_TYPES);

/** The result of one subject of a practice exam (generated `AssessmentExamSubjectResult`). */
export interface AssessmentExamSubjectResult {
  /** 1–128 code points. */
  subjectId: string;
  correct: number;
  wrong: number;
  blank: number;
  /** At most two fraction digits, -999.99..999.99. */
  net: number;
}

/**
 * The COMPLETE state of one live practice exam (generated `AssessmentExamLiveState`) — the live
 * `assessment.exam.changed` v1 payload and, unchanged, one snapshot exam.
 */
export interface AssessmentExamLiveState {
  userId: string;
  examId: string;
  deleted: false;
  /** `YYYY-MM-DD`. */
  date: string;
  /** RFC 3339 UTC (`Z`), up to microseconds — the ordering tie-breaker after `date`. */
  createdAt: string;
  type: AssessmentExamType;
  totalQuestions: number;
  /** Ordered by `subjectId` (code point order), unique; at most {@link ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS}. */
  subjectResults: AssessmentExamSubjectResult[];
}

/** The payload after a delete (generated `AssessmentExamTombstone`): only the identity and `deleted: true`. */
export interface AssessmentExamTombstone {
  userId: string;
  examId: string;
  deleted: true;
}

/** The `assessment.exam.changed` v1 payload: exactly one of a live state or a tombstone, discriminated by `deleted`. */
export type AssessmentExamState = AssessmentExamLiveState | AssessmentExamTombstone;

/** A concrete `assessment.exam.changed` v1 event: the strict enriched envelope narrowed to v1. */
export type AssessmentExamChangedEvent = EnrichedEventEnvelope<AssessmentExamState> & {
  type: typeof ASSESSMENT_EXAM_CHANGED_EVENT_TYPE;
  payload: AssessmentExamState;
  aggregateType: typeof ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE;
  aggregateId: string;
  /** The learner exams stream sequence, an integer >= 1. */
  aggregateVersion: number;
};

/** `assessment.getExamSnapshot` request (generated `GetAssessmentExamSnapshotRequest`). */
export interface AssessmentExamSnapshotRequest {
  userId: string;
  cursor?: string;
  limit?: number;
}

/** `assessment.getExamSnapshot` response (generated `GetAssessmentExamSnapshotResponse`). */
export interface AssessmentExamSnapshotResponse {
  userId: string;
  /** The source watermark W — the learner exams stream sequence; the SAME on every page of one snapshot. */
  streamSequence: number;
  /** Live exams only, in snapshot order; at most {@link ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT}. */
  exams: AssessmentExamLiveState[];
  nextCursor: string | null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

/**
 * String length in Unicode code points — the JSON Schema `minLength` / `maxLength` measure (and Postgres
 * `char_length`), NOT the UTF-16 code-unit `.length`.
 */
function isStringOfLength(v: unknown, min: number, max: number): v is string {
  if (typeof v !== "string") return false;
  // Fast path (min <= 1 only): code points <= code units, and a non-empty string has >= 1 code point.
  if (min <= 1 && v.length >= min && v.length <= max) return true;
  const n = Array.from(v).length;
  return n >= min && n <= max;
}

function hasExactlyKeys(o: Record<string, unknown>, fields: readonly string[], allowed: ReadonlySet<string>): boolean {
  return fields.every((f) => Object.prototype.hasOwnProperty.call(o, f)) && Object.keys(o).every((k) => allowed.has(k));
}

function isCursor(v: unknown): v is string {
  return isStringOfLength(v, 1, CURSOR_MAX_LENGTH);
}

function isCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= daysInMonth;
}

/** True iff `value` is a real calendar date `YYYY-MM-DD` (the schema's `IsoDate` + `format: date`). */
export function isAssessmentIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  return isCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]));
}

/**
 * True iff `value` is a valid `createdAt`: an RFC 3339 UTC timestamp `YYYY-MM-DDTHH:MM:SS[.f{1,6}]Z` on a real
 * calendar date (the schema's `pattern` + `format: date-time`; no leap second, no offset other than `Z`).
 */
export function isAssessmentUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = UTC_TIMESTAMP_RE.exec(value);
  return m !== null && isAssessmentIsoDate(m[1]);
}

/**
 * True iff `value` is a valid `net`: a finite number within -999.99..999.99 that is EXACTLY a decimal with at most two
 * fraction digits (the nearest double of such a decimal, e.g. `Number("12.25")`; `0.1 + 0.2` is not).
 */
export function isAssessmentNet(value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (value < ASSESSMENT_NET_MIN || value > ASSESSMENT_NET_MAX) return false;
  return Number(value.toFixed(ASSESSMENT_NET_FRACTION_DIGITS)) === value;
}

/**
 * Compares two subject ids in Unicode CODE POINT order — the wire order of `subjectResults` (equal to PostgreSQL
 * `COLLATE "C"` on UTF-8 and to byte order of the UTF-8 encoding; NOT the UTF-16 code-unit order of `<` / `sort()`,
 * which differs for characters above U+FFFF). Negative / zero / positive like a `sort` comparator.
 */
export function compareAssessmentSubjectIds(a: string, b: string): number {
  const ia = a[Symbol.iterator]();
  const ib = b[Symbol.iterator]();
  for (;;) {
    const x = ia.next();
    const y = ib.next();
    if (x.done || y.done) return x.done && y.done ? 0 : x.done ? -1 : 1;
    const cx = x.value.codePointAt(0) ?? 0;
    const cy = y.value.codePointAt(0) ?? 0;
    if (cx !== cy) return cx - cy;
  }
}

/** True iff `value` is a valid closed `AssessmentExamSubjectResult` (every field required, no undeclared key). */
export function isAssessmentExamSubjectResult(value: unknown): value is AssessmentExamSubjectResult {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, ASSESSMENT_EXAM_SUBJECT_RESULT_FIELDS, SUBJECT_RESULT_FIELD_SET)) return false;
  if (!isStringOfLength(value.subjectId, ASSESSMENT_SUBJECT_ID_MIN_LENGTH, ASSESSMENT_SUBJECT_ID_MAX_LENGTH)) return false;
  if (!isIntInRange(value.correct, ASSESSMENT_COUNT_MIN, ASSESSMENT_COUNT_MAX)) return false;
  if (!isIntInRange(value.wrong, ASSESSMENT_COUNT_MIN, ASSESSMENT_COUNT_MAX)) return false;
  if (!isIntInRange(value.blank, ASSESSMENT_COUNT_MIN, ASSESSMENT_COUNT_MAX)) return false;
  return isAssessmentNet(value.net);
}

/**
 * True iff `value` is a valid `subjectResults` list: an array of at most {@link ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS}
 * valid subject results in STRICTLY ascending `subjectId` code point order (hence unique by `subjectId`).
 */
export function isAssessmentExamSubjectResults(value: unknown): value is AssessmentExamSubjectResult[] {
  if (!Array.isArray(value) || value.length > ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS) return false;
  if (!value.every(isAssessmentExamSubjectResult)) return false;
  for (let i = 1; i < value.length; i += 1) {
    if (compareAssessmentSubjectIds(value[i - 1].subjectId, value[i].subjectId) >= 0) return false;
  }
  return true;
}

/** True iff `value` is a valid closed `AssessmentExamLiveState` (every field required, `deleted === false`). */
export function isAssessmentExamLiveState(value: unknown): value is AssessmentExamLiveState {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, ASSESSMENT_EXAM_LIVE_STATE_FIELDS, LIVE_FIELD_SET)) return false;
  if (!isUuid(value.userId) || !isUuid(value.examId)) return false;
  if (value.deleted !== false) return false;
  if (!isAssessmentIsoDate(value.date)) return false;
  if (!isAssessmentUtcTimestamp(value.createdAt)) return false;
  if (typeof value.type !== "string" || !EXAM_TYPE_SET.has(value.type)) return false;
  if (!isIntInRange(value.totalQuestions, ASSESSMENT_TOTAL_QUESTIONS_MIN, ASSESSMENT_TOTAL_QUESTIONS_MAX)) return false;
  return isAssessmentExamSubjectResults(value.subjectResults);
}

/** True iff `value` is a valid closed `AssessmentExamTombstone` (exactly `userId`, `examId`, `deleted: true`). */
export function isAssessmentExamTombstone(value: unknown): value is AssessmentExamTombstone {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, ASSESSMENT_EXAM_TOMBSTONE_FIELDS, TOMBSTONE_FIELD_SET)) return false;
  return isUuid(value.userId) && isUuid(value.examId) && value.deleted === true;
}

/** True iff `value` is a valid `assessment.exam.changed` payload: exactly one of a live state or a tombstone. */
export function isAssessmentExamState(value: unknown): value is AssessmentExamState {
  return isAssessmentExamLiveState(value) || isAssessmentExamTombstone(value);
}

/**
 * STRICT validation of a concrete `assessment.exam.changed` v1 event against the RESOLVED v1 schema domain: a valid
 * M9.2 {@link isEnrichedEventEnvelope}, type exactly `assessment.exam.changed`, envelope version MAJOR `1`,
 * aggregateType exactly `learner_exams`, a UUID `aggregateId`, a REQUIRED integer `aggregateVersion >= 1`, and a valid
 * {@link isAssessmentExamState} payload (live or tombstone).
 *
 * It does NOT assert `aggregateId === payload.userId` (JSON Schema cannot express that cross-field rule); the Exams
 * producer materializer and its relay source-contract fence assert it in addition — exactly as the Planner does.
 */
export function validateAssessmentExamChangedEvent(event: unknown): event is AssessmentExamChangedEvent {
  if (!isEnrichedEventEnvelope<AssessmentExamState>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (e.type !== ASSESSMENT_EXAM_CHANGED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || !V1_ENVELOPE_VERSION_RE.test(e.version)) return false;
  if (e.aggregateType !== ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE) return false;
  if (!isUuid(e.aggregateId)) return false;
  if (!isIntInRange(e.aggregateVersion, 1, Number.MAX_SAFE_INTEGER)) return false;
  return isAssessmentExamState(e.payload);
}

/** True iff `value` is a valid snapshot `limit` (an integer within 1–100). */
export function isAssessmentExamSnapshotLimit(value: unknown): value is number {
  return isIntInRange(value, ASSESSMENT_EXAM_SNAPSHOT_MIN_LIMIT, ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT);
}

/** True iff `value` is a valid `GetAssessmentExamSnapshotRequest` (schema domain; opaque cursor length only). */
export function isAssessmentExamSnapshotRequest(value: unknown): value is AssessmentExamSnapshotRequest {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (value.cursor !== undefined && !isCursor(value.cursor)) return false;
  if (value.limit !== undefined && !isAssessmentExamSnapshotLimit(value.limit)) return false;
  return true;
}

/**
 * True iff `value` is a valid `GetAssessmentExamSnapshotResponse`: live exams only (never a tombstone), at most
 * {@link ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT}. The page ORDER (`date` desc, `createdAt` desc, `examId` asc) is a
 * producer guarantee and is not checked here.
 */
export function isAssessmentExamSnapshotResponse(value: unknown): value is AssessmentExamSnapshotResponse {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (!isIntInRange(value.streamSequence, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (!Array.isArray(value.exams) || value.exams.length > ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT) return false;
  if (!value.exams.every(isAssessmentExamLiveState)) return false;
  if (value.nextCursor !== null && !isCursor(value.nextCursor)) return false;
  return true;
}
