-- KPSS-OS Spring platform — Account Lifecycle context provisioning
-- (MIGRATION_ROADMAP §M12.4 Stage 2 / §M28, Wave 2 W2-B).
--
-- FORWARD-ONLY. V001 and V002 are NEVER edited (checksum / history stability). This is the
-- FIRST business bounded context: it lands in its OWN logical schema, isolated from the
-- foundation `public` schema and from every future context (§M28 "one SCHEMA + one ROLE per
-- bounded context; no grant on other schemas").
--
-- Account Lifecycle owns application-level ACCOUNT STANDING (§FTA6 / §M12.1) — NOT Supabase
-- identity, NOT credentials, NOT profile content, NOT Knowledge Engine roles.
--
-- HARD INVARIANTS enforced here:
--   * `user_id` is the Supabase Auth `sub` as a PLAIN UUID value — NO foreign key, NO cascade
--     to the external Supabase Auth identity store or any other table (§D2.1 / §SEC4 / §FTA6);
--   * NO cross-context foreign key of any kind;
--   * NO Knowledge Engine reviewer / publisher role column — that stays a future KE concern;
--   * canonical standing wire literals ONLY: active / suspended / pending_deletion / terminated;
--   * immutable audited transitions (§M12.1) — the transition table is append-only.
--
-- This migration adds NO business rows. There is NO Supabase Auth enumeration, NO backfill,
-- NO baseline of any real identity — an empty schema. Command authority, event production and
-- cutover are later stages (§M12.4 Stage 3+).

CREATE SCHEMA IF NOT EXISTS account_lifecycle;

-- ---------------------------------------------------------------------------
-- AccountStanding(user_id = Supabase Auth sub). One row per account.
--
-- `status_version` is the SINGLE monotonic per-account standing/status sequence
-- (§C9 aggregate_version / §C10 stream_sequence / §FTA41 "events idempotent by status
-- version"). It is the ONE clock and the durable source for the `aggregateVersion` field of
-- `account.status.changed` events — there is no competing counter. It supports later
-- ordering / idempotency / stale-event rejection. Starts at 0; NEVER negative.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.account_standing (
    user_id         UUID PRIMARY KEY,
    standing        TEXT NOT NULL,
    status_version  BIGINT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_account_standing_state
        CHECK (standing IN ('active', 'suspended', 'pending_deletion', 'terminated')),
    CONSTRAINT chk_account_standing_status_version
        CHECK (status_version >= 0)
);

-- ---------------------------------------------------------------------------
-- Immutable audited transitions (§M12.1). APPEND-ONLY:
--   * the runtime role is granted SELECT + INSERT only (see the conditional GRANT below and
--     platform-account/README.md) — no UPDATE / DELETE privilege at all;
--   * a BEFORE UPDATE OR DELETE trigger additionally raises, so history cannot be rewritten
--     even by a mis-granted or schema-owner path (defence in depth).
-- NO foreign key to `account_standing` — an audit fact must survive independently of the
-- current aggregate row.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_lifecycle.account_standing_transition (
    transition_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            UUID NOT NULL,
    previous_standing  TEXT,
    new_standing       TEXT NOT NULL,
    status_version     BIGINT NOT NULL,
    reason             TEXT NOT NULL,
    occurred_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_ast_previous_state
        CHECK (previous_standing IS NULL
               OR previous_standing IN ('active', 'suspended', 'pending_deletion', 'terminated')),
    CONSTRAINT chk_ast_new_state
        CHECK (new_standing IN ('active', 'suspended', 'pending_deletion', 'terminated')),
    CONSTRAINT chk_ast_status_version CHECK (status_version >= 0),
    CONSTRAINT chk_ast_reason_len CHECK (char_length(reason) BETWEEN 1 AND 100)
);

CREATE INDEX IF NOT EXISTS idx_account_standing_transition_user
    ON account_lifecycle.account_standing_transition (user_id, status_version);

CREATE OR REPLACE FUNCTION account_lifecycle.reject_transition_history_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION
        'account_lifecycle.account_standing_transition is append-only (immutable audited transitions, MIGRATION_ROADMAP M12.1)';
END;
$$;

DROP TRIGGER IF EXISTS trg_account_standing_transition_immutable
    ON account_lifecycle.account_standing_transition;
CREATE TRIGGER trg_account_standing_transition_immutable
    BEFORE UPDATE OR DELETE ON account_lifecycle.account_standing_transition
    FOR EACH ROW EXECUTE FUNCTION account_lifecycle.reject_transition_history_mutation();

-- ---------------------------------------------------------------------------
-- Runtime privilege (§M28 / §M9.6 R3). The Account Lifecycle RUNTIME role is a plain
-- non-privileged application role: DML on its own two tables, and on the transition table
-- only SELECT + INSERT (append-only). It gets NO schema-owner right, NO CREATE, and NO grant
-- on `public` or any sibling schema.
--
-- The GRANT is CONDITIONAL on the role already existing: infra provisions the login role
-- (name below) out of band, exactly as the foundation runtime role is provisioned. When the
-- role is absent (e.g. a foundation integration test that does not run the Account Lifecycle
-- context) this block is a safe no-op and the schema is simply created unused.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_account_lifecycle_app') THEN
        GRANT USAGE ON SCHEMA account_lifecycle TO kpss_account_lifecycle_app;
        GRANT SELECT, INSERT, UPDATE, DELETE
            ON account_lifecycle.account_standing TO kpss_account_lifecycle_app;
        GRANT SELECT, INSERT
            ON account_lifecycle.account_standing_transition TO kpss_account_lifecycle_app;
    END IF;
END
$$;
