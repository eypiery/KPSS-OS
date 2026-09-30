-- KPSS-OS Spring platform — Preparation context provisioning
-- (MIGRATION_ROADMAP §M13.4 / §M13.5, Wave 3 W3-D).
--
-- FORWARD-ONLY. V001-V010 are NEVER edited (checksum / history stability). Preparation lands in
-- its OWN logical schema, isolated from every other context (§M28 "one SCHEMA + one ROLE per
-- bounded context; no grant on other schemas").
--
-- Preparation owns the Preparation aggregate, the selected-Preparation pointer, the
-- legacy_user -> preparation_id compatibility map and the baseline-migration checkpoint
-- (PLATFORM_ARCHITECTURE §FTA8 / §D2, MIGRATION_ROADMAP §M13.4). It does NOT own:
--   * ExamVersion / CurriculumVersion — Exam Catalog / Curriculum Registry. A Preparation pins
--     them by ID as PLAIN columns, never foreign keys (§M13 datastore ownership);
--   * any learner state (sessions, reviews, wrong answers, topic progress, SR items) — that is
--     Learning's, migrated in a later wave (§M18.3 / M19 / M20). This migration creates no such
--     table and re-keys nothing;
--   * user identity — Supabase Auth stays the sole identity authority. user_id is the JWT `sub`
--     as a plain UUID column, never a foreign key to any auth table.
--
-- HARD INVARIANTS enforced here:
--   * MANY Preparations per user (§FTA8 "There is no 'exactly one active Preparation'
--     invariant"): there is NO unique constraint on user_id, and NO is_active / is_current /
--     selected flag on a Preparation row. "Selected" is a SEPARATE Preparation-owned pointer;
--   * a Preparation is IMMUTABLE once created (pins + provenance never change) — append-only,
--     enforced by a BEFORE UPDATE OR DELETE trigger AND by the runtime role holding no
--     UPDATE/DELETE grant;
--   * the selected pointer can only ever reference a Preparation owned by the SAME user — a
--     same-context COMPOSITE foreign key (preparation_id, user_id) -> preparation (id, user_id),
--     so a cross-user pointer is impossible at the database level, not only in application code;
--   * exactly one migration_baseline Preparation per (user, ExamVersion, CurriculumVersion)
--     tuple (a PARTIAL unique index restricted to origin = 'migration_baseline' — it does not
--     restrict user_created rows, nor limit a user to one Preparation);
--   * the legacy_user_preparation_map only ever points at a migration_baseline Preparation, via
--     a composite foreign key that carries the origin.
--
-- The origin values are the accepted W3-A wire values (preparation.v1.json PreparationOrigin).
--
-- This migration adds NO business rows. The local baseline migration is an application-level,
-- restartable workflow (BaselineMigrationService), never migration DML.

CREATE SCHEMA IF NOT EXISTS preparation;

-- ---------------------------------------------------------------------------
-- Preparation — one row per Preparation. Pins are ID-only cross-context references.
-- migrated_at / migrated_from are internal migration provenance (§M13.4): present exactly when
-- origin = 'migration_baseline'. created_at for a baseline is the migration run time, never a
-- fabricated historical date.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS preparation.preparation (
    id                     UUID PRIMARY KEY,
    user_id                UUID NOT NULL,
    exam_version_id        UUID NOT NULL,
    curriculum_version_id  UUID NOT NULL,
    origin                 TEXT NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    migrated_at            TIMESTAMPTZ,
    migrated_from          TEXT,
    CONSTRAINT chk_preparation_origin CHECK (origin IN ('migration_baseline', 'user_created')),
    CONSTRAINT chk_preparation_provenance CHECK (
        (origin = 'migration_baseline'
            AND migrated_at IS NOT NULL
            AND migrated_from IS NOT NULL
            AND char_length(migrated_from) > 0)
        OR (origin = 'user_created' AND migrated_at IS NULL AND migrated_from IS NULL)),
    -- Reference targets for the same-context composite foreign keys below. They are supersets of
    -- the primary key, so they add no restriction on how many Preparations a user may own.
    CONSTRAINT uq_preparation_id_user UNIQUE (id, user_id),
    CONSTRAINT uq_preparation_id_user_origin UNIQUE (id, user_id, origin)
);

CREATE INDEX IF NOT EXISTS idx_preparation_user
    ON preparation.preparation (user_id, created_at, id);

-- Exactly one migration_baseline per (user, ExamVersion, CurriculumVersion) — defence in depth on
-- top of the deterministic preparation_id (a baseline built with a different id but the same
-- tuple is rejected). PARTIAL: it never constrains user_created rows.
CREATE UNIQUE INDEX IF NOT EXISTS uq_preparation_one_baseline_per_tuple
    ON preparation.preparation (user_id, exam_version_id, curriculum_version_id)
    WHERE origin = 'migration_baseline';

-- ---------------------------------------------------------------------------
-- Selected-Preparation pointer (§FTA8: owned by Preparation; UI convenience, never identity or
-- permission). One row per user; the composite FK makes a cross-user pointer impossible.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS preparation.selected_preparation (
    user_id         UUID PRIMARY KEY,
    preparation_id  UUID NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_selected_preparation_owned
        FOREIGN KEY (preparation_id, user_id) REFERENCES preparation.preparation (id, user_id)
);

-- ---------------------------------------------------------------------------
-- legacy_user -> preparation_id compatibility map (§M13.4 "recorded in a legacy_user ->
-- preparation_id map"). A DISTINCT, append-only record from the mutable selected pointer: the
-- pointer moves when the user switches Preparation, the map never does — it is the stable join
-- key later Learning migration work (M19/M20) needs. `origin` is pinned to 'migration_baseline'
-- so the map can only ever reference a baseline Preparation.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS preparation.legacy_user_preparation_map (
    user_id         UUID PRIMARY KEY,
    preparation_id  UUID NOT NULL UNIQUE,
    origin          TEXT NOT NULL DEFAULT 'migration_baseline',
    migrated_from   TEXT NOT NULL,
    migrated_at     TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_legacy_map_origin CHECK (origin = 'migration_baseline'),
    CONSTRAINT chk_legacy_map_migrated_from CHECK (char_length(migrated_from) > 0),
    CONSTRAINT fk_legacy_map_baseline
        FOREIGN KEY (preparation_id, user_id, origin)
        REFERENCES preparation.preparation (id, user_id, origin)
);

-- ---------------------------------------------------------------------------
-- Baseline-migration checkpoint (§M13.4 "restartable; ... checkpoint cursor"). One row per run
-- key. last_user_id is the cursor: the greatest learner already committed, in the canonical
-- ascending order. Advanced in the SAME transaction as the batch it covers.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS preparation.baseline_migration_checkpoint (
    run_key          TEXT PRIMARY KEY,
    last_user_id     UUID,
    processed_count  BIGINT NOT NULL DEFAULT 0,
    status           TEXT NOT NULL,
    started_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    completed_at     TIMESTAMPTZ,
    CONSTRAINT chk_baseline_checkpoint_status CHECK (status IN ('in_progress', 'completed')),
    CONSTRAINT chk_baseline_checkpoint_processed CHECK (processed_count >= 0),
    CONSTRAINT chk_baseline_checkpoint_completed CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

-- Append-only / immutable (defence in depth on top of the application boundary and the missing
-- runtime grants) — same pattern as V009 / V010.
CREATE OR REPLACE FUNCTION preparation.reject_preparation_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'preparation.% is immutable once created (MIGRATION_ROADMAP M13.4)', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_preparation_immutable ON preparation.preparation;
CREATE TRIGGER trg_preparation_immutable
    BEFORE UPDATE OR DELETE ON preparation.preparation
    FOR EACH ROW EXECUTE FUNCTION preparation.reject_preparation_mutation();

DROP TRIGGER IF EXISTS trg_legacy_user_preparation_map_immutable ON preparation.legacy_user_preparation_map;
CREATE TRIGGER trg_legacy_user_preparation_map_immutable
    BEFORE UPDATE OR DELETE ON preparation.legacy_user_preparation_map
    FOR EACH ROW EXECUTE FUNCTION preparation.reject_preparation_mutation();

-- The pointer MAY move between Preparations (that is its purpose) but its owner may not change.
CREATE OR REPLACE FUNCTION preparation.reject_selected_owner_change()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'preparation.selected_preparation.user_id is immutable';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_selected_preparation_owner_immutable ON preparation.selected_preparation;
CREATE TRIGGER trg_selected_preparation_owner_immutable
    BEFORE UPDATE ON preparation.selected_preparation
    FOR EACH ROW EXECUTE FUNCTION preparation.reject_selected_owner_change();

-- ---------------------------------------------------------------------------
-- Transactional outbox — this context's OWN table (§M28). Identical shape to the foundation
-- `platform_outbox` convention so the existing OutboxStore / OutboxRelay classes work UNCHANGED
-- against this schema-pinned instance (no second event backbone, §M28).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS preparation.platform_outbox (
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
    CONSTRAINT chk_preparation_outbox_attempt_count CHECK (attempt_count >= 0),
    CONSTRAINT chk_preparation_outbox_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500),
    CONSTRAINT chk_preparation_outbox_envelope_size CHECK (pg_column_size(envelope) <= 16384)
);

CREATE INDEX IF NOT EXISTS idx_preparation_outbox_unprocessed
    ON preparation.platform_outbox (created_at, event_id)
    WHERE processed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Runtime privilege (§M28 / §M9.6 R3). Plain non-privileged application role, least privilege:
--   * preparation, legacy_user_preparation_map: SELECT + INSERT only (immutable);
--   * selected_preparation: SELECT + INSERT, and UPDATE on (preparation_id, updated_at) ONLY —
--     the owner column can never be rewritten by the runtime role; no DELETE, so a selection can
--     only ever move, never silently vanish;
--   * baseline_migration_checkpoint: SELECT + INSERT + UPDATE (the cursor advances); no DELETE;
--   * platform_outbox: SELECT + INSERT + UPDATE (relay mark-processed / mark-failed); no DELETE.
-- Conditional on the role already existing, exactly like V003 / V009 / V010.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_preparation_app') THEN
        GRANT USAGE ON SCHEMA preparation TO kpss_preparation_app;
        GRANT SELECT, INSERT ON preparation.preparation TO kpss_preparation_app;
        GRANT SELECT, INSERT ON preparation.legacy_user_preparation_map TO kpss_preparation_app;
        GRANT SELECT, INSERT ON preparation.selected_preparation TO kpss_preparation_app;
        GRANT UPDATE (preparation_id, updated_at) ON preparation.selected_preparation TO kpss_preparation_app;
        GRANT SELECT, INSERT, UPDATE ON preparation.baseline_migration_checkpoint TO kpss_preparation_app;
        GRANT SELECT, INSERT, UPDATE ON preparation.platform_outbox TO kpss_preparation_app;
    END IF;
END
$$;
