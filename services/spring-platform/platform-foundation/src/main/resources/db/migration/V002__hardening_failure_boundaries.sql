-- KPSS-OS Spring platform — failure-boundary hardening (M9.6 adversarial-audit remediation).
--
-- FORWARD-ONLY. V001 is NEVER edited (checksum/history stability on databases where it is
-- already applied). Every statement here is additive and idempotent:
--   * new NULLABLE columns only — no table recreation, no data deletion, no NOT NULL that
--     would reject legacy rows;
--   * ADD COLUMN IF NOT EXISTS so a partially-upgraded local DB re-runs cleanly.
--
-- §DP30 expand -> migrate -> contract: this is an EXPAND step. A future CONTRACT migration
-- may tighten these once every reader/writer emits them and legacy rows have aged out.

-- ---------------------------------------------------------------------------
-- R1 — worker completion generation provenance (M96-WORKER-STALE-GENERATION-ACK).
--
-- `complete()` clears the ACTIVE lease fields when work leaves the LEASED state, so they
-- cannot prove which lease generation actually completed the work. These IMMUTABLE columns
-- record the completing generation, written in the SAME statement that transitions to
-- COMPLETED. A stale worker (its lease reclaimed by another worker) that retries compl()
-- now fails closed instead of receiving a false idempotent success.
--
-- A legacy COMPLETED row created before this migration has NULL provenance and is treated
-- as unprovable -> a duplicate completion attempt on it fails closed (never fabricated).
-- ---------------------------------------------------------------------------
ALTER TABLE platform_work_queue
    ADD COLUMN IF NOT EXISTS completed_by_token UUID,
    ADD COLUMN IF NOT EXISTS completed_by_owner TEXT;

-- ---------------------------------------------------------------------------
-- R6 — idempotency reservation ownership + crash recovery
-- (M96-IDEMPOTENCY-UNSAFE-COMPLETION).
--
-- `begin()` previously created an IN_PROGRESS row that ANY caller knowing (key, operation)
-- could complete, and a crashed IN_PROGRESS reservation was stuck forever.
--
--   reservation_token       — a random per-reservation ownership token. `complete()` now
--                             requires it. Retained after COMPLETED so a response-loss
--                             duplicate complete() by the SAME owner is a safe idempotent
--                             success while a stale/foreign token fails closed.
--   reservation_expires_at  — a finite infrastructure lease (PostgreSQL `now()` is the
--                             authority, never a worker wall clock). An expired IN_PROGRESS
--                             reservation is atomically reclaimable by the next
--                             same-fingerprint begin() (exactly one concurrent reclaimer
--                             wins). A legacy IN_PROGRESS row with NULL token/expiry is
--                             treated as abandoned and reclaimable.
-- ---------------------------------------------------------------------------
ALTER TABLE platform_idempotency_key
    ADD COLUMN IF NOT EXISTS reservation_token UUID,
    ADD COLUMN IF NOT EXISTS reservation_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_platform_idem_reclaimable
    ON platform_idempotency_key (reservation_expires_at)
    WHERE state = 'IN_PROGRESS';
