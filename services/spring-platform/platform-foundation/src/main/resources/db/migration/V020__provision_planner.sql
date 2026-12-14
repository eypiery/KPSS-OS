-- KPSS-OS Spring platform — Planner context provisioning
-- (MIGRATION_ROADMAP §M21, Wave 8 W8-A; WAVE8_EXECUTION_BRIEF §2 T2 / T3 / T7 / T11, §1 C4 / C5 / C7 / C19; WAVE7 T19 / T22).
--
-- FORWARD-ONLY. V001-V019 are NEVER edited (checksum / history stability). The Planner context lands in its OWN
-- logical schema, isolated from every other context (§M28 "one SCHEMA + one ROLE per bounded context; no grant on
-- other schemas"). There is NO foreign key to any other schema: user, Preparation and curriculum topic ids are plain
-- UUIDs. There is NO foreign key from a task to its program day either: inside one legacy transaction every task fact
-- precedes every day fact (T4), so a task row may legitimately be mirrored before its day row.
--
-- NON-AUTHORITATIVE in Wave 8 (DEV_READY(8)): planner-api stays the legacy writer (LEGACY_AUTHORITY). This schema holds
--   1. planner_program_day        — the lossless mirror of one legacy program_days row (mutable, keyed by its id);
--   2. planner_task               — the lossless mirror of one legacy tasks row (mutable, keyed by its id);
--   3. planner_sealed_day         — one append-only record per legacy day, written the first time the day is seen
--                                   sealed (closed_at non-null), never updated (T7);
--   4. planner_post_seal_change   — the append-only log of every legacy change to a sealed day or its tasks (C7);
--   5. planner_unmapped           — the quarantine of task topic keys that did not resolve (T9; append-only);
--   6. planner_backfill_run / planner_backfill_checkpoint (per learner, with its two stream positions);
--   7. planner_parity_incident, planner_apply_cursor, planner_shadow_receipt, planner_parity_report — the shadow
--      consumer's state, written ONLY through the SECURITY DEFINER functions of section 9 (V018 pattern).
-- No platform_outbox: the shadow never emits (added at the authority wave).
--
-- Lossless legacy values (WAVE7 T22, WAVE8 T2): enum-like legacy columns are stored as their raw open text, SMALLINT
-- columns as smallint with NO range CHECK (there is deliberately no 1..82 CHECK on day_number, C4), DATE / TIMESTAMPTZ
-- columns as the fixed-width token text ('YYYY-MM-DD', 'YYYY-MM-DDTHH24:MI:SS.USZ' in UTC with microseconds, or the
-- literal 'UNREPRESENTABLE' for BC, a five-digit year or +/-infinity), plus a nullable typed day_date that is NULL iff
-- the token is UNREPRESENTABLE. Free text (note, edit_note, title, cancel_note) uses the WAVE7 T19 form: a nullable raw
-- value (present after a baseline write, NULL after a tail update whose fact carries only the digest) plus its digest
-- pair, which is always kept. A topic key longer than 128 code points is stored only as its digest pair (T2).
--
-- §M32 provenance: tables 1-4 carry origin (MIGRATION_BASELINE | LIVE_TAIL) and migrated_at, with
-- CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL).
--
-- No business column carries a default: the application supplies every id and clock value, so a missing value fails
-- closed instead of being invented. Enumerations are text + CHECK. This migration adds NO rows. It stays editable
-- until W8-G pins it (MigrationHistoryImmutabilityTest).

CREATE SCHEMA IF NOT EXISTS planner;

-- ===========================================================================================
-- 1. planner_program_day — mirror of program_days (mutable; canonical mirror form, T19 / T22)
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS planner.planner_program_day (
    legacy_day_id       UUID PRIMARY KEY,
    user_id             UUID NOT NULL,
    preparation_id      UUID,
    day_date_token      TEXT NOT NULL,
    day_date            DATE,
    day_number          SMALLINT NOT NULL,
    phase               TEXT NOT NULL,
    is_buffer           BOOLEAN NOT NULL,
    is_exam_day         BOOLEAN NOT NULL,
    is_rest_day         BOOLEAN NOT NULL,
    note                TEXT,
    note_sha256         TEXT,
    note_length         INTEGER,
    edit_note           TEXT,
    edit_note_sha256    TEXT,
    edit_note_length    INTEGER,
    edited_at           TEXT,
    closed_at           TEXT,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    row_sha256          TEXT NOT NULL,
    source_position     BIGINT NOT NULL,
    origin              TEXT NOT NULL,
    migrated_at         TIMESTAMPTZ,
    mirrored_at         TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_planner_program_day_day_date_token
        CHECK (day_date_token ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}|UNREPRESENTABLE)$'),
    -- the typed date is NULL iff the token is UNREPRESENTABLE, and otherwise names exactly the token's date
    CONSTRAINT chk_planner_program_day_day_date
        CHECK (CASE WHEN day_date_token = 'UNREPRESENTABLE' THEN day_date IS NULL
                    ELSE day_date IS NOT NULL
                         AND day_date = make_date(substr(day_date_token, 1, 4)::int,
                                                  substr(day_date_token, 6, 2)::int,
                                                  substr(day_date_token, 9, 2)::int)
               END),
    CONSTRAINT chk_planner_program_day_phase CHECK (char_length(phase) <= 32),
    CONSTRAINT chk_planner_program_day_note_digest
        CHECK ((note_sha256 IS NULL) = (note_length IS NULL)
               AND (note_sha256 IS NULL OR note_sha256 ~ '^[0-9a-f]{64}$')
               AND (note_length IS NULL OR note_length >= 0)
               AND (note IS NULL OR note_sha256 IS NOT NULL)),
    CONSTRAINT chk_planner_program_day_edit_note_digest
        CHECK ((edit_note_sha256 IS NULL) = (edit_note_length IS NULL)
               AND (edit_note_sha256 IS NULL OR edit_note_sha256 ~ '^[0-9a-f]{64}$')
               AND (edit_note_length IS NULL OR edit_note_length >= 0)
               AND (edit_note IS NULL OR edit_note_sha256 IS NOT NULL)),
    CONSTRAINT chk_planner_program_day_edited_at
        CHECK (edited_at IS NULL
               OR edited_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_program_day_closed_at
        CHECK (closed_at IS NULL
               OR closed_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_program_day_created_at
        CHECK (created_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_program_day_updated_at
        CHECK (updated_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_program_day_row_sha256 CHECK (row_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_planner_program_day_source_position CHECK (source_position >= 0),
    CONSTRAINT chk_planner_program_day_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_planner_program_day_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
-- One day per (Preparation, date) where both are known (T2); a NULL Preparation or an UNREPRESENTABLE date is not keyed.
CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_program_day_preparation_date
    ON planner.planner_program_day (preparation_id, day_date)
    WHERE preparation_id IS NOT NULL AND day_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_planner_program_day_user ON planner.planner_program_day (user_id, day_date_token);

-- ===========================================================================================
-- 2. planner_task — mirror of tasks (mutable; canonical mirror form, T19 / T22). No FK to planner_program_day (T4)
--    and none to the carry parent (an imported legacy child may name a parent that does not exist, T11).
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS planner.planner_task (
    legacy_task_id              UUID PRIMARY KEY,
    user_id                     UUID NOT NULL,
    preparation_id              UUID,
    legacy_day_id               UUID NOT NULL,
    subject_key                 TEXT,
    topic_key                   TEXT,
    topic_key_oversize_sha256   TEXT,
    topic_key_oversize_length   INTEGER,
    curriculum_topic_id         UUID,
    type                        TEXT NOT NULL,
    title                       TEXT,
    title_sha256                TEXT NOT NULL,
    title_length                INTEGER NOT NULL,
    target_questions            SMALLINT,
    status                      TEXT NOT NULL,
    carried_from_task_id        UUID,
    carry_count                 SMALLINT NOT NULL,
    sort_order                  SMALLINT NOT NULL,
    completed_at                TEXT,
    created_at                  TEXT NOT NULL,
    updated_at                  TEXT NOT NULL,
    cancel_note                 TEXT,
    cancel_note_sha256          TEXT,
    cancel_note_length          INTEGER,
    row_sha256                  TEXT NOT NULL,
    source_position             BIGINT NOT NULL,
    origin                      TEXT NOT NULL,
    migrated_at                 TIMESTAMPTZ,
    mirrored_at                 TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_planner_task_subject_key CHECK (subject_key IS NULL OR char_length(subject_key) <= 128),
    CONSTRAINT chk_planner_task_topic_key CHECK (topic_key IS NULL OR char_length(topic_key) <= 128),
    -- an oversize key (> 128 code points) is kept only as its digest pair, and never together with a raw key
    CONSTRAINT chk_planner_task_topic_key_oversize
        CHECK ((topic_key_oversize_sha256 IS NULL) = (topic_key_oversize_length IS NULL)
               AND (topic_key_oversize_sha256 IS NULL OR topic_key_oversize_sha256 ~ '^[0-9a-f]{64}$')
               AND (topic_key_oversize_length IS NULL OR topic_key_oversize_length > 128)
               AND (topic_key IS NULL OR topic_key_oversize_sha256 IS NULL)),
    CONSTRAINT chk_planner_task_type CHECK (char_length(type) <= 32),
    CONSTRAINT chk_planner_task_title_digest
        CHECK (title_sha256 ~ '^[0-9a-f]{64}$' AND title_length >= 0),
    CONSTRAINT chk_planner_task_status CHECK (char_length(status) <= 32),
    CONSTRAINT chk_planner_task_completed_at
        CHECK (completed_at IS NULL
               OR completed_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_task_created_at
        CHECK (created_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_task_updated_at
        CHECK (updated_at ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_task_cancel_note_digest
        CHECK ((cancel_note_sha256 IS NULL) = (cancel_note_length IS NULL)
               AND (cancel_note_sha256 IS NULL OR cancel_note_sha256 ~ '^[0-9a-f]{64}$')
               AND (cancel_note_length IS NULL OR cancel_note_length >= 0)
               AND (cancel_note IS NULL OR cancel_note_sha256 IS NOT NULL)),
    CONSTRAINT chk_planner_task_row_sha256 CHECK (row_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_planner_task_source_position CHECK (source_position >= 0),
    CONSTRAINT chk_planner_task_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_planner_task_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_planner_task_day ON planner.planner_task (user_id, legacy_day_id);
CREATE INDEX IF NOT EXISTS idx_planner_task_parent ON planner.planner_task (carried_from_task_id)
    WHERE carried_from_task_id IS NOT NULL;

-- ===========================================================================================
-- 3. planner_sealed_day — append-only sealed-day records (T7). Written ONCE, the first time a legacy day is seen with
--    closed_at non-null: MIGRATION_BASELINE from the backfill, LIVE_TAIL from a 'sealed' fact, IMPORTED_SEALED from an
--    'imported' fact. task_set_sha256 = sha256 over the sorted task row_sha256s at the seal point. Never updated.
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS planner.planner_sealed_day (
    sealed_record_id   UUID PRIMARY KEY,
    legacy_day_id      UUID NOT NULL,
    user_id            UUID NOT NULL,
    preparation_id     UUID,
    day_date_token     TEXT NOT NULL,
    closed_at_token    TEXT NOT NULL,
    seal_origin        TEXT NOT NULL,
    day_row_sha256     TEXT NOT NULL,
    task_set_sha256    TEXT NOT NULL,
    task_count         INTEGER NOT NULL,
    source_position    BIGINT NOT NULL,
    origin             TEXT NOT NULL,
    migrated_at        TIMESTAMPTZ,
    recorded_at        TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_planner_sealed_day_legacy_day UNIQUE (legacy_day_id),
    CONSTRAINT chk_planner_sealed_day_day_date_token
        CHECK (day_date_token ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_sealed_day_closed_at_token
        CHECK (closed_at_token ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z|UNREPRESENTABLE)$'),
    CONSTRAINT chk_planner_sealed_day_seal_origin
        CHECK (seal_origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL', 'IMPORTED_SEALED')),
    CONSTRAINT chk_planner_sealed_day_day_row_sha256 CHECK (day_row_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_planner_sealed_day_task_set_sha256 CHECK (task_set_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_planner_sealed_day_task_count CHECK (task_count >= 0),
    CONSTRAINT chk_planner_sealed_day_source_position CHECK (source_position >= 0),
    CONSTRAINT chk_planner_sealed_day_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_planner_sealed_day_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL),
    -- a backfill record is a MIGRATION_BASELINE row; a record from a fact (sealed or imported) is a LIVE_TAIL row
    CONSTRAINT chk_planner_sealed_day_origin_matches_seal_origin
        CHECK ((seal_origin = 'MIGRATION_BASELINE') = (origin = 'MIGRATION_BASELINE'))
);
CREATE INDEX IF NOT EXISTS idx_planner_sealed_day_user ON planner.planner_sealed_day (user_id, day_date_token);

-- ===========================================================================================
-- 4. planner_post_seal_change — append-only log of every legacy change to a sealed day or one of its tasks (C7):
--    the mirror follows legacy exactly, the sealed record is never touched, and each such change appends one row.
--    legacy_task_id is NULL for a change of the day row itself.
--    Two writers, told apart by origin (and held to it by trg_planner_post_seal_change_writer, section 8), each with its
--    own key (D-W8-A-15: a per-origin partial UNIQUE, below the table):
--      * LIVE_TAIL — the shadow (runtime role): one row per post-seal fact, cause = the fact's PlannerFactCause,
--        source_position = the fact's position. Key: UNIQUE (legacy_day_id, source_position) WHERE origin = 'LIVE_TAIL'
--        (a fact writes exactly one row, T4);
--      * MIGRATION_BASELINE — the backfill (backfill role) on a re-baseline: a sealed day whose baseline row differs from
--        the mirror row it overwrites (the facts in between are never applied once the cursor rebases past them) appends
--        one row per changed row (the day row and/or each changed task), cause = 'rebaselined' (the baseline carries no
--        fact cause, so none is invented), row_sha256_before = the mirror digest it replaced (NULL for a row new after the
--        seal). Several legacy changes of one row inside the gap collapse into that one row. source_position = the
--        RE-BASELINE WATERMARK: the learner's plannerFactStream position the baseline page was read at (the
--        get-planner-baseline v1 rows carry no position of their own, only the learner-level stream positions), so every
--        row of one re-baseline shares it. Key: UNIQUE (legacy_day_id, COALESCE(legacy_task_id, nil uuid),
--        source_position) WHERE origin = 'MIGRATION_BASELINE' (one row per changed row per re-baseline; a re-run of the
--        same re-baseline hits the same key). The two keys are independent: a re-baseline row never collides with a
--        shadow fact row at the same position.
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS planner.planner_post_seal_change (
    post_seal_change_id   UUID PRIMARY KEY,
    legacy_day_id         UUID NOT NULL,
    legacy_task_id        UUID,
    source_position       BIGINT NOT NULL,
    cause                 TEXT NOT NULL,
    row_sha256_before     TEXT,
    row_sha256_after      TEXT NOT NULL,
    origin                TEXT NOT NULL,
    migrated_at           TIMESTAMPTZ,
    recorded_at           TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_planner_post_seal_change_source_position CHECK (source_position >= 1),
    CONSTRAINT chk_planner_post_seal_change_cause CHECK (cause IN (
        'provisioned', 'task_status_set', 'rest_day', 'carryover', 'sealed', 'reconciled', 'appended', 'imported',
        'rebaselined')),
    -- a fact row (LIVE_TAIL) carries its fact cause; a backfill row (MIGRATION_BASELINE) is always 'rebaselined'
    CONSTRAINT chk_planner_post_seal_change_rebaselined
        CHECK ((cause = 'rebaselined') = (origin = 'MIGRATION_BASELINE')),
    CONSTRAINT chk_planner_post_seal_change_row_sha256_before
        CHECK (row_sha256_before IS NULL OR row_sha256_before ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_planner_post_seal_change_row_sha256_after CHECK (row_sha256_after ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_planner_post_seal_change_origin CHECK (origin IN ('MIGRATION_BASELINE', 'LIVE_TAIL')),
    CONSTRAINT chk_planner_post_seal_change_migrated_at CHECK (origin <> 'MIGRATION_BASELINE' OR migrated_at IS NOT NULL)
);
-- D-W8-A-15 per-origin keys (see the section header): a shadow fact row per (day, fact position); a re-baseline row per
-- (day, row, watermark), the day row itself keyed by the nil uuid.
CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_post_seal_change_live_tail_position
    ON planner.planner_post_seal_change (legacy_day_id, source_position)
    WHERE origin = 'LIVE_TAIL';
CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_post_seal_change_rebaseline_row_position
    ON planner.planner_post_seal_change
        (legacy_day_id, (COALESCE(legacy_task_id, '00000000-0000-0000-0000-000000000000'::uuid)), source_position)
    WHERE origin = 'MIGRATION_BASELINE';

-- ===========================================================================================
-- 5. planner_unmapped — the quarantine of task topic keys that did not resolve at the attributed curriculum pin (T9):
--    the mirror row is still written with a NULL curriculum_topic_id; this row counts it, never drops it. Append-only.
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS planner.planner_unmapped (
    unmapped_id        UUID PRIMARY KEY,
    run_key            TEXT NOT NULL,
    user_id            UUID NOT NULL,
    legacy_task_id     UUID NOT NULL,
    topic_key_sha256   TEXT NOT NULL,
    outcome            TEXT NOT NULL,
    recorded_at        TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_planner_unmapped_run_key CHECK (char_length(run_key) BETWEEN 1 AND 200),
    CONSTRAINT chk_planner_unmapped_topic_key_sha256 CHECK (topic_key_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_planner_unmapped_outcome CHECK (outcome IN ('UNKNOWN_KEY', 'NOT_IN_VERSION', 'AMBIGUOUS'))
);
CREATE INDEX IF NOT EXISTS idx_planner_unmapped_run ON planner.planner_unmapped (run_key, user_id);

-- ===========================================================================================
-- 6. Backfill runs and per-learner checkpoints
--    watermark = {plannerStream, plannerFactStream}: the learner's two per-stream positions read in the same snapshot
--    as the learner's baseline rows (T6). The shadow's cursor base is plannerFactStream.
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS planner.planner_backfill_run (
    run_key          TEXT PRIMARY KEY,
    status           TEXT NOT NULL,
    imported_count   INTEGER NOT NULL,
    rejected_count   INTEGER NOT NULL,
    started_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    completed_at     TIMESTAMPTZ,
    CONSTRAINT chk_planner_backfill_run_run_key CHECK (char_length(run_key) BETWEEN 1 AND 200),
    CONSTRAINT chk_planner_backfill_run_status CHECK (status IN ('in_progress', 'completed')),
    CONSTRAINT chk_planner_backfill_run_completed CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
    CONSTRAINT chk_planner_backfill_run_counts CHECK (imported_count >= 0 AND rejected_count >= 0)
);

CREATE TABLE IF NOT EXISTS planner.planner_backfill_checkpoint (
    run_key            TEXT NOT NULL,
    user_id            UUID NOT NULL,
    status             TEXT NOT NULL,
    rejection_reason   TEXT,
    watermark          JSONB NOT NULL,
    started_at         TIMESTAMPTZ NOT NULL,
    updated_at         TIMESTAMPTZ NOT NULL,
    completed_at       TIMESTAMPTZ,
    CONSTRAINT pk_planner_backfill_checkpoint PRIMARY KEY (run_key, user_id),
    CONSTRAINT fk_planner_backfill_checkpoint_run
        FOREIGN KEY (run_key) REFERENCES planner.planner_backfill_run (run_key),
    CONSTRAINT chk_planner_backfill_checkpoint_status CHECK (status IN ('in_progress', 'completed', 'rejected')),
    CONSTRAINT chk_planner_backfill_checkpoint_rejection_reason
        CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL)
               AND (rejection_reason IS NULL OR rejection_reason IN (
                   'NO_BASELINE', 'ELIGIBILITY_NOT_ESTABLISHED', 'INELIGIBLE', 'INTEGRITY_VIOLATION'))),
    CONSTRAINT chk_planner_backfill_checkpoint_completed CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
    CONSTRAINT chk_planner_backfill_checkpoint_watermark CHECK (
        CASE WHEN jsonb_typeof(watermark) <> 'object' THEN false
             WHEN watermark - ARRAY['plannerStream', 'plannerFactStream'] <> '{}'::jsonb THEN false
             WHEN jsonb_typeof(watermark -> 'plannerStream') IS DISTINCT FROM 'number'
                  OR jsonb_typeof(watermark -> 'plannerFactStream') IS DISTINCT FROM 'number' THEN false
             ELSE (watermark ->> 'plannerStream')::numeric >= 0
                  AND (watermark ->> 'plannerStream')::numeric = trunc((watermark ->> 'plannerStream')::numeric)
                  AND (watermark ->> 'plannerFactStream')::numeric >= 0
                  AND (watermark ->> 'plannerFactStream')::numeric = trunc((watermark ->> 'plannerFactStream')::numeric)
        END)
);
CREATE INDEX IF NOT EXISTS idx_planner_backfill_checkpoint_user ON planner.planner_backfill_checkpoint (user_id, status);

-- ===========================================================================================
-- 7. Shadow consumer state: incidents (append-only), one apply cursor per learner, receipts (append-only), parity
--    reports (append-only). Mutable / insertable ONLY through the functions of section 9.
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS planner.planner_parity_incident (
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
    CONSTRAINT chk_planner_parity_incident_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64 AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_planner_parity_incident_stream_key CHECK (stream_key = user_id::text),
    CONSTRAINT chk_planner_parity_incident_kind CHECK (kind IN (
        'INVALID_FACT', 'STALE_PRIOR_STATE', 'DOMAIN_RULE_DIVERGENCE', 'APPLY_REJECTED', 'EFFECT_MISMATCH',
        'UNEXPECTED_FAILURE', 'SEQUENCE_GAP', 'REPLAY_CONFLICT')),
    CONSTRAINT chk_planner_parity_incident_stream_position CHECK (stream_position IS NULL OR stream_position >= 1),
    CONSTRAINT chk_planner_parity_incident_event_type CHECK (event_type IS NULL OR event_type IN (
        'planner.program-day.state.changed', 'planner.task.state.changed')),
    CONSTRAINT chk_planner_parity_incident_detail CHECK (char_length(detail) BETWEEN 1 AND 2000),
    CONSTRAINT chk_planner_parity_incident_refs CHECK (cardinality(refs) <= 200),
    CONSTRAINT chk_planner_parity_incident_payload_digest
        CHECK (payload_digest IS NULL OR payload_digest ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS idx_planner_parity_incident_stream
    ON planner.planner_parity_incident (consumer_name, stream_key, recorded_at);

-- One cursor per (consumer, learner). OPEN = applying; HOLDING = a sequence gap is being waited out (bounded by
-- kpss.platform.planner.shadow.max-hold-passes, counted in hold_passes); HALTED = an incident stopped the stream until a
-- re-baseline rebases it.
CREATE TABLE IF NOT EXISTS planner.planner_apply_cursor (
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
    CONSTRAINT pk_planner_apply_cursor PRIMARY KEY (consumer_name, stream_key),
    CONSTRAINT chk_planner_apply_cursor_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64 AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_planner_apply_cursor_stream_key CHECK (stream_key = user_id::text),
    CONSTRAINT chk_planner_apply_cursor_base_run_key CHECK (char_length(base_run_key) BETWEEN 1 AND 200),
    CONSTRAINT chk_planner_apply_cursor_base_watermark CHECK (base_watermark >= 0),
    CONSTRAINT chk_planner_apply_cursor_applied_sequence CHECK (applied_sequence >= base_watermark),
    CONSTRAINT chk_planner_apply_cursor_status CHECK (status IN ('OPEN', 'HOLDING', 'HALTED')),
    CONSTRAINT chk_planner_apply_cursor_holding
        CHECK ((status = 'HOLDING') = (holding_since IS NOT NULL) AND (status = 'HOLDING' OR hold_passes = 0)
               AND hold_passes >= 0),
    CONSTRAINT chk_planner_apply_cursor_halt CHECK ((status = 'HALTED') = (halted_incident_id IS NOT NULL)),
    CONSTRAINT chk_planner_apply_cursor_counts CHECK (applied_count >= 0 AND rebase_count >= 0),
    CONSTRAINT fk_planner_apply_cursor_halted_incident
        FOREIGN KEY (halted_incident_id) REFERENCES planner.planner_parity_incident (id)
);

CREATE TABLE IF NOT EXISTS planner.planner_shadow_receipt (
    consumer_name     TEXT NOT NULL,
    event_id          UUID NOT NULL,
    stream_key        TEXT NOT NULL,
    user_id           UUID NOT NULL,
    stream_position   BIGINT NOT NULL,
    event_type        TEXT NOT NULL,
    payload_digest    TEXT NOT NULL,
    occurred_at       TIMESTAMPTZ NOT NULL,
    consumed_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_planner_shadow_receipt PRIMARY KEY (consumer_name, event_id),
    CONSTRAINT uq_planner_shadow_receipt_position UNIQUE (consumer_name, stream_key, stream_position),
    CONSTRAINT chk_planner_shadow_receipt_stream_key CHECK (stream_key = user_id::text),
    CONSTRAINT chk_planner_shadow_receipt_stream_position CHECK (stream_position >= 1),
    CONSTRAINT chk_planner_shadow_receipt_event_type CHECK (event_type IN (
        'planner.program-day.state.changed', 'planner.task.state.changed')),
    CONSTRAINT chk_planner_shadow_receipt_payload_digest CHECK (payload_digest ~ '^[0-9a-f]{64}$'),
    CONSTRAINT fk_planner_shadow_receipt_cursor
        FOREIGN KEY (consumer_name, stream_key) REFERENCES planner.planner_apply_cursor (consumer_name, stream_key)
);
CREATE INDEX IF NOT EXISTS idx_planner_shadow_receipt_user ON planner.planner_shadow_receipt (user_id, stream_position);

-- Never CLEAN over zero compared learners: zero compared is NO_COMPARABLE_LEARNERS.
CREATE TABLE IF NOT EXISTS planner.planner_parity_report (
    id                   UUID PRIMARY KEY,
    verdict              TEXT NOT NULL,
    compared_count       INTEGER NOT NULL,
    not_compared_count   INTEGER NOT NULL,
    drift_count          INTEGER NOT NULL,
    summary              JSONB NOT NULL,
    artifact_sha256      TEXT,
    recorded_at          TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_planner_parity_report_verdict CHECK (verdict IN ('CLEAN', 'DRIFT', 'NO_COMPARABLE_LEARNERS')),
    CONSTRAINT chk_planner_parity_report_counts
        CHECK (compared_count >= 0 AND not_compared_count >= 0 AND drift_count >= 0),
    CONSTRAINT chk_planner_parity_report_no_comparable CHECK ((verdict = 'NO_COMPARABLE_LEARNERS') = (compared_count = 0)),
    CONSTRAINT chk_planner_parity_report_drift CHECK ((verdict = 'DRIFT') = (drift_count > 0)),
    CONSTRAINT chk_planner_parity_report_summary
        CHECK (jsonb_typeof(summary) = 'object' AND pg_column_size(summary) <= 262144),
    CONSTRAINT chk_planner_parity_report_artifact_sha256
        CHECK (artifact_sha256 IS NULL OR artifact_sha256 ~ '^[0-9a-f]{64}$')
);

-- ===========================================================================================
-- 8. Append-only enforcement — even for the schema owner (SQLSTATE PS000)
-- ===========================================================================================
CREATE OR REPLACE FUNCTION planner.planner_reject_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION 'planner.% is append-only: % is rejected (W8-A)', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'PS000';
END;
$$;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'planner_sealed_day', 'planner_post_seal_change', 'planner_unmapped', 'planner_parity_incident',
        'planner_shadow_receipt', 'planner_parity_report']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON planner.%I', 'trg_' || t || '_append_only', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON planner.%I'
                || ' FOR EACH ROW EXECUTE FUNCTION planner.planner_reject_mutation()',
            'trg_' || t || '_append_only', t);
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON planner.%I', 'trg_' || t || '_no_truncate', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON planner.%I'
                || ' FOR EACH STATEMENT EXECUTE FUNCTION planner.planner_reject_mutation()',
            'trg_' || t || '_no_truncate', t);
    END LOOP;
END
$$;

-- planner_post_seal_change writer rule (SQLSTATE 42501): the runtime role appends only LIVE_TAIL rows, the backfill role
-- only MIGRATION_BASELINE rows. A caller is told apart by its V020 grants, not by its name (a login inheriting either role
-- is held to the same rule): only the backfill may INSERT a checkpoint, only the runtime may EXECUTE the claim path. A
-- caller holding both (the schema owner, a superuser) is not restricted here; the CHECKs above still apply to it.
CREATE OR REPLACE FUNCTION planner.planner_post_seal_change_writer_rule()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_backfill boolean := pg_catalog.has_table_privilege('planner.planner_backfill_checkpoint', 'INSERT');
    v_runtime  boolean := pg_catalog.has_function_privilege('planner.planner_shadow_claim_cursor(text, uuid)', 'EXECUTE');
BEGIN
    IF v_backfill AND NOT v_runtime AND NEW.origin IS DISTINCT FROM 'MIGRATION_BASELINE' THEN
        RAISE EXCEPTION 'the planner backfill appends only MIGRATION_BASELINE post-seal rows (W8-A)'
            USING ERRCODE = '42501';
    END IF;
    IF v_runtime AND NOT v_backfill AND NEW.origin IS DISTINCT FROM 'LIVE_TAIL' THEN
        RAISE EXCEPTION 'the planner runtime appends only LIVE_TAIL post-seal rows (W8-A)'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_planner_post_seal_change_writer ON planner.planner_post_seal_change;
CREATE TRIGGER trg_planner_post_seal_change_writer BEFORE INSERT ON planner.planner_post_seal_change
    FOR EACH ROW EXECUTE FUNCTION planner.planner_post_seal_change_writer_rule();

-- ===========================================================================================
-- 9. The sanctioned shadow write paths (SECURITY DEFINER, pinned search_path, fully qualified names, no dynamic SQL;
--    V018 / V019 pattern). SQLSTATEs: PS001 not settled / no completed backfill for the learner, PS002 rebase would
--    move back, PS003 stream not open, PS004 stream halted, PS005 not applied + 1, PS009 invalid argument.
-- ===========================================================================================

-- "Latest completed" checkpoint of a learner = the completed checkpoint with the highest plannerFactStream position
-- (ties: latest completed_at, then run_key). A rejected checkpoint is never a base.
CREATE OR REPLACE FUNCTION planner.planner_shadow_require_settled(p_user_id uuid, p_base_run_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_latest text;
BEGIN
    IF EXISTS (SELECT 1 FROM planner.planner_backfill_checkpoint
                WHERE user_id = p_user_id AND status = 'in_progress') THEN
        RAISE EXCEPTION 'a planner backfill is in progress for the learner' USING ERRCODE = 'PS001';
    END IF;
    SELECT b.run_key INTO v_latest
      FROM planner.planner_backfill_checkpoint b
     WHERE b.user_id = p_user_id AND b.status = 'completed'
     ORDER BY (b.watermark ->> 'plannerFactStream')::bigint DESC, b.completed_at DESC, b.run_key DESC
     LIMIT 1;
    IF v_latest IS DISTINCT FROM p_base_run_key THEN
        RAISE EXCEPTION 'the learner stream is not based on the latest completed backfill; re-open it'
            USING ERRCODE = 'PS001';
    END IF;
END;
$$;

-- Open the learner's stream at its latest completed checkpoint (the backfill watermark), or rebase it onto a newer
-- one (resume after a re-baseline: every fact <= the new watermark is in the re-imported state).
CREATE OR REPLACE FUNCTION planner.planner_shadow_open_cursor(p_consumer_name text, p_user_id uuid)
RETURNS planner.planner_apply_cursor
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_consumer  text := coalesce(p_consumer_name, '');
    v_stream    text;
    v_run_key   text;
    v_watermark bigint;
    v_cursor    planner.planner_apply_cursor;
BEGIN
    IF char_length(v_consumer) < 3 OR char_length(v_consumer) > 64 OR v_consumer !~ '^[a-z0-9][a-z0-9._-]*$'
       OR p_user_id IS NULL THEN
        RAISE EXCEPTION 'invalid shadow consumer name or learner' USING ERRCODE = 'PS009';
    END IF;
    v_stream := p_user_id::text;

    IF EXISTS (SELECT 1 FROM planner.planner_backfill_checkpoint
                WHERE user_id = p_user_id AND status = 'in_progress') THEN
        RAISE EXCEPTION 'a planner backfill is in progress for the learner' USING ERRCODE = 'PS001';
    END IF;
    SELECT b.run_key, (b.watermark ->> 'plannerFactStream')::bigint INTO v_run_key, v_watermark
      FROM planner.planner_backfill_checkpoint b
     WHERE b.user_id = p_user_id AND b.status = 'completed'
     ORDER BY (b.watermark ->> 'plannerFactStream')::bigint DESC, b.completed_at DESC, b.run_key DESC
     LIMIT 1;
    IF v_run_key IS NULL THEN
        RAISE EXCEPTION 'no completed planner backfill for the learner' USING ERRCODE = 'PS001';
    END IF;

    SELECT * INTO v_cursor
      FROM planner.planner_apply_cursor c
     WHERE c.consumer_name = v_consumer AND c.stream_key = v_stream
       FOR UPDATE;

    IF NOT FOUND THEN
        INSERT INTO planner.planner_apply_cursor (
            consumer_name, stream_key, user_id, base_run_key, base_watermark, applied_sequence, last_event_id, status,
            holding_since, hold_passes, halted_incident_id, applied_count, rebase_count, opened_at, updated_at)
        VALUES (v_consumer, v_stream, p_user_id, v_run_key, v_watermark, v_watermark, NULL, 'OPEN',
                NULL, 0, NULL, 0, 0, now(), now())
        ON CONFLICT (consumer_name, stream_key) DO NOTHING;
        SELECT * INTO v_cursor
          FROM planner.planner_apply_cursor c
         WHERE c.consumer_name = v_consumer AND c.stream_key = v_stream
           FOR UPDATE;
        RETURN v_cursor;
    END IF;

    IF v_cursor.base_run_key = v_run_key THEN
        RETURN v_cursor;
    END IF;

    IF v_watermark < v_cursor.applied_sequence THEN
        RAISE EXCEPTION 'the latest completed backfill watermark is below the applied sequence'
            USING ERRCODE = 'PS002';
    END IF;

    UPDATE planner.planner_apply_cursor c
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
CREATE OR REPLACE FUNCTION planner.planner_shadow_claim_cursor(p_consumer_name text, p_user_id uuid)
RETURNS planner.planner_apply_cursor
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor planner.planner_apply_cursor;
BEGIN
    SELECT * INTO v_cursor
      FROM planner.planner_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the learner stream is not open' USING ERRCODE = 'PS003';
    END IF;
    PERFORM planner.planner_shadow_require_settled(p_user_id, v_cursor.base_run_key);
    RETURN v_cursor;
END;
$$;

-- Receipt + cursor advance, strictly applied_sequence + 1, in the caller's transaction (the one that applied the fact).
-- A HOLDING stream whose gap has closed becomes OPEN again.
CREATE OR REPLACE FUNCTION planner.planner_shadow_record_applied(
    p_consumer_name    text,
    p_user_id          uuid,
    p_stream_position  bigint,
    p_event_id         uuid,
    p_event_type       text,
    p_payload_digest   text,
    p_occurred_at      timestamptz)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor planner.planner_apply_cursor;
BEGIN
    IF p_user_id IS NULL OR p_stream_position IS NULL OR p_event_id IS NULL OR p_event_type IS NULL
       OR p_payload_digest IS NULL OR p_occurred_at IS NULL THEN
        RAISE EXCEPTION 'a shadow receipt needs every value' USING ERRCODE = 'PS009';
    END IF;

    SELECT * INTO v_cursor
      FROM planner.planner_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the learner stream is not open' USING ERRCODE = 'PS003';
    END IF;
    IF v_cursor.status = 'HALTED' THEN
        RAISE EXCEPTION 'the learner stream is halted' USING ERRCODE = 'PS004';
    END IF;
    PERFORM planner.planner_shadow_require_settled(p_user_id, v_cursor.base_run_key);
    IF p_stream_position <> v_cursor.applied_sequence + 1 THEN
        RAISE EXCEPTION 'a shadow receipt must be for applied_sequence + 1' USING ERRCODE = 'PS005';
    END IF;

    INSERT INTO planner.planner_shadow_receipt (
        consumer_name, event_id, stream_key, user_id, stream_position, event_type, payload_digest, occurred_at,
        consumed_at)
    VALUES (p_consumer_name, p_event_id, p_user_id::text, p_user_id, p_stream_position, p_event_type,
            p_payload_digest, p_occurred_at, now());

    UPDATE planner.planner_apply_cursor c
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

-- One more pass of waiting out a sequence gap: OPEN -> HOLDING (holding_since set once), hold_passes + 1. Returns the
-- new hold_passes; the caller files SEQUENCE_GAP through planner_shadow_record_incident past its bound.
CREATE OR REPLACE FUNCTION planner.planner_shadow_record_hold(p_consumer_name text, p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor planner.planner_apply_cursor;
    v_passes integer;
BEGIN
    SELECT * INTO v_cursor
      FROM planner.planner_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the learner stream is not open' USING ERRCODE = 'PS003';
    END IF;
    IF v_cursor.status = 'HALTED' THEN
        RAISE EXCEPTION 'the learner stream is halted' USING ERRCODE = 'PS004';
    END IF;
    PERFORM planner.planner_shadow_require_settled(p_user_id, v_cursor.base_run_key);

    UPDATE planner.planner_apply_cursor c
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
CREATE OR REPLACE FUNCTION planner.planner_shadow_record_incident(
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
    v_cursor planner.planner_apply_cursor;
    v_id     uuid := gen_random_uuid();
BEGIN
    SELECT * INTO v_cursor
      FROM planner.planner_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_user_id::text
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the learner stream is not open' USING ERRCODE = 'PS003';
    END IF;

    INSERT INTO planner.planner_parity_incident (
        id, consumer_name, stream_key, user_id, kind, stream_position, event_id, event_type, detail, refs,
        payload_digest, recorded_at)
    VALUES (v_id, p_consumer_name, p_user_id::text, p_user_id, p_kind, p_stream_position, p_event_id, p_event_type,
            p_detail, coalesce(p_refs, ARRAY[]::text[]), p_payload_digest, now());

    IF v_cursor.status <> 'HALTED' THEN
        UPDATE planner.planner_apply_cursor c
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

-- Append one reconciliation report (W8-K).
CREATE OR REPLACE FUNCTION planner.planner_record_parity_report(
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
    INSERT INTO planner.planner_parity_report (
        id, verdict, compared_count, not_compared_count, drift_count, summary, artifact_sha256, recorded_at)
    VALUES (v_id, p_verdict, p_compared_count, p_not_compared_count, p_drift_count, p_summary, p_artifact_sha256, now());
    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION planner.planner_reject_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION planner.planner_post_seal_change_writer_rule() FROM PUBLIC;
REVOKE ALL ON FUNCTION planner.planner_shadow_require_settled(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION planner.planner_shadow_open_cursor(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION planner.planner_shadow_claim_cursor(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION planner.planner_shadow_record_applied(text, uuid, bigint, uuid, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION planner.planner_shadow_record_hold(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION planner.planner_shadow_record_incident(
    text, uuid, text, bigint, uuid, text, text, text[], text) FROM PUBLIC;
REVOKE ALL ON FUNCTION planner.planner_record_parity_report(text, integer, integer, integer, jsonb, text) FROM PUBLIC;

-- ===========================================================================================
-- 10. Privileges (§M28 / §M9.6 R3) — conditional on the role already existing (V016 pattern)
-- ===========================================================================================
-- kpss_planner_app (runtime / shadow consumer / parity reports):
--   * planner_program_day, planner_task: SELECT + INSERT + UPDATE (full-state upserts; legacy has no delete writer);
--   * planner_sealed_day, planner_post_seal_change, planner_unmapped: SELECT + INSERT (append-only: no UPDATE / DELETE
--     grant, and the trigger rejects them even for the owner; on planner_post_seal_change only LIVE_TAIL rows);
--   * planner_backfill_run, planner_backfill_checkpoint: SELECT only (written by the backfill role);
--   * the four shadow tables: SELECT only — written through EXECUTE on the six write paths above.
-- kpss_planner_backfill (import only, W8-E; never the shadow):
--   * planner_program_day, planner_task: SELECT + INSERT + UPDATE (idempotent per run key; no DELETE);
--   * planner_sealed_day, planner_post_seal_change, planner_unmapped: SELECT + INSERT (append-only for this role too;
--     on planner_post_seal_change only MIGRATION_BASELINE 'rebaselined' rows, trg_planner_post_seal_change_writer:
--     a re-baseline that overwrites a sealed day changed after its seal must log it, or T7 / W8-K check 3 break);
--   * planner_backfill_run, planner_backfill_checkpoint: SELECT + INSERT + UPDATE (the checkpoint advances);
--   * nothing on the four shadow tables and no EXECUTE on any function: the learner cursor is opened at the newest
--     completed checkpoint by the shadow consumer (runtime role, planner_shadow_open_cursor).
-- Neither role gets TRUNCATE, REFERENCES, TRIGGER, DDL, or any grant outside this schema.
DO $$
DECLARE
    mirrors TEXT[] := ARRAY['planner_program_day', 'planner_task'];
    runtime_append_only TEXT[] := ARRAY['planner_sealed_day', 'planner_post_seal_change', 'planner_unmapped'];
    backfill_append_only TEXT[] := ARRAY['planner_sealed_day', 'planner_post_seal_change', 'planner_unmapped'];
    backfill_state TEXT[] := ARRAY['planner_backfill_run', 'planner_backfill_checkpoint'];
    shadow_state TEXT[] := ARRAY[
        'planner_parity_incident', 'planner_apply_cursor', 'planner_shadow_receipt', 'planner_parity_report'];
    t TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_planner_app') THEN
        GRANT USAGE ON SCHEMA planner TO kpss_planner_app;
        FOREACH t IN ARRAY mirrors LOOP
            EXECUTE format('GRANT SELECT, INSERT, UPDATE ON planner.%I TO kpss_planner_app', t);
        END LOOP;
        FOREACH t IN ARRAY runtime_append_only LOOP
            EXECUTE format('GRANT SELECT, INSERT ON planner.%I TO kpss_planner_app', t);
        END LOOP;
        FOREACH t IN ARRAY backfill_state || shadow_state LOOP
            EXECUTE format('GRANT SELECT ON planner.%I TO kpss_planner_app', t);
        END LOOP;
        GRANT EXECUTE ON FUNCTION
            planner.planner_shadow_open_cursor(text, uuid),
            planner.planner_shadow_claim_cursor(text, uuid),
            planner.planner_shadow_record_applied(text, uuid, bigint, uuid, text, text, timestamptz),
            planner.planner_shadow_record_hold(text, uuid),
            planner.planner_shadow_record_incident(text, uuid, text, bigint, uuid, text, text, text[], text),
            planner.planner_record_parity_report(text, integer, integer, integer, jsonb, text)
            TO kpss_planner_app;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_planner_backfill') THEN
        GRANT USAGE ON SCHEMA planner TO kpss_planner_backfill;
        FOREACH t IN ARRAY mirrors LOOP
            EXECUTE format('GRANT SELECT, INSERT, UPDATE ON planner.%I TO kpss_planner_backfill', t);
        END LOOP;
        FOREACH t IN ARRAY backfill_append_only LOOP
            EXECUTE format('GRANT SELECT, INSERT ON planner.%I TO kpss_planner_backfill', t);
        END LOOP;
        FOREACH t IN ARRAY backfill_state LOOP
            EXECUTE format('GRANT SELECT, INSERT, UPDATE ON planner.%I TO kpss_planner_backfill', t);
        END LOOP;
    END IF;
END
$$;
