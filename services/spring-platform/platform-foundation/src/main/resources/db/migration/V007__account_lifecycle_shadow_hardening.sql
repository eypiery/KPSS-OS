-- KPSS-OS Spring platform — Account Lifecycle registration shadow hardening
-- (Wave 2 W2-D remediation of the canonical Codex GPT-5.6 audit of bea9deb).
--
-- FORWARD-ONLY. V001 / V002 / V003 / V004 / V005 / V006 are NEVER edited (Flyway checksum +
-- history stability). This is the ONLY W2-D remediation migration in the Account Lifecycle
-- stream.
--
-- Codex blocker W2_D_RECONCILER_RUNTIME_SELF_REGRANT (MEDIUM):
--   V006 grants the NORMAL runtime role `kpss_account_lifecycle_app` EXECUTE on the
--   SECURITY DEFINER routine `account_lifecycle.reconcile_shadow_privileges()`. An operator
--   who REVOKEs the runtime's `consume_account_registration` EXECUTE / receipt SELECT for
--   incident containment can be undone by the runtime itself calling that routine. This
--   violates M39 revocable least privilege.
--
-- This migration:
--   1. CREATE OR REPLACE `reconcile_shadow_privileges()` with a corrected body that NO LONGER
--      grants the runtime EXECUTE on itself, and that CONVERGES that excess grant AWAY (the
--      runtime keeps ONLY EXECUTE on `consume_account_registration` + SELECT on the receipt).
--      Owner / migration authority retains the reconciliation capability (owner privilege).
--   2. Explicitly REVOKE the V006-granted runtime EXECUTE on `reconcile_shadow_privileges()`.
--   3. Re-assert PUBLIC / backfill-role denial.
--   4. Run the corrected reconciler once (role-before-migrate).
--
-- The OTHER two Codex blockers are code-only:
--   * W2_D_CURSOR_LATE_COMMIT_INVISIBILITY — fixed in the LOCAL backbone-transport schema,
--     which has NO Flyway stream: `PostgresEventBackbone.ensureSchema()` is the Java-driven,
--     forward-only, additive migration mechanism for the `kpss_platform_backbone` database
--     (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS append_xid xid8 DEFAULT pg_current_xact_id()`
--     + index). It is a SEPARATE physical datastore and a SEPARATE migration mechanism from
--     this Account Lifecycle Flyway stream; forcing that DDL into V007 would target the wrong
--     database.
--   * W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS — `RegistrationEventValidator` only (no DB change).
--
-- STILL: NO Supabase call, NO service_role, NO auth.users, NO account command authority, NO
-- authoritative event producer, NO cutover, NO writer switch. Account Lifecycle stays
-- LEGACY_AUTHORITY / not provisioned / non-authoritative.

-- ---------------------------------------------------------------------------
-- 1. Corrected privilege-convergence seam — owner / migration authority ONLY.
--
-- Same signature as V006. The runtime role's W2-D baseline is now EXACTLY:
--   EXECUTE consume_account_registration(text,uuid,uuid,text) + SELECT account_registration_receipt.
-- It NEVER gets EXECUTE on this routine, so it cannot restore an operator-revoked privilege.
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

        -- Converge EXCESS away: no raw receipt DML, and NO self-service reconciliation
        -- (W2-D remediation W2_D_RECONCILER_RUNTIME_SELF_REGRANT).
        REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
            ON account_lifecycle.account_registration_receipt FROM kpss_account_lifecycle_app;
        REVOKE EXECUTE ON FUNCTION
            account_lifecycle.reconcile_shadow_privileges()
            FROM kpss_account_lifecycle_app;

        -- Converge MISSING in: read the receipt + EXECUTE the one sanctioned consume path.
        GRANT SELECT ON account_lifecycle.account_registration_receipt TO kpss_account_lifecycle_app;
        GRANT EXECUTE ON FUNCTION
            account_lifecycle.consume_account_registration(text, uuid, uuid, text)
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

-- ---------------------------------------------------------------------------
-- 2. Directly revoke the V006-granted runtime EXECUTE (belt-and-braces — the corrected
--    reconciler above also revokes it; this makes the intent explicit even before the
--    reconciler runs, and covers a database where the reconciler is not re-run).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_app') THEN
        REVOKE EXECUTE ON FUNCTION account_lifecycle.reconcile_shadow_privileges()
            FROM kpss_account_lifecycle_app;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'kpss_account_lifecycle_backfill') THEN
        REVOKE EXECUTE ON FUNCTION account_lifecycle.reconcile_shadow_privileges()
            FROM kpss_account_lifecycle_backfill;
    END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 3. Apply the corrected convergence now (role-before-migrate). A safe no-op when the role
--    is absent (role-after-migrate: run this once as the schema owner and restart).
-- ---------------------------------------------------------------------------
SELECT account_lifecycle.reconcile_shadow_privileges();
