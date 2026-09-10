-- KPSS-OS Spring platform — Account Lifecycle DB-enforced mutation boundary
-- (Wave 2 W2-B remediation — Gemini 3.8 High FAIL: W2_B_AUDIT_COMPLETENESS_BYPASS,
--  W2_B_PROVISIONING_ORDER_CONFLICT + orchestration blocker W2_B_CANONICAL_STANDING_STATE_DRIFT).
--
-- FORWARD-ONLY. V001 / V002 / V003 are NEVER edited (Flyway checksum + history stability).
-- Even though the audit suggested editing V003, historical migrations are not rewritten —
-- this migration only tightens what V003 left open.
--
-- WHY THIS MIGRATION EXISTS
--   V003 granted the ordinary Account Lifecycle runtime role raw INSERT / UPDATE / DELETE on
--   `account_standing` and INSERT on `account_standing_transition`. A compromised runtime
--   connection could therefore change standing / jump `status_version` / delete the
--   authoritative row / fabricate audit rows with NO DB-enforced coupling between an
--   authoritative state mutation and exactly one immutable transition fact. Repository
--   discipline (the Java always writes both, in one tx) is NOT an enforcement boundary.
--
-- WHAT THIS MIGRATION DOES
--   1. exposes exactly two narrowly-scoped mutation primitives — `bootstrap_active_standing`
--      and `apply_standing_transition` — as SECURITY DEFINER functions owned by the
--      migration / schema authority (never the runtime role), each with a fixed, explicitly
--      pinned `search_path` and no caller-controlled object resolution. Each primitive is
--      atomically inseparable: it validates the expected version / state, mutates
--      `account_standing`, advances `status_version` correctly, and appends EXACTLY one
--      immutable `account_standing_transition` row — all in one call.
--   2. adds `reconcile_runtime_privileges()` — a deterministic, idempotent, parameterless
--      privilege-convergence seam for the FIXED runtime role. It converges BOTH missing AND
--      excess privilege to the canonical minimal set: the runtime keeps ONLY SELECT on the
--      two tables + EXECUTE on the two primitives + EXECUTE on itself. It can never widen
--      privilege, reach another schema, create cross-context authority, or grant its caller
--      anything. It closes V003's ordering gap (V003's conditional GRANT fired only if the
--      role existed AT migration time).
--   3. asserts the canonical W2-A AccountStanding vocabulary and fails the migration if any
--      row already carries a non-canonical `standing` — the orchestration blocker
--      W2_B_CANONICAL_STANDING_STATE_DRIFT. (V003 already constrains to the canonical four;
--      the drift the audit described does not exist in this lineage. This is a forward-only
--      lock, not a rename — no non-canonical value is mapped to a canonical one.)
--
-- Anti-resurrection, CAS "exactly one winner", bootstrap idempotency and initial standing +
-- first-audit atomicity are preserved — now enforced in the database, not only in Java.
--
-- NO business rows, NO Supabase enumeration, NO backfill, NO cross-context authority, NO FK,
-- NO Knowledge Engine role, NO command / event producer. Account Lifecycle stays
-- LEGACY_AUTHORITY / not provisioned / non-authoritative.

-- ---------------------------------------------------------------------------
-- 0. Canonical-vocabulary lock (W2_B_CANONICAL_STANDING_STATE_DRIFT).
--    V003 already CHECKs `standing IN ('active','suspended','pending_deletion','terminated')`
--    (W2-A / §FTA6). Fail the migration LOUDLY if a non-canonical value ever slipped in
--    (a forked / hand-edited schema). A clean local Stage-2 DB has zero rows -> a no-op.
--    No business mapping is invented for any non-canonical row.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_bad_standing    bigint;
    v_bad_new         bigint;
    v_bad_previous    bigint;
BEGIN
    SELECT count(*) INTO v_bad_standing
      FROM account_lifecycle.account_standing
     WHERE standing NOT IN ('active', 'suspended', 'pending_deletion', 'terminated');

    SELECT count(*) INTO v_bad_new
      FROM account_lifecycle.account_standing_transition
     WHERE new_standing NOT IN ('active', 'suspended', 'pending_deletion', 'terminated');

    SELECT count(*) INTO v_bad_previous
      FROM account_lifecycle.account_standing_transition
     WHERE previous_standing IS NOT NULL
       AND previous_standing NOT IN ('active', 'suspended', 'pending_deletion', 'terminated');

    IF v_bad_standing > 0 OR v_bad_new > 0 OR v_bad_previous > 0 THEN
        RAISE EXCEPTION 'account_lifecycle carries non-canonical standing values (standing=%, new=%, previous=%) — canonical W2-A vocabulary is active/suspended/pending_deletion/terminated; refusing to proceed, no business mapping is invented',
            v_bad_standing, v_bad_new, v_bad_previous
            USING ERRCODE = 'AS004';
    END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Helper: a short technical transition marker, clamped to the column CHECK (1..100).
-- Pure, IMMUTABLE, no table access — the DB is the single authority for reason shape.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.normalise_transition_reason(p_reason text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT left(COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'unspecified'), 100);
$$;

-- ---------------------------------------------------------------------------
-- Primitive 1 — initial bootstrap.
--   INSERT active@0 + its first (previous = NULL) transition row, atomically.
--   ON CONFLICT DO NOTHING: an existing row is returned UNCHANGED — a `pending_deletion`
--   or `terminated` account is NEVER silently recreated as `active` (anti-resurrection).
--   No transition row is written on the no-op path.
--   Concurrent bootstrap of the same UUID -> exactly one standing row, exactly one initial
--   audit fact, deterministic result.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.bootstrap_active_standing(
    p_user_id uuid,
    p_reason  text)
RETURNS SETOF account_lifecycle.account_standing
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_reason text := account_lifecycle.normalise_transition_reason(p_reason);
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'account bootstrap requires a user id' USING ERRCODE = 'AS002';
    END IF;

    INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version)
    VALUES (p_user_id, 'active', 0)
    ON CONFLICT (user_id) DO NOTHING;

    IF FOUND THEN
        INSERT INTO account_lifecycle.account_standing_transition
            (user_id, previous_standing, new_standing, status_version, reason)
        VALUES (p_user_id, NULL, 'active', 0, v_reason);
    END IF;

    RETURN QUERY
        SELECT * FROM account_lifecycle.account_standing WHERE user_id = p_user_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Primitive 2 — technical CAS standing transition.
--   FOR UPDATE serialises concurrent writers; the expected version must equal the durable
--   `status_version` (else a fail-closed stale error, SQLSTATE 'AS001' — the newer standing
--   is NEVER overwritten). Advances standing to `p_new_standing` at expected+1 and appends
--   exactly one immutable transition row. All in one call.
--   It does NOT decide which transitions are legal (the state-machine matrix stays an OPEN
--   domain rule) — it records what it is told, atomically, with version + audit integrity.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.apply_standing_transition(
    p_user_id          uuid,
    p_expected_version bigint,
    p_new_standing     text,
    p_reason           text)
RETURNS SETOF account_lifecycle.account_standing
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_prev    text;
    v_version bigint;
    v_reason  text := account_lifecycle.normalise_transition_reason(p_reason);
    v_next    bigint;
BEGIN
    IF p_user_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
        RAISE EXCEPTION 'account standing transition requires a user id and a non-negative expected version'
            USING ERRCODE = 'AS002';
    END IF;
    IF p_new_standing IS NULL
       OR p_new_standing NOT IN ('active', 'suspended', 'pending_deletion', 'terminated') THEN
        RAISE EXCEPTION 'account standing transition requires a canonical target standing'
            USING ERRCODE = 'AS002';
    END IF;

    SELECT standing, status_version
      INTO v_prev, v_version
      FROM account_lifecycle.account_standing
     WHERE user_id = p_user_id
       FOR UPDATE;

    IF NOT FOUND OR v_version <> p_expected_version THEN
        RAISE EXCEPTION 'stale account standing version'
            USING ERRCODE = 'AS001',
                  DETAIL  = 'the expected status version does not match the current standing';
    END IF;

    v_next := p_expected_version + 1;

    UPDATE account_lifecycle.account_standing
       SET standing       = p_new_standing,
           status_version = v_next,
           updated_at     = now()
     WHERE user_id        = p_user_id
       AND status_version = p_expected_version;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'stale account standing version' USING ERRCODE = 'AS001';
    END IF;

    INSERT INTO account_lifecycle.account_standing_transition
        (user_id, previous_standing, new_standing, status_version, reason)
    VALUES (p_user_id, v_prev, p_new_standing, v_next, v_reason);

    RETURN QUERY
        SELECT * FROM account_lifecycle.account_standing WHERE user_id = p_user_id;
END;
$$;

-- The mutation primitives are not for general use.
REVOKE ALL ON FUNCTION account_lifecycle.bootstrap_active_standing(uuid, text)               FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.apply_standing_transition(uuid, bigint, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.normalise_transition_reason(text)                   FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Deterministic, idempotent runtime-privilege convergence seam
-- (W2_B_PROVISIONING_ORDER_CONFLICT).
--
-- Parameterless, fixed body, pinned search_path. It grants the CALLER nothing; it can only
-- converge the FIXED `kpss_account_lifecycle_app` role to its documented minimal baseline
-- (schema USAGE + SELECT on the two tables + EXECUTE on the primitives + EXECUTE on this
-- reconciler) while REVOKING every raw DML / privilege-admin capability from it. It cannot
-- widen privilege, reach another schema, target a different role, or create cross-context
-- authority. Safe to run any number of times; converges BOTH under- and over-privilege.
--
-- Run this ONCE as the account_lifecycle schema owner after provisioning the role later
-- (install order role-after-migrate); the application also runs it best-effort at every
-- start once the role has EXECUTE on it, and the startup guard FAILS CLOSED for either an
-- under-privileged OR an over-privileged runtime identity (AccountLifecycleRuntimePrivilegeGuard).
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

    -- Converge EXCESS privilege away: no raw authoritative DML, ever.
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_standing FROM kpss_account_lifecycle_app;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_standing_transition FROM kpss_account_lifecycle_app;

    -- Converge MISSING privilege in: read-only on the two tables.
    GRANT SELECT ON account_lifecycle.account_standing            TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.account_standing_transition TO kpss_account_lifecycle_app;

    -- EXECUTE only the two sanctioned mutation primitives + this reconciler.
    GRANT EXECUTE ON FUNCTION
        account_lifecycle.bootstrap_active_standing(uuid, text),
        account_lifecycle.apply_standing_transition(uuid, bigint, text, text),
        account_lifecycle.reconcile_runtime_privileges()
        TO kpss_account_lifecycle_app;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.reconcile_runtime_privileges() FROM PUBLIC;

-- Wire the runtime role now when it already exists (documented install order: role BEFORE
-- migrate). When it does not exist yet this is a safe no-op — provision it, run this
-- function once as the schema owner, and restart; the startup guard fails closed until then.
SELECT account_lifecycle.reconcile_runtime_privileges();
