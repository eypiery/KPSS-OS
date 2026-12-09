/**
 * @fileoverview W11-R — the ONLY configuration reader of the Notifications `platform_event_backbone` consumer
 * (WAVE11_EXECUTION_BRIEF §4 W11-R, §3.6, D-W11-2, D-W11-15). Off by default. Shape copied from W7-T's
 * `services/progress-api/src/events/platform-relay-config.ts` (D-W11-10).
 *
 * Exactly two environment variables, read nowhere else in notifications-api (the `platform-event-backbone`
 * `dbConnectionOwnership` allowance names this exact file; it lands in the same working-tree change as that widening):
 *
 *   NOTIFICATIONS_CONSUMER_ENABLED         unset / "" / "0" / "false" → disabled (the default); "1" / "true" → enabled;
 *                                          any other value is refused (a typo never silently enables or disables it)
 *   PLATFORM_EVENT_BACKBONE_DATABASE_URL   the platform event backbone database (the table the Spring foundation
 *                                          provisions). Read only when the consumer is enabled.
 *
 * Disabled → nothing else is read or validated and no connection is ever opened (§3.6 rollback). Enabled → the URL is
 * required, must be a postgres(ql) URL and must name a database distinct from the Notifications database. Error
 * messages name the variable, never its value.
 */

export type NotificationsConsumerConfigVariable = "NOTIFICATIONS_CONSUMER_ENABLED" | "PLATFORM_EVENT_BACKBONE_DATABASE_URL";

export class NotificationsConsumerConfigError extends Error {
  constructor(
    readonly variable: NotificationsConsumerConfigVariable,
    readonly reason: "MISSING" | "MALFORMED",
    detail: string,
  ) {
    super(`${variable} ${reason === "MISSING" ? "is not set" : `is malformed: ${detail}`}`);
    this.name = "NotificationsConsumerConfigError";
  }
}

/** The raw inputs. Production reads them with {@link readNotificationsConsumerEnv}; tests pass them explicitly. */
export interface NotificationsConsumerEnv {
  readonly enabled: string | undefined;
  readonly platformBackboneDatabaseUrl: string | undefined;
}

export type NotificationsConsumerConfig =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      /** postgres:// or postgresql:// URL of the platform event backbone (never logged). */
      readonly platformBackboneDatabaseUrl: string;
    };

/** The two variables, read directly from `process.env` (visible to both governance checks). */
export function readNotificationsConsumerEnv(): NotificationsConsumerEnv {
  return {
    enabled: process.env.NOTIFICATIONS_CONSUMER_ENABLED,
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

/** Parses the enable flag: "1"/"true" enable; unset, "", "0" and "false" disable; anything else throws. */
export function isNotificationsConsumerEnabled(raw: string | undefined): boolean {
  const value = raw?.trim();
  if (value === undefined || value === "" || value === "0" || value === "false") return false;
  if (value === "1" || value === "true") return true;
  throw new NotificationsConsumerConfigError("NOTIFICATIONS_CONSUMER_ENABLED", "MALFORMED", 'expected "1" or "0"');
}

/**
 * Resolves the consumer config (throws {@link NotificationsConsumerConfigError}). `notificationsDatabaseUrl` is the URL
 * the consumer worker already holds; it is compared by database name only.
 */
export function resolveNotificationsConsumerConfig(
  notificationsDatabaseUrl: string | undefined,
  env: NotificationsConsumerEnv = readNotificationsConsumerEnv(),
): NotificationsConsumerConfig {
  if (!isNotificationsConsumerEnabled(env.enabled)) return Object.freeze({ enabled: false as const });

  const raw = env.platformBackboneDatabaseUrl?.trim();
  if (!raw) throw new NotificationsConsumerConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MISSING", "");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new NotificationsConsumerConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MALFORMED", "not a URL");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new NotificationsConsumerConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MALFORMED", "scheme must be postgres(ql)");
  }
  const platformDb = databaseName(raw);
  if (!platformDb) {
    throw new NotificationsConsumerConfigError("PLATFORM_EVENT_BACKBONE_DATABASE_URL", "MALFORMED", "no database name");
  }
  if (notificationsDatabaseUrl && databaseName(notificationsDatabaseUrl) === platformDb) {
    throw new NotificationsConsumerConfigError(
      "PLATFORM_EVENT_BACKBONE_DATABASE_URL",
      "MALFORMED",
      "must name a database distinct from the Notifications database",
    );
  }
  return Object.freeze({ enabled: true as const, platformBackboneDatabaseUrl: raw });
}
