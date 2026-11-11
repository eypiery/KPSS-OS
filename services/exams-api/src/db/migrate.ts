/**
 * @fileoverview Idempotent migration runner for Practice Exams Service PostgreSQL database.
 * Physical Isolation: Executes ONLY against EXAMS_DATABASE_URL / TEST_EXAMS_DATABASE_URL.
 *
 * Owns three business tables — `exams`, `exam_subject_results`, `exam_topic_results` — plus, since W4-M
 * (docs/architecture/W4M_ASSESSMENT_SOURCE.md §3), the delivery-only `domain_outbox` and the learner `exams_stream`
 * position (no business truth; see §4/§5 below).
 */

import postgres from "postgres";

export async function runExamsMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    // 1. Exams Table
    await tx`
      CREATE TABLE IF NOT EXISTS exams (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          date DATE NOT NULL DEFAULT CURRENT_DATE,
          name TEXT NOT NULL,
          publisher TEXT,
          type VARCHAR(32) NOT NULL,
          duration_min SMALLINT,
          total_questions SMALLINT NOT NULL,
          note TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT exams_id_user_id_key UNIQUE (id, user_id),
          CONSTRAINT chk_exams_duration CHECK (duration_min IS NULL OR duration_min > 0),
          CONSTRAINT chk_exams_total_questions CHECK (total_questions > 0)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_exams_user_date ON exams (user_id, date DESC, created_at DESC);
    `;

    // 2. Exam Subject Results Table
    await tx`
      CREATE TABLE IF NOT EXISTS exam_subject_results (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          exam_id UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
          subject_id VARCHAR(128) NOT NULL,
          correct SMALLINT NOT NULL DEFAULT 0,
          wrong SMALLINT NOT NULL DEFAULT 0,
          blank SMALLINT NOT NULL DEFAULT 0,
          net NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT exam_subject_results_exam_subject_key UNIQUE (exam_id, subject_id),
          CONSTRAINT chk_esr_counts CHECK (correct >= 0 AND wrong >= 0 AND blank >= 0)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_esr_user_exam ON exam_subject_results (user_id, exam_id);
    `;

    // 3. Exam Topic Results Table
    await tx`
      CREATE TABLE IF NOT EXISTS exam_topic_results (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          exam_id UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
          topic_id VARCHAR(128) NOT NULL,
          correct_count SMALLINT NOT NULL DEFAULT 0,
          wrong_count SMALLINT NOT NULL DEFAULT 0,
          blank_count SMALLINT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT exam_topic_results_exam_topic_key UNIQUE (exam_id, topic_id),
          CONSTRAINT chk_etr_counts CHECK (correct_count >= 0 AND wrong_count >= 0 AND blank_count >= 0)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_etr_user_exam ON exam_topic_results (user_id, exam_id);
    `;

    // 4. Exams-owned source outbox (W4-M — docs/architecture/W4M_ASSESSMENT_SOURCE.md §3; the SAME shape and checks
    // as the Planner `domain_outbox`, including the shared 262 144-byte envelope bound of W4-L D1). Every exams write
    // inserts its `assessment.exam.changed` v1 rows here IN THE SAME transaction; the dedicated relay worker
    // (`src/relay-index.ts`) drains it to the shared event backbone (publish-before-mark, at-least-once). Delivery
    // state only — no business truth, no cross-domain FK.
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
    // Converge a table created under any other bound to the shared one (idempotent; same statement as the Planner).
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

    // 5. Learner exams stream position (W4-M §1). ONE row per learner: `last_sequence` is the producer-owned
    // ordering signal of the learner's `assessment.exam.changed` stream — every exams write that changes `n` exams
    // advances it by `n` IN THE SAME transaction, so it is gapless, rolled back with the write and commit-ordered per
    // learner. It is also the snapshot watermark W (`assessment.getExamSnapshot`). A learner with no row is at 0.
    await tx`
      CREATE TABLE IF NOT EXISTS exams_stream (
          user_id UUID PRIMARY KEY,
          last_sequence BIGINT NOT NULL,
          CONSTRAINT chk_exams_stream_last_sequence CHECK (last_sequence >= 0)
      );
    `;
  });
}

export async function migrateExamsDb(): Promise<void> {
  const dbUrl = process.env.EXAMS_DATABASE_URL ?? process.env.TEST_EXAMS_DATABASE_URL;

  if (!dbUrl || dbUrl.trim().length === 0) {
    throw new Error(
      "migrateExamsDb: EXAMS_DATABASE_URL is not set. Exams migrations require explicit Exams DB configuration."
    );
  }

  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  try {
    process.stdout.write("[exams-db] Applying migrations to Practice Exams PostgreSQL database...\n");
    await runExamsMigrations(sql);
    process.stdout.write("[exams-db] Migrations successfully applied.\n");
  } finally {
    await sql.end();
  }
}

if (process.env.NODE_ENV !== "test" && import.meta.url.endsWith(process.argv[1] ?? "")) {
  migrateExamsDb().catch((err) => {
    process.stderr.write(`[exams-db] Migration failed: ${String(err)}\n`);
    process.exit(1);
  });
}
