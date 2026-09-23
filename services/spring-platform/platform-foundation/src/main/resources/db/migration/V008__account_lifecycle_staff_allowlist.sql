-- KPSS-OS Spring platform — Account Lifecycle staff allow-list (local, empty-mechanism)
-- (STAGE6_STAFF_IDENTITY_MECHANISM_LOCAL_IMPLEMENTATION_PREPARATION.md, remediated version;
--  MIGRATION_ROADMAP §M12.4 Stage 6 "authoritative for a staff-only cohort").
--
-- FORWARD-ONLY. V001–V007 are NEVER edited (Flyway checksum + history stability). This
-- migration adds tables + primitives INSIDE the EXISTING `account_lifecycle` schema — it does
-- NOT create a new schema, a new bounded context, or a new runtime role.
--
-- WHY THIS LANDS IN account_lifecycle, NOT A NEW SCHEMA
--   This staff allow-list exists to gate WHO may invoke Account Lifecycle's own commands
--   (SuspendAccount / ReactivateAccount, via Stage6AccountCommandService) during the M12.4
--   canary stage of Account Lifecycle's OWN authority-transfer migration (§FTA7: "resource
--   authorization: the resource-owning bounded context"). It is a concrete realization of the
--   certified LOGICAL_DATA_OWNERSHIP: platform-owned decision (an internal Spring context, no
--   external provider dependency) — not a claim that a new bounded context was invented.
--
-- WHY THIS FOLLOWS V004's SECURITY-DEFINER PATTERN, NOT V003's ORIGINAL RAW-GRANT SHAPE
--   V003 originally granted the runtime role raw INSERT/UPDATE/DELETE on account_standing;
--   V004 later HARDENED that to SELECT-only + EXECUTE on two SECURITY DEFINER primitives, so
--   every mutation is structurally inseparable from its own immutable audit fact — repository
--   discipline is not the enforcement boundary. This migration applies that SAME, most-current,
--   most-hardened convention from the start, rather than repeating V003's original shape and
--   needing a later remediation migration to fix it.
--
-- WHAT THIS MIGRATION DOES
--   1. `account_lifecycle.staff_allowlist_entry` — one row per canonical `sub` UUID; standing
--      IN ('active','revoked'); CAS `status_version`; NO FK to auth.users, account_standing,
--      or any other table; logical revocation only (no DELETE path).
--   2. `account_lifecycle.staff_allowlist_transition` — append-only DOMAIN HISTORY (NOT the
--      Security Audit source of truth — see `outbox` below), immutable via a BEFORE
--      UPDATE/DELETE trigger, mirroring V003's `account_standing_transition`.
--   3. `account_lifecycle.outbox` — the MANDATORY, context-owned transactional outbox. Every
--      successful grant/revoke atomically inserts one row here, in the SAME call as the entry
--      mutation and the transition row — this is the durable Security Audit INTENT, distinct
--      from both the domain-history table above and from observability. `public.platform_outbox`
--      is never used for this write (the Account Lifecycle runtime role is fenced out of
--      `public` — see `V006`'s own comment).
--   4. Two SECURITY DEFINER primitives, `grant_staff_allowlist_standing` and
--      `revoke_staff_allowlist_standing`, each atomically inseparable: entry mutation +
--      transition row + outbox row, in ONE call. If the outbox insert cannot commit, the
--      whole call (and its transaction) aborts — no partial authority change.
--   5. `reconcile_staff_allowlist_privileges()` — a NEW, additional, deterministic, idempotent
--      privilege-convergence seam for the SAME FIXED runtime role `kpss_account_lifecycle_app`,
--      analogous to V004's `reconcile_runtime_privileges()` (which is NOT modified — V004 is
--      historical). It converges the runtime role to EXACTLY: SELECT on the three new objects
--      + EXECUTE on the two new primitives + EXECUTE on itself — and revokes any raw DML on
--      them. It cannot widen privilege, reach another schema, or grant its caller anything.
--
-- NO business rows. NO real staff UUID. NO Project Owner UUID. NO cohort. NO self-approval
-- path. Empty structures only. Account Lifecycle stays LEGACY_AUTHORITY / not provisioned /
-- non-authoritative; this migration grants no production authority of any kind.

-- ---------------------------------------------------------------------------
-- 1. StaffAllowlistEntry(user_id = canonical JWT `sub`). One row per identity ever granted.
--    Two states only: 'active' (currently granted) / 'revoked' (no longer granted) — logical
--    revocation, never a physical DELETE. No FK anywhere (§D2.1 / §SEC4 / §FTA6 / §M28).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.staff_allowlist_entry (
    user_id         UUID PRIMARY KEY,
    standing        TEXT NOT NULL,
    status_version  BIGINT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_staff_allowlist_entry_standing
        CHECK (standing IN ('active', 'revoked')),
    CONSTRAINT chk_staff_allowlist_entry_status_version
        CHECK (status_version >= 0)
);

-- ---------------------------------------------------------------------------
-- 2. Domain history — append-only, immutable. NOT the Security Audit source of truth (§9 in
--    the local implementation preparation) — the outbox table below is. No FK, survives
--    independently of the current entry row (mirrors account_standing_transition exactly).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.staff_allowlist_transition (
    transition_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            UUID NOT NULL,
    previous_standing  TEXT,
    new_standing       TEXT NOT NULL,
    status_version     BIGINT NOT NULL,
    actor_reference    TEXT NOT NULL,
    reason             TEXT NOT NULL,
    occurred_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_sat_previous_state
        CHECK (previous_standing IS NULL OR previous_standing IN ('active', 'revoked')),
    CONSTRAINT chk_sat_new_state
        CHECK (new_standing IN ('active', 'revoked')),
    CONSTRAINT chk_sat_status_version CHECK (status_version >= 0),
    CONSTRAINT chk_sat_actor_reference_len CHECK (char_length(actor_reference) BETWEEN 1 AND 200),
    CONSTRAINT chk_sat_reason_len CHECK (char_length(reason) BETWEEN 1 AND 200)
);

CREATE INDEX IF NOT EXISTS idx_staff_allowlist_transition_user
    ON account_lifecycle.staff_allowlist_transition (user_id, status_version);

CREATE OR REPLACE FUNCTION account_lifecycle.reject_staff_allowlist_transition_mutation()
RETURNS TRIGGER LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION
        'account_lifecycle.staff_allowlist_transition is append-only (domain history, local staff allow-list implementation)'
        USING ERRCODE = 'SA005';
END;
$$;

DROP TRIGGER IF EXISTS trg_staff_allowlist_transition_immutable
    ON account_lifecycle.staff_allowlist_transition;
CREATE TRIGGER trg_staff_allowlist_transition_immutable
    BEFORE UPDATE OR DELETE ON account_lifecycle.staff_allowlist_transition
    FOR EACH ROW EXECUTE FUNCTION account_lifecycle.reject_staff_allowlist_transition_mutation();

-- ---------------------------------------------------------------------------
-- 3. Context-owned transactional outbox — the durable Security Audit INTENT. Rows are
--    inserted exactly once (by the primitives below) and, for this local round, are never
--    claimed or marked processed by anything (no relay exists yet — recording is mandatory,
--    relay/delivery is deferred). `processed_at` is reserved for a future relay only.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.outbox (
    event_id          UUID PRIMARY KEY,
    event_type        TEXT NOT NULL,
    contract_version  TEXT NOT NULL,
    aggregate_type    TEXT NOT NULL,
    aggregate_id      TEXT NOT NULL,
    envelope          JSONB NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at      TIMESTAMPTZ,
    attempt_count     INT NOT NULL DEFAULT 0,
    last_error        TEXT,
    CONSTRAINT chk_outbox_event_type_len CHECK (char_length(event_type) BETWEEN 1 AND 200),
    CONSTRAINT chk_outbox_aggregate_type_len CHECK (char_length(aggregate_type) BETWEEN 1 AND 200)
);

CREATE INDEX IF NOT EXISTS idx_account_lifecycle_outbox_unprocessed
    ON account_lifecycle.outbox (created_at)
    WHERE processed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Helper: bounded technical marker text, mirrors V004's normalise_transition_reason shape.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.normalise_staff_allowlist_text(p_value text, p_max int)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT left(COALESCE(NULLIF(btrim(COALESCE(p_value, '')), ''), 'unspecified'), p_max);
$$;

-- ---------------------------------------------------------------------------
-- Primitive 1 — grant. Atomically inseparable: creates the entry row at active@0 (ON CONFLICT
-- DO NOTHING — an existing row of ANY standing is returned UNCHANGED, never silently
-- reactivated; re-granting a revoked entry is a separately authorized future capability, not
-- performed here), its first transition row, and its outbox audit-intent row — all in one
-- call, one local transaction. If the outbox insert cannot commit, the entire call rolls back.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.grant_staff_allowlist_standing(
    p_user_id         uuid,
    p_actor_reference text,
    p_reason          text)
RETURNS SETOF account_lifecycle.staff_allowlist_entry
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_actor text := account_lifecycle.normalise_staff_allowlist_text(p_actor_reference, 200);
    v_reason text := account_lifecycle.normalise_staff_allowlist_text(p_reason, 200);
    v_event_id uuid := gen_random_uuid();
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'staff allowlist grant requires a user id' USING ERRCODE = 'SA002';
    END IF;

    INSERT INTO account_lifecycle.staff_allowlist_entry (user_id, standing, status_version)
    VALUES (p_user_id, 'active', 0)
    ON CONFLICT (user_id) DO NOTHING;

    IF FOUND THEN
        INSERT INTO account_lifecycle.staff_allowlist_transition
            (user_id, previous_standing, new_standing, status_version, actor_reference, reason)
        VALUES (p_user_id, NULL, 'active', 0, v_actor, v_reason);

        INSERT INTO account_lifecycle.outbox
            (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
        VALUES (
            v_event_id,
            'staff_allowlist.granted',
            '1',
            'staff_allowlist_entry',
            p_user_id::text,
            jsonb_build_object(
                'eventId', v_event_id,
                'type', 'staff_allowlist.granted',
                'contractVersion', '1',
                'occurredAt', now(),
                'aggregateType', 'staff_allowlist_entry',
                'aggregateId', p_user_id::text,
                'aggregateVersion', 0,
                'previousStanding', NULL,
                'newStanding', 'active',
                'actorReference', v_actor,
                'reason', v_reason));
    END IF;

    RETURN QUERY
        SELECT * FROM account_lifecycle.staff_allowlist_entry WHERE user_id = p_user_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Primitive 2 — revoke. Technical, expected-version (CAS) transition to 'revoked'. FOR UPDATE
-- serialises concurrent writers; a stale expected version raises a fail-closed error (SQLSTATE
-- 'SA001') and the newer standing is NEVER overwritten. Atomically inseparable: entry CAS +
-- transition row + outbox row, in ONE call, ONE local transaction.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.revoke_staff_allowlist_standing(
    p_user_id          uuid,
    p_expected_version bigint,
    p_actor_reference  text,
    p_reason           text)
RETURNS SETOF account_lifecycle.staff_allowlist_entry
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_prev     text;
    v_version  bigint;
    v_actor    text := account_lifecycle.normalise_staff_allowlist_text(p_actor_reference, 200);
    v_reason   text := account_lifecycle.normalise_staff_allowlist_text(p_reason, 200);
    v_next     bigint;
    v_event_id uuid := gen_random_uuid();
BEGIN
    IF p_user_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
        RAISE EXCEPTION 'staff allowlist revoke requires a user id and a non-negative expected version'
            USING ERRCODE = 'SA002';
    END IF;

    SELECT standing, status_version
      INTO v_prev, v_version
      FROM account_lifecycle.staff_allowlist_entry
     WHERE user_id = p_user_id
       FOR UPDATE;

    IF NOT FOUND OR v_version <> p_expected_version THEN
        RAISE EXCEPTION 'stale staff allowlist version'
            USING ERRCODE = 'SA001',
                  DETAIL  = 'the expected status version does not match the current staff allowlist entry';
    END IF;

    v_next := p_expected_version + 1;

    UPDATE account_lifecycle.staff_allowlist_entry
       SET standing       = 'revoked',
           status_version = v_next,
           updated_at     = now()
     WHERE user_id        = p_user_id
       AND status_version = p_expected_version;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'stale staff allowlist version' USING ERRCODE = 'SA001';
    END IF;

    INSERT INTO account_lifecycle.staff_allowlist_transition
        (user_id, previous_standing, new_standing, status_version, actor_reference, reason)
    VALUES (p_user_id, v_prev, 'revoked', v_next, v_actor, v_reason);

    INSERT INTO account_lifecycle.outbox
        (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
    VALUES (
        v_event_id,
        'staff_allowlist.revoked',
        '1',
        'staff_allowlist_entry',
        p_user_id::text,
        jsonb_build_object(
            'eventId', v_event_id,
            'type', 'staff_allowlist.revoked',
            'contractVersion', '1',
            'occurredAt', now(),
            'aggregateType', 'staff_allowlist_entry',
            'aggregateId', p_user_id::text,
            'aggregateVersion', v_next,
            'previousStanding', v_prev,
            'newStanding', 'revoked',
            'actorReference', v_actor,
            'reason', v_reason));

    RETURN QUERY
        SELECT * FROM account_lifecycle.staff_allowlist_entry WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.grant_staff_allowlist_standing(uuid, text, text)             FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.revoke_staff_allowlist_standing(uuid, bigint, text, text)     FROM PUBLIC;
REVOKE ALL ON FUNCTION account_lifecycle.normalise_staff_allowlist_text(text, int)                     FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Deterministic, idempotent runtime-privilege convergence seam for the NEW objects — the SAME
-- fixed `kpss_account_lifecycle_app` role, extended (V004's own `reconcile_runtime_privileges`
-- is NOT touched; this is a new, additional, equally-narrow reconciler). Converges BOTH
-- missing AND excess privilege: SELECT on the three new objects + EXECUTE on the two new
-- primitives + EXECUTE on this reconciler — nothing else. It cannot widen privilege, reach
-- another schema, or grant its caller anything.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.reconcile_staff_allowlist_privileges()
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

    -- Converge EXCESS privilege away: no raw DML on any of the three new objects, ever.
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.staff_allowlist_entry FROM kpss_account_lifecycle_app;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.staff_allowlist_transition FROM kpss_account_lifecycle_app;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
        ON account_lifecycle.outbox FROM kpss_account_lifecycle_app;

    -- Converge MISSING privilege in: read-only on the three new objects.
    GRANT SELECT ON account_lifecycle.staff_allowlist_entry TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.staff_allowlist_transition TO kpss_account_lifecycle_app;
    GRANT SELECT ON account_lifecycle.outbox TO kpss_account_lifecycle_app;

    -- EXECUTE only the two sanctioned mutation primitives + this reconciler.
    GRANT EXECUTE ON FUNCTION
        account_lifecycle.grant_staff_allowlist_standing(uuid, text, text),
        account_lifecycle.revoke_staff_allowlist_standing(uuid, bigint, text, text),
        account_lifecycle.reconcile_staff_allowlist_privileges()
        TO kpss_account_lifecycle_app;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.reconcile_staff_allowlist_privileges() FROM PUBLIC;

-- Wire the runtime role now when it already exists (documented install order: role BEFORE
-- migrate). When it does not exist yet this is a safe no-op — provision it, run this function
-- once as the schema owner, and restart; the startup guard fails closed until then.
SELECT account_lifecycle.reconcile_staff_allowlist_privileges();
