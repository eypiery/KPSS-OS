-- KPSS-OS Spring platform — Exam Catalog context provisioning
-- (MIGRATION_ROADMAP §M13.1 / §M13.5, Wave 3 W3-C).
--
-- FORWARD-ONLY. V001-V009 are NEVER edited (checksum / history stability). Exam Catalog lands in
-- its OWN logical schema, isolated from every other context (§M28 "one SCHEMA + one ROLE per
-- bounded context; no grant on other schemas").
--
-- Exam Catalog owns ExamDefinition / ExamVersion / the exam-version section layout
-- (PLATFORM_ARCHITECTURE.md §D1.1, §D2.1, MIGRATION_ROADMAP §M13.1). It does NOT own:
--   * the curriculum subject/topic tree — that is Curriculum Registry's (W3-B). A section here
--     carries `curriculum_subject_id` as a PLAIN column, never a foreign key — Exam Catalog and
--     Curriculum Registry never share a schema or a direct DB relationship (§M13);
--   * Concept identity or Topic<->Concept mapping (Knowledge Engine / Curriculum Registry, later
--     waves) — this migration creates neither;
--   * Preparation state (W3-D) — this migration creates no such table.
--
-- HARD INVARIANTS enforced here:
--   * NO cross-context foreign key of any kind — `curriculum_subject_id` is a NOT NULL but
--     otherwise UNCONSTRAINED UUID column (an ID-only reference; §D1 "a domain depends on another
--     domain's contract, never its physical schema");
--   * a published ExamVersion (+ its section layout) is IMMUTABLE — append-only, enforced by a
--     BEFORE UPDATE OR DELETE trigger on all three tables (defence in depth on top of the
--     application/domain boundary in ExamCatalogPublicationService);
--   * the runtime role gets NO UPDATE/DELETE on the three exam-catalog tables at all
--     (immutability enforced at the GRANT level too, not only by the triggers).
--
-- This migration adds NO business rows. The local KPSS import/publish is an application-level
-- operation (ExamCatalogPublicationService), never migration DML.

CREATE SCHEMA IF NOT EXISTS exam_catalog;

-- ---------------------------------------------------------------------------
-- ExamDefinition — the stable exam-family identity (§M13.1: "ExamDefinition + ExamVersion per
-- exam family; KPSS becomes one instance"). No mutable lifecycle field.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exam_catalog.exam_definition (
    id          UUID PRIMARY KEY,
    code        TEXT NOT NULL,
    name        TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_exam_definition_code UNIQUE (code)
);

-- ---------------------------------------------------------------------------
-- ExamVersion — one row per published, immutable exam version.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exam_catalog.exam_version (
    id                  UUID PRIMARY KEY,
    exam_definition_id  UUID NOT NULL REFERENCES exam_catalog.exam_definition(id),
    published_at        TIMESTAMPTZ NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exam_version_definition
    ON exam_catalog.exam_version (exam_definition_id);

-- ---------------------------------------------------------------------------
-- ExamVersionSection — the exam-version-owned data relocated off the legacy `subjects` table
-- (§M13.1: `exam_question_count`, `category`, `sortOrder` all relocate here, never to Curriculum
-- Registry). `curriculum_subject_id` is a PLAIN column — an ID-only cross-context reference, NOT
-- a foreign key (§M13 datastore ownership). No section-level `id`; the natural key is
-- (exam_version_id, curriculum_subject_id) — one section per referenced subject per version.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exam_catalog.exam_version_section (
    exam_version_id       UUID NOT NULL REFERENCES exam_catalog.exam_version(id),
    curriculum_subject_id UUID NOT NULL,
    question_count        SMALLINT NOT NULL,
    category_group        TEXT NOT NULL,
    sort_order            SMALLINT NOT NULL,
    PRIMARY KEY (exam_version_id, curriculum_subject_id),
    CONSTRAINT chk_exam_version_section_question_count CHECK (question_count > 0),
    CONSTRAINT chk_exam_version_section_sort_order CHECK (sort_order >= 0),
    CONSTRAINT uq_exam_version_section_order UNIQUE (exam_version_id, sort_order)
);

-- Append-only / immutable-on-publish (defence in depth on top of the application boundary) —
-- same pattern as V009's curriculum_registry triggers.
CREATE OR REPLACE FUNCTION exam_catalog.reject_exam_catalog_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'exam_catalog.% is immutable once published (MIGRATION_ROADMAP M13.2)', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_definition_immutable ON exam_catalog.exam_definition;
CREATE TRIGGER trg_exam_definition_immutable
    BEFORE UPDATE OR DELETE ON exam_catalog.exam_definition
    FOR EACH ROW EXECUTE FUNCTION exam_catalog.reject_exam_catalog_mutation();

DROP TRIGGER IF EXISTS trg_exam_version_immutable ON exam_catalog.exam_version;
CREATE TRIGGER trg_exam_version_immutable
    BEFORE UPDATE OR DELETE ON exam_catalog.exam_version
    FOR EACH ROW EXECUTE FUNCTION exam_catalog.reject_exam_catalog_mutation();

DROP TRIGGER IF EXISTS trg_exam_version_section_immutable ON exam_catalog.exam_version_section;
CREATE TRIGGER trg_exam_version_section_immutable
    BEFORE UPDATE OR DELETE ON exam_catalog.exam_version_section
    FOR EACH ROW EXECUTE FUNCTION exam_catalog.reject_exam_catalog_mutation();

-- ---------------------------------------------------------------------------
-- Transactional outbox — this context's OWN table (§M28). Identical shape to the foundation
-- `platform_outbox` convention so the existing OutboxStore / OutboxRelay classes work UNCHANGED
-- against this schema-pinned instance (no second event backbone, §M28).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exam_catalog.platform_outbox (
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
    CONSTRAINT chk_exam_catalog_outbox_attempt_count CHECK (attempt_count >= 0),
    CONSTRAINT chk_exam_catalog_outbox_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500),
    CONSTRAINT chk_exam_catalog_outbox_envelope_size CHECK (pg_column_size(envelope) <= 16384)
);

CREATE INDEX IF NOT EXISTS idx_exam_catalog_outbox_unprocessed
    ON exam_catalog.platform_outbox (created_at, event_id)
    WHERE processed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Runtime privilege (§M28 / §M9.6 R3). Plain non-privileged application role: SELECT + INSERT
-- on the three exam-catalog tables (NO UPDATE/DELETE — immutable-on-publish), and
-- SELECT/INSERT/UPDATE on the outbox table (NO DELETE). Conditional on the role already
-- existing, exactly like V003/V009.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_exam_catalog_app') THEN
        GRANT USAGE ON SCHEMA exam_catalog TO kpss_exam_catalog_app;
        GRANT SELECT, INSERT ON exam_catalog.exam_definition TO kpss_exam_catalog_app;
        GRANT SELECT, INSERT ON exam_catalog.exam_version TO kpss_exam_catalog_app;
        GRANT SELECT, INSERT ON exam_catalog.exam_version_section TO kpss_exam_catalog_app;
        GRANT SELECT, INSERT, UPDATE ON exam_catalog.platform_outbox TO kpss_exam_catalog_app;
    END IF;
END
$$;
