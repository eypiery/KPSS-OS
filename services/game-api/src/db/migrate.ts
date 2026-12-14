/**
 * @fileoverview Idempotent migration runner for Game Service PostgreSQL database.
 * Physical Isolation: Executes ONLY against GAME_DATABASE_URL / TEST_GAME_DATABASE_URL.
 */

import postgres from "postgres";

export async function runGameMigrations(sql: postgres.Sql): Promise<void> {
  // Execute schema definitions within a transactional lock
  await sql.begin(async (tx) => {
    await tx`
      CREATE TABLE IF NOT EXISTS game_sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          mode VARCHAR(32) NOT NULL DEFAULT 'hizli-tur',
          scope JSONB NOT NULL,
          scope_label VARCHAR(128) NOT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'active',
          items JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL,
          completed_at TIMESTAMPTZ
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_game_sessions_user_status ON game_sessions(user_id, status);
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_game_sessions_created ON game_sessions(created_at DESC);
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS game_answers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          session_id UUID NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
          item_id VARCHAR(64) NOT NULL,
          selected_index SMALLINT,
          is_correct BOOLEAN NOT NULL,
          points INTEGER NOT NULL DEFAULT 0,
          combo_after INTEGER NOT NULL DEFAULT 0,
          elapsed_ms INTEGER NOT NULL DEFAULT 0,
          idempotency_key VARCHAR(64),
          answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT uq_game_answer_session_item UNIQUE (session_id, item_id)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_game_answers_session ON game_answers(session_id);
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS game_results (
          session_id UUID PRIMARY KEY REFERENCES game_sessions(id) ON DELETE CASCADE,
          user_id UUID NOT NULL,
          mode VARCHAR(32) NOT NULL,
          scope JSONB NOT NULL,
          correct_count SMALLINT NOT NULL,
          wrong_count SMALLINT NOT NULL,
          accuracy SMALLINT NOT NULL,
          best_combo SMALLINT NOT NULL,
          base_points INTEGER NOT NULL,
          combo_points INTEGER NOT NULL,
          perfect_bonus INTEGER NOT NULL,
          total_score INTEGER NOT NULL,
          is_perfect BOOLEAN NOT NULL DEFAULT FALSE,
          duration_ms INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_game_results_user_created ON game_results(user_id, created_at DESC);
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_game_results_score ON game_results(mode, total_score DESC);
    `;

    // --- 0002_finalization_and_outbox BEGIN (W11-G; mirrors db/migrations/0002_finalization_and_outbox.sql,
    // statement for statement — finalize-ddl-parity.test.ts diffs the two) ---
    await tx`
      CREATE TABLE IF NOT EXISTS game_session_finalizations (
          session_id UUID PRIMARY KEY REFERENCES game_sessions(id) ON DELETE CASCADE,
          finalization_version INTEGER NOT NULL,
          evidence_digest CHAR(64) NOT NULL,
          source VARCHAR(24) NOT NULL,
          committed_at TIMESTAMPTZ NOT NULL,
          CONSTRAINT chk_game_session_finalizations_version CHECK (finalization_version > 0),
          CONSTRAINT chk_game_session_finalizations_digest CHECK (evidence_digest ~ '^[0-9a-f]{64}$'),
          CONSTRAINT chk_game_session_finalizations_source CHECK (source IN ('user-finish', 'realtime-game'))
      );
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS game_outbox (
          id UUID PRIMARY KEY,
          event_id UUID NOT NULL UNIQUE,
          event_type VARCHAR(128) NOT NULL,
          aggregate_id VARCHAR(128) NOT NULL,
          envelope JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          published_at TIMESTAMPTZ,
          CONSTRAINT chk_game_outbox_envelope_size CHECK (pg_column_size(envelope) <= 8192)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_game_outbox_unpublished ON game_outbox(created_at, id) WHERE published_at IS NULL;
    `;
    // --- 0002_finalization_and_outbox END ---

    // --- 0003_realtime_ownership BEGIN (W12-G; mirrors db/migrations/0003_realtime_ownership.sql,
    // statement for statement — authority-ddl-parity.test.ts diffs the two) ---
    await tx`
      ALTER TABLE game_sessions
          ADD COLUMN IF NOT EXISTS authority TEXT NOT NULL DEFAULT 'user'
          CONSTRAINT chk_game_sessions_authority CHECK (authority IN ('user', 'realtime'));
    `;

    await tx`
      ALTER TABLE game_sessions
          ADD COLUMN IF NOT EXISTS reserve_request_id UUID NULL;
    `;

    await tx`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_game_sessions_user_reserve_request
          ON game_sessions(user_id, reserve_request_id)
          WHERE reserve_request_id IS NOT NULL;
    `;
    // --- 0003_realtime_ownership END ---
  });
}

export async function migrateGameDb(): Promise<void> {
  const dbUrl = process.env.GAME_DATABASE_URL ?? process.env.TEST_GAME_DATABASE_URL;

  if (!dbUrl || dbUrl.trim().length === 0) {
    throw new Error(
      "migrateGameDb: GAME_DATABASE_URL is not set. Game migrations require explicit Game DB configuration."
    );
  }

  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  try {
    console.log("[game-db] Applying migrations to Game PostgreSQL database...");
    await runGameMigrations(sql);
    console.log("[game-db] Migrations successfully applied.");
  } finally {
    await sql.end();
  }
}

if (process.env.NODE_ENV !== "test" && import.meta.url.endsWith(process.argv[1] ?? "")) {
  migrateGameDb().catch((err) => {
    console.error("[game-db] Migration failed:", err);
    process.exit(1);
  });
}
