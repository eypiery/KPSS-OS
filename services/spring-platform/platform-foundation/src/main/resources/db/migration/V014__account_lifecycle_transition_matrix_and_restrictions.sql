-- KPSS-OS Spring platform — Account Lifecycle standing transition matrix and platform-global
-- restrictions (MIGRATION_ROADMAP §M12.1, Wave 2 DEV_READY owner decisions W2-OWN-1 / W2-OWN-2,
-- both decided 2026-11-11 by delegated owner authority).
--
-- FORWARD-ONLY. V001–V013 are NEVER edited (Flyway checksum + history stability, pinned by
-- MigrationHistoryImmutabilityTest). Every change below is additive or a CREATE OR REPLACE of a
-- function body with an UNCHANGED signature (the V007 / V013 precedent).
--
-- W2-OWN-1 — THE STANDING TRANSITION MATRIX (the complete set; nothing else is permitted):
--     active           -> suspended          (apply_standing_transition — admin suspend)
--     suspended        -> active             (apply_standing_transition — admin reactivate)
--     active           -> pending_deletion   (request_account_deletion — the account owner)
--     suspended        -> pending_deletion   (request_account_deletion — a user right even while suspended)
--     pending_deletion -> active | suspended (cancel_account_deletion — the account owner, inside the
--                                             grace window; back to EXACTLY the standing the account had
--                                             before the request, read from the immutable audit row of
--                                             that request; its own audited transition + events)
--     pending_deletion -> terminated         (terminate_expired_account_deletion — the system, only once
--                                             the grace window has expired; or
--                                             terminate_account_by_staff — an active staff allow-list
--                                             principal whose own account is active and not locked,
--                                             explicitly)
--     terminated       -> (nothing)          (final; a new account is a new identity)
--   The matrix is enforced in the ONE CAS transition core every primitive goes through, so no
--   granted primitive can perform any other transition (SQLSTATE 'AS003'). The generic V004
--   `apply_standing_transition` keeps its signature but now performs ONLY active <-> suspended:
--   the deletion, cancellation and termination edges carry extra semantics (events, grace window,
--   actor) and are reachable only through their dedicated primitives.
--
--   The grace window LENGTH is NOT decided by W2-OWN-1 and is NOT invented here: it is the single
--   owner-managed row of `account_deletion_policy`, deliberately NOT seeded. Without it the system
--   termination path fails closed ('AS007') and a cancellation is never refused for expiry (no
--   window can have expired); staff termination does not depend on it.
--
-- W2-OWN-2 — PLATFORM-GLOBAL RESTRICTIONS, exactly { global_lock, step_up_required }:
--   orthogonal to standing, audited (immutable `account_restriction_transition`, actor + reason),
--   versioned on the SAME per-account `status_version` clock as the standing (one ordered account
--   stream), set / cleared only through `change_account_restriction`, which requires an ACTIVE
--   staff allow-list principal that is not the target, and emits `account.restrictions.changed`
--   v1 in the same call. A `global_lock` refuses the self-service lifecycle commands this context
--   executes itself (deletion request / cancellation, SQLSTATE 'AS006') AND the staff powers of a
--   locked staff account (`active_staff_principal`, 'AS009'); every other enforcement point
--   (request edge, step-up freshness) is the caller's, through AccountRestrictionPolicy.
--
-- STAFF AUTHORITY (`active_staff_principal`, re-checked inside every staff primitive): the actor's
--   allow-list entry is 'active' AND its OWN account standing (same canonical `sub` UUID as the
--   allow-list key) exists and is 'active' AND its own account carries no `global_lock`. A staff
--   principal with no account_standing row fails closed ('AS009').
--
-- EVENT ORDERING: `account.deletion_requested` (V013 appender, body replaced below) now carries the
--   `aggregateVersion` its request transition wrote, so the request, its `account.status.changed`,
--   a later `account.deletion_cancelled` and its own `account.status.changed` (the cancellation pair
--   shares one aggregateVersion and one correlationId) all order on the one per-account sequence.
--
-- SQLSTATES (all fail closed, nothing written): AS001 stale / unknown account · AS002 invalid input
-- · AS003 transition not permitted by the matrix (or a terminated account) · AS005 grace window
-- state does not permit it (cancel after expiry / system termination before expiry) · AS006 the
-- account is under global_lock · AS007 no grace policy is configured · AS008 the restriction is
-- already in the requested state · AS009 the acting principal is not an authorized staff principal
-- (not active on the allow-list, its own account not 'active' / absent / under global_lock, or it is the target).
--
-- PRIVILEGE CONVERGENCE. `reconcile_runtime_privileges()` (V004 signature) is REPLACED with a body
-- that also converges the new objects, so every documented install ordering keeps working with the
-- SAME owner reconciliation calls. The backfill role gains NOTHING. PUBLIC gains NOTHING.
--
-- STILL: NO Supabase call, NO service_role, NO auth.users, NO cutover, NO writer switch, NO
-- production authority. Account Lifecycle stays LEGACY_AUTHORITY / non-authoritative; nothing here
-- is wired into the running application (every new service is composition-absent).

-- ---------------------------------------------------------------------------
-- 0. Audit actor on standing transitions. Additive and nullable: historical rows (and the generic
--    admin primitive, whose caller is authorized outside the database) carry NULL.
-- ---------------------------------------------------------------------------
ALTER TABLE account_lifecycle.account_standing_transition
    ADD COLUMN IF NOT EXISTS actor_reference TEXT;

ALTER TABLE account_lifecycle.account_standing_transition
    ADD CONSTRAINT chk_ast_actor_reference
        CHECK (actor_reference IS NULL
               OR actor_reference = 'system'
               OR actor_reference ~ '^(user|staff):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

-- ---------------------------------------------------------------------------
-- 1. The deletion grace policy: ONE owner-managed row, never seeded here, never writable by the
--    runtime (SELECT only).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.account_deletion_policy (
    policy_key    TEXT PRIMARY KEY DEFAULT 'deletion_grace',
    grace_period  INTERVAL NOT NULL,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_adp_singleton CHECK (policy_key = 'deletion_grace'),
    CONSTRAINT chk_adp_grace_positive CHECK (grace_period > interval '0')
);

-- ---------------------------------------------------------------------------
-- 2. Platform-global restrictions: current state + immutable audited history.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.account_restriction (
    user_id         UUID NOT NULL,
    restriction     TEXT NOT NULL,
    status_version  BIGINT NOT NULL,
    set_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, restriction),
    CONSTRAINT chk_ar_restriction CHECK (restriction IN ('global_lock', 'step_up_required')),
    CONSTRAINT chk_ar_status_version CHECK (status_version >= 0)
);

CREATE TABLE IF NOT EXISTS account_lifecycle.account_restriction_transition (
    transition_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL,
    restriction         TEXT NOT NULL,
    restriction_change  TEXT NOT NULL,
    status_version      BIGINT NOT NULL,
    actor_reference     TEXT NOT NULL,
    reason              TEXT NOT NULL,
    occurred_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_art_restriction CHECK (restriction IN ('global_lock', 'step_up_required')),
    CONSTRAINT chk_art_change CHECK (restriction_change IN ('set', 'cleared')),
    CONSTRAINT chk_art_status_version CHECK (status_version >= 0),
    CONSTRAINT chk_art_actor CHECK (actor_reference ~ '^staff:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
    CONSTRAINT chk_art_reason_len CHECK (char_length(reason) BETWEEN 1 AND 100)
);

CREATE INDEX IF NOT EXISTS idx_account_restriction_transition_user
    ON account_lifecycle.account_restriction_transition (user_id, status_version);

CREATE OR REPLACE FUNCTION account_lifecycle.reject_restriction_history_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'account_lifecycle.account_restriction_transition is append-only (immutable audited restriction changes, MIGRATION_ROADMAP M12.1)';
END;
$$;

DROP TRIGGER IF EXISTS trg_account_restriction_transition_immutable
    ON account_lifecycle.account_restriction_transition;
CREATE TRIGGER trg_account_restriction_transition_immutable
    BEFORE UPDATE OR DELETE ON account_lifecycle.account_restriction_transition
    FOR EACH ROW EXECUTE FUNCTION account_lifecycle.reject_restriction_history_mutation();

REVOKE ALL ON FUNCTION account_lifecycle.reject_restriction_history_mutation() FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 3. Pure / read-only helpers (never granted to anyone).
-- ---------------------------------------------------------------------------

-- The W2-OWN-1 matrix, as data. NULL inputs are never permitted.
CREATE OR REPLACE FUNCTION account_lifecycle.standing_transition_permitted(p_from text, p_to text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT COALESCE((p_from, p_to) IN (
               ('active',           'suspended'),
               ('suspended',        'active'),
               ('active',           'pending_deletion'),
               ('suspended',        'pending_deletion'),
               ('pending_deletion', 'active'),
               ('pending_deletion', 'suspended'),
               ('pending_deletion', 'terminated')), false);
$$;

-- The configured grace window, or NULL when the owner has not configured one.
CREATE OR REPLACE FUNCTION account_lifecycle.deletion_grace_period()
RETURNS interval
LANGUAGE sql
STABLE
SET search_path = account_lifecycle, pg_temp
AS $$
    SELECT grace_period FROM account_lifecycle.account_deletion_policy WHERE policy_key = 'deletion_grace';
$$;

-- The most recent accepted deletion request of an account, from the immutable audit history: the
-- standing it had BEFORE the request and when the request was accepted.
CREATE OR REPLACE FUNCTION account_lifecycle.latest_deletion_request(p_user_id uuid)
RETURNS TABLE (prior_standing text, requested_at timestamptz)
LANGUAGE sql
STABLE
SET search_path = account_lifecycle, pg_temp
AS $$
    SELECT t.previous_standing, t.occurred_at
      FROM account_lifecycle.account_standing_transition t
     WHERE t.user_id = p_user_id
       AND t.new_standing = 'pending_deletion'
     ORDER BY t.status_version DESC, t.occurred_at DESC
     LIMIT 1;
$$;

-- True iff the account currently carries a global_lock.
CREATE OR REPLACE FUNCTION account_lifecycle.account_globally_locked(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = account_lifecycle, pg_temp
AS $$
    SELECT EXISTS (SELECT 1 FROM account_lifecycle.account_restriction
                    WHERE user_id = p_user_id AND restriction = 'global_lock');
$$;

-- True iff p_staff_user_id may exercise staff powers NOW:
--   · it is an ACTIVE staff allow-list principal (V008), AND
--   · its OWN account (the allow-list key and account_standing.user_id are the same canonical `sub`
--     UUID) has a standing row that is 'active' — a suspended / pending_deletion / terminated staff
--     account holds no staff power, AND
--   · its own account is NOT under global_lock (W2-OWN-2: a global_lock refuses EVERY authenticated
--     action of the locked account, staff commands included).
-- FAIL CLOSED: a staff principal with NO account_standing row (never initialized) is NOT authorized.
-- Every refusal is the same AS009 at the caller (an unauthorized caller learns nothing about why).
CREATE OR REPLACE FUNCTION account_lifecycle.active_staff_principal(p_staff_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = account_lifecycle, pg_temp
AS $$
    SELECT p_staff_user_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM account_lifecycle.staff_allowlist_entry
                    WHERE user_id = p_staff_user_id AND standing = 'active')
       AND EXISTS (SELECT 1 FROM account_lifecycle.account_standing
                    WHERE user_id = p_staff_user_id AND standing = 'active')
       AND NOT account_lifecycle.account_globally_locked(p_staff_user_id);
$$;

REVOKE ALL ON FUNCTION account_lifecycle.standing_transition_permitted(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.deletion_grace_period()                  FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.latest_deletion_request(uuid)           FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.account_globally_locked(uuid)           FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.active_staff_principal(uuid)            FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 4. Internal event appenders (NOT SECURITY DEFINER, never granted; they run only inside the
--    SECURITY DEFINER primitives below). Envelope keys are EXACTLY the generated
--    EnrichedEventEnvelope fields, as in V013.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.append_account_deletion_cancelled(
    p_user_id          uuid,
    p_restored         text,
    p_status_version   bigint,
    p_correlation_id   text)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_event_id uuid := gen_random_uuid();
BEGIN
    IF p_correlation_id IS NULL OR p_restored IS NULL OR p_status_version IS NULL THEN
        RAISE EXCEPTION 'account.deletion_cancelled requires a correlation id, a restored standing and a version'
            USING ERRCODE = 'AS002';
    END IF;

    INSERT INTO account_lifecycle.outbox
        (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
    VALUES (
        v_event_id,
        'account.deletion_cancelled',
        '1.0.0',
        'account',
        p_user_id::text,
        jsonb_build_object(
            'eventId',          v_event_id::text,
            'type',             'account.deletion_cancelled',
            'version',          '1.0.0',
            'occurredAt',       account_lifecycle.account_event_occurred_at(),
            'traceId',          p_correlation_id,
            'producer',         'kpss-account-lifecycle',
            'payload',          jsonb_build_object(
                                    'userId',           p_user_id::text,
                                    'restoredStanding', p_restored),
            'correlationId',    p_correlation_id,
            'causationId',      NULL,
            'aggregateType',    'account',
            'aggregateId',      p_user_id::text,
            'aggregateVersion', p_status_version));

    RETURN v_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION account_lifecycle.append_account_restrictions_changed(
    p_user_id          uuid,
    p_restriction      text,
    p_change           text,
    p_restrictions     text[],
    p_status_version   bigint)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_event_id uuid := gen_random_uuid();
    v_corr     text := account_lifecycle.account_event_correlation_id(v_event_id::text);
BEGIN
    INSERT INTO account_lifecycle.outbox
        (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
    VALUES (
        v_event_id,
        'account.restrictions.changed',
        '1.0.0',
        'account',
        p_user_id::text,
        jsonb_build_object(
            'eventId',          v_event_id::text,
            'type',             'account.restrictions.changed',
            'version',          '1.0.0',
            'occurredAt',       account_lifecycle.account_event_occurred_at(),
            'traceId',          v_corr,
            'producer',         'kpss-account-lifecycle',
            'payload',          jsonb_build_object(
                                    'userId',       p_user_id::text,
                                    'restriction',  p_restriction,
                                    'change',       p_change,
                                    'restrictions', to_jsonb(COALESCE(p_restrictions, ARRAY[]::text[]))),
            'correlationId',    v_corr,
            'causationId',      NULL,
            'aggregateType',    'account',
            'aggregateId',      p_user_id::text,
            'aggregateVersion', p_status_version));

    RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.append_account_deletion_cancelled(uuid, text, bigint, text)          FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.append_account_restrictions_changed(uuid, text, text, text[], bigint) FROM PUBLIC;

-- The V013 `account.deletion_requested` appender — same signature, replaced body: the envelope now
-- carries `aggregateVersion` = the account status version the deletion-request transition wrote, so
-- a consumer can order the request against a later `account.deletion_cancelled` /
-- `account.status.changed` on the ONE per-account sequence. The v1 contract already declares the key
-- (optional, non-negative integer); nothing else of the envelope changes. Its only caller
-- (`request_account_deletion`, below) invokes it in the SAME transaction, immediately after the
-- audited CAS transition that holds the standing row's FOR UPDATE lock, so the version read here is
-- exactly the version that transition wrote. No standing row -> 'AS001', nothing written.
CREATE OR REPLACE FUNCTION account_lifecycle.append_account_deletion_requested(
    p_user_id        uuid,
    p_correlation_id text)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_event_id uuid := gen_random_uuid();
    v_version  bigint;
BEGIN
    IF p_correlation_id IS NULL THEN
        RAISE EXCEPTION 'account.deletion_requested requires a correlation id' USING ERRCODE = 'AS002';
    END IF;

    SELECT status_version INTO v_version
      FROM account_lifecycle.account_standing
     WHERE user_id = p_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'account.deletion_requested requires an account standing' USING ERRCODE = 'AS001';
    END IF;

    INSERT INTO account_lifecycle.outbox
        (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
    VALUES (
        v_event_id,
        'account.deletion_requested',
        '1.0.0',
        'account',
        p_user_id::text,
        jsonb_build_object(
            'eventId',          v_event_id::text,
            'type',             'account.deletion_requested',
            'version',          '1.0.0',
            'occurredAt',       account_lifecycle.account_event_occurred_at(),
            'traceId',          p_correlation_id,
            'producer',         'kpss-account-lifecycle',
            'payload',          jsonb_build_object('userId', p_user_id::text),
            'correlationId',    p_correlation_id,
            'causationId',      NULL,
            'aggregateType',    'account',
            'aggregateId',      p_user_id::text,
            'aggregateVersion', v_version));

    RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.append_account_deletion_requested(uuid, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 5. The ONE audited CAS transition core (internal, never granted). V013 semantics (lock, stale
--    check, version advance, immutable transition row, account.status.changed outbox row) PLUS the
--    W2-OWN-1 matrix and the audit actor.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.transition_standing_audited(
    p_user_id          uuid,
    p_expected_version bigint,
    p_new_standing     text,
    p_reason           text,
    p_correlation_id   text,
    p_actor_reference  text)
RETURNS SETOF account_lifecycle.account_standing
LANGUAGE plpgsql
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

    IF NOT account_lifecycle.standing_transition_permitted(v_prev, p_new_standing) THEN
        RAISE EXCEPTION 'account standing transition not permitted by the transition matrix'
            USING ERRCODE = 'AS003';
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
        (user_id, previous_standing, new_standing, status_version, reason, actor_reference)
    VALUES (p_user_id, v_prev, p_new_standing, v_next, v_reason, p_actor_reference);

    PERFORM account_lifecycle.append_account_status_changed(p_user_id, p_new_standing, v_next, p_correlation_id);

    RETURN QUERY
        SELECT * FROM account_lifecycle.account_standing WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.transition_standing_audited(uuid, bigint, text, text, text, text) FROM PUBLIC;

-- The V013 internal core keeps its signature and delegates — so it, too, can never bypass the matrix.
CREATE OR REPLACE FUNCTION account_lifecycle.transition_standing_with_event(
    p_user_id          uuid,
    p_expected_version bigint,
    p_new_standing     text,
    p_reason           text,
    p_correlation_id   text)
RETURNS SETOF account_lifecycle.account_standing
LANGUAGE plpgsql
SET search_path = account_lifecycle, pg_temp
AS $$
BEGIN
    RETURN QUERY
        SELECT * FROM account_lifecycle.transition_standing_audited(
            p_user_id, p_expected_version, p_new_standing, p_reason, p_correlation_id, NULL);
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.transition_standing_with_event(uuid, bigint, text, text, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 6. The generic V004 primitive — same signature / result — now ONLY active <-> suspended.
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
    v_current text;
    v_version bigint;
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
      INTO v_current, v_version
      FROM account_lifecycle.account_standing
     WHERE user_id = p_user_id
       FOR UPDATE;

    IF NOT FOUND OR v_version <> p_expected_version THEN
        RAISE EXCEPTION 'stale account standing version'
            USING ERRCODE = 'AS001',
                  DETAIL  = 'the expected status version does not match the current standing';
    END IF;

    IF v_current NOT IN ('active', 'suspended') OR p_new_standing NOT IN ('active', 'suspended') THEN
        RAISE EXCEPTION 'the generic transition primitive performs only active <-> suspended'
            USING ERRCODE = 'AS003',
                  DETAIL  = 'deletion request, cancellation and termination have dedicated primitives';
    END IF;

    RETURN QUERY
        SELECT * FROM account_lifecycle.transition_standing_audited(
            p_user_id, p_expected_version, p_new_standing, p_reason, NULL, NULL);
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.apply_standing_transition(uuid, bigint, text, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 7. RequestAccountDeletion — same signature / result; now active OR suspended -> pending_deletion,
--    refused under global_lock, actor = the account owner.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.request_account_deletion(
    p_user_id          uuid,
    p_expected_version bigint,
    p_reason           text)
RETURNS SETOF account_lifecycle.account_standing
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_current text;
    v_version bigint;
    v_corr    text;
BEGIN
    IF p_user_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
        RAISE EXCEPTION 'account deletion request requires a user id and a non-negative expected version'
            USING ERRCODE = 'AS002';
    END IF;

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

    IF v_current NOT IN ('active', 'suspended') THEN
        RAISE EXCEPTION 'account deletion request is only accepted from the active or suspended standing'
            USING ERRCODE = 'AS003';
    END IF;

    IF account_lifecycle.account_globally_locked(p_user_id) THEN
        RAISE EXCEPTION 'the account is under global_lock' USING ERRCODE = 'AS006';
    END IF;

    v_corr := account_lifecycle.account_event_correlation_id(gen_random_uuid()::text);

    RETURN QUERY
        SELECT * FROM account_lifecycle.transition_standing_audited(
            p_user_id, p_expected_version, 'pending_deletion', p_reason, v_corr, 'user:' || p_user_id::text);

    PERFORM account_lifecycle.append_account_deletion_requested(p_user_id, v_corr);
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.request_account_deletion(uuid, bigint, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 8. CancelAccountDeletion — pending_deletion -> the standing before the request, inside the grace
--    window, by the account owner; refused under global_lock. One call writes the transition row,
--    account.status.changed and account.deletion_cancelled (shared correlation id).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.cancel_account_deletion(
    p_user_id          uuid,
    p_expected_version bigint,
    p_reason           text)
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

    v_grace := account_lifecycle.deletion_grace_period();
    IF v_grace IS NOT NULL AND now() >= v_requested + v_grace THEN
        RAISE EXCEPTION 'the deletion grace window has expired' USING ERRCODE = 'AS005';
    END IF;

    v_corr := account_lifecycle.account_event_correlation_id(gen_random_uuid()::text);

    RETURN QUERY
        SELECT * FROM account_lifecycle.transition_standing_audited(
            p_user_id, p_expected_version, v_prior, p_reason, v_corr, 'user:' || p_user_id::text);

    PERFORM account_lifecycle.append_account_deletion_cancelled(p_user_id, v_prior, p_expected_version + 1, v_corr);
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.cancel_account_deletion(uuid, bigint, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 9. Termination. pending_deletion -> terminated only:
--    (a) by the system once the grace window has expired (requires the owner-configured policy);
--    (b) by an active staff allow-list principal, explicitly, who is not the target.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.terminate_expired_account_deletion(
    p_user_id          uuid,
    p_expected_version bigint,
    p_reason           text)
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

    v_grace := account_lifecycle.deletion_grace_period();
    IF v_grace IS NULL THEN
        RAISE EXCEPTION 'no deletion grace policy is configured' USING ERRCODE = 'AS007';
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

CREATE OR REPLACE FUNCTION account_lifecycle.terminate_account_by_staff(
    p_user_id          uuid,
    p_expected_version bigint,
    p_staff_user_id    uuid,
    p_reason           text)
RETURNS SETOF account_lifecycle.account_standing
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_current text;
    v_version bigint;
BEGIN
    IF p_user_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 OR p_staff_user_id IS NULL THEN
        RAISE EXCEPTION 'staff termination requires a user id, a non-negative expected version and a staff principal'
            USING ERRCODE = 'AS002';
    END IF;

    -- authorization BEFORE the target is read: an unauthorized caller learns nothing about it
    IF p_staff_user_id = p_user_id OR NOT account_lifecycle.active_staff_principal(p_staff_user_id) THEN
        RAISE EXCEPTION 'the acting principal is not an authorized staff principal for this account'
            USING ERRCODE = 'AS009';
    END IF;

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

    RETURN QUERY
        SELECT * FROM account_lifecycle.transition_standing_audited(
            p_user_id, p_expected_version, 'terminated', p_reason, NULL, 'staff:' || p_staff_user_id::text);
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.terminate_expired_account_deletion(uuid, bigint, text)  FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.terminate_account_by_staff(uuid, bigint, uuid, text)    FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 10. ChangeAccountRestriction — set / clear one restriction, staff only, CAS on the one account
--     clock, immutable audit row + account.restrictions.changed in the same call.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.change_account_restriction(
    p_user_id          uuid,
    p_expected_version bigint,
    p_restriction      text,
    p_change           text,
    p_staff_user_id    uuid,
    p_reason           text)
RETURNS TABLE (user_id uuid, standing text, status_version bigint, restrictions text[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_standing text;
    v_version  bigint;
    v_present  boolean;
    v_next     bigint;
    v_set      text[];
    v_reason   text := account_lifecycle.normalise_transition_reason(p_reason);
BEGIN
    IF p_user_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 OR p_staff_user_id IS NULL
       OR p_restriction IS NULL OR p_restriction NOT IN ('global_lock', 'step_up_required')
       OR p_change IS NULL OR p_change NOT IN ('set', 'cleared') THEN
        RAISE EXCEPTION 'a restriction change requires a user id, a non-negative expected version, a canonical restriction, set / cleared and a staff principal'
            USING ERRCODE = 'AS002';
    END IF;

    IF p_staff_user_id = p_user_id OR NOT account_lifecycle.active_staff_principal(p_staff_user_id) THEN
        RAISE EXCEPTION 'the acting principal is not an authorized staff principal for this account'
            USING ERRCODE = 'AS009';
    END IF;

    SELECT s.standing, s.status_version
      INTO v_standing, v_version
      FROM account_lifecycle.account_standing s
     WHERE s.user_id = p_user_id
       FOR UPDATE;

    IF NOT FOUND OR v_version <> p_expected_version THEN
        RAISE EXCEPTION 'stale account standing version'
            USING ERRCODE = 'AS001',
                  DETAIL  = 'the expected status version does not match the current account version';
    END IF;

    IF v_standing = 'terminated' THEN
        RAISE EXCEPTION 'a terminated account is final' USING ERRCODE = 'AS003';
    END IF;

    v_present := EXISTS (SELECT 1 FROM account_lifecycle.account_restriction r
                          WHERE r.user_id = p_user_id AND r.restriction = p_restriction);
    IF (p_change = 'set' AND v_present) OR (p_change = 'cleared' AND NOT v_present) THEN
        RAISE EXCEPTION 'the restriction is already in the requested state' USING ERRCODE = 'AS008';
    END IF;

    v_next := p_expected_version + 1;

    UPDATE account_lifecycle.account_standing s
       SET status_version = v_next,
           updated_at     = now()
     WHERE s.user_id        = p_user_id
       AND s.status_version = p_expected_version;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'stale account standing version' USING ERRCODE = 'AS001';
    END IF;

    IF p_change = 'set' THEN
        INSERT INTO account_lifecycle.account_restriction (user_id, restriction, status_version)
        VALUES (p_user_id, p_restriction, v_next);
    ELSE
        DELETE FROM account_lifecycle.account_restriction r
         WHERE r.user_id = p_user_id AND r.restriction = p_restriction;
    END IF;

    INSERT INTO account_lifecycle.account_restriction_transition
        (user_id, restriction, restriction_change, status_version, actor_reference, reason)
    VALUES (p_user_id, p_restriction, p_change, v_next, 'staff:' || p_staff_user_id::text, v_reason);

    v_set := ARRAY(
        SELECT r.restriction FROM account_lifecycle.account_restriction r
         WHERE r.user_id = p_user_id
         ORDER BY CASE r.restriction WHEN 'global_lock' THEN 1 ELSE 2 END);

    PERFORM account_lifecycle.append_account_restrictions_changed(p_user_id, p_restriction, p_change, v_set, v_next);

    RETURN QUERY SELECT p_user_id, v_standing, v_next, v_set;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.change_account_restriction(uuid, bigint, text, text, uuid, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 11. Relay primitives — same signatures; the claimable account.* set now includes the two new
--     events. Staff allow-list audit-intent rows are still never claimed.
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_account_lifecycle_outbox_account_events_unprocessed_v14
    ON account_lifecycle.outbox (outbox_seq)
    WHERE processed_at IS NULL
      AND event_type IN ('account.status.changed', 'account.deletion_requested',
                         'account.deletion_cancelled', 'account.restrictions.changed');

CREATE OR REPLACE FUNCTION account_lifecycle.claim_account_event_outbox(p_limit integer)
RETURNS TABLE (
    event_id         uuid,
    event_type       text,
    contract_version text,
    aggregate_type   text,
    aggregate_id     text,
    envelope_json    text,
    attempt_count    integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_limit integer := least(greatest(COALESCE(p_limit, 50), 1), 200);
BEGIN
    RETURN QUERY
        SELECT o.event_id, o.event_type, o.contract_version, o.aggregate_type, o.aggregate_id,
               o.envelope::text, o.attempt_count
          FROM account_lifecycle.outbox o
         WHERE o.processed_at IS NULL
           AND o.event_type IN ('account.status.changed', 'account.deletion_requested',
                                'account.deletion_cancelled', 'account.restrictions.changed')
         ORDER BY o.outbox_seq
           FOR UPDATE SKIP LOCKED
         LIMIT v_limit;
END;
$$;

CREATE OR REPLACE FUNCTION account_lifecycle.mark_account_event_outbox_processed(p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
BEGIN
    UPDATE account_lifecycle.outbox
       SET processed_at = now()
     WHERE event_id = p_event_id
       AND processed_at IS NULL
       AND event_type IN ('account.status.changed', 'account.deletion_requested',
                          'account.deletion_cancelled', 'account.restrictions.changed');
    RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION account_lifecycle.mark_account_event_outbox_failed(p_event_id uuid, p_error text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
BEGIN
    UPDATE account_lifecycle.outbox
       SET attempt_count = attempt_count + 1,
           last_error    = left(COALESCE(NULLIF(btrim(COALESCE(p_error, '')), ''), 'unspecified'), 500)
     WHERE event_id = p_event_id
       AND processed_at IS NULL
       AND event_type IN ('account.status.changed', 'account.deletion_requested',
                          'account.deletion_cancelled', 'account.restrictions.changed');
    RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.claim_account_event_outbox(integer)            FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.mark_account_event_outbox_processed(uuid)      FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.mark_account_event_outbox_failed(uuid, text)   FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 12. Privilege convergence — replaced body, unchanged signature. Everything V013 converged is
--     converged identically, plus the V014 objects.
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
        ON account_lifecycle.account_deletion_policy FROM kpss_account_lifecycle_app;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_restriction FROM kpss_account_lifecycle_app;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.account_restriction_transition FROM kpss_account_lifecycle_app;

    GRANT SELECT ON account_lifecycle.account_standing               TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.account_standing_transition    TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.account_deletion_policy        TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.account_restriction            TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.account_restriction_transition TO kpss_account_lifecycle_app;

    GRANT EXECUTE ON FUNCTION
        account_lifecycle.bootstrap_active_standing(uuid, text),
        account_lifecycle.apply_standing_transition(uuid, bigint, text, text),
        account_lifecycle.reconcile_runtime_privileges(),
        account_lifecycle.request_account_deletion(uuid, bigint, text),
        account_lifecycle.cancel_account_deletion(uuid, bigint, text),
        account_lifecycle.terminate_expired_account_deletion(uuid, bigint, text),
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
        account_lifecycle.deletion_grace_period(),
        account_lifecycle.latest_deletion_request(uuid),
        account_lifecycle.account_globally_locked(uuid),
        account_lifecycle.active_staff_principal(uuid)
        FROM kpss_account_lifecycle_app;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.reconcile_runtime_privileges() FROM PUBLIC;

-- The backfill role never gains a V014 capability (deny-by-default; explicit for clarity).
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_backfill') THEN
        REVOKE ALL ON account_lifecycle.account_deletion_policy        FROM kpss_account_lifecycle_backfill;
        REVOKE ALL ON account_lifecycle.account_restriction            FROM kpss_account_lifecycle_backfill;
        REVOKE ALL ON account_lifecycle.account_restriction_transition FROM kpss_account_lifecycle_backfill;
        REVOKE ALL ON FUNCTION
            account_lifecycle.cancel_account_deletion(uuid, bigint, text),
            account_lifecycle.terminate_expired_account_deletion(uuid, bigint, text),
            account_lifecycle.terminate_account_by_staff(uuid, bigint, uuid, text),
            account_lifecycle.change_account_restriction(uuid, bigint, text, text, uuid, text)
            FROM kpss_account_lifecycle_backfill;
    END IF;
END
$$;

-- Apply now (role-before-migrate). Safe no-op when the role is absent.
SELECT account_lifecycle.reconcile_runtime_privileges();
