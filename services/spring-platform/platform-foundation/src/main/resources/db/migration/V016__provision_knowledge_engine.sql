-- KPSS-OS Spring platform — Knowledge Engine context provisioning
-- (MIGRATION_ROADMAP §M15, Wave 5 W5-A; WAVE5_KE_QB_PLAN §2.1 / §2.2 as corrected by
-- WAVE5_EXECUTION_BRIEF §1 C1 / C7 / C8 / C11 / C12 and decision T2).
--
-- FORWARD-ONLY. V001-V015 are NEVER edited (checksum / history stability). The Knowledge Engine
-- lands in its OWN logical schema, isolated from every other context (§M28 "one SCHEMA + one ROLE
-- per bounded context; no grant on other schemas").
--
-- What this schema holds (NON-AUTHORITATIVE in Wave 5 — Core stays the authoring authority):
--   * the AUTHORING GRAPH MIRROR: the 31 Core tables of src/db/schema/knowledge-engine/*, with the
--     SAME primary keys (ids are preserved, never re-keyed — concept_id is the stable identity
--     Curriculum and Learning key on), the same internal foreign keys, the same check constraints
--     (under the same names) and the same indexes. Core's native enum types are mirrored as
--     `text` + CHECK (decision T2), each check named <table>_<column>_enum_check;
--   * content_version — the immutable publication history (§M15.2);
--   * legacy_ke_artifact_map — the append-only Core artifact -> ContentVersion map (decision D1);
--   * knowledge_engine_role_grant — a read-only, multi-row mirror of Core's authoring role column;
--   * backfill_checkpoint — the restartable import cursor;
--   * platform_outbox — this context's OWN transactional outbox (V011 shape, 16384-byte cap).
--
-- STRICTER THAN CORE, ON PURPOSE (brief C8): Core enforces mutability by application convention
-- only. Here:
--   * the mirror columns carry NO defaults (no generated ids, no now(), no default scope or
--     resolution mode): an import or apply must carry every value Core recorded, and a missing
--     value fails closed instead of being invented;
--   * the version, history and evidence tables reject UPDATE / DELETE / TRUNCATE with a trigger,
--     even for the schema owner;
--   * UPDATE is granted per COLUMN and DELETE per TABLE only where a Core write path really does it
--     (the brief C7 scan of every .update( / .delete( / onConflictDoUpdate call in
--     src/repositories/knowledge-engine/drizzle/*.ts), never more.
--   * validation_result.seq is a plain NOT NULL UNIQUE bigint carried from Core (Core generates it
--     as an identity column; the mirror never mints its own ordering).
--
-- This migration adds NO business rows. Backfill and shadow apply are later slices.

CREATE SCHEMA IF NOT EXISTS knowledge_engine;

-- ===========================================================================================
-- 1. Authoring graph mirror (31 tables)
-- ===========================================================================================

-- ---- Concept registry ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.concept (
    id                UUID PRIMARY KEY,
    unit_owner_id     UUID NOT NULL,
    domain_owner_id   UUID NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL,
    updated_at        TIMESTAMPTZ NOT NULL,
    canonical_name    TEXT NOT NULL,
    short_definition  TEXT NOT NULL,
    subject           TEXT NOT NULL,
    lifecycle_status  TEXT NOT NULL,
    CONSTRAINT concept_canonical_name_subject_key UNIQUE (canonical_name, subject),
    CONSTRAINT concept_subject_enum_check
        CHECK (subject IN ('matematik', 'tarih', 'cografya', 'vatandaslik', 'turkce')),
    CONSTRAINT concept_lifecycle_status_enum_check
        CHECK (lifecycle_status IN ('draft', 'review', 'approved', 'published', 'deprecated', 'archived'))
);

CREATE TABLE IF NOT EXISTS knowledge_engine.concept_alias (
    concept_id  UUID NOT NULL,
    alias       TEXT NOT NULL,
    CONSTRAINT concept_alias_concept_id_alias_key UNIQUE (concept_id, alias),
    CONSTRAINT fk_ke_concept_alias_concept
        FOREIGN KEY (concept_id) REFERENCES knowledge_engine.concept (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_engine.concept_lifecycle_event (
    id          UUID PRIMARY KEY,
    concept_id  UUID NOT NULL,
    op          TEXT NOT NULL,
    payload     JSONB NOT NULL,
    actor       UUID NOT NULL,
    reason      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL,
    CONSTRAINT concept_lifecycle_event_op_enum_check
        CHECK (op IN ('rename', 'alias', 'merge', 'split', 'deprecate', 'redirect')),
    CONSTRAINT fk_ke_concept_lifecycle_event_concept
        FOREIGN KEY (concept_id) REFERENCES knowledge_engine.concept (id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS concept_lifecycle_event_concept_id_idx
    ON knowledge_engine.concept_lifecycle_event (concept_id);

CREATE TABLE IF NOT EXISTS knowledge_engine.concept_redirect (
    from_concept_id  UUID PRIMARY KEY,
    to_concept_id    UUID NOT NULL,
    CONSTRAINT fk_ke_concept_redirect_from
        FOREIGN KEY (from_concept_id) REFERENCES knowledge_engine.concept (id) ON DELETE RESTRICT,
    CONSTRAINT fk_ke_concept_redirect_to
        FOREIGN KEY (to_concept_id) REFERENCES knowledge_engine.concept (id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS knowledge_engine.glossary_entry (
    id               UUID PRIMARY KEY,
    surface_term     TEXT NOT NULL,
    concept_ref      UUID NOT NULL,
    role             TEXT NOT NULL,
    scope            TEXT NOT NULL,
    subject_context  TEXT NOT NULL,
    CONSTRAINT glossary_entry_surface_term_scope_subject_context_key UNIQUE (surface_term, scope, subject_context),
    CONSTRAINT glossary_entry_role_enum_check CHECK (role IN ('canonical', 'alias')),
    CONSTRAINT glossary_entry_subject_context_enum_check
        CHECK (subject_context IN ('matematik', 'tarih', 'cografya', 'vatandaslik', 'turkce')),
    CONSTRAINT fk_ke_glossary_entry_concept
        FOREIGN KEY (concept_ref) REFERENCES knowledge_engine.concept (id) ON DELETE RESTRICT
);

-- ---- Learning objective -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.learning_objective (
    id               UUID PRIMARY KEY,
    unit_owner_id    UUID NOT NULL,
    domain_owner_id  UUID NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    action_verb      TEXT NOT NULL,
    concept_id       UUID NOT NULL,
    condition        TEXT,
    criterion        TEXT NOT NULL,
    CONSTRAINT fk_ke_learning_objective_concept
        FOREIGN KEY (concept_id) REFERENCES knowledge_engine.concept (id) ON DELETE RESTRICT
);

-- ---- Facts --------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.fact_node (
    id                        UUID PRIMARY KEY,
    unit_owner_id             UUID NOT NULL,
    domain_owner_id           UUID NOT NULL,
    created_at                TIMESTAMPTZ NOT NULL,
    updated_at                TIMESTAMPTZ NOT NULL,
    concept_id                UUID NOT NULL,
    volatility_tier           TEXT NOT NULL,
    latest_published_version  TEXT,
    CONSTRAINT fact_node_latest_published_version_format_check
        CHECK (latest_published_version IS NULL OR latest_published_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT fact_node_volatility_tier_enum_check CHECK (volatility_tier IN ('stable', 'slow', 'fast')),
    CONSTRAINT fk_ke_fact_node_concept
        FOREIGN KEY (concept_id) REFERENCES knowledge_engine.concept (id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS fact_node_concept_id_idx ON knowledge_engine.fact_node (concept_id);
CREATE INDEX IF NOT EXISTS fact_node_volatility_tier_idx ON knowledge_engine.fact_node (volatility_tier);

CREATE TABLE IF NOT EXISTS knowledge_engine.fact_node_version (
    fact_node_id     UUID NOT NULL,
    version          TEXT NOT NULL,
    canonical_value  TEXT NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT fact_node_version_fact_node_id_version_key UNIQUE (fact_node_id, version),
    CONSTRAINT fact_node_version_version_format_check CHECK (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT fk_ke_fact_node_version_fact_node
        FOREIGN KEY (fact_node_id) REFERENCES knowledge_engine.fact_node (id) ON DELETE RESTRICT
);

-- ---- Blocks -------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.block (
    id                        UUID PRIMARY KEY,
    unit_owner_id             UUID NOT NULL,
    domain_owner_id           UUID NOT NULL,
    created_at                TIMESTAMPTZ NOT NULL,
    updated_at                TIMESTAMPTZ NOT NULL,
    type                      TEXT NOT NULL,
    plane                     TEXT NOT NULL,
    subject                   TEXT NOT NULL,
    status                    TEXT NOT NULL,
    scope                     TEXT NOT NULL,
    latest_published_version  TEXT,
    supports_ref              UUID,
    CONSTRAINT block_type_ratified_check CHECK (type IN (
        'definition', 'concept', 'explanation', 'rule', 'formula', 'comparison', 'example', 'timeline',
        'map_reference', 'procedure', 'assessment', 'summary', 'reference', 'table', 'diagram',
        'decision_tree', 'flow', 'visual_note', 'checklist', 'worked_example', 'strategy',
        'memory_technique', 'tip', 'quiz', 'question_type', 'prerequisite', 'warning', 'common_mistake')),
    CONSTRAINT block_latest_published_version_format_check
        CHECK (latest_published_version IS NULL OR latest_published_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT block_plane_enum_check CHECK (plane IN ('knowledge', 'meta_content')),
    CONSTRAINT block_subject_enum_check
        CHECK (subject IN ('matematik', 'tarih', 'cografya', 'vatandaslik', 'turkce')),
    CONSTRAINT block_status_enum_check
        CHECK (status IN ('draft', 'review', 'approved', 'published', 'deprecated', 'archived')),
    CONSTRAINT fk_ke_block_supports_ref
        FOREIGN KEY (supports_ref) REFERENCES knowledge_engine.block (id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS block_type_idx ON knowledge_engine.block (type);
CREATE INDEX IF NOT EXISTS block_status_idx ON knowledge_engine.block (status);
CREATE INDEX IF NOT EXISTS block_subject_status_idx ON knowledge_engine.block (subject, status);

CREATE TABLE IF NOT EXISTS knowledge_engine.block_version (
    block_id    UUID NOT NULL,
    version     TEXT NOT NULL,
    body        JSONB NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL,
    created_by  UUID,
    CONSTRAINT block_version_block_id_version_key UNIQUE (block_id, version),
    CONSTRAINT block_version_version_format_check CHECK (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT fk_ke_block_version_block
        FOREIGN KEY (block_id) REFERENCES knowledge_engine.block (id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS knowledge_engine.block_learning_objective (
    block_id               UUID NOT NULL,
    learning_objective_id  UUID NOT NULL,
    CONSTRAINT block_learning_objective_block_id_learning_objective_id_pk PRIMARY KEY (block_id, learning_objective_id),
    CONSTRAINT fk_ke_block_learning_objective_block
        FOREIGN KEY (block_id) REFERENCES knowledge_engine.block (id) ON DELETE CASCADE,
    CONSTRAINT fk_ke_block_learning_objective_objective
        FOREIGN KEY (learning_objective_id) REFERENCES knowledge_engine.learning_objective (id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS knowledge_engine.block_concept (
    block_id    UUID NOT NULL,
    concept_id  UUID NOT NULL,
    CONSTRAINT block_concept_block_id_concept_id_pk PRIMARY KEY (block_id, concept_id),
    CONSTRAINT fk_ke_block_concept_block
        FOREIGN KEY (block_id) REFERENCES knowledge_engine.block (id) ON DELETE CASCADE,
    CONSTRAINT fk_ke_block_concept_concept
        FOREIGN KEY (concept_id) REFERENCES knowledge_engine.concept (id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS block_concept_concept_id_idx ON knowledge_engine.block_concept (concept_id);

CREATE TABLE IF NOT EXISTS knowledge_engine.block_fact_ref (
    block_id         UUID NOT NULL,
    fact_node_id     UUID NOT NULL,
    resolution_mode  TEXT NOT NULL,
    CONSTRAINT block_fact_ref_block_id_fact_node_id_pk PRIMARY KEY (block_id, fact_node_id),
    CONSTRAINT block_fact_ref_resolution_mode_enum_check CHECK (resolution_mode IN ('pinned', 'tracking')),
    CONSTRAINT fk_ke_block_fact_ref_block
        FOREIGN KEY (block_id) REFERENCES knowledge_engine.block (id) ON DELETE CASCADE,
    CONSTRAINT fk_ke_block_fact_ref_fact_node
        FOREIGN KEY (fact_node_id) REFERENCES knowledge_engine.fact_node (id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS block_fact_ref_fact_node_id_idx ON knowledge_engine.block_fact_ref (fact_node_id);

-- ---- Pages --------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.page (
    id               UUID PRIMARY KEY,
    unit_owner_id    UUID NOT NULL,
    domain_owner_id  UUID NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    status           TEXT NOT NULL,
    scope            TEXT NOT NULL,
    CONSTRAINT page_status_enum_check
        CHECK (status IN ('draft', 'review', 'approved', 'published', 'deprecated', 'archived'))
);

CREATE TABLE IF NOT EXISTS knowledge_engine.page_learning_objective (
    page_id                UUID NOT NULL,
    learning_objective_id  UUID NOT NULL,
    CONSTRAINT page_learning_objective_page_id_learning_objective_id_pk PRIMARY KEY (page_id, learning_objective_id),
    CONSTRAINT fk_ke_page_learning_objective_page
        FOREIGN KEY (page_id) REFERENCES knowledge_engine.page (id) ON DELETE CASCADE,
    CONSTRAINT fk_ke_page_learning_objective_objective
        FOREIGN KEY (learning_objective_id) REFERENCES knowledge_engine.learning_objective (id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS knowledge_engine.page_block (
    page_id          UUID NOT NULL,
    block_id         UUID NOT NULL,
    block_version    TEXT NOT NULL,
    position         SMALLINT NOT NULL,
    resolution_mode  TEXT NOT NULL,
    CONSTRAINT page_block_page_id_position_pk PRIMARY KEY (page_id, position),
    CONSTRAINT page_block_block_version_format_check CHECK (block_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT page_block_position_check CHECK (position >= 0),
    CONSTRAINT page_block_resolution_mode_enum_check CHECK (resolution_mode IN ('pinned', 'tracking')),
    CONSTRAINT fk_ke_page_block_page
        FOREIGN KEY (page_id) REFERENCES knowledge_engine.page (id) ON DELETE CASCADE,
    CONSTRAINT fk_ke_page_block_block
        FOREIGN KEY (block_id) REFERENCES knowledge_engine.block (id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS knowledge_engine.quiz_assessment (
    quiz_block_id        UUID NOT NULL,
    assessment_block_id  UUID NOT NULL,
    position             SMALLINT NOT NULL,
    CONSTRAINT quiz_assessment_quiz_block_id_assessment_block_id_pk PRIMARY KEY (quiz_block_id, assessment_block_id),
    CONSTRAINT quiz_assessment_position_check CHECK (position >= 0),
    CONSTRAINT fk_ke_quiz_assessment_quiz
        FOREIGN KEY (quiz_block_id) REFERENCES knowledge_engine.block (id) ON DELETE CASCADE,
    CONSTRAINT fk_ke_quiz_assessment_assessment
        FOREIGN KEY (assessment_block_id) REFERENCES knowledge_engine.block (id) ON DELETE RESTRICT
);

-- ---- Other graph --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.derived_source (
    derived_block_id  UUID NOT NULL,
    source_block_id   UUID NOT NULL,
    CONSTRAINT derived_source_derived_block_id_source_block_id_pk PRIMARY KEY (derived_block_id, source_block_id),
    CONSTRAINT fk_ke_derived_source_derived
        FOREIGN KEY (derived_block_id) REFERENCES knowledge_engine.block (id) ON DELETE CASCADE,
    CONSTRAINT fk_ke_derived_source_source
        FOREIGN KEY (source_block_id) REFERENCES knowledge_engine.block (id) ON DELETE RESTRICT
);

-- from_id / to_id are polymorphic node references (fact_node / concept / block) — never FKs, as in Core.
CREATE TABLE IF NOT EXISTS knowledge_engine.edge (
    id             UUID PRIMARY KEY,
    from_id        UUID NOT NULL,
    to_id          UUID NOT NULL,
    edge_type      TEXT NOT NULL,
    taxonomy_tier  TEXT NOT NULL,
    CONSTRAINT edge_from_id_to_id_edge_type_key UNIQUE (from_id, to_id, edge_type),
    CONSTRAINT edge_type_ratified_check CHECK (edge_type IN (
        'requires', 'relatedTo', 'contradicts', 'elaborates', 'exampleOf', 'misconception', 'formulaOf')),
    CONSTRAINT edge_taxonomy_tier_enum_check CHECK (taxonomy_tier IN ('core', 'extended'))
);
CREATE INDEX IF NOT EXISTS edge_from_id_edge_type_idx ON knowledge_engine.edge (from_id, edge_type);
CREATE INDEX IF NOT EXISTS edge_to_id_edge_type_idx ON knowledge_engine.edge (to_id, edge_type);

-- ---- Review / validation ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.validation_rule (
    val_id       TEXT PRIMARY KEY,
    source_code  TEXT NOT NULL,
    level        TEXT NOT NULL,
    category     TEXT NOT NULL,
    overridable  BOOLEAN NOT NULL,
    CONSTRAINT validation_rule_val_id_format_check CHECK (val_id ~ '^VAL-[1-9][0-9]{3}$'),
    CONSTRAINT validation_rule_level_enum_check CHECK (level IN (
        'L1_SYNTAX', 'L2_STRUCTURE', 'L3_SEMANTIC', 'L4_REFERENCE', 'L5_GRAPH', 'L6_PEDAGOGICAL',
        'L7_EDITORIAL', 'L8_AI', 'L9_GOVERNANCE')),
    CONSTRAINT validation_rule_category_enum_check CHECK (category IN ('mandatory', 'warning', 'informational'))
);

-- entity_ref is polymorphic (never an FK), as in Core. seq: see the header note.
CREATE TABLE IF NOT EXISTS knowledge_engine.validation_result (
    id                UUID PRIMARY KEY,
    seq               BIGINT NOT NULL,
    entity_ref        TEXT NOT NULL,
    version           TEXT,
    overall           TEXT NOT NULL,
    violated_codes    TEXT[] NOT NULL,
    loci              TEXT[] NOT NULL,
    registry_version  TEXT NOT NULL,
    CONSTRAINT validation_result_seq_key UNIQUE (seq),
    CONSTRAINT validation_result_overall_enum_check CHECK (overall IN ('pass', 'warn', 'fail', 'not_evaluated'))
);

CREATE TABLE IF NOT EXISTS knowledge_engine.review_record (
    id               UUID PRIMARY KEY,
    content_ref      TEXT NOT NULL,
    content_version  TEXT NOT NULL,
    reviewer_id      UUID NOT NULL,
    outcome          TEXT NOT NULL,
    violated_codes   TEXT[] NOT NULL,
    rule_versions    TEXT NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT review_record_content_version_format_check CHECK (content_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT review_record_outcome_enum_check CHECK (outcome IN ('approve', 'rework', 'reject'))
);

-- ---- Governance ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.rfc (
    id           UUID PRIMARY KEY,
    stage        TEXT NOT NULL,
    proposed_by  UUID NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL,
    CONSTRAINT rfc_stage_enum_check CHECK (stage IN (
        'draft', 'review', 'consistency_check', 'decision', 'adr', 'apply_fan_out', 'release'))
);

CREATE TABLE IF NOT EXISTS knowledge_engine.adr (
    id          UUID PRIMARY KEY,
    rfc_id      UUID NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL,
    CONSTRAINT fk_ke_adr_rfc FOREIGN KEY (rfc_id) REFERENCES knowledge_engine.rfc (id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS knowledge_engine.exception_record (
    id           UUID PRIMARY KEY,
    rule         TEXT NOT NULL,
    scope        TEXT NOT NULL,
    reason       TEXT NOT NULL,
    approver_id  UUID NOT NULL,
    review_date  TIMESTAMPTZ NOT NULL,
    CONSTRAINT fk_ke_exception_record_rule
        FOREIGN KEY (rule) REFERENCES knowledge_engine.validation_rule (val_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS knowledge_engine.override_record (
    id           UUID PRIMARY KEY,
    rule         TEXT NOT NULL,
    scope        TEXT NOT NULL,
    reason       TEXT NOT NULL,
    approver_id  UUID NOT NULL,
    review_date  TIMESTAMPTZ NOT NULL,
    CONSTRAINT fk_ke_override_record_rule
        FOREIGN KEY (rule) REFERENCES knowledge_engine.validation_rule (val_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS knowledge_engine.audit_log (
    id          UUID PRIMARY KEY,
    rule_ref    TEXT NOT NULL,
    actor_id    UUID NOT NULL,
    action      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL,
    CONSTRAINT fk_ke_audit_log_rule
        FOREIGN KEY (rule_ref) REFERENCES knowledge_engine.validation_rule (val_id) ON DELETE RESTRICT
);

-- actor_role mirrors Core's authoring role enum (Governance §4, roles.ts ROLE_VALUES) as text + CHECK.
CREATE TABLE IF NOT EXISTS knowledge_engine.governance_event (
    id             UUID PRIMARY KEY,
    event_type     TEXT NOT NULL,
    entity_ref     TEXT NOT NULL,
    actor_user_id  UUID NOT NULL,
    actor_role     TEXT NOT NULL,
    payload        JSONB NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL,
    CONSTRAINT governance_event_actor_role_enum_check CHECK (actor_role IN (
        'author', 'ai_agent', 'reviewer', 'unit_owner', 'domain_owner', 'knowledge_architect',
        'document_owner', 'release_manager', 'auditor', 'governance_board'))
);

-- ---- Operational (recomputed in Spring later; excluded from parity) ------------------------
CREATE TABLE IF NOT EXISTS knowledge_engine.stale_dependency_queue (
    id                UUID PRIMARY KEY,
    ref_source        TEXT NOT NULL,
    target            TEXT NOT NULL,
    pinned_version    TEXT NOT NULL,
    latest_version    TEXT NOT NULL,
    change_magnitude  TEXT NOT NULL,
    owner_id          UUID NOT NULL,
    sla_state         TEXT NOT NULL,
    CONSTRAINT stale_dependency_queue_pinned_version_format_check CHECK (pinned_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT stale_dependency_queue_latest_version_format_check CHECK (latest_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT stale_dependency_queue_change_magnitude_enum_check CHECK (change_magnitude IN ('major', 'minor', 'patch'))
);
CREATE INDEX IF NOT EXISTS stale_dependency_queue_magnitude_owner_idx
    ON knowledge_engine.stale_dependency_queue (change_magnitude, owner_id);

CREATE TABLE IF NOT EXISTS knowledge_engine.duplicate_check (
    id       UUID PRIMARY KEY,
    outcome  TEXT NOT NULL,
    CONSTRAINT duplicate_check_outcome_enum_check
        CHECK (outcome IN ('none', 'exact', 'semantic_soft_gate', 'concept_alias'))
);

CREATE TABLE IF NOT EXISTS knowledge_engine.content_health_metric (
    id                UUID PRIMARY KEY,
    orphan_count      INTEGER NOT NULL,
    ownerless_count   INTEGER NOT NULL,
    stale_count       INTEGER NOT NULL,
    broken_ref_count  INTEGER NOT NULL,
    measured_at       TIMESTAMPTZ NOT NULL
);

-- ===========================================================================================
-- 2. Spring-owned tables
-- ===========================================================================================

-- Immutable ContentVersion (§M15.2). id = UUID.nameUUIDFromBytes(
-- "kpss-os:knowledge-engine:v1:content-version:<kind>:<artifactId>:<publishSequence>") — minted by the
-- application, never by the database. body is the shared-contract publication output; content_hash
-- is its lowercase sha256 hex. A baseline is always sequence 1 at migration time (Core stores no
-- publish time — nothing is fabricated); a shadow publish carries the Core fact's commit time.
CREATE TABLE IF NOT EXISTS knowledge_engine.content_version (
    id                   UUID PRIMARY KEY,
    artifact_kind        TEXT NOT NULL,
    artifact_id          UUID NOT NULL,
    publish_sequence     INTEGER NOT NULL,
    legacy_semver        TEXT,
    body                 JSONB NOT NULL,
    content_hash         TEXT NOT NULL,
    origin               TEXT NOT NULL,
    published_at         TIMESTAMPTZ NOT NULL,
    published_at_source  TEXT NOT NULL,
    CONSTRAINT uq_content_version_sequence UNIQUE (artifact_kind, artifact_id, publish_sequence),
    -- reference target for the artifact-consistent composite FK from legacy_ke_artifact_map
    CONSTRAINT uq_content_version_id_artifact UNIQUE (id, artifact_kind, artifact_id),
    CONSTRAINT chk_content_version_artifact_kind CHECK (artifact_kind IN ('concept', 'fact_node', 'block', 'page')),
    CONSTRAINT chk_content_version_publish_sequence CHECK (publish_sequence >= 1),
    CONSTRAINT chk_content_version_legacy_semver
        CHECK (legacy_semver IS NULL OR legacy_semver ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT chk_content_version_content_hash CHECK (content_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_content_version_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LEGACY_SHADOW')),
    CONSTRAINT chk_content_version_published_at_source
        CHECK (published_at_source IN ('LEGACY_FACT', 'MIGRATION_TIME')),
    CONSTRAINT chk_content_version_provenance CHECK (
        (origin = 'MIGRATION_BASELINE' AND published_at_source = 'MIGRATION_TIME' AND publish_sequence = 1)
        OR (origin = 'LEGACY_SHADOW' AND published_at_source = 'LEGACY_FACT'))
);

-- Append-only Core artifact map (decision D1). legacy_ref is the Core entity ref
-- (`block:<uuid>@<semver>` style). Exactly one row per observed state; never renamed in place.
--   CONTENT_VERSION    — the observed published state has its ContentVersion;
--   NO_CONTENT_VERSION — a deprecated / archived artifact (no history is presumed), with the reason;
--   UNPUBLISHED        — a draft / review / approved artifact (no ContentVersion yet).
CREATE TABLE IF NOT EXISTS knowledge_engine.legacy_ke_artifact_map (
    legacy_ref          TEXT PRIMARY KEY,
    artifact_kind       TEXT NOT NULL,
    artifact_id         UUID NOT NULL,
    legacy_semver       TEXT,
    legacy_status       TEXT NOT NULL,
    content_version_id  UUID,
    disposition         TEXT NOT NULL,
    reason              TEXT,
    recorded_at         TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_legacy_ke_artifact_map_ref CHECK (char_length(legacy_ref) > 0),
    CONSTRAINT chk_legacy_ke_artifact_map_kind CHECK (artifact_kind IN ('concept', 'fact_node', 'block', 'page')),
    CONSTRAINT chk_legacy_ke_artifact_map_semver
        CHECK (legacy_semver IS NULL OR legacy_semver ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    CONSTRAINT chk_legacy_ke_artifact_map_status
        CHECK (legacy_status IN ('draft', 'review', 'approved', 'published', 'deprecated', 'archived')),
    CONSTRAINT chk_legacy_ke_artifact_map_disposition
        CHECK (disposition IN ('CONTENT_VERSION', 'NO_CONTENT_VERSION', 'UNPUBLISHED')),
    CONSTRAINT chk_legacy_ke_artifact_map_link
        CHECK ((disposition = 'CONTENT_VERSION') = (content_version_id IS NOT NULL)),
    CONSTRAINT chk_legacy_ke_artifact_map_reason
        CHECK (disposition <> 'NO_CONTENT_VERSION' OR (reason IS NOT NULL AND char_length(reason) > 0)),
    CONSTRAINT fk_legacy_ke_artifact_map_content_version
        FOREIGN KEY (content_version_id, artifact_kind, artifact_id)
        REFERENCES knowledge_engine.content_version (id, artifact_kind, artifact_id)
);
CREATE INDEX IF NOT EXISTS idx_legacy_ke_artifact_map_artifact
    ON knowledge_engine.legacy_ke_artifact_map (artifact_kind, artifact_id);

-- Read-only, multi-row mirror of Core's authoring role assignment (Governance §4 allows several
-- roles). Authority stays in Core; the mirror is append-only.
CREATE TABLE IF NOT EXISTS knowledge_engine.knowledge_engine_role_grant (
    user_id      UUID NOT NULL,
    role         TEXT NOT NULL,
    source       TEXT NOT NULL,
    recorded_at  TIMESTAMPTZ NOT NULL,
    CONSTRAINT knowledge_engine_role_grant_pk PRIMARY KEY (user_id, role, source, recorded_at),
    CONSTRAINT chk_knowledge_engine_role_grant_role CHECK (role IN (
        'author', 'ai_agent', 'reviewer', 'unit_owner', 'domain_owner', 'knowledge_architect',
        'document_owner', 'release_manager', 'auditor', 'governance_board')),
    CONSTRAINT chk_knowledge_engine_role_grant_source CHECK (char_length(source) > 0)
);

-- Restartable backfill cursor: one row per run key, advanced in the SAME transaction as the page
-- it covers. watermark = the Core snapshot sequence W the run imports at.
CREATE TABLE IF NOT EXISTS knowledge_engine.backfill_checkpoint (
    run_key          TEXT PRIMARY KEY,
    watermark        BIGINT NOT NULL,
    last_table       TEXT,
    last_key         TEXT,
    processed_count  BIGINT NOT NULL DEFAULT 0,
    status           TEXT NOT NULL,
    started_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    completed_at     TIMESTAMPTZ,
    CONSTRAINT chk_backfill_checkpoint_run_key CHECK (char_length(run_key) > 0),
    CONSTRAINT chk_backfill_checkpoint_watermark CHECK (watermark >= 0),
    CONSTRAINT chk_backfill_checkpoint_processed CHECK (processed_count >= 0),
    CONSTRAINT chk_backfill_checkpoint_status CHECK (status IN ('in_progress', 'completed')),
    CONSTRAINT chk_backfill_checkpoint_completed CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

-- Transactional outbox — this context's OWN table (§M28), identical to the foundation shape so the
-- existing OutboxStore / OutboxRelay classes work UNCHANGED against this schema-pinned instance.
-- The 16384-byte envelope cap stands (brief C12): a content_version.published event carries
-- identity, contentHash, kind, sequence and timestamps only — never the body.
CREATE TABLE IF NOT EXISTS knowledge_engine.platform_outbox (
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
    CONSTRAINT chk_knowledge_engine_outbox_attempt_count CHECK (attempt_count >= 0),
    CONSTRAINT chk_knowledge_engine_outbox_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500),
    CONSTRAINT chk_knowledge_engine_outbox_envelope_size CHECK (pg_column_size(envelope) <= 16384)
);

CREATE INDEX IF NOT EXISTS idx_knowledge_engine_outbox_unprocessed
    ON knowledge_engine.platform_outbox (created_at, event_id)
    WHERE processed_at IS NULL;

-- ===========================================================================================
-- 3. Append-only enforcement — ONLY true version, history and evidence tables (brief C7)
-- ===========================================================================================
CREATE OR REPLACE FUNCTION knowledge_engine.reject_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'knowledge_engine.% is append-only: % is rejected (MIGRATION_ROADMAP M15.2)', TG_TABLE_NAME, TG_OP;
END;
$$;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'fact_node_version', 'block_version', 'concept_lifecycle_event', 'review_record',
        'validation_result', 'audit_log', 'governance_event', 'adr', 'exception_record',
        'override_record', 'content_version', 'legacy_ke_artifact_map', 'knowledge_engine_role_grant']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON knowledge_engine.%I', 'trg_' || t || '_append_only', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON knowledge_engine.%I'
                || ' FOR EACH ROW EXECUTE FUNCTION knowledge_engine.reject_mutation()',
            'trg_' || t || '_append_only', t);
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON knowledge_engine.%I', 'trg_' || t || '_no_truncate', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON knowledge_engine.%I'
                || ' FOR EACH STATEMENT EXECUTE FUNCTION knowledge_engine.reject_mutation()',
            'trg_' || t || '_no_truncate', t);
    END LOOP;
END
$$;

-- ===========================================================================================
-- 4. Privileges (§M28 / §M9.6 R3) — conditional on the role already existing, as in V009-V011
-- ===========================================================================================
-- kpss_knowledge_engine_app (runtime / later shadow consumer):
--   * every mirror table: SELECT + INSERT;
--   * column-scoped UPDATE exactly where a Core write path updates (brief C7 scan):
--       concept (canonical_name, lifecycle_status, unit_owner_id, domain_owner_id, updated_at)
--       concept_redirect (to_concept_id)                       -- upsertRedirect
--       fact_node (concept_id, latest_published_version, unit_owner_id, domain_owner_id, updated_at)
--       block (status, latest_published_version, unit_owner_id, domain_owner_id, updated_at)
--       block_concept (concept_id)                             -- concept merge repoint
--       edge (from_id, to_id)                                  -- concept merge repoint
--       glossary_entry (concept_ref)                           -- concept merge repoint
--       learning_objective (concept_id, unit_owner_id, domain_owner_id, updated_at)
--       page (status, unit_owner_id, domain_owner_id, updated_at)
--       rfc (stage)
--   * table DELETE only on block_concept, edge (merge collisions) and stale_dependency_queue;
--   * content_version, legacy_ke_artifact_map: SELECT + INSERT (append-only);
--   * knowledge_engine_role_grant, backfill_checkpoint: SELECT only (written by the backfill role);
--   * platform_outbox: SELECT + INSERT + UPDATE (relay marks); never DELETE.
-- kpss_knowledge_engine_backfill (import only):
--   * every mirror table, content_version, legacy_ke_artifact_map, knowledge_engine_role_grant:
--     SELECT + INSERT, never UPDATE / DELETE (a conflicting row is reported, never rewritten);
--   * backfill_checkpoint: SELECT + INSERT + UPDATE (the cursor advances);
--   * platform_outbox: INSERT only (the publication event rides the import transaction; the
--     runtime relay drains it).
-- Neither role gets TRUNCATE, DDL, or any grant outside this schema.
DO $$
DECLARE
    mirror TEXT[] := ARRAY[
        'concept', 'concept_alias', 'concept_lifecycle_event', 'concept_redirect', 'glossary_entry',
        'learning_objective', 'fact_node', 'fact_node_version', 'block', 'block_version',
        'block_learning_objective', 'block_concept', 'block_fact_ref', 'page', 'page_learning_objective',
        'page_block', 'quiz_assessment', 'derived_source', 'edge', 'validation_rule', 'validation_result',
        'review_record', 'rfc', 'adr', 'exception_record', 'override_record', 'audit_log',
        'governance_event', 'stale_dependency_queue', 'duplicate_check', 'content_health_metric'];
    t TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_knowledge_engine_app') THEN
        GRANT USAGE ON SCHEMA knowledge_engine TO kpss_knowledge_engine_app;
        FOREACH t IN ARRAY mirror LOOP
            EXECUTE format('GRANT SELECT, INSERT ON knowledge_engine.%I TO kpss_knowledge_engine_app', t);
        END LOOP;
        GRANT UPDATE (canonical_name, lifecycle_status, unit_owner_id, domain_owner_id, updated_at)
            ON knowledge_engine.concept TO kpss_knowledge_engine_app;
        GRANT UPDATE (to_concept_id) ON knowledge_engine.concept_redirect TO kpss_knowledge_engine_app;
        GRANT UPDATE (concept_id, latest_published_version, unit_owner_id, domain_owner_id, updated_at)
            ON knowledge_engine.fact_node TO kpss_knowledge_engine_app;
        GRANT UPDATE (status, latest_published_version, unit_owner_id, domain_owner_id, updated_at)
            ON knowledge_engine.block TO kpss_knowledge_engine_app;
        GRANT UPDATE (concept_id) ON knowledge_engine.block_concept TO kpss_knowledge_engine_app;
        GRANT UPDATE (from_id, to_id) ON knowledge_engine.edge TO kpss_knowledge_engine_app;
        GRANT UPDATE (concept_ref) ON knowledge_engine.glossary_entry TO kpss_knowledge_engine_app;
        GRANT UPDATE (concept_id, unit_owner_id, domain_owner_id, updated_at)
            ON knowledge_engine.learning_objective TO kpss_knowledge_engine_app;
        GRANT UPDATE (status, unit_owner_id, domain_owner_id, updated_at)
            ON knowledge_engine.page TO kpss_knowledge_engine_app;
        GRANT UPDATE (stage) ON knowledge_engine.rfc TO kpss_knowledge_engine_app;
        GRANT DELETE ON knowledge_engine.block_concept TO kpss_knowledge_engine_app;
        GRANT DELETE ON knowledge_engine.edge TO kpss_knowledge_engine_app;
        GRANT DELETE ON knowledge_engine.stale_dependency_queue TO kpss_knowledge_engine_app;
        GRANT SELECT, INSERT ON knowledge_engine.content_version TO kpss_knowledge_engine_app;
        GRANT SELECT, INSERT ON knowledge_engine.legacy_ke_artifact_map TO kpss_knowledge_engine_app;
        GRANT SELECT ON knowledge_engine.knowledge_engine_role_grant TO kpss_knowledge_engine_app;
        GRANT SELECT ON knowledge_engine.backfill_checkpoint TO kpss_knowledge_engine_app;
        GRANT SELECT, INSERT, UPDATE ON knowledge_engine.platform_outbox TO kpss_knowledge_engine_app;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_knowledge_engine_backfill') THEN
        GRANT USAGE ON SCHEMA knowledge_engine TO kpss_knowledge_engine_backfill;
        FOREACH t IN ARRAY mirror LOOP
            EXECUTE format('GRANT SELECT, INSERT ON knowledge_engine.%I TO kpss_knowledge_engine_backfill', t);
        END LOOP;
        GRANT SELECT, INSERT ON knowledge_engine.content_version TO kpss_knowledge_engine_backfill;
        GRANT SELECT, INSERT ON knowledge_engine.legacy_ke_artifact_map TO kpss_knowledge_engine_backfill;
        GRANT SELECT, INSERT ON knowledge_engine.knowledge_engine_role_grant TO kpss_knowledge_engine_backfill;
        GRANT SELECT, INSERT, UPDATE ON knowledge_engine.backfill_checkpoint TO kpss_knowledge_engine_backfill;
        GRANT INSERT ON knowledge_engine.platform_outbox TO kpss_knowledge_engine_backfill;
    END IF;
END
$$;
