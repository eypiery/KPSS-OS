-- ====================================================================
-- KPSS-OS Game Service Migration: 0003_realtime_ownership.sql
-- W12-G (WAVE12_EXECUTION_BRIEF §2 D-W12-4, D-W12-5):
--   - Single owner per session (`authority`: 'user' | 'realtime', default 'user').
--   - Reserve idempotency (`reserve_request_id` + partial unique index per user).
-- Mirrored statement-for-statement in src/db/migrate.ts (authority-ddl-parity.test.ts diffs the two).
-- Additive only. Owned exclusively by Game Service. Zero cross-DB FKs.
-- ====================================================================

-- 1. Single-owner authority column: existing pre-0003 rows default to 'user'.
ALTER TABLE game_sessions
    ADD COLUMN IF NOT EXISTS authority TEXT NOT NULL DEFAULT 'user'
    CONSTRAINT chk_game_sessions_authority CHECK (authority IN ('user', 'realtime'));

-- 2. Idempotency key for realtime session reservation (NULL for user-created sessions).
ALTER TABLE game_sessions
    ADD COLUMN IF NOT EXISTS reserve_request_id UUID NULL;

-- 3. Per-user partial unique index enforcing at most one reserved session per (user_id, reserve_request_id).
CREATE UNIQUE INDEX IF NOT EXISTS uq_game_sessions_user_reserve_request
    ON game_sessions(user_id, reserve_request_id)
    WHERE reserve_request_id IS NOT NULL;
