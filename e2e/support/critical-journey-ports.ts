/**
 * @fileoverview W0-X3 / E1 — the real Postgres + Supabase-Admin implementation of
 * {@link FixtureProvisioningPorts}, used by Playwright globalSetup / globalTeardown.
 *
 * DB OWNERSHIP (E1 SERVICE TEST TOPOLOGY):
 *   - Core `TEST_DATABASE_URL`        — `app_today()`, `auth.users`, anything still Core-owned.
 *   - Planner `TEST_PLANNER_DATABASE_URL`  — `program_days`, `tasks`.
 *   - Progress `TEST_PROGRESS_DATABASE_URL` — `sr_items`, `wrong_answers`.
 *
 * The extracted Planner / Progress services own those tables and their schemas
 * key curriculum identity on canonical `@kpss/curriculum` STRING keys
 * (`cografya` / `turkiyenin-cografi-konumu`) — never a Core-database UUID. In the
 * split topology the fixture writes those keys directly.
 *
 * Modes:
 *   - `split`      — TEST_PLANNER_DATABASE_URL + TEST_PROGRESS_DATABASE_URL both set
 *                    (the E1 gate). Each service table is written to its owner DB;
 *                    NO fallback to Core for an extracted table.
 *   - `colocated`  — neither set AND `KPSS_CJ_COLOCATED_FALLBACK` explicitly set.
 *                    Legacy pre-topology path: every table on Core `TEST_DATABASE_URL`
 *                    with Core UUID identity. For local dev only.
 *   - otherwise    — FAIL CLOSED (a partial or unproven service topology must not run).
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
 * Canonical `@kpss/curriculum` identity the fixture needs. Hard-coded (not
 * imported) so the Playwright loader never has to resolve the workspace package,
 * and so the values are a stable, reviewable contract. Source of truth:
 * `packages/curriculum/src/data/curriculum-data.ts` — `cografya` is a canonical
 * subject key (satisfies the Progress `wrong_answers` `subject_id` curriculum
 * CHECK) and every topic key below is a real `cografya` topic key.
 */
const FIXTURE_SUBJECT_KEY = "cografya";
const FIXTURE_TOPIC_KEYS: readonly string[] = [
  "turkiyenin-cografi-konumu",
  "turkiyenin-yer-sekilleri",
  "turkiyenin-iklimi",
  "turkiyenin-bitki-ortusu",
  "turkiyenin-su-kaynaklari",
  "turkiyede-topraklar",
];

const KNOWN_PRODUCTION_REF = "kqovzwfxnwrjhzqddpoc";

type FixtureDbMode = "split" | "colocated";

interface ResolvedFixtureDbs {
  mode: FixtureDbMode;
  coreUrl: string;
  plannerUrl: string;
  progressUrl: string;
}

function pgKey(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.toLowerCase()}:${u.port || "5432"}${u.pathname.toLowerCase()}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

/**
 * PART 3 — production-safety guard for the fixture's service DB URLs. Fail closed
 * on anything that resembles production, aliases Core, or collapses two owners
 * onto one physical database.
 */
export function assertFixtureServiceDbIsolation(dbs: ResolvedFixtureDbs): void {
  const { coreUrl, plannerUrl, progressUrl } = dbs;
  const prodDbUrl = process.env.PROD_DATABASE_URL?.trim();

  for (const [label, url] of [
    ["TEST_PLANNER_DATABASE_URL", plannerUrl],
    ["TEST_PROGRESS_DATABASE_URL", progressUrl],
  ] as const) {
    if (!/^postgres(ql)?:\/\//i.test(url.trim())) {
      throw new Error(`[cj-fixtures] ${label} is not a postgres connection string — fixture aborted (fail-closed).`);
    }
    if (url.includes(KNOWN_PRODUCTION_REF)) {
      throw new Error(`[cj-fixtures] ${label} references a known PRODUCTION project — fixture aborted (fail-closed).`);
    }
    if (prodDbUrl && url.trim() === prodDbUrl) {
      throw new Error(`[cj-fixtures] ${label} equals PROD_DATABASE_URL — fixture aborted (fail-closed).`);
    }
    if (url.trim() === coreUrl.trim()) {
      throw new Error(
        `[cj-fixtures] ${label} equals the Core TEST_DATABASE_URL — an extracted service must not be co-located on Core (fail-closed).`,
      );
    }
  }
  if (plannerUrl.trim() === progressUrl.trim() || pgKey(plannerUrl) === pgKey(progressUrl)) {
    throw new Error(
      "[cj-fixtures] TEST_PLANNER_DATABASE_URL and TEST_PROGRESS_DATABASE_URL resolve to the SAME database — service ownership is not separated (fail-closed).",
    );
  }
  if (pgKey(plannerUrl) === pgKey(coreUrl) || pgKey(progressUrl) === pgKey(coreUrl)) {
    throw new Error(
      "[cj-fixtures] a service DB URL resolves to the same database as Core — fixture aborted (fail-closed).",
    );
  }
}

/**
 * Resolve the fixture's DB topology. Fail closed unless it is genuinely `split`
 * (the E1 gate) or an explicitly opted-in `colocated` local fallback.
 */
export function resolveFixtureDbs(coreUrl: string, env = process.env): ResolvedFixtureDbs {
  const plannerUrl = env.TEST_PLANNER_DATABASE_URL?.trim();
  const progressUrl = env.TEST_PROGRESS_DATABASE_URL?.trim();

  if (plannerUrl && progressUrl) {
    const dbs: ResolvedFixtureDbs = { mode: "split", coreUrl, plannerUrl, progressUrl };
    assertFixtureServiceDbIsolation(dbs);
    return dbs;
  }
  if (plannerUrl || progressUrl) {
    throw new Error(
      "[cj-fixtures] partial service DB topology — exactly one of TEST_PLANNER_DATABASE_URL / " +
        "TEST_PROGRESS_DATABASE_URL is set. Both or neither (fail-closed).",
    );
  }
  if (env.KPSS_CJ_COLOCATED_FALLBACK === "1" || env.KPSS_CJ_COLOCATED_FALLBACK === "true") {
    return { mode: "colocated", coreUrl, plannerUrl: coreUrl, progressUrl: coreUrl };
  }
  throw new Error(
    "[cj-fixtures] the critical-journey fixture lifecycle needs the real service topology: set " +
      "TEST_PLANNER_DATABASE_URL + TEST_PROGRESS_DATABASE_URL (isolated, non-Core), or set " +
      "KPSS_CJ_COLOCATED_FALLBACK=1 for the legacy local co-located path (fail-closed).",
  );
}

/**
 * Builds the live ports. `sql` uses a generous connect timeout — the isolated
 * TEST project runs on a nano-tier pooler that times out transiently; the
 * ephemeral CI service Postgres is fast.
 */
export function createLiveFixturePorts(env: TestEnvironment): PortsHandle {
  const dbs = resolveFixtureDbs(env.databaseUrl);

  const coreSql = postgres(env.databaseUrl, {
    prepare: false,
    connect_timeout: 30,
    idle_timeout: 10,
    max: 2,
  });
  const plannerSql =
    dbs.mode === "split"
      ? postgres(dbs.plannerUrl, { prepare: false, connect_timeout: 20, idle_timeout: 10, max: 2 })
      : coreSql;
  const progressSql =
    dbs.mode === "split"
      ? postgres(dbs.progressUrl, { prepare: false, connect_timeout: 20, idle_timeout: 10, max: 2 })
      : coreSql;
  const split = dbs.mode === "split";

  const admin: SupabaseClient = createClient(env.url, env.serviceRole, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const ports: FixtureProvisioningPorts = {
    async today() {
      const rows = await coreSql<{ d: string }[]>`SELECT to_char(app_today(), 'YYYY-MM-DD') AS d`;
      return rows[0].d;
    },

    async resolveLearnerIdByEmail(email) {
      const rows = await coreSql<{ id: string }[]>`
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
      if (split) {
        // Progress DB owns `sr_items`; `topic_id` is a canonical curriculum key.
        const used = await progressSql<{ topic_id: string }[]>`
          SELECT topic_id FROM sr_items
          WHERE user_id = ${learnerId}::uuid AND ref_type = 'konu' AND status = 'aktif'
        `;
        const usedSet = new Set(used.map((r) => r.topic_id));
        return FIXTURE_TOPIC_KEYS.find((k) => !usedSet.has(k)) ?? null;
      }
      const rows = await coreSql<{ id: string }[]>`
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
      if (split) {
        const rows = await progressSql<{ id: string }[]>`
          INSERT INTO sr_items (user_id, ref_type, topic_id, current_step, next_review_date, status, lapse_count)
          VALUES (${learnerId}::uuid, 'konu', ${topicId}, 1, ${nextReviewDate}::date, 'aktif', 0)
          RETURNING id::text AS id
        `;
        return rows[0].id;
      }
      const rows = await coreSql<{ id: string }[]>`
        INSERT INTO sr_items (user_id, ref_type, topic_id, current_step, next_review_date, status, lapse_count)
        VALUES (${learnerId}::uuid, 'konu', ${topicId}::uuid, 1, ${nextReviewDate}::date, 'aktif', 0)
        RETURNING id::text AS id
      `;
      return rows[0].id;
    },

    async srItemExists(learnerId, itemId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.srItemExists");
      const rows = await progressSql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM sr_items WHERE id = ${itemId}::uuid AND user_id = ${learnerId}::uuid
      `;
      return rows[0].n > 0;
    },

    async deleteSrItem(learnerId, itemId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.deleteSrItem");
      await progressSql`DELETE FROM sr_items WHERE id = ${itemId}::uuid AND user_id = ${learnerId}::uuid`;
    },

    async ensureTodayProgramDay(learnerId, date) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.ensureTodayProgramDay");
      const inserted = await plannerSql<{ id: string }[]>`
        INSERT INTO program_days (user_id, date, day_number, phase)
        VALUES (${learnerId}::uuid, ${date}::date, 1, 'temel')
        ON CONFLICT (user_id, date) DO NOTHING
        RETURNING id::text AS id
      `;
      if (inserted[0]?.id) return { id: inserted[0].id, created: true };

      const existing = await plannerSql<{ id: string }[]>`
        SELECT id::text AS id FROM program_days WHERE user_id = ${learnerId}::uuid AND date = ${date}::date LIMIT 1
      `;
      if (!existing[0]?.id) throw new Error("program day neither inserted nor found");
      return { id: existing[0].id, created: false };
    },

    async nextTaskSortOrder(learnerId, programDayId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.nextTaskSortOrder");
      const rows = await plannerSql<{ next: number }[]>`
        SELECT COALESCE(MAX(sort_order), 0) + 1 AS next
        FROM tasks WHERE user_id = ${learnerId}::uuid AND program_day_id = ${programDayId}::uuid
      `;
      return Number(rows[0].next);
    },

    async insertPlannerTask({ learnerId, programDayId, title, sortOrder }) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.insertPlannerTask");
      const rows = await plannerSql<{ id: string }[]>`
        INSERT INTO tasks (user_id, program_day_id, type, title, status, sort_order, carry_count)
        VALUES (${learnerId}::uuid, ${programDayId}::uuid, 'konu_calisma', ${title}, 'bekliyor', ${sortOrder}, 0)
        RETURNING id::text AS id
      `;
      return rows[0].id;
    },

    async deletePlannerTask(learnerId, taskId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.deletePlannerTask");
      await plannerSql`DELETE FROM tasks WHERE id = ${taskId}::uuid AND user_id = ${learnerId}::uuid`;
    },

    async deleteProgramDayIfOwnedAndEmpty(learnerId, programDayId) {
      assertNotProductionOwnerId(learnerId, "cj-fixtures.deleteProgramDayIfOwnedAndEmpty");
      await plannerSql`
        DELETE FROM program_days
        WHERE id = ${programDayId}::uuid
          AND user_id = ${learnerId}::uuid
          AND NOT EXISTS (SELECT 1 FROM tasks WHERE program_day_id = ${programDayId}::uuid)
      `;
    },

    // --- X3-R2 HIGH-1 — data-export ownership sentinels (wrong_answers) ---

    async pickTopicWithSubject() {
      if (split) {
        // Progress DB `wrong_answers` keys `subject_id` / `topic_id` on canonical
        // curriculum string keys — never a Core catalog UUID.
        return { topicId: FIXTURE_TOPIC_KEYS[0], subjectId: FIXTURE_SUBJECT_KEY };
      }
      const rows = await coreSql<{ topic_id: string; subject_id: string }[]>`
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
      if (split) {
        const rows = await progressSql<{ id: string }[]>`
          INSERT INTO wrong_answers
            (user_id, subject_id, topic_id, difficulty, mistake_reason, correct_reasoning, status)
          VALUES (
            ${ownerId}::uuid, ${subjectId}, ${topicId},
            'orta', 'dikkat_hatasi', ${`X3-R2 export sentinel :: ${marker}`}, 'acik'
          )
          RETURNING id::text AS id
        `;
        return rows[0].id;
      }
      const rows = await coreSql<{ id: string }[]>`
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
      const rows = await progressSql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM wrong_answers
        WHERE id = ${wrongAnswerId}::uuid AND user_id = ${ownerId}::uuid
      `;
      return rows[0].n > 0;
    },

    async deleteWrongAnswer(ownerId, wrongAnswerId) {
      assertNotProductionOwnerId(ownerId, "cj-fixtures.deleteWrongAnswer");
      await progressSql`DELETE FROM wrong_answers WHERE id = ${wrongAnswerId}::uuid AND user_id = ${ownerId}::uuid`;
    },

    async deleteSrItemsForWrongAnswer(ownerId, wrongAnswerId) {
      // In Core's schema a `wrong_answers` INSERT fires trg_wa_create_sr, which
      // auto-creates one `sr_items` row (ref_type 'yanlis', wrong_answer_id = the
      // new row); the composite FK sr_items_wrong_answer_id_user_id_fk has no
      // ON DELETE CASCADE, so that dependent row must be removed BEFORE
      // deleteWrongAnswer(). The extracted Progress service DB does NOT reproduce
      // that legacy Core trigger (Progress creates the yanlış SR row in
      // application code, not a DB trigger) — so in `split` mode this is a bounded,
      // idempotent no-op that keeps teardown ordering identical and safe.
      // Bounded to the EXACT (owner, wrongAnswerId) relation — never a broad
      // per-user delete, so the shared E2E learner's legitimate SR state is
      // untouched. Idempotent: zero matching rows is a safe no-op.
      assertNotProductionOwnerId(ownerId, "cj-fixtures.deleteSrItemsForWrongAnswer");
      await progressSql`
        DELETE FROM sr_items
        WHERE user_id = ${ownerId}::uuid AND wrong_answer_id = ${wrongAnswerId}::uuid
      `;
    },
  };

  return {
    ports,
    async close() {
      await coreSql.end({ timeout: 5 }).catch(() => {});
      if (split) {
        await plannerSql.end({ timeout: 5 }).catch(() => {});
        await progressSql.end({ timeout: 5 }).catch(() => {});
      }
    },
  };
}
