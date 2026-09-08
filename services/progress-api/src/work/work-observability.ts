/**
 * @fileoverview Operational signals for the M9.4 work queue + workflows
 * (PLATFORM_ARCHITECTURE §J25). Low cardinality — counts + one age, no business
 * IDs, no product alert thresholds. Enough for `DEV_READY` queue-health checks
 * and a later autoscaling signal (queue depth / oldest-work age).
 */

import type postgres from "postgres";

export interface WorkQueueStats {
  /** `PENDING` items whose `available_at` has passed (claimable right now). */
  readyCount: number;
  /** `PENDING` items scheduled for the future (`available_at` not yet reached). */
  scheduledCount: number;
  /** `RETRY_WAIT` items (failed, waiting out their backoff). */
  retryWaitCount: number;
  /** Currently `LEASED` items. */
  leasedCount: number;
  /** `LEASED` items whose lease has expired (a reclaim is due). */
  expiredLeaseCount: number;
  completedCount: number;
  deadLetterCount: number;
  cancelledCount: number;
  /** Age in whole seconds of the oldest claimable item, or null when none. */
  oldestReadyAgeSeconds: number | null;
}

export async function getWorkQueueStats(sql: postgres.Sql): Promise<WorkQueueStats> {
  const [row] = await sql<
    {
      ready: string;
      scheduled: string;
      retry_wait: string;
      leased: string;
      expired_lease: string;
      completed: string;
      dead_letter: string;
      cancelled: string;
      oldest_ready_age: string | null;
    }[]
  >`
    SELECT
      count(*) FILTER (WHERE state = 'PENDING'    AND available_at <= now())::text AS ready,
      count(*) FILTER (WHERE state = 'PENDING'    AND available_at >  now())::text AS scheduled,
      count(*) FILTER (WHERE state = 'RETRY_WAIT')::text                            AS retry_wait,
      count(*) FILTER (WHERE state = 'LEASED')::text                                AS leased,
      count(*) FILTER (WHERE state = 'LEASED'     AND lease_expires_at < now())::text AS expired_lease,
      count(*) FILTER (WHERE state = 'COMPLETED')::text                             AS completed,
      count(*) FILTER (WHERE state = 'DEAD_LETTER')::text                           AS dead_letter,
      count(*) FILTER (WHERE state = 'CANCELLED')::text                             AS cancelled,
      EXTRACT(EPOCH FROM (now() - min(available_at) FILTER (
        WHERE state IN ('PENDING', 'RETRY_WAIT') AND available_at <= now()
      )))::bigint::text AS oldest_ready_age
    FROM work_queue
  `;
  return {
    readyCount: Number(row?.ready ?? 0),
    scheduledCount: Number(row?.scheduled ?? 0),
    retryWaitCount: Number(row?.retry_wait ?? 0),
    leasedCount: Number(row?.leased ?? 0),
    expiredLeaseCount: Number(row?.expired_lease ?? 0),
    completedCount: Number(row?.completed ?? 0),
    deadLetterCount: Number(row?.dead_letter ?? 0),
    cancelledCount: Number(row?.cancelled ?? 0),
    oldestReadyAgeSeconds: row?.oldest_ready_age != null ? Number(row.oldest_ready_age) : null,
  };
}

export interface WorkflowStats {
  runningCount: number;
  completedCount: number;
  failedCount: number;
  cancelledCount: number;
  /** Age in whole seconds of the oldest still-`RUNNING` workflow, or null. */
  oldestRunningAgeSeconds: number | null;
}

export async function getWorkflowStats(sql: postgres.Sql): Promise<WorkflowStats> {
  const [row] = await sql<
    {
      running: string;
      completed: string;
      failed: string;
      cancelled: string;
      oldest_running_age: string | null;
    }[]
  >`
    SELECT
      count(*) FILTER (WHERE status = 'RUNNING')::text   AS running,
      count(*) FILTER (WHERE status = 'COMPLETED')::text AS completed,
      count(*) FILTER (WHERE status = 'FAILED')::text    AS failed,
      count(*) FILTER (WHERE status = 'CANCELLED')::text AS cancelled,
      EXTRACT(EPOCH FROM (now() - min(created_at) FILTER (WHERE status = 'RUNNING')))::bigint::text AS oldest_running_age
    FROM workflow_instance
  `;
  return {
    runningCount: Number(row?.running ?? 0),
    completedCount: Number(row?.completed ?? 0),
    failedCount: Number(row?.failed ?? 0),
    cancelledCount: Number(row?.cancelled ?? 0),
    oldestRunningAgeSeconds: row?.oldest_running_age != null ? Number(row.oldest_running_age) : null,
  };
}
