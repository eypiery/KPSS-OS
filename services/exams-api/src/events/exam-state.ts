/**
 * @fileoverview The ONE row → `AssessmentExamLiveState` mapping of the W4-M Exams projection source
 * (docs/architecture/W4M_ASSESSMENT_SOURCE.md §2.1). Shared by the `assessment.exam.changed` materializer and the
 * `assessment.getExamSnapshot` query so an event payload and a snapshot exam can never drift apart.
 *
 * Only the declared contract field set is ever selected / copied: no `name`, `publisher`, `note` (free text stays with
 * the owner), no `duration_min`, no topic results, no `updated_at`.
 *
 * Wire forms (W4-M §4.1):
 *  - `date` is `to_char(date, 'YYYY-MM-DD')`;
 *  - `createdAt` is the stored `created_at` in UTC with MICROSECONDS (`…T12:34:56.123456Z`), so it stays an exact
 *    ordering tie-breaker and an exact keyset position (a JS `Date` would cut it to milliseconds);
 *  - `net` is the stored NUMERIC(5,2) TEXT turned into a number (`Number("12.25")`), never arithmetic, so it is exactly
 *    the nearest double of a two-decimal value (`isAssessmentNet`);
 *  - subject results are in Unicode code point order of `subjectId` (`compareAssessmentSubjectIds`, PostgreSQL
 *    `COLLATE "C"`); `(exam_id, subject_id)` is unique in the owner DB, so the order is strict.
 *
 * LEGACY DATA DEGRADES, NEVER BLOCKS (W4-L D8, binding for W4-M). Rows the owner database can hold but the contract
 * cannot carry never make a write or a snapshot fail; the owner's rows are never modified:
 *  - a subject result whose `subject_id` is empty (the column is `VARCHAR(128) NOT NULL` without a CHECK; no entry
 *    point writes one) carries no usable identity and is left out of the exam's wire state;
 *  - an exam with more than 64 subject results (the import path does not bound it) carries its first 64 in contract
 *    order;
 *  - an exam the contract cannot represent AT ALL — a `type` outside the four-value enum (`VARCHAR(32)` without a
 *    CHECK), a `date` or `created_at` whose year is outside 0001–9999 (or infinite) — never appears as a LIVE state:
 *    the snapshot leaves it out (`representable = false`), and a write that touches it (create / replace / delete)
 *    emits its (always representable) TOMBSTONE, so the stream agrees with the snapshot even when an import turns a
 *    representable exam into an unrepresentable one under the same id (W4M_ASSESSMENT_SOURCE.md §6 D2). The emitter
 *    takes the learner's stream lock first and allocates exactly one sequence per emitted event (gapless). New input
 *    cannot create such a row: the import route refuses an unrepresentable `createdAt` (§6 D3).
 * Counts (`SMALLINT CHECK >= 0`), `total_questions` (`SMALLINT CHECK > 0`) and `net` (`NUMERIC(5,2)`) are always within
 * the contract bounds by the owner's own DDL; a violation there would be a corruption and fails loudly (the materializer
 * / snapshot validate every state).
 */

import type postgres from "postgres";
import {
  ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS,
  ASSESSMENT_EXAM_TYPES,
  ASSESSMENT_SUBJECT_ID_MAX_LENGTH,
  ASSESSMENT_SUBJECT_ID_MIN_LENGTH,
  compareAssessmentSubjectIds,
  isAssessmentIsoDate,
  isAssessmentUtcTimestamp,
  type AssessmentExamLiveState,
  type AssessmentExamSubjectResult,
  type AssessmentExamType,
} from "@kpss/contracts";

/** A SQL client or an in-flight transaction handle. */
export type ExamStateExecutor = postgres.Sql | postgres.TransactionSql;

export interface ExamStateRow {
  id: string;
  user_id: string;
  /** `to_char(date, 'YYYY-MM-DD')`. */
  date: string;
  /** `created_at` in UTC with microseconds and a `Z` suffix (NULL for an infinite timestamp). */
  created_at: string | null;
  type: string;
  total_questions: number;
  /** The SQL-side representability check (year 0001–9999 for `date` AND `created_at`, finite). */
  representable: boolean;
}

export interface ExamSubjectStateRow {
  exam_id: string;
  subject_id: string;
  correct: number;
  wrong: number;
  blank: number;
  /** `net::text` — the exact stored NUMERIC(5,2) value. */
  net: string;
}

const EXAM_TYPE_SET: ReadonlySet<string> = new Set(ASSESSMENT_EXAM_TYPES);

/** The closed exam-type domain as a SQL array parameter (the snapshot filters on it). */
export const REPRESENTABLE_EXAM_TYPES: readonly string[] = [...ASSESSMENT_EXAM_TYPES];

/**
 * True iff the contract can carry this exam at all (W4-M legacy rule above). The SQL flag rejects BC / five-digit
 * years (whose `to_char` text would look valid) and infinite timestamps; the string checks are a second line.
 */
export function isRepresentableExamRow(row: ExamStateRow): boolean {
  return (
    row.representable === true &&
    EXAM_TYPE_SET.has(row.type) &&
    isAssessmentIsoDate(row.date) &&
    row.created_at !== null &&
    isAssessmentUtcTimestamp(row.created_at)
  );
}

/** W4-M legacy rule — a subject id the contract cannot carry (empty, or wider than 128 code points) is left out. */
function isWireSubjectId(subjectId: string): boolean {
  if (typeof subjectId !== "string") return false;
  if (subjectId.length >= ASSESSMENT_SUBJECT_ID_MIN_LENGTH && subjectId.length <= ASSESSMENT_SUBJECT_ID_MAX_LENGTH) {
    return true; // code points <= UTF-16 units, and a non-empty string has >= 1 code point
  }
  const n = Array.from(subjectId).length;
  return n >= ASSESSMENT_SUBJECT_ID_MIN_LENGTH && n <= ASSESSMENT_SUBJECT_ID_MAX_LENGTH;
}

export function examSubjectResultFromRow(row: ExamSubjectStateRow): AssessmentExamSubjectResult {
  return {
    subjectId: row.subject_id,
    correct: Number(row.correct),
    wrong: Number(row.wrong),
    blank: Number(row.blank),
    net: Number(row.net),
  };
}

/** Build the complete live state of a REPRESENTABLE exam from its row and ALL of its subject rows (any order). */
export function examLiveStateFromRows(
  exam: ExamStateRow,
  subjects: readonly ExamSubjectStateRow[],
): AssessmentExamLiveState {
  return {
    userId: String(exam.user_id).toLowerCase(),
    examId: String(exam.id).toLowerCase(),
    deleted: false,
    date: exam.date,
    createdAt: String(exam.created_at),
    type: exam.type as AssessmentExamType,
    totalQuestions: Number(exam.total_questions),
    subjectResults: subjects
      .filter((s) => isWireSubjectId(s.subject_id))
      .map(examSubjectResultFromRow)
      .sort((a, b) => compareAssessmentSubjectIds(a.subjectId, b.subjectId))
      .slice(0, ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS),
  };
}

/**
 * Snapshot order: `date` DESC, `createdAt` DESC, `examId` ASC (the contract's keyset). Both text forms are fixed-width
 * for representable rows, so string comparison is chronological.
 */
export function compareExamsSnapshotOrder(
  a: Pick<AssessmentExamLiveState, "date" | "createdAt" | "examId">,
  b: Pick<AssessmentExamLiveState, "date" | "createdAt" | "examId">,
): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.examId < b.examId ? -1 : a.examId > b.examId ? 1 : 0;
}

/** Read the learner's exam rows for `examIds` (unordered), with the representability flag. */
export async function readExamRowsByIds(
  sql: ExamStateExecutor,
  userId: string,
  examIds: readonly string[],
): Promise<ExamStateRow[]> {
  if (examIds.length === 0) return [];
  return sql<ExamStateRow[]>`
    SELECT id::text AS id, user_id::text AS user_id,
           to_char(date, 'YYYY-MM-DD') AS date,
           to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
           type, total_questions,
           (date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
             AND created_at >= TIMESTAMPTZ '0001-01-01 00:00:00+00'
             AND created_at <= TIMESTAMPTZ '9999-12-31 23:59:59.999999+00') AS representable
    FROM exams
    WHERE user_id = ${userId}::uuid AND id = ANY(${[...examIds]}::uuid[])
  `;
}

/** Read every subject result row of the learner's `examIds`, grouped by exam id (lower-case). */
export async function readExamSubjectRowsByExam(
  sql: ExamStateExecutor,
  userId: string,
  examIds: readonly string[],
): Promise<Map<string, ExamSubjectStateRow[]>> {
  const byExam = new Map<string, ExamSubjectStateRow[]>();
  if (examIds.length === 0) return byExam;
  const rows = await sql<ExamSubjectStateRow[]>`
    SELECT exam_id::text AS exam_id, subject_id, correct, wrong, blank, net::text AS net
    FROM exam_subject_results
    WHERE user_id = ${userId}::uuid AND exam_id = ANY(${[...examIds]}::uuid[])
    ORDER BY exam_id, subject_id COLLATE "C"
  `;
  for (const row of rows) {
    const key = String(row.exam_id).toLowerCase();
    const list = byExam.get(key) ?? [];
    list.push(row);
    byExam.set(key, list);
  }
  return byExam;
}
