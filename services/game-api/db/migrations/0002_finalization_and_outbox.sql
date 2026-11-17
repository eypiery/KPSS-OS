-- ====================================================================
-- KPSS-OS Game Service Migration: 0002_finalization_and_outbox.sql
-- W11-G (WAVE11_EXECUTION_BRIEF §4 W11-G, D-W11-13): idempotent FinalizeGameSession + game outbox.
-- Mirrored statement-for-statement in src/db/migrate.ts (finalize-ddl-parity.test.ts diffs the two).
-- Additive only. Owned exclusively by Game Service. Zero cross-DB FKs.
-- ====================================================================

-- 1. One finalization per session: the first commit wins; later commands compare (version, digest) against it.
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

-- 2. Game outbox: game.session.completed is written in the finalization transaction; inert until a relay publishes it.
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

-- Relay claim order (W11-R): unpublished rows by (created_at, id).
CREATE INDEX IF NOT EXISTS idx_game_outbox_unpublished ON game_outbox(created_at, id) WHERE published_at IS NULL;
