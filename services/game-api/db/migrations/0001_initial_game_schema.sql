-- ====================================================================
-- KPSS-OS Game Service Migration: 0001_initial_game_schema.sql
-- Physical Isolation: Owned exclusively by Game Service. Zero cross-DB FKs.
-- ====================================================================

-- 1. Game Sessions Table
CREATE TABLE IF NOT EXISTS game_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,               -- Stable user reference; NO physical FK to auth.users or core
    mode VARCHAR(32) NOT NULL DEFAULT 'hizli-tur',
    scope JSONB NOT NULL,                -- Scope configuration (karisik / ders / konu)
    scope_label VARCHAR(128) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'active', -- active, completed, abandoned, expired
    items JSONB NOT NULL,                -- Server-authoritative snapshot of session questions
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_game_sessions_user_status ON game_sessions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_game_sessions_created ON game_sessions(created_at DESC);

-- 2. Game Answers Table
CREATE TABLE IF NOT EXISTS game_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    item_id VARCHAR(64) NOT NULL,
    selected_index SMALLINT,             -- NULL indicates timeout / skipped
    is_correct BOOLEAN NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    combo_after INTEGER NOT NULL DEFAULT 0,
    elapsed_ms INTEGER NOT NULL DEFAULT 0,
    idempotency_key VARCHAR(64),
    answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_game_answer_session_item UNIQUE (session_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_game_answers_session ON game_answers(session_id);

-- 3. Game Results Table
CREATE TABLE IF NOT EXISTS game_results (
    session_id UUID PRIMARY KEY REFERENCES game_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,               -- Stable user reference
    mode VARCHAR(32) NOT NULL,
    scope JSONB NOT NULL,
    correct_count SMALLINT NOT NULL,
    wrong_count SMALLINT NOT NULL,
    accuracy SMALLINT NOT NULL,          -- 0 - 100
    best_combo SMALLINT NOT NULL,
    base_points INTEGER NOT NULL,
    combo_points INTEGER NOT NULL,
    perfect_bonus INTEGER NOT NULL,
    total_score INTEGER NOT NULL,
    is_perfect BOOLEAN NOT NULL DEFAULT FALSE,
    duration_ms INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_results_user_created ON game_results(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_game_results_score ON game_results(mode, total_score DESC);
