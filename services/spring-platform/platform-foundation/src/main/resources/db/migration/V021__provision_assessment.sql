-- KPSS-OS Spring platform — Assessment context provisioning
-- (MIGRATION_ROADMAP §M22 / §M23, Wave 9 W9-A; WAVE9_EXECUTION_BRIEF §2 T1 / T2 / T3).
--
-- FORWARD-ONLY. V001-V020 are NEVER edited (checksum / history stability). Assessment lands in its OWN logical
-- schema, isolated from every other context (§M28 "one SCHEMA + one ROLE per bounded context; no grant on other
-- schemas"). It creates nothing outside schema `assessment`, no cross-schema foreign key of any kind, and no business
-- row. NON-AUTHORITATIVE in Wave 9: exams-api stays the legacy writer of historical denemeler.
--
-- What this schema holds:
--   * pinned_question     — Assessment-owned immutable copy of a published question's attempt-serving snapshot
--                           (T5 / D-W9-2), materialized in-process when the question is published. Learner-safe
--                           fields only: the snapshot can never carry a correctness marker.
--   * grading_key         — the immutable grading need of one pinned question (the correct option id + the content
--                           hash it was derived for). No rubric and no rationale are stored. The runtime role writes it
--                           but can never read it back; only the grader role reads it.
--   * pin_cursor          — the pinning consumer's backbone position, one row per consumer, advanced by UPDATE.
--   * pin_incident        — insert-only record of every refused pin (hash mismatch, secure reader unavailable, ...).
--   * attempt / attempt_question / attempt_answer
--                         — the greenfield attempt engine (D-W9-6 / D-W9-7). An answer can be replaced (re-answer
--                           upsert) only while its attempt is STARTED; once SUBMITTED, every answer write is refused by
--                           the database.
--   * assessment_result / result_section / result_topic
--                         — results of two origins: SPRING_ATTEMPT (a graded Spring attempt, immutable for every role)
--                           and MIGRATION_BASELINE (a historical exams-api deneme, id = legacy exams.id, D-W9-5,
--                           set-replaced per user by the backfill role at the source watermark, T8). No attempt is ever
--                           fabricated for a migrated result (§M4.9 / §M32).
--   * backfill_checkpoint / backfill_user_watermark
--                         — the restartable keyset backfill state (T8).
--   * platform_outbox     — this context's OWN transactional outbox (foundation shape, 16384-byte cap).
--
-- No business column carries a default (no generated id, no now()): the application supplies every id and every clock
-- value, so a missing value fails closed instead of being invented. Only the outbox keeps the shared shape (and its
-- defaults) so the existing OutboxStore / OutboxRelay classes work unchanged.

CREATE SCHEMA IF NOT EXISTS assessment;

-- ===========================================================================================
-- 1. Question pinning (T5)
-- ===========================================================================================

-- One immutable row per pinned question version. The scalar columns repeat the snapshot's own members, and CHECKs
-- keep the two in agreement, so a reader can trust either. The snapshot is the attempt-serving snapshot's contract JSON
-- (AttemptServingQuestionSnapshot.toJson()): no member of it may name a correct option, a rubric or a rationale.
CREATE TABLE IF NOT EXISTS assessment.pinned_question (
    question_version_id  UUID PRIMARY KEY,
    question_id          UUID NOT NULL,
    publish_sequence     INTEGER NOT NULL,
    content_hash         TEXT NOT NULL,
    subject              TEXT NOT NULL,
    snapshot             JSONB NOT NULL,
    pinned_at            TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_pinned_question_hash UNIQUE (question_version_id, content_hash),
    CONSTRAINT chk_pinned_question_sequence CHECK (publish_sequence >= 1),
    CONSTRAINT chk_pinned_question_content_hash CHECK (content_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_pinned_question_subject CHECK (subject ~ '^[a-z][a-z_]{0,63}$'),
    CONSTRAINT chk_pinned_question_snapshot_object CHECK (jsonb_typeof(snapshot) = 'object'),
    CONSTRAINT chk_pinned_question_snapshot_size CHECK (pg_column_size(snapshot) <= 65536),
    CONSTRAINT chk_pinned_question_snapshot_identity CHECK (
        snapshot ->> 'questionVersionId' = question_version_id::text
        AND snapshot ->> 'questionId' = question_id::text
        AND snapshot -> 'publishSequence' = to_jsonb(publish_sequence)
        AND snapshot ->> 'contentHash' = content_hash
        AND snapshot ->> 'subject' = subject),
    CONSTRAINT chk_pinned_question_snapshot_no_key CHECK (
        NOT (snapshot ?| ARRAY['correctOptionId', 'correctOption', 'answerKey', 'rubric', 'rationales', 'grading']))
);

-- The grading need of one pinned question. The composite FK pins the key to the exact content hash of its pinned
-- question, so a key derived for another revision of the content can never be stored.
CREATE TABLE IF NOT EXISTS assessment.grading_key (
    question_version_id  UUID PRIMARY KEY,
    content_hash         TEXT NOT NULL,
    correct_option_id    UUID NOT NULL,
    pinned_at            TIMESTAMPTZ NOT NULL,
    CONSTRAINT fk_grading_key_pinned_question
        FOREIGN KEY (question_version_id, content_hash)
        REFERENCES assessment.pinned_question (question_version_id, content_hash),
    CONSTRAINT chk_grading_key_content_hash CHECK (content_hash ~ '^[0-9a-f]{64}$')
);

-- The pinning consumer's position on platform_event_backbone: the last consumed backbone sequence (append_xid; 0 =
-- nothing consumed yet), one row per consumer, advanced by UPDATE in the same transaction as the pin it covers.
CREATE TABLE IF NOT EXISTS assessment.pin_cursor (
    consumer_key            TEXT PRIMARY KEY,
    last_backbone_sequence  BIGINT NOT NULL,
    updated_at              TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_pin_cursor_consumer_key CHECK (char_length(consumer_key) BETWEEN 1 AND 200),
    CONSTRAINT chk_pin_cursor_sequence CHECK (last_backbone_sequence >= 0)
);

-- Insert-only record of a refused pin. Nothing is pinned for the event it names (T5: incident + halt).
CREATE TABLE IF NOT EXISTS assessment.pin_incident (
    id                   UUID PRIMARY KEY,
    question_version_id  UUID,
    event_id             UUID NOT NULL,
    code                 TEXT NOT NULL,
    detail               TEXT NOT NULL,
    raised_at            TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_pin_incident_code CHECK (code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
    CONSTRAINT chk_pin_incident_detail CHECK (char_length(detail) BETWEEN 1 AND 2000)
);

CREATE INDEX IF NOT EXISTS idx_pin_incident_raised ON assessment.pin_incident (raised_at, id);

-- ===========================================================================================
-- 2. Attempts (D-W9-6 / D-W9-7)
-- ===========================================================================================

-- One attempt of one learner against one pinned ExamVersion and one pinned scoring policy (plain ids: the
-- Preparation, the ExamVersion and the policy live in other contexts and are never referenced by FK).
CREATE TABLE IF NOT EXISTS assessment.attempt (
    id                   UUID PRIMARY KEY,
    user_id              UUID NOT NULL,
    preparation_id       UUID NOT NULL,
    exam_version_id      UUID NOT NULL,
    scoring_policy_id    UUID NOT NULL,
    scoring_policy_hash  TEXT NOT NULL,
    status               TEXT NOT NULL,
    question_count       INTEGER NOT NULL,
    started_at           TIMESTAMPTZ NOT NULL,
    submitted_at         TIMESTAMPTZ,
    CONSTRAINT uq_attempt_user UNIQUE (id, user_id),
    CONSTRAINT chk_attempt_status CHECK (status IN ('STARTED', 'SUBMITTED')),
    CONSTRAINT chk_attempt_submitted CHECK ((status = 'SUBMITTED') = (submitted_at IS NOT NULL)),
    CONSTRAINT chk_attempt_clock CHECK (submitted_at IS NULL OR submitted_at >= started_at),
    CONSTRAINT chk_attempt_question_count CHECK (question_count >= 1),
    CONSTRAINT chk_attempt_policy_hash CHECK (scoring_policy_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX IF NOT EXISTS idx_attempt_user ON assessment.attempt (user_id, started_at);

-- The ordered question list of one attempt. Only a pinned question can be part of an attempt, at the content hash it
-- was pinned with (composite FK); a question appears at most once per attempt.
CREATE TABLE IF NOT EXISTS assessment.attempt_question (
    attempt_id           UUID NOT NULL REFERENCES assessment.attempt (id),
    position             INTEGER NOT NULL,
    question_version_id  UUID NOT NULL,
    content_hash         TEXT NOT NULL,
    CONSTRAINT attempt_question_pk PRIMARY KEY (attempt_id, position),
    CONSTRAINT uq_attempt_question_version UNIQUE (attempt_id, question_version_id),
    CONSTRAINT fk_attempt_question_pinned
        FOREIGN KEY (question_version_id, content_hash)
        REFERENCES assessment.pinned_question (question_version_id, content_hash),
    CONSTRAINT chk_attempt_question_position CHECK (position >= 1)
);

-- One answer per (attempt, question) of that attempt. selected_option_id NULL = blank.
CREATE TABLE IF NOT EXISTS assessment.attempt_answer (
    attempt_id           UUID NOT NULL,
    question_version_id  UUID NOT NULL,
    selected_option_id   UUID,
    answered_at          TIMESTAMPTZ NOT NULL,
    CONSTRAINT attempt_answer_pk PRIMARY KEY (attempt_id, question_version_id),
    CONSTRAINT fk_attempt_answer_question
        FOREIGN KEY (attempt_id, question_version_id)
        REFERENCES assessment.attempt_question (attempt_id, question_version_id)
);

-- ===========================================================================================
-- 3. Results (T2 / T7 / D-W9-4 / D-W9-5)
-- ===========================================================================================

-- A result of either origin. For MIGRATION_BASELINE, id = legacy exams.id and the legacy members needed by the T7
-- record hash are stored verbatim (timestamps at microsecond precision). For SPRING_ATTEMPT, the attempt and its
-- learner are pinned by a composite FK.
CREATE TABLE IF NOT EXISTS assessment.assessment_result (
    id                 UUID PRIMARY KEY,
    origin             TEXT NOT NULL,
    attempt_id         UUID UNIQUE,
    user_id            UUID NOT NULL,
    preparation_id     UUID NOT NULL,
    exam_version_id    UUID NOT NULL,
    result_date        DATE NOT NULL,
    name               TEXT NOT NULL,
    publisher          TEXT,
    legacy_type        TEXT,
    duration_min       SMALLINT,
    total_questions    INTEGER NOT NULL,
    note               TEXT,
    scoring_policy_id  UUID,
    legacy_created_at  TIMESTAMPTZ,
    legacy_updated_at  TIMESTAMPTZ,
    source_watermark   BIGINT,
    migrated_at        TIMESTAMPTZ,
    CONSTRAINT fk_assessment_result_attempt
        FOREIGN KEY (attempt_id, user_id) REFERENCES assessment.attempt (id, user_id),
    CONSTRAINT chk_assessment_result_origin CHECK (origin IN ('SPRING_ATTEMPT', 'MIGRATION_BASELINE')),
    -- no fabricated attempts (§M4.9 / §M32): a migrated result has no attempt and always records when it was migrated
    CONSTRAINT chk_assessment_result_baseline_provenance CHECK (
        (origin = 'MIGRATION_BASELINE') = (attempt_id IS NULL AND migrated_at IS NOT NULL)),
    -- a Spring attempt result always names its attempt and its scoring policy
    CONSTRAINT chk_assessment_result_attempt_provenance CHECK (
        (origin = 'SPRING_ATTEMPT') = (attempt_id IS NOT NULL AND scoring_policy_id IS NOT NULL)),
    -- the legacy members exist exactly on migrated rows (T7: an absent value is a defect, never defaulted), and an attempt
    -- result never claims a migration time
    CONSTRAINT chk_assessment_result_legacy_members CHECK (
        (origin = 'MIGRATION_BASELINE'
            AND legacy_type IS NOT NULL AND legacy_created_at IS NOT NULL AND legacy_updated_at IS NOT NULL
            AND source_watermark IS NOT NULL)
        OR (origin = 'SPRING_ATTEMPT'
            AND legacy_type IS NULL AND legacy_created_at IS NULL AND legacy_updated_at IS NULL
            AND source_watermark IS NULL AND migrated_at IS NULL)),
    CONSTRAINT chk_assessment_result_legacy_type CHECK (legacy_type IS NULL OR char_length(legacy_type) BETWEEN 1 AND 64),
    CONSTRAINT chk_assessment_result_duration CHECK (duration_min IS NULL OR duration_min > 0),
    CONSTRAINT chk_assessment_result_total_questions CHECK (total_questions > 0),
    CONSTRAINT chk_assessment_result_watermark CHECK (source_watermark IS NULL OR source_watermark >= 0)
);

CREATE INDEX IF NOT EXISTS idx_assessment_result_user ON assessment.assessment_result (user_id, origin, result_date);

-- Per-section counts and net. A migrated section is keyed by the legacy subject id (MAPPED to a Curriculum v1 subject
-- through legacy_subject_id, or UNMAPPED and kept verbatim, D-W9-4); an attempt section is keyed by the Question Bank
-- subject wire value (NOT_APPLICABLE: no Curriculum subject is claimed).
CREATE TABLE IF NOT EXISTS assessment.result_section (
    result_id              UUID NOT NULL REFERENCES assessment.assessment_result (id) ON DELETE CASCADE,
    section_key            TEXT NOT NULL,
    curriculum_subject_id  UUID,
    mapping_status         TEXT NOT NULL,
    correct                INTEGER NOT NULL,
    wrong                  INTEGER NOT NULL,
    blank                  INTEGER NOT NULL,
    net                    NUMERIC(5, 2) NOT NULL,
    CONSTRAINT result_section_pk PRIMARY KEY (result_id, section_key),
    CONSTRAINT chk_result_section_key CHECK (char_length(section_key) BETWEEN 1 AND 128),
    CONSTRAINT chk_result_section_mapping CHECK (mapping_status IN ('MAPPED', 'UNMAPPED', 'NOT_APPLICABLE')),
    CONSTRAINT chk_result_section_mapped CHECK ((mapping_status = 'MAPPED') = (curriculum_subject_id IS NOT NULL)),
    CONSTRAINT chk_result_section_counts CHECK (correct >= 0 AND wrong >= 0 AND blank >= 0)
);

-- Per-topic counts of a migrated result only (legacy exam_topic_results carry no net). Topics are never folded to
-- concepts (W3-OWN-2).
CREATE TABLE IF NOT EXISTS assessment.result_topic (
    result_id            UUID NOT NULL REFERENCES assessment.assessment_result (id) ON DELETE CASCADE,
    legacy_topic_id      TEXT NOT NULL,
    curriculum_topic_id  UUID,
    mapping_status       TEXT NOT NULL,
    correct              INTEGER NOT NULL,
    wrong                INTEGER NOT NULL,
    blank                INTEGER NOT NULL,
    CONSTRAINT result_topic_pk PRIMARY KEY (result_id, legacy_topic_id),
    CONSTRAINT chk_result_topic_key CHECK (char_length(legacy_topic_id) BETWEEN 1 AND 128),
    CONSTRAINT chk_result_topic_mapping CHECK (mapping_status IN ('MAPPED', 'UNMAPPED')),
    CONSTRAINT chk_result_topic_mapped CHECK ((mapping_status = 'MAPPED') = (curriculum_topic_id IS NOT NULL)),
    CONSTRAINT chk_result_topic_counts CHECK (correct >= 0 AND wrong >= 0 AND blank >= 0)
);

-- ===========================================================================================
-- 4. Historical backfill state (T8)
-- ===========================================================================================

-- One row per backfill run: the keyset position (after_user_id, NULL before the first page) and the page / import /
-- skip counters. Restart resumes strictly after after_user_id (no OFFSET, §M4.8 / §M32).
CREATE TABLE IF NOT EXISTS assessment.backfill_checkpoint (
    run_key             TEXT PRIMARY KEY,
    after_user_id       UUID,
    pages               INTEGER NOT NULL,
    imported            INTEGER NOT NULL,
    skipped_ineligible  INTEGER NOT NULL,
    updated_at          TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_backfill_checkpoint_run_key CHECK (char_length(run_key) BETWEEN 1 AND 200),
    CONSTRAINT chk_backfill_checkpoint_counts CHECK (pages >= 0 AND imported >= 0 AND skipped_ineligible >= 0)
);

-- The exams_stream watermark each user's MIGRATION_BASELINE set was last replaced at: a re-run at an unchanged
-- watermark writes nothing.
CREATE TABLE IF NOT EXISTS assessment.backfill_user_watermark (
    user_id           UUID PRIMARY KEY,
    source_watermark  BIGINT NOT NULL,
    imported_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_backfill_user_watermark CHECK (source_watermark >= 0)
);

-- ===========================================================================================
-- 5. Transactional outbox — this context's OWN table (§M28), identical to the foundation shape so the existing
--    OutboxStore / OutboxRelay classes work UNCHANGED against this schema-pinned instance. The relay is off in
--    Wave 9; the completed event is bounded under the 16384-byte cap (T6).
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS assessment.platform_outbox (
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
    CONSTRAINT chk_assessment_outbox_attempt_count CHECK (attempt_count >= 0),
    CONSTRAINT chk_assessment_outbox_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 500),
    CONSTRAINT chk_assessment_outbox_envelope_size CHECK (pg_column_size(envelope) <= 16384)
);

CREATE INDEX IF NOT EXISTS idx_assessment_outbox_unprocessed
    ON assessment.platform_outbox (created_at, event_id)
    WHERE processed_at IS NULL;

-- ===========================================================================================
-- 6. Database-enforced invariants — even for the schema owner (SQLSTATE AS000)
-- ===========================================================================================

-- Immutable / insert-only tables: UPDATE, DELETE and TRUNCATE are refused.
CREATE OR REPLACE FUNCTION assessment.assessment_reject_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION 'assessment.% is immutable: % is rejected (W9-A)', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'AS000';
END;
$$;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['pinned_question', 'grading_key', 'pin_incident', 'attempt_question']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON assessment.%I', 'trg_' || t || '_immutable', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON assessment.%I'
                || ' FOR EACH ROW EXECUTE FUNCTION assessment.assessment_reject_mutation()',
            'trg_' || t || '_immutable', t);
    END LOOP;
    -- no TRUNCATE on any table that holds pinned material, an attempt or a result
    FOREACH t IN ARRAY ARRAY[
        'pinned_question', 'grading_key', 'pin_incident', 'attempt', 'attempt_question', 'attempt_answer',
        'assessment_result', 'result_section', 'result_topic']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON assessment.%I', 'trg_' || t || '_no_truncate', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON assessment.%I'
                || ' FOR EACH STATEMENT EXECUTE FUNCTION assessment.assessment_reject_mutation()',
            'trg_' || t || '_no_truncate', t);
    END LOOP;
END
$$;

-- An attempt is never deleted. Its only legal change is STARTED -> SUBMITTED (status + submitted_at); a SUBMITTED
-- attempt is frozen.
CREATE OR REPLACE FUNCTION assessment.assessment_guard_attempt()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'assessment.attempt rows are never deleted (W9-A)' USING ERRCODE = 'AS000';
    END IF;
    IF OLD.status = 'SUBMITTED' THEN
        RAISE EXCEPTION 'assessment.attempt % is SUBMITTED and frozen (W9-A)', OLD.id USING ERRCODE = 'AS001';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
        OR NEW.user_id IS DISTINCT FROM OLD.user_id
        OR NEW.preparation_id IS DISTINCT FROM OLD.preparation_id
        OR NEW.exam_version_id IS DISTINCT FROM OLD.exam_version_id
        OR NEW.scoring_policy_id IS DISTINCT FROM OLD.scoring_policy_id
        OR NEW.scoring_policy_hash IS DISTINCT FROM OLD.scoring_policy_hash
        OR NEW.question_count IS DISTINCT FROM OLD.question_count
        OR NEW.started_at IS DISTINCT FROM OLD.started_at THEN
        RAISE EXCEPTION 'assessment.attempt: only status and submitted_at may change (W9-A)' USING ERRCODE = 'AS000';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attempt_guard ON assessment.attempt;
CREATE TRIGGER trg_attempt_guard
    BEFORE UPDATE OR DELETE ON assessment.attempt
    FOR EACH ROW EXECUTE FUNCTION assessment.assessment_guard_attempt();

-- Every answer write (insert, re-answer update, delete) is refused once the attempt is SUBMITTED. The attempt row is
-- read FOR SHARE, so an answer and a concurrent submit serialize: the answer either commits before the submit or sees
-- the SUBMITTED row and fails.
CREATE OR REPLACE FUNCTION assessment.assessment_guard_answer()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    target UUID;
    current_status TEXT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        target := OLD.attempt_id;
    ELSE
        target := NEW.attempt_id;
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.attempt_id IS DISTINCT FROM OLD.attempt_id
        OR NEW.question_version_id IS DISTINCT FROM OLD.question_version_id) THEN
        RAISE EXCEPTION 'assessment.attempt_answer: the answered question may not change (W9-A)' USING ERRCODE = 'AS000';
    END IF;
    SELECT a.status INTO current_status FROM assessment.attempt a WHERE a.id = target FOR SHARE;
    IF current_status IS DISTINCT FROM 'STARTED' THEN
        RAISE EXCEPTION 'assessment.attempt % is not open for answers (W9-A)', target USING ERRCODE = 'AS001';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attempt_answer_guard ON assessment.attempt_answer;
CREATE TRIGGER trg_attempt_answer_guard
    BEFORE INSERT OR UPDATE OR DELETE ON assessment.attempt_answer
    FOR EACH ROW EXECUTE FUNCTION assessment.assessment_guard_answer();

-- A SPRING_ATTEMPT result is immutable for every role: it can be neither updated nor deleted, and no row can be
-- turned into one by an UPDATE. It is written only by a caller that holds the attempt engine's write privilege
-- (INSERT on assessment.attempt): the backfill identity (and any role without that privilege) can never insert one.
CREATE OR REPLACE FUNCTION assessment.assessment_guard_result()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.origin = 'SPRING_ATTEMPT' AND NOT has_table_privilege('assessment.attempt', 'INSERT') THEN
            RAISE EXCEPTION 'assessment.assessment_result: only the attempt engine writes a SPRING_ATTEMPT result (W9-A)'
                USING ERRCODE = 'AS002';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.origin = 'SPRING_ATTEMPT' OR (TG_OP = 'UPDATE' AND NEW.origin = 'SPRING_ATTEMPT') THEN
        RAISE EXCEPTION 'assessment.assessment_result: a SPRING_ATTEMPT result is immutable (W9-A)' USING ERRCODE = 'AS002';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assessment_result_guard ON assessment.assessment_result;
CREATE TRIGGER trg_assessment_result_guard
    BEFORE INSERT OR UPDATE OR DELETE ON assessment.assessment_result
    FOR EACH ROW EXECUTE FUNCTION assessment.assessment_guard_result();

-- The sections of a SPRING_ATTEMPT result are immutable too (no update, no delete, no re-parenting onto one), and
-- its section set is closed once its result row is written: a section may be inserted under a SPRING_ATTEMPT result
-- only by the very transaction that inserted that result row (parent xmin = the current top-level transaction id;
-- the submit writes the result and its sections in one transaction, AttemptService.submit). A later transaction —
-- any role, the owner included — is refused, so nothing can append a section to an attempt result after it is
-- written. (A result row inserted inside a SAVEPOINT carries the subtransaction's xid: its sections are refused,
-- fail closed.) A section whose parent row is already gone is being removed by the ON DELETE CASCADE of a
-- MIGRATION_BASELINE result (a SPRING_ATTEMPT parent can never be deleted), so that delete proceeds.
CREATE OR REPLACE FUNCTION assessment.assessment_guard_section()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF EXISTS (
            SELECT 1 FROM assessment.assessment_result r
            WHERE r.id = NEW.result_id AND r.origin = 'SPRING_ATTEMPT' AND r.xmin <> pg_current_xact_id()::xid) THEN
            RAISE EXCEPTION 'assessment.result_section: the section set of a SPRING_ATTEMPT result is closed once written (W9-A)'
                USING ERRCODE = 'AS002';
        END IF;
        RETURN NEW;
    END IF;
    IF EXISTS (SELECT 1 FROM assessment.assessment_result r WHERE r.id = OLD.result_id AND r.origin = 'SPRING_ATTEMPT')
        OR (TG_OP = 'UPDATE' AND EXISTS (
            SELECT 1 FROM assessment.assessment_result r WHERE r.id = NEW.result_id AND r.origin = 'SPRING_ATTEMPT')) THEN
        RAISE EXCEPTION 'assessment.result_section: the sections of a SPRING_ATTEMPT result are immutable (W9-A)'
            USING ERRCODE = 'AS002';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_result_section_guard ON assessment.result_section;
CREATE TRIGGER trg_result_section_guard
    BEFORE INSERT OR UPDATE OR DELETE ON assessment.result_section
    FOR EACH ROW EXECUTE FUNCTION assessment.assessment_guard_section();

-- Topic rows belong to MIGRATION_BASELINE results only.
CREATE OR REPLACE FUNCTION assessment.assessment_guard_topic()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM assessment.assessment_result r WHERE r.id = NEW.result_id AND r.origin = 'MIGRATION_BASELINE') THEN
        RAISE EXCEPTION 'assessment.result_topic: topic rows belong to MIGRATION_BASELINE results only (W9-A)'
            USING ERRCODE = 'AS003';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_result_topic_guard ON assessment.result_topic;
CREATE TRIGGER trg_result_topic_guard
    BEFORE INSERT OR UPDATE ON assessment.result_topic
    FOR EACH ROW EXECUTE FUNCTION assessment.assessment_guard_topic();

-- Trigger functions are never callable directly (no role, not even through PUBLIC, holds EXECUTE on them).
REVOKE ALL ON FUNCTION assessment.assessment_reject_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION assessment.assessment_guard_attempt() FROM PUBLIC;
REVOKE ALL ON FUNCTION assessment.assessment_guard_answer() FROM PUBLIC;
REVOKE ALL ON FUNCTION assessment.assessment_guard_result() FROM PUBLIC;
REVOKE ALL ON FUNCTION assessment.assessment_guard_section() FROM PUBLIC;
REVOKE ALL ON FUNCTION assessment.assessment_guard_topic() FROM PUBLIC;

-- ===========================================================================================
-- 7. Privileges (§M28 / §M9.6 R3, T3) — conditional on the role already existing (V016-V019 pattern)
-- ===========================================================================================
-- kpss_assessment_app (pinning consumer, attempt engine, results reads, outbox writes):
--   * pinned_question, attempt, attempt_question, attempt_answer, assessment_result, result_section, result_topic,
--     pin_incident, platform_outbox: SELECT + INSERT;
--   * grading_key: INSERT ONLY — no column is readable, so no runtime query can read a key back;
--   * pin_cursor: SELECT + INSERT + UPDATE (the cursor advances by UPDATE);
--   * column-scoped UPDATE only on attempt (status, submitted_at), attempt_answer (selected_option_id, answered_at)
--     (the re-answer upsert; the trigger refuses it after submit) and the outbox delivery columns (processed_at,
--     attempt_count, last_error);
--   * nothing on backfill_checkpoint / backfill_user_watermark; no DELETE anywhere.
-- kpss_assessment_grader (submit-time key reads): SELECT on grading_key ONLY.
-- kpss_assessment_backfill (historical set-replace, T8): SELECT + INSERT + UPDATE + DELETE on assessment_result,
--   result_section, result_topic, backfill_checkpoint and backfill_user_watermark ONLY (SELECT: the DELETE reads its
--   WHERE columns; the re-run check and the checkpoint restart read the state tables). The triggers keep
--   SPRING_ATTEMPT rows out of its reach: it can neither insert, update nor delete a SPRING_ATTEMPT result, nor add,
--   change or remove a section of one.
-- No role gets TRUNCATE, REFERENCES, TRIGGER, DDL, EXECUTE on a function, or any grant outside this schema (no USAGE on
-- question_bank or any other schema).
DO $$
DECLARE
    app_read_insert TEXT[] := ARRAY[
        'pinned_question', 'attempt', 'attempt_question', 'attempt_answer', 'assessment_result', 'result_section',
        'result_topic', 'pin_incident', 'platform_outbox'];
    backfill_state TEXT[] := ARRAY[
        'assessment_result', 'result_section', 'result_topic', 'backfill_checkpoint', 'backfill_user_watermark'];
    t TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_assessment_app') THEN
        GRANT USAGE ON SCHEMA assessment TO kpss_assessment_app;
        FOREACH t IN ARRAY app_read_insert LOOP
            EXECUTE format('GRANT SELECT, INSERT ON assessment.%I TO kpss_assessment_app', t);
        END LOOP;
        GRANT INSERT ON assessment.grading_key TO kpss_assessment_app;
        GRANT SELECT, INSERT, UPDATE ON assessment.pin_cursor TO kpss_assessment_app;
        GRANT UPDATE (status, submitted_at) ON assessment.attempt TO kpss_assessment_app;
        GRANT UPDATE (selected_option_id, answered_at) ON assessment.attempt_answer TO kpss_assessment_app;
        GRANT UPDATE (processed_at, attempt_count, last_error) ON assessment.platform_outbox TO kpss_assessment_app;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_assessment_grader') THEN
        GRANT USAGE ON SCHEMA assessment TO kpss_assessment_grader;
        GRANT SELECT ON assessment.grading_key TO kpss_assessment_grader;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_assessment_backfill') THEN
        GRANT USAGE ON SCHEMA assessment TO kpss_assessment_backfill;
        FOREACH t IN ARRAY backfill_state LOOP
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON assessment.%I TO kpss_assessment_backfill', t);
        END LOOP;
    END IF;
END
$$;
