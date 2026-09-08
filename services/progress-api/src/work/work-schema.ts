/**
 * @fileoverview Idempotent DDL for the M9.4 durable work-queue + durable-workflow
 * capability (MIGRATION_ROADMAP §M9.4, PLATFORM_ARCHITECTURE §J1–§J14, §J30).
 *
 * REUSABLE PATTERN — the pilot instance lives in the Progress service DB
 * (`kpss_progress_db`), but this schema is a self-contained per-logical-DB
 * capability: any domain that later needs a durable queue / workflow runs the
 * same DDL against its OWN database. There is NO central / shared work database
 * and NO cross-domain FK — a domain's workers use that domain's own queue
 * (§J4: shared infrastructure provides primitives, never domain business state).
 *
 * Tables (Progress-owned in the pilot):
 *   - `work_queue`         — durable directed-work items with lease + retry + DLQ state
 *   - `workflow_instance`  — durable multi-step workflow state with optimistic revision
 *     + `initial_state` = IMMUTABLE creation intent, distinct from mutable `state`
 *       (FINDING-M94-08 — create idempotency must compare creation intent, never
 *       the evolving execution state)
 *   - `work_canary_ledger` — the canary handler's effect table (at-least-once idempotency proof)
 *
 * Runs inside `runProgressMigrations`' transaction — `CREATE ... IF NOT EXISTS`
 * plus additive `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` for existing schemas,
 * forward-only, safe on existing data, no fabricated history, local-testable (§DP30).
 */

import type postgres from "postgres";

/** A `postgres.Sql` client or an in-flight transaction handle — both callable. */
export type SqlExecutor = postgres.Sql | postgres.TransactionSql;

/** Durable work-item lifecycle (§J8). Names are stable wire values used in CHECKs. */
export const WORK_STATES = ["PENDING", "LEASED", "RETRY_WAIT", "COMPLETED", "DEAD_LETTER", "CANCELLED"] as const;
export type WorkState = (typeof WORK_STATES)[number];

/** Terminal states — a work item in one of these is never claimed again. */
export const WORK_TERMINAL_STATES: readonly WorkState[] = ["COMPLETED", "DEAD_LETTER", "CANCELLED"];

/** Generic durable-workflow lifecycle (§J14). Business step state lives in `state` JSONB. */
export const WORKFLOW_STATUSES = ["RUNNING", "COMPLETED", "FAILED", "CANCELLED"] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

function quoted(values: readonly string[]): string {
  return values.map((v) => `'${v}'`).join(", ");
}

/**
 * Create the durable work-queue table + its claim / reclaim indexes. Idempotent.
 * `work_queue` is delivery + lease + retry + DLQ state — NOT user-facing business
 * truth (§J23). The persisted `payload` is a bounded immutable snapshot; it is
 * never logged.
 */
export async function applyWorkQueueSchema(sql: SqlExecutor): Promise<void> {
  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS work_queue (
      id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      work_type          TEXT NOT NULL,
      work_version       TEXT NOT NULL DEFAULT '1',
      payload            JSONB NOT NULL,
      state              TEXT NOT NULL DEFAULT 'PENDING',
      attempt_count      INTEGER NOT NULL DEFAULT 0,
      max_attempts       INTEGER NOT NULL DEFAULT 5,
      available_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      lease_owner        TEXT,
      lease_token        UUID,
      lease_acquired_at  TIMESTAMPTZ,
      lease_expires_at   TIMESTAMPTZ,
      last_error         TEXT,
      redrive_count      INTEGER NOT NULL DEFAULT 0,
      last_redriven_at   TIMESTAMPTZ,
      reclaim_count      INTEGER NOT NULL DEFAULT 0,
      dedupe_key         TEXT,
      created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      completed_at       TIMESTAMPTZ,
      dead_lettered_at   TIMESTAMPTZ,
      CONSTRAINT work_queue_state_chk       CHECK (state IN (${quoted(WORK_STATES)})),
      CONSTRAINT work_queue_attempt_chk     CHECK (attempt_count >= 0),
      CONSTRAINT work_queue_reclaim_chk     CHECK (reclaim_count >= 0),
      CONSTRAINT work_queue_max_attempts_chk CHECK (max_attempts >= 1),
      CONSTRAINT work_queue_last_error_len_chk CHECK (last_error IS NULL OR char_length(last_error) <= 1000),
      CONSTRAINT work_queue_payload_size_chk CHECK (pg_column_size(payload) <= 16384),
      CONSTRAINT work_queue_dedupe_uq        UNIQUE (work_type, dedupe_key)
    );
  `);

  // Claim: WHERE state IN ('PENDING','RETRY_WAIT') AND available_at <= now()
  //   OR (state = 'LEASED' AND lease_expires_at < now())  -- expired-lease reclaim
  // ORDER BY available_at, id  FOR UPDATE SKIP LOCKED  LIMIT n.
  await sql.unsafe(`
    CREATE INDEX IF NOT EXISTS idx_work_queue_claimable
      ON work_queue (available_at, id)
      WHERE state IN ('PENDING', 'RETRY_WAIT');
  `);
  await sql.unsafe(`
    CREATE INDEX IF NOT EXISTS idx_work_queue_expired_lease
      ON work_queue (lease_expires_at)
      WHERE state = 'LEASED';
  `);
  await sql.unsafe(`
    CREATE INDEX IF NOT EXISTS idx_work_queue_state ON work_queue (state);
  `);
}

/**
 * Create the durable-workflow instance table (§J14). Smallest capability that can
 * later carry M40 / Wave-4 / M18 workflows without losing state across restart:
 * `revision` is the optimistic-concurrency token, `state` is the opaque MUTABLE
 * step payload, `status` is the generic lifecycle.
 *
 * `initial_state` (FINDING-M94-08) is the IMMUTABLE creation intent — the exact
 * `initialState` a workflow was created with. Ordinary transitions never touch
 * it; create-idempotency retries compare against it (NOT the evolving `state`).
 * It is NULLABLE: pre-remediation rows have no recorded creation intent and are
 * treated as UNVERIFIABLE (fail closed on a colliding create) — never
 * backfilled from `state`, which would fabricate history (§MIG).
 *
 * Idempotent: `CREATE TABLE IF NOT EXISTS` for fresh DBs + additive
 * `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` for an existing M9.4 schema.
 */
export async function applyWorkflowSchema(sql: SqlExecutor): Promise<void> {
  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS workflow_instance (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      workflow_type     TEXT NOT NULL,
      workflow_version  TEXT NOT NULL DEFAULT '1',
      status            TEXT NOT NULL DEFAULT 'RUNNING',
      state             JSONB NOT NULL DEFAULT '{}'::jsonb,
      initial_state     JSONB,
      revision          INTEGER NOT NULL DEFAULT 0,
      idempotency_key   TEXT,
      last_error        TEXT,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
      finished_at       TIMESTAMPTZ,
      CONSTRAINT workflow_instance_status_chk   CHECK (status IN (${quoted(WORKFLOW_STATUSES)})),
      CONSTRAINT workflow_instance_revision_chk CHECK (revision >= 0),
      CONSTRAINT workflow_instance_last_error_len_chk CHECK (last_error IS NULL OR char_length(last_error) <= 1000),
      CONSTRAINT workflow_instance_state_size_chk CHECK (pg_column_size(state) <= 65536),
      CONSTRAINT workflow_instance_initial_state_size_chk CHECK (initial_state IS NULL OR pg_column_size(initial_state) <= 65536),
      CONSTRAINT workflow_instance_idem_uq       UNIQUE (workflow_type, idempotency_key)
    );
  `);
  // Additive for an existing M9.4 schema (FINDING-M94-08). No backfill — legacy
  // rows keep initial_state NULL (provenance unknown). Idempotent.
  await sql.unsafe(`ALTER TABLE workflow_instance ADD COLUMN IF NOT EXISTS initial_state JSONB;`);
  await sql.unsafe(`ALTER TABLE workflow_instance DROP CONSTRAINT IF EXISTS workflow_instance_initial_state_size_chk;`);
  await sql.unsafe(`
    ALTER TABLE workflow_instance ADD CONSTRAINT workflow_instance_initial_state_size_chk
      CHECK (initial_state IS NULL OR pg_column_size(initial_state) <= 65536);
  `);
  await sql.unsafe(`
    CREATE INDEX IF NOT EXISTS idx_workflow_instance_running
      ON workflow_instance (updated_at)
      WHERE status = 'RUNNING';
  `);
}

/**
 * Canary effect table — the M11 "canary background job runs idempotently"
 * exit-gate proof. The handler inserts `ON CONFLICT (idempotency_key) DO NOTHING`,
 * so redelivery (at-least-once, §J7) leaves exactly one row. Idempotent DDL.
 */
export async function applyWorkCanarySchema(sql: SqlExecutor): Promise<void> {
  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS work_canary_ledger (
      idempotency_key TEXT PRIMARY KEY,
      workflow_id     UUID,
      note            TEXT NOT NULL,
      executed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
      execution_count INTEGER NOT NULL DEFAULT 1
    );
  `);
}

/** Apply all three schemas — the single entry point a domain's migration runner calls. */
export async function applyDurableWorkSchema(sql: SqlExecutor): Promise<void> {
  await applyWorkQueueSchema(sql);
  await applyWorkflowSchema(sql);
  await applyWorkCanarySchema(sql);
}
