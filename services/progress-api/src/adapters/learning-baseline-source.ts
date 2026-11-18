/**
 * @fileoverview W7-B — the Progress LEARNING BASELINE source (`progress.get-learning-baseline` v1, WAVE7_EXECUTION_BRIEF
 * T6, C5, C21). Read-only; the only reader is the route `GET /v1/internal/progress/learning-baseline` (caller
 * `platform-learning` only). It is a separate adapter on purpose: `postgres-progress-repository.ts` (every legacy writer)
 * is not touched by it.
 *
 * One page = ONE `REPEATABLE READ READ ONLY` transaction:
 *  1. the page's learners: the first `limit` distinct user ids (PostgreSQL uuid order) strictly after `afterUserId`, over
 *     the five learner tables AND the three per-learner stream tables (a learner whose rows were all deleted still has
 *     stream positions a consumer must base its cursor on), plus one look-ahead id for `nextAfterUserId`;
 *  2. the five datasets of those learners, every row through the ONE T22 projection (`domain/learning-legacy-values.ts`:
 *     date / timestamp tokens computed in SQL, raw codes and SMALLINTs, raw free text, `photo_path` → `hasPhoto`,
 *     `mastery_components::text`);
 *  3. the three stream positions (`study_session_stream`, `review_item_stream`, `learning_fact_stream`; 0 when the row is
 *     absent) — in the SAME snapshot as the rows, so a writer that commits mid-page is wholly in or wholly out of a
 *     learner's rows AND watermark.
 * Keyset on `user_id`, never OFFSET; rows ordered by id inside a learner. No preparation key exists anywhere here.
 */

import type postgres from "postgres";
import {
  LEARNING_BASELINE_MAX_LIMIT,
  LEARNING_BASELINE_MIN_LIMIT,
  legacySrItemSelectSql,
  legacySrReviewSelectSql,
  legacyStudySessionSelectSql,
  legacyTopicProgressSelectSql,
  legacyWrongAnswerSelectSql,
  toBaselineSrItem,
  toBaselineSrReview,
  toBaselineStudySession,
  toBaselineTopicProgress,
  toBaselineWrongAnswer,
  type LearningBaselineLearner,
  type LearningBaselinePage,
  type LearningBaselineRequest,
  type LearningBaselineSource,
  type LegacyProjectedRow,
} from "../domain/learning-legacy-values.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const PAGE_IDS_SQL = `
  SELECT user_id::text AS user_id FROM (
    SELECT user_id FROM user_topic_progress
    UNION SELECT user_id FROM study_sessions
    UNION SELECT user_id FROM wrong_answers
    UNION SELECT user_id FROM sr_items
    UNION SELECT user_id FROM sr_reviews
    UNION SELECT user_id FROM study_session_stream
    UNION SELECT user_id FROM review_item_stream
    UNION SELECT user_id FROM learning_fact_stream
  ) learners
  WHERE ($1::uuid IS NULL OR user_id > $1::uuid)
  ORDER BY user_id
  LIMIT $2`;

/** `$1` = the page's user ids, comma-joined (engine-neutral array parameter). */
const IDS = `string_to_array($1::text, ',')::uuid[]`;

const DATASET_SQL = {
  studySessions: `SELECT ${legacyStudySessionSelectSql()} FROM study_sessions WHERE user_id = ANY(${IDS}) ORDER BY user_id, id`,
  wrongAnswers: `SELECT ${legacyWrongAnswerSelectSql()} FROM wrong_answers WHERE user_id = ANY(${IDS}) ORDER BY user_id, id`,
  srItems: `SELECT ${legacySrItemSelectSql()} FROM sr_items WHERE user_id = ANY(${IDS}) ORDER BY user_id, id`,
  srReviews: `SELECT ${legacySrReviewSelectSql()} FROM sr_reviews WHERE user_id = ANY(${IDS}) ORDER BY user_id, id`,
  topicProgress: `SELECT ${legacyTopicProgressSelectSql()} FROM user_topic_progress WHERE user_id = ANY(${IDS}) ORDER BY user_id, id`,
} as const;

const WATERMARK_SQL = `
  SELECT u.user_id::text AS user_id,
         COALESCE(ss.last_sequence, 0)::text AS study_session_stream,
         COALESCE(ri.last_sequence, 0)::text AS review_item_stream,
         COALESCE(lf.last_sequence, 0)::text AS learning_fact_stream
  FROM unnest(${IDS}) AS u(user_id)
  LEFT JOIN study_session_stream ss ON ss.user_id = u.user_id
  LEFT JOIN review_item_stream ri ON ri.user_id = u.user_id
  LEFT JOIN learning_fact_stream lf ON lf.user_id = u.user_id`;

function position(field: string, value: unknown): number {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(n)) throw new Error(`learning baseline: stream position out of range (${field})`);
  return n;
}

function groupByUser<T>(rows: readonly LegacyProjectedRow[], map: (r: LegacyProjectedRow) => T): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const userId = String(r.user_id);
    let list = out.get(userId);
    if (!list) {
      list = [];
      out.set(userId, list);
    }
    list.push(map(r));
  }
  return out;
}

export function createLearningBaselineSource(sql: postgres.Sql): LearningBaselineSource {
  return {
    async getLearningBaselinePage(request: LearningBaselineRequest): Promise<LearningBaselinePage> {
      const limit = request.limit;
      if (!Number.isInteger(limit) || limit < LEARNING_BASELINE_MIN_LIMIT || limit > LEARNING_BASELINE_MAX_LIMIT) {
        throw new Error("learning baseline: limit out of range");
      }
      const after = request.afterUserId === undefined ? null : request.afterUserId.toLowerCase();
      if (after !== null && !UUID_RE.test(after)) throw new Error("learning baseline: afterUserId is not a uuid");

      return (await sql.begin("isolation level repeatable read read only", async (tx) => {
        const idRows = (await tx.unsafe(PAGE_IDS_SQL, [after, limit + 1])) as unknown as Array<{ user_id: string }>;
        const pageIds = idRows.slice(0, limit).map((r) => r.user_id);
        const nextAfterUserId = idRows.length > limit ? pageIds[pageIds.length - 1] : null;
        if (pageIds.length === 0) return { learners: [], nextAfterUserId: null };

        const ids = pageIds.join(",");
        const run = async (text: string) => (await tx.unsafe(text, [ids])) as unknown as LegacyProjectedRow[];
        // sequential on purpose: one transaction = one connection; all reads share the snapshot of the first statement
        const studySessions = groupByUser(await run(DATASET_SQL.studySessions), toBaselineStudySession);
        const wrongAnswers = groupByUser(await run(DATASET_SQL.wrongAnswers), toBaselineWrongAnswer);
        const srItems = groupByUser(await run(DATASET_SQL.srItems), toBaselineSrItem);
        const srReviews = groupByUser(await run(DATASET_SQL.srReviews), toBaselineSrReview);
        const topicProgress = groupByUser(await run(DATASET_SQL.topicProgress), toBaselineTopicProgress);
        const watermarks = new Map((await run(WATERMARK_SQL)).map((r) => [String(r.user_id), r]));

        const learners: LearningBaselineLearner[] = pageIds.map((userId) => {
          const w = watermarks.get(userId);
          if (!w) throw new Error("learning baseline: watermark row missing");
          return {
            userId,
            watermark: {
              studySessionStream: position("study_session_stream", w.study_session_stream),
              reviewItemStream: position("review_item_stream", w.review_item_stream),
              learningFactStream: position("learning_fact_stream", w.learning_fact_stream),
            },
            studySessions: studySessions.get(userId) ?? [],
            wrongAnswers: wrongAnswers.get(userId) ?? [],
            srItems: srItems.get(userId) ?? [],
            srReviews: srReviews.get(userId) ?? [],
            topicProgress: topicProgress.get(userId) ?? [],
          };
        });
        return { learners, nextAfterUserId };
      })) as LearningBaselinePage;
    },
  };
}
