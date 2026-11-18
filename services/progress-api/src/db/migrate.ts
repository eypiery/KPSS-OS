/**
 * @fileoverview Idempotent migration runner for Progress Service PostgreSQL database.
 * Physical Isolation: Executes ONLY against PROGRESS_DATABASE_URL / TEST_PROGRESS_DATABASE_URL.
 *
 * Curriculum identity (CURRICULUM-IDENTITY-NORMALIZE-A): `study_sessions.subject_id`,
 * `study_sessions.topic_id`, `wrong_answers.subject_id`, `wrong_answers.topic_id`,
 * `sr_items.topic_id` and `user_topic_progress.topic_id` hold canonical
 * @kpss/curriculum string keys (e.g. `matematik`, `paragraf`) — never
 * environment-specific Core `subjects.id` / `topics.id` UUIDs. The `subject_id`
 * closed-set CHECK is projected from @kpss/curriculum, never hand-listed (mirrors
 * the Planner service's `tasks.subject_key` precedent). Historical rows written
 * before this normalization are converted in place by the one-time
 * `scripts/backfill-curriculum-identity.ts` tool.
 */

import postgres from "postgres";
import { CANONICAL_SUBJECT_KEYS } from "@kpss/curriculum";
import { applyDurableWorkSchema } from "../work/work-schema.js";

function canonicalSubjectKeyList(): string {
  const keys = [...CANONICAL_SUBJECT_KEYS];
  for (const key of keys) {
    if (!/^[a-z][a-z0-9_-]*$/.test(key)) {
      throw new Error(`runProgressMigrations: refusing to build CHECK from unsafe subject key "${key}"`);
    }
  }
  return keys.map((key) => `'${key}'`).join(", ");
}

export async function runProgressMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    // 1. User Topic Progress
    await tx`
      CREATE TABLE IF NOT EXISTS user_topic_progress (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          topic_id VARCHAR(128) NOT NULL,
          is_completed BOOLEAN NOT NULL DEFAULT FALSE,
          mastery_score SMALLINT NOT NULL DEFAULT 0,
          mastery_components JSONB,
          mastery_calculated_at TIMESTAMPTZ,
          mastery_input_version BIGINT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT user_topic_progress_user_id_topic_id_key UNIQUE (user_id, topic_id),
          CONSTRAINT chk_progress_mastery_score CHECK (mastery_score BETWEEN 0 AND 100)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_user_topic_progress_user ON user_topic_progress(user_id);
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_user_topic_progress_dirty ON user_topic_progress(user_id) WHERE mastery_calculated_at IS NULL;
    `;

    // 2. Wrong Answers (Yanlış Defteri)
    await tx`
      CREATE TABLE IF NOT EXISTS wrong_answers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          subject_id VARCHAR(128) NOT NULL,
          topic_id VARCHAR(128) NOT NULL,
          photo_path TEXT,
          source TEXT,
          difficulty VARCHAR(24) NOT NULL DEFAULT 'orta',
          mistake_reason VARCHAR(128) NOT NULL,
          correct_reasoning TEXT NOT NULL,
          tags TEXT[] NOT NULL DEFAULT '{}',
          status VARCHAR(24) NOT NULL DEFAULT 'acik',
          consecutive_correct SMALLINT NOT NULL DEFAULT 0,
          exam_id UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_wrong_answers_user_status ON wrong_answers(user_id, status);
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_wrong_answers_user_subject ON wrong_answers(user_id, subject_id);
    `;

    // 3. Spaced Repetition Items (Aralıklı Tekrar Maddeleri)
    await tx`
      CREATE TABLE IF NOT EXISTS sr_items (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          ref_type VARCHAR(24) NOT NULL,
          topic_id VARCHAR(128),
          wrong_answer_id UUID REFERENCES wrong_answers(id) ON DELETE CASCADE,
          current_step SMALLINT NOT NULL DEFAULT 1,
          next_review_date DATE NOT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'aktif',
          lapse_count SMALLINT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT chk_sr_items_step CHECK (current_step IN (1, 3, 7, 14, 30))
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_sr_items_user_due ON sr_items(user_id, next_review_date) WHERE status = 'aktif';
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_sr_items_due_global ON sr_items(next_review_date, user_id) WHERE status = 'aktif';
    `;

    // 4. Spaced Repetition Reviews (Tekrar Geçmişi)
    await tx`
      CREATE TABLE IF NOT EXISTS sr_reviews (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          sr_item_id UUID NOT NULL REFERENCES sr_items(id) ON DELETE CASCADE,
          reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          result VARCHAR(24) NOT NULL,
          step_before SMALLINT NOT NULL,
          step_after SMALLINT NOT NULL
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_sr_reviews_item ON sr_reviews(sr_item_id);
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_sr_reviews_user ON sr_reviews(user_id, reviewed_at DESC);
    `;

    // 5. Study Sessions (Çalışma Kayıtları)
    await tx`
      CREATE TABLE IF NOT EXISTS study_sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          date DATE NOT NULL DEFAULT CURRENT_DATE,
          subject_id VARCHAR(128) NOT NULL,
          topic_id VARCHAR(128) NOT NULL,
          task_id UUID,
          question_count SMALLINT NOT NULL DEFAULT 0,
          correct SMALLINT NOT NULL DEFAULT 0,
          wrong SMALLINT NOT NULL DEFAULT 0,
          blank SMALLINT NOT NULL DEFAULT 0,
          duration_min SMALLINT,
          source TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT chk_study_sessions_sum CHECK (correct + wrong + blank = question_count),
          CONSTRAINT chk_study_sessions_non_negative CHECK (question_count >= 0 AND correct >= 0 AND wrong >= 0 AND blank >= 0)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_study_sessions_user_date ON study_sessions(user_id, date DESC);
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_study_sessions_subject_date ON study_sessions(subject_id, date DESC);
    `;

    // CURRICULUM-IDENTITY-NORMALIZE-A — `subject_id` is a canonical @kpss/curriculum
    // subject key, not a Core UUID. Closed-set CHECK projected from the package
    // (idempotent drop+add). Added `NOT VALID`: it enforces every new/updated row
    // immediately but does not re-scan history, so the migration is safe to run
    // before `backfill-curriculum-identity.ts` has converted any legacy UUID rows;
    // the backfill runs `VALIDATE CONSTRAINT` once conversion is complete. No
    // `topic_id` CHECK — the 104-key topic set is validated at the application
    // boundary (`@kpss/curriculum` `hasTopic`), matching the Planner service which
    // likewise constrains only `subject_key`.
    for (const table of ["study_sessions", "wrong_answers"] as const) {
      await tx.unsafe(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${table}_subject_id_curriculum_key_check`);
      await tx.unsafe(
        `ALTER TABLE ${table} ADD CONSTRAINT ${table}_subject_id_curriculum_key_check ` +
          `CHECK (subject_id IS NULL OR subject_id IN (${canonicalSubjectKeyList()})) NOT VALID`,
      );
    }

    // 6. Progress transactional outbox (MIGRATION_ROADMAP §M9.3 — the first real
    // per-logical-DB outbox pilot). TRANSPORT infrastructure owned by the
    // Progress DB: an authoritative `study_sessions` mutation writes its
    // `study.session.completed` v2 event here in the SAME transaction. NO
    // cross-service / Core / auth.users / business FK — a transport row must
    // survive independent of any other table. This is NOT the historical Core
    // `domain_outbox` (that lives in the Core DB, is producerless after `0051`,
    // and is fenced off from this path).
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
          CONSTRAINT chk_domain_outbox_envelope_size CHECK (pg_column_size(envelope) <= 8192)
      );
    `;
    // Relay claim query: WHERE processed_at IS NULL ORDER BY created_at, event_id
    // FOR UPDATE SKIP LOCKED LIMIT n. Partial index = a bounded "unprocessed
    // queue" that shrinks as events drain. No global ordering promise.
    await tx`
      CREATE INDEX IF NOT EXISTS idx_domain_outbox_unprocessed
        ON domain_outbox (created_at, event_id)
        WHERE processed_at IS NULL;
    `;

    // 6b. Learner study-session stream position (W4-A — the Progress study-session
    // PROJECTION SOURCE CONTRACT; MIGRATION_ROADMAP §M14 Step 1, PLATFORM_ARCHITECTURE
    // §C9/§C10/§R9/§R10). ONE row per learner: `last_sequence` is the producer-owned
    // ordering signal of the learner's `study.session.changed` stream — every runtime
    // `study_sessions` mutation locks this row and advances it IN THE SAME transaction
    // (create/update/delete/import), so it is a real committed-mutation counter:
    // gapless, rolled back with the mutation, commit-ordered per learner (the row
    // lock serializes a learner's writers) and independent between learners. It is
    // also the snapshot watermark W (`progress.getStudySessionSnapshot`). A learner
    // with no row is at 0 (state that predates the stream — no history fabricated).
    // NOT a per-session revision, NOT a tombstone, NO cross-domain FK, NO preparation id.
    await tx`
      CREATE TABLE IF NOT EXISTS study_session_stream (
          user_id UUID PRIMARY KEY,
          last_sequence BIGINT NOT NULL,
          CONSTRAINT chk_study_session_stream_last_sequence CHECK (last_sequence >= 0)
      );
    `;

    // 6c. Learner review-item stream position (W4-N — the Progress review-item
    // PROJECTION SOURCE CONTRACT, `review.item.changed` v1;
    // docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1). The SECOND per-learner
    // stream of this database, separate from `study_session_stream`: ONE row per
    // learner, `last_sequence` is the producer-owned ordering signal of the learner's
    // `review.item.changed` stream and the snapshot watermark W
    // (`progress.getReviewItemSnapshot`). Every runtime `sr_items` write path locks
    // this row FIRST and advances it in the SAME transaction by exactly the number of
    // events it emits (gapless, rolled back with the write, commit-ordered per
    // learner). A learner with no row is at 0. NO cross-domain FK.
    await tx`
      CREATE TABLE IF NOT EXISTS review_item_stream (
          user_id UUID PRIMARY KEY,
          last_sequence BIGINT NOT NULL,
          CONSTRAINT chk_review_item_stream_last_sequence CHECK (last_sequence >= 0)
      );
    `;

    // 6d. Learner LEARNING-FACT stream position (W7-B DDL; WAVE7_EXECUTION_BRIEF T4). The THIRD per-learner
    // stream of this database: ONE row per learner, `last_sequence` is the producer-owned ordering signal of the
    // learner's `learner_learning_facts` stream (the five full-row-state facts W7-P emits) and the third component of
    // the learning-baseline watermark. Every writer upserts-then-locks it (W7-P `lockLearningFactStream`). A learner
    // with no row is at 0. NO cross-domain FK, no other column.
    await tx`
      CREATE TABLE IF NOT EXISTS learning_fact_stream (
          user_id UUID PRIMARY KEY,
          last_sequence BIGINT NOT NULL,
          CONSTRAINT chk_learning_fact_stream_last_sequence CHECK (last_sequence >= 0)
      );
    `;

    // 6e. Platform-backbone delivery tracking (W7-T DDL; WAVE7_EXECUTION_BRIEF T5). ONE row per `domain_outbox` event
    // the off-by-default second relay target has delivered to `platform_event_backbone` (only the five Learning fact
    // types ever get a row). Keyed like `domain_outbox.event_id`; the relay finds work by an ANTI-JOIN on it (no
    // cursor, so a late-committing outbox row is never skipped), and `pruneProcessedOutbox` keeps a row of the five
    // types until its delivery row exists. Transport state only: no user data, no FK, no other column.
    await tx`
      CREATE TABLE IF NOT EXISTS domain_outbox_platform_delivery (
          event_id UUID PRIMARY KEY,
          delivered_at TIMESTAMPTZ NOT NULL
      );
    `;

    // 7. Progress durable work-queue + durable-workflow capability
    // (MIGRATION_ROADMAP §M9.4 — the reusable per-logical-DB pattern; this is the
    // pilot INSTANCE, Progress-owned). `work_queue` / `workflow_instance` /
    // `work_canary_ledger` are delivery / lease / retry / DLQ + workflow state —
    // NOT user-facing business truth, NO cross-domain FK. The same DDL is what
    // another domain would run against its OWN DB. See `src/work/README.md`.
    await applyDurableWorkSchema(tx);
  });
}

export async function migrateProgressDb(): Promise<void> {
  const dbUrl = process.env.PROGRESS_DATABASE_URL ?? process.env.TEST_PROGRESS_DATABASE_URL;

  if (!dbUrl || dbUrl.trim().length === 0) {
    throw new Error(
      "migrateProgressDb: PROGRESS_DATABASE_URL is not set. Progress migrations require explicit Progress DB configuration."
    );
  }

  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  try {
    console.log("[progress-db] Applying migrations to Progress PostgreSQL database...");
    await runProgressMigrations(sql);
    console.log("[progress-db] Migrations successfully applied.");
  } finally {
    await sql.end();
  }
}

if (process.env.NODE_ENV !== "test" && import.meta.url.endsWith(process.argv[1] ?? "")) {
  migrateProgressDb().catch((err) => {
    console.error("[progress-db] Migration failed:", err);
    process.exit(1);
  });
}
