-- KPSS-OS Spring platform — foundation baseline (MIGRATION_ROADMAP §M9.6).
--
-- FOUNDATION TABLES ONLY. No business rows, no Account/Preparation/Learning table,
-- no migration baseline of any current learner data. Every table here is technical
-- plumbing owned by the platform runtime:
--
--   platform_outbox        — the reusable transactional-outbox convention (§M9.3 / §J16).
--   platform_work_queue    — the reusable durable-worker convention (§M9.4 / §J3).
--   platform_idempotency_key — the reusable Idempotency-Key store.
--
-- A future bounded context does NOT extend these tables. It creates its OWN logical
-- schema, its OWN DB role and its OWN outbox / work queue inside that boundary
-- (§M28). This file is the app-committed migration; synthetic integration-test
-- schemas/roles are created and dropped by the tests themselves.
--
-- §DP30 expand -> migrate -> contract: every change here is additive and
-- backward-compatible. A destructive change is a later CONTRACT migration only
-- after every reader has moved.

-- ---------------------------------------------------------------------------
-- Transactional outbox — a domain mutation and its event row commit in ONE local
-- transaction; a relay publishes-before-mark, at-least-once. NO cross-context FK:
-- a transport row must survive independent of any other table.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_outbox (
    event_id          UUID PRIMARY KEY,
    event_type        TEXT NOT NULL,
    contract_version  TEXT NOT NULL,
    aggregate_type    TEXT NOT NULL,
    aggregate_id      TEXT NOT NULL,
    envelope          JSONB NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at      TIMESTAMPTZ,
    attempt_count     INTEGER NOT NULL DEFAULT 0,
    last_error        TEXT,
    CONSTRAINT chk_platform_outbox_attempt_count CHECK (attempt_count >= 0),
    CONSTRAINT chk_platform_outbox_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500),
    CONSTRAINT chk_platform_outbox_envelope_size CHECK (pg_column_size(envelope) <= 16384)
);

-- Bounded "unprocessed queue" — the relay claims WHERE processed_at IS NULL
-- ORDER BY created_at, event_id FOR UPDATE SKIP LOCKED LIMIT n. No global order promise.
CREATE INDEX IF NOT EXISTS idx_platform_outbox_unprocessed
    ON platform_outbox (created_at, event_id)
    WHERE processed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Durable work queue — at-least-once directed work with a lease token that fences a
-- stale worker, bounded retry with a persisted next-attempt time, and a queryable
-- dead-letter state. NO exactly-once, NO 2PC.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_work_queue (
    work_id           UUID PRIMARY KEY,
    work_type         TEXT NOT NULL,
    work_version      TEXT NOT NULL DEFAULT 'v1',
    payload           JSONB NOT NULL,
    state             TEXT NOT NULL DEFAULT 'PENDING',
    attempt_count     INTEGER NOT NULL DEFAULT 0,
    max_attempts      INTEGER NOT NULL DEFAULT 5,
    available_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    lease_owner       TEXT,
    lease_token       UUID,
    lease_expires_at  TIMESTAMPTZ,
    last_error        TEXT,
    dedupe_key        TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at      TIMESTAMPTZ,
    dead_lettered_at  TIMESTAMPTZ,
    CONSTRAINT chk_platform_work_state
        CHECK (state IN ('PENDING', 'LEASED', 'RETRY_WAIT', 'COMPLETED', 'DEAD_LETTER', 'CANCELLED')),
    CONSTRAINT chk_platform_work_attempts CHECK (attempt_count >= 0 AND max_attempts >= 1),
    CONSTRAINT chk_platform_work_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_work_dedupe
    ON platform_work_queue (work_type, dedupe_key)
    WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_platform_work_claimable
    ON platform_work_queue (available_at, created_at)
    WHERE state IN ('PENDING', 'RETRY_WAIT');

-- ---------------------------------------------------------------------------
-- Idempotency-Key store — same key + same request fingerprint returns the same
-- stored result; same key + a different fingerprint is a fail-closed conflict.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_idempotency_key (
    idempotency_key   TEXT NOT NULL,
    operation         TEXT NOT NULL,
    fingerprint       TEXT NOT NULL,
    response_status   INTEGER,
    response_body     JSONB,
    state             TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at      TIMESTAMPTZ,
    PRIMARY KEY (idempotency_key, operation),
    CONSTRAINT chk_platform_idem_state CHECK (state IN ('IN_PROGRESS', 'COMPLETED')),
    CONSTRAINT chk_platform_idem_key_len CHECK (char_length(idempotency_key) BETWEEN 1 AND 255)
);
