/**
 * @fileoverview Runtime configuration of the Read API & Operational Projections
 * capability (W4-B). Two connections, both ZERO-FALLBACK:
 *
 *   READ_API_DATABASE_URL        the capability's OWN durable L4 operational read
 *                                store (a distinct logical PostgreSQL database)
 *   EVENT_BACKBONE_DATABASE_URL  the accepted Node event-backbone TRANSPORT DB
 *                                (consumption of transported events — NOT a
 *                                foreign-domain business database)
 *
 * Never a fallback to another service's database (`DATABASE_URL`,
 * `PROGRESS_DATABASE_URL`, `ANALYTICS_DATABASE_URL`, …): there is no Progress DB,
 * Spring DB or analytics DB access anywhere in this package.
 */

export type EnvRecord = Record<string, string | undefined>;

/** A normalized `host:port/database` identity, or the raw string when the URL cannot be parsed. */
function logicalDatabase(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.toLowerCase()}:${u.port || "5432"}${u.pathname}`;
  } catch {
    return url.trim();
  }
}

/** The Read API's own L4 database URL — ZERO fallback. Throws (fail closed) when absent. */
export function resolveReadApiDatabaseUrl(env: EnvRecord = process.env): string {
  const url = env.READ_API_DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "resolveReadApiDatabaseUrl: READ_API_DATABASE_URL is required and has NO fallback " +
        "(never DATABASE_URL / PROGRESS_DATABASE_URL / ANALYTICS_DATABASE_URL / EVENT_BACKBONE_DATABASE_URL).",
    );
  }
  return url;
}

/** The distinct event-backbone transport DB URL — ZERO fallback. Throws (fail closed) when absent. */
export function resolveEventBackboneDatabaseUrl(env: EnvRecord = process.env): string {
  const url = env.EVENT_BACKBONE_DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "resolveEventBackboneDatabaseUrl: EVENT_BACKBONE_DATABASE_URL is required to consume the event backbone and has NO fallback " +
        "(never READ_API_DATABASE_URL / PROGRESS_DATABASE_URL / DATABASE_URL).",
    );
  }
  return url;
}

export interface ReadApiRuntimeConfig {
  readonly readApiDatabaseUrl: string;
  readonly eventBackboneDatabaseUrl: string;
}

/**
 * Resolve both connections and enforce that the L4 store is a DISTINCT logical
 * database from the backbone transport DB and from every other configured
 * `*_DATABASE_URL` (the L4 store has its own placement, PLATFORM_ARCHITECTURE §S25).
 */
export function resolveReadApiConfig(env: EnvRecord = process.env): ReadApiRuntimeConfig {
  const readApiDatabaseUrl = resolveReadApiDatabaseUrl(env);
  const eventBackboneDatabaseUrl = resolveEventBackboneDatabaseUrl(env);
  const own = logicalDatabase(readApiDatabaseUrl);

  if (own === logicalDatabase(eventBackboneDatabaseUrl)) {
    throw new Error(
      `resolveReadApiConfig: READ_API_DATABASE_URL must be a DISTINCT logical database from the event backbone (both resolve to "${own}").`,
    );
  }
  for (const [name, value] of Object.entries(env)) {
    if (!value || !name.endsWith("DATABASE_URL")) continue;
    if (name === "READ_API_DATABASE_URL" || name === "TEST_READ_API_DATABASE_URL" || name === "EVENT_BACKBONE_DATABASE_URL") continue;
    if (logicalDatabase(value) === own) {
      throw new Error(`resolveReadApiConfig: READ_API_DATABASE_URL must not resolve to the same logical database as ${name}.`);
    }
  }
  return { readApiDatabaseUrl, eventBackboneDatabaseUrl };
}
