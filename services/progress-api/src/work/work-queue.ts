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
// Max attempts — a finite, clamped retry budget. An unbounded / NaN / Infinity
// value must NEVER produce immortal work (§J9 "bounded retry", §J31 "infinite retry").
// ---------------------------------------------------------------------------

export const WORK_MAX_ATTEMPTS = { DEFAULT: 5, MIN: 1, MAX: 100 } as const;

/** Finite, clamped attempt budget. NaN / Infinity / absent → default; out of range → clamped. */
export function clampMaxAttempts(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n)) return WORK_MAX_ATTEMPTS.DEFAULT;
  return Math.min(WORK_MAX_ATTEMPTS.MAX, Math.max(WORK_MAX_ATTEMPTS.MIN, Math.trunc(n)));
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
export const DEFAULT_MAX_ATTEMPTS = WORK_MAX_ATTEMPTS.DEFAULT;

/** Finite bounds for a caller-supplied {@link RetryPolicy}. Worker safety, not a business SLA. */
export const RETRY_POLICY_BOUNDS = {
  baseMs: { min: 1, max: 3_600_000 },
  maxMs: { min: 1, max: 86_400_000 },
  factor: { min: 1, max: 60 },
} as const;

/** Absolute ceiling on ANY single persisted retry delay (explicit or computed). */
export const MAX_RETRY_DELAY_MS = 86_400_000; // 24h

function clampFinite(v: number | undefined, dflt: number, min: number, max: number): number {
  if (v === undefined || !Number.isFinite(v)) return dflt;
  return Math.min(max, Math.max(min, v));
}

/**
 * Sanitize a caller-supplied (possibly partial / NaN / Infinity / negative) retry
 * policy into finite bounded values. `baseMs` is additionally capped at the
 * effective `maxMs` so `baseMs > maxMs` can never invert the backoff. Never
 * produces a negative / NaN / infinite delay (§J9 / §J31).
 */
export function clampRetryPolicy(policy?: Partial<RetryPolicy>): RetryPolicy {
  const maxMs = clampFinite(policy?.maxMs, DEFAULT_RETRY_POLICY.maxMs, RETRY_POLICY_BOUNDS.maxMs.min, RETRY_POLICY_BOUNDS.maxMs.max);
  const baseMs = Math.min(
    maxMs,
    clampFinite(policy?.baseMs, DEFAULT_RETRY_POLICY.baseMs, RETRY_POLICY_BOUNDS.baseMs.min, RETRY_POLICY_BOUNDS.baseMs.max),
  );
  const factor = clampFinite(policy?.factor, DEFAULT_RETRY_POLICY.factor, RETRY_POLICY_BOUNDS.factor.min, RETRY_POLICY_BOUNDS.factor.max);
  return { baseMs, maxMs, factor };
}

/**
 * Backoff for the NEXT attempt after `attemptCount` failed attempts. Deterministic
 * (no jitter — deterministic tests stay possible; a caller may still supply an
 * explicit `retryDelayMs` per failure). `attemptCount` is 1-based: 1 → `baseMs`.
 * The policy is clamped to finite bounds first.
 */
export function computeRetryDelayMs(attemptCount: number, policy: Partial<RetryPolicy> = DEFAULT_RETRY_POLICY): number {
  const p = clampRetryPolicy(policy);
  const a = Math.max(1, Math.trunc(Number.isFinite(attemptCount) ? attemptCount : 1));
  const raw = p.baseMs * Math.pow(p.factor, a - 1);
  return Math.min(p.maxMs, Math.max(0, Math.round(raw)));
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * A fail-closed queue-transition error: an invalid state transition, a LOST /
 * fenced / EXPIRED lease, or a wrong-state admin operation.
 */
export class WorkStateError extends Error {
  readonly code = "WORK_STATE_ERROR" as const;
  constructor(
    message: string,
    readonly detail?: { workId?: string; expected?: string; actual?: string; field?: string },
  ) {
    super(message);
    this.name = "WorkStateError";
  }
}

/**
 * A fail-closed enqueue idempotency conflict: the same `(workType, dedupeKey)`
 * was already used with a DIFFERENT `workVersion` or a semantically different
 * payload. Extends {@link WorkStateError} so existing `instanceof WorkStateError`
 * guards still catch it; `conflictField` says which part diverged.
 */
export class WorkIdempotencyConflictError extends WorkStateError {
  readonly conflictField: "workVersion" | "payload";
  constructor(message: string, conflictField: "workVersion" | "payload", detail?: { workId?: string }) {
    super(message, { ...detail, field: conflictField });
    this.name = "WorkIdempotencyConflictError";
    this.conflictField = conflictField;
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
   * Stable business-effect key (§J7). Same `(workType, dedupeKey)` + same
   * `workVersion` + JSONB-equivalent `payload` → the same existing work id
   * (safe). A different `workVersion` OR a semantically different payload →
   * `WorkIdempotencyConflictError` (fail closed — the caller's intent diverged).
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
