-- KPSS-OS Spring platform — Account Lifecycle registration shadow / event consumption
-- (MIGRATION_ROADMAP §M12.3 SHADOW / §M12.4 Stage 4 / §M9.3 consumer, Wave 2 W2-D).
--
-- FORWARD-ONLY. V001 / V002 / V003 / V004 / V005 are NEVER edited (Flyway checksum + history
-- stability). This is the FIRST and ONLY W2-D migration.
--
-- WHY THIS MIGRATION EXISTS
--   The Wave-1 foundation ships only the PRODUCE side (outbox -> relay -> backbone). There is
--   no Spring consumer inbox, and the foundation idempotency / work-queue tables live in the
--   `public` schema which the Account Lifecycle runtime role is fenced out of (W2-B / §M28).
--   A durable consumer receipt for the Account Lifecycle context therefore needs its own
--   Account-owned state — the smallest such state.
--
-- WHAT THIS MIGRATION ADDS
--   1. `account_registration_receipt` — a durable, append-only, Account-Lifecycle-OWNED
--      consumer receipt keyed by `(consumer_name, event_id)` (transport idempotency /
--      at-least-once dedup, §M9.3). A BEFORE UPDATE/DELETE trigger makes it immutable by any
--      role. No payload, no token, no secret — stable identifiers + a bounded outcome only.
--   2. `consume_account_registration(...)` — the ONE sanctioned consume path: a SECURITY
--      DEFINER function (owned by the schema authority, pinned search_path, validated inputs,
--      no dynamic SQL, PUBLIC EXECUTE revoked) that, in the caller's single local
--      transaction, applies the business effect via the ACCEPTED W2-B primitive
--      `bootstrap_active_standing` (anti-resurrection lives there) and records the receipt
--      AFTER the effect. Business effect + receipt commit together or roll back together.
--      A registration event NEVER calls `apply_standing_transition` — it cannot transition an
--      existing suspended / pending_deletion / terminated standing.
--   3. `reconcile_shadow_privileges()` — a deterministic, idempotent, parameterless
--      privilege-convergence seam for the FIXED normal runtime role
--      `kpss_account_lifecycle_app` (the accepted W2-D consumer identity — NOT the W2-C
--      backfill role). It converges the runtime role's W2-D authority to exactly: EXECUTE on
--      `consume_account_registration` + SELECT on the receipt. It also converges every W2-D
--      capability AWAY from `kpss_account_lifecycle_backfill`. It cannot widen privilege,
--      reach another schema, run DDL, or grant its caller anything.
--
-- STILL: NO Supabase Auth call, NO service_role, NO auth.users access, NO real identity, NO
-- account command authority, NO authoritative `account.status.changed` producer, NO
-- `account.status.changed` / `account.deletion_requested` consumption into standing, NO
-- cutover, NO writer switch. Account Lifecycle stays LEGACY_AUTHORITY / not provisioned /
-- non-authoritative. The consumer is SHADOW — observation only. Local Testcontainers / local
-- PostgreSQL is not external target provisioning.

-- ---------------------------------------------------------------------------
-- 1. Durable consumer receipt (Account-Lifecycle-owned, own schema).
--    (consumer_name, event_id) uniqueness => a redelivered event_id is a no-op.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.account_registration_receipt (
    consumer_name  TEXT        NOT NULL,
    event_id       UUID        NOT NULL,
    user_id        UUID        NOT NULL,
    outcome        TEXT        NOT NULL,
    consumed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_account_registration_receipt PRIMARY KEY (consumer_name, event_id),
    CONSTRAINT chk_arr_consumer_name
        CHECK (char_length(consumer_name) BETWEEN 3 AND 64
               AND consumer_name ~ '^[a-z0-9][a-z0-9._-]*$'),
    CONSTRAINT chk_arr_outcome
        CHECK (outcome IN ('bootstrap_created', 'bootstrap_existing'))
);

CREATE INDEX IF NOT EXISTS idx_account_registration_receipt_user
    ON account_lifecycle.account_registration_receipt (user_id);

-- Append-only: the receipt is a durable at-least-once dedup fact. It is never rewritten or
-- deleted — not by the runtime role, not by a mis-granted path, not by the schema owner.
CREATE OR REPLACE FUNCTION account_lifecycle.reject_registration_receipt_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION
        'account_lifecycle.account_registration_receipt is append-only (W2-D durable consumer receipt, MIGRATION_ROADMAP M9.3)'
        USING ERRCODE = 'AD005';
END;
$$;

DROP TRIGGER IF EXISTS trg_account_registration_receipt_immutable
    ON account_lifecycle.account_registration_receipt;
CREATE TRIGGER trg_account_registration_receipt_immutable
    BEFORE UPDATE OR DELETE ON account_lifecycle.account_registration_receipt
    FOR EACH ROW EXECUTE FUNCTION account_lifecycle.reject_registration_receipt_mutation();

-- ---------------------------------------------------------------------------
-- 2. The one sanctioned consume path — receipt + business effect in ONE transaction.
--
--   Fast path: this consumer already receipted this event_id -> RETURN 'duplicate', no effect.
--   Otherwise: apply the ACCEPTED W2-B primitive, then record the receipt. If the receipt
--   INSERT loses a concurrent race (ON CONFLICT DO NOTHING -> 0 rows) the bootstrap call was
--   an idempotent no-op and we RETURN 'duplicate'. The receipt is written AFTER the effect
--   and only becomes durable when the whole transaction commits — never a "consumed" mark
--   before the durable business effect.
--
--   Anti-resurrection: `bootstrap_active_standing` INSERTs active@0 ON CONFLICT DO NOTHING, so
--   an existing suspended / pending_deletion / terminated / active standing is returned
--   UNCHANGED and no transition row is written. A registration event is identity-registration
--   propagation, never ReactivateAccount / restore-deleted.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.consume_account_registration(
    p_consumer_name text,
    p_event_id      uuid,
    p_user_id       uuid,
    p_reason        text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
DECLARE
    v_consumer text := lower(btrim(coalesce(p_consumer_name, '')));
    v_before   text;
    v_inserted bigint;
    v_outcome  text;
BEGIN
    IF p_event_id IS NULL OR p_user_id IS NULL THEN
        RAISE EXCEPTION 'account registration consumption requires an event id and a user id'
            USING ERRCODE = 'AD002';
    END IF;
    IF char_length(v_consumer) < 3 OR char_length(v_consumer) > 64
       OR v_consumer !~ '^[a-z0-9][a-z0-9._-]*$' THEN
        RAISE EXCEPTION 'invalid consumer name' USING ERRCODE = 'AD002';
    END IF;

    -- fast idempotency check (a prior consumption committed its receipt)
    PERFORM 1
      FROM account_lifecycle.account_registration_receipt
     WHERE consumer_name = v_consumer AND event_id = p_event_id;
    IF FOUND THEN
        RETURN 'duplicate';
    END IF;

    SELECT standing INTO v_before
      FROM account_lifecycle.account_standing
     WHERE user_id = p_user_id;

    -- business effect via the ACCEPTED W2-B primitive (no weaker direct INSERT path)
    PERFORM account_lifecycle.bootstrap_active_standing(p_user_id, p_reason);

    v_outcome := CASE WHEN v_before IS NULL THEN 'bootstrap_created' ELSE 'bootstrap_existing' END;

    INSERT INTO account_lifecycle.account_registration_receipt (consumer_name, event_id, user_id, outcome)
    VALUES (v_consumer, p_event_id, p_user_id, v_outcome)
    ON CONFLICT (consumer_name, event_id) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    IF v_inserted = 0 THEN
        -- a concurrent consumption of the SAME event_id won the receipt; our bootstrap call
        -- was an idempotent no-op. One logical consumption; this one is the duplicate.
        RETURN 'duplicate';
    END IF;

    RETURN v_outcome;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.consume_account_registration(text, uuid, uuid, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 3. Deterministic W2-D privilege-convergence seam.
--
-- Parameterless, fixed body, pinned search_path, SECURITY DEFINER owned by the schema
-- authority. It grants the CALLER nothing. It converges the FIXED normal runtime role
-- `kpss_account_lifecycle_app` (the accepted W2-D consumer identity) to exactly its W2-D
-- baseline — EXECUTE on `consume_account_registration` + SELECT on the receipt — and REVOKES
-- every raw receipt DML from it. It also converges EVERY W2-D capability AWAY from the W2-C
-- backfill role `kpss_account_lifecycle_backfill` (defence in depth; that role must never be
-- the event consumer). Safe to run any number of times.
--
-- Run this ONCE as the schema owner after provisioning the runtime role if it is created
-- AFTER the migration (install order role-after-migrate); it also runs at the end of this
-- migration for the role-before-migrate case.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_lifecycle.reconcile_shadow_privileges()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = account_lifecycle, pg_temp
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_app') THEN
        GRANT USAGE ON SCHEMA account_lifecycle TO kpss_account_lifecycle_app;

        -- Converge EXCESS away: the runtime role never gets raw receipt DML.
        REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
            ON account_lifecycle.account_registration_receipt FROM kpss_account_lifecycle_app;

        -- Converge MISSING in: read the receipt + EXECUTE the one sanctioned consume path.
        GRANT SELECT ON account_lifecycle.account_registration_receipt TO kpss_account_lifecycle_app;
        GRANT EXECUTE ON FUNCTION
            account_lifecycle.consume_account_registration(text, uuid, uuid, text),
            account_lifecycle.reconcile_shadow_privileges()
            TO kpss_account_lifecycle_app;
    END IF;

    -- The W2-C backfill role must NEVER be the event consumer — converge EVERY W2-D
    -- capability away from it (a REVOKE of a never-granted privilege is a harmless no-op).
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_backfill') THEN
        REVOKE ALL ON account_lifecycle.account_registration_receipt FROM kpss_account_lifecycle_backfill;
        REVOKE ALL ON FUNCTION
            account_lifecycle.consume_account_registration(text, uuid, uuid, text),
            account_lifecycle.reconcile_shadow_privileges()
            FROM kpss_account_lifecycle_backfill;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION account_lifecycle.reconcile_shadow_privileges() FROM PUBLIC;

-- Wire the roles now (role-before-migrate). A safe no-op when a role is absent.
SELECT account_lifecycle.reconcile_shadow_privileges();
