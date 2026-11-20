/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N") — EVERY SQL statement of the read-only Progress topic reference census.
 *
 * Outside the runtime roots scanned by `scripts/check-core-runtime-boundaries.ts` (D-W7-28). All statements run in ONE
 * `REPEATABLE READ READ ONLY` transaction, so every count is taken from the same snapshot and any write attempt inside
 * it is rejected by the server. Grouped topic values and the strict-class group keys stay in memory only; the pure
 * `src/lib/migration/learning/topic-reference-census.ts` classifies them and formats a counts-only report.
 */

import postgres, { type Sql, type TransactionSql } from "postgres";
import { assertLocalPostgresUrl } from "../../../src/lib/knowledge-engine/authoring-snapshot";
import type {
  CensusDataset,
  TopicReferenceCensusInput,
  TopicReferenceGroup,
  WrongAnswerLink,
} from "../../../src/lib/migration/learning/topic-reference-census";

/**
 * The review items with how their `wrong_answer_id` resolves: `NONE` (NULL), `OWN` (a wrong answer of the SAME learner,
 * the only set W7-H's backfill resolves against) or `UNKNOWN`. Used by both the grouping and the strict-learner query so
 * the two cannot diverge.
 */
const SR_ITEMS_WITH_LINK = `
  SELECT i.user_id, i.topic_id, i.ref_type,
         CASE WHEN i.wrong_answer_id IS NULL THEN 'NONE'
              WHEN EXISTS (SELECT 1 FROM wrong_answers w WHERE w.id = i.wrong_answer_id AND w.user_id = i.user_id) THEN 'OWN'
              ELSE 'UNKNOWN' END AS wa_link
    FROM sr_items i`;

const WRONG_ANSWER_LINKS: ReadonlySet<string> = new Set<WrongAnswerLink>(["NONE", "OWN", "UNKNOWN"]);

function link(value: string | null): WrongAnswerLink | null {
  if (value === null) return null;
  if (!WRONG_ANSWER_LINKS.has(value)) throw new Error("census: unexpected wrong-answer link value");
  return value as WrongAnswerLink;
}

/**
 * Opens a one-connection pool for the census. LOCAL hosts only unless `allowNonLocalReadOnly` (the explicit
 * `--allow-non-local-read-only` operator flag for the W7-EXT-TOPIC-CENSUS run); the URL is never read from the environment.
 */
export function openCensusDb(url: string | undefined, allowNonLocalReadOnly: boolean, what = "--progress-db-url"): Sql {
  if (!url || !url.trim()) throw new Error(`${what} is required`);
  if (!allowNonLocalReadOnly) assertLocalPostgresUrl(url, what);
  else if (!/^postgres(ql)?:\/\//.test(url.trim())) throw new Error(`${what} is not a postgres:// URL`);
  return postgres(url.trim(), { max: 1, onnotice: () => undefined, connect_timeout: 10, idle_timeout: 5 });
}

/** Runs `fn` inside ONE `REPEATABLE READ READ ONLY` transaction (always rolled back by the server's read-only rule). */
export async function withReadOnlySnapshot<T>(sql: Sql, fn: (tx: TransactionSql) => Promise<T>): Promise<T> {
  return (await sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => fn(tx))) as T;
}

function n(value: string | number | bigint, what: string): number {
  const v = Number(value);
  if (!Number.isSafeInteger(v) || v < 0) throw new Error(`census: ${what} is not a non-negative safe integer`);
  return v;
}

/**
 * Reads every census input in one snapshot. `selectStrictGroups` (pure) picks the groups of the strict classes from the
 * grouped values; the learners holding any of them (plus the learners of orphan reviews) are then counted in the same
 * snapshot.
 */
export async function readTopicReferenceCensus(
  sql: Sql,
  selectStrictGroups: (groups: readonly TopicReferenceGroup[]) => readonly TopicReferenceGroup[],
): Promise<TopicReferenceCensusInput> {
  return withReadOnlySnapshot(sql, async (tx) => {
    const groupRows = await tx<
      { dataset: TopicReferenceGroup["dataset"]; topic_ref: string | null; subject_ref: string | null; ref_type: string | null; wa_link: string | null; rows: string }[]
    >`
      WITH sr AS (${tx.unsafe(SR_ITEMS_WITH_LINK)})
      SELECT 'study_sessions' AS dataset, topic_id AS topic_ref, subject_id AS subject_ref, NULL::text AS ref_type, NULL::text AS wa_link,
             count(*)::bigint AS rows
        FROM study_sessions GROUP BY topic_id, subject_id
      UNION ALL
      SELECT 'wrong_answers', topic_id, subject_id, NULL::text, NULL::text, count(*)::bigint
        FROM wrong_answers GROUP BY topic_id, subject_id
      UNION ALL
      SELECT 'sr_items', topic_id, NULL::text, ref_type, wa_link, count(*)::bigint
        FROM sr GROUP BY topic_id, ref_type, wa_link
      UNION ALL
      SELECT 'user_topic_progress', topic_id, NULL::text, NULL::text, NULL::text, count(*)::bigint
        FROM user_topic_progress GROUP BY topic_id
    `;
    const groups: TopicReferenceGroup[] = groupRows.map((r) => ({
      dataset: r.dataset,
      topicRef: r.topic_ref,
      subjectRef: r.subject_ref,
      refType: r.ref_type,
      wrongAnswerLink: link(r.wa_link),
      rows: n(r.rows, "group rows"),
    }));

    const [learners] = await tx<Record<"study_sessions" | "wrong_answers" | "sr_items" | "user_topic_progress" | "sr_reviews" | "total", string>[]>`
      SELECT
        (SELECT count(DISTINCT user_id) FROM study_sessions)::bigint AS study_sessions,
        (SELECT count(DISTINCT user_id) FROM wrong_answers)::bigint AS wrong_answers,
        (SELECT count(DISTINCT user_id) FROM sr_items)::bigint AS sr_items,
        (SELECT count(DISTINCT user_id) FROM user_topic_progress)::bigint AS user_topic_progress,
        (SELECT count(DISTINCT user_id) FROM sr_reviews)::bigint AS sr_reviews,
        (SELECT count(DISTINCT user_id) FROM (
           SELECT user_id FROM study_sessions UNION SELECT user_id FROM wrong_answers UNION SELECT user_id FROM sr_items
           UNION SELECT user_id FROM user_topic_progress UNION SELECT user_id FROM sr_reviews) u)::bigint AS total
    `;

    const [reviews] = await tx<{ rows: string; orphans: string }[]>`
      SELECT count(*)::bigint AS rows,
             count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM sr_items i WHERE i.id = r.sr_item_id))::bigint AS orphans
      FROM sr_reviews r
    `;

    const strictKeys = selectStrictGroups(groups).map((g) => ({
      dataset: g.dataset,
      topic_ref: g.topicRef,
      subject_ref: g.subjectRef,
      ref_type: g.refType,
      wa_link: g.wrongAnswerLink,
    }));
    const [affected] = await tx<{ learners: string }[]>`
      WITH q AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(strictKeys)}::text::jsonb)
          AS q(dataset text, topic_ref text, subject_ref text, ref_type text, wa_link text)
      ), sr AS (${tx.unsafe(SR_ITEMS_WITH_LINK)})
      SELECT count(DISTINCT a.user_id)::bigint AS learners FROM (
        SELECT s.user_id FROM study_sessions s JOIN q ON q.dataset = 'study_sessions'
          AND s.topic_id IS NOT DISTINCT FROM q.topic_ref AND s.subject_id IS NOT DISTINCT FROM q.subject_ref
        UNION ALL
        SELECT w.user_id FROM wrong_answers w JOIN q ON q.dataset = 'wrong_answers'
          AND w.topic_id IS NOT DISTINCT FROM q.topic_ref AND w.subject_id IS NOT DISTINCT FROM q.subject_ref
        UNION ALL
        SELECT i.user_id FROM sr i JOIN q ON q.dataset = 'sr_items'
          AND i.topic_id IS NOT DISTINCT FROM q.topic_ref AND i.ref_type IS NOT DISTINCT FROM q.ref_type
          AND i.wa_link IS NOT DISTINCT FROM q.wa_link
        UNION ALL
        SELECT p.user_id FROM user_topic_progress p JOIN q ON q.dataset = 'user_topic_progress'
          AND p.topic_id IS NOT DISTINCT FROM q.topic_ref
        UNION ALL
        SELECT r.user_id FROM sr_reviews r WHERE NOT EXISTS (SELECT 1 FROM sr_items i WHERE i.id = r.sr_item_id)
      ) a
    `;

    const learnersByDataset: Record<CensusDataset, number> = {
      study_sessions: n(learners.study_sessions, "learners"),
      wrong_answers: n(learners.wrong_answers, "learners"),
      sr_items: n(learners.sr_items, "learners"),
      user_topic_progress: n(learners.user_topic_progress, "learners"),
      sr_reviews: n(learners.sr_reviews, "learners"),
    };
    return {
      groups,
      learnersByDataset,
      learnersTotal: n(learners.total, "learners"),
      reviewRows: n(reviews.rows, "review rows"),
      orphanReviews: n(reviews.orphans, "orphan reviews"),
      learnersWithStrictClass: n(affected.learners, "affected learners"),
    };
  });
}
