-- KPSS-OS Spring platform — Question Bank context provisioning
-- (MIGRATION_ROADMAP §M15.3 / FTA16, Wave 5 W5-K; WAVE5_KE_QB_PLAN §2.4 as corrected by
-- WAVE5_EXECUTION_BRIEF §1 C1 / C14 / C15 and decisions D4 / T6 / T7 / T9).
--
-- FORWARD-ONLY. V001-V016 are NEVER edited (checksum / history stability). The Question Bank lands
-- in its OWN logical schema, isolated from every other context (§M28 "one SCHEMA + one ROLE per
-- bounded context; no grant on other schemas"). It is a GREENFIELD context: there is no Core
-- question table to mirror, so nothing here is a copy of a legacy shape.
--
-- What this schema holds:
--   * question                — the authoring header: subject, lifecycle status (Knowledge Engine
--                               vocabulary + the review outcome `rejected`), origin, author and the
--                               unit / domain owner ids (plan §2.4). The ONLY mutable table: the
--                               status moves by compare-and-set (column-scoped UPDATE); the owner ids
--                               are fixed at INSERT (an ownership transfer is a later, GRANT-only
--                               forward migration);
--   * question_draft_revision — append-only draft bodies (stem, options, answer key, rubric,
--                               rationale, difficulty, concept ids), one row per revision;
--   * question_review         — append-only review outcomes; four-eyes is enforced by the DATABASE:
--                               the review carries the revision's author through a composite FK and a
--                               CHECK rejects reviewer = author;
--   * question_version        — the immutable published version: learner-safe fields only (stem,
--                               options, difficulty, concept ids, released rationale, content hash);
--   * question_version_secret — the immutable answer key / rubric / unreleased (post-answer)
--                               rationale, in its OWN table so learner-safe code has no read path to
--                               it (decision T6: the runtime role may INSERT it but never SELECT it);
--   * question_exam_mapping   — immutable, ID-only (question_version_id, exam_version_id,
--                               curriculum_subject_id) — brief C14: there is no "section key"; the
--                               subject is validated against ExamVersion.sections[] by the application;
--   * question_bank_role_grant — this context's OWN authoring role log (decision D4: no reuse of the
--                               Knowledge Engine grants), append-only GRANT / REVOKE events. The
--                               runtime role only READS it (as in V016): no runtime path can grant
--                               itself or anyone an authoring role;
--   * legacy_item_map         — append-only legacy item -> QuestionVersion map for the W5-N baseline;
--   * platform_outbox         — this context's OWN transactional outbox (V011 shape, 16384-byte cap).
--
-- DATABASE-ENFORCED DECISIONS:
--   * T6  — the secret table is readable ONLY by kpss_question_bank_secure (SELECT on that one table
--           and nothing else); the runtime role kpss_question_bank_app holds INSERT but no SELECT;
--   * T7  — a version's released_rationale may be set only when its release policy is ALWAYS;
--           post-answer feedback lives in question_version_secret.unreleased_rationale;
--   * T9  — concept_ids may be empty only for origin = MIGRATION_BASELINE;
--   * a MIGRATION_BASELINE version is always publish_sequence 1, has no source revision and no
--     publisher; an AUTHORED version always names its source revision and its publisher; a
--     version's origin is ALWAYS its question's origin (composite FK), so the T9 / provenance
--     exemptions cannot be claimed for an AUTHORED question;
--   * publish sequences are gapless: sequence n > 1 references sequence n - 1 of the same question
--     (self-referencing composite FK), and (question_id, publish_sequence) is unique;
--   * a version's options are an array of 2-11 objects with EXACTLY the keys id (a UUID string,
--     unique within the list) and text (non-empty) — no correctness marker can be stored there;
--   * every version / history / evidence table rejects UPDATE / DELETE / TRUNCATE with a trigger,
--     even for the schema owner;
--   * NO cross-context foreign key of any kind: concept ids, exam version ids and curriculum subject
--     ids are plain UUIDs validated through published queries only (§D1).
--
-- No column carries a business default (no generated id, no now()): the application supplies every
-- id and every clock value, so a missing value fails closed instead of being invented. The outbox
-- keeps the shared shape (and its defaults) so the existing OutboxStore / OutboxRelay work unchanged.
--
-- This migration adds NO business rows. Authoring (W5-L), derived artifacts (W5-M) and the baseline
-- import (W5-N) are later slices.

CREATE SCHEMA IF NOT EXISTS question_bank;

-- ===========================================================================================
-- 1. Authoring
-- ===========================================================================================

-- The authoring header. status uses the Knowledge Engine content vocabulary (Content Spec §17.1)
-- plus `rejected`, the terminal outcome of a `reject` review (the KE review service's own
-- outcome -> status mapping). A baseline question is published at import and has no author and no
-- owner; an AUTHORED question always names its author and BOTH owners (unit owner / domain owner,
-- mirroring the Knowledge Engine's unit_owner_id / domain_owner_id; plain user UUIDs, never FKs).
-- The (id, origin) unique key is the reference target that pins every version to its question's
-- origin.
CREATE TABLE IF NOT EXISTS question_bank.question (
    id               UUID PRIMARY KEY,
    subject          TEXT NOT NULL,
    status           TEXT NOT NULL,
    origin           TEXT NOT NULL,
    created_by       UUID,
    unit_owner_id    UUID,
    domain_owner_id  UUID,
    created_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_question_id_origin UNIQUE (id, origin),
    CONSTRAINT chk_question_subject
        CHECK (subject IN ('matematik', 'tarih', 'cografya', 'vatandaslik', 'turkce')),
    CONSTRAINT chk_question_status
        CHECK (status IN ('draft', 'review', 'approved', 'published', 'rejected', 'deprecated', 'archived')),
    CONSTRAINT chk_question_origin CHECK (origin IN ('AUTHORED', 'MIGRATION_BASELINE')),
    CONSTRAINT chk_question_author CHECK (origin = 'MIGRATION_BASELINE' OR created_by IS NOT NULL),
    CONSTRAINT chk_question_owners CHECK (
        (unit_owner_id IS NULL) = (domain_owner_id IS NULL)
        AND (origin = 'MIGRATION_BASELINE' OR unit_owner_id IS NOT NULL)),
    CONSTRAINT chk_question_clock CHECK (updated_at >= created_at)
);

CREATE INDEX IF NOT EXISTS idx_question_subject_status ON question_bank.question (subject, status);

-- Append-only draft revisions. body is the full authoring draft (it MAY hold the answer key: this is
-- the authoring plane, never served to a learner). The extra unique key is the reference target of
-- the four-eyes composite FK from question_review.
CREATE TABLE IF NOT EXISTS question_bank.question_draft_revision (
    question_id  UUID NOT NULL REFERENCES question_bank.question (id),
    revision     INTEGER NOT NULL,
    body         JSONB NOT NULL,
    created_by   UUID NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL,
    CONSTRAINT question_draft_revision_pk PRIMARY KEY (question_id, revision),
    CONSTRAINT uq_question_draft_revision_author UNIQUE (question_id, revision, created_by),
    CONSTRAINT chk_question_draft_revision_revision CHECK (revision >= 1),
    CONSTRAINT chk_question_draft_revision_body CHECK (jsonb_typeof(body) = 'object'),
    CONSTRAINT chk_question_draft_revision_body_size CHECK (pg_column_size(body) <= 65536)
);

-- Append-only review outcomes (KE review vocabulary approve / rework / reject). revision_author_id
-- is the reviewed revision's created_by, pinned by the composite FK, so the four-eyes CHECK is a
-- database fact rather than an application convention.
CREATE TABLE IF NOT EXISTS question_bank.question_review (
    id                  UUID PRIMARY KEY,
    question_id         UUID NOT NULL,
    revision            INTEGER NOT NULL,
    revision_author_id  UUID NOT NULL,
    reviewer_id         UUID NOT NULL,
    outcome             TEXT NOT NULL,
    note                TEXT,
    created_at          TIMESTAMPTZ NOT NULL,
    CONSTRAINT fk_question_review_revision
        FOREIGN KEY (question_id, revision, revision_author_id)
        REFERENCES question_bank.question_draft_revision (question_id, revision, created_by),
    CONSTRAINT chk_question_review_outcome CHECK (outcome IN ('approve', 'rework', 'reject')),
    CONSTRAINT chk_question_review_four_eyes CHECK (reviewer_id <> revision_author_id),
    CONSTRAINT chk_question_review_note_len CHECK (note IS NULL OR char_length(note) <= 4000)
);

CREATE INDEX IF NOT EXISTS idx_question_review_revision ON question_bank.question_review (question_id, revision);

-- ===========================================================================================
-- 2. Publication
-- ===========================================================================================

-- The learner option list shape (used by chk_question_version_options): a JSON array of 2-11
-- objects, each with EXACTLY the keys id (a lowercase UUID string, unique within the list) and text
-- (a non-empty string). Anything else — a correctness flag, a rationale, a nested key — is refused, so
-- the answer key can only ever live in question_version_secret. CASE (not AND / OR) everywhere: the
-- json accessors raise on the wrong type and boolean operators do not promise evaluation order.
CREATE OR REPLACE FUNCTION question_bank.is_learner_option_list(options JSONB)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
    SELECT CASE
        WHEN jsonb_typeof(options) IS DISTINCT FROM 'array' THEN false
        WHEN jsonb_array_length(options) NOT BETWEEN 2 AND 11 THEN false
        WHEN EXISTS (
            SELECT 1 FROM jsonb_array_elements(options) AS o (element)
            WHERE CASE
                WHEN jsonb_typeof(o.element) IS DISTINCT FROM 'object' THEN true
                WHEN (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(o.element) AS key (k))
                    IS DISTINCT FROM ARRAY['id', 'text']::TEXT[] THEN true
                WHEN jsonb_typeof(o.element -> 'id') IS DISTINCT FROM 'string' THEN true
                WHEN jsonb_typeof(o.element -> 'text') IS DISTINCT FROM 'string' THEN true
                WHEN (o.element ->> 'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN true
                WHEN char_length(o.element ->> 'text') = 0 THEN true
                ELSE false
            END) THEN false
        ELSE (SELECT count(DISTINCT d.element ->> 'id') FROM jsonb_array_elements(options) AS d (element))
            = jsonb_array_length(options)
    END
$$;

-- The immutable published version. id = UUID.nameUUIDFromBytes(
-- "kpss-os:question-bank:v1:question-version:<question_id>:<publish_sequence>") and each option id =
-- UUID.nameUUIDFromBytes("kpss-os:question-bank:v1:question-option:<version_id>:<position>") — minted
-- by the application (QuestionBankIdentity), never by the database, and never derived from
-- correctness. options is the ordered array of {id, text}; it carries NO correctness marker (the key
-- is in question_version_secret; the shape is enforced by is_learner_option_list). Option positions
-- are 0-based. The (question_id, publish_sequence) unique key plus the self-referencing
-- previous_publish_sequence FK make publishing gapless (sequence n needs n - 1 of the same question);
-- the (id, question_id) unique key is the reference target of the legacy map; the (question_id,
-- origin) FK pins a version's origin to its question's origin.
CREATE TABLE IF NOT EXISTS question_bank.question_version (
    id                        UUID PRIMARY KEY,
    question_id               UUID NOT NULL,
    publish_sequence          INTEGER NOT NULL,
    previous_publish_sequence INTEGER GENERATED ALWAYS AS
                                  (CASE WHEN publish_sequence > 1 THEN publish_sequence - 1 END) STORED,
    origin                    TEXT NOT NULL,
    source_revision           INTEGER,
    stem                      TEXT NOT NULL,
    options                   JSONB NOT NULL,
    difficulty                TEXT,
    concept_ids               UUID[] NOT NULL,
    rationale_release_policy  TEXT NOT NULL,
    released_rationale        TEXT,
    content_hash              TEXT NOT NULL,
    published_at              TIMESTAMPTZ NOT NULL,
    published_by              UUID,
    CONSTRAINT uq_question_version_sequence UNIQUE (question_id, publish_sequence),
    CONSTRAINT uq_question_version_id_question UNIQUE (id, question_id),
    CONSTRAINT fk_question_version_question
        FOREIGN KEY (question_id, origin)
        REFERENCES question_bank.question (id, origin),
    CONSTRAINT fk_question_version_previous_sequence
        FOREIGN KEY (question_id, previous_publish_sequence)
        REFERENCES question_bank.question_version (question_id, publish_sequence),
    CONSTRAINT fk_question_version_source_revision
        FOREIGN KEY (question_id, source_revision)
        REFERENCES question_bank.question_draft_revision (question_id, revision),
    CONSTRAINT chk_question_version_publish_sequence CHECK (publish_sequence >= 1),
    CONSTRAINT chk_question_version_origin CHECK (origin IN ('AUTHORED', 'MIGRATION_BASELINE')),
    CONSTRAINT chk_question_version_provenance CHECK (
        (origin = 'MIGRATION_BASELINE' AND publish_sequence = 1 AND source_revision IS NULL AND published_by IS NULL)
        OR (origin = 'AUTHORED' AND source_revision IS NOT NULL AND published_by IS NOT NULL)),
    CONSTRAINT chk_question_version_stem CHECK (char_length(stem) > 0),
    CONSTRAINT chk_question_version_options CHECK (question_bank.is_learner_option_list(options)),
    CONSTRAINT chk_question_version_difficulty CHECK (difficulty IS NULL OR difficulty IN ('kolay', 'orta', 'zor')),
    -- T9: an empty concept list is legal only for the migration baseline
    CONSTRAINT chk_question_version_concepts CHECK (origin = 'MIGRATION_BASELINE' OR cardinality(concept_ids) > 0),
    -- a flat list without NULLs (CASE: array_position raises on a multi-dimensional array)
    CONSTRAINT chk_question_version_concepts_shape CHECK (
        CASE
            WHEN array_ndims(concept_ids) IS NULL THEN true
            WHEN array_ndims(concept_ids) = 1 THEN array_position(concept_ids, NULL) IS NULL
            ELSE false
        END),
    CONSTRAINT chk_question_version_release_policy
        CHECK (rationale_release_policy IN ('ALWAYS', 'AFTER_ANSWER', 'NEVER')),
    -- T7: only an ALWAYS policy releases a rationale with the question itself
    CONSTRAINT chk_question_version_released_rationale
        CHECK (released_rationale IS NULL OR rationale_release_policy = 'ALWAYS'),
    CONSTRAINT chk_question_version_content_hash CHECK (content_hash ~ '^[0-9a-f]{64}$')
);

-- The immutable answer key, rubric and unreleased (post-answer) rationale of one version (T6 / T7).
-- Readable ONLY by kpss_question_bank_secure; the runtime role writes it in the publish transaction
-- but can never read it back.
CREATE TABLE IF NOT EXISTS question_bank.question_version_secret (
    question_version_id   UUID PRIMARY KEY REFERENCES question_bank.question_version (id),
    answer_key            JSONB NOT NULL,
    rubric                JSONB,
    unreleased_rationale  TEXT,
    created_at            TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_question_version_secret_answer_key CHECK (jsonb_typeof(answer_key) = 'object'),
    CONSTRAINT chk_question_version_secret_rubric CHECK (rubric IS NULL OR jsonb_typeof(rubric) = 'object')
);

-- Immutable, ID-only exam mapping (brief C14). exam_version_id / curriculum_subject_id are PLAIN
-- columns — never foreign keys into exam_catalog or curriculum_registry (§M13 datastore ownership).
CREATE TABLE IF NOT EXISTS question_bank.question_exam_mapping (
    question_version_id    UUID NOT NULL REFERENCES question_bank.question_version (id),
    exam_version_id        UUID NOT NULL,
    curriculum_subject_id  UUID NOT NULL,
    created_at             TIMESTAMPTZ NOT NULL,
    CONSTRAINT question_exam_mapping_pk PRIMARY KEY (question_version_id, exam_version_id, curriculum_subject_id)
);

CREATE INDEX IF NOT EXISTS idx_question_exam_mapping_exam
    ON question_bank.question_exam_mapping (exam_version_id, curriculum_subject_id);

-- ===========================================================================================
-- 3. Governance and migration
-- ===========================================================================================

-- This context's own authoring role log (decision D4). Append-only GRANT / REVOKE events: a user's
-- effective role is the action of the latest row for (user_id, role), so a revocation never needs
-- an UPDATE or DELETE.
CREATE TABLE IF NOT EXISTS question_bank.question_bank_role_grant (
    user_id      UUID NOT NULL,
    role         TEXT NOT NULL,
    action       TEXT NOT NULL,
    recorded_at  TIMESTAMPTZ NOT NULL,
    recorded_by  UUID NOT NULL,
    reason       TEXT,
    CONSTRAINT question_bank_role_grant_pk PRIMARY KEY (user_id, role, recorded_at),
    CONSTRAINT chk_question_bank_role_grant_role
        CHECK (role IN ('author', 'reviewer', 'domain_owner', 'release_manager')),
    CONSTRAINT chk_question_bank_role_grant_action CHECK (action IN ('GRANT', 'REVOKE')),
    CONSTRAINT chk_question_bank_role_grant_reason_len CHECK (reason IS NULL OR char_length(reason) <= 500)
);

-- Append-only legacy item -> QuestionVersion map (W5-N baseline). One row per (source, legacy id,
-- source revision): a re-import at a new revision only appends.
--   QUESTION_VERSION — the item was imported as that version;
--   DUPLICATE        — the item's text duplicates another imported item; it points at that version
--                      and records why;
--   NOT_IMPORTED     — the item has no version (e.g. a non-pool challenge), with the reason.
-- The composite FK keeps question_id consistent with the version it names.
CREATE TABLE IF NOT EXISTS question_bank.legacy_item_map (
    legacy_source        TEXT NOT NULL,
    legacy_item_id       TEXT NOT NULL,
    source_revision      TEXT NOT NULL,
    disposition          TEXT NOT NULL,
    question_id          UUID,
    question_version_id  UUID,
    reason               TEXT,
    recorded_at          TIMESTAMPTZ NOT NULL,
    CONSTRAINT legacy_item_map_pk PRIMARY KEY (legacy_source, legacy_item_id, source_revision),
    CONSTRAINT fk_legacy_item_map_question_version
        FOREIGN KEY (question_version_id, question_id)
        REFERENCES question_bank.question_version (id, question_id),
    CONSTRAINT chk_legacy_item_map_source CHECK (char_length(legacy_source) > 0),
    CONSTRAINT chk_legacy_item_map_item CHECK (char_length(legacy_item_id) > 0),
    CONSTRAINT chk_legacy_item_map_revision CHECK (char_length(source_revision) > 0),
    CONSTRAINT chk_legacy_item_map_disposition
        CHECK (disposition IN ('QUESTION_VERSION', 'DUPLICATE', 'NOT_IMPORTED')),
    CONSTRAINT chk_legacy_item_map_link CHECK ((disposition = 'NOT_IMPORTED') = (question_version_id IS NULL)),
    CONSTRAINT chk_legacy_item_map_question CHECK ((question_id IS NULL) = (question_version_id IS NULL)),
    CONSTRAINT chk_legacy_item_map_reason
        CHECK (disposition = 'QUESTION_VERSION' OR (reason IS NOT NULL AND char_length(reason) > 0))
);

CREATE INDEX IF NOT EXISTS idx_legacy_item_map_question_version
    ON question_bank.legacy_item_map (question_version_id);

-- Transactional outbox — this context's OWN table (§M28), identical to the foundation shape so the
-- existing OutboxStore / OutboxRelay classes work UNCHANGED against this schema-pinned instance.
-- The 16384-byte envelope cap stands: a published event carries identity + learner-safe fields only.
CREATE TABLE IF NOT EXISTS question_bank.platform_outbox (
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
    CONSTRAINT chk_question_bank_outbox_attempt_count CHECK (attempt_count >= 0),
    CONSTRAINT chk_question_bank_outbox_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500),
    CONSTRAINT chk_question_bank_outbox_envelope_size CHECK (pg_column_size(envelope) <= 16384)
);

CREATE INDEX IF NOT EXISTS idx_question_bank_outbox_unprocessed
    ON question_bank.platform_outbox (created_at, event_id)
    WHERE processed_at IS NULL;

-- ===========================================================================================
-- 4. Append-only enforcement — every version, history and evidence table
-- ===========================================================================================
CREATE OR REPLACE FUNCTION question_bank.reject_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'question_bank.% is append-only: % is rejected (MIGRATION_ROADMAP M15.3)', TG_TABLE_NAME, TG_OP;
END;
$$;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'question_draft_revision', 'question_review', 'question_version', 'question_version_secret',
        'question_exam_mapping', 'question_bank_role_grant', 'legacy_item_map']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON question_bank.%I', 'trg_' || t || '_append_only', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON question_bank.%I'
                || ' FOR EACH ROW EXECUTE FUNCTION question_bank.reject_mutation()',
            'trg_' || t || '_append_only', t);
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON question_bank.%I', 'trg_' || t || '_no_truncate', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON question_bank.%I'
                || ' FOR EACH STATEMENT EXECUTE FUNCTION question_bank.reject_mutation()',
            'trg_' || t || '_no_truncate', t);
    END LOOP;
END
$$;

-- ===========================================================================================
-- 5. Privileges (§M28 / §M9.6 R3) — conditional on the role already existing, as in V009-V016
-- ===========================================================================================
-- kpss_question_bank_app (runtime: authoring, publication, baseline import, outbox relay):
--   * question: SELECT + INSERT, and column-scoped UPDATE (status, updated_at) only — the status CAS;
--   * question_draft_revision, question_review, question_version, question_exam_mapping,
--     legacy_item_map: SELECT + INSERT (append-only);
--   * question_bank_role_grant: SELECT ONLY — the runtime identity can never grant an authoring role
--     (to itself or anyone); grants are written by the schema owner / an operator path until a later
--     slice provisions a dedicated writer with a forward migration;
--   * question_version_secret: INSERT ONLY — never SELECT (T6), so no runtime query can read a key;
--   * platform_outbox: SELECT + INSERT + UPDATE (relay marks); never DELETE.
-- kpss_question_bank_secure (secure grading plane, optional DataSource, not wired by default):
--   * question_version_secret: SELECT ONLY; nothing else in the schema.
-- Neither role gets DELETE, TRUNCATE, REFERENCES, TRIGGER, DDL, or any grant outside this schema.
DO $$
DECLARE
    append_only TEXT[] := ARRAY[
        'question_draft_revision', 'question_review', 'question_version', 'question_exam_mapping',
        'legacy_item_map'];
    t TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_question_bank_app') THEN
        GRANT USAGE ON SCHEMA question_bank TO kpss_question_bank_app;
        GRANT SELECT, INSERT ON question_bank.question TO kpss_question_bank_app;
        GRANT UPDATE (status, updated_at) ON question_bank.question TO kpss_question_bank_app;
        FOREACH t IN ARRAY append_only LOOP
            EXECUTE format('GRANT SELECT, INSERT ON question_bank.%I TO kpss_question_bank_app', t);
        END LOOP;
        GRANT SELECT ON question_bank.question_bank_role_grant TO kpss_question_bank_app;
        GRANT INSERT ON question_bank.question_version_secret TO kpss_question_bank_app;
        GRANT SELECT, INSERT, UPDATE ON question_bank.platform_outbox TO kpss_question_bank_app;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_question_bank_secure') THEN
        GRANT USAGE ON SCHEMA question_bank TO kpss_question_bank_secure;
        GRANT SELECT ON question_bank.question_version_secret TO kpss_question_bank_secure;
    END IF;
END
$$;
