/**
 * @fileoverview W0-X3 — the real Postgres + Supabase-Admin implementation of
 * {@link FixtureProvisioningPorts}, used by Playwright globalSetup / globalTeardown.
 *
 * Every write is scoped to the isolated TEST project (guarded upstream by
 * {@link assertIsolatedTestEnv}) and to an EXACT user id / row id — never a
 * broad `DELETE WHERE user_id = ...`.
 */

import postgres from "postgres";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertNotProductionOwnerId, type TestEnvironment } from "../../src/db/__tests__/test-env";
import type { FixtureProvisioningPorts } from "./critical-journey-fixtures";

export interface PortsHandle {
  ports: FixtureProvisioningPorts;
  close(): Promise<void>;
}

/**
 * Builds the live ports. `sql` uses a generous connect timeout — the isolated
 * TEST project runs on a nano-tier pooler that times out transiently.
 */
export function createLiveFixturePorts(env: TestEnvironment): PortsHandle {
  const sql = postgres(env.databaseUrl, {
    prepare: false,
    connect_timeout: 30,
    idle_timeout: 10,
    max: 2,
  });
  const admin: SupabaseClient = createClient(env.url, env.serviceRole, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const ports: FixtureProvisioningPorts = {
    async today() {
      const rows = await sql<{ d: string }[]>`SELECT to_char(app_today(), 'YYYY-MM-DD') AS d`;
      return rows[0].d;
    },

    async resolveLearnerIdByEmail(email) {
      const rows = await sql<{ id: string }[]>`
        SELECT id::text AS id FROM auth.users WHERE lower(email) = lower(${email}) LIMIT 1
      `;
      return rows[0]?.id ?? null;
    },

    async createDisposableAuthUser(email, password) {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) {
        throw new Error(`createUser failed: ${error?.message ?? "no user returned"}`);
      }
      return data.user.id;
    },

    async deleteAuthUser(userId) {
      assertNotProductionOwnerId(userId, "cj-fixtures.deleteAuthUser");
      const { error } = await admin.auth.admin.deleteUser(userId);
      // "User not found" is a benign no-op (the deletion journey already ran).
      if (error && !/not\s*found/i.test(error.message)) {
        throw new Error(`deleteUser failed: ${error.message}`);
      }
    },

    async authUserExists(userId) {
      const { data, error } = await admin.auth.admin.getUserById(userId);
      if (error) {
        if (/not\s*found/i.test(error.message)) return false;
        throw new Error(`getUserById failed: ${error.message}`);
      }
      return Boolean(data.user);
    },

    async pickFreeSrTopic(learnerId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.pickFreeSrTopic");
      const rows = await sql<{ id: string }[]>`
        SELECT t.id::text AS id
        FROM topics t
        WHERE NOT EXISTS (
          SELECT 1 FROM sr_items s
          WHERE s.user_id = ${learnerId}::uuid
            AND s.topic_id = t.id
            AND s.ref_type = 'konu'
            AND s.status = 'aktif'
        )
        ORDER BY t.sort_order ASC, t.id ASC
        LIMIT 1
      `;
      return rows[0]?.id ?? null;
    },

    async insertDueSrItem({ learnerId, topicId, nextReviewDate }) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.insertDueSrItem");
      const rows = await sql<{ id: string }[]>`
        INSERT INTO sr_items (user_id, ref_type, topic_id, current_step, next_review_date, status, lapse_count)
        VALUES (${learnerId}::uuid, 'konu', ${topicId}::uuid, 1, ${nextReviewDate}::date, 'aktif', 0)
        RETURNING id::text AS id
      `;
      return rows[0].id;
    },

    async srItemExists(learnerId, itemId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.srItemExists");
      const rows = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM sr_items WHERE id = ${itemId}::uuid AND user_id = ${learnerId}::uuid
      `;
      return rows[0].n > 0;
    },

    async deleteSrItem(learnerId, itemId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.deleteSrItem");
      await sql`DELETE FROM sr_items WHERE id = ${itemId}::uuid AND user_id = ${learnerId}::uuid`;
    },

    async ensureTodayProgramDay(learnerId, date) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.ensureTodayProgramDay");
      const inserted = await sql<{ id: string }[]>`
        INSERT INTO program_days (user_id, date, day_number, phase)
        VALUES (${learnerId}::uuid, ${date}::date, 1, 'temel')
        ON CONFLICT (user_id, date) DO NOTHING
        RETURNING id::text AS id
      `;
      if (inserted[0]?.id) return { id: inserted[0].id, created: true };

      const existing = await sql<{ id: string }[]>`
        SELECT id::text AS id FROM program_days WHERE user_id = ${learnerId}::uuid AND date = ${date}::date LIMIT 1
      `;
      if (!existing[0]?.id) throw new Error("program day neither inserted nor found");
      return { id: existing[0].id, created: false };
    },

    async nextTaskSortOrder(learnerId, programDayId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.nextTaskSortOrder");
      const rows = await sql<{ next: number }[]>`
        SELECT COALESCE(MAX(sort_order), 0) + 1 AS next
        FROM tasks WHERE user_id = ${learnerId}::uuid AND program_day_id = ${programDayId}::uuid
      `;
      return Number(rows[0].next);
    },

    async insertPlannerTask({ learnerId, programDayId, title, sortOrder }) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.insertPlannerTask");
      const rows = await sql<{ id: string }[]>`
        INSERT INTO tasks (user_id, program_day_id, type, title, status, sort_order, carry_count)
        VALUES (${learnerId}::uuid, ${programDayId}::uuid, 'konu_calisma', ${title}, 'bekliyor', ${sortOrder}, 0)
        RETURNING id::text AS id
      `;
      return rows[0].id;
    },

    async deletePlannerTask(learnerId, taskId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.deletePlannerTask");
      await sql`DELETE FROM tasks WHERE id = ${taskId}::uuid AND user_id = ${learnerId}::uuid`;
    },

    async deleteProgramDayIfOwnedAndEmpty(learnerId, programDayId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.deleteProgramDayIfOwnedAndEmpty");
      await sql`
        DELETE FROM program_days
        WHERE id = ${programDayId}::uuid
          AND user_id = ${learnerId}::uuid
          AND NOT EXISTS (SELECT 1 FROM tasks WHERE program_day_id = ${programDayId}::uuid)
      `;
    },

    // --- X3-R2 HIGH-1 — data-export ownership sentinels (wrong_answers) ---

    async pickTopicWithSubject() {
      const rows = await sql<{ topic_id: string; subject_id: string }[]>`
        SELECT t.id::text AS topic_id, t.subject_id::text AS subject_id
        FROM topics t
        WHERE t.subject_id IS NOT NULL
        ORDER BY t.sort_order ASC, t.id ASC
        LIMIT 1
      `;
      return rows[0] ? { topicId: rows[0].topic_id, subjectId: rows[0].subject_id } : null;
    },

    async insertWrongAnswerSentinel({ ownerId, topicId, subjectId, marker }) {
      assertNotProductionOwnerId(ownerId, "cj-fixtures.insertWrongAnswerSentinel");
      const rows = await sql<{ id: string }[]>`
        INSERT INTO wrong_answers
          (user_id, subject_id, topic_id, difficulty, mistake_reason, correct_reasoning, status)
        VALUES (
          ${ownerId}::uuid, ${subjectId}::uuid, ${topicId}::uuid,
          'orta', 'dikkat_hatasi', ${`X3-R2 export sentinel :: ${marker}`}, 'acik'
        )
        RETURNING id::text AS id
      `;
      return rows[0].id;
    },

    async wrongAnswerExists(ownerId, wrongAnswerId) {
      assertNotProductionOwnerId(ownerId, "cj-fixtures.wrongAnswerExists");
      const rows = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM wrong_answers
        WHERE id = ${wrongAnswerId}::uuid AND user_id = ${ownerId}::uuid
      `;
      return rows[0].n > 0;
    },

    async deleteWrongAnswer(ownerId, wrongAnswerId) {
      assertNotProductionOwnerId(ownerId, "cj-fixtures.deleteWrongAnswer");
      await sql`DELETE FROM wrong_answers WHERE id = ${wrongAnswerId}::uuid AND user_id = ${ownerId}::uuid`;
    },

    async deleteSrItemsForWrongAnswer(ownerId, wrongAnswerId) {
      // A `wrong_answers` INSERT fires trg_wa_create_sr, which auto-creates one
      // `sr_items` row (ref_type 'yanlis', wrong_answer_id = the new row). The
      // composite FK sr_items_wrong_answer_id_user_id_fk has no ON DELETE CASCADE,
      // so that dependent row must be removed BEFORE deleteWrongAnswer(). Bounded
      // to the EXACT (owner, wrongAnswerId) relation — never a broad per-user
      // delete, so the shared E2E learner's legitimate SR state is untouched.
      // Idempotent: zero matching rows is a safe no-op (already gone / retry).
      assertNotProductionOwnerId(ownerId, "cj-fixtures.deleteSrItemsForWrongAnswer");
      await sql`
        DELETE FROM sr_items
        WHERE user_id = ${ownerId}::uuid AND wrong_answer_id = ${wrongAnswerId}::uuid
      `;
    },
  };

  return {
    ports,
    async close() {
      await sql.end({ timeout: 5 }).catch(() => {});
    },
  };
}
