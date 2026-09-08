/**
 * @fileoverview PostgreSQL adapter for the M9.4 {@link WorkQueue} capability
 * (MIGRATION_ROADMAP §M9.4). Zero-cost local `DEV_READY` implementation — a
 * Postgres-backed queue is a "credible incremental implementation option, not
 * the target architecture lock" (§J30). It sits behind the {@link WorkQueue}
 * boundary so a future provider decision (M42) needs no business-workflow rewrite.
 *
 * Runs against the DOMAIN's own `postgres.Sql` (the pilot: `kpss_progress_db`).
 * NO central work database, NO cross-domain access, NO foreign-domain FK.
 *
 * `FOR UPDATE SKIP LOCKED` + a bounded batch is the documented good current
 * pattern (§J16 / §J30). The claim transaction is SHORT — select + lease + commit
 * — and the handler ALWAYS runs outside it (see `work-runner.ts`). Lease expiry
 * is measured by DATABASE time (`now()`), never a worker wall clock.
 */

import type postgres from "postgres";
import type { SqlExecutor, WorkState } from "./work-schema.js";
import { sanitizeWorkError } from "./sanitize.js";
import {
  WorkStateError,
  clampWorkBatch,
  clampLeaseMs,
  DEFAULT_RETRY_POLICY,
  DEFAULT_MAX_ATTEMPTS,
  type WorkQueue,
  type EnqueueInput,
  type EnqueueResult,
  type WorkClaim,
  type ClaimOptions,
  type CompleteResult,
  type FailResult,
  type RetryPolicy,
  type RedriveOptions,
  type DeadLetterRow,
  type WorkItemSnapshot,
} from "./work-queue.js";

/** Transaction-local safety limits for the SHORT claim transaction (FINDING-M93-02 convention). */
const WORK_CLAIM_SQL = { STATEMENT_TIMEOUT_MS: 5_000, LOCK_TIMEOUT_MS: 2_000 } as const;

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}
function toIsoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : toIso(value);
}
function parsePayload(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return (raw ?? {}) as Record<string, unknown>;
}
function clampLimit(n: number | undefined, dflt = 100, max = 1000): number {
  if (n === undefined || !Number.isFinite(n) || n < 1) return dflt;
  return Math.min(max, Math.trunc(n));
}

/** Wrap an object as a `jsonb` bind value (postgres.js `sql.json` — never `JSON.stringify(x)::jsonb`, which double-encodes). */
function jsonb(sql: postgres.Sql, value: Record<string, unknown>): ReturnType<postgres.Sql["json"]> {
  return sql.json(value as Parameters<postgres.Sql["json"]>[0]);
}

export class PostgresWorkQueue implements WorkQueue {
  constructor(private readonly sql: postgres.Sql) {}

  async enqueue(input: EnqueueInput, tx?: SqlExecutor): Promise<EnqueueResult> {
    const db = tx ?? this.sql;
    const payload = jsonb(this.sql, input.payload ?? {});
    const maxAttempts = Math.max(1, Math.trunc(input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS));
    const availableInMs = Number.isFinite(input.availableInMs) ? Math.max(0, Math.trunc(input.availableInMs!)) : 0;
    const dedupeKey = input.dedupeKey ?? null;

    const inserted = await db<{ id: string }[]>`
      INSERT INTO work_queue (work_type, work_version, payload, max_attempts, available_at, dedupe_key)
      VALUES (
        ${input.workType}, ${input.workVersion ?? "1"}, ${payload}, ${maxAttempts},
        now() + make_interval(secs => ${availableInMs / 1000}), ${dedupeKey}
      )
      ON CONFLICT ON CONSTRAINT work_queue_dedupe_uq DO NOTHING
      RETURNING id
    `;
    if (inserted.length === 1) return { workId: String(inserted[0].id), deduplicated: false };

    // Dedupe-key collision — accept ONLY if the existing item's payload is equivalent (§J7).
    // `jsonb = jsonb` is order-independent, so key ordering never matters.
    const [existing] = await db<{ id: string; same: boolean }[]>`
      SELECT id, (payload = ${jsonb(this.sql, input.payload ?? {})}::jsonb) AS same
      FROM work_queue
      WHERE work_type = ${input.workType} AND dedupe_key = ${dedupeKey}
    `;
    if (!existing) {
      // Extremely narrow race: the conflicting row was removed between the two statements. Retry once.
      const retry = await db<{ id: string }[]>`
        INSERT INTO work_queue (work_type, work_version, payload, max_attempts, available_at, dedupe_key)
        VALUES (${input.workType}, ${input.workVersion ?? "1"}, ${jsonb(this.sql, input.payload ?? {})}, ${maxAttempts},
                now() + make_interval(secs => ${availableInMs / 1000}), ${dedupeKey})
        ON CONFLICT ON CONSTRAINT work_queue_dedupe_uq DO NOTHING
        RETURNING id
      `;
      if (retry.length === 1) return { workId: String(retry[0].id), deduplicated: false };
      const [again] = await db<{ id: string }[]>`
        SELECT id FROM work_queue WHERE work_type = ${input.workType} AND dedupe_key = ${dedupeKey}
      `;
      return { workId: String(again.id), deduplicated: true };
    }
    if (!existing.same) {
      throw new WorkStateError(
        `enqueue: dedupe key already used for ${input.workType} with a DIFFERENT payload — refusing (fail closed)`,
        { workId: String(existing.id) },
      );
    }
    return { workId: String(existing.id), deduplicated: true };
  }

  async claim(leaseOwner: string, options: ClaimOptions = {}): Promise<WorkClaim[]> {
    const batch = clampWorkBatch(options.batchSize);
    const leaseMs = clampLeaseMs(options.leaseMs);
    const types = options.workTypes && options.workTypes.length > 0 ? [...options.workTypes] : null;

    const claimed = await this.sql.begin(async (tx) => {
      // Bounded server-side safety on the short claim tx (never a global SET).
      await tx`
        SELECT set_config('statement_timeout', ${String(WORK_CLAIM_SQL.STATEMENT_TIMEOUT_MS)}, true),
               set_config('lock_timeout', ${String(WORK_CLAIM_SQL.LOCK_TIMEOUT_MS)}, true)
      `;
      const rows = types
        ? await tx<{ id: string; was_leased: boolean }[]>`
            SELECT id, (state = 'LEASED') AS was_leased
            FROM work_queue
            WHERE (
              (state IN ('PENDING', 'RETRY_WAIT') AND available_at <= now())
              OR (state = 'LEASED' AND lease_expires_at < now())
            ) AND work_type = ANY(${types}::text[])
            ORDER BY available_at, id
            FOR UPDATE SKIP LOCKED
            LIMIT ${batch}
          `
        : await tx<{ id: string; was_leased: boolean }[]>`
            SELECT id, (state = 'LEASED') AS was_leased
            FROM work_queue
            WHERE (
              (state IN ('PENDING', 'RETRY_WAIT') AND available_at <= now())
              OR (state = 'LEASED' AND lease_expires_at < now())
            )
            ORDER BY available_at, id
            FOR UPDATE SKIP LOCKED
            LIMIT ${batch}
          `;
      if (rows.length === 0) return [] as WorkClaim[];

      const ids = rows.map((r) => String(r.id));
      const updated = await tx<
        {
          id: string;
          work_type: string;
          work_version: string;
          payload: unknown;
          attempt_count: number;
          max_attempts: number;
          lease_token: string;
          lease_expires_at: string;
        }[]
      >`
        UPDATE work_queue
        SET state = 'LEASED',
            lease_owner = ${leaseOwner},
            lease_token = gen_random_uuid(),
            lease_acquired_at = now(),
            lease_expires_at = now() + make_interval(secs => ${leaseMs / 1000}),
            reclaim_count = reclaim_count + CASE WHEN state = 'LEASED' THEN 1 ELSE 0 END,
            updated_at = now()
        WHERE id = ANY(${ids}::uuid[])
        RETURNING id, work_type, work_version, payload, attempt_count, max_attempts, lease_token, lease_expires_at
      `;
      return updated.map((r) => ({
        workId: String(r.id),
        workType: String(r.work_type),
        workVersion: String(r.work_version),
        payload: parsePayload(r.payload),
        // this execution is attempt (failed-count + 1); an expired-lease reclaim
        // does NOT consume the attempt budget (only an explicit fail() does, §J8).
        attempt: Number(r.attempt_count) + 1,
        maxAttempts: Number(r.max_attempts),
        leaseToken: String(r.lease_token),
        leaseOwner,
        leaseExpiresAt: toIso(r.lease_expires_at),
      }));
    });
    return claimed as WorkClaim[];
  }

  async renewLease(
    workId: string,
    leaseToken: string,
    leaseOwner: string,
    leaseMs?: number,
  ): Promise<{ leaseExpiresAt: string }> {
    const ms = clampLeaseMs(leaseMs);
    const r = await this.sql<{ lease_expires_at: string }[]>`
      UPDATE work_queue
      SET lease_expires_at = now() + make_interval(secs => ${ms / 1000}), updated_at = now()
      WHERE id = ${workId}::uuid
        AND lease_token = ${leaseToken}::uuid
        AND lease_owner = ${leaseOwner}
        AND state = 'LEASED'
      RETURNING lease_expires_at
    `;
    if (r.length === 0) {
      throw new WorkStateError("renewLease: lease lost or fenced (not the current lease holder)", { workId });
    }
    return { leaseExpiresAt: toIso(r[0].lease_expires_at) };
  }

  async complete(workId: string, leaseToken: string, leaseOwner: string): Promise<CompleteResult> {
    const r = await this.sql<{ id: string }[]>`
      UPDATE work_queue
      SET state = 'COMPLETED', completed_at = now(), lease_expires_at = NULL, updated_at = now()
      WHERE id = ${workId}::uuid
        AND lease_token = ${leaseToken}::uuid
        AND lease_owner = ${leaseOwner}
        AND state = 'LEASED'
      RETURNING id
    `;
    if (r.length === 1) return { completed: true, idempotent: false };

    const [row] = await this.sql<{ state: WorkState }[]>`
      SELECT state FROM work_queue WHERE id = ${workId}::uuid
    `;
    if (!row) throw new WorkStateError("complete: work item not found", { workId });
    // Duplicate ACK after a lost response (§J7 crash-window D) — the work IS done.
    if (row.state === "COMPLETED") return { completed: true, idempotent: true };
    throw new WorkStateError(
      `complete: work is ${row.state}, not LEASED by this worker — lease lost or fenced (fail closed)`,
      { workId, expected: "LEASED", actual: String(row.state) },
    );
  }

  async fail(
    workId: string,
    leaseToken: string,
    leaseOwner: string,
    error: unknown,
    options: { retryDelayMs?: number; policy?: RetryPolicy } = {},
  ): Promise<FailResult> {
    const sanitized = sanitizeWorkError(error);
    const policy = options.policy ?? DEFAULT_RETRY_POLICY;
    const explicitDelaySecs =
      options.retryDelayMs !== undefined && Number.isFinite(options.retryDelayMs)
        ? Math.max(0, options.retryDelayMs) / 1000
        : null;

    // ONE statement decides RETRY_WAIT vs DEAD_LETTER from the post-increment
    // attempt count, and computes the persisted backoff deadline server-side.
    const r = await this.sql<{ state: WorkState; attempt_count: number; available_at: string }[]>`
      UPDATE work_queue
      SET attempt_count = attempt_count + 1,
          last_error = ${sanitized},
          state = CASE WHEN attempt_count + 1 >= max_attempts THEN 'DEAD_LETTER' ELSE 'RETRY_WAIT' END,
          available_at = CASE
            WHEN attempt_count + 1 >= max_attempts THEN available_at
            WHEN ${explicitDelaySecs}::float8 IS NOT NULL
              THEN now() + make_interval(secs => ${explicitDelaySecs}::float8)
            ELSE now() + make_interval(secs => LEAST(
              ${policy.maxMs / 1000}::float8,
              (${policy.baseMs / 1000}::float8) * power(${policy.factor}::float8, attempt_count)
            ))
          END,
          dead_lettered_at = CASE WHEN attempt_count + 1 >= max_attempts THEN now() ELSE dead_lettered_at END,
          lease_owner = NULL, lease_token = NULL, lease_acquired_at = NULL, lease_expires_at = NULL,
          updated_at = now()
      WHERE id = ${workId}::uuid
        AND lease_token = ${leaseToken}::uuid
        AND lease_owner = ${leaseOwner}
        AND state = 'LEASED'
      RETURNING state, attempt_count, available_at
    `;
    if (r.length === 0) {
      const [row] = await this.sql<{ state: WorkState }[]>`SELECT state FROM work_queue WHERE id = ${workId}::uuid`;
      throw new WorkStateError(
        `fail: work is ${row ? row.state : "not found"}, not LEASED by this worker — lease lost or fenced (fail closed)`,
        { workId },
      );
    }
    const row = r[0];
    return {
      outcome: row.state === "DEAD_LETTER" ? "DEAD_LETTER" : "RETRY_WAIT",
      attempt: Number(row.attempt_count),
      availableAt: row.state === "RETRY_WAIT" ? toIso(row.available_at) : null,
    };
  }

  async requestCancel(workId: string): Promise<{ cancelled: boolean }> {
    const r = await this.sql<{ id: string }[]>`
      UPDATE work_queue
      SET state = 'CANCELLED', lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL, updated_at = now()
      WHERE id = ${workId}::uuid AND state IN ('PENDING', 'RETRY_WAIT')
      RETURNING id
    `;
    return { cancelled: r.length === 1 };
  }

  async listDeadLetters(options: { limit?: number } = {}): Promise<DeadLetterRow[]> {
    const rows = await this.sql<
      {
        id: string;
        work_type: string;
        work_version: string;
        payload: unknown;
        attempt_count: number;
        max_attempts: number;
        last_error: string | null;
        dead_lettered_at: string;
        redrive_count: number;
        created_at: string;
      }[]
    >`
      SELECT id, work_type, work_version, payload, attempt_count, max_attempts,
             last_error, dead_lettered_at, redrive_count, created_at
      FROM work_queue
      WHERE state = 'DEAD_LETTER'
      ORDER BY dead_lettered_at DESC
      LIMIT ${clampLimit(options.limit)}
    `;
    return rows.map((r) => ({
      workId: String(r.id),
      workType: String(r.work_type),
      workVersion: String(r.work_version),
      payload: parsePayload(r.payload),
      attemptCount: Number(r.attempt_count),
      maxAttempts: Number(r.max_attempts),
      lastError: r.last_error,
      deadLetteredAt: toIso(r.dead_lettered_at),
      redriveCount: Number(r.redrive_count),
      createdAt: toIso(r.created_at),
    }));
  }

  async redriveDeadLetter(
    workId: string,
    options: RedriveOptions = {},
  ): Promise<{ redriven: true; attemptCount: number }> {
    const resetAttempts = options.resetAttempts ?? true;
    const r = await this.sql<{ attempt_count: number }[]>`
      UPDATE work_queue
      SET state = 'PENDING',
          available_at = now(),
          attempt_count = CASE WHEN ${resetAttempts}::boolean THEN 0 ELSE attempt_count END,
          redrive_count = redrive_count + 1,
          last_redriven_at = now(),
          lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL,
          updated_at = now()
      WHERE id = ${workId}::uuid AND state = 'DEAD_LETTER'
      RETURNING attempt_count
    `;
    if (r.length === 0) {
      const [row] = await this.sql<{ state: WorkState }[]>`SELECT state FROM work_queue WHERE id = ${workId}::uuid`;
      throw new WorkStateError(
        `redriveDeadLetter: work is ${row ? row.state : "not found"}, must be DEAD_LETTER (fail closed)`,
        { workId, expected: "DEAD_LETTER", actual: row ? String(row.state) : "not-found" },
      );
    }
    return { redriven: true, attemptCount: Number(r[0].attempt_count) };
  }

  async inspect(workId: string): Promise<WorkItemSnapshot | null> {
    const [r] = await this.sql<
      {
        id: string;
        work_type: string;
        work_version: string;
        state: WorkState;
        attempt_count: number;
        max_attempts: number;
        available_at: string;
        lease_owner: string | null;
        lease_expires_at: string | null;
        last_error: string | null;
        redrive_count: number;
        created_at: string;
        updated_at: string;
        completed_at: string | null;
        dead_lettered_at: string | null;
      }[]
    >`
      SELECT id, work_type, work_version, state, attempt_count, max_attempts, available_at,
             lease_owner, lease_expires_at, last_error, redrive_count,
             created_at, updated_at, completed_at, dead_lettered_at
      FROM work_queue WHERE id = ${workId}::uuid
    `;
    if (!r) return null;
    return {
      workId: String(r.id),
      workType: String(r.work_type),
      workVersion: String(r.work_version),
      state: r.state,
      attemptCount: Number(r.attempt_count),
      maxAttempts: Number(r.max_attempts),
      availableAt: toIso(r.available_at),
      leaseOwner: r.lease_owner,
      leaseExpiresAt: toIsoOrNull(r.lease_expires_at),
      lastError: r.last_error,
      redriveCount: Number(r.redrive_count),
      createdAt: toIso(r.created_at),
      updatedAt: toIso(r.updated_at),
      completedAt: toIsoOrNull(r.completed_at),
      deadLetteredAt: toIsoOrNull(r.dead_lettered_at),
    };
  }
}
