-- KPSS-OS Spring platform — Learning context provisioning
-- (MIGRATION_ROADMAP §M17-§M20, Wave 7 W7-A; WAVE7_EXECUTION_BRIEF §2 T2 / T7 / T19 / T22, §1 C18 / C19 / C36).
--
-- FORWARD-ONLY. V001-V018 are NEVER edited (checksum / history stability). The Learning context lands in
-- its OWN logical schema, isolated from every other context (§M28 "one SCHEMA + one ROLE per bounded
-- context; no grant on other schemas"). There is NO foreign key to any other schema: user, Preparation,
-- curriculum topic, concept and mapping ids are plain UUIDs.
--
-- NON-AUTHORITATIVE in Wave 7: progress-api stays the legacy writer (LEGACY_AUTHORITY). This schema holds
--   1. learning_evidence           — append-only evidence revisions (T7): recorded / superseded / retracted;
--   2. five legacy mirrors          — legacy_study_session, legacy_wrong_answer, legacy_sr_item,
--                                     legacy_sr_review, legacy_topic_progress: mutable, keyed by the legacy id
--                                     (topic progress by (user_id, topic_key)), stored in canonical mirror form:
--                                     free text and mastery_components as a nullable raw value plus a digest
--                                     pair (T19), enum-like columns as the raw legacy text, SMALLINT columns as
--                                     smallint, DATE / TIMESTAMPTZ columns as the fixed-width token text (T22);
--   3. global_learner_knowledge + glk_contributor (append-only);
--   4. global_sr_state (one forgetting clock per (user, concept)) + sr_merge_audit / sr_merge_contributor
--      (append-only);
--   5. preparation_progress (topic level) + preparation_concept_progress (concept level);
--   6. learning_unmapped           — the quarantine (append-only: counted, never dropped);
--   7. learning_backfill_run / learning_backfill_checkpoint (per learner, with its stream watermark vector);
--   8. learning_parity_incident, learning_apply_cursor, learning_shadow_receipt, learning_parity_report,
--      learning_consumer_incident — the shadow consumer's state, written ONLY through the SECURITY DEFINER functions of
--      section 9 (learning_consumer_incident: an invalid fact envelope that names NO learner, keyed by its backbone row;
--      D-W7-F-incident-2).
-- No platform_outbox: the shadow never emits (added at the authority wave). No aggregate_version column on
-- global_learner_knowledge / global_sr_state: Spring Learning has no own event stream in Wave 7 (C36).
--
-- §M32 provenance: every table holding a migrated row carries origin (MIGRATION_BASELINE | LIVE_TAIL) and
-- migrated_at, with CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL).
--
-- No business column carries a default: the application supplies every id and clock value, so a missing value
-- fails closed instead of being invented. Enumerations are text + CHECK. This migration adds NO rows.

CREATE SCHEMA IF NOT EXISTS learning;

-- ===========================================================================================
-- 1. Learning evidence (append-only; T7)
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS learning.learning_evidence (
    evidence_id          UUID PRIMARY KEY,
    user_id              UUID NOT NULL,
    preparation_id       UUID,
    evidence_kind        TEXT NOT NULL,
    source_ref           TEXT NOT NULL,
    source_revision      INTEGER NOT NULL,
    revision_kind        TEXT NOT NULL,
    legacy_topic_key     TEXT,
    curriculum_topic_id  UUID,
    concept_ids          UUID[],
    occurred_at          TIMESTAMPTZ,
    origin               TEXT NOT NULL,
    migrated_at          TIMESTAMPTZ,
    provenance           JSONB NOT NULL,
    payload              JSONB NOT NULL,
    payload_sha256       TEXT NOT NULL,
    recorded_at          TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_learning_evidence_revision UNIQUE (evidence_kind, source_ref, source_revision),
    CONSTRAINT chk_learning_evidence_kind CHECK (evidence_kind IN ('study_session', 'sr_review', 'wrong_answer')),
    CONSTRAINT chk_learning_evidence_source_ref CHECK (char_length(source_ref) BETWEEN 1 AND 200),
    CONSTRAINT chk_learning_evidence_revision_kind CHECK (revision_kind IN ('recorded', 'superseded', 'retracted')),
    -- an edit or a delete always follows an earlier revision of the same ref; a re-creation after a retraction
    -- is 'recorded' at the NEXT revision number (T7), so only the first revision is ever 1
    CONSTRAINT chk_learning_evidence_source_revision
        CHECK (source_revision >= 1 AND (revision_kind = 'recorded' OR source_revision >= 2)),
    CONSTRAINT chk_learning_evidence_legacy_topic_key
        CHECK (legacy_topic_key IS NULL OR char_length(legacy_topic_key) <= 128),
    CONSTRAINT chk_learning_evidence_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_learning_evidence_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL),
    CONSTRAINT chk_learning_evidence_provenance CHECK (jsonb_typeof(provenance) = 'object'),
    CONSTRAINT chk_learning_evidence_payload CHECK (jsonb_typeof(payload) = 'object'),
    CONSTRAINT chk_learning_evidence_payload_sha256 CHECK (payload_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS idx_learning_evidence_user ON learning.learning_evidence (user_id, evidence_kind, source_ref);

-- ===========================================================================================
-- 2. Legacy mirrors (mutable; canonical mirror form, T19 / T22)
--    Date tokens: 'YYYY-MM-DD' (DATE) or 'YYYY-MM-DDTHH24:MI:SS.USZ' (TIMESTAMPTZ, UTC, microseconds), or the
--    literal 'UNREPRESENTABLE'. A raw free-text value is present only after a baseline / re-baseline write and
--    NULL after a tail update (facts carry only its digest); its digest pair is always kept.
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS learning.legacy_study_session (
    id                UUID PRIMARY KEY,
    user_id           UUID NOT NULL,
    date              TEXT NOT NULL,
    subject_id        TEXT NOT NULL,
    topic_id          TEXT NOT NULL,
    task_id           UUID,
    question_count    SMALLINT NOT NULL,
    correct           SMALLINT NOT NULL,
    wrong             SMALLINT NOT NULL,
    blank             SMALLINT NOT NULL,
    duration_min      SMALLINT,
    source            TEXT,
    source_sha256     TEXT,
    source_length     INTEGER,
    created_at        TEXT NOT NULL,
    row_sha256        TEXT NOT NULL,
    source_position   BIGINT NOT NULL,
    origin            TEXT NOT NULL,
    migrated_at       TIMESTAMPTZ,
    mirrored_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_legacy_study_session_date
        CHECK (date ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_study_session_subject_id CHECK (char_length(subject_id) <= 128),
    CONSTRAINT chk_legacy_study_session_topic_id CHECK (char_length(topic_id) <= 128),
    CONSTRAINT chk_legacy_study_session_source_digest
        CHECK ((source_sha256 IS NULL) = (source_length IS NULL)
               AND (source_sha256 IS NULL OR source_sha256 ~ '^[0-9a-f]{64}$')
               AND (source_length IS NULL OR source_length >= 0)
               AND (source IS NULL OR source_sha256 IS NOT NULL)),
    CONSTRAINT chk_legacy_study_session_created_at
        CHECK (created_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_study_session_row_sha256 CHECK (row_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_legacy_study_session_source_position CHECK (source_position >= 0),
    CONSTRAINT chk_legacy_study_session_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_legacy_study_session_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_legacy_study_session_user ON learning.legacy_study_session (user_id, topic_id);

CREATE TABLE IF NOT EXISTS learning.legacy_wrong_answer (
    id                         UUID PRIMARY KEY,
    user_id                    UUID NOT NULL,
    subject_id                 TEXT NOT NULL,
    topic_id                   TEXT NOT NULL,
    has_photo                  BOOLEAN NOT NULL,
    source                     TEXT,
    source_sha256              TEXT,
    source_length              INTEGER,
    difficulty                 TEXT NOT NULL,
    mistake_reason             TEXT NOT NULL,
    correct_reasoning          TEXT,
    correct_reasoning_sha256   TEXT NOT NULL,
    correct_reasoning_length   INTEGER NOT NULL,
    tags                       TEXT[],
    tags_sha256                TEXT NOT NULL,
    tags_count                 INTEGER NOT NULL,
    status                     TEXT NOT NULL,
    consecutive_correct        SMALLINT NOT NULL,
    exam_id                    UUID,
    created_at                 TEXT NOT NULL,
    updated_at                 TEXT NOT NULL,
    row_sha256                 TEXT NOT NULL,
    source_position            BIGINT NOT NULL,
    origin                     TEXT NOT NULL,
    migrated_at                TIMESTAMPTZ,
    mirrored_at                TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_legacy_wrong_answer_subject_id CHECK (char_length(subject_id) <= 128),
    CONSTRAINT chk_legacy_wrong_answer_topic_id CHECK (char_length(topic_id) <= 128),
    CONSTRAINT chk_legacy_wrong_answer_source_digest
        CHECK ((source_sha256 IS NULL) = (source_length IS NULL)
               AND (source_sha256 IS NULL OR source_sha256 ~ '^[0-9a-f]{64}$')
               AND (source_length IS NULL OR source_length >= 0)
               AND (source IS NULL OR source_sha256 IS NOT NULL)),
    CONSTRAINT chk_legacy_wrong_answer_difficulty CHECK (char_length(difficulty) <= 24),
    CONSTRAINT chk_legacy_wrong_answer_mistake_reason CHECK (char_length(mistake_reason) <= 128),
    CONSTRAINT chk_legacy_wrong_answer_correct_reasoning_digest
        CHECK (correct_reasoning_sha256 ~ '^[0-9a-f]{64}$' AND correct_reasoning_length >= 0),
    CONSTRAINT chk_legacy_wrong_answer_tags_digest CHECK (tags_sha256 ~ '^[0-9a-f]{64}$' AND tags_count >= 0),
    CONSTRAINT chk_legacy_wrong_answer_status CHECK (char_length(status) <= 24),
    CONSTRAINT chk_legacy_wrong_answer_created_at
        CHECK (created_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_wrong_answer_updated_at
        CHECK (updated_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_wrong_answer_row_sha256 CHECK (row_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_legacy_wrong_answer_source_position CHECK (source_position >= 0),
    CONSTRAINT chk_legacy_wrong_answer_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_legacy_wrong_answer_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_legacy_wrong_answer_user ON learning.legacy_wrong_answer (user_id, topic_id);

CREATE TABLE IF NOT EXISTS learning.legacy_sr_item (
    id                 UUID PRIMARY KEY,
    user_id            UUID NOT NULL,
    ref_type           TEXT NOT NULL,
    topic_id           TEXT,
    wrong_answer_id    UUID,
    current_step       SMALLINT NOT NULL,
    next_review_date   TEXT NOT NULL,
    status             TEXT NOT NULL,
    lapse_count        SMALLINT NOT NULL,
    created_at         TEXT NOT NULL,
    updated_at         TEXT NOT NULL,
    row_sha256         TEXT NOT NULL,
    source_position    BIGINT NOT NULL,
    origin             TEXT NOT NULL,
    migrated_at        TIMESTAMPTZ,
    mirrored_at        TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_legacy_sr_item_ref_type CHECK (char_length(ref_type) <= 24),
    CONSTRAINT chk_legacy_sr_item_topic_id CHECK (topic_id IS NULL OR char_length(topic_id) <= 128),
    CONSTRAINT chk_legacy_sr_item_next_review_date
        CHECK (next_review_date ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_sr_item_status CHECK (char_length(status) <= 24),
    CONSTRAINT chk_legacy_sr_item_created_at
        CHECK (created_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_sr_item_updated_at
        CHECK (updated_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_sr_item_row_sha256 CHECK (row_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_legacy_sr_item_source_position CHECK (source_position >= 0),
    CONSTRAINT chk_legacy_sr_item_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_legacy_sr_item_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_legacy_sr_item_user ON learning.legacy_sr_item (user_id, topic_id);

CREATE TABLE IF NOT EXISTS learning.legacy_sr_review (
    id                UUID PRIMARY KEY,
    user_id           UUID NOT NULL,
    sr_item_id        UUID NOT NULL,
    reviewed_at       TEXT NOT NULL,
    result            TEXT NOT NULL,
    step_before       SMALLINT NOT NULL,
    step_after        SMALLINT NOT NULL,
    row_sha256        TEXT NOT NULL,
    source_position   BIGINT NOT NULL,
    origin            TEXT NOT NULL,
    migrated_at       TIMESTAMPTZ,
    mirrored_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_legacy_sr_review_reviewed_at
        CHECK (reviewed_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_sr_review_result CHECK (char_length(result) <= 24),
    CONSTRAINT chk_legacy_sr_review_row_sha256 CHECK (row_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_legacy_sr_review_source_position CHECK (source_position >= 0),
    CONSTRAINT chk_legacy_sr_review_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_legacy_sr_review_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_legacy_sr_review_user ON learning.legacy_sr_review (user_id, sr_item_id);

-- Canonical form (T19): the legacy id, mastery_input_version and updated_at are excluded (the nightly cron bumps
-- them with no fact); mastery_calculated_at is kept as its presence plus, when known, its token. mastery_cause /
-- mastery_position record the cause and learning_fact_stream position of the latest topic.progress.changed fact
-- applied to the row (both NULL for a row only the baseline wrote): the T20 formula check reads them.
CREATE TABLE IF NOT EXISTS learning.legacy_topic_progress (
    user_id                     UUID NOT NULL,
    topic_key                   TEXT NOT NULL,
    is_completed                BOOLEAN NOT NULL,
    mastery_score               SMALLINT NOT NULL,
    mastery_components          TEXT,
    mastery_components_sha256   TEXT,
    mastery_components_length   INTEGER,
    mastery_calculated          BOOLEAN NOT NULL,
    mastery_calculated_at       TEXT,
    mastery_cause               TEXT,
    mastery_position            BIGINT,
    created_at                  TEXT NOT NULL,
    row_sha256                  TEXT NOT NULL,
    source_position             BIGINT NOT NULL,
    origin                      TEXT NOT NULL,
    migrated_at                 TIMESTAMPTZ,
    mirrored_at                 TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_legacy_topic_progress PRIMARY KEY (user_id, topic_key),
    CONSTRAINT chk_legacy_topic_progress_topic_key CHECK (char_length(topic_key) <= 128),
    CONSTRAINT chk_legacy_topic_progress_components_digest
        CHECK ((mastery_components_sha256 IS NULL) = (mastery_components_length IS NULL)
               AND (mastery_components_sha256 IS NULL OR mastery_components_sha256 ~ '^[0-9a-f]{64}$')
               AND (mastery_components_length IS NULL OR mastery_components_length >= 0)
               AND (mastery_components IS NULL OR mastery_components_sha256 IS NOT NULL)),
    CONSTRAINT chk_legacy_topic_progress_calculated_at
        CHECK ((mastery_calculated OR mastery_calculated_at IS NULL)
               AND (mastery_calculated_at IS NULL OR mastery_calculated_at
                    ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$')),
    CONSTRAINT chk_legacy_topic_progress_mastery_cause
        CHECK ((mastery_cause IS NULL) = (mastery_position IS NULL)
               AND (mastery_cause IS NULL
                    OR mastery_cause IN ('topic_completed', 'mastery_updated', 'cron_mastery', 'import_backup'))
               AND (mastery_position IS NULL OR mastery_position >= 1)),
    CONSTRAINT chk_legacy_topic_progress_created_at
        CHECK (created_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_legacy_topic_progress_row_sha256 CHECK (row_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_legacy_topic_progress_source_position CHECK (source_position >= 0),
    CONSTRAINT chk_legacy_topic_progress_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_legacy_topic_progress_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);

-- ===========================================================================================
-- 3. Global learner knowledge (no Preparation key: GLK is learner-global, T8) + its contributors
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS learning.global_learner_knowledge (
    user_id                UUID NOT NULL,
    concept_id             UUID NOT NULL,
    mastery_score          INTEGER,
    mastery_components     JSONB,
    origin                 TEXT NOT NULL,
    migrated_at            TIMESTAMPTZ,
    provenance             TEXT NOT NULL,
    confidence             TEXT NOT NULL,
    rule_id                TEXT NOT NULL,
    mapping_id             UUID NOT NULL,
    curriculum_version_id  UUID NOT NULL,
    source_watermark       JSONB NOT NULL,
    derivation_id          UUID NOT NULL,
    updated_at             TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_global_learner_knowledge PRIMARY KEY (user_id, concept_id),
    CONSTRAINT uq_global_learner_knowledge_derivation UNIQUE (derivation_id),
    CONSTRAINT chk_glk_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_glk_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL),
    CONSTRAINT chk_glk_provenance CHECK (provenance IN ('imported_aggregate', 'observed')),
    CONSTRAINT chk_glk_confidence CHECK (confidence IN ('migration_estimate', 'observed')),
    CONSTRAINT chk_glk_rule_id CHECK (char_length(rule_id) BETWEEN 1 AND 64),
    CONSTRAINT chk_glk_mastery_components CHECK (mastery_components IS NULL OR jsonb_typeof(mastery_components) = 'object'),
    CONSTRAINT chk_glk_source_watermark CHECK (jsonb_typeof(source_watermark) = 'object')
);

-- Append-only. The current contributors of a GLK row are the rows whose derivation_id equals the row's.
CREATE TABLE IF NOT EXISTS learning.glk_contributor (
    derivation_id               UUID NOT NULL,
    user_id                     UUID NOT NULL,
    concept_id                  UUID NOT NULL,
    legacy_topic_key            TEXT NOT NULL,
    curriculum_topic_id         UUID NOT NULL,
    computed                    BOOLEAN NOT NULL,
    contributor_mastery_score   INTEGER,
    fan_out                     INTEGER NOT NULL,
    rule_id                     TEXT NOT NULL,
    mapping_id                  UUID NOT NULL,
    origin                      TEXT NOT NULL,
    migrated_at                 TIMESTAMPTZ,
    recorded_at                 TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_glk_contributor_topic UNIQUE (derivation_id, legacy_topic_key),
    CONSTRAINT chk_glk_contributor_topic_key CHECK (char_length(legacy_topic_key) BETWEEN 1 AND 128),
    CONSTRAINT chk_glk_contributor_score CHECK (computed = (contributor_mastery_score IS NOT NULL)),
    CONSTRAINT chk_glk_contributor_fan_out CHECK (fan_out >= 1),
    CONSTRAINT chk_glk_contributor_rule_id CHECK (char_length(rule_id) BETWEEN 1 AND 64),
    CONSTRAINT chk_glk_contributor_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_glk_contributor_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_glk_contributor_concept ON learning.glk_contributor (user_id, concept_id);

-- ===========================================================================================
-- 4. Global SR state (one forgetting clock per (user, concept)) + merge audit (append-only)
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS learning.global_sr_state (
    user_id                UUID NOT NULL,
    concept_id             UUID NOT NULL,
    schedule_status        TEXT NOT NULL,
    current_step           SMALLINT,
    next_review_date       DATE,
    lapse_count            INTEGER NOT NULL,
    scheduler_model        TEXT NOT NULL,
    origin                 TEXT NOT NULL,
    migrated_at            TIMESTAMPTZ,
    merge_policy_id        TEXT NOT NULL,
    mapping_id             UUID NOT NULL,
    curriculum_version_id  UUID NOT NULL,
    source_watermark       JSONB NOT NULL,
    updated_at             TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_global_sr_state PRIMARY KEY (user_id, concept_id),
    CONSTRAINT chk_gsr_schedule_status CHECK (schedule_status IN ('ACTIVE', 'GRADUATED', 'HISTORICAL_ONLY')),
    CONSTRAINT chk_gsr_current_step
        CHECK ((current_step IS NULL OR current_step IN (1, 3, 7, 14, 30))
               AND (schedule_status IN ('ACTIVE', 'GRADUATED') OR current_step IS NULL)),
    CONSTRAINT chk_gsr_next_review_date CHECK ((schedule_status = 'ACTIVE') = (next_review_date IS NOT NULL)),
    CONSTRAINT chk_gsr_scheduler_model CHECK (scheduler_model = 'ladder-v1'),
    CONSTRAINT chk_gsr_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_gsr_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL),
    CONSTRAINT chk_gsr_merge_policy_id CHECK (char_length(merge_policy_id) BETWEEN 1 AND 64),
    CONSTRAINT chk_gsr_source_watermark CHECK (jsonb_typeof(source_watermark) = 'object')
);

CREATE TABLE IF NOT EXISTS learning.sr_merge_audit (
    audit_id               UUID PRIMARY KEY,
    user_id                UUID NOT NULL,
    concept_id             UUID NOT NULL,
    merge_policy_id        TEXT NOT NULL,
    mapping_id             UUID NOT NULL,
    curriculum_version_id  UUID NOT NULL,
    source_watermark       JSONB NOT NULL,
    origin                 TEXT NOT NULL,
    migrated_at            TIMESTAMPTZ,
    recorded_at            TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_sr_merge_audit_policy_id CHECK (char_length(merge_policy_id) BETWEEN 1 AND 64),
    CONSTRAINT chk_sr_merge_audit_source_watermark CHECK (jsonb_typeof(source_watermark) = 'object'),
    CONSTRAINT chk_sr_merge_audit_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_sr_merge_audit_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_sr_merge_audit_concept ON learning.sr_merge_audit (user_id, concept_id, recorded_at);

-- One row per contributing legacy sr_items id, with its raw ref_type (§M20.2 "explicit provenance").
CREATE TABLE IF NOT EXISTS learning.sr_merge_contributor (
    audit_id      UUID NOT NULL,
    sr_item_id    UUID NOT NULL,
    ref_type      TEXT NOT NULL,
    disposition   TEXT NOT NULL,
    recorded_at   TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_sr_merge_contributor PRIMARY KEY (audit_id, sr_item_id),
    CONSTRAINT fk_sr_merge_contributor_audit FOREIGN KEY (audit_id) REFERENCES learning.sr_merge_audit (audit_id),
    CONSTRAINT chk_sr_merge_contributor_ref_type CHECK (char_length(ref_type) <= 24),
    CONSTRAINT chk_sr_merge_contributor_disposition
        CHECK (disposition IN ('ANCHOR', 'FOLDED', 'HISTORICAL', 'UNREPRESENTABLE', 'UNMAPPED'))
);

-- ===========================================================================================
-- 5. Preparation progress — topic level and concept level (rule prep-concept-progress-v1, D-W7-29)
-- ===========================================================================================
-- Legacy user_topic_progress has no completion timestamp: completed_at is NULL for baseline rows and the fact's
-- occurredAt for a live completion; it is never invented.
CREATE TABLE IF NOT EXISTS learning.preparation_progress (
    preparation_id        UUID NOT NULL,
    curriculum_topic_id   UUID NOT NULL,
    user_id               UUID NOT NULL,
    legacy_topic_key      TEXT NOT NULL,
    is_completed          BOOLEAN NOT NULL,
    completed_at          TIMESTAMPTZ,
    origin                TEXT NOT NULL,
    migrated_at           TIMESTAMPTZ,
    provenance            TEXT NOT NULL,
    updated_at            TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_preparation_progress PRIMARY KEY (preparation_id, curriculum_topic_id),
    CONSTRAINT chk_preparation_progress_topic_key CHECK (char_length(legacy_topic_key) BETWEEN 1 AND 128),
    CONSTRAINT chk_preparation_progress_completed_at CHECK (completed_at IS NULL OR is_completed),
    CONSTRAINT chk_preparation_progress_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_preparation_progress_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL),
    CONSTRAINT chk_preparation_progress_provenance CHECK (provenance IN ('imported_aggregate', 'observed'))
);
CREATE INDEX IF NOT EXISTS idx_preparation_progress_user ON learning.preparation_progress (user_id);

-- A row exists iff at least one contributing topic has a legacy row; contributing_topic_ids is the mapping's whole
-- sorted fan-in for the concept (topics the learner never touched included).
CREATE TABLE IF NOT EXISTS learning.preparation_concept_progress (
    preparation_id           UUID NOT NULL,
    concept_id               UUID NOT NULL,
    user_id                  UUID NOT NULL,
    is_completed             BOOLEAN NOT NULL,
    contributing_topic_ids   UUID[] NOT NULL,
    rule_id                  TEXT NOT NULL,
    mapping_id               UUID NOT NULL,
    origin                   TEXT NOT NULL,
    migrated_at              TIMESTAMPTZ,
    updated_at               TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_preparation_concept_progress PRIMARY KEY (preparation_id, concept_id),
    CONSTRAINT chk_preparation_concept_progress_topics CHECK (cardinality(contributing_topic_ids) >= 1),
    CONSTRAINT chk_preparation_concept_progress_rule_id CHECK (char_length(rule_id) BETWEEN 1 AND 64),
    CONSTRAINT chk_preparation_concept_progress_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_preparation_concept_progress_migrated_at
        CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_preparation_concept_progress_user ON learning.preparation_concept_progress (user_id);

-- ===========================================================================================
-- 6. Quarantine (append-only: counted, never dropped)
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS learning.learning_unmapped (
    unmapped_id   UUID PRIMARY KEY,
    run_key       TEXT NOT NULL,
    user_id       UUID NOT NULL,
    dataset       TEXT NOT NULL,
    legacy_ref    TEXT NOT NULL,
    outcome       TEXT NOT NULL,
    recorded_at   TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_learning_unmapped_run_key CHECK (char_length(run_key) BETWEEN 1 AND 200),
    CONSTRAINT chk_learning_unmapped_dataset
        CHECK (dataset IN ('study_session', 'wrong_answer', 'sr_item', 'sr_review', 'topic_progress')),
    CONSTRAINT chk_learning_unmapped_legacy_ref CHECK (char_length(legacy_ref) BETWEEN 1 AND 200),
    CONSTRAINT chk_learning_unmapped_outcome CHECK (char_length(outcome) <= 64 AND outcome ~ '^[A-Z][A-Z0-9_]*$')
);
CREATE INDEX IF NOT EXISTS idx_learning_unmapped_run ON learning.learning_unmapped (run_key, user_id);

-- ===========================================================================================
-- 7. Backfill runs and per-learner checkpoints
--    watermark = {studySessionStream, reviewItemStream, learningFactStream}: the learner's three per-stream
--    positions read in the same snapshot as the learner's baseline rows (C5).
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS learning.learning_backfill_run (
    run_key          TEXT PRIMARY KEY,
    status           TEXT NOT NULL,
    imported_count   INTEGER NOT NULL,
    rejected_count   INTEGER NOT NULL,
    started_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    completed_at     TIMESTAMPTZ,
    CONSTRAINT chk_learning_backfill_run_run_key CHECK (char_length(run_key) BETWEEN 1 AND 200),
    CONSTRAINT chk_learning_backfill_run_status CHECK (status IN ('in_progress', 'completed')),
    CONSTRAINT chk_learning_backfill_run_completed CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
    CONSTRAINT chk_learning_backfill_run_counts CHECK (imported_count >= 0 AND rejected_count >= 0)
);

CREATE TABLE IF NOT EXISTS learning.learning_backfill_checkpoint (
    run_key            TEXT NOT NULL,
    user_id            UUID NOT NULL,
    status             TEXT NOT NULL,
    rejection_reason   TEXT,
    watermark          JSONB NOT NULL,
    started_at         TIMESTAMPTZ NOT NULL,
    updated_at         TIMESTAMPTZ NOT NULL,
    completed_at       TIMESTAMPTZ,
    CONSTRAINT pk_learning_backfill_checkpoint PRIMARY KEY (run_key, user_id),
    CONSTRAINT fk_learning_backfill_checkpoint_run
        FOREIGN KEY (run_key) REFERENCES learning.learning_backfill_run (run_key),
    CONSTRAINT chk_learning_backfill_checkpoint_status CHECK (status IN ('in_progress', 'completed', 'rejected')),
    CONSTRAINT chk_learning_backfill_checkpoint_rejection_reason
        CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL)
               AND (rejection_reason IS NULL OR rejection_reason IN (
                   'NO_BASELINE', 'ELIGIBILITY_NOT_ESTABLISHED', 'INELIGIBLE', 'INTEGRITY_VIOLATION'))),
    CONSTRAINT chk_learning_backfill_checkpoint_completed CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
    CONSTRAINT chk_learning_backfill_checkpoint_watermark CHECK (
        CASE WHEN jsonb_typeof(watermark) <> 'object' THEN false
             WHEN watermark - ARRAY['studySessionStream', 'reviewItemStream', 'learningFactStream'] <> '{}'::jsonb
                  THEN false
             WHEN jsonb_typeof(watermark -> 'studySessionStream') IS DISTINCT FROM 'number'
                  OR jsonb_typeof(watermark -> 'reviewItemStream') IS DISTINCT FROM 'number'
                  OR jsonb_typeof(watermark -> 'learningFactStream') IS DISTINCT FROM 'number' THEN false
             ELSE (watermark ->> 'studySessionStream')::numeric >= 0
                  AND (watermark ->> 'studySessionStream')::numeric = trunc((watermark ->> 'studySessionStream')::numeric)
                  AND (watermark ->> 'reviewItemStream')::numeric >= 0
                  AND (watermark ->> 'reviewItemStream')::numeric = trunc((watermark ->> 'reviewItemStream')::numeric)
                  AND (watermark ->> 'learningFactStream')::numeric >= 0
                  AND (watermark ->> 'learningFactStream')::numeric = trunc((watermark ->> 'learningFactStream')::numeric)
        END)
);
CREATE INDEX IF NOT EXISTS idx_learning_backfill_checkpoint_user ON learning.learning_backfill_checkpoint (user_id, status);

-- ===========================================================================================
-- 8. Shadow consumer state: incidents (append-only), one apply cursor per learner, receipts (append-only),
--    parity reports (append-only). Mutable / insertable ONLY through the functions of section 9.
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS learning.learning_parity_incident (
    id                UUID PRIMARY KEY,
    consumer_name     TEXT NOT NULL,
    stream_key        TEXT NOT NULL,
    user_id           UUID NOT NULL,
    kind              TEXT NOT NULL,
    stream_position   BIGINT,
    event_id          UUID,
    event_type        TEXT,
    detail            TEXT NOT NULL,
    refs              TEXT[] NOT NULL,
    payload_digest    TEXT,
    recorded_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_learning_parity_incident_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64 AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_learning_parity_incident_stream_key CHECK (stream_key = user_id::text),
    CONSTRAINT chk_learning_parity_incident_kind CHECK (kind IN (
        'INVALID_FACT', 'STALE_PRIOR_STATE', 'DOMAIN_RULE_DIVERGENCE', 'APPLY_REJECTED', 'EFFECT_MISMATCH',
        'UNEXPECTED_FAILURE', 'SEQUENCE_GAP', 'REPLAY_CONFLICT')),
    CONSTRAINT chk_learning_parity_incident_stream_position CHECK (stream_position IS NULL OR stream_position >= 1),
    CONSTRAINT chk_learning_parity_incident_event_type CHECK (event_type IS NULL OR event_type IN (
        'topic.progress.changed', 'wrong.answer.changed', 'sr.review.recorded', 'study.session.state.changed',
        'sr.item.state.changed')),
    CONSTRAINT chk_learning_parity_incident_detail CHECK (char_length(detail) BETWEEN 1 AND 2000),
    CONSTRAINT chk_learning_parity_incident_refs CHECK (cardinality(refs) <= 200),
    CONSTRAINT chk_learning_parity_incident_payload_digest
        CHECK (payload_digest IS NULL OR payload_digest ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS idx_learning_parity_incident_stream
    ON learning.learning_parity_incident (consumer_name, stream_key, recorded_at);

-- One cursor per (consumer, learner). OPEN = applying; HOLDING = a sequence gap is being waited out (bounded by
-- kpss.platform.learning.shadow.max-hold-passes, counted in hold_passes); HALTED = an incident stopped the stream
-- until a re-baseline rebases it.
CREATE TABLE IF NOT EXISTS learning.learning_apply_cursor (
    consumer_name        TEXT NOT NULL,
    stream_key           TEXT NOT NULL,
    user_id              UUID NOT NULL,
    base_run_key         TEXT NOT NULL,
    base_watermark       BIGINT NOT NULL,
    applied_sequence     BIGINT NOT NULL,
    last_event_id        UUID,
    status               TEXT NOT NULL,
    holding_since        TIMESTAMPTZ,
    hold_passes          INTEGER NOT NULL,
    halted_incident_id   UUID,
    applied_count        BIGINT NOT NULL,
    rebase_count         INTEGER NOT NULL,
    opened_at            TIMESTAMPTZ NOT NULL,
    updated_at           TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_learning_apply_cursor PRIMARY KEY (consumer_name, stream_key),
    CONSTRAINT chk_learning_apply_cursor_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64 AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_learning_apply_cursor_stream_key CHECK (stream_key = user_id::text),
    CONSTRAINT chk_learning_apply_cursor_base_run_key CHECK (char_length(base_run_key) BETWEEN 1 AND 200),
    CONSTRAINT chk_learning_apply_cursor_base_watermark CHECK (base_watermark >= 0),
    CONSTRAINT chk_learning_apply_cursor_applied_sequence CHECK (applied_sequence >= base_watermark),
    CONSTRAINT chk_learning_apply_cursor_status CHECK (status IN ('OPEN', 'HOLDING', 'HALTED')),
    CONSTRAINT chk_learning_apply_cursor_holding
        CHECK ((status = 'HOLDING') = (holding_since IS NOT NULL) AND (status = 'HOLDING' OR hold_passes = 0)
               AND hold_passes >= 0),
    CONSTRAINT chk_learning_apply_cursor_halt CHECK ((status = 'HALTED') = (halted_incident_id IS NOT NULL)),
    CONSTRAINT chk_learning_apply_cursor_counts CHECK (applied_count >= 0 AND rebase_count >= 0),
    CONSTRAINT fk_learning_apply_cursor_halted_incident
        FOREIGN KEY (halted_incident_id) REFERENCES learning.learning_parity_incident (id)
);

-- affected_topic_keys: the pre-image and post-image legacy topic keys of a study.session.state.changed or konu
-- sr.item.state.changed fact (T20); empty for every other fact.
CREATE TABLE IF NOT EXISTS learning.learning_shadow_receipt (
    consumer_name         TEXT NOT NULL,
    event_id              UUID NOT NULL,
    stream_key            TEXT NOT NULL,
    user_id               UUID NOT NULL,
    stream_position       BIGINT NOT NULL,
    event_type            TEXT NOT NULL,
    payload_digest        TEXT NOT NULL,
    affected_topic_keys   TEXT[] NOT NULL,
    occurred_at           TIMESTAMPTZ NOT NULL,
    consumed_at           TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_learning_shadow_receipt PRIMARY KEY (consumer_name, event_id),
    CONSTRAINT uq_learning_shadow_receipt_position UNIQUE (consumer_name, stream_key, stream_position),
    CONSTRAINT chk_learning_shadow_receipt_stream_key CHECK (stream_key = user_id::text),
    CONSTRAINT chk_learning_shadow_receipt_stream_position CHECK (stream_position >= 1),
    CONSTRAINT chk_learning_shadow_receipt_event_type CHECK (event_type IN (
        'topic.progress.changed', 'wrong.answer.changed', 'sr.review.recorded', 'study.session.state.changed',
        'sr.item.state.changed')),
    CONSTRAINT chk_learning_shadow_receipt_payload_digest CHECK (payload_digest ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_learning_shadow_receipt_affected_topic_keys CHECK (cardinality(affected_topic_keys) <= 2),
    CONSTRAINT fk_learning_shadow_receipt_cursor
        FOREIGN KEY (consumer_name, stream_key) REFERENCES learning.learning_apply_cursor (consumer_name, stream_key)
);
CREATE INDEX IF NOT EXISTS idx_learning_shadow_receipt_user ON learning.learning_shadow_receipt (user_id, stream_position);

-- Never CLEAN over zero compared learners: zero compared is NO_COMPARABLE_LEARNERS.
CREATE TABLE IF NOT EXISTS learning.learning_parity_report (
    id                   UUID PRIMARY KEY,
    verdict              TEXT NOT NULL,
    compared_count       INTEGER NOT NULL,
    not_compared_count   INTEGER NOT NULL,
    drift_count          INTEGER NOT NULL,
    summary              JSONB NOT NULL,
    artifact_sha256      TEXT,
    recorded_at          TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_learning_parity_report_verdict CHECK (verdict IN ('CLEAN', 'DRIFT', 'NO_COMPARABLE_LEARNERS')),
    CONSTRAINT chk_learning_parity_report_counts
        CHECK (compared_count >= 0 AND not_compared_count >= 0 AND drift_count >= 0),
    CONSTRAINT chk_learning_parity_report_no_comparable CHECK ((verdict = 'NO_COMPARABLE_LEARNERS') = (compared_count = 0)),
    CONSTRAINT chk_learning_parity_report_drift CHECK ((verdict = 'DRIFT') = (drift_count > 0)),
    CONSTRAINT chk_learning_parity_report_summary
        CHECK (jsonb_typeof(summary) = 'object' AND pg_column_size(summary) <= 262144),
    CONSTRAINT chk_learning_parity_report_artifact_sha256
        CHECK (artifact_sha256 IS NULL OR artifact_sha256 ~ '^[0-9a-f]{64}$')
);

-- Consumer-level incidents (D-W7-F-incident-2): an invalid learning-fact envelope that names NO learner (neither
-- envelope.aggregateId nor payload.userId is a UUID) has no learner stream, so it cannot be a learning_parity_incident
-- (user_id / stream_key NOT NULL, the write path needs that learner's cursor). It is stored here, keyed by its backbone
-- row (event_id; append_xid is the backbone transaction of that row), at most once per (consumer, backbone row): a
-- re-scan that re-reads the row records nothing new. Never applied, never dropped; the reconciliation (W7-K) reports
-- every row as a global finding, so the run is never CLEAN while one exists. Append-only.
CREATE TABLE IF NOT EXISTS learning.learning_consumer_incident (
    id                    UUID PRIMARY KEY,
    consumer_name         TEXT NOT NULL,
    kind                  TEXT NOT NULL,
    backbone_event_id     UUID NOT NULL,
    backbone_append_xid   BIGINT NOT NULL,
    event_type            TEXT,
    detail                TEXT NOT NULL,
    payload_digest        TEXT,
    recorded_at           TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_learning_consumer_incident_backbone_row UNIQUE (consumer_name, backbone_event_id),
    CONSTRAINT chk_learning_consumer_incident_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64 AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_learning_consumer_incident_kind CHECK (kind IN ('INVALID_ENVELOPE')),
    CONSTRAINT chk_learning_consumer_incident_append_xid CHECK (backbone_append_xid >= 1),
    CONSTRAINT chk_learning_consumer_incident_event_type CHECK (event_type IS NULL OR event_type IN (
        'topic.progress.changed', 'wrong.answer.changed', 'sr.review.recorded', 'study.session.state.changed',
        'sr.item.state.changed')),
    CONSTRAINT chk_learning_consumer_incident_detail CHECK (char_length(detail) BETWEEN 1 AND 2000),
    CONSTRAINT chk_learning_consumer_incident_payload_digest
        CHECK (payload_digest IS NULL OR payload_digest ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS idx_learning_consumer_incident_recorded
    ON learning.learning_consumer_incident (consumer_name, recorded_at);

-- ===========================================================================================
-- Append-only enforcement — even for the schema owner
-- ===========================================================================================
CREATE OR REPLACE FUNCTION learning.learning_reject_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION 'learning.% is append-only: % is rejected (W7-A)', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'LS000';
END;
$$;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'learning_evidence', 'glk_contributor', 'sr_merge_audit', 'sr_merge_contributor', 'learning_unmapped',
        'learning_parity_incident', 'learning_shadow_receipt', 'learning_parity_report', 'learning_consumer_incident']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON learning.%I', 'trg_' || t || '_append_only', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON learning.%I'
                || ' FOR EACH ROW EXECUTE FUNCTION learning.learning_reject_mutation()',
            'trg_' || t || '_append_only', t);
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON learning.%I', 'trg_' || t || '_no_truncate', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON learning.%I'
                || ' FOR EACH STATEMENT EXECUTE FUNCTION learning.learning_reject_mutation()',
            'trg_' || t || '_no_truncate', t);
    END LOOP;
END
$$;

-- ===========================================================================================
-- 9. The sanctioned shadow write paths (SECURITY DEFINER, pinned search_path, fully qualified names, no
--    dynamic SQL; V018 pattern). SQLSTATEs: LS001 not settled / no completed backfill for the learner,
--    LS002 rebase would move back, LS003 stream not open, LS004 stream halted, LS005 not applied + 1,
--    LS009 invalid argument.
-- ===========================================================================================

-- "Latest completed" checkpoint of a learner = the completed checkpoint with the highest learningFactStream
-- position (ties: latest completed_at, then run_key). A rejected checkpoint is never a base.
CREATE OR REPLACE FUNCTION learning.learning_shadow_require_settled(p_user_id uuid, p_base_run_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_latest text;
BEGIN
    IF EXISTS (SELECT 1 FROM learning.learning_backfill_checkpoint
                WHERE user_id = p_user_id AND status = 'in_progress') THEN
        RAISE EXCEPTION 'a learning backfill is in progress for the learner' USING ERRCODE = 'LS001';
    END IF;
    SELECT b.run_key INTO v_latest
      FROM learning.learning_backfill_checkpoint b
     WHERE b.user_id = p_user_id AND b.status = 'completed'
     ORDER BY (b.watermark ->> 'learningFactStream')::bigint DESC, b.completed_at DESC, b.run_key DESC
     LIMIT 1;
    IF v_latest IS DISTINCT FROM p_base_run_key THEN
        RAISE EXCEPTION 'the learner stream is not based on the latest completed backfill; re-open it'
            USING ERRCODE = 'LS001';
    END IF;
END;
$$;

-- Open the learner's stream at its latest completed checkpoint, or rebase it onto a newer one (resume after a
-- re-baseline: every fact <= the new watermark is in the re-imported state).
CREATE OR REPLACE FUNCTION learning.learning_shadow_open_cursor(p_consumer_name text, p_user_id uuid)
RETURNS learning.learning_apply_cursor
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_consumer  text := coalesce(p_consumer_name, '');
    v_stream    text;
    v_run_key   text;
    v_watermark bigint;
    v_cursor    learning.learning_apply_cursor;
BEGIN
    IF char_length(v_consumer) < 3 OR char_length(v_consumer) > 64 OR v_consumer !~ '^[a-z0-9][a-z0-9._-]*$'
       OR p_user_id IS NULL THEN
        RAISE EXCEPTION 'invalid shadow consumer name or learner' USING ERRCODE = 'LS009';
    END IF;
    v_stream := p_user_id::text;

    IF EXISTS (SELECT 1 FROM learning.learning_backfill_checkpoint
                WHERE user_id = p_user_id AND status = 'in_progress') THEN
        RAISE EXCEPTION 'a learning backfill is in progress for the learner' USING ERRCODE = 'LS001';
    END IF;
    SELECT b.run_key, (b.watermark ->> 'learningFactStream')::bigint INTO v_run_key, v_watermark
      FROM learning.learning_backfill_checkpoint b
     WHERE b.user_id = p_user_id AND b.status = 'completed'
     ORDER BY (b.watermark ->> 'learningFactStream')::bigint DESC, b.completed_at DESC, b.run_key DESC
     LIMIT 1;
    IF v_run_key IS NULL THEN
        RAISE EXCEPTION 'no completed learning backfill for the learner' USING ERRCODE = 'LS001';
    END IF;

    SELECT * INTO v_cursor
      FROM learning.learning_apply_cursor c
     WHERE c.consumer_name = v_consumer AND c.stream_key = v_stream
       FOR UPDATE;

    IF NOT FOUND THEN
        INSERT INTO learning.learning_apply_cursor (
            consumer_name, stream_key, user_id, base_run_key, base_watermark, applied_sequence, last_event_id, status,
            holding_since, hold_passes, halted_incident_id, applied_count, rebase_count, opened_at, updated_at)
        VALUES (v_consumer, v_stream, p_user_id, v_run_key, v_watermark, v_watermark, NULL, 'OPEN',
                NULL, 0, NULL, 0, 0, now(), now())
        ON CONFLICT (consumer_name, stream_key) DO NOTHING;
        SELECT * INTO v_cursor
          FROM learning.learning_apply_cursor c
         WHERE c.consumer_name = v_consumer AND c.stream_key = v_stream
           FOR UPDATE;
        RETURN v_cursor;
    END IF;

    IF v_cursor.base_run_key = v_run_key THEN
        RETURN v_cursor;
    END IF;

    IF v_watermark < v_cursor.applied_sequence THEN
        RAISE EXCEPTION 'the latest completed backfill watermark is below the applied sequence'
            USING ERRCODE = 'LS002';
    END IF;

    UPDATE learning.learning_apply_cursor c
       SET base_run_key = v_run_key,
           base_watermark = v_watermark,
           applied_sequence = v_watermark,
           last_event_id = NULL,
           status = 'OPEN',
           holding_since = NULL,
           hold_passes = 0,
           halted_incident_id = NULL,
           rebase_count = c.rebase_count + 1,
           updated_at = now()
     WHERE c.consumer_name = v_consumer AND c.stream_key = v_stream
    RETURNING * INTO v_cursor;
    RETURN v_cursor;
END;
$$;

-- Lock the learner's cursor row for the rest of the caller's transaction (serialises consumers of one stream).
CREATE OR REPLACE FUNCTION learning.learning_shadow_claim_cursor(p_consumer_name text, p_user_id uuid)
RETURNS learning.learning_apply_cursor
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor learning.learning_apply_cursor;
BEGIN
    SELECT * INTO v_cursor
      FROM learning.learning_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the learner stream is not open' USING ERRCODE = 'LS003';
    END IF;
    PERFORM learning.learning_shadow_require_settled(p_user_id, v_cursor.base_run_key);
    RETURN v_cursor;
END;
$$;

-- Receipt + cursor advance, strictly applied_sequence + 1, in the caller's transaction (the one that applied the
-- fact). A HOLDING stream whose gap has closed becomes OPEN again.
CREATE OR REPLACE FUNCTION learning.learning_shadow_record_applied(
    p_consumer_name        text,
    p_user_id              uuid,
    p_stream_position      bigint,
    p_event_id             uuid,
    p_event_type           text,
    p_payload_digest       text,
    p_affected_topic_keys  text[],
    p_occurred_at          timestamptz)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor learning.learning_apply_cursor;
BEGIN
    IF p_user_id IS NULL OR p_stream_position IS NULL OR p_event_id IS NULL OR p_event_type IS NULL
       OR p_payload_digest IS NULL OR p_occurred_at IS NULL THEN
        RAISE EXCEPTION 'a shadow receipt needs every value' USING ERRCODE = 'LS009';
    END IF;

    SELECT * INTO v_cursor
      FROM learning.learning_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the learner stream is not open' USING ERRCODE = 'LS003';
    END IF;
    IF v_cursor.status = 'HALTED' THEN
        RAISE EXCEPTION 'the learner stream is halted' USING ERRCODE = 'LS004';
    END IF;
    PERFORM learning.learning_shadow_require_settled(p_user_id, v_cursor.base_run_key);
    IF p_stream_position <> v_cursor.applied_sequence + 1 THEN
        RAISE EXCEPTION 'a shadow receipt must be for applied_sequence + 1' USING ERRCODE = 'LS005';
    END IF;

    INSERT INTO learning.learning_shadow_receipt (
        consumer_name, event_id, stream_key, user_id, stream_position, event_type, payload_digest,
        affected_topic_keys, occurred_at, consumed_at)
    VALUES (p_consumer_name, p_event_id, p_user_id::text, p_user_id, p_stream_position, p_event_type,
            p_payload_digest, coalesce(p_affected_topic_keys, ARRAY[]::text[]), p_occurred_at, now());

    UPDATE learning.learning_apply_cursor c
       SET applied_sequence = p_stream_position,
           last_event_id = p_event_id,
           applied_count = c.applied_count + 1,
           status = 'OPEN',
           holding_since = NULL,
           hold_passes = 0,
           updated_at = now()
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text;

    RETURN p_stream_position;
END;
$$;

-- One more pass of waiting out a sequence gap: OPEN -> HOLDING (holding_since set once), hold_passes + 1. Returns
-- the new hold_passes; the caller files SEQUENCE_GAP through learning_shadow_record_incident past its bound.
CREATE OR REPLACE FUNCTION learning.learning_shadow_record_hold(p_consumer_name text, p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor learning.learning_apply_cursor;
    v_passes integer;
BEGIN
    SELECT * INTO v_cursor
      FROM learning.learning_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the learner stream is not open' USING ERRCODE = 'LS003';
    END IF;
    IF v_cursor.status = 'HALTED' THEN
        RAISE EXCEPTION 'the learner stream is halted' USING ERRCODE = 'LS004';
    END IF;
    PERFORM learning.learning_shadow_require_settled(p_user_id, v_cursor.base_run_key);

    UPDATE learning.learning_apply_cursor c
       SET status = 'HOLDING',
           holding_since = coalesce(c.holding_since, now()),
           hold_passes = c.hold_passes + 1,
           updated_at = now()
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
    RETURNING c.hold_passes INTO v_passes;
    RETURN v_passes;
END;
$$;

-- Persist one incident and halt the learner's stream (the first halting incident is kept on the cursor).
CREATE OR REPLACE FUNCTION learning.learning_shadow_record_incident(
    p_consumer_name    text,
    p_user_id          uuid,
    p_kind             text,
    p_stream_position  bigint,
    p_event_id         uuid,
    p_event_type       text,
    p_detail           text,
    p_refs             text[],
    p_payload_digest   text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor learning.learning_apply_cursor;
    v_id     uuid := gen_random_uuid();
BEGIN
    SELECT * INTO v_cursor
      FROM learning.learning_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the learner stream is not open' USING ERRCODE = 'LS003';
    END IF;

    INSERT INTO learning.learning_parity_incident (
        id, consumer_name, stream_key, user_id, kind, stream_position, event_id, event_type, detail, refs,
        payload_digest, recorded_at)
    VALUES (v_id, p_consumer_name, p_user_id::text, p_user_id, p_kind, p_stream_position, p_event_id, p_event_type,
            p_detail, coalesce(p_refs, ARRAY[]::text[]), p_payload_digest, now());

    IF v_cursor.status <> 'HALTED' THEN
        UPDATE learning.learning_apply_cursor c
           SET status = 'HALTED',
               halted_incident_id = v_id,
               holding_since = NULL,
               hold_passes = 0,
               updated_at = now()
         WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text;
    END IF;

    RETURN v_id;
END;
$$;

-- Persist one consumer-level incident: an invalid envelope that names no learner (D-W7-F-incident-2). Idempotent per
-- (consumer, backbone row): a second call for the same backbone event id inserts nothing and returns the first row's id.
-- Halts no learner stream (there is none to halt).
CREATE OR REPLACE FUNCTION learning.learning_shadow_record_consumer_incident(
    p_consumer_name        text,
    p_kind                 text,
    p_backbone_event_id    uuid,
    p_backbone_append_xid  bigint,
    p_event_type           text,
    p_detail               text,
    p_payload_digest       text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_id uuid;
BEGIN
    IF p_backbone_event_id IS NULL THEN
        RAISE EXCEPTION 'a consumer incident is keyed by its backbone event id' USING ERRCODE = 'LS009';
    END IF;
    INSERT INTO learning.learning_consumer_incident (
        id, consumer_name, kind, backbone_event_id, backbone_append_xid, event_type, detail, payload_digest, recorded_at)
    VALUES (gen_random_uuid(), p_consumer_name, p_kind, p_backbone_event_id, p_backbone_append_xid, p_event_type,
            p_detail, p_payload_digest, now())
    ON CONFLICT ON CONSTRAINT uq_learning_consumer_incident_backbone_row DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
        SELECT i.id INTO v_id
          FROM learning.learning_consumer_incident i
         WHERE i.consumer_name = p_consumer_name AND i.backbone_event_id = p_backbone_event_id;
    END IF;
    RETURN v_id;
END;
$$;

-- Append one reconciliation report (W7-K).
CREATE OR REPLACE FUNCTION learning.learning_record_parity_report(
    p_verdict             text,
    p_compared_count      integer,
    p_not_compared_count  integer,
    p_drift_count         integer,
    p_summary             jsonb,
    p_artifact_sha256     text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_id uuid := gen_random_uuid();
BEGIN
    INSERT INTO learning.learning_parity_report (
        id, verdict, compared_count, not_compared_count, drift_count, summary, artifact_sha256, recorded_at)
    VALUES (v_id, p_verdict, p_compared_count, p_not_compared_count, p_drift_count, p_summary, p_artifact_sha256, now());
    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION learning.learning_reject_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION learning.learning_shadow_require_settled(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION learning.learning_shadow_open_cursor(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION learning.learning_shadow_claim_cursor(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION learning.learning_shadow_record_applied(
    text, uuid, bigint, uuid, text, text, text[], timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION learning.learning_shadow_record_hold(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION learning.learning_shadow_record_incident(
    text, uuid, text, bigint, uuid, text, text, text[], text) FROM PUBLIC;
REVOKE ALL ON FUNCTION learning.learning_shadow_record_consumer_incident(
    text, text, uuid, bigint, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION learning.learning_record_parity_report(text, integer, integer, integer, jsonb, text) FROM PUBLIC;

-- ===========================================================================================
-- 10. Privileges (§M28 / §M9.6 R3) — conditional on the role already existing (V016 pattern)
-- ===========================================================================================
-- kpss_learning_app (runtime / shadow consumer / parity reports):
--   * learning_evidence, glk_contributor, sr_merge_audit, sr_merge_contributor, learning_unmapped: SELECT + INSERT
--     (append-only: no UPDATE / DELETE grant, and the trigger rejects them even for the owner);
--   * the five mirrors, global_learner_knowledge, global_sr_state, preparation_progress,
--     preparation_concept_progress: SELECT + INSERT + UPDATE + DELETE (mirrors follow legacy edits and deletions);
--   * learning_backfill_run, learning_backfill_checkpoint: SELECT only (written by the backfill role);
--   * the five shadow tables: SELECT only — written through EXECUTE on the seven write paths above.
-- kpss_learning_backfill (import + per-user re-baseline, W7-E; never the shadow):
--   * learning_evidence, glk_contributor, sr_merge_audit, sr_merge_contributor, learning_unmapped: SELECT + INSERT
--     (append-only for this role too: a re-baseline appends retract / record revisions, T7);
--   * the five mirrors, global_learner_knowledge, global_sr_state, preparation_progress,
--     preparation_concept_progress: SELECT + INSERT + UPDATE + DELETE (the backfill upserts mirrors and rewrites a
--     changed derivation; rebaselineUser replaces the learner's mirrors and follows legacy deletions, C24);
--   * learning_backfill_run, learning_backfill_checkpoint: SELECT + INSERT + UPDATE (the checkpoint advances);
--   * NOTHING on the five shadow tables and no EXECUTE on any function: the learner cursor is opened and rebased
--     onto the newest completed checkpoint by the shadow consumer (runtime role, learning_shadow_open_cursor).
-- Neither role gets TRUNCATE, REFERENCES, TRIGGER, DDL, or any grant outside this schema.
DO $$
DECLARE
    append_only TEXT[] := ARRAY[
        'learning_evidence', 'glk_contributor', 'sr_merge_audit', 'sr_merge_contributor', 'learning_unmapped'];
    mutable_state TEXT[] := ARRAY[
        'legacy_study_session', 'legacy_wrong_answer', 'legacy_sr_item', 'legacy_sr_review', 'legacy_topic_progress',
        'global_learner_knowledge', 'global_sr_state', 'preparation_progress', 'preparation_concept_progress'];
    backfill_state TEXT[] := ARRAY['learning_backfill_run', 'learning_backfill_checkpoint'];
    shadow_state TEXT[] := ARRAY[
        'learning_parity_incident', 'learning_apply_cursor', 'learning_shadow_receipt', 'learning_parity_report',
        'learning_consumer_incident'];
    t TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_learning_app') THEN
        GRANT USAGE ON SCHEMA learning TO kpss_learning_app;
        FOREACH t IN ARRAY append_only LOOP
            EXECUTE format('GRANT SELECT, INSERT ON learning.%I TO kpss_learning_app', t);
        END LOOP;
        FOREACH t IN ARRAY mutable_state LOOP
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON learning.%I TO kpss_learning_app', t);
        END LOOP;
        FOREACH t IN ARRAY backfill_state || shadow_state LOOP
            EXECUTE format('GRANT SELECT ON learning.%I TO kpss_learning_app', t);
        END LOOP;
        GRANT EXECUTE ON FUNCTION
            learning.learning_shadow_open_cursor(text, uuid),
            learning.learning_shadow_claim_cursor(text, uuid),
            learning.learning_shadow_record_applied(text, uuid, bigint, uuid, text, text, text[], timestamptz),
            learning.learning_shadow_record_hold(text, uuid),
            learning.learning_shadow_record_incident(text, uuid, text, bigint, uuid, text, text, text[], text),
            learning.learning_shadow_record_consumer_incident(text, text, uuid, bigint, text, text, text),
            learning.learning_record_parity_report(text, integer, integer, integer, jsonb, text)
            TO kpss_learning_app;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_learning_backfill') THEN
        GRANT USAGE ON SCHEMA learning TO kpss_learning_backfill;
        FOREACH t IN ARRAY append_only LOOP
            EXECUTE format('GRANT SELECT, INSERT ON learning.%I TO kpss_learning_backfill', t);
        END LOOP;
        FOREACH t IN ARRAY mutable_state LOOP
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON learning.%I TO kpss_learning_backfill', t);
        END LOOP;
        FOREACH t IN ARRAY backfill_state LOOP
            EXECUTE format('GRANT SELECT, INSERT, UPDATE ON learning.%I TO kpss_learning_backfill', t);
        END LOOP;
    END IF;
END
$$;
