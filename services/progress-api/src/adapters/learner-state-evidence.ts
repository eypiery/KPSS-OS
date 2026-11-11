/**
 * @fileoverview W3-N1 — Progress learner-state EVIDENCE source (`migration.getLegacyLearnerStateEvidence` v1, owner
 * `progress`). Which learners hold rows in which Progress datasets — labels only, never a row value.
 *
 * Each dataset contributes at most its first `limit` distinct learners after the cursor; the page is the first `limit`
 * distinct learners of their union. That is exact: a learner among the union's first `limit` is necessarily among the
 * first `limit` of every dataset it appears in, so its label set is complete. One REPEATABLE READ READ ONLY transaction
 * makes the five datasets one consistent snapshot. Keyset on `user_id` (PostgreSQL uuid order), never OFFSET.
 */

import type postgres from "postgres";
import type { LearnerStateEvidenceRow, LearnerStateEvidenceSource } from "@kpss/service-core";

export function createProgressLearnerStateEvidenceSource(sql: postgres.Sql): LearnerStateEvidenceSource {
  return {
    async listLearnerStateEvidence(afterUserId: string | null, limit: number): Promise<readonly LearnerStateEvidenceRow[]> {
      const rows = (await sql.begin("isolation level repeatable read read only", async (tx) => tx`
        WITH firsts AS (
          (SELECT DISTINCT user_id, 'USER_TOPIC_PROGRESS'::text AS dataset FROM user_topic_progress
             WHERE (${afterUserId}::uuid IS NULL OR user_id > ${afterUserId}::uuid) ORDER BY user_id LIMIT ${limit})
          UNION ALL
          (SELECT DISTINCT user_id, 'STUDY_SESSIONS'::text AS dataset FROM study_sessions
             WHERE (${afterUserId}::uuid IS NULL OR user_id > ${afterUserId}::uuid) ORDER BY user_id LIMIT ${limit})
          UNION ALL
          (SELECT DISTINCT user_id, 'WRONG_ANSWERS'::text AS dataset FROM wrong_answers
             WHERE (${afterUserId}::uuid IS NULL OR user_id > ${afterUserId}::uuid) ORDER BY user_id LIMIT ${limit})
          UNION ALL
          (SELECT DISTINCT user_id, 'SR_ITEMS'::text AS dataset FROM sr_items
             WHERE (${afterUserId}::uuid IS NULL OR user_id > ${afterUserId}::uuid) ORDER BY user_id LIMIT ${limit})
          UNION ALL
          (SELECT DISTINCT user_id, 'SR_REVIEWS'::text AS dataset FROM sr_reviews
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
