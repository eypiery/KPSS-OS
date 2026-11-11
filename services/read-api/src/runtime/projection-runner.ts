/**
 * @fileoverview W4-K — the continuous Read API projection runner.
 *
 * Two bounded duties, one at a time, until the signal aborts:
 *  1. consume: one bounded backbone pass (`consumeBatchOnce`, W4-B) — apply in L4, ack after commit;
 *  2. bootstrap sweep (at most every `bootstrapIntervalMs`): for EVERY bootstrap target (one per SNAPSHOT_REQUIRED source —
 *     W4-L: the study sessions and the planner days), a bounded batch of that source's WARMING learners is bootstrapped through
 *     that source's W4-J orchestrator so their buffered tail can drain.
 * No busy spin (idle and failure sleeps are bounded and abort promptly), no unbounded recursion, no in-memory queue of
 * events. A (source, learner) pair whose bootstrap did not attach is retried later with a capped exponential backoff keyed by
 * BOTH, so one failing learner can neither starve the others nor be hammered, and a learner failing on one source never delays
 * its bootstrap on another. Within a sweep the targets' learners are interleaved (and the leading target rotates per sweep),
 * so one slow source can never spend every sweep budget before another source gets a turn.
 */

import { scheduler } from "node:timers/promises";
import { MAX_WARMING_EXCLUSIONS } from "./warming-learners.js";

export interface RunnerLogger {
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

export interface ConsumePassResult {
  readonly fetched: number;
  readonly acked: number;
  readonly byOutcome: Readonly<Record<string, number>>;
}

/**
 * What the runner reads from one learner's duty outcome: `attached` completes the duty (the learner leaves the work list);
 * any other status backs the (duty, learner) pair off, and a `failed` outcome's low-cardinality `code` labels the log. Every
 * W4-J `BootstrapOrchestrationResult` is one.
 */
export interface BootstrapDutyOutcome {
  readonly status: string;
  readonly code?: string;
}

/**
 * The bootstrap duty of ONE SNAPSHOT_REQUIRED source — or (W4-O) of the LearnerHome Preparation-scope repair, which uses the
 * same bounded, backed-off sweep for attached learners whose cached scope is missing.
 */
export interface BootstrapTarget {
  /** The source's L4 name (a low-cardinality constant; it keys the backoff and labels the logs). */
  readonly source: string;
  /** A bounded batch of this source's learners waiting for a baseline, skipping `exclude` (those currently backing off). */
  readonly listWarmingLearners: (limit: number, exclude: readonly string[]) => Promise<string[]>;
  /** This source's W4-J orchestrator for one learner. */
  readonly bootstrapLearner: (userId: string) => Promise<BootstrapDutyOutcome>;
}

export interface ProjectionRunnerOptions {
  readonly signal: AbortSignal;
  /** One bounded backbone pass. */
  readonly consume: () => Promise<ConsumePassResult>;
  /** One target per SNAPSHOT_REQUIRED source (at least one; source names distinct). */
  readonly bootstrapTargets: readonly BootstrapTarget[];
  /** Optional observability (§R8 "projection lag must be observable"): aggregate counts only, logged on every sweep. */
  readonly projectionStats?: () => Promise<Record<string, unknown>>;
  readonly logger?: RunnerLogger;
  /** Sleep after an empty consume pass. Default 1000ms. */
  readonly idleSleepMs?: number;
  /** Sleep after a pass that threw. Default 2000ms. */
  readonly failureSleepMs?: number;
  /** Minimum time between the END of one bootstrap sweep and the start of the next. Default 5000ms. */
  readonly bootstrapIntervalMs?: number;
  /** Wall-time budget of one sweep: no new learner is started once it is spent, so a slow owner cannot stall consumption. Default = bootstrapIntervalMs. */
  readonly sweepBudgetMs?: number;
  /** Learners per source per sweep. Default 20. */
  readonly bootstrapBatch?: number;
  /** First retry delay for a (source, learner) whose bootstrap did not attach; doubles per failure. Default 30000ms. */
  readonly learnerRetryBaseMs?: number;
  /** Retry delay ceiling. Default 30 minutes. */
  readonly learnerRetryMaxMs?: number;
  /** Monotonic clock seam for tests (only differences are used; never persisted). */
  readonly now?: () => number;
  /** Sleep seam for tests; must resolve early when the signal aborts. */
  readonly sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

export interface ProjectionRunSummary {
  passes: number;
  fetched: number;
  acked: number;
  consumeFailures: number;
  sweeps: number;
  bootstrapped: number;
  bootstrapNotAttached: number;
  bootstrapFailures: number;
}

/** A referenced, abortable wait: keeps the process alive while sleeping and returns at once on abort. */
export async function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return;
  try {
    await scheduler.wait(ms, { signal });
  } catch (error) {
    if ((error as { name?: string }).name !== "AbortError") throw error;
  }
}

function positiveInt(name: string, value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive safe integer`);
  return value;
}

const errorName = (e: unknown): string => (e instanceof Error ? e.name : "NonError");

function assertTargets(targets: readonly BootstrapTarget[]): void {
  if (!Array.isArray(targets) || targets.length === 0) throw new RangeError("bootstrapTargets must list at least one source");
  const names = new Set(targets.map((t) => t.source));
  if (names.size !== targets.length || targets.some((t) => typeof t.source !== "string" || t.source.length === 0)) {
    throw new RangeError("bootstrapTargets must name distinct, non-empty sources");
  }
}

export async function runProjectionLoop(options: ProjectionRunnerOptions): Promise<ProjectionRunSummary> {
  const { signal, logger } = options;
  const idleSleepMs = positiveInt("idleSleepMs", options.idleSleepMs ?? 1000);
  const failureSleepMs = positiveInt("failureSleepMs", options.failureSleepMs ?? 2000);
  const bootstrapIntervalMs = positiveInt("bootstrapIntervalMs", options.bootstrapIntervalMs ?? 5000);
  const bootstrapBatch = positiveInt("bootstrapBatch", options.bootstrapBatch ?? 20);
  const retryBaseMs = positiveInt("learnerRetryBaseMs", options.learnerRetryBaseMs ?? 30_000);
  const retryMaxMs = positiveInt("learnerRetryMaxMs", options.learnerRetryMaxMs ?? 30 * 60_000);
  const sweepBudgetMs = positiveInt("sweepBudgetMs", options.sweepBudgetMs ?? bootstrapIntervalMs);
  const targets = [...(options.bootstrapTargets ?? [])];
  assertTargets(targets);
  const now = options.now ?? (() => performance.now());
  const sleep = options.sleep ?? abortableSleep;

  const summary: ProjectionRunSummary = { passes: 0, fetched: 0, acked: 0, consumeFailures: 0, sweeps: 0, bootstrapped: 0, bootstrapNotAttached: 0, bootstrapFailures: 0 };
  /** source -> learner -> { failures, notBefore }: only pairs that are currently backing off (bounded by the warming sets). */
  const backoff = new Map<string, Map<string, { failures: number; notBefore: number }>>(targets.map((t) => [t.source, new Map()]));
  let nextSweepAt = 0;

  /** One target's due learners for this sweep; also prunes that target's backoff entries. */
  async function dueLearners(target: BootstrapTarget, own: Map<string, { failures: number; notBefore: number }>, started: number): Promise<string[]> {
    // learners still backing off are excluded IN the query, so they can never hide the ones behind them
    const backingOff = [...own]
      .filter(([, b]) => b.notBefore > started)
      .sort((x, y) => y[1].notBefore - x[1].notBefore) // past the cap, keep excluding the ones waiting longest
      .slice(0, MAX_WARMING_EXCLUSIONS)
      .map(([userId]) => userId);
    const listed = await target.listWarmingLearners(bootstrapBatch, backingOff);
    // defence in depth: past the exclusion cap the query may return learners still backing off — never retry them early
    const due = listed.filter((u) => (own.get(u)?.notBefore ?? 0) <= started);
    // forget learners that left WARMING: certain when an untruncated listing omits an expired entry, and in any case once
    // an entry has been due for longer than the retry ceiling (keeps the map bounded under a permanently full backlog)
    const seen = new Set(listed);
    for (const [userId, b] of own) {
      const expired = b.notBefore <= started;
      if ((expired && listed.length < bootstrapBatch && !seen.has(userId)) || b.notBefore + retryMaxMs < started) own.delete(userId);
    }
    return due;
  }

  async function sweep(): Promise<void> {
    summary.sweeps += 1;
    const started = now();
    // the leading target rotates per sweep; a target whose listing throws is skipped this sweep, never the others
    const offset = (summary.sweeps - 1) % targets.length;
    const ordered = [...targets.slice(offset), ...targets.slice(0, offset)];
    const perTarget: Array<{ target: BootstrapTarget; own: Map<string, { failures: number; notBefore: number }>; due: string[] }> = [];
    let listingFailures = 0;
    let lastListingError: unknown = null;
    for (const target of ordered) {
      const own = backoff.get(target.source)!;
      try {
        perTarget.push({ target, own, due: await dueLearners(target, own, started) });
      } catch (e) {
        listingFailures += 1;
        lastListingError = e;
        logger?.error("bootstrap_listing_error", { source: target.source, error: errorName(e) });
      }
    }
    if (listingFailures === targets.length) throw lastListingError;
    // interleave the targets' due learners: A1, B1, A2, B2, …
    const queue: Array<{ target: BootstrapTarget; own: Map<string, { failures: number; notBefore: number }>; userId: string }> = [];
    for (let i = 0; i < bootstrapBatch; i += 1) {
      for (const { target, own, due } of perTarget) if (i < due.length) queue.push({ target, own, userId: due[i] });
    }

    for (const [index, { target, own, userId }] of queue.entries()) {
      if (signal.aborted) return;
      // the first learner always starts (every sweep makes progress); the budget only stops the ones after it
      if (index > 0 && now() - started >= sweepBudgetMs) {
        logger?.warn("bootstrap_sweep_budget_spent", { sweepBudgetMs });
        return;
      }
      let result: BootstrapDutyOutcome | null = null;
      try {
        result = await target.bootstrapLearner(userId);
      } catch (e) {
        summary.bootstrapFailures += 1;
        logger?.error("bootstrap_threw", { source: target.source, error: errorName(e) });
      }
      if (result?.status === "attached") {
        summary.bootstrapped += 1;
        own.delete(userId);
        continue;
      }
      if (result) {
        summary.bootstrapNotAttached += 1;
        logger?.warn("bootstrap_not_attached", { source: target.source, status: result.status, ...(result.status === "failed" ? { code: result.code } : {}) });
      }
      const failures = (own.get(userId)?.failures ?? 0) + 1;
      const delay = Math.min(retryMaxMs, retryBaseMs * 2 ** Math.min(failures - 1, 30));
      own.set(userId, { failures, notBefore: now() + delay });
    }
  }

  while (!signal.aborted) {
    if (now() >= nextSweepAt) {
      try {
        await sweep();
      } catch (e) {
        logger?.error("bootstrap_sweep_error", { error: errorName(e) });
      }
      // scheduled from the END of the sweep, so a long sweep is followed by consumption, never by another sweep
      nextSweepAt = now() + bootstrapIntervalMs;
      if (options.projectionStats) {
        try {
          logger?.info("projection_stats", await options.projectionStats());
        } catch (e) {
          logger?.warn("projection_stats_error", { error: errorName(e) });
        }
      }
      if (signal.aborted) break;
    }

    let pass: ConsumePassResult;
    try {
      pass = await options.consume();
    } catch (e) {
      summary.consumeFailures += 1;
      logger?.error("consume_pass_error", { error: errorName(e), failureSleepMs });
      await sleep(failureSleepMs, signal);
      continue;
    }
    summary.passes += 1;
    summary.fetched += pass.fetched;
    summary.acked += pass.acked;
    if (pass.fetched === 0) {
      await sleep(idleSleepMs, signal);
    } else {
      logger?.info("consume_pass", { fetched: pass.fetched, acked: pass.acked, byOutcome: pass.byOutcome });
      // more may be waiting: loop again at once (each pass is one bounded fetch + L4 work, not a spin)
    }
  }
  return summary;
}
