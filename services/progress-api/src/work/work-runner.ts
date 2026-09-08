/**
 * @fileoverview Reusable durable worker runner for the M9.4 work queue
 * (MIGRATION_ROADMAP §M9.4, PLATFORM_ARCHITECTURE §J5 / §J8 / §J24).
 *
 * HARD INVARIANT (§J31 anti-pattern "ACK before the durable effect is committed"
 * and "long / expensive work inside a claim tx"): this file NEVER opens a
 * database transaction. It calls `queue.claim(...)` (which owns its own SHORT
 * transaction) and then runs the handler and `queue.complete(...)` / `queue.fail(...)`
 * as SEPARATE statements — the handler always executes OUTSIDE any claim lock.
 * `grep 'begin(' work-runner.ts` returns nothing by design.
 *
 * Behaviour: bounded batch poll · lease renewal heartbeat while a handler runs ·
 * ACK with the CURRENT lease token · durable retry / DLQ on failure · unknown
 * work type routed through the normal durable failure path (never dropped,
 * never completed) · idle sleep when empty · bounded failure sleep · AbortSignal
 * graceful shutdown · no busy spin · safe operational logging (NEVER the payload).
 */

import type { StructuredLogger } from "@kpss/service-core";
import { WorkStateError, clampLeaseMs, type WorkClaim, type WorkQueue } from "./work-queue.js";
import { sanitizeWorkError } from "./sanitize.js";

/**
 * A business-effect handler for one work type. It MUST tolerate AT-LEAST-ONCE
 * execution (§J7): a process crash after the side effect but before ACK causes
 * re-execution, so the handler dedupes on a stable business key / natural
 * idempotency. It mutates ONLY its own domain's state (§J5.1). `signal` aborts
 * when the worker is shutting down OR the lease was lost.
 */
export type WorkHandler = (ctx: {
  workId: string;
  workType: string;
  workVersion: string;
  payload: Record<string, unknown>;
  attempt: number;
  maxAttempts: number;
  signal: AbortSignal;
}) => Promise<void>;

export interface WorkerRunnerOptions {
  /** Worker shutdown signal (§J24 graceful shutdown). */
  signal: AbortSignal;
  /** Unique lease-owner identity for this worker process/loop. */
  leaseOwner: string;
  batchSize?: number;
  leaseMs?: number;
  /** Renew the lease every `heartbeatMs` while a handler runs. Default = leaseMs / 3. */
  heartbeatMs?: number;
  /** Sleep after an empty poll. Default 1000ms. */
  idleSleepMs?: number;
  /** Sleep after a batch that hit a handler failure / threw. Default 1000ms. */
  failureSleepMs?: number;
  logger?: Pick<StructuredLogger, "info" | "warn" | "error">;
  /** Test hook — one call per completed poll cycle. */
  onCycle?: (summary: { claimed: number; completed: number; failed: number; deadLettered: number }) => void;
}

export interface WorkerRunSummary {
  cycles: number;
  claimed: number;
  completed: number;
  failed: number;
  deadLettered: number;
  unknownType: number;
}

/** Resolve after `ms`, or immediately when `signal` aborts. */
export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(finish, ms);
    const onAbort = () => finish();
    signal.addEventListener("abort", onAbort, { once: true });
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve();
    }
  });
}

/** An AbortSignal that fires when EITHER input fires. */
function anySignal(a: AbortSignal, b: AbortSignal): AbortSignal {
  const anyFn = (AbortSignal as unknown as { any?: (s: AbortSignal[]) => AbortSignal }).any;
  if (typeof anyFn === "function") return anyFn([a, b]);
  const ctl = new AbortController();
  const fire = () => ctl.abort();
  if (a.aborted || b.aborted) ctl.abort();
  else {
    a.addEventListener("abort", fire, { once: true });
    b.addEventListener("abort", fire, { once: true });
  }
  return ctl.signal;
}

/**
 * Run until `options.signal` aborts. One in-flight batch at a time; a thrown
 * claim is logged and retried after `failureSleepMs`.
 */
export async function runWorkerLoop(
  queue: WorkQueue,
  handlers: ReadonlyMap<string, WorkHandler>,
  options: WorkerRunnerOptions,
): Promise<WorkerRunSummary> {
  const { signal, leaseOwner, logger, onCycle } = options;
  const leaseMs = clampLeaseMs(options.leaseMs);
  const heartbeatMs = Math.max(250, options.heartbeatMs ?? Math.floor(leaseMs / 3));
  const idleSleepMs = options.idleSleepMs ?? 1000;
  const failureSleepMs = options.failureSleepMs ?? 1000;
  const workTypes = [...handlers.keys()];

  const summary: WorkerRunSummary = {
    cycles: 0,
    claimed: 0,
    completed: 0,
    failed: 0,
    deadLettered: 0,
    unknownType: 0,
  };

  while (!signal.aborted) {
    let claims: WorkClaim[];
    try {
      // Claim only what this worker can handle. An empty registry claims
      // everything so unknown types still surface (and take the durable path).
      claims = await queue.claim(leaseOwner, {
        batchSize: options.batchSize,
        leaseMs,
        workTypes: workTypes.length > 0 ? workTypes : undefined,
      });
    } catch (err) {
      logger?.error("work_claim_error", err, { failureSleepMs });
      await abortableSleep(failureSleepMs, signal);
      continue;
    }

    summary.cycles += 1;
    let completed = 0;
    let failed = 0;
    let deadLettered = 0;

    for (const claim of claims) {
      summary.claimed += 1;
      if (signal.aborted) break; // graceful shutdown — leave the rest; leases expire

      const outcome = await runOne(queue, handlers, claim, { signal, heartbeatMs, leaseMs, logger });
      if (outcome === "completed") completed += 1;
      else if (outcome === "dead_letter") {
        failed += 1;
        deadLettered += 1;
      } else if (outcome === "retry") failed += 1;
      else if (outcome === "unknown_type") {
        failed += 1;
        summary.unknownType += 1;
      }
    }

    summary.completed += completed;
    summary.failed += failed;
    summary.deadLettered += deadLettered;
    onCycle?.({ claimed: claims.length, completed, failed, deadLettered });

    if (signal.aborted) break;
    if (claims.length === 0) {
      await abortableSleep(idleSleepMs, signal);
    } else if (failed > 0) {
      await abortableSleep(failureSleepMs, signal);
    }
    // a clean full batch loops immediately — each iteration is one bounded
    // claim + DB round trips, so this is not a busy spin.
  }

  return summary;
}

type RunOutcome = "completed" | "retry" | "dead_letter" | "unknown_type" | "aborted";

/** Lease, run, and ACK / fail exactly one claimed item — always OUTSIDE any claim transaction. */
async function runOne(
  queue: WorkQueue,
  handlers: ReadonlyMap<string, WorkHandler>,
  claim: WorkClaim,
  ctx: {
    signal: AbortSignal;
    heartbeatMs: number;
    leaseMs: number;
    logger?: Pick<StructuredLogger, "info" | "warn" | "error">;
  },
): Promise<RunOutcome> {
  const { signal, heartbeatMs, leaseMs, logger } = ctx;
  const handler = handlers.get(claim.workType);

  // Unknown work type — never drop, never complete; take the durable failure path
  // so a late handler registration can still pick it up on a retry, and an
  // exhausted attempt budget dead-letters it with operator visibility (§J6.2).
  if (!handler) {
    logger?.warn("work_unknown_type", { workId: claim.workId, workType: claim.workType, attempt: claim.attempt });
    try {
      const r = await queue.fail(
        claim.workId,
        claim.leaseToken,
        claim.leaseOwner,
        new Error(`no handler registered for work type "${claim.workType}"`),
      );
      return r.outcome === "DEAD_LETTER" ? "dead_letter" : "unknown_type";
    } catch (err) {
      logger?.error("work_fail_error", err, { workId: claim.workId });
      return "retry";
    }
  }

  // Lease-renewal heartbeat. If a renewal fails the lease was lost / fenced —
  // abort the handler so a stale worker cannot keep running past its lease.
  const leaseLost = new AbortController();
  let heartbeat: ReturnType<typeof setInterval> | undefined = setInterval(() => {
    void queue.renewLease(claim.workId, claim.leaseToken, claim.leaseOwner, leaseMs).catch((err: unknown) => {
      logger?.warn("work_lease_lost", { workId: claim.workId, reason: sanitizeWorkError(err) });
      leaseLost.abort();
    });
  }, heartbeatMs);
  heartbeat.unref?.();
  const stopHeartbeat = () => {
    if (heartbeat) {
      clearInterval(heartbeat);
      heartbeat = undefined;
    }
  };

  const handlerSignal = anySignal(signal, leaseLost.signal);
  let handlerError: unknown;
  try {
    await handler({
      workId: claim.workId,
      workType: claim.workType,
      workVersion: claim.workVersion,
      payload: claim.payload,
      attempt: claim.attempt,
      maxAttempts: claim.maxAttempts,
      signal: handlerSignal,
    });
  } catch (err) {
    handlerError = err;
  } finally {
    stopHeartbeat();
  }

  // Worker shutdown mid-handler — do NOT ACK and do NOT record a failure; let the
  // lease expire and another worker replay (at-least-once, §J24 graceful drain).
  if (signal.aborted) return "aborted";

  if (handlerError !== undefined) {
    if (leaseLost.signal.aborted) {
      // The lease was already reclaimed by another worker — our fail()/complete()
      // would be fenced anyway. Leave it; the current lease holder owns it.
      logger?.warn("work_abandoned_lost_lease", { workId: claim.workId });
      return "retry";
    }
    try {
      const r = await queue.fail(claim.workId, claim.leaseToken, claim.leaseOwner, handlerError);
      logger?.warn("work_failed", {
        workId: claim.workId,
        workType: claim.workType,
        attempt: r.attempt,
        outcome: r.outcome,
        error: sanitizeWorkError(handlerError),
      });
      return r.outcome === "DEAD_LETTER" ? "dead_letter" : "retry";
    } catch (err) {
      if (err instanceof WorkStateError) {
        logger?.warn("work_fail_fenced", { workId: claim.workId, reason: err.message });
        return "retry";
      }
      logger?.error("work_fail_error", err, { workId: claim.workId });
      return "retry";
    }
  }

  // Handler succeeded — ACK with the current lease token. A lost lease fails
  // closed (the reclaiming worker will re-run the idempotent handler).
  try {
    const r = await queue.complete(claim.workId, claim.leaseToken, claim.leaseOwner);
    logger?.info("work_completed", {
      workId: claim.workId,
      workType: claim.workType,
      attempt: claim.attempt,
      idempotent: r.idempotent,
    });
    return "completed";
  } catch (err) {
    if (err instanceof WorkStateError) {
      logger?.warn("work_complete_fenced", { workId: claim.workId, reason: err.message });
      return "retry";
    }
    logger?.error("work_complete_error", err, { workId: claim.workId });
    return "retry";
  }
}
