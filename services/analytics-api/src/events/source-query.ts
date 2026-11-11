/**
 * @fileoverview W4-N Analytics mirror of Progress `events/source-query.ts` — Source-side (Analytics DB) query safety for the M9.3 relay
 * (MIGRATION_ROADMAP §M9.3 / FINDING-M93-02). While `relayDrainOnce` holds
 * `FOR UPDATE SKIP LOCKED` row locks, EVERY blocking source operation — the
 * claim, the processed / failed marks, and any DEFERRED work drained before
 * COMMIT — must have a finite mechanical bound and be interruptible by a
 * worker shutdown.
 *
 * TWO complementary protections (never rely on one alone):
 *   1. transaction-local `statement_timeout` + `lock_timeout` — a server-side
 *      deadline that fires even if the application cancellation signal is lost;
 *   2. {@link runCancellableSourceQuery} — a REAL `postgres.js`
 *      `PendingQuery.cancel()` (backend `CancelRequest`, SQLSTATE `57014`) so a
 *      worker shutdown interrupts an in-flight source statement promptly.
 *
 * This mirrors `PostgresEventBackbone.runCancellable` for the source side. It is
 * NOT a cosmetic `Promise.race` — the backend statement is genuinely cancelled.
 */

import type postgres from "postgres";

/** Worker-safety bounds for the relay's SOURCE (Analytics) transaction. NOT business thresholds. */
export const RELAY_SOURCE_SQL = {
  /** Per-statement deadline for the claim / mark / `SET CONSTRAINTS` inside the source tx. */
  STATEMENT_TIMEOUT: { DEFAULT_MS: 5_000, MIN_MS: 500, MAX_MS: 60_000 },
  /** Max time a source statement may wait on a PostgreSQL lock before failing. */
  LOCK_TIMEOUT: { DEFAULT_MS: 2_000, MIN_MS: 250, MAX_MS: 30_000 },
} as const;

function clamp(ms: number | undefined, bound: { DEFAULT_MS: number; MIN_MS: number; MAX_MS: number }): number {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return bound.DEFAULT_MS;
  return Math.min(bound.MAX_MS, Math.max(bound.MIN_MS, Math.trunc(ms)));
}

/** Finite, clamped source `statement_timeout` (ms). NaN / Infinity / ≤0 → default. */
export function clampSourceStatementTimeoutMs(ms: number | undefined): number {
  return clamp(ms, RELAY_SOURCE_SQL.STATEMENT_TIMEOUT);
}

/** Finite, clamped source `lock_timeout` (ms). NaN / Infinity / ≤0 → default. */
export function clampSourceLockTimeoutMs(ms: number | undefined): number {
  return clamp(ms, RELAY_SOURCE_SQL.LOCK_TIMEOUT);
}

/** A source (Analytics) query cancelled because the worker shutdown signal fired. */
export class SourceQueryAbortedError extends Error {
  readonly code = "SOURCE_QUERY_ABORTED" as const;
  constructor(message = "source query aborted") {
    super(message);
    this.name = "SourceQueryAbortedError";
  }
}

/**
 * Await a `postgres.js` source query, cancelling the REAL backend statement if
 * `signal` aborts. `PendingQuery.cancel()` sends a `CancelRequest` for this
 * query's backend PID, so a statement blocked on a lock / `pg_sleep` (incl.
 * inside a trigger) is genuinely interrupted (SQLSTATE `57014`) rather than
 * abandoned server-side.
 *
 * `signal` is the WORKER shutdown signal only — NEVER a per-publish timeout
 * signal (FINDING-M93-02 R7): when a publish times out we still want to persist
 * that row's failure accounting under the source `statement_timeout`.
 */
export async function runCancellableSourceQuery<T>(
  query: postgres.PendingQuery<postgres.Row[]>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return (await query) as unknown as T;
  if (signal.aborted) {
    try {
      query.cancel();
    } catch {
      /* the query may not have reached the backend yet */
    }
    throw new SourceQueryAbortedError("source query aborted before it started");
  }
  const onAbort = () => {
    try {
      query.cancel();
    } catch {
      /* ignore — nothing to cancel yet */
    }
  };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    return (await query) as unknown as T;
  } catch (err) {
    if (signal.aborted) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new SourceQueryAbortedError(`source query cancelled mid-flight: ${reason}`);
    }
    throw err;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}
