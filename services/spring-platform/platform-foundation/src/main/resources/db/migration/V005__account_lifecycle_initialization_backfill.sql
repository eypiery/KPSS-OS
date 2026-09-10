-- KPSS-OS Spring platform — Account Lifecycle existing-user initialization / backfill baseline
-- (MIGRATION_ROADMAP §M12.2 / §M12.4 Stage 3 / §M32 / §M39, Wave 2 W2-C).
--
-- FORWARD-ONLY. V001 / V002 / V003 / V004 are NEVER edited (Flyway checksum + history
-- stability). This is the FIRST and ONLY W2-C migration.
--
-- WHAT THIS MIGRATION ADDS
--   1. `account_initialization_checkpoint` — a durable, Account-Lifecycle-OWNED checkpoint for
--      the restartable existing-user initialization batch. Stable batch identity, the last
--      durably-committed traversal boundary, progress counters, a one-way completion marker,
--      and an immutable binding to the validated enumeration view (a provider-neutral digest,
--      NOT a claim about real Supabase snapshot semantics). A trigger makes the row's
--      identity / binding immutable, its progress monotonic, and completion irreversible —
--      regardless of which role or path issues the UPDATE.
--   2. Three narrow SECURITY DEFINER checkpoint primitives —
--      `begin_initialization_batch`, `advance_initialization_checkpoint`,
--      `complete_initialization_batch` — owned by the migration / schema authority (never a
--      runtime role), each with a fixed pinned `search_path`, validated inputs, no
--      caller-controlled object names, and no dynamic SQL. `advance_*` STRUCTURALLY ties the
--      committed-index advance to the processed-count deltas, so the checkpoint can never
--      claim progress that its counters do not account for; `complete_*` refuses to finalize
--      a batch whose committed index is not the full enumeration total.
--   3. `reconcile_backfill_privileges()` — a deterministic, idempotent, parameterless
--      privilege-convergence seam for the DEDICATED, narrow backfill role
--      `kpss_account_lifecycle_backfill` (§M39 "narrow, temporary, audited, revocable"). It
--      converges BOTH missing AND excess privilege to the canonical minimal set: schema
--      USAGE + SELECT on the three tables + EXECUTE on `bootstrap_active_standing` and the
--      three checkpoint primitives + EXECUTE on itself. It NEVER grants raw standing / audit
--      / checkpoint DML, NEVER `apply_standing_transition` (a backfill only bootstraps a
--      baseline, it never imports lifecycle transitions), NEVER DDL / role admin / a sibling
--      schema.
--   4. An explicit fence that the ORDINARY runtime role `kpss_account_lifecycle_app` gains
--      NOTHING on the checkpoint objects merely because this migration created them.
--
-- REUSE, NOT A WEAKER PATH: the baseline write is the ACCEPTED W2-B primitive
-- `account_lifecycle.bootstrap_active_standing(uuid, text)` — INSERT active@0 + its one
-- immutable transition, ON CONFLICT DO NOTHING (an existing pending_deletion / terminated /
-- suspended standing is returned UNCHANGED — anti-resurrection, §M12.5 / risk R14). W2-C adds
-- no second standing-mutation path.
--
-- STILL: NO Supabase Auth call, NO service_role, NO auth.users access, NO real identities, NO
-- account command authority, NO authoritative `account.*` event producer, NO Stage-4 event
-- consumer, NO cutover. Account Lifecycle stays LEGACY_AUTHORITY / not provisioned /
-- non-authoritative. Local Testcontainers / local PostgreSQL is not external target
-- provisioning.

-- ---------------------------------------------------------------------------
-- 1. Durable initialization checkpoint (Account-Lifecycle-owned, own schema).
--
-- `source_view_token` binds a resumed batch to the SAME validated enumeration view: a
-- provider-neutral digest of the deduped, contradiction-checked (subject, classification)
-- set. A resume with a token that differs from the persisted one FAILS CLOSED before any new
-- mutation (`begin_initialization_batch`). It is LOCAL architecture evidence only.
--
-- The `processed_eligible + processed_excluded = last_committed_index` CHECK makes it
-- structurally impossible for the checkpoint to advance past identities it has not accounted
-- for; `last_committed_index <= total_identities` bounds it to the frozen enumeration total.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.account_initialization_checkpoint (
    batch_id              TEXT PRIMARY KEY,
    source_view_token     TEXT        NOT NULL,
    status                TEXT        NOT NULL DEFAULT 'in_progress',
    last_committed_index  BIGINT      NOT NULL DEFAULT 0,
    total_identities      BIGINT      NOT NULL DEFAULT 0,
    eligible_identities   BIGINT      NOT NULL DEFAULT 0,
    excluded_identities   BIGINT      NOT NULL DEFAULT 0,
    processed_eligible    BIGINT      NOT NULL DEFAULT 0,
    processed_excluded    BIGINT      NOT NULL DEFAULT 0,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at          TIMESTAMPTZ,
    CONSTRAINT chk_aic_status       CHECK (status IN ('in_progress', 'completed')),
    CONSTRAINT chk_aic_batch_id     CHECK (char_length(batch_id) BETWEEN 3 AND 64
                                           AND batch_id ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_aic_token        CHECK (char_length(source_view_token) BETWEEN 16 AND 128),
    CONSTRAINT chk_aic_index_range  CHECK (last_committed_index >= 0
                                           AND last_committed_index <= total_identities),
    CONSTRAINT chk_aic_totals       CHECK (total_identities >= 0
                                           AND eligible_identities >= 0
                                           AND excluded_identities >= 0
                                           AND eligible_identities + excluded_identities = total_identities),
    CONSTRAINT chk_aic_processed    CHECK (processed_eligible >= 0
                                           AND processed_excluded >= 0
                                           AND processed_eligible <= eligible_identities
                                           AND processed_excluded <= excluded_identities
                                           AND processed_eligible + processed_excluded = last_committed_index),
    CONSTRAINT chk_aic_completed_at CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

-- ---------------------------------------------------------------------------
-- Defence-in-depth guard: identity + enumeration binding are immutable, progress is
-- monotonic, completion is one-way — even for a mis-granted or schema-owner path.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.guard_initialization_checkpoint()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION
            'account_initialization_checkpoint is a durable checkpoint — rows are not deletable (MIGRATION_ROADMAP M12.4 Stage 3)'
            USING ERRCODE = 'AI005';
    END IF;

    IF NEW.batch_id <> OLD.batch_id
       OR NEW.source_view_token <> OLD.source_view_token
       OR NEW.total_identities <> OLD.total_identities
       OR NEW.eligible_identities <> OLD.eligible_identities
       OR NEW.excluded_identities <> OLD.excluded_identities
       OR NEW.created_at <> OLD.created_at THEN
        RAISE EXCEPTION
            'account_initialization_checkpoint identity / enumeration-view binding is immutable'
            USING ERRCODE = 'AI005';
    END IF;

    IF NEW.last_committed_index < OLD.last_committed_index THEN
        RAISE EXCEPTION
            'account_initialization_checkpoint progress cannot regress (% -> %)',
            OLD.last_committed_index, NEW.last_committed_index
            USING ERRCODE = 'AI005';
    END IF;

    IF OLD.status = 'completed'
       AND (NEW.status <> 'completed'
            OR NEW.last_committed_index <> OLD.last_committed_index
            OR NEW.processed_eligible <> OLD.processed_eligible
            OR NEW.processed_excluded <> OLD.processed_excluded) THEN
        RAISE EXCEPTION
            'a completed initialization batch is immutable and cannot be reopened'
            USING ERRCODE = 'AI005';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_account_initialization_checkpoint_guard
    ON account_lifecycle.account_initialization_checkpoint;
CREATE TRIGGER trg_account_initialization_checkpoint_guard
    BEFORE UPDATE OR DELETE ON account_lifecycle.account_initialization_checkpoint
    FOR EACH ROW EXECUTE FUNCTION account_lifecycle.guard_initialization_checkpoint();

-- ---------------------------------------------------------------------------
-- Primitive 1 — begin / resume a batch.
--   New batch          -> INSERT (status in_progress, index 0).
--   Resume in-progress -> return the row IFF the source-view token still matches; a mismatch
--                         RAISES 'AI003' (source drift) BEFORE the runner applies any new
--                         mutation.
--   Completed + match  -> return the completed row (the runner treats it as an immutable
--                         no-op — no duplicate effects).
--   Completed + drift  -> RAISE 'AI003' (the batch id was already finalized for a different
--                         enumeration view; it is not silently reused).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.begin_initialization_batch(
    p_batch_id           text,
    p_source_view_token  text,
    p_total_identities   bigint,
    p_eligible_identities bigint,
    p_excluded_identities bigint)
RETURNS SETOF account_lifecycle.account_initialization_checkpoint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_row account_lifecycle.account_initialization_checkpoint%ROWTYPE;
BEGIN
    IF p_batch_id IS NULL
       OR char_length(p_batch_id) < 3 OR char_length(p_batch_id) > 64
       OR p_batch_id !~ '^[a-z0-9][a-z0-9._-]*$' THEN
        RAISE EXCEPTION 'invalid initialization batch id' USING ERRCODE = 'AI002';
    END IF;
    IF p_source_view_token IS NULL
       OR char_length(p_source_view_token) < 16 OR char_length(p_source_view_token) > 128 THEN
        RAISE EXCEPTION 'invalid enumeration source-view token' USING ERRCODE = 'AI002';
    END IF;
    IF p_total_identities IS NULL OR p_eligible_identities IS NULL OR p_excluded_identities IS NULL
       OR p_total_identities < 0 OR p_eligible_identities < 0 OR p_excluded_identities < 0
       OR p_eligible_identities + p_excluded_identities <> p_total_identities THEN
        RAISE EXCEPTION 'inconsistent enumeration identity counts' USING ERRCODE = 'AI002';
    END IF;

    INSERT INTO account_lifecycle.account_initialization_checkpoint
        (batch_id, source_view_token, total_identities, eligible_identities, excluded_identities)
    VALUES (p_batch_id, p_source_view_token, p_total_identities, p_eligible_identities, p_excluded_identities)
    ON CONFLICT (batch_id) DO NOTHING;

    SELECT * INTO v_row
      FROM account_lifecycle.account_initialization_checkpoint
     WHERE batch_id = p_batch_id;

    IF v_row.source_view_token <> p_source_view_token
       OR v_row.total_identities <> p_total_identities THEN
        IF v_row.status = 'completed' THEN
            RAISE EXCEPTION
                'initialization batch id was already finalized for a different enumeration view'
                USING ERRCODE = 'AI004';
        END IF;
        RAISE EXCEPTION
            'enumeration source view drift for an in-progress initialization batch'
            USING ERRCODE = 'AI003',
                  DETAIL  = 'the resumed batch is not bound to the same validated enumeration view';
    END IF;

    RETURN QUERY
        SELECT * FROM account_lifecycle.account_initialization_checkpoint WHERE batch_id = p_batch_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Primitive 2 — advance the committed traversal boundary for one page/chunk.
--   FOR UPDATE serialises concurrent workers; the expected index must equal the durable
--   `last_committed_index` (else 'AI001' — a stale / concurrent worker never regresses the
--   checkpoint and never wins a last-writer race). The processed-count deltas MUST sum to
--   the index advance, so the checkpoint cannot record progress it did not account for.
--   Called in the SAME client transaction as this chunk's `bootstrap_active_standing`
--   calls: they commit together or roll back together.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.advance_initialization_checkpoint(
    p_batch_id        text,
    p_expected_index  bigint,
    p_new_index       bigint,
    p_eligible_delta  bigint,
    p_excluded_delta  bigint)
RETURNS SETOF account_lifecycle.account_initialization_checkpoint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_row account_lifecycle.account_initialization_checkpoint%ROWTYPE;
BEGIN
    IF p_batch_id IS NULL OR p_expected_index IS NULL OR p_new_index IS NULL
       OR p_eligible_delta IS NULL OR p_excluded_delta IS NULL
       OR p_expected_index < 0 OR p_eligible_delta < 0 OR p_excluded_delta < 0
       OR p_new_index <= p_expected_index
       OR p_eligible_delta + p_excluded_delta <> p_new_index - p_expected_index THEN
        RAISE EXCEPTION 'invalid initialization checkpoint advance' USING ERRCODE = 'AI002';
    END IF;

    SELECT * INTO v_row
      FROM account_lifecycle.account_initialization_checkpoint
     WHERE batch_id = p_batch_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'unknown initialization batch' USING ERRCODE = 'AI002';
    END IF;
    IF v_row.status <> 'in_progress' THEN
        RAISE EXCEPTION 'initialization batch is not in progress'
            USING ERRCODE = 'AI001',
                  DETAIL  = 'a completed batch is immutable';
    END IF;
    IF v_row.last_committed_index <> p_expected_index THEN
        RAISE EXCEPTION 'stale initialization worker'
            USING ERRCODE = 'AI001',
                  DETAIL  = 'the expected checkpoint index does not match the durable checkpoint';
    END IF;
    IF p_new_index > v_row.total_identities THEN
        RAISE EXCEPTION 'initialization checkpoint advance beyond the enumeration total'
            USING ERRCODE = 'AI002';
    END IF;

    UPDATE account_lifecycle.account_initialization_checkpoint
       SET last_committed_index = p_new_index,
           processed_eligible   = processed_eligible + p_eligible_delta,
           processed_excluded   = processed_excluded + p_excluded_delta,
           updated_at           = now()
     WHERE batch_id = p_batch_id
       AND status = 'in_progress'
       AND last_committed_index = p_expected_index;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'stale initialization worker' USING ERRCODE = 'AI001';
    END IF;

    RETURN QUERY
        SELECT * FROM account_lifecycle.account_initialization_checkpoint WHERE batch_id = p_batch_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Primitive 3 — one-way completion.
--   Refuses to finalize unless `last_committed_index = total_identities` (the checkpoint
--   cannot lie that a partially-processed batch is done). Idempotent for a response-loss
--   replay by the same completed index; any other mismatch is fail-closed 'AI001'.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.complete_initialization_batch(
    p_batch_id       text,
    p_expected_index bigint)
RETURNS SETOF account_lifecycle.account_initialization_checkpoint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_row account_lifecycle.account_initialization_checkpoint%ROWTYPE;
BEGIN
    IF p_batch_id IS NULL OR p_expected_index IS NULL OR p_expected_index < 0 THEN
        RAISE EXCEPTION 'invalid initialization batch completion' USING ERRCODE = 'AI002';
    END IF;

    SELECT * INTO v_row
      FROM account_lifecycle.account_initialization_checkpoint
     WHERE batch_id = p_batch_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'unknown initialization batch' USING ERRCODE = 'AI002';
    END IF;

    IF v_row.status = 'completed' THEN
        IF v_row.last_committed_index = p_expected_index THEN
            RETURN QUERY
                SELECT * FROM account_lifecycle.account_initialization_checkpoint WHERE batch_id = p_batch_id;
            RETURN;
        END IF;
        RAISE EXCEPTION 'initialization batch already completed at a different boundary'
            USING ERRCODE = 'AI001';
    END IF;

    IF v_row.last_committed_index <> p_expected_index THEN
        RAISE EXCEPTION 'stale initialization worker' USING ERRCODE = 'AI001';
    END IF;
    IF v_row.last_committed_index <> v_row.total_identities THEN
        RAISE EXCEPTION 'cannot complete an initialization batch before every identity is processed'
            USING ERRCODE = 'AI001',
                  DETAIL  = 'committed index is below the enumeration total';
    END IF;

    UPDATE account_lifecycle.account_initialization_checkpoint
       SET status       = 'completed',
           completed_at = now(),
           updated_at   = now()
     WHERE batch_id = p_batch_id
       AND status = 'in_progress'
       AND last_committed_index = p_expected_index;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'stale initialization worker' USING ERRCODE = 'AI001';
    END IF;

    RETURN QUERY
        SELECT * FROM account_lifecycle.account_initialization_checkpoint WHERE batch_id = p_batch_id;
END;
$$;

-- The checkpoint primitives are not for general use.
REVOKE ALL ON FUNCTION account_lifecycle.begin_initialization_batch(text, text, bigint, bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.advance_initialization_checkpoint(text, bigint, bigint, bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.complete_initialization_batch(text, bigint) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Dedicated backfill role privilege-convergence seam (§M39).
--
-- Parameterless, fixed body, pinned search_path. It grants the CALLER nothing; it can only
-- converge the FIXED `kpss_account_lifecycle_backfill` role to its documented minimal
-- baseline while REVOKING every raw DML / transition / privilege-admin capability from it.
-- It cannot widen privilege, reach another schema, target a different role, run DDL, or
-- create cross-context authority. Safe to run any number of times; converges BOTH under-
-- and over-privilege. It closes the same install-ordering gap V004 closed for the runtime
-- role: run it ONCE as the schema owner after provisioning the role (role-after-migrate),
-- and the application also runs it best-effort at start once the role has EXECUTE on it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.reconcile_backfill_privileges()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_backfill') THEN
        RETURN; -- role not provisioned yet: safe no-op, not an error
    END IF;

    GRANT USAGE ON SCHEMA account_lifecycle TO kpss_account_lifecycle_backfill;

    -- Converge EXCESS away: no raw DML on standing / audit / checkpoint, no lifecycle
    -- transition authority (a backfill only bootstraps a baseline).
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_standing FROM kpss_account_lifecycle_backfill;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_standing_transition FROM kpss_account_lifecycle_backfill;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_initialization_checkpoint FROM kpss_account_lifecycle_backfill;
    REVOKE EXECUTE ON FUNCTION
        account_lifecycle.apply_standing_transition(uuid, bigint, text, text)
        FROM kpss_account_lifecycle_backfill;
    REVOKE EXECUTE ON FUNCTION
        account_lifecycle.reconcile_runtime_privileges()
        FROM kpss_account_lifecycle_backfill;

    -- Converge MISSING in: read-only on the three tables (reconciliation + per-chunk
    -- pre-read) + EXECUTE on the sanctioned baseline / checkpoint seam.
    GRANT SELECT ON account_lifecycle.account_standing                     TO kpss_account_lifecycle_backfill;
    GRANT SELECT ON account_lifecycle.account_standing_transition          TO kpss_account_lifecycle_backfill;
    GRANT SELECT ON account_lifecycle.account_initialization_checkpoint    TO kpss_account_lifecycle_backfill;
    GRANT EXECUTE ON FUNCTION
        account_lifecycle.bootstrap_active_standing(uuid, text),
        account_lifecycle.begin_initialization_batch(text, text, bigint, bigint, bigint),
        account_lifecycle.advance_initialization_checkpoint(text, bigint, bigint, bigint, bigint),
        account_lifecycle.complete_initialization_batch(text, bigint),
        account_lifecycle.reconcile_backfill_privileges()
        TO kpss_account_lifecycle_backfill;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.reconcile_backfill_privileges() FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Normal-runtime fence. The ordinary `kpss_account_lifecycle_app` role gains NOTHING on the
-- W2-C checkpoint objects merely because this migration created them (PostgreSQL is
-- deny-by-default for new objects; these REVOKEs are explicit defence in depth — a REVOKE of
-- a privilege that was never granted is a harmless no-op, exactly as in V003 / V004).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_app') THEN
        REVOKE ALL ON account_lifecycle.account_initialization_checkpoint FROM kpss_account_lifecycle_app;
        REVOKE ALL ON FUNCTION
            account_lifecycle.begin_initialization_batch(text, text, bigint, bigint, bigint),
            account_lifecycle.advance_initialization_checkpoint(text, bigint, bigint, bigint, bigint),
            account_lifecycle.complete_initialization_batch(text, bigint),
            account_lifecycle.reconcile_backfill_privileges()
            FROM kpss_account_lifecycle_app;
    END IF;
END
$$;

-- Wire the dedicated backfill role now when it already exists (documented install order:
-- role BEFORE migrate). When it does not exist yet this is a safe no-op — provision it, run
-- this function once as the schema owner, and restart.
SELECT account_lifecycle.reconcile_backfill_privileges();
