/**
 * @fileoverview Idempotent migration runner for Practice Exams Service PostgreSQL database.
 * Physical Isolation: Executes ONLY against EXAMS_DATABASE_URL / TEST_EXAMS_DATABASE_URL.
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
