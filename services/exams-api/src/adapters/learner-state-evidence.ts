/**
 * @fileoverview W3-N1 — Exams learner-state EVIDENCE source (`migration.getLegacyLearnerStateEvidence` v1, owner
 * `assessment`). Which learners hold rows in `exams` / `exam_subject_results` / `exam_topic_results` — labels only,
 * never a row value.
 *
 * Each dataset contributes at most its first `limit` distinct learners after the cursor; the page is the first `limit`
 * distinct learners of their union (exact — see the Progress source). One REPEATABLE READ READ ONLY transaction; keyset
 * on `user_id` (PostgreSQL uuid order), never OFFSET.
 */

import type postgres from "postgres";
import type { LearnerStateEvidenceRow, LearnerStateEvidenceSource } from "@kpss/service-core";

export function createExamsLearnerStateEvidenceSource(sql: postgres.Sql): LearnerStateEvidenceSource {
  return {
    async listLearnerStateEvidence(afterUserId: string | null, limit: number): Promise<readonly LearnerStateEvidenceRow[]> {
      const rows = (await sql.begin("isolation level repeatable read read only", async (tx) => tx`
        WITH firsts AS (
          (SELECT DISTINCT user_id, 'EXAMS'::text AS dataset FROM exams
             WHERE (${afterUserId}::uuid IS NULL OR user_id > ${afterUserId}::uuid) ORDER BY user_id LIMIT ${limit})
          UNION ALL
          (SELECT DISTINCT user_id, 'EXAM_SUBJECT_RESULTS'::text AS dataset FROM exam_subject_results
             WHERE (${afterUserId}::uuid IS NULL OR user_id > ${afterUserId}::uuid) ORDER BY user_id LIMIT ${limit})
          UNION ALL
          (SELECT DISTINCT user_id, 'EXAM_TOPIC_RESULTS'::text AS dataset FROM exam_topic_results
             WHERE (${afterUserId}::uuid IS NULL OR user_id > ${afterUserId}::uuid) ORDER BY user_id LIMIT ${limit})
        ), page AS (
          SELECT DISTINCT user_id FROM firsts ORDER BY user_id LIMIT ${limit}
        )
        SELECT f.user_id::text AS user_id, f.dataset FROM firsts f JOIN page p ON p.user_id = f.user_id
        ORDER BY f.user_id, f.dataset
      `)) as unknown as Array<{ user_id: string; dataset: string }>;
      return rows.map((r) => ({ userId: r.user_id, dataset: r.dataset }));
    },
  };
}
