-- KPSS-OS Spring platform — Account Lifecycle deletion grace window (MIGRATION_ROADMAP §M12.1,
-- Wave 2 owner decision W2-OWN-5, decided 2026-11-11 by delegated owner authority).
--
-- FORWARD-ONLY. V001–V014 are NEVER edited (Flyway checksum + history stability, pinned by
-- MigrationHistoryImmutabilityTest).
--
-- W2-OWN-5 — THE DELETION GRACE WINDOW:
--   The window is 30 days by default. It is a platform-account configuration property
--   (`kpss.platform.account.deletion.grace-period-days`, default 30), validated fail-closed at
--   startup (an integer in 1..365; anything else aborts startup). System termination of a
--   `pending_deletion` account happens only after the window has expired; a cancellation by the
--   account owner is accepted only inside it (W2-OWN-1 "cancelled within the grace window").
--
--   V014 left the length undecided: it read a single owner-managed row of
--   `account_deletion_policy`, deliberately never seeded, so the system termination path failed
--   closed ('AS007'). That row-reading path is RETIRED here so that exactly ONE source defines the
--   window (the validated property) and no second, divergent value can exist:
--     · the V014 primitives `cancel_account_deletion(uuid, bigint, text)` and
--       `terminate_expired_account_deletion(uuid, bigint, text)` are DROPPED;
--     · the internal helper `deletion_grace_period()` and the never-seeded
--       `account_deletion_policy` table are DROPPED (no row was ever written by any migration);
--     · the replacements take the window as an explicit argument `p_grace_days integer`, which the
--       database RE-VALIDATES (1..365, otherwise 'AS007', nothing written) before it reads the
--       target, and measure it from the immutable audit row of the accepted deletion request
--       (`latest_deletion_request`, V014), never from caller input.
--   Everything else of V014 (the matrix, the audited CAS core, the event appenders, the staff
--   termination, the restrictions) is unchanged. Staff termination still does not depend on the
--   window.
--
-- SQLSTATES (all fail closed, nothing written) — unchanged codes, AS007 re-scoped:
-- · AS001 stale / unknown account · AS002 invalid input · AS003 not permitted by the matrix
-- · AS005 the grace window does not permit it (cancel after expiry / system termination before
--   expiry) · AS006 global_lock · AS007 the supplied grace window is missing or outside 1..365 days.
--
-- PRIVILEGE CONVERGENCE. `reconcile_runtime_privileges()` (V004 signature) is REPLACED with a body
-- that converges the V015 primitives instead of the dropped ones; everything else it converged is
-- converged identically. The backfill role gains NOTHING. PUBLIC gains NOTHING.
--
-- STILL: NO Supabase call, NO service_role, NO auth.users, NO cutover, NO writer switch, NO
-- production authority. Account Lifecycle stays LEGACY_AUTHORITY / non-authoritative; nothing here
-- is wired into the running application (the services stay composition-absent).

-- ---------------------------------------------------------------------------
-- 1. Retire the V014 row-reading path (one source for the window).
-- ---------------------------------------------------------------------------
DROP FUNCTION account_lifecycle.cancel_account_deletion(uuid, bigint, text);
DROP FUNCTION account_lifecycle.terminate_expired_account_deletion(uuid, bigint, text);
DROP FUNCTION account_lifecycle.deletion_grace_period();
DROP TABLE account_lifecycle.account_deletion_policy;

-- ---------------------------------------------------------------------------
-- 2. The window bound, re-checked by the database (internal, never granted).
-- ---------------------------------------------------------------------------
CREATE FUNCTION account_lifecycle.deletion_grace_window(p_grace_days integer)
RETURNS interval
LANGUAGE plpgsql
IMMUTABLE
SET search_path = account_lifecycle, pg_temp
AS $$
BEGIN
    IF p_grace_days IS NULL OR p_grace_days < 1 OR p_grace_days > 365 THEN
        RAISE EXCEPTION 'the deletion grace window must be between 1 and 365 days'
            USING ERRCODE = 'AS007';
    END IF;
    RETURN make_interval(days => p_grace_days);
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.deletion_grace_window(integer) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 3. CancelAccountDeletion — pending_deletion -> the standing before the request, ONLY inside the
--    grace window, by the account owner; refused under global_lock. One call writes the transition
--    row, account.status.changed and account.deletion_cancelled (shared correlation id).
-- ---------------------------------------------------------------------------
CREATE FUNCTION account_lifecycle.cancel_account_deletion(
    p_user_id          uuid,
    p_expected_version bigint,
    p_reason           text,
    p_grace_days       integer)
RETURNS SETOF account_lifecycle.account_standing
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_current   text;
    v_version   bigint;
    v_prior     text;
    v_requested timestamptz;
    v_grace     interval;
    v_corr      text;
BEGIN
    IF p_user_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
        RAISE EXCEPTION 'account deletion cancellation requires a user id and a non-negative expected version'
            USING ERRCODE = 'AS002';
    END IF;

    v_grace := account_lifecycle.deletion_grace_window(p_grace_days);

    SELECT standing, status_version
      INTO v_current, v_version
      FROM account_lifecycle.account_standing
     WHERE user_id = p_user_id
       FOR UPDATE;

    IF NOT FOUND OR v_version <> p_expected_version THEN
        RAISE EXCEPTION 'stale account standing version'
            USING ERRCODE = 'AS001',
                  DETAIL  = 'the expected status version does not match the current standing';
    END IF;

    IF v_current <> 'pending_deletion' THEN
        RAISE EXCEPTION 'only a pending deletion can be cancelled' USING ERRCODE = 'AS003';
    END IF;

    IF account_lifecycle.account_globally_locked(p_user_id) THEN
        RAISE EXCEPTION 'the account is under global_lock' USING ERRCODE = 'AS006';
    END IF;

    SELECT prior_standing, requested_at INTO v_prior, v_requested
      FROM account_lifecycle.latest_deletion_request(p_user_id);

    IF v_prior IS NULL OR v_prior NOT IN ('active', 'suspended') THEN
        RAISE EXCEPTION 'the standing before the deletion request is not restorable'
            USING ERRCODE = 'AS003',
                  DETAIL  = 'no audited active / suspended standing precedes the pending deletion';
    END IF;

    IF now() >= v_requested + v_grace THEN
        RAISE EXCEPTION 'the deletion grace window has expired' USING ERRCODE = 'AS005';
    END IF;

    v_corr := account_lifecycle.account_event_correlation_id(gen_random_uuid()::text);

    RETURN QUERY
        SELECT * FROM account_lifecycle.transition_standing_audited(
            p_user_id, p_expected_version, v_prior, p_reason, v_corr, 'user:' || p_user_id::text);

    PERFORM account_lifecycle.append_account_deletion_cancelled(p_user_id, v_prior, p_expected_version + 1, v_corr);
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.cancel_account_deletion(uuid, bigint, text, integer) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 4. System termination — pending_deletion -> terminated ONLY once the grace window has expired
--    (actor 'system'); one audited transition + one account.status.changed (terminated) row.
-- ---------------------------------------------------------------------------
CREATE FUNCTION account_lifecycle.terminate_expired_account_deletion(
    p_user_id          uuid,
    p_expected_version bigint,
    p_reason           text,
    p_grace_days       integer)
RETURNS SETOF account_lifecycle.account_standing
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_current   text;
    v_version   bigint;
    v_requested timestamptz;
    v_grace     interval;
BEGIN
    IF p_user_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
        RAISE EXCEPTION 'account termination requires a user id and a non-negative expected version'
            USING ERRCODE = 'AS002';
    END IF;

    v_grace := account_lifecycle.deletion_grace_window(p_grace_days);

    SELECT standing, status_version
      INTO v_current, v_version
      FROM account_lifecycle.account_standing
     WHERE user_id = p_user_id
       FOR UPDATE;

    IF NOT FOUND OR v_version <> p_expected_version THEN
        RAISE EXCEPTION 'stale account standing version'
            USING ERRCODE = 'AS001',
                  DETAIL  = 'the expected status version does not match the current standing';
    END IF;

    IF v_current <> 'pending_deletion' THEN
        RAISE EXCEPTION 'only a pending deletion can be terminated' USING ERRCODE = 'AS003';
    END IF;

    SELECT requested_at INTO v_requested FROM account_lifecycle.latest_deletion_request(p_user_id);
    IF v_requested IS NULL THEN
        RAISE EXCEPTION 'no audited deletion request precedes the pending deletion' USING ERRCODE = 'AS003';
    END IF;
    IF now() < v_requested + v_grace THEN
        RAISE EXCEPTION 'the deletion grace window has not expired' USING ERRCODE = 'AS005';
    END IF;

    RETURN QUERY
        SELECT * FROM account_lifecycle.transition_standing_audited(
            p_user_id, p_expected_version, 'terminated', p_reason, NULL, 'system');
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.terminate_expired_account_deletion(uuid, bigint, text, integer) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 5. Privilege convergence — replaced body, unchanged signature. Everything V014 converged is
--    converged identically, minus the dropped objects, plus the V015 primitives.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.reconcile_runtime_privileges()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_app') THEN
        RETURN; -- role not provisioned yet: safe no-op, not an error
    END IF;

    GRANT USAGE ON SCHEMA account_lifecycle TO kpss_account_lifecycle_app;

    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_standing FROM kpss_account_lifecycle_app;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_standing_transition FROM kpss_account_lifecycle_app;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_restriction FROM kpss_account_lifecycle_app;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_restriction_transition FROM kpss_account_lifecycle_app;

    GRANT SELECT ON account_lifecycle.account_standing               TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.account_standing_transition    TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.account_restriction            TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.account_restriction_transition TO kpss_account_lifecycle_app;

    GRANT EXECUTE ON FUNCTION
        account_lifecycle.bootstrap_active_standing(uuid, text),
        account_lifecycle.apply_standing_transition(uuid, bigint, text, text),
        account_lifecycle.reconcile_runtime_privileges(),
        account_lifecycle.request_account_deletion(uuid, bigint, text),
        account_lifecycle.cancel_account_deletion(uuid, bigint, text, integer),
        account_lifecycle.terminate_expired_account_deletion(uuid, bigint, text, integer),
        account_lifecycle.terminate_account_by_staff(uuid, bigint, uuid, text),
        account_lifecycle.change_account_restriction(uuid, bigint, text, text, uuid, text),
        account_lifecycle.claim_account_event_outbox(integer),
        account_lifecycle.mark_account_event_outbox_processed(uuid),
        account_lifecycle.mark_account_event_outbox_failed(uuid, text)
        TO kpss_account_lifecycle_app;

    -- internal helpers are never callable by the runtime directly
    REVOKE ALL ON FUNCTION
        account_lifecycle.transition_standing_with_event(uuid, bigint, text, text, text),
        account_lifecycle.transition_standing_audited(uuid, bigint, text, text, text, text),
        account_lifecycle.append_account_status_changed(uuid, text, bigint, text),
        account_lifecycle.append_account_deletion_requested(uuid, text),
        account_lifecycle.append_account_deletion_cancelled(uuid, text, bigint, text),
        account_lifecycle.append_account_restrictions_changed(uuid, text, text, text[], bigint),
        account_lifecycle.consume_account_registration_core(text, uuid, uuid, text, text),
        account_lifecycle.standing_transition_permitted(text, text),
        account_lifecycle.deletion_grace_window(integer),
        account_lifecycle.latest_deletion_request(uuid),
        account_lifecycle.account_globally_locked(uuid),
        account_lifecycle.active_staff_principal(uuid)
        FROM kpss_account_lifecycle_app;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.reconcile_runtime_privileges() FROM PUBLIC;

-- The backfill role never gains a V015 capability (deny-by-default; explicit for clarity).
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_backfill') THEN
        REVOKE ALL ON FUNCTION
            account_lifecycle.cancel_account_deletion(uuid, bigint, text, integer),
            account_lifecycle.terminate_expired_account_deletion(uuid, bigint, text, integer),
            account_lifecycle.deletion_grace_window(integer)
            FROM kpss_account_lifecycle_backfill;
    END IF;
END
$$;

-- Apply now (role-before-migrate). Safe no-op when the role is absent.
SELECT account_lifecycle.reconcile_runtime_privileges();
