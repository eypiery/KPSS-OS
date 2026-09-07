/**
 * @fileoverview Config for the M9.3 relay + event backbone (MIGRATION_ROADMAP
 * §M9.3 Phase 15). The backbone URL has ZERO fallback: it is NEVER derived from
 * `PROGRESS_DATABASE_URL` / `TEST_PROGRESS_DATABASE_URL` / `DATABASE_URL` / any
 * Core URL. The ordinary Progress HTTP API does not need it; the relay / backbone
 * worker fails closed without it.
 */

export interface RelayRuntimeConfig {
  /** The distinct logical DB that stores transport messages. */
  eventBackboneDatabaseUrl: string;
  /** The Progress logical DB that owns the source `domain_outbox`. */
  progressDatabaseUrl: string;
}

function databaseName(url: string): string {
  try {
    return new URL(url).pathname.replace(/^\//, "").toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Resolve the relay config or throw. `progressUrl` is passed in (the relay
 * worker already has the Progress client); the backbone URL comes ONLY from
 * `EVENT_BACKBONE_DATABASE_URL`.
 */
export function resolveRelayConfig(
  progressUrl: string | undefined,
  env: Record<string, string | undefined> = process.env,
): RelayRuntimeConfig {
  const backboneUrl = env.EVENT_BACKBONE_DATABASE_URL?.trim();
  if (!backboneUrl) {
    throw new Error(
      "resolveRelayConfig: EVENT_BACKBONE_DATABASE_URL is required for the M9.3 relay / event backbone and has NO fallback " +
        "(never PROGRESS_DATABASE_URL / TEST_PROGRESS_DATABASE_URL / DATABASE_URL).",
    );
  }
  const progress = progressUrl?.trim();
  if (!progress) {
    throw new Error("resolveRelayConfig: a Progress database URL is required to run the relay.");
  }

  const backboneDb = databaseName(backboneUrl);
  const progressDb = databaseName(progress);
  if (backboneDb && progressDb && backboneDb === progressDb) {
    throw new Error(
      `resolveRelayConfig: EVENT_BACKBONE_DATABASE_URL must be a DISTINCT logical database from the Progress DB (both resolve to "${backboneDb}").`,
    );
  }

  return { eventBackboneDatabaseUrl: backboneUrl, progressDatabaseUrl: progress };
}
