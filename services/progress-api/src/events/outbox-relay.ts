/**
 * @fileoverview The M9.3 Progress outbox relay (MIGRATION_ROADMAP §M9.3).
 * Owned by the Progress DB / runtime. Continuous drain, bounded claim
 * (`FOR UPDATE SKIP LOCKED`), publish-BEFORE-mark, at-least-once. NO 2PC, NO
 * exactly-once. It NEVER rebuilds an event — it replays the persisted envelope.
 *
 * Three bounds keep a hung publish from holding the Progress source transaction
 * (and its row locks) open (audit gap R2 / FINDING-M93-01):
 *   - the worker `AbortSignal` (shutdown) is threaded into every publish;
 *   - a bounded per-publish timeout (worker safety, NOT a business threshold)
 *     cancels the real backbone query and leaves the row retryable;
 *   - that timeout also CUTS the current batch, so N sequential hung publishes
 *     can never compound to ~N × timeout of held row locks.
 *
 * A source-authority fence (audit gap R4) rejects an unsupported / corrupt /
 * metadata-inconsistent source row BEFORE the (generic) backbone is called.
 */

import type postgres from "postgres";
import type { EnrichedEventEnvelope } from "@kpss/contracts";
import {
  PublishTimeoutError,
  type EventBackbone,
} from "./event-backbone.js";
import { claimOutboxBatch, markOutboxProcessed, markOutboxFailed } from "./progress-outbox-store.js";
import { checkProgressSourceRow } from "./progress-source-contract.js";

export interface RelayDrainResult {
  claimed: number;
  published: number;
  alreadyPresent: number;
  failed: number;
  /** Rows rejected by the Progress source-authority fence (never handed to the backbone). */
  rejectedBySourceAuthority: number;
  /** Publishes cancelled by the bounded per-publish timeout. */
  timedOut: number;
  /** The batch was cut short by a worker shutdown while a publish was in flight. */
  aborted: boolean;
  /** eventIds that failed this pass (stay unprocessed for a later run). */
  failedEventIds: string[];
}

export interface RelayDrainOptions {
  batchSize?: number;
  /** Worker shutdown signal — propagated into every in-flight publish. */
  signal?: AbortSignal;
  /**
   * Bounded per-publish timeout in ms. Worker SAFETY, not a business threshold:
   * a publish exceeding it is really cancelled and the row left retryable.
   * Default 15000; clamped to [1000, 120000].
   */
  publishTimeoutMs?: number;
}

export const RELAY_PUBLISH_TIMEOUT = {
  DEFAULT_MS: 15_000,
  MIN_MS: 1_000,
  MAX_MS: 120_000,
} as const;

export function clampPublishTimeoutMs(ms: number | undefined): number {
  if (ms === undefined || !Number.isFinite(ms)) return RELAY_PUBLISH_TIMEOUT.DEFAULT_MS;
  return Math.min(RELAY_PUBLISH_TIMEOUT.MAX_MS, Math.max(RELAY_PUBLISH_TIMEOUT.MIN_MS, Math.trunc(ms)));
}

const EMPTY = (): RelayDrainResult => ({
  claimed: 0,
  published: 0,
  alreadyPresent: 0,
  failed: 0,
  rejectedBySourceAuthority: 0,
  timedOut: 0,
  aborted: false,
  failedEventIds: [],
});

/** An AbortSignal that fires when ANY input fires (undefined inputs ignored). */
function combineSignals(...signals: Array<AbortSignal | undefined>): AbortSignal {
  const real = signals.filter((s): s is AbortSignal => s !== undefined);
  if (real.length === 0) return new AbortController().signal; // never aborts
  if (real.length === 1) return real[0];
  const anyFn = (AbortSignal as unknown as { any?: (s: AbortSignal[]) => AbortSignal }).any;
  if (typeof anyFn === "function") return anyFn(real);
  const ctl = new AbortController();
  for (const s of real) {
    if (s.aborted) {
      ctl.abort((s as AbortSignal).reason);
      return ctl.signal;
    }
    s.addEventListener("abort", () => ctl.abort((s as AbortSignal).reason), { once: true });
  }
  return ctl.signal;
}

/**
 * Drain ONE bounded batch inside one Progress transaction. The claim
 * transaction stays open across publish + mark so a concurrent relay cannot
 * re-claim the same rows; a row is marked processed ONLY after
 * `backbone.publish` resolves.
 *
 *  - source-authority rejection  → `markOutboxFailed` (attempt++, processed_at NULL), no publish, continue;
 *  - ordinary publish error      → `markOutboxFailed` (attempt++, processed_at NULL), retryable, continue;
 *  - publish TIMEOUT             → `markOutboxFailed` (attempt++, processed_at NULL), then CUT
 *    the batch (FINDING-M93-01): the transport hang exceeded the worker-safety bound,
 *    so commit now and release every remaining claimed row lock (retryable next pass);
 *  - worker shutdown mid-publish  → stop the batch, commit the rows already
 *    marked, leave the in-flight row completely untouched (claimable).
 */
export async function relayDrainOnce(
  progressSql: postgres.Sql,
  backbone: EventBackbone,
  options: RelayDrainOptions = {},
): Promise<RelayDrainResult> {
  const workerSignal = options.signal;
  const publishTimeoutMs = clampPublishTimeoutMs(options.publishTimeoutMs);

  const result = await progressSql.begin(async (tx) => {
    const rows = await claimOutboxBatch(tx, options.batchSize);
    if (rows.length === 0) return EMPTY();

    const out = EMPTY();
    out.claimed = rows.length;

    for (const row of rows) {
      if (workerSignal?.aborted) {
        out.aborted = true;
        break;
      }

      // R4 — Progress source-authority fence (runs BEFORE the generic backbone).
      const check = checkProgressSourceRow(row);
      if (!check.ok) {
        await markOutboxFailed(tx, row.eventId, `source-authority: ${check.reason}`);
        out.failed += 1;
        out.rejectedBySourceAuthority += 1;
        out.failedEventIds.push(row.eventId);
        continue;
      }

      // R2 — bounded, abortable publish.
      const timeoutCtl = new AbortController();
      const timer = setTimeout(() => timeoutCtl.abort(new PublishTimeoutError(publishTimeoutMs)), publishTimeoutMs);
      const combined = combineSignals(workerSignal, timeoutCtl.signal);
      let publishError: unknown;
      let published: Awaited<ReturnType<EventBackbone["publish"]>> | undefined;
      try {
        published = await backbone.publish(row.envelope as EnrichedEventEnvelope<unknown>, { signal: combined });
      } catch (err) {
        publishError = err;
      } finally {
        clearTimeout(timer);
      }

      if (publishError !== undefined) {
        if (workerSignal?.aborted) {
          // shutdown: leave this row pristine (never marked) → claimable; commit prior marks.
          out.aborted = true;
          break;
        }
        // Timeout ownership: a publish is "timed out" ONLY when the relay's own
        // per-publish controller fired (checked above: a worker shutdown already
        // `break`s). It is NOT inferred from the error class — a fast ordinary
        // `PublishAbortedError` keeps the per-row continue behaviour.
        const timedOut = timeoutCtl.signal.aborted;
        // The relay OWNS the bounded timeout — record a clear reason for it, not
        // whatever the (already-cancelled) transport happened to throw.
        await markOutboxFailed(tx, row.eventId, timedOut ? new PublishTimeoutError(publishTimeoutMs) : publishError);
        out.failed += 1;
        out.failedEventIds.push(row.eventId); // exactly once, both branches

        if (timedOut) {
          out.timedOut += 1;
          // FINDING-M93-01 — a publish timeout is a downstream transport hang
          // that exceeded the worker-safety bound. CUT the current batch now:
          // the source transaction commits immediately (this row's failure
          // accounting + any successful prefix rows) and every remaining claimed
          // row lock is released. Untouched rows keep processed_at NULL /
          // attempt_count / last_error and are re-claimed by a later pass.
          // Without this, N sequential hung publishes would hold the Progress
          // transaction (and its row locks) open for ~N × publishTimeoutMs.
          break;
        }
        continue;
      }

      // publish succeeded (or was a safe identical duplicate) → mark processed.
      await markOutboxProcessed(tx, row.eventId);
      if (published!.outcome === "ALREADY_PRESENT") out.alreadyPresent += 1;
      else out.published += 1;
    }
    return out;
  });

  return result as RelayDrainResult;
}
