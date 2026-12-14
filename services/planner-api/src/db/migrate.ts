/**
 * @fileoverview Idempotent migration runner for Study Planner Service PostgreSQL database.
 * Physical Isolation: Executes ONLY against PLANNER_DATABASE_URL / TEST_PLANNER_DATABASE_URL.
 *
 * Owns two business tables — `program_days` and `tasks` — plus, since W4-L, the
 * delivery-only `domain_outbox` and the learner `planner_stream` position (no
 * business truth; see §3/§4 below). The business tables mirror the Core
 * schema semantics (columns, types, defaults, constraints, unique indexes,
 * status/phase closed sets, carryover fields, ownership columns). Cross-service
 * enum types (`program_phase`, `task_type`, `task_status`) and cross-domain
 * foreign keys (`auth.users`, `subjects`, `topics`) are intentionally NOT
 * reproduced: closed-set semantics are preserved via CHECK constraints, and the
 * only foreign key is the internal `tasks -> program_days` ownership edge.
 *
 * Curriculum identity: `tasks.subject_key` / `tasks.topic_key` are canonical
 * curriculum string keys (@kpss/curriculum) — never database UUIDs. The
 * `subject_key` closed-set CHECK is derived from @kpss/curriculum, never hand-listed.
 */

import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { CANONICAL_SUBJECT_KEYS } from "@kpss/curriculum";

function canonicalSubjectKeyList(): string {
  const keys = [...CANONICAL_SUBJECT_KEYS];
  for (const key of keys) {
    if (!/^[a-z][a-z0-9_-]*$/.test(key)) {
      throw new Error(`runPlannerMigrations: refusing to build CHECK from unsafe subject key "${key}"`);
    }
  }
  return keys.map((key) => `'${key}'`).join(", ");
}

export async function runPlannerMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    // 1. Program Days Table
    await tx`
      CREATE TABLE IF NOT EXISTS program_days (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          date DATE NOT NULL,
          day_number SMALLINT NOT NULL,
          phase VARCHAR(32) NOT NULL,
          is_buffer BOOLEAN NOT NULL DEFAULT FALSE,
          is_exam_day BOOLEAN NOT NULL DEFAULT FALSE,
          is_rest_day BOOLEAN NOT NULL DEFAULT FALSE,
          note TEXT,
          edited_at TIMESTAMPTZ,
          edit_note TEXT,
          closed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT program_days_user_id_date_key UNIQUE (user_id, date),
          CONSTRAINT program_days_id_user_id_key UNIQUE (id, user_id),
          CONSTRAINT program_days_day_number_check CHECK (day_number BETWEEN 1 AND 82),
          CONSTRAINT program_days_phase_check
              CHECK (phase IN ('temel', 'gelisim', 'deneme', 'taper', 'sinav'))
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_program_days_user_day ON program_days (user_id, day_number ASC);
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_program_days_user_date ON program_days (user_id, date ASC);
    `;

    // 2. Tasks Table (canonical definition for a fresh database)
    await tx`
      CREATE TABLE IF NOT EXISTS tasks (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          program_day_id UUID NOT NULL,
          subject_key TEXT,
          topic_key TEXT,
          type VARCHAR(32) NOT NULL,
          title TEXT NOT NULL,
          target_questions SMALLINT,
          status VARCHAR(32) NOT NULL DEFAULT 'bekliyor',
          carried_from_task_id UUID,
          carry_count SMALLINT NOT NULL DEFAULT 0,
          sort_order SMALLINT NOT NULL,
          completed_at TIMESTAMPTZ,
          cancel_note TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT tasks_id_user_id_key UNIQUE (id, user_id),
          CONSTRAINT tasks_program_day_id_user_id_fk FOREIGN KEY (program_day_id, user_id)
              REFERENCES program_days(id, user_id) ON DELETE NO ACTION,
          CONSTRAINT tasks_carried_from_task_id_user_id_fk FOREIGN KEY (carried_from_task_id, user_id)
              REFERENCES tasks(id, user_id) ON DELETE NO ACTION,
          CONSTRAINT tasks_target_questions_check CHECK (target_questions >= 0),
          CONSTRAINT tasks_carry_count_check CHECK (carry_count <= 2),
          CONSTRAINT tasks_cancel_note_required_check CHECK ((status <> 'iptal') OR (cancel_note IS NOT NULL)),
          CONSTRAINT tasks_type_check
              CHECK (type IN ('konu_calisma', 'soru_cozumu', 'tekrar', 'deneme', 'deneme_analizi', 'yanlis_analizi')),
          CONSTRAINT tasks_status_check
              CHECK (status IN ('bekliyor', 'tamamlandi', 'devredildi', 'iptal'))
      );
    `;

    // Transition PLANNER-DB-A's UUID curriculum columns (subject_id / topic_id) to
    // canonical string keys. Additive + idempotent; no rows exist before
    // PLANNER-CUTOVER-A so the column swap is a no-op on data.
    await tx`ALTER TABLE tasks DROP COLUMN IF EXISTS subject_id`;
    await tx`ALTER TABLE tasks DROP COLUMN IF EXISTS topic_id`;
    await tx`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS subject_key TEXT`;
    await tx`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS topic_key TEXT`;

    // subject_key closed set — projected from @kpss/curriculum, never hand-maintained.
    await tx.unsafe(`ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_subject_key_check`);
    await tx.unsafe(
      `ALTER TABLE tasks ADD CONSTRAINT tasks_subject_key_check ` +
        `CHECK (subject_key IS NULL OR subject_key IN (${canonicalSubjectKeyList()}))`,
    );

    await tx`
      CREATE UNIQUE INDEX IF NOT EXISTS tasks_carry_uniqueness
      ON tasks (user_id, carried_from_task_id, program_day_id)
      WHERE carried_from_task_id IS NOT NULL;
    `;

    await tx`
      CREATE UNIQUE INDEX IF NOT EXISTS tasks_initial_uniqueness
      ON tasks (user_id, program_day_id, sort_order)
      WHERE carried_from_task_id IS NULL;
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS tasks_program_day_status_idx
      ON tasks (program_day_id, status);
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_tasks_user_day
      ON tasks (user_id, program_day_id);
    `;

    // 3. Planner-owned source outbox (W4-L — docs/architecture/W4L_PLANNER_SOURCE.md §3;
    // the SAME shape and checks as the Progress `domain_outbox`, MIGRATION_ROADMAP §M9.3 — except the
    // envelope bound: 262 144 bytes, W4-L D1, because one event carries a complete program day).
    // Every planner write inserts its `planner.day.changed` v1 rows here IN THE SAME
    // transaction; the dedicated relay worker (`src/relay-index.ts`) drains it to the
    // shared event backbone (publish-before-mark, at-least-once). Delivery state only —
    // no business truth, no cross-domain FK.
    await tx`
      CREATE TABLE IF NOT EXISTS domain_outbox (
          event_id UUID PRIMARY KEY,
          event_type TEXT NOT NULL,
          contract_version TEXT NOT NULL,
          aggregate_type TEXT NOT NULL,
          aggregate_id TEXT NOT NULL,
          envelope JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          processed_at TIMESTAMPTZ,
          attempt_count INTEGER NOT NULL DEFAULT 0,
          last_error TEXT,
          CONSTRAINT chk_domain_outbox_attempt_count CHECK (attempt_count >= 0),
          CONSTRAINT chk_domain_outbox_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500),
          CONSTRAINT chk_domain_outbox_envelope_size CHECK (pg_column_size(envelope) <= 262144)
      );
    `;
    // W4-L D1: converge a table created under the former 8 KiB bound (idempotent).
    await tx`
      ALTER TABLE domain_outbox
        DROP CONSTRAINT IF EXISTS chk_domain_outbox_envelope_size,
        ADD CONSTRAINT chk_domain_outbox_envelope_size CHECK (pg_column_size(envelope) <= 262144);
    `;
    // Relay claim query: WHERE processed_at IS NULL ORDER BY created_at, event_id
    // FOR UPDATE SKIP LOCKED LIMIT n. Partial index = a bounded unprocessed queue.
    await tx`
      CREATE INDEX IF NOT EXISTS idx_domain_outbox_unprocessed
        ON domain_outbox (created_at, event_id)
        WHERE processed_at IS NULL;
    `;

    // 4. Learner planner stream position (W4-L §1). ONE row per learner:
    // `last_sequence` is the producer-owned ordering signal of the learner's
    // `planner.day.changed` stream — every planner write that changes `n` program days
    // advances it by `n` IN THE SAME transaction, so it is gapless, rolled back with
    // the write and commit-ordered per learner. It is also the snapshot watermark W
    // (`planner.getDaySnapshot`). A learner with no row is at 0 (no history fabricated).
    await tx`
      CREATE TABLE IF NOT EXISTS planner_stream (
          user_id UUID PRIMARY KEY,
          last_sequence BIGINT NOT NULL,
          CONSTRAINT chk_planner_stream_last_sequence CHECK (last_sequence >= 0)
      );
    `;

    // 5. Learner Planner FACT stream position (W8-B DDL; WAVE8_EXECUTION_BRIEF T4). ONE row per learner: the gapless
    // `aggregateVersion` of the learner's `learner_planner_facts` stream (`planner.program-day.state.changed` v1 /
    // `planner.task.state.changed` v1, written by W8-P in the SAME transaction as the rows, after `planner_stream`
    // — lock order `planner_stream` -> `planner_fact_stream`). Also the `plannerFactStreamPosition` of the
    // `planner.get-planner-baseline` v1 page. A learner with no row is at 0. NO cross-domain FK, no other column.
    await tx`
      CREATE TABLE IF NOT EXISTS planner_fact_stream (
          user_id UUID PRIMARY KEY,
          last_sequence BIGINT NOT NULL,
          CONSTRAINT chk_planner_fact_stream_last_sequence CHECK (last_sequence >= 0)
      );
    `;

    // 6. Platform-backbone delivery tracking (W8-B DDL; WAVE8_EXECUTION_BRIEF T5, the WAVE7 T5 analog). ONE row per
    // `domain_outbox` event the off-by-default second relay target (W8-T) has delivered to `platform_event_backbone`
    // (only the two Planner fact types ever get a row). Keyed like `domain_outbox.event_id`; the relay finds work by an
    // ANTI-JOIN on it (no cursor, so a late-committing outbox row is never skipped), and `pruneProcessedOutbox` keeps
    // a row of the two types until its delivery row exists. Transport state only: no user data, no FK, no other column.
    await tx`
      CREATE TABLE IF NOT EXISTS domain_outbox_platform_delivery (
          event_id UUID PRIMARY KEY,
          delivered_at TIMESTAMPTZ NOT NULL
      );
    `;
  });
}

export async function migratePlannerDb(): Promise<void> {
  const dbUrl = process.env.PLANNER_DATABASE_URL ?? process.env.TEST_PLANNER_DATABASE_URL;

  if (!dbUrl || dbUrl.trim().length === 0) {
    throw new Error(
      "migratePlannerDb: PLANNER_DATABASE_URL is not set. Planner migrations require explicit Planner DB configuration.",
    );
  }

  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    process.stdout.write("[planner-db] Applying migrations to Study Planner PostgreSQL database...\n");
    await runPlannerMigrations(sql);
    process.stdout.write("[planner-db] Migrations successfully applied.\n");
  } finally {
    await sql.end();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (process.env.NODE_ENV !== "test" && invokedDirectly) {
  migratePlannerDb().catch((err) => {
    process.stderr.write(`[planner-db] Migration failed: ${String(err)}\n`);
    process.exit(1);
  });
}
