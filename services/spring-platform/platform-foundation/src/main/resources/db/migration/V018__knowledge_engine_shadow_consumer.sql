-- KPSS-OS Spring platform — Knowledge Engine SHADOW CONSUMER state
-- (MIGRATION_ROADMAP §M15.1 / §M8, Wave 5 W5-H; WAVE5_KE_QB_PLAN §2.3 as corrected by
-- WAVE5_EXECUTION_BRIEF §1 C1 / C10 and §7 W1-4, W3-4, W3-8, W4-2..W4-6, W5-1..W5-4).
--
-- FORWARD-ONLY. V001-V017 are NEVER edited (checksum / history stability).
--
-- WHAT THIS MIGRATION ADDS (all in the Knowledge Engine's OWN schema, NON-AUTHORITATIVE — Core stays
-- the authoring authority; the consumer only mirrors Core's ordered authoring facts):
--   1. knowledge_engine_shadow_receipt — the durable, APPEND-ONLY consumer receipt keyed by
--      (consumer_name, event_id) and unique per (consumer_name, stream_key, sequence): a fact is
--      receipted in the SAME transaction as its apply, so a redelivery is a no-op and a fact is never
--      applied twice. Stable identifiers, a payload digest and counts only — never a body.
--   2. knowledge_engine_apply_cursor — one row per (consumer, stream): the completed backfill run the
--      stream is based on (base_run_key / base_watermark), the last applied global stream sequence
--      (applied_sequence), and whether the stream is active or halted on a parity incident. It is the
--      shadow's OWN apply cursor (brief §7 W3-8: concept-usability readiness follows it).
--   3. parity_incident — the APPEND-ONLY record of every fact the consumer could not reproduce
--      (every typed apply incident kind incl. UNEXPECTED_FAILURE, brief §7 W5-1) and of the stream
--      breaches the consumer itself detects (a sequence gap, a conflicting replay). Writing one halts
--      the stream; keys, codes and digests only — never row values or bodies.
--   4. parity_report — the APPEND-ONLY watermark reconciliation report (written by W5-I).
--   5. SECURITY DEFINER functions — the ONLY write paths into 1-4 (V006 precedent: owned by the schema
--      authority, pinned search_path, validated inputs, no dynamic SQL, PUBLIC EXECUTE revoked):
--        shadow_open_cursor      — open the stream at the latest completed backfill watermark, or
--                                  REBASE it onto a newer completed backfill (resume after re-backfill);
--        shadow_claim_cursor     — lock the cursor row for the rest of the caller's transaction (refused
--                                  while a backfill is in progress or a newer completed run exists);
--        shadow_record_applied   — receipt + cursor advance, strictly applied_sequence + 1 (same refusal);
--        shadow_record_incident  — persist an incident and halt the stream;
--        record_parity_report    — append one reconciliation report.
--
-- PRIVILEGES (conditional on the role existing, as in V016):
--   kpss_knowledge_engine_app (runtime / shadow consumer): SELECT on the four tables, EXECUTE on the
--     five functions — NO raw INSERT / UPDATE / DELETE / TRUNCATE on any of them;
--   kpss_knowledge_engine_backfill: UNCHANGED (no grant on any V018 object).
--
-- STILL: no cutover, no writer switch, no authoritative route; the consumer is not wired into the
-- application (tests assemble it). Local PostgreSQL only.

-- ===========================================================================================
-- 1. Parity incidents (append-only)
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS knowledge_engine.parity_incident (
    id              UUID PRIMARY KEY,
    consumer_name   TEXT NOT NULL,
    stream_key      TEXT NOT NULL,
    kind            TEXT NOT NULL,
    sequence        BIGINT,
    event_id        UUID,
    op              TEXT,
    detail          TEXT NOT NULL,
    row_ids         TEXT[] NOT NULL,
    payload_digest  TEXT,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_parity_incident_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64 AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_parity_incident_stream_key
        CHECK (char_length(stream_key) BETWEEN 1 AND 64 AND stream_key ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_parity_incident_kind CHECK (kind IN (
        'INVALID_FACT', 'AUTHORIZATION_DENIED', 'STALE_PRIOR_STATE', 'DOMAIN_RULE_DIVERGENCE',
        'APPLY_REJECTED', 'EFFECT_MISMATCH', 'PUBLICATION_MISMATCH', 'UNEXPECTED_FAILURE',
        'SEQUENCE_GAP', 'REPLAY_CONFLICT')),
    CONSTRAINT chk_parity_incident_sequence CHECK (sequence IS NULL OR sequence >= 1),
    CONSTRAINT chk_parity_incident_op CHECK (op IS NULL OR op IN (
        'concept.create', 'concept.add_alias', 'concept.rename', 'concept.merge', 'concept.split',
        'concept.deprecate', 'concept.redirect', 'fact_node.create', 'fact_node.create_version',
        'fact_node.approve_version', 'fact_node.promote_version', 'block.create', 'block.create_version',
        'block.promote_update_version', 'lifecycle.transition', 'page.compose', 'page.append_block',
        'edge.propose', 'review.submit_outcome', 'review.assert_exit', 'validation.run',
        'governance.propose_rfc', 'governance.advance_rfc_stage', 'governance.record_adr',
        'governance.grant_exception', 'governance.grant_override', 'governance.transfer_ownership',
        'governance.record_audit_log')),
    CONSTRAINT chk_parity_incident_detail CHECK (char_length(detail) BETWEEN 1 AND 2000),
    CONSTRAINT chk_parity_incident_row_ids CHECK (cardinality(row_ids) <= 200),
    CONSTRAINT chk_parity_incident_payload_digest
        CHECK (payload_digest IS NULL OR payload_digest ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS idx_parity_incident_stream
    ON knowledge_engine.parity_incident (consumer_name, stream_key, recorded_at);

-- ===========================================================================================
-- 2. Apply cursor (one row per consumer + stream; mutable ONLY through the functions below)
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS knowledge_engine.knowledge_engine_apply_cursor (
    consumer_name           TEXT NOT NULL,
    stream_key              TEXT NOT NULL,
    base_run_key            TEXT NOT NULL,
    base_watermark          BIGINT NOT NULL,
    applied_sequence        BIGINT NOT NULL,
    last_event_id           UUID,
    status                  TEXT NOT NULL,
    halted_incident_id      UUID,
    applied_count           BIGINT NOT NULL,
    unresolved_actor_count  BIGINT NOT NULL,
    rebase_count            INTEGER NOT NULL,
    opened_at               TIMESTAMPTZ NOT NULL,
    updated_at              TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_knowledge_engine_apply_cursor PRIMARY KEY (consumer_name, stream_key),
    CONSTRAINT chk_ke_apply_cursor_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64 AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_ke_apply_cursor_stream_key
        CHECK (char_length(stream_key) BETWEEN 1 AND 64 AND stream_key ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_ke_apply_cursor_base_run_key CHECK (char_length(base_run_key) > 0),
    CONSTRAINT chk_ke_apply_cursor_base_watermark CHECK (base_watermark >= 0),
    CONSTRAINT chk_ke_apply_cursor_applied_sequence CHECK (applied_sequence >= base_watermark),
    CONSTRAINT chk_ke_apply_cursor_status CHECK (status IN ('active', 'halted')),
    CONSTRAINT chk_ke_apply_cursor_halt CHECK ((status = 'halted') = (halted_incident_id IS NOT NULL)),
    CONSTRAINT chk_ke_apply_cursor_counts
        CHECK (applied_count >= 0 AND unresolved_actor_count >= 0 AND unresolved_actor_count <= applied_count
               AND rebase_count >= 0),
    CONSTRAINT fk_ke_apply_cursor_halted_incident
        FOREIGN KEY (halted_incident_id) REFERENCES knowledge_engine.parity_incident (id)
);

-- ===========================================================================================
-- 3. Consumer receipts (append-only)
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS knowledge_engine.knowledge_engine_shadow_receipt (
    consumer_name     TEXT NOT NULL,
    event_id          UUID NOT NULL,
    stream_key        TEXT NOT NULL,
    sequence          BIGINT NOT NULL,
    op                TEXT NOT NULL,
    payload_digest    TEXT NOT NULL,
    verified_effects  INTEGER NOT NULL,
    minted_versions   INTEGER NOT NULL,
    actor_unresolved  BOOLEAN NOT NULL,
    occurred_at       TIMESTAMPTZ NOT NULL,
    consumed_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_knowledge_engine_shadow_receipt PRIMARY KEY (consumer_name, event_id),
    CONSTRAINT uq_knowledge_engine_shadow_receipt_sequence UNIQUE (consumer_name, stream_key, sequence),
    CONSTRAINT chk_ke_shadow_receipt_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64 AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_ke_shadow_receipt_sequence CHECK (sequence >= 1),
    CONSTRAINT chk_ke_shadow_receipt_op CHECK (op ~ '^[a-z_]+\.[a-z_]+$' AND char_length(op) <= 64),
    CONSTRAINT chk_ke_shadow_receipt_payload_digest CHECK (payload_digest ~ '^[0-9a-f]{64}$'),
    CONSTRAINT chk_ke_shadow_receipt_counts
        CHECK (verified_effects >= 1 AND minted_versions BETWEEN 0 AND 1),
    CONSTRAINT fk_ke_shadow_receipt_cursor
        FOREIGN KEY (consumer_name, stream_key)
        REFERENCES knowledge_engine.knowledge_engine_apply_cursor (consumer_name, stream_key)
);

-- ===========================================================================================
-- 4. Parity reports (append-only; written by the W5-I reconciler)
-- ===========================================================================================
CREATE TABLE IF NOT EXISTS knowledge_engine.parity_report (
    id                      UUID PRIMARY KEY,
    watermark               BIGINT NOT NULL,
    verdict                 TEXT NOT NULL,
    drift_count             INTEGER NOT NULL,
    known_difference_count  INTEGER NOT NULL,
    summary                 JSONB NOT NULL,
    artifact_sha256         TEXT,
    recorded_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_parity_report_watermark CHECK (watermark >= 0),
    CONSTRAINT chk_parity_report_verdict CHECK (verdict IN ('CLEAN', 'DRIFT')),
    CONSTRAINT chk_parity_report_counts CHECK (drift_count >= 0 AND known_difference_count >= 0),
    CONSTRAINT chk_parity_report_verdict_counts CHECK ((verdict = 'CLEAN') = (drift_count = 0)),
    CONSTRAINT chk_parity_report_summary
        CHECK (jsonb_typeof(summary) = 'object' AND pg_column_size(summary) <= 65536),
    CONSTRAINT chk_parity_report_artifact_sha256
        CHECK (artifact_sha256 IS NULL OR artifact_sha256 ~ '^[0-9a-f]{64}$')
);

-- ===========================================================================================
-- 5. Append-only enforcement of the evidence tables — even for the schema owner
-- ===========================================================================================
CREATE OR REPLACE FUNCTION knowledge_engine.reject_shadow_evidence_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION
        'knowledge_engine.% is append-only: % is rejected (W5-H shadow consumer evidence)', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'KS000';
END;
$$;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['knowledge_engine_shadow_receipt', 'parity_incident', 'parity_report']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON knowledge_engine.%I', 'trg_' || t || '_shadow_append_only', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON knowledge_engine.%I'
                || ' FOR EACH ROW EXECUTE FUNCTION knowledge_engine.reject_shadow_evidence_mutation()',
            'trg_' || t || '_shadow_append_only', t);
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON knowledge_engine.%I', 'trg_' || t || '_shadow_no_truncate', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON knowledge_engine.%I'
                || ' FOR EACH STATEMENT EXECUTE FUNCTION knowledge_engine.reject_shadow_evidence_mutation()',
            'trg_' || t || '_shadow_no_truncate', t);
    END LOOP;
END
$$;

-- ===========================================================================================
-- 6. The sanctioned write paths (SECURITY DEFINER, pinned search_path, fully qualified names)
-- ===========================================================================================

-- Open the stream, or rebase it onto a newer completed backfill.
--   * a backfill run in progress, or no completed run          -> KS001 (the shadow is not ready);
--   * no cursor yet                                             -> created at the latest completed
--                                                                  watermark (applied = watermark);
--   * cursor based on the latest completed run                  -> unchanged (halted stays halted);
--   * cursor based on an older run, latest watermark >= applied -> REBASED: applied = the new watermark,
--                                                                  active again (resume after re-backfill;
--                                                                  every fact <= the watermark is in the
--                                                                  re-imported snapshot);
--   * cursor based on an older run, latest watermark <  applied -> KS002 (a rebase may never move back).
-- "Latest completed" = the completed run with the highest watermark (ties: latest completed_at, then
-- run_key) — the same rule the concept-usability readiness read uses.
CREATE OR REPLACE FUNCTION knowledge_engine.shadow_open_cursor(p_consumer_name text, p_stream_key text)
RETURNS knowledge_engine.knowledge_engine_apply_cursor
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_consumer  text := coalesce(p_consumer_name, '');
    v_stream    text := coalesce(p_stream_key, '');
    v_run_key   text;
    v_watermark bigint;
    v_cursor    knowledge_engine.knowledge_engine_apply_cursor;
BEGIN
    IF char_length(v_consumer) < 3 OR char_length(v_consumer) > 64 OR v_consumer !~ '^[a-z0-9][a-z0-9._-]*$'
       OR char_length(v_stream) < 1 OR char_length(v_stream) > 64 OR v_stream !~ '^[a-z0-9][a-z0-9._-]*$' THEN
        RAISE EXCEPTION 'invalid shadow consumer / stream name' USING ERRCODE = 'KS009';
    END IF;

    IF EXISTS (SELECT 1 FROM knowledge_engine.backfill_checkpoint WHERE status = 'in_progress') THEN
        RAISE EXCEPTION 'a knowledge engine backfill run is in progress' USING ERRCODE = 'KS001';
    END IF;
    SELECT b.run_key, b.watermark INTO v_run_key, v_watermark
      FROM knowledge_engine.backfill_checkpoint b
     WHERE b.status = 'completed'
     ORDER BY b.watermark DESC, b.completed_at DESC, b.run_key DESC
     LIMIT 1;
    IF v_run_key IS NULL THEN
        RAISE EXCEPTION 'no completed knowledge engine backfill run' USING ERRCODE = 'KS001';
    END IF;

    SELECT * INTO v_cursor
      FROM knowledge_engine.knowledge_engine_apply_cursor c
     WHERE c.consumer_name = v_consumer AND c.stream_key = v_stream
       FOR UPDATE;

    IF NOT FOUND THEN
        INSERT INTO knowledge_engine.knowledge_engine_apply_cursor (
            consumer_name, stream_key, base_run_key, base_watermark, applied_sequence, last_event_id, status,
            halted_incident_id, applied_count, unresolved_actor_count, rebase_count, opened_at, updated_at)
        VALUES (v_consumer, v_stream, v_run_key, v_watermark, v_watermark, NULL, 'active',
                NULL, 0, 0, 0, now(), now())
        ON CONFLICT (consumer_name, stream_key) DO NOTHING;
        SELECT * INTO v_cursor
          FROM knowledge_engine.knowledge_engine_apply_cursor c
         WHERE c.consumer_name = v_consumer AND c.stream_key = v_stream
           FOR UPDATE;
        RETURN v_cursor;
    END IF;

    IF v_cursor.base_run_key = v_run_key THEN
        RETURN v_cursor;
    END IF;

    IF v_watermark < v_cursor.applied_sequence THEN
        RAISE EXCEPTION 'the latest completed backfill watermark is below the applied sequence'
            USING ERRCODE = 'KS002';
    END IF;

    UPDATE knowledge_engine.knowledge_engine_apply_cursor c
       SET base_run_key = v_run_key,
           base_watermark = v_watermark,
           applied_sequence = v_watermark,
           last_event_id = NULL,
           status = 'active',
           halted_incident_id = NULL,
           rebase_count = c.rebase_count + 1,
           updated_at = now()
     WHERE c.consumer_name = v_consumer AND c.stream_key = v_stream
    RETURNING * INTO v_cursor;
    RETURN v_cursor;
END;
$$;

-- KS001 unless the backfill state still matches the cursor: no backfill run in progress, and the cursor is based on
-- the latest completed run (the same "latest" rule as shadow_open_cursor). Re-checked per fact by the claim and the
-- receipt, so a backfill that starts — or completes — after a pass opened the stream stops that pass at the next fact
-- instead of interleaving consumer applies with the import (the next pass re-opens / rebases). A backfill whose
-- checkpoint row is not yet committed is invisible here: operators stop the consumer before re-backfilling, and the
-- backfill's own row-hash read-back keeps any remaining overlap fail-closed.
CREATE OR REPLACE FUNCTION knowledge_engine.shadow_require_backfill_settled(p_base_run_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_latest text;
BEGIN
    IF EXISTS (SELECT 1 FROM knowledge_engine.backfill_checkpoint WHERE status = 'in_progress') THEN
        RAISE EXCEPTION 'a knowledge engine backfill run is in progress' USING ERRCODE = 'KS001';
    END IF;
    SELECT b.run_key INTO v_latest
      FROM knowledge_engine.backfill_checkpoint b
     WHERE b.status = 'completed'
     ORDER BY b.watermark DESC, b.completed_at DESC, b.run_key DESC
     LIMIT 1;
    IF v_latest IS DISTINCT FROM p_base_run_key THEN
        RAISE EXCEPTION 'the stream is not based on the latest completed backfill run; re-open it'
            USING ERRCODE = 'KS001';
    END IF;
END;
$$;

-- Lock the cursor row for the rest of the caller's transaction (serialises consumers of one stream).
CREATE OR REPLACE FUNCTION knowledge_engine.shadow_claim_cursor(p_consumer_name text, p_stream_key text)
RETURNS knowledge_engine.knowledge_engine_apply_cursor
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor knowledge_engine.knowledge_engine_apply_cursor;
BEGIN
    SELECT * INTO v_cursor
      FROM knowledge_engine.knowledge_engine_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_stream_key
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the shadow stream is not open' USING ERRCODE = 'KS003';
    END IF;
    PERFORM knowledge_engine.shadow_require_backfill_settled(v_cursor.base_run_key);
    RETURN v_cursor;
END;
$$;

-- Receipt + cursor advance, in the caller's transaction (the same one that applied the fact).
CREATE OR REPLACE FUNCTION knowledge_engine.shadow_record_applied(
    p_consumer_name    text,
    p_stream_key       text,
    p_sequence         bigint,
    p_event_id         uuid,
    p_op               text,
    p_payload_digest   text,
    p_verified_effects integer,
    p_minted_versions  integer,
    p_actor_unresolved boolean,
    p_occurred_at      timestamptz)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor knowledge_engine.knowledge_engine_apply_cursor;
BEGIN
    IF p_sequence IS NULL OR p_event_id IS NULL OR p_op IS NULL OR p_payload_digest IS NULL
       OR p_verified_effects IS NULL OR p_minted_versions IS NULL OR p_actor_unresolved IS NULL
       OR p_occurred_at IS NULL THEN
        RAISE EXCEPTION 'a shadow receipt needs every value' USING ERRCODE = 'KS009';
    END IF;

    SELECT * INTO v_cursor
      FROM knowledge_engine.knowledge_engine_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_stream_key
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the shadow stream is not open' USING ERRCODE = 'KS003';
    END IF;
    IF v_cursor.status <> 'active' THEN
        RAISE EXCEPTION 'the shadow stream is halted' USING ERRCODE = 'KS004';
    END IF;
    PERFORM knowledge_engine.shadow_require_backfill_settled(v_cursor.base_run_key);
    IF p_sequence <> v_cursor.applied_sequence + 1 THEN
        RAISE EXCEPTION 'a shadow receipt must be for applied_sequence + 1' USING ERRCODE = 'KS005';
    END IF;

    INSERT INTO knowledge_engine.knowledge_engine_shadow_receipt (
        consumer_name, event_id, stream_key, sequence, op, payload_digest, verified_effects, minted_versions,
        actor_unresolved, occurred_at)
    VALUES (p_consumer_name, p_event_id, p_stream_key, p_sequence, p_op, p_payload_digest, p_verified_effects,
            p_minted_versions, p_actor_unresolved, p_occurred_at);

    UPDATE knowledge_engine.knowledge_engine_apply_cursor c
       SET applied_sequence = p_sequence,
           last_event_id = p_event_id,
           applied_count = c.applied_count + 1,
           unresolved_actor_count = c.unresolved_actor_count + CASE WHEN p_actor_unresolved THEN 1 ELSE 0 END,
           updated_at = now()
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_stream_key;

    RETURN p_sequence;
END;
$$;

-- Persist one incident and halt the stream (the first halting incident is kept on the cursor).
CREATE OR REPLACE FUNCTION knowledge_engine.shadow_record_incident(
    p_consumer_name  text,
    p_stream_key     text,
    p_kind           text,
    p_sequence       bigint,
    p_event_id       uuid,
    p_op             text,
    p_detail         text,
    p_row_ids        text[],
    p_payload_digest text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_cursor knowledge_engine.knowledge_engine_apply_cursor;
    v_id     uuid := gen_random_uuid();
BEGIN
    SELECT * INTO v_cursor
      FROM knowledge_engine.knowledge_engine_apply_cursor c
     WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_stream_key
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the shadow stream is not open' USING ERRCODE = 'KS003';
    END IF;

    INSERT INTO knowledge_engine.parity_incident (
        id, consumer_name, stream_key, kind, sequence, event_id, op, detail, row_ids, payload_digest)
    VALUES (v_id, p_consumer_name, p_stream_key, p_kind, p_sequence, p_event_id, p_op, p_detail,
            coalesce(p_row_ids, ARRAY[]::text[]), p_payload_digest);

    IF v_cursor.status = 'active' THEN
        UPDATE knowledge_engine.knowledge_engine_apply_cursor c
           SET status = 'halted',
               halted_incident_id = v_id,
               updated_at = now()
         WHERE c.consumer_name = p_consumer_name AND c.stream_key = p_stream_key;
    END IF;

    RETURN v_id;
END;
$$;

-- Append one watermark reconciliation report (W5-I).
CREATE OR REPLACE FUNCTION knowledge_engine.record_parity_report(
    p_watermark              bigint,
    p_verdict                text,
    p_drift_count            integer,
    p_known_difference_count integer,
    p_summary                jsonb,
    p_artifact_sha256        text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_id uuid := gen_random_uuid();
BEGIN
    INSERT INTO knowledge_engine.parity_report (
        id, watermark, verdict, drift_count, known_difference_count, summary, artifact_sha256)
    VALUES (v_id, p_watermark, p_verdict, p_drift_count, p_known_difference_count, p_summary, p_artifact_sha256);
    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION knowledge_engine.shadow_open_cursor(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION knowledge_engine.shadow_claim_cursor(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION knowledge_engine.shadow_record_applied(
    text, text, bigint, uuid, text, text, integer, integer, boolean, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION knowledge_engine.shadow_record_incident(
    text, text, text, bigint, uuid, text, text, text[], text) FROM PUBLIC;
REVOKE ALL ON FUNCTION knowledge_engine.record_parity_report(
    bigint, text, integer, integer, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION knowledge_engine.reject_shadow_evidence_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION knowledge_engine.shadow_require_backfill_settled(text) FROM PUBLIC;

-- ===========================================================================================
-- 7. Privileges — the runtime role reads and calls the functions; nothing else. The backfill role
--    is unchanged. A safe no-op when a role is absent.
-- ===========================================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_knowledge_engine_app') THEN
        GRANT SELECT ON knowledge_engine.knowledge_engine_shadow_receipt TO kpss_knowledge_engine_app;
        GRANT SELECT ON knowledge_engine.knowledge_engine_apply_cursor TO kpss_knowledge_engine_app;
        GRANT SELECT ON knowledge_engine.parity_incident TO kpss_knowledge_engine_app;
        GRANT SELECT ON knowledge_engine.parity_report TO kpss_knowledge_engine_app;
        GRANT EXECUTE ON FUNCTION
            knowledge_engine.shadow_open_cursor(text, text),
            knowledge_engine.shadow_claim_cursor(text, text),
            knowledge_engine.shadow_record_applied(
                text, text, bigint, uuid, text, text, integer, integer, boolean, timestamptz),
            knowledge_engine.shadow_record_incident(text, text, text, bigint, uuid, text, text, text[], text),
            knowledge_engine.record_parity_report(bigint, text, integer, integer, jsonb, text)
            TO kpss_knowledge_engine_app;
    END IF;
END
$$;
