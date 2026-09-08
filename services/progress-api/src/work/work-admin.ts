/**
 * @fileoverview Narrow programmatic admin operations for the M9.4 work queue
 * (MIGRATION_ROADMAP §M9.4 "local admin operations"): list / query dead letters,
 * redrive a dead letter, inspect one item, read queue + workflow lag.
 *
 * NO UI. NO production admin HTTP endpoint (canonical repo conventions do not
 * require one at this stage). This is an internal library used by workers and
 * tests / operator scripts — a facade over {@link WorkQueue} + the observability
 * helpers so "the admin surface" is one obvious import.
 */

import type postgres from "postgres";
import type { WorkQueue, DeadLetterRow, RedriveOptions, WorkItemSnapshot } from "./work-queue.js";
import { getWorkQueueStats, getWorkflowStats, type WorkQueueStats, type WorkflowStats } from "./work-observability.js";

export interface WorkAdmin {
  /** Durable, queryable dead-letter list (§J10) — never auto-consumed. */
  listDeadLetters(options?: { limit?: number }): Promise<DeadLetterRow[]>;
  /** Explicit re-drive of ONE dead letter; fails closed unless it is `DEAD_LETTER`. */
  redrive(workId: string, options?: RedriveOptions): Promise<{ redriven: true; attemptCount: number }>;
  /** Inspect one work item's durable state. */
  inspect(workId: string): Promise<WorkItemSnapshot | null>;
  /** Queue depth / lag / lease health. */
  queueStats(): Promise<WorkQueueStats>;
  /** Running / finished workflow counts + oldest-running age. */
  workflowStats(): Promise<WorkflowStats>;
}

export function createWorkAdmin(queue: WorkQueue, sql: postgres.Sql): WorkAdmin {
  return {
    listDeadLetters: (options) => queue.listDeadLetters(options),
    redrive: (workId, options) => queue.redriveDeadLetter(workId, options),
    inspect: (workId) => queue.inspect(workId),
    queueStats: () => getWorkQueueStats(sql),
    workflowStats: () => getWorkflowStats(sql),
  };
}
