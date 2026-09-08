/**
 * @fileoverview Runtime-neutral durable work-queue primitives (MIGRATION_ROADMAP
 * §M9.4, PLATFORM_ARCHITECTURE §J3 / §J7 / §J8 / §J30).
 *
 * This file is the CAPABILITY BOUNDARY: the interface, the state machine, the
 * bounded retry policy and the error taxonomy. It has no database dependency —
 * a PostgreSQL adapter (`postgres-work-queue.ts`) is one implementation; the
 * product/provider choice stays open (M42). Business workflows depend on THIS,
 * never on a concrete queue.
 *
 * LOCKED SEMANTICS (§J7):
 *   - directed work is delivered AT-LEAST-ONCE to one logical handler group;
 *   - handlers MUST be idempotent — a crash after the side effect but before ACK
 *     causes re-execution;
 *   - NO exactly-once execution, NO "exactly-once outcome", NO distributed 2PC.
 */

import type { SqlExecutor, WorkState } from "./work-schema.js";

export type { WorkState } from "./work-schema.js";

// ---------------------------------------------------------------------------
// Bounded claim
// ---------------------------------------------------------------------------

export const WORK_BATCH = { DEFAULT: 10, MIN: 1, MAX: 100 } as const;

/** Finite, clamped claim batch size. NaN / Infinity / ≤0 / absent → default. */
export function clampWorkBatch(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n) || n < 1) return WORK_BATCH.DEFAULT;
  return Math.min(WORK_BATCH.MAX, Math.max(WORK_BATCH.MIN, Math.trunc(n)));
}

// ---------------------------------------------------------------------------
// Lease
// ---------------------------------------------------------------------------

export const WORK_LEASE = { DEFAULT_MS: 30_000, MIN_MS: 1_000, MAX_MS: 600_000 } as const;

/** Finite, clamped lease duration. NaN / Infinity / ≤0 / absent → default. */
export function clampLeaseMs(ms: number | undefined): number {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return WORK_LEASE.DEFAULT_MS;
  return Math.min(WORK_LEASE.MAX_MS, Math.max(WORK_LEASE.MIN_MS, Math.trunc(ms)));
}

// ---------------------------------------------------------------------------
// Retry policy — deterministic, bounded (§J9). No numbers are locked by the
// architecture; these are the reusable defaults, all overridable per enqueue.
// ---------------------------------------------------------------------------

export interface RetryPolicy {
  /** First backoff delay (attempt 1 → this). */
  baseMs: number;
  /** Hard ceiling on any single backoff delay. */
  maxMs: number;
  /** Geometric factor. */
  factor: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = { baseMs: 1_000, maxMs: 300_000, factor: 2 };
export const DEFAULT_MAX_ATTEMPTS = 5;

/**
 * Backoff for the NEXT attempt after `attemptCount` failed attempts. Deterministic
 * (no jitter — deterministic tests stay possible; a caller may still supply an
 * explicit `retryDelayMs` per failure). `attemptCount` is 1-based: 1 → `baseMs`.
 */
export function computeRetryDelayMs(attemptCount: number, policy: RetryPolicy = DEFAULT_RETRY_POLICY): number {
  const a = Math.max(1, Math.trunc(attemptCount));
  const raw = policy.baseMs * Math.pow(policy.factor, a - 1);
  return Math.min(policy.maxMs, Math.max(0, Math.round(raw)));
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * A fail-closed queue-transition error: an invalid state transition, a LOST /
 * fenced lease, a wrong-state admin operation, or a conflicting dedupe key.
 */
export class WorkStateError extends Error {
  readonly code = "WORK_STATE_ERROR" as const;
  constructor(
    message: string,
    readonly detail?: { workId?: string; expected?: string; actual?: string },
  ) {
    super(message);
    this.name = "WorkStateError";
  }
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

export interface EnqueueInput {
  workType: string;
  /** Bounded immutable snapshot (§J6.1) — stable IDs / small values only, NEVER secrets / blobs. */
  payload: Record<string, unknown>;
  workVersion?: string;
  maxAttempts?: number;
  /** Delay first availability (durable — survives restart, §J21). */
  availableInMs?: number;
  /**
   * Stable business-effect key (§J7). Same key + equivalent payload → the same
   * existing work id (safe). Same key + conflicting payload → `WorkStateError`.
   * Domain-scoped by `(workType, dedupeKey)` — never a global dedupe.
   */
  dedupeKey?: string;
}

export interface EnqueueResult {
  workId: string;
  /** True when an equivalent item already existed for the dedupe key. */
  deduplicated: boolean;
}

/** A leased unit of work handed to a handler OUTSIDE the claim transaction. */
export interface WorkClaim {
  workId: string;
  workType: string;
  workVersion: string;
  payload: Record<string, unknown>;
  attempt: number;
  maxAttempts: number;
  /** The lease generation token — required to ACK / fail / renew (fences a stale worker). */
  leaseToken: string;
  leaseOwner: string;
  leaseExpiresAt: string;
}

export interface CompleteResult {
  completed: true;
  /** The work was already `COMPLETED` (a duplicate ACK — response loss); a safe no-op. */
  idempotent: boolean;
}

export interface FailResult {
  outcome: "RETRY_WAIT" | "DEAD_LETTER";
  attempt: number;
  /** When `RETRY_WAIT`, the persisted `available_at` for the next attempt. */
  availableAt: string | null;
}

export interface DeadLetterRow {
  workId: string;
  workType: string;
  workVersion: string;
  payload: Record<string, unknown>;
  attemptCount: number;
  maxAttempts: number;
  lastError: string | null;
  deadLetteredAt: string;
  redriveCount: number;
  createdAt: string;
}

export interface WorkItemSnapshot {
  workId: string;
  workType: string;
  workVersion: string;
  state: WorkState;
  attemptCount: number;
  maxAttempts: number;
  availableAt: string;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  lastError: string | null;
  redriveCount: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  deadLetteredAt: string | null;
}

export interface ClaimOptions {
  leaseMs?: number;
  batchSize?: number;
  /** Restrict the claim to these work types (a worker only leases what it can handle). */
  workTypes?: readonly string[];
}

export interface RedriveOptions {
  /**
   * Reset `attempt_count` to 0 so the redriven item gets a fresh attempt budget.
   * Default `true` — redrive is a deliberate operator action taken after the
   * root cause is fixed. Pass `false` to preserve the exhausted attempt count
   * (the item then dead-letters again after a single further failure).
   */
  resetAttempts?: boolean;
}

// ---------------------------------------------------------------------------
// Interface
// ---------------------------------------------------------------------------

/**
 * A durable directed-work queue: at-least-once delivery to one logical handler
 * group, durable delayed availability, lease / visibility, bounded retry with
 * persisted backoff, and a queryable dead-letter state (§J3 / §J8 / §J10).
 */
export interface WorkQueue {
  /**
   * Record intent-to-do-work. Pass `tx` to enqueue transactionally with a domain
   * mutation or a workflow transition (§J22 pattern B) — both commit or neither.
   */
  enqueue(input: EnqueueInput, tx?: SqlExecutor): Promise<EnqueueResult>;

  /**
   * Claim up to `batchSize` due items in ONE short transaction: lock with
   * `FOR UPDATE SKIP LOCKED`, set the lease (fresh `leaseToken`), commit. Also
   * reclaims items whose lease has expired. The handler runs OUTSIDE this call.
   */
  claim(leaseOwner: string, options?: ClaimOptions): Promise<WorkClaim[]>;

  /** Extend an ACTIVE lease. Fails closed (`WorkStateError`) if the lease was lost / fenced. */
  renewLease(workId: string, leaseToken: string, leaseOwner: string, leaseMs?: number): Promise<{ leaseExpiresAt: string }>;

  /**
   * ACK success — only with the CURRENT lease token. A duplicate ACK for an
   * already-`COMPLETED` item is an idempotent no-op; a lost / fenced lease fails
   * closed. ACK happens ONLY after the durable business effect is committed (§J7).
   */
  complete(workId: string, leaseToken: string, leaseOwner: string): Promise<CompleteResult>;

  /**
   * Record a handler failure — only with the CURRENT lease token. Increments the
   * attempt count exactly once, then either schedules `RETRY_WAIT` at a persisted
   * future `available_at` or transitions to durable `DEAD_LETTER` when
   * `max_attempts` is exhausted. A lost / fenced lease fails closed.
   */
  fail(
    workId: string,
    leaseToken: string,
    leaseOwner: string,
    error: unknown,
    options?: { retryDelayMs?: number; policy?: RetryPolicy },
  ): Promise<FailResult>;

  /** Cancel an item that is NOT currently leased (a safe pre-run point, §J20). */
  requestCancel(workId: string): Promise<{ cancelled: boolean }>;

  /** Durable, queryable dead-letter state (§J10) — NEVER auto-consumed. */
  listDeadLetters(options?: { limit?: number }): Promise<DeadLetterRow[]>;

  /**
   * Explicit administrative re-drive (§J10). Fails closed unless the item is
   * currently `DEAD_LETTER`. Preserves the SAME work id.
   */
  redriveDeadLetter(workId: string, options?: RedriveOptions): Promise<{ redriven: true; attemptCount: number }>;

  /** Inspect one item's durable state (admin / test — never the payload in logs). */
  inspect(workId: string): Promise<WorkItemSnapshot | null>;
}
