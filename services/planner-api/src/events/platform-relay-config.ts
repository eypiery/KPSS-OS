/**
 * @fileoverview W8-T — the ONLY configuration reader of the planner-api → `platform_event_backbone` relay
 * (WAVE8_EXECUTION_BRIEF §2 T5, §4 W8-T; mirrors W7-T `services/progress-api/src/events/platform-relay-config.ts`).
 * Off by default.
 *
 * Exactly two environment variables, read nowhere else in planner-api (the `platform-event-backbone`
 * `dbConnectionOwnership` allowance names this exact file, and check 2 of `check-core-runtime-boundaries.ts` carves the
 * backbone URL out of this file's forbidden list only):
 *
 *   PLANNER_PLATFORM_RELAY_ENABLED         unset / "" / "false" → disabled (the default); "true" → enabled; any other
 *                                          value is refused (a typo never silently enables or disables the relay)
 *   PLATFORM_EVENT_BACKBONE_DATABASE_URL   the platform event backbone database (`kpss_platform_backbone`, the table
 *                                          the Spring foundation provisions). Read only when the relay is enabled.
 *
 * Disabled → nothing else is read or validated and no connection is ever opened (§3.6 rollback). Enabled → the URL is
 * required, must be a postgres(ql) URL and must name a database distinct from the Planner database and from the Node
 * event backbone (`EVENT_BACKBONE_DATABASE_URL`). Error messages name the variable, never its value.
 */

export type PlatformRelayConfigVariable = "PLANNER_PLATFORM_RELAY_ENABLED" | "PLATFORM_EVENT_BACKBONE_DATABASE_URL";

export class PlatformRelayConfigError extends Error {
  constructor(
    readonly variable: PlatformRelayConfigVariable,
    readonly reason: "MISSING" | "MALFORMED",
    detail: string,
  ) {
    super(`${variable} ${reason === "MISSING" ? "is not set" : `is malformed: ${detail}`}`);
    this.name = "PlatformRelayConfigError";
  }
}

/** The raw inputs. Production reads them with {@link readPlatformRelayEnv}; tests pass them explicitly. */
export interface PlatformRelayEnv {
  readonly enabled: string | undefined;
  readonly platformBackboneDatabaseUrl: string | undefined;
}

export type PlatformRelayConfig =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      /** postgres:// or postgresql:// URL of the platform event backbone (never logged). */
      readonly platformBackboneDatabaseUrl: string;
    };

/** The two variables, read directly from `process.env` (visible to both governance checks). */
export function readPlatformRelayEnv(): PlatformRelayEnv {
  return {
    enabled: process.env.PLANNER_PLATFORM_RELAY_ENABLED,
    platformBackboneDatabaseUrl: process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL,
  };
}

function databaseName(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, "")).toLowerCase();
  } catch {
    return "";
  }
}

/** Parses the enable flag. Only the exact lowercase "true" enables; unset, "" and "false" disable; anything else throws. */
export function isPlatformRelayEnabled(raw: string | undefined): boolean {
  const value = raw?.trim();
  if (value === undefined || value === "" || value === "false") return false;
  if (value === "true") return true;
  throw new PlatformRelayConfigError("PLANNER_PLATFORM_RELAY_ENABLED", "MALFORMED", 'expected "true" or "false"');
}

/**
 * Resolves the relay config (throws {@link PlatformRelayConfigError}). `plannerDatabaseUrl` and
 * `nodeBackboneDatabaseUrl` are the URLs the relay worker already holds; they are compared by database name only.
 */
export function resolvePlatformRelayConfig(
  plannerDatabaseUrl: string | undefined,
  nodeBackboneDatabaseUrl: string | undefined,
  env: PlatformRelayEnv = readPlatformRelayEnv(),
): PlatformRelayConfig {
  if (!isPlatformRelayEnabled(env.enabled)) return Object.freeze({ enabled: false as const });

  const raw = env.platformBackboneDatabaseUrl?.trim();
  if (!raw) throw new PlatformRelayConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MISSING", "");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PlatformRelayConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MALFORMED", "not a URL");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new PlatformRelayConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MALFORMED", "scheme must be postgres(ql)");
  }
  const platformDb = databaseName(raw);
  if (!platformDb) {
    throw new PlatformRelayConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MALFORMED", "no database name");
  }
  for (const [other, label] of [
    [plannerDatabaseUrl, "the Planner database"],
    [nodeBackboneDatabaseUrl, "the Node event backbone database"],
  ] as const) {
    if (other && databaseName(other) === platformDb) {
      throw new PlatformRelayConfigError(
        "PLATFORM_EVENT_BACKBONE_DATABASE_URL",
        "MALFORMED",
        `must name a database distinct from ${label}`,
      );
    }
  }
  return Object.freeze({ enabled: true as const, platformBackboneDatabaseUrl: raw });
}
