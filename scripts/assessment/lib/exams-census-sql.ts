/**
 * W9-N (WAVE9_EXECUTION_BRIEF §4 "W9-N") — EVERY SQL statement of the read-only Exams historical census.
 *
 * Lives under `scripts/assessment/lib/`, outside the runtime roots scanned by `scripts/check-core-runtime-boundaries.ts`:
 * the sealed Exams tables may be named here without a governance row. All statements run inside ONE
 * `REPEATABLE READ READ ONLY` transaction, so every count comes from the same snapshot and any write attempt inside it
 * is rejected by the server. Classification, maxima and formatting live in the pure
 * `src/lib/migration/assessment/exams-census.ts`.
 */

import postgres, { type Sql, type TransactionSql } from "postgres";
import { assertLocalPostgresUrl } from "../../../src/lib/knowledge-engine/authoring-snapshot";
import type {
  ExamsCensusInput,
  ExamsIdCountRow,
  ExamsTypeCountRow,
  ExamsUserStreamStats,
} from "../../../src/lib/migration/assessment/exams-census";

/**
 * Opens a one-connection pool for the census. LOCAL hosts only unless `allowNonLocalReadOnly` is true
 * (`--allow-non-local-read-only`); the URL is an explicit CLI argument and is never read from the environment.
 */
export function openExamsCensusDb(url: string | undefined, allowNonLocalReadOnly: boolean, what = "--exams-db-url"): Sql {
  if (!url || !url.trim()) throw new Error(`${what} is required`);
  if (!allowNonLocalReadOnly) assertLocalPostgresUrl(url, what);
  else if (!/^postgres(ql)?:\/\//.test(url.trim())) throw new Error(`${what} is not a postgres:// URL`);
  return postgres(url.trim(), { max: 1, onnotice: () => undefined, connect_timeout: 10, idle_timeout: 5 });
}

/** Runs `fn` inside ONE `REPEATABLE READ READ ONLY` transaction. */
export async function withReadOnlySnapshot<T>(sql: Sql, fn: (tx: TransactionSql) => Promise<T>): Promise<T> {
  return (await sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => fn(tx))) as T;
}

function n(value: string | number | bigint, what: string): number {
  const v = Number(value);
  if (!Number.isSafeInteger(v) || v < 0) throw new Error(`census: ${what} is not a non-negative safe integer`);
  return v;
}

/**
 * Reads all Exams historical census inputs inside ONE `REPEATABLE READ READ ONLY` snapshot.
 * Raw subject / topic ids stay in memory for pure classification and are never printed in the report.
 */
export async function readExamsCensus(sql: Sql): Promise<ExamsCensusInput> {
  return withReadOnlySnapshot(sql, async (tx) => {
    const typeRows = await tx<{ type: string; rows: string }[]>`
      SELECT type, count(*)::bigint AS rows
      FROM exams
      GROUP BY type
      ORDER BY type
    `;
    const subjectRows = await tx<{ id: string; rows: string }[]>`
      SELECT subject_id AS id, count(*)::bigint AS rows
      FROM exam_subject_results
      GROUP BY subject_id
      ORDER BY subject_id
    `;
    const topicRows = await tx<{ id: string; rows: string }[]>`
      SELECT topic_id AS id, count(*)::bigint AS rows
      FROM exam_topic_results
      GROUP BY topic_id
      ORDER BY topic_id
    `;

    const [statsRow] = await tx<{
      total_users: string;
      users_with_exams: string;
      users_with_stream_row: string;
      users_without_stream_row: string;
      users_with_stream_and_no_exams: string;
      users_with_stream_and_exams: string;
      max_exams_per_user: string;
      max_subjects_per_exam: string;
      max_topics_per_exam: string;
    }[]>`
      WITH exam_users AS (
        SELECT user_id, count(*)::bigint AS exam_count
        FROM exams
        GROUP BY user_id
      ),
      stream_users AS (
        SELECT user_id
        FROM exams_stream
      ),
      all_users AS (
        SELECT user_id FROM exam_users
        UNION
        SELECT user_id FROM stream_users
      )
      SELECT
        (SELECT count(*)::bigint FROM all_users) AS total_users,
        (SELECT count(*)::bigint FROM exam_users) AS users_with_exams,
        (SELECT count(*)::bigint FROM stream_users) AS users_with_stream_row,
        (SELECT count(*)::bigint FROM exam_users eu WHERE NOT EXISTS (SELECT 1 FROM stream_users su WHERE su.user_id = eu.user_id)) AS users_without_stream_row,
        (SELECT count(*)::bigint FROM stream_users su WHERE NOT EXISTS (SELECT 1 FROM exam_users eu WHERE eu.user_id = su.user_id)) AS users_with_stream_and_no_exams,
        (SELECT count(*)::bigint FROM exam_users eu WHERE EXISTS (SELECT 1 FROM stream_users su WHERE su.user_id = eu.user_id)) AS users_with_stream_and_exams,
        (SELECT coalesce(max(exam_count), 0)::bigint FROM exam_users) AS max_exams_per_user,
        (SELECT coalesce(max(c), 0)::bigint FROM (SELECT count(*) AS c FROM exam_subject_results GROUP BY exam_id) s) AS max_subjects_per_exam,
        (SELECT coalesce(max(c), 0)::bigint FROM (SELECT count(*) AS c FROM exam_topic_results GROUP BY exam_id) t) AS max_topics_per_exam
    `;

    const examTypes: ExamsTypeCountRow[] = typeRows.map((r) => ({
      type: String(r.type),
      count: n(r.rows, "exam type count"),
    }));
    const subjects: ExamsIdCountRow[] = subjectRows.map((r) => ({
      id: String(r.id),
      count: n(r.rows, "subject result count"),
    }));
    const topics: ExamsIdCountRow[] = topicRows.map((r) => ({
      id: String(r.id),
      count: n(r.rows, "topic result count"),
    }));
    const userStreamStats: ExamsUserStreamStats = {
      totalUsers: n(statsRow.total_users, "total_users"),
      usersWithExams: n(statsRow.users_with_exams, "users_with_exams"),
      usersWithStreamRow: n(statsRow.users_with_stream_row, "users_with_stream_row"),
      usersWithoutStreamRow: n(statsRow.users_without_stream_row, "users_without_stream_row"),
      usersWithStreamAndNoExams: n(statsRow.users_with_stream_and_no_exams, "users_with_stream_and_no_exams"),
      usersWithStreamAndExams: n(statsRow.users_with_stream_and_exams, "users_with_stream_and_exams"),
      maxExamsPerUser: n(statsRow.max_exams_per_user, "max_exams_per_user"),
      maxSubjectResultsPerExam: n(statsRow.max_subjects_per_exam, "max_subjects_per_exam"),
      maxTopicResultsPerExam: n(statsRow.max_topics_per_exam, "max_topics_per_exam"),
    };

    return { examTypes, subjects, topics, userStreamStats };
  });
}

/**
 * Reads the V009 `legacy_subject_id` and `legacy_topic_id` columns for one CurriculumVersion from `curriculum_registry`
 * inside a `REPEATABLE READ READ ONLY` transaction.
 */
export async function readCurriculumLegacyIds(
  sql: Sql,
  curriculumVersionId: string,
): Promise<{ subjects: string[]; topics: string[] }> {
  return withReadOnlySnapshot(sql, async (tx) => {
    const [version] = await tx<{ id: string }[]>`
      SELECT id::text AS id
      FROM curriculum_registry.curriculum_version
      WHERE id = ${curriculumVersionId}::uuid
    `;
    if (!version) {
      throw new Error(`curriculum version ${curriculumVersionId} is not published in curriculum_registry`);
    }
    const subjectRows = await tx<{ legacy_id: string }[]>`
      SELECT legacy_subject_id::text AS legacy_id
      FROM curriculum_registry.curriculum_subject
      WHERE curriculum_version_id = ${curriculumVersionId}::uuid
        AND legacy_subject_id IS NOT NULL
    `;
    const topicRows = await tx<{ legacy_id: string }[]>`
      SELECT t.legacy_topic_id::text AS legacy_id
      FROM curriculum_registry.curriculum_topic t
      JOIN curriculum_registry.curriculum_subject s ON s.id = t.curriculum_subject_id
      WHERE s.curriculum_version_id = ${curriculumVersionId}::uuid
        AND t.legacy_topic_id IS NOT NULL
    `;
    return {
      subjects: subjectRows.map((r) => String(r.legacy_id)),
      topics: topicRows.map((r) => String(r.legacy_id)),
    };
  });
}
