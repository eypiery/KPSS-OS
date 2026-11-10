/**
 * @fileoverview W4-K — the continuous Read API projection runner.
 *
 * Two bounded duties, one at a time, until the signal aborts:
 *  1. consume: one bounded backbone pass (`consumeBatchOnce`, W4-B) — apply in L4, ack after commit;
 *  2. bootstrap sweep (at most every `bootstrapIntervalMs`): for a bounded batch of WARMING learners, run the W4-J
 *     historical bootstrap so their buffered tail can drain.
 * No busy spin (idle and failure sleeps are bounded and abort promptly), no unbounded recursion, no in-memory queue of
 * events. A learner whose bootstrap did not attach is retried later with a capped exponential backoff, so one failing
 * learner can neither starve the others nor be hammered.
 */

import { scheduler } from "node:timers/promises";
import type { StudySessionBootstrapResult } from "../bootstrap/index.js";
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

export interface ProjectionRunnerOptions {
  readonly signal: AbortSignal;
  /** One bounded backbone pass. */
  readonly consume: () => Promise<ConsumePassResult>;
  /** A bounded batch of learners waiting for a baseline, skipping `exclude` (the learners currently backing off). */
  readonly listWarmingLearners: (limit: number, exclude: readonly string[]) => Promise<string[]>;
  /** The W4-J orchestrator for one learner. */
  readonly bootstrapLearner: (userId: string) => Promise<StudySessionBootstrapResult>;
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
  /** Learners per sweep. Default 20. */
  readonly bootstrapBatch?: number;
  /** First retry delay for a learner whose bootstrap did not attach; doubles per failure. Default 30000ms. */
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

export async function runProjectionLoop(options: ProjectionRunnerOptions): Promise<ProjectionRunSummary> {
  const { signal, logger } = options;
  const idleSleepMs = positiveInt("idleSleepMs", options.idleSleepMs ?? 1000);
  const failureSleepMs = positiveInt("failureSleepMs", options.failureSleepMs ?? 2000);
  const bootstrapIntervalMs = positiveInt("bootstrapIntervalMs", options.bootstrapIntervalMs ?? 5000);
  const bootstrapBatch = positiveInt("bootstrapBatch", options.bootstrapBatch ?? 20);
  const retryBaseMs = positiveInt("learnerRetryBaseMs", options.learnerRetryBaseMs ?? 30_000);
  const retryMaxMs = positiveInt("learnerRetryMaxMs", options.learnerRetryMaxMs ?? 30 * 60_000);
  const sweepBudgetMs = positiveInt("sweepBudgetMs", options.sweepBudgetMs ?? bootstrapIntervalMs);
  const now = options.now ?? (() => performance.now());
  const sleep = options.sleep ?? abortableSleep;

  const summary: ProjectionRunSummary = { passes: 0, fetched: 0, acked: 0, consumeFailures: 0, sweeps: 0, bootstrapped: 0, bootstrapNotAttached: 0, bootstrapFailures: 0 };
  /** learner -> { failures, notBefore }: only learners that are currently backing off (bounded by the warming set). */
  const backoff = new Map<string, { failures: number; notBefore: number }>();
  let nextSweepAt = 0;

  async function sweep(): Promise<void> {
    summary.sweeps += 1;
    const started = now();
    // learners still backing off are excluded IN the query, so they can never hide the ones behind them
    const backingOff = [...backoff]
      .filter(([, b]) => b.notBefore > started)
      .sort((x, y) => y[1].notBefore - x[1].notBefore) // past the cap, keep excluding the ones waiting longest
      .slice(0, MAX_WARMING_EXCLUSIONS)
      .map(([userId]) => userId);
    const listed = await options.listWarmingLearners(bootstrapBatch, backingOff);
    // defence in depth: past the exclusion cap the query may return learners still backing off — never retry them early
    const due = listed.filter((u) => (backoff.get(u)?.notBefore ?? 0) <= started);
    // forget learners that left WARMING: certain when an untruncated listing omits an expired entry, and in any case once
    // an entry has been due for longer than the retry ceiling (keeps the map bounded under a permanently full backlog)
    const seen = new Set(listed);
    for (const [userId, b] of backoff) {
      const expired = b.notBefore <= started;
      if ((expired && listed.length < bootstrapBatch && !seen.has(userId)) || b.notBefore + retryMaxMs < started) backoff.delete(userId);
    }

    for (const [index, userId] of due.entries()) {
      if (signal.aborted) return;
      // the first learner always starts (every sweep makes progress); the budget only stops the ones after it
      if (index > 0 && now() - started >= sweepBudgetMs) {
        logger?.warn("bootstrap_sweep_budget_spent", { sweepBudgetMs });
        return;
      }
      let result: StudySessionBootstrapResult | null = null;
      try {
        result = await options.bootstrapLearner(userId);
      } catch (e) {
        summary.bootstrapFailures += 1;
        logger?.error("bootstrap_threw", { error: errorName(e) });
      }
      if (result?.status === "attached") {
        summary.bootstrapped += 1;
        backoff.delete(userId);
        continue;
      }
      if (result) {
        summary.bootstrapNotAttached += 1;
        logger?.warn("bootstrap_not_attached", { status: result.status, ...(result.status === "failed" ? { code: result.code } : {}) });
      }
      const failures = (backoff.get(userId)?.failures ?? 0) + 1;
      const delay = Math.min(retryMaxMs, retryBaseMs * 2 ** Math.min(failures - 1, 30));
      backoff.set(userId, { failures, notBefore: now() + delay });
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
