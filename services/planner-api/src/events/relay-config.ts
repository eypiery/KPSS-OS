/**
 * @fileoverview W4-L Planner mirror of Progress `events/relay-config.ts` — Config for the M9.3 relay + event backbone (MIGRATION_ROADMAP
 * §M9.3 Phase 15). The backbone URL has ZERO fallback: it is NEVER derived from
 * `PLANNER_DATABASE_URL` / `TEST_PLANNER_DATABASE_URL` / `DATABASE_URL` / any
 * Core URL. The ordinary Planner HTTP API does not need it; the relay / backbone
 * worker fails closed without it.
 */

import { clampSourceStatementTimeoutMs, clampSourceLockTimeoutMs } from "./source-query.js";

export interface RelayRuntimeConfig {
  /** The distinct logical DB that stores transport messages. */
  eventBackboneDatabaseUrl: string;
  /** The Planner logical DB that owns the source `domain_outbox`. */
  plannerDatabaseUrl: string;
}

export interface RelaySourceSqlSafety {
  /** Transaction-local `statement_timeout` (ms) for the relay source transaction. */
  sourceStatementTimeoutMs: number;
  /** Transaction-local `lock_timeout` (ms) for the relay source transaction. */
  sourceLockTimeoutMs: number;
}

function parseFiniteMs(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Resolve the relay's SOURCE-SQL worker-safety limits (FINDING-M93-02) from env.
 * These are WORKER SAFETY bounds, NOT business SLAs — there is NO fallback to a
 * business threshold. Absent / NaN / Infinity / non-positive → the clamped
 * finite default. Both returned values are always finite.
 *
 *   RELAY_SOURCE_STATEMENT_TIMEOUT_MS   default 5000, clamped [500, 60000]
 *   RELAY_SOURCE_LOCK_TIMEOUT_MS        default 2000, clamped [250, 30000]
 */
export function resolveSourceSqlSafety(
  env: Record<string, string | undefined> = process.env,
): RelaySourceSqlSafety {
  return {
    sourceStatementTimeoutMs: clampSourceStatementTimeoutMs(parseFiniteMs(env.RELAY_SOURCE_STATEMENT_TIMEOUT_MS)),
    sourceLockTimeoutMs: clampSourceLockTimeoutMs(parseFiniteMs(env.RELAY_SOURCE_LOCK_TIMEOUT_MS)),
  };
}

function databaseName(url: string): string {
  try {
    return new URL(url).pathname.replace(/^\//, "").toLowerCase();
  } catch {
    return "";
  }
}

/**
 * The distinct event-backbone DB URL — ZERO fallback. Throws (fail closed) if
 * `EVENT_BACKBONE_DATABASE_URL` is absent. Used by the Planner relay worker.
 */
export function resolveBackboneUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.EVENT_BACKBONE_DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "resolveBackboneUrl: EVENT_BACKBONE_DATABASE_URL is required for the M9.3 event backbone and has NO fallback " +
        "(never PLANNER_DATABASE_URL / TEST_PLANNER_DATABASE_URL / DATABASE_URL).",
    );
  }
  return url;
}

/**
 * Resolve the relay config or throw. `plannerUrl` is passed in (the relay
 * worker already has the Planner client); the backbone URL comes ONLY from
 * `EVENT_BACKBONE_DATABASE_URL`.
 */
export function resolveRelayConfig(
  plannerUrl: string | undefined,
  env: Record<string, string | undefined> = process.env,
): RelayRuntimeConfig {
  const backboneUrl = resolveBackboneUrl(env);
  const planner = plannerUrl?.trim();
  if (!planner) {
    throw new Error("resolveRelayConfig: a Planner database URL is required to run the relay.");
  }

  const backboneDb = databaseName(backboneUrl);
  const plannerDb = databaseName(planner);
  if (backboneDb && plannerDb && backboneDb === plannerDb) {
    throw new Error(
      `resolveRelayConfig: EVENT_BACKBONE_DATABASE_URL must be a DISTINCT logical database from the Planner DB (both resolve to "${backboneDb}").`,
    );
  }

  return { eventBackboneDatabaseUrl: backboneUrl, plannerDatabaseUrl: planner };
}
