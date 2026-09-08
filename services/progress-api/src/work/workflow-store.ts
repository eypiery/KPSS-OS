/**
 * @fileoverview Runtime-neutral durable-workflow primitives (MIGRATION_ROADMAP
 * §M9.4, PLATFORM_ARCHITECTURE §J14 / §J30).
 *
 * The SMALLEST durable capability that can later carry the M40 user-deletion
 * workflow, the Wave-4 projection-rebuild workflow (§J15) and the M18
 * Preparation-completion workflow WITHOUT losing state across process restart /
 * crash / deploy — a "coordinator job + a durable workflow-state store" (§J14,
 * one of the open options; NOT a workflow engine, NOT Temporal).
 *
 * This is NOT a generic workflow engine. It provides: a durable instance record,
 * an opaque durable `state` payload, an optimistic-concurrency `revision`, a
 * generic lifecycle, and — the load-bearing primitive — an ATOMIC
 * "transition + enqueue next work" in one domain-owned DB transaction (§J22).
 * Business step names / step logic belong to the future workflow implementation.
 *
 * Domain-LOCAL only (§J5.1): a workflow orchestrator may later coordinate other
 * domains through approved Commands / events — never a cross-domain DB write,
 * never 2PC.
 */

import type { SqlExecutor } from "./work-schema.js";
import type { EnqueueInput } from "./work-queue.js";
import type { WorkflowStatus } from "./work-schema.js";

export type { WorkflowStatus } from "./work-schema.js";

/** A fail-closed optimistic-concurrency conflict — someone else advanced the workflow. */
export class WorkflowConflictError extends Error {
  readonly code = "WORKFLOW_CONFLICT" as const;
  constructor(
    message: string,
    readonly detail?: {
      workflowId?: string;
      expectedRevision?: number;
      actualRevision?: number;
      status?: string;
      field?: string;
    },
  ) {
    super(message);
    this.name = "WorkflowConflictError";
  }
}

/**
 * A fail-closed workflow-create idempotency conflict. Either the same
 * `(workflowType, idempotencyKey)` was already used with a DIFFERENT
 * `workflowVersion` / semantically different `initialState`, OR it collides with
 * a workflow whose IMMUTABLE creation intent is unavailable (a pre-FINDING-M94-08
 * row) so equivalence cannot be proven and the create fails closed rather than
 * comparing against mutable execution state or fabricating provenance.
 * Extends {@link WorkflowConflictError} so existing `instanceof
 * WorkflowConflictError` guards still catch it; `conflictField` says which.
 */
export class WorkflowIdempotencyConflictError extends WorkflowConflictError {
  readonly conflictField: "workflowVersion" | "initialState" | "unverifiableCreationIntent";
  constructor(
    message: string,
    conflictField: "workflowVersion" | "initialState" | "unverifiableCreationIntent",
    detail?: { workflowId?: string },
  ) {
    super(message, { ...detail, field: conflictField });
    this.name = "WorkflowIdempotencyConflictError";
    this.conflictField = conflictField;
  }
}

export interface WorkflowInstance {
  workflowId: string;
  workflowType: string;
  workflowVersion: string;
  status: WorkflowStatus;
  /** Opaque durable step state — the future workflow owns its shape. */
  state: Record<string, unknown>;
  /** Optimistic-concurrency token; every successful transition increments it by 1. */
  revision: number;
  idempotencyKey: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface CreateWorkflowInput {
  workflowType: string;
  workflowVersion?: string;
  initialState?: Record<string, unknown>;
  /**
   * Optional dedupe key (§J14 idempotency). Same `(workflowType, idempotencyKey)`
   * + same `workflowVersion` + JSONB-equivalent `initialState` → the SAME
   * existing instance. A different version OR a different initial state →
   * `WorkflowIdempotencyConflictError` (fail closed — the caller's intent
   * diverged; it is never silently aliased to the old instance).
   */
  idempotencyKey?: string;
}

export interface CreateWorkflowResult {
  workflowId: string;
  /** True when an instance already existed for the idempotency key. */
  deduplicated: boolean;
}

/** Fields a transition may change. `revision` always moves `expectedRevision → +1`. */
export interface WorkflowTransition {
  status?: WorkflowStatus;
  /** Replaces the durable `state` payload (the caller merges as it sees fit). */
  state?: Record<string, unknown>;
  lastError?: string | null;
}

export interface TransitionResult {
  revision: number;
  status: WorkflowStatus;
}

/**
 * Durable workflow instance store. A transition is a compare-and-set on
 * `revision` AND `status = 'RUNNING'` — a finished workflow can never be advanced
 * by stale work (§J14 completion), and two workers reading the same revision can
 * never both transition it.
 */
export interface WorkflowStore {
  create(input: CreateWorkflowInput): Promise<CreateWorkflowResult>;

  get(workflowId: string): Promise<WorkflowInstance | null>;

  /**
   * Compare-and-set transition. Fails closed with {@link WorkflowConflictError}
   * if `expectedRevision` no longer matches or the workflow is not `RUNNING`.
   */
  transition(
    workflowId: string,
    expectedRevision: number,
    change: WorkflowTransition,
  ): Promise<TransitionResult>;

  /**
   * THE load-bearing primitive (§J22): advance the workflow state AND enqueue the
   * next durable work item(s) in ONE domain-owned DB transaction. Both commit or
   * neither — the workflow can never move forward with no next work, and next
   * work can never exist while the transition rolled back. No 2PC (same DB).
   */
  transitionAndEnqueue(
    workflowId: string,
    expectedRevision: number,
    change: WorkflowTransition,
    work: readonly EnqueueInput[],
  ): Promise<{ transition: TransitionResult; workIds: string[] }>;

  /** Mark the workflow COMPLETED (CAS). Idempotent-safe: a second call conflicts, not corrupts. */
  complete(workflowId: string, expectedRevision: number, finalState?: Record<string, unknown>): Promise<TransitionResult>;
}

/** Helper the adapters share: an enqueue closure bound to a transaction. */
export type TxEnqueue = (input: EnqueueInput, tx: SqlExecutor) => Promise<{ workId: string }>;
