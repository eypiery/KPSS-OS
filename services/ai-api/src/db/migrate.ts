/**
 * @fileoverview Idempotent migration runner for AI Coach Persistence Service PostgreSQL database.
 * Physical Isolation: Executes ONLY against AI_DATABASE_URL / TEST_AI_DATABASE_URL.
 * Strict fail-closed: ZERO fallback to Core DATABASE_URL or sibling service databases.
 */

import postgres from "postgres";

export async function runAiMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    // 1. AI Coach Threads Table
    await tx`
      CREATE TABLE IF NOT EXISTS ai_coach_threads (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          title TEXT NOT NULL DEFAULT 'Yeni konuşma',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT ai_coach_threads_title_length_check CHECK (char_length(title) BETWEEN 1 AND 100)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS ai_coach_threads_user_updated_idx ON ai_coach_threads (user_id, updated_at DESC, id DESC);
    `;

    // 2. AI Coach Messages Table
    await tx`
      CREATE TABLE IF NOT EXISTS ai_coach_messages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          thread_id UUID NOT NULL REFERENCES ai_coach_threads(id) ON DELETE CASCADE,
          user_id UUID NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT ai_coach_messages_role_check CHECK (role IN ('user', 'assistant')),
          CONSTRAINT ai_coach_messages_content_length_check CHECK (char_length(content) BETWEEN 1 AND 5000)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS ai_coach_messages_thread_created_idx ON ai_coach_messages (thread_id, created_at ASC, id ASC);
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS ai_coach_messages_user_idx ON ai_coach_messages (user_id);
    `;

    // 3. AI Coach Usage Table
    await tx`
      CREATE TABLE IF NOT EXISTS ai_coach_usage (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          thread_id UUID REFERENCES ai_coach_threads(id) ON DELETE SET NULL,
          provider TEXT NOT NULL,
          model TEXT NOT NULL,
          requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          latency_ms INTEGER NOT NULL,
          status TEXT NOT NULL,
          input_tokens INTEGER,
          output_tokens INTEGER,
          total_tokens INTEGER,
          error_message TEXT,
          CONSTRAINT ai_coach_usage_status_check CHECK (status IN ('success', 'provider_error', 'timeout', 'rate_limited', 'invalid_response'))
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS ai_coach_usage_user_requested_idx ON ai_coach_usage (user_id, requested_at DESC);
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS ai_coach_usage_requested_idx ON ai_coach_usage (requested_at DESC);
    `;

    // 4. AI Coach Rate Limits Table
    await tx`
      CREATE TABLE IF NOT EXISTS ai_coach_rate_limits (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          window_type TEXT NOT NULL,
          window_start TIMESTAMPTZ NOT NULL,
          request_count INTEGER NOT NULL DEFAULT 1,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT ai_coach_rate_limits_window_type_check CHECK (window_type IN ('minute', 'hour')),
          CONSTRAINT ai_coach_rate_limits_user_window_key UNIQUE (user_id, window_type, window_start)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS ai_coach_rate_limits_user_idx ON ai_coach_rate_limits (user_id, window_type, window_start);
    `;
  });
}

export async function migrateAiDb(): Promise<void> {
  const dbUrl = process.env.AI_DATABASE_URL ?? process.env.TEST_AI_DATABASE_URL;

  if (!dbUrl || dbUrl.trim().length === 0) {
    throw new Error(
      "migrateAiDb: AI_DATABASE_URL is not set. AI Coach migrations require explicit AI DB configuration. Fail-closed."
    );
  }

  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  try {
    process.stdout.write("[ai-db] Applying migrations to AI Coach PostgreSQL database...\n");
    await runAiMigrations(sql);
    process.stdout.write("[ai-db] Migrations successfully applied.\n");
  } finally {
    await sql.end();
  }
}

if (process.env.NODE_ENV !== "test" && import.meta.url.endsWith(process.argv[1] ?? "")) {
  migrateAiDb().catch((err) => {
    process.stderr.write(`[ai-db] Migration failed: ${String(err)}\n`);
    process.exit(1);
  });
}
