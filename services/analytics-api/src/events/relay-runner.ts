/**
 * @fileoverview W4-N Analytics mirror of Progress `events/relay-runner.ts` — Continuous local relay runner (MIGRATION_ROADMAP §M9.3 Phase
 * 25). Bounded batch, AbortSignal-driven graceful shutdown, bounded idle /
 * failure sleeps, no busy-spin, no unbounded recursion or in-memory queue.
 *
 * Dedicated worker responsibility — the Analytics HTTP API process does NOT spin
 * one of these up. Start it explicitly via `src/relay-index.ts`.
 */

import type postgres from "postgres";
import type { StructuredLogger } from "@kpss/service-core";
import type { EventBackbone } from "./event-backbone.js";
import { relayDrainOnce, type RelayDrainResult } from "./outbox-relay.js";

export interface RelayRunnerOptions {
  signal: AbortSignal;
  batchSize?: number;
  /** Sleep after an empty drain (nothing to do). Default 1000ms. */
  idleSleepMs?: number;
  /** Sleep after a drain that hit a failure or threw. Default 2000ms. */
  failureSleepMs?: number;
  /**
   * Bounded per-publish timeout in ms (worker safety, NOT a business threshold).
   * Threaded into every publish; default 15000, clamped [1000, 120000].
   */
  publishTimeoutMs?: number;
  /**
   * Transaction-local source `statement_timeout` in ms (worker safety, NOT a
   * business threshold). Default 5000, clamped [500, 60000].
   */
  sourceStatementTimeoutMs?: number;
  /**
   * Transaction-local source `lock_timeout` in ms (worker safety). Default 2000,
   * clamped [250, 30000].
   */
  sourceLockTimeoutMs?: number;
  logger?: Pick<StructuredLogger, "info" | "warn" | "error">;
  /** Test hook — invoked once per completed drain. */
  onBatch?: (result: RelayDrainResult) => void;
}

export interface RelayRunSummary {
  batches: number;
  published: number;
  alreadyPresent: number;
  failed: number;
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

/**
 * Run until `options.signal` aborts. Returns aggregate counters. One in-flight
 * batch at a time; a thrown drain is logged and retried after `failureSleepMs`.
 */
export async function runRelayLoop(
  analyticsSql: postgres.Sql,
  backbone: EventBackbone,
  options: RelayRunnerOptions,
): Promise<RelayRunSummary> {
  const { signal, logger, onBatch } = options;
  const batchSize = options.batchSize;
  const idleSleepMs = options.idleSleepMs ?? 1000;
  const failureSleepMs = options.failureSleepMs ?? 2000;
  const publishTimeoutMs = options.publishTimeoutMs;
  const sourceStatementTimeoutMs = options.sourceStatementTimeoutMs;
  const sourceLockTimeoutMs = options.sourceLockTimeoutMs;
  const summary: RelayRunSummary = { batches: 0, published: 0, alreadyPresent: 0, failed: 0 };

  while (!signal.aborted) {
    let result: RelayDrainResult | null = null;
    try {
      result = await relayDrainOnce(analyticsSql, backbone, {
        batchSize,
        signal,
        publishTimeoutMs,
        sourceStatementTimeoutMs,
        sourceLockTimeoutMs,
      });
    } catch (err) {
      logger?.error("relay_drain_error", err, { failureSleepMs });
      await abortableSleep(failureSleepMs, signal);
      continue;
    }

    summary.batches += 1;
    summary.published += result.published;
    summary.alreadyPresent += result.alreadyPresent;
    summary.failed += result.failed;
    onBatch?.(result);

    if (result.aborted || signal.aborted) {
      break; // worker shutdown — stop promptly (rows already marked stay committed)
    }

    if (result.failed > 0) {
      logger?.warn("relay_batch_partial_failure", {
        claimed: result.claimed,
        published: result.published,
        failed: result.failed,
      });
      await abortableSleep(failureSleepMs, signal);
    } else if (result.claimed === 0) {
      await abortableSleep(idleSleepMs, signal);
    } else {
      logger?.info("relay_batch_drained", {
        claimed: result.claimed,
        published: result.published,
        alreadyPresent: result.alreadyPresent,
      });
      // rows drained cleanly — loop again immediately (each iteration is one
      // bounded claim + a DB round trip, so this is not a busy spin).
    }
  }

  return summary;
}
