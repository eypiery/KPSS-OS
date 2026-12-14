/**
 * @fileoverview W9-B — the Exams HISTORICAL RESULTS BASELINE source (`assessment.get-historical-results-baseline` v1,
 * WAVE9_EXECUTION_BRIEF §2 T7, T8, §4 "W9-B"). Read-only; the only reader is the route
 * `GET /v1/internal/exams/historical-results-baseline` (caller `platform-assessment` only). It is a separate adapter on
 * purpose: `postgres-exams-repository.ts` only gains one delegating read method; no write path is touched and no outbox
 * event is written.
 *
 * One page = ONE `REPEATABLE READ READ ONLY` transaction (every statement shares the snapshot of the first one):
 *  1. the page's users: the first `limit` user ids (PostgreSQL uuid order) strictly after `afterUserId` over
 *     `exams.user_id ∪ exams_stream.user_id` (T8: a user whose exams were all deleted keeps the stream row and appears
 *     with `exams: []`), plus one look-ahead id for `nextAfterUserId`;
 *  2. every exam of those users with its subject and topic results, timestamps formatted IN SQL as RFC 3339 UTC with
 *     exactly 6 fraction digits (T7; never through a JS Date), `net` read as text (the recorded NUMERIC(5,2), never
 *     recomputed) and returned as the JSON number of that decimal;
 *  3. each user's watermark `exams_stream.last_sequence` (0 when the row is absent) — in the SAME snapshot as the rows,
 *     so a writer committing mid-page is wholly in or wholly out of a user's rows AND watermark.
 * Keyset on `user_id`, never OFFSET. Exams in producer order (`date`, `created_at`, `id`); subjects / topics sorted in
 * ordinal UTF-16 code-unit order (T7). Free text is returned verbatim. No Preparation key exists anywhere here.
 */

import type postgres from "postgres";
import {
  ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT,
  ASSESSMENT_HISTORICAL_BASELINE_MIN_LIMIT,
  type GetHistoricalResultsBaselineResponseV1,
  type HistoricalBaselineExamV1,
  type HistoricalBaselineSubjectResultV1,
  type HistoricalBaselineTopicResultV1,
  type HistoricalBaselineUserV1,
} from "@kpss/contracts";
import type { IHistoricalResultsBaselineSource } from "../domain/types.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NET_TEXT_RE = /^-?\d{1,3}\.\d{2}$/;
const T7_TIMESTAMP = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

const PAGE_IDS_SQL = `
  SELECT user_id::text AS user_id FROM (
    SELECT user_id FROM exams
    UNION SELECT user_id FROM exams_stream
  ) baseline_users
  WHERE ($1::uuid IS NULL OR user_id > $1::uuid)
  ORDER BY user_id
  LIMIT $2`;

/** `$1` = the page's user ids, comma-joined (engine-neutral array parameter). */
const IDS = `string_to_array($1::text, ',')::uuid[]`;

const EXAMS_SQL = `
  SELECT id::text AS id,
         user_id::text AS user_id,
         to_char(date, 'YYYY-MM-DD') AS date,
         name,
         publisher,
         note,
         type,
         duration_min,
         total_questions,
         to_char(created_at AT TIME ZONE 'UTC', ${T7_TIMESTAMP}) AS created_at,
         to_char(updated_at AT TIME ZONE 'UTC', ${T7_TIMESTAMP}) AS updated_at
  FROM exams
  WHERE user_id = ANY(${IDS})
  ORDER BY user_id, date, created_at, id`;

const SUBJECTS_SQL = `
  SELECT r.exam_id::text AS exam_id, r.subject_id, r.correct, r.wrong, r.blank, r.net::text AS net
  FROM exam_subject_results r
  JOIN exams e ON e.id = r.exam_id
  WHERE e.user_id = ANY(${IDS})`;

const TOPICS_SQL = `
  SELECT r.exam_id::text AS exam_id, r.topic_id, r.correct_count, r.wrong_count, r.blank_count
  FROM exam_topic_results r
  JOIN exams e ON e.id = r.exam_id
  WHERE e.user_id = ANY(${IDS})`;

const WATERMARK_SQL = `
  SELECT u.user_id::text AS user_id, COALESCE(s.last_sequence, 0)::text AS watermark
  FROM unnest(${IDS}) AS u(user_id)
  LEFT JOIN exams_stream s ON s.user_id = u.user_id`;

type Row = Record<string, unknown>;

/** A SMALLINT / integer column as a JS number (postgres.js returns int2 / int4 as numbers). */
function int(field: string, value: unknown): number {
  const n = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== "number" || !Number.isSafeInteger(n)) throw new Error(`historical baseline: ${field} is not an integer`);
  return n;
}

function intOrNull(field: string, value: unknown): number | null {
  return value === null || value === undefined ? null : int(field, value);
}

function text(field: string, value: unknown): string {
  if (typeof value !== "string") throw new Error(`historical baseline: ${field} is not text`);
  return value;
}

function textOrNull(field: string, value: unknown): string | null {
  return value === null ? null : text(field, value);
}

/** The recorded NUMERIC(5,2) `net`, read as text, as the JSON number of that decimal (e.g. `Number("12.25")`). */
function net(value: unknown): number {
  const t = text("net", value);
  if (!NET_TEXT_RE.test(t)) throw new Error("historical baseline: net is not a NUMERIC(5,2) text");
  return Number(t);
}

function position(value: unknown): number {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(n)) throw new Error("historical baseline: watermark out of range");
  return n;
}

const ordinal = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function groupByExam<T>(rows: readonly Row[], map: (r: Row) => T): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const examId = String(r.exam_id);
    let list = out.get(examId);
    if (!list) {
      list = [];
      out.set(examId, list);
    }
    list.push(map(r));
  }
  return out;
}

export function createHistoricalResultsBaselineSource(sql: postgres.Sql): IHistoricalResultsBaselineSource {
  return {
    async listHistoricalResultsBaseline(afterUserId: string | null, limit: number): Promise<GetHistoricalResultsBaselineResponseV1> {
      if (!Number.isInteger(limit) || limit < ASSESSMENT_HISTORICAL_BASELINE_MIN_LIMIT || limit > ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT) {
        throw new Error("historical baseline: limit out of range");
      }
      const after = afterUserId === null ? null : afterUserId.toLowerCase();
      if (after !== null && !UUID_RE.test(after)) throw new Error("historical baseline: afterUserId is not a uuid");

      return (await sql.begin("isolation level repeatable read read only", async (tx) => {
        const idRows = (await tx.unsafe(PAGE_IDS_SQL, [after, limit + 1])) as unknown as Array<{ user_id: string }>;
        const pageIds = idRows.slice(0, limit).map((r) => r.user_id);
        const nextAfterUserId = idRows.length > limit ? pageIds[pageIds.length - 1]! : null;
        if (pageIds.length === 0) return { users: [], nextAfterUserId: null };

        const ids = pageIds.join(",");
        const run = async (statement: string) => (await tx.unsafe(statement, [ids])) as unknown as Row[];
        // sequential on purpose: one transaction = one connection; all reads share the snapshot of the first statement
        const examRows = await run(EXAMS_SQL);
        const subjects = groupByExam<HistoricalBaselineSubjectResultV1>(await run(SUBJECTS_SQL), (r) => ({
          subjectId: text("subject_id", r.subject_id),
          correct: int("correct", r.correct),
          wrong: int("wrong", r.wrong),
          blank: int("blank", r.blank),
          net: net(r.net),
        }));
        const topics = groupByExam<HistoricalBaselineTopicResultV1>(await run(TOPICS_SQL), (r) => ({
          topicId: text("topic_id", r.topic_id),
          correctCount: int("correct_count", r.correct_count),
          wrongCount: int("wrong_count", r.wrong_count),
          blankCount: int("blank_count", r.blank_count),
        }));
        const watermarks = new Map((await run(WATERMARK_SQL)).map((r) => [String(r.user_id), position(r.watermark)]));

        const examsByUser = new Map<string, HistoricalBaselineExamV1[]>();
        for (const r of examRows) {
          const id = text("id", r.id);
          const userId = text("user_id", r.user_id);
          const exam: HistoricalBaselineExamV1 = {
            id,
            userId,
            date: text("date", r.date),
            name: text("name", r.name),
            publisher: textOrNull("publisher", r.publisher),
            note: textOrNull("note", r.note),
            type: text("type", r.type),
            durationMin: intOrNull("duration_min", r.duration_min),
            totalQuestions: int("total_questions", r.total_questions),
            createdAt: text("created_at", r.created_at),
            updatedAt: text("updated_at", r.updated_at),
            subjects: (subjects.get(id) ?? []).sort((a, b) => ordinal(a.subjectId, b.subjectId)),
            topics: (topics.get(id) ?? []).sort((a, b) => ordinal(a.topicId, b.topicId)),
          };
          let list = examsByUser.get(userId);
          if (!list) {
            list = [];
            examsByUser.set(userId, list);
          }
          list.push(exam);
        }

        const users: HistoricalBaselineUserV1[] = pageIds.map((userId) => {
          const watermark = watermarks.get(userId);
          if (watermark === undefined) throw new Error("historical baseline: watermark row missing");
          return { userId, watermark, exams: examsByUser.get(userId) ?? [] };
        });
        return { users, nextAfterUserId };
      })) as GetHistoricalResultsBaselineResponseV1;
    },
  };
}
