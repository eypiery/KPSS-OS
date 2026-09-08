/**
 * @fileoverview PostgreSQL adapter for the M9.4 {@link WorkflowStore} capability
 * (MIGRATION_ROADMAP §M9.4). Runs against the DOMAIN's own `postgres.Sql` (the
 * pilot: `kpss_progress_db`) — the workflow instance table and the work queue
 * live in the SAME database, which is what makes `transitionAndEnqueue` a single
 * local transaction rather than a distributed one (§J22, no 2PC).
 *
 * All correctness is durable: reload the instance from the DB after any restart
 * and the `revision` / `status` / `state` are exactly what the last committed
 * transition left. No in-memory orchestration state is required.
 */

import type postgres from "postgres";
import { sanitizeWorkError } from "./sanitize.js";
import { PostgresWorkQueue } from "./postgres-work-queue.js";
import type { EnqueueInput } from "./work-queue.js";
import {
  WorkflowConflictError,
  WorkflowIdempotencyConflictError,
  type WorkflowStore,
  type WorkflowInstance,
  type CreateWorkflowInput,
  type CreateWorkflowResult,
  type WorkflowTransition,
  type TransitionResult,
} from "./workflow-store.js";
import type { WorkflowStatus } from "./work-schema.js";

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}
function toIsoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : toIso(value);
}
function parseState(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return (raw ?? {}) as Record<string, unknown>;
}

/** Wrap an object as a `jsonb` bind value — never `JSON.stringify(x)::jsonb` (double-encodes on prepared statements). */
function jsonb(sql: postgres.Sql, value: Record<string, unknown>): ReturnType<postgres.Sql["json"]> {
  return sql.json(value as Parameters<postgres.Sql["json"]>[0]);
}

interface WorkflowRow {
  id: string;
  workflow_type: string;
  workflow_version: string;
  status: WorkflowStatus;
  state: unknown;
  revision: number;
  idempotency_key: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

function mapRow(r: WorkflowRow): WorkflowInstance {
  return {
    workflowId: String(r.id),
    workflowType: String(r.workflow_type),
    workflowVersion: String(r.workflow_version),
    status: r.status,
    state: parseState(r.state),
    revision: Number(r.revision),
    idempotencyKey: r.idempotency_key,
    lastError: r.last_error,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
    finishedAt: toIsoOrNull(r.finished_at),
  };
}

const FINISHED: readonly WorkflowStatus[] = ["COMPLETED", "FAILED", "CANCELLED"];

export class PostgresWorkflowStore implements WorkflowStore {
  private readonly queue: PostgresWorkQueue;

  constructor(private readonly sql: postgres.Sql) {
    this.queue = new PostgresWorkQueue(sql);
  }

  async create(input: CreateWorkflowInput): Promise<CreateWorkflowResult> {
    const idem = input.idempotencyKey ?? null;
    const workflowVersion = input.workflowVersion ?? "1";
    const initialState = input.initialState ?? {};
    // R4 — one INSERT durably persists the mutable `state` AND the IMMUTABLE
    // `initial_state` (creation intent) atomically. There is no crash window
    // where the workflow exists but its creation provenance does not.
    const doInsert = () =>
      this.sql<{ id: string }[]>`
        INSERT INTO workflow_instance (workflow_type, workflow_version, state, initial_state, idempotency_key)
        VALUES (
          ${input.workflowType}, ${workflowVersion},
          ${jsonb(this.sql, initialState)}, ${jsonb(this.sql, initialState)}, ${idem}
        )
        ON CONFLICT ON CONSTRAINT workflow_instance_idem_uq DO NOTHING
        RETURNING id
      `;

    const inserted = await doInsert();
    if (inserted.length === 1) return { workflowId: String(inserted[0].id), deduplicated: false };

    // FINDING-M94-08 — create idempotency compares against the IMMUTABLE creation
    // intent (`initial_state` + `workflow_version`), NEVER the mutable execution
    // `state` (which normal transitions advance). A replay of the exact original
    // create request must dedupe regardless of how far the workflow has run.
    let existing = await this.lookupIdempotent(input.workflowType, idem, initialState);
    if (!existing) {
      // Narrow race: the conflicting row vanished between the two statements. Retry once.
      const retry = await doInsert();
      if (retry.length === 1) return { workflowId: String(retry[0].id), deduplicated: false };
      existing = await this.lookupIdempotent(input.workflowType, idem, initialState);
      if (!existing) {
        throw new WorkflowConflictError(
          `create: workflow idempotency conflict for ${input.workflowType} could not be resolved (transient) — retry`,
          { field: "idempotencyKey" },
        );
      }
    }
    if (!existing.creationIntentPresent) {
      // R3 — a pre-FINDING-M94-08 row has no recorded immutable creation intent.
      // Equivalence CANNOT be proven; do not guess, do not compare mutable state,
      // do not silently dedupe. Fail closed. (Never backfilled from `state` — §MIG.)
      throw new WorkflowIdempotencyConflictError(
        `create: idempotency key for ${input.workflowType} collides with a workflow whose immutable ` +
          `creation intent is unavailable (pre-remediation row) — cannot prove equivalence, fail closed`,
        "unverifiableCreationIntent",
        { workflowId: existing.id },
      );
    }
    if (existing.workflowVersion !== workflowVersion) {
      throw new WorkflowIdempotencyConflictError(
        `create: idempotency key for ${input.workflowType} already used with workflowVersion ` +
          `"${existing.workflowVersion}" (requested "${workflowVersion}") — fail closed`,
        "workflowVersion",
        { workflowId: existing.id },
      );
    }
    if (!existing.creationIntentSame) {
      throw new WorkflowIdempotencyConflictError(
        `create: idempotency key for ${input.workflowType} already used with a semantically DIFFERENT ` +
          `initial state — fail closed`,
        "initialState",
        { workflowId: existing.id },
      );
    }
    return { workflowId: existing.id, deduplicated: true };
  }

  /**
   * Fetch the existing idempotency-keyed instance's IMMUTABLE creation identity:
   * its `workflow_version` and whether its recorded `initial_state` (creation
   * intent) is present and JSONB-equivalent to the requested one. The mutable
   * `state` column is NEVER used for a create-equivalence check.
   */
  private async lookupIdempotent(
    workflowType: string,
    idem: string | null,
    initialState: Record<string, unknown>,
  ): Promise<{
    id: string;
    workflowVersion: string;
    creationIntentPresent: boolean;
    creationIntentSame: boolean;
  } | null> {
    const [row] = await this.sql<
      { id: string; workflow_version: string; intent_present: boolean; intent_same: boolean }[]
    >`
      SELECT id, workflow_version,
             (initial_state IS NOT NULL) AS intent_present,
             (initial_state IS NOT NULL AND initial_state = ${jsonb(this.sql, initialState)}::jsonb) AS intent_same
      FROM workflow_instance
      WHERE workflow_type = ${workflowType} AND idempotency_key = ${idem}
    `;
    return row
      ? {
          id: String(row.id),
          workflowVersion: String(row.workflow_version),
          creationIntentPresent: Boolean(row.intent_present),
          creationIntentSame: Boolean(row.intent_same),
        }
      : null;
  }

  async get(workflowId: string): Promise<WorkflowInstance | null> {
    const [r] = await this.sql<WorkflowRow[]>`
      SELECT id, workflow_type, workflow_version, status, state, revision, idempotency_key,
             last_error, created_at, updated_at, finished_at
      FROM workflow_instance WHERE id = ${workflowId}::uuid
    `;
    return r ? mapRow(r) : null;
  }

  async transition(
    workflowId: string,
    expectedRevision: number,
    change: WorkflowTransition,
  ): Promise<TransitionResult> {
    return this.applyTransition(this.sql, workflowId, expectedRevision, change);
  }

  async transitionAndEnqueue(
    workflowId: string,
    expectedRevision: number,
    change: WorkflowTransition,
    work: readonly EnqueueInput[],
  ): Promise<{ transition: TransitionResult; workIds: string[] }> {
    const result = await this.sql.begin(async (tx) => {
      // The CAS transition FIRST — if it conflicts, we throw and the whole tx
      // (including any enqueue that would have followed) rolls back.
      const transition = await this.applyTransition(tx, workflowId, expectedRevision, change);
      const workIds: string[] = [];
      for (const item of work) {
        const enq = await this.queue.enqueue(item, tx);
        workIds.push(enq.workId);
      }
      return { transition, workIds };
    });
    return result as { transition: TransitionResult; workIds: string[] };
  }

  async complete(
    workflowId: string,
    expectedRevision: number,
    finalState?: Record<string, unknown>,
  ): Promise<TransitionResult> {
    return this.applyTransition(this.sql, workflowId, expectedRevision, {
      status: "COMPLETED",
      ...(finalState !== undefined ? { state: finalState } : {}),
    });
  }

  /**
   * CAS core, usable on `this.sql` or an in-flight `tx`. `WHERE revision =
   * expectedRevision AND status = 'RUNNING'` — a finished workflow or a moved
   * revision both yield 0 rows → {@link WorkflowConflictError} (fail closed).
   */
  private async applyTransition(
    db: postgres.Sql | postgres.TransactionSql,
    workflowId: string,
    expectedRevision: number,
    change: WorkflowTransition,
  ): Promise<TransitionResult> {
    const nextStatus = change.status ?? null;
    const setState = change.state !== undefined;
    const lastError =
      change.lastError === undefined || change.lastError === null ? null : sanitizeWorkError(change.lastError);
    const clearError = change.lastError === null;
    const finishing = nextStatus !== null && FINISHED.includes(nextStatus);

    const r = await db<{ revision: number; status: WorkflowStatus }[]>`
      UPDATE workflow_instance
      SET revision = revision + 1,
          status = COALESCE(${nextStatus}, status),
          state = CASE WHEN ${setState}::boolean THEN ${jsonb(this.sql, change.state ?? {})}::jsonb ELSE state END,
          last_error = CASE
            WHEN ${clearError}::boolean THEN NULL
            WHEN ${lastError}::text IS NOT NULL THEN ${lastError}
            ELSE last_error END,
          finished_at = CASE WHEN ${finishing}::boolean THEN now() ELSE finished_at END,
          updated_at = now()
      WHERE id = ${workflowId}::uuid
        AND revision = ${expectedRevision}
        AND status = 'RUNNING'
      RETURNING revision, status
    `;
    if (r.length === 0) {
      const [row] = await db<{ revision: number; status: WorkflowStatus }[]>`
        SELECT revision, status FROM workflow_instance WHERE id = ${workflowId}::uuid
      `;
      if (!row) {
        throw new WorkflowConflictError("transition: workflow instance not found", { workflowId });
      }
      throw new WorkflowConflictError(
        `transition: expected running workflow at revision ${expectedRevision}, ` +
          `found revision ${row.revision} status ${row.status} (fail closed)`,
        {
          workflowId,
          expectedRevision,
          actualRevision: Number(row.revision),
          status: String(row.status),
        },
      );
    }
    return { revision: Number(r[0].revision), status: r[0].status };
  }
}
