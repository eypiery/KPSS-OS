/**
 * @fileoverview W4-N Analytics mirror of Progress `events/outbox-relay.ts` — The M9.3 Analytics outbox relay (MIGRATION_ROADMAP §M9.3).
 * Owned by the Analytics DB / runtime. Continuous drain, bounded claim
 * (`FOR UPDATE SKIP LOCKED`), publish-BEFORE-mark, at-least-once. NO 2PC, NO
 * exactly-once. It NEVER rebuilds an event — it replays the persisted envelope.
 *
 * Three bounds keep a hung publish from holding the Analytics source transaction
 * (and its row locks) open (audit gap R2 / FINDING-M93-01):
 *   - the worker `AbortSignal` (shutdown) is threaded into every publish;
 *   - a bounded per-publish timeout (worker safety, NOT a business threshold)
 *     cancels the real backbone query and leaves the row retryable;
 *   - that timeout also CUTS the current batch, so N sequential hung publishes
 *     can never compound to ~N × timeout of held row locks.
 *
 * The SOURCE side is bounded too (FINDING-M93-02): every source transaction
 * opens with transaction-local `statement_timeout` + `lock_timeout` (a
 * server-side deadline that fires even if a cancellation signal is lost), the
 * claim / processed / failed marks are threaded with the worker shutdown signal
 * for prompt REAL `PendingQuery.cancel()`, and DEFERRED constraint / trigger
 * work is drained via `SET CONSTRAINTS ALL IMMEDIATE` inside that bounded region
 * (a bare COMMIT's deferred work is NOT covered by `statement_timeout` on PG17).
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
import { claimOutboxBatch, markOutboxProcessed, markOutboxFailed } from "./analytics-outbox-store.js";
import { checkAnalyticsSourceRow } from "./analytics-source-contract.js";
import {
  SourceQueryAbortedError,
  runCancellableSourceQuery,
  clampSourceStatementTimeoutMs,
  clampSourceLockTimeoutMs,
} from "./source-query.js";

export interface RelayDrainResult {
  claimed: number;
  published: number;
  alreadyPresent: number;
  failed: number;
  /** Rows rejected by the Analytics source-authority fence (never handed to the backbone). */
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
  /**
   * Worker shutdown signal — propagated into every in-flight publish AND into
   * the source claim / mark queries (real `PendingQuery.cancel()` on abort).
   */
  signal?: AbortSignal;
  /**
   * Bounded per-publish timeout in ms. Worker SAFETY, not a business threshold:
   * a publish exceeding it is really cancelled and the row left retryable.
   * Default 15000; clamped to [1000, 120000].
   */
  publishTimeoutMs?: number;
  /**
   * Transaction-local `statement_timeout` for the SOURCE transaction (worker
   * SAFETY, NOT a business threshold). Bounds the claim / marks / deferred-work
   * drain. Default 5000; clamped to [500, 60000].
   */
  sourceStatementTimeoutMs?: number;
  /**
   * Transaction-local `lock_timeout` for the SOURCE transaction (worker SAFETY).
   * Default 2000; clamped to [250, 30000].
   */
  sourceLockTimeoutMs?: number;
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
 * Drain ONE bounded batch inside one Analytics transaction. The claim
 * transaction stays open across publish + mark so a concurrent relay cannot
 * re-claim the same rows; a row is marked processed ONLY after
 * `backbone.publish` resolves.
 *
 * SOURCE-transaction boundedness (FINDING-M93-02): the tx opens with
 * transaction-local `statement_timeout` + `lock_timeout`; the claim / marks are
 * threaded with the worker shutdown signal (real `PendingQuery.cancel()`); a
 * final `SET CONSTRAINTS ALL IMMEDIATE` drains any DEFERRED work inside that
 * bounded region. No supported source operation can block forever while the
 * `FOR UPDATE SKIP LOCKED` row locks are held.
 *
 *  - source-authority rejection  → `markOutboxFailed` (attempt++, processed_at NULL), no publish, continue;
 *  - ordinary publish error      → `markOutboxFailed` (attempt++, processed_at NULL), retryable, continue;
 *  - publish TIMEOUT             → `markOutboxFailed` (attempt++, processed_at NULL), then CUT
 *    the batch (FINDING-M93-01): the transport hang exceeded the worker-safety bound,
 *    so commit now and release every remaining claimed row lock (retryable next pass);
 *  - worker shutdown (mid-publish OR mid-source-query OR pre-commit) → the whole
 *    source transaction rolls back, every claimed row lock releases, nothing is
 *    half-committed; a resolved `{ aborted: true }` result (at-least-once
 *    recovers any published-but-unmarked row next pass via `ALREADY_PRESENT`);
 *  - source `statement_timeout` / `lock_timeout` with NO worker abort → the
 *    query fails, the transaction rolls back, `relayDrainOnce` rejects.
 */
export async function relayDrainOnce(
  analyticsSql: postgres.Sql,
  backbone: EventBackbone,
  options: RelayDrainOptions = {},
): Promise<RelayDrainResult> {
  const workerSignal = options.signal;
  const publishTimeoutMs = clampPublishTimeoutMs(options.publishTimeoutMs);
  const sourceStatementTimeoutMs = clampSourceStatementTimeoutMs(options.sourceStatementTimeoutMs);
  const sourceLockTimeoutMs = clampSourceLockTimeoutMs(options.sourceLockTimeoutMs);

  try {
    const result = await analyticsSql.begin(async (tx) => {
      // FINDING-M93-02 — transaction-local server-side deadlines FIRST, so the
      // claim, every mark, the `SET CONSTRAINTS` drain and the deferred work it
      // triggers are all bounded even if a cancellation signal is lost. Local
      // (`set_config(..., true)`) — never a global `SET` / `ALTER`.
      await tx`
        SELECT set_config('statement_timeout', ${String(sourceStatementTimeoutMs)}, true),
               set_config('lock_timeout', ${String(sourceLockTimeoutMs)}, true)
      `;

      const rows = await claimOutboxBatch(tx, options.batchSize, workerSignal);
      if (rows.length === 0) return EMPTY();

      const out = EMPTY();
      out.claimed = rows.length;

      for (const row of rows) {
        if (workerSignal?.aborted) {
          out.aborted = true;
          break;
        }

        // R4 — Analytics source-authority fence (runs BEFORE the generic backbone).
        const check = checkAnalyticsSourceRow(row);
        if (!check.ok) {
          await markOutboxFailed(tx, row.eventId, `source-authority: ${check.reason}`, workerSignal);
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
            // shutdown: leave this row pristine (never marked); the whole source
            // tx rolls back below (R15) so every claimed lock releases at once.
            out.aborted = true;
            break;
          }
          // Timeout ownership: a publish is "timed out" ONLY when the relay's own
          // per-publish controller fired (checked above: a worker shutdown already
          // `break`s). It is NOT inferred from the error class — a fast ordinary
          // `PublishAbortedError` keeps the per-row continue behaviour.
          const timedOut = timeoutCtl.signal.aborted;
          // The relay OWNS the bounded timeout — record a clear reason for it, not
          // whatever the (already-cancelled) transport happened to throw. R7 — the
          // failure accounting is threaded with the WORKER signal, never the
          // (already-fired) publish-timeout signal, so a healthy Analytics DB still
          // persists it under the source `statement_timeout`.
          await markOutboxFailed(
            tx,
            row.eventId,
            timedOut ? new PublishTimeoutError(publishTimeoutMs) : publishError,
            workerSignal,
          );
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
            // Without this, N sequential hung publishes would hold the Analytics
            // transaction (and its row locks) open for ~N × publishTimeoutMs.
            break;
          }
          continue;
        }

        // publish succeeded (or was a safe identical duplicate) → mark processed.
        await markOutboxProcessed(tx, row.eventId, undefined, workerSignal);
        if (published!.outcome === "ALREADY_PRESENT") out.alreadyPresent += 1;
        else out.published += 1;
      }

      // R15 — a worker shutdown that landed after the last source statement but
      // before the transaction callback returns must NOT ride out into a
      // successful commit; roll the whole source tx back. Only the WORKER signal
      // governs this — a fired publish-timeout signal never rolls the source tx
      // back (its failure accounting is already certified above).
      if (workerSignal?.aborted) {
        throw new SourceQueryAbortedError("worker shutdown before source transaction commit");
      }

      // R3 / R14 — `statement_timeout` does NOT reach DEFERRED constraint /
      // trigger work that runs during the bare COMMIT (verified on PG17). Drain
      // it HERE, inside the bounded + cancellable region; the COMMIT postgres.js
      // then issues has only the WAL flush left. A no-op when nothing is
      // deferred (`domain_outbox` has no deferred constraints / triggers).
      await runCancellableSourceQuery(tx`SET CONSTRAINTS ALL IMMEDIATE`, workerSignal);

      return out;
    });

    return result as RelayDrainResult;
  } catch (err) {
    // FINDING-M93-02 R6 / R15 — a worker shutdown cancelled an in-flight source
    // query (or landed right before commit): postgres.js has already rolled the
    // source transaction back, every claimed row lock is released and nothing is
    // half-committed. Surface it like a shutdown mid-publish — a resolved,
    // aborted result. A source statement / lock timeout with NO worker abort
    // (R8 / R9 / R12) — or any other error — propagates (tx already rolled back).
    if (workerSignal?.aborted && err instanceof SourceQueryAbortedError) {
      return { ...EMPTY(), aborted: true };
    }
    throw err;
  }
}
