-- KPSS-OS Spring platform — Curriculum Registry context provisioning
-- (MIGRATION_ROADMAP §M13.2 / §M13.5, Wave 3 W3-B).
--
-- FORWARD-ONLY. V001-V008 are NEVER edited (checksum / history stability). Curriculum Registry
-- lands in its OWN logical schema, isolated from every other context (§M28 "one SCHEMA + one
-- ROLE per bounded context; no grant on other schemas").
--
-- Curriculum Registry owns the versioned CurriculumVersion / subject / topic tree
-- (PLATFORM_ARCHITECTURE.md §D1.1, §D2.1). It does NOT own:
--   * exam_question_count / category / exam-section ordering — those relocate to ExamVersion
--     (Exam Catalog, §M13.1). Duplicating them here would blur an ownership boundary §M13.1
--     insists stay unambiguous;
--   * Concept identity or Topic<->Concept mapping persistence (Knowledge Engine owns Concept,
--     Wave 5; the mapping governance table itself is a LATER Curriculum Registry slice, W3-E —
--     this migration creates neither).
--
-- HARD INVARIANTS enforced here:
--   * NO cross-context foreign key of any kind — legacy_subject_id / legacy_topic_id are plain
--     nullable UUID compatibility-window columns (§M13.2), never a foreign key to the legacy
--     Core `subjects`/`topics` tables (a different bounded context's physical schema; §D1 "a
--     domain depends on another domain's contract, never its physical schema");
--   * a published CurriculumVersion (+ its subjects/topics) is IMMUTABLE — append-only, enforced
--     by a BEFORE UPDATE OR DELETE trigger on all three tables (defence in depth on top of the
--     application/domain boundary in CurriculumPublicationService);
--   * the runtime role gets NO UPDATE/DELETE on the three curriculum tables at all (immutability
--     enforced at the GRANT level too, not only by the trigger).
--
-- This migration adds NO business rows. The local import/publish is an application-level
-- operation (CurriculumPublicationService), never migration DML — same discipline as V003's
-- "this migration adds no business rows" for Account Lifecycle.

CREATE SCHEMA IF NOT EXISTS curriculum_registry;

-- ---------------------------------------------------------------------------
-- CurriculumVersion — one row per published, immutable curriculum version.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.curriculum_version (
    id            UUID PRIMARY KEY,
    published_at  TIMESTAMPTZ NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- CurriculumSubject — one subject within a CurriculumVersion. `legacy_subject_id` is the
-- compatibility-window mapping to the legacy Core `subjects.id` (§M13.2), nullable because a
-- subject created after migration has no legacy counterpart AND because W3-B's local import has
-- no provider connection to the live legacy row id (see LegacyCurriculumSource javadoc).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.curriculum_subject (
    id                     UUID PRIMARY KEY,
    curriculum_version_id  UUID NOT NULL REFERENCES curriculum_registry.curriculum_version(id),
    legacy_subject_id      UUID,
    name                   TEXT NOT NULL,
    sort_order             SMALLINT NOT NULL,
    CONSTRAINT chk_curriculum_subject_sort_order CHECK (sort_order >= 0),
    CONSTRAINT uq_curriculum_subject_version_order UNIQUE (curriculum_version_id, sort_order),
    CONSTRAINT uq_curriculum_subject_version_name UNIQUE (curriculum_version_id, name)
);

CREATE INDEX IF NOT EXISTS idx_curriculum_subject_version
    ON curriculum_registry.curriculum_subject (curriculum_version_id);

-- ---------------------------------------------------------------------------
-- CurriculumTopic — one topic within a CurriculumSubject. Carries BOTH `legacy_subject_id`
-- (the parent's legacy mapping, denormalized per the accepted W3-A neutral contract) and
-- `legacy_topic_id` (§M13.2 "a legacy_topic_id -> curriculum_topic_id mapping ... retained for
-- the compatibility window"). NO `concept_id` — Topic<->Concept mapping is a later slice (§M13.3
-- / W3-E) and Concept itself is Knowledge Engine's (Wave 5) to define; this migration creates no
-- such column and no such table.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.curriculum_topic (
    id                     UUID PRIMARY KEY,
    curriculum_subject_id  UUID NOT NULL REFERENCES curriculum_registry.curriculum_subject(id),
    legacy_subject_id      UUID,
    legacy_topic_id        UUID,
    name                   TEXT NOT NULL,
    sort_order             SMALLINT NOT NULL,
    CONSTRAINT chk_curriculum_topic_sort_order CHECK (sort_order >= 0),
    CONSTRAINT uq_curriculum_topic_subject_order UNIQUE (curriculum_subject_id, sort_order),
    CONSTRAINT uq_curriculum_topic_subject_name UNIQUE (curriculum_subject_id, name)
);

CREATE INDEX IF NOT EXISTS idx_curriculum_topic_subject
    ON curriculum_registry.curriculum_topic (curriculum_subject_id);

-- Append-only / immutable-on-publish (defence in depth on top of the application boundary) —
-- same pattern as V003's `reject_transition_history_mutation`, applied to all three tables
-- since the WHOLE published tree is immutable here, not only an audit log.
CREATE OR REPLACE FUNCTION curriculum_registry.reject_curriculum_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'curriculum_registry.% is immutable once published (MIGRATION_ROADMAP M13.2)', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_curriculum_version_immutable ON curriculum_registry.curriculum_version;
CREATE TRIGGER trg_curriculum_version_immutable
    BEFORE UPDATE OR DELETE ON curriculum_registry.curriculum_version
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.reject_curriculum_mutation();

DROP TRIGGER IF EXISTS trg_curriculum_subject_immutable ON curriculum_registry.curriculum_subject;
CREATE TRIGGER trg_curriculum_subject_immutable
    BEFORE UPDATE OR DELETE ON curriculum_registry.curriculum_subject
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.reject_curriculum_mutation();

DROP TRIGGER IF EXISTS trg_curriculum_topic_immutable ON curriculum_registry.curriculum_topic;
CREATE TRIGGER trg_curriculum_topic_immutable
    BEFORE UPDATE OR DELETE ON curriculum_registry.curriculum_topic
    FOR EACH ROW EXECUTE FUNCTION curriculum_registry.reject_curriculum_mutation();

-- ---------------------------------------------------------------------------
-- Transactional outbox — this context's OWN table (§M28; V001 "a future bounded context ...
-- creates its OWN outbox / work queue inside that boundary"). IDENTICAL shape to the
-- foundation `platform_outbox` convention so the existing OutboxStore / OutboxRelay classes
-- work UNCHANGED against this schema-pinned instance (no second event backbone, §M28).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curriculum_registry.platform_outbox (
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
    CONSTRAINT chk_curriculum_outbox_attempt_count CHECK (attempt_count >= 0),
    CONSTRAINT chk_curriculum_outbox_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500),
    CONSTRAINT chk_curriculum_outbox_envelope_size CHECK (pg_column_size(envelope) <= 16384)
);

CREATE INDEX IF NOT EXISTS idx_curriculum_outbox_unprocessed
    ON curriculum_registry.platform_outbox (created_at, event_id)
    WHERE processed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Runtime privilege (§M28 / §M9.6 R3). Plain non-privileged application role: SELECT + INSERT
-- on the three curriculum tables (NO UPDATE/DELETE — immutable-on-publish, enforced at the
-- GRANT level in addition to the triggers above), and SELECT/INSERT/UPDATE on the outbox table
-- (UPDATE only for the relay's mark-processed / mark-failed — NO DELETE; prune is a separate
-- owner-run job, matching the foundation `platform_outbox` posture).
--
-- The GRANT is CONDITIONAL on the role already existing: infra provisions the login role out of
-- band, exactly as V003 does for Account Lifecycle. When the role is absent (e.g. a foundation
-- integration test that does not run the Curriculum Registry context) this block is a safe
-- no-op and the schema is simply created unused.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_curriculum_registry_app') THEN
        GRANT USAGE ON SCHEMA curriculum_registry TO kpss_curriculum_registry_app;
        GRANT SELECT, INSERT ON curriculum_registry.curriculum_version TO kpss_curriculum_registry_app;
        GRANT SELECT, INSERT ON curriculum_registry.curriculum_subject TO kpss_curriculum_registry_app;
        GRANT SELECT, INSERT ON curriculum_registry.curriculum_topic TO kpss_curriculum_registry_app;
        GRANT SELECT, INSERT, UPDATE ON curriculum_registry.platform_outbox TO kpss_curriculum_registry_app;
    END IF;
END
$$;
