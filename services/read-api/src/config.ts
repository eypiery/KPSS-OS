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
 *
 * W4-D adds the OUTBOUND source-client settings for the Spring platform's Preparation
 * owner (also ZERO-FALLBACK, server-only, no default value of any kind):
 *
 *   KPSS_PLATFORM_API_BASE_URL     where the platform's internal API lives
 *   KPSS_PLATFORM_SERVICE_SECRET   the Stage-1 PAIR credential of caller `read-api` for THAT
 *                                  destination only (never the platform's Stage-0 universal
 *                                  secret, never another owner's credential)
 *   READ_API_SOURCE_TIMEOUT_MS     per-attempt deadline
 *   READ_API_SOURCE_MAX_ATTEMPTS   total attempts per call, including the first
 *
 * They are read ONLY through the resolvers below, so a service that does not call an owner
 * never needs them.
 *
 * W4-F adds the Progress destination (same ZERO-FALLBACK rules; timeout and attempts are SHARED):
 *
 *   PROGRESS_API_BASE_URL              where the Progress API lives (the repository's established name for it)
 *   READ_API_PROGRESS_SERVICE_SECRET   the Stage-1 PAIR credential of caller `read-api` for Progress ONLY. It is
 *                                      deliberately NOT named `PROGRESS_SERVICE_SECRET`: that name means Progress's OWN
 *                                      Stage-0 universal secret in Progress's process, and must never be conflated with
 *                                      a credential this capability holds. The two destination credentials must differ.
 *
 * W4-L adds the Planner destination (same ZERO-FALLBACK rules; timeout and attempts are SHARED):
 *
 *   PLANNER_API_BASE_URL               where the Planner API lives
 *   READ_API_PLANNER_SERVICE_SECRET    the Stage-1 PAIR credential of caller `read-api` for Planner ONLY (never Planner's own
 *                                      Stage-0 secret). Every configured destination credential must differ from every other.
 *
 * W4-M adds the Exams (Assessment) destination (same ZERO-FALLBACK rules; timeout and attempts are SHARED):
 *
 *   EXAMS_API_BASE_URL                 where the Exams API lives
 *   READ_API_EXAMS_SERVICE_SECRET      the Stage-1 PAIR credential of caller `read-api` for Exams ONLY (never Exams' own
 *                                      Stage-0 secret). Every configured destination credential must differ from every other.
 *
 * W4-N adds the Analytics destination (same ZERO-FALLBACK rules; timeout and attempts are SHARED). The W4-N Progress
 * review-item snapshot is a second route of the SAME Progress destination, so it reuses `PROGRESS_API_BASE_URL` /
 * `READ_API_PROGRESS_SERVICE_SECRET` (one destination, one pair credential) and adds no variable:
 *
 *   ANALYTICS_API_BASE_URL             where the Analytics API lives
 *   READ_API_ANALYTICS_SERVICE_SECRET  the Stage-1 PAIR credential of caller `read-api` for Analytics ONLY (never Analytics'
 *                                      own Stage-0 secret). Every configured destination credential must differ from every other.
 *
 * W4-O adds the INBOUND read server (its own process, `npm run serve`; same ZERO-FALLBACK rules, read only through the
 * resolvers below, so the projection worker never needs them):
 *
 *   READ_API_PORT                        the port the read server listens on
 *   READ_API_SERVICE_AUTH_CALLERS_JSON   the Stage-1 caller registry of the read server (caller `core`, the BFF); no
 *                                        Stage-0 legacy secret mode exists for it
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

// ---------------------------------------------------------------------------------------------------------
// W4-D — outbound SOURCE client configuration (the platform's Preparation owner)
// ---------------------------------------------------------------------------------------------------------

/**
 * Fail-closed sanity rails on a CONFIGURED value. They are not defaults and not recommendations: a timer cannot exceed
 * the runtime's own limit, and an attempt count so large it is effectively unbounded would make "bounded retry" a fiction.
 */
const MAX_TIMEOUT_MS = 2_147_483_647;
export const MAX_SOURCE_ATTEMPTS_CEILING = 10;

export interface PlatformSourceConfig {
  readonly baseUrl: string;
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
}

/** A trimmed, non-empty value of exactly this variable — never a fallback to another one. Messages never echo a value. */
function requiredSetting(env: EnvRecord, resolver: string, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`${resolver}: ${name} is required (zero fallback: no default and no other variable is consulted).`);
  }
  return value;
}

function positiveIntegerSetting(env: EnvRecord, resolver: string, name: string, max: number): number {
  const raw = requiredSetting(env, resolver, name);
  const value = /^[1-9]\d*$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(value) || value > max) {
    throw new Error(`${resolver}: ${name} must be a positive integer no greater than ${max}.`);
  }
  return value;
}

/** An owner base URL: an http(s) URL with no embedded credentials, query or fragment. A base path prefix is kept. */
function requiredBaseUrl(env: EnvRecord, resolver: string, name: string): string {
  const raw = requiredSetting(env, resolver, name);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${resolver}: ${name} is not a valid URL.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${resolver}: ${name} must be an http(s) URL.`);
  }
  if (url.username || url.password) {
    throw new Error(`${resolver}: ${name} must not embed credentials.`);
  }
  if (url.search || url.hash) {
    throw new Error(`${resolver}: ${name} must not carry a query or a fragment.`);
  }
  return raw;
}

const PLATFORM_CREDENTIAL_ENV = "KPSS_PLATFORM_SERVICE_SECRET";
const PROGRESS_CREDENTIAL_ENV = "READ_API_PROGRESS_SERVICE_SECRET";
const PLANNER_CREDENTIAL_ENV = "READ_API_PLANNER_SERVICE_SECRET";
const EXAMS_CREDENTIAL_ENV = "READ_API_EXAMS_SERVICE_SECRET";
const ANALYTICS_CREDENTIAL_ENV = "READ_API_ANALYTICS_SERVICE_SECRET";

/** Every destination credential this capability holds, in a fixed order (one distinct pair credential per destination). */
const DESTINATION_CREDENTIAL_ENVS = [
  PLATFORM_CREDENTIAL_ENV,
  PROGRESS_CREDENTIAL_ENV,
  PLANNER_CREDENTIAL_ENV,
  EXAMS_CREDENTIAL_ENV,
  ANALYTICS_CREDENTIAL_ENV,
] as const;

/**
 * M9.5 — one DISTINCT pair credential per destination. When two destination credentials are configured they must differ
 * (after the same trimming): one secret that opens two owners is exactly what Stage 1 removes. Checked from EVERY credential
 * resolver so none can be configured equal to another; the message names the variables, never a value.
 */
function assertDistinctDestinationCredentials(env: EnvRecord, resolver: string): void {
  for (let i = 0; i < DESTINATION_CREDENTIAL_ENVS.length; i += 1) {
    for (let j = i + 1; j < DESTINATION_CREDENTIAL_ENVS.length; j += 1) {
      const first = env[DESTINATION_CREDENTIAL_ENVS[i]]?.trim();
      const second = env[DESTINATION_CREDENTIAL_ENVS[j]]?.trim();
      if (first && second && first === second) {
        throw new Error(
          `${resolver}: ${DESTINATION_CREDENTIAL_ENVS[j]} and ${DESTINATION_CREDENTIAL_ENVS[i]} must be different credentials (one distinct pair credential per destination).`,
        );
      }
    }
  }
}

/** The platform API base URL. */
export function resolvePlatformApiBaseUrl(env: EnvRecord = process.env): string {
  return requiredBaseUrl(env, "resolvePlatformApiBaseUrl", "KPSS_PLATFORM_API_BASE_URL");
}

/** The Stage-1 pair credential of caller `read-api` for the platform destination only. */
export function resolvePlatformServiceSecret(env: EnvRecord = process.env): string {
  const secret = requiredSetting(env, "resolvePlatformServiceSecret", PLATFORM_CREDENTIAL_ENV);
  assertDistinctDestinationCredentials(env, "resolvePlatformServiceSecret");
  return secret;
}

export function resolveSourceTimeoutMs(env: EnvRecord = process.env): number {
  return positiveIntegerSetting(env, "resolveSourceTimeoutMs", "READ_API_SOURCE_TIMEOUT_MS", MAX_TIMEOUT_MS);
}

export function resolveSourceMaxAttempts(env: EnvRecord = process.env): number {
  return positiveIntegerSetting(env, "resolveSourceMaxAttempts", "READ_API_SOURCE_MAX_ATTEMPTS", MAX_SOURCE_ATTEMPTS_CEILING);
}

/** Everything the platform (Preparation) source client needs; any missing or invalid setting fails closed. */
export function resolvePlatformSourceConfig(env: EnvRecord = process.env): PlatformSourceConfig {
  return {
    baseUrl: resolvePlatformApiBaseUrl(env),
    credential: resolvePlatformServiceSecret(env),
    timeoutMs: resolveSourceTimeoutMs(env),
    maxAttempts: resolveSourceMaxAttempts(env),
  };
}

// ---------------------------------------------------------------------------------------------------------
// W4-F — the Progress destination (same rules; the timeout and the attempt bound are SHARED with the platform source)
// ---------------------------------------------------------------------------------------------------------

export interface ProgressSourceConfig {
  readonly baseUrl: string;
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
}

/** The Progress API base URL. */
export function resolveProgressApiBaseUrl(env: EnvRecord = process.env): string {
  return requiredBaseUrl(env, "resolveProgressApiBaseUrl", "PROGRESS_API_BASE_URL");
}

/**
 * The Stage-1 pair credential of caller `read-api` for the Progress destination only. Never Progress's own Stage-0 universal
 * secret, never the platform destination's credential, never a generic name.
 */
export function resolveReadApiProgressServiceSecret(env: EnvRecord = process.env): string {
  const secret = requiredSetting(env, "resolveReadApiProgressServiceSecret", PROGRESS_CREDENTIAL_ENV);
  assertDistinctDestinationCredentials(env, "resolveReadApiProgressServiceSecret");
  return secret;
}

/** Everything the Progress snapshot source client needs; any missing or invalid setting fails closed. */
export function resolveProgressSourceConfig(env: EnvRecord = process.env): ProgressSourceConfig {
  return {
    baseUrl: resolveProgressApiBaseUrl(env),
    credential: resolveReadApiProgressServiceSecret(env),
    timeoutMs: resolveSourceTimeoutMs(env),
    maxAttempts: resolveSourceMaxAttempts(env),
  };
}

// ---------------------------------------------------------------------------------------------------------
// W4-L — the Planner destination (same rules; the timeout and the attempt bound are SHARED with the other sources)
// ---------------------------------------------------------------------------------------------------------

export interface PlannerSourceConfig {
  readonly baseUrl: string;
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
}

/** The Planner API base URL. */
export function resolvePlannerApiBaseUrl(env: EnvRecord = process.env): string {
  return requiredBaseUrl(env, "resolvePlannerApiBaseUrl", "PLANNER_API_BASE_URL");
}

/**
 * The Stage-1 pair credential of caller `read-api` for the Planner destination only. Never Planner's own Stage-0 secret, never
 * another destination's credential, never a generic name.
 */
export function resolveReadApiPlannerServiceSecret(env: EnvRecord = process.env): string {
  const secret = requiredSetting(env, "resolveReadApiPlannerServiceSecret", PLANNER_CREDENTIAL_ENV);
  assertDistinctDestinationCredentials(env, "resolveReadApiPlannerServiceSecret");
  return secret;
}

/** Everything the Planner snapshot source client needs; any missing or invalid setting fails closed. */
export function resolvePlannerSourceConfig(env: EnvRecord = process.env): PlannerSourceConfig {
  return {
    baseUrl: resolvePlannerApiBaseUrl(env),
    credential: resolveReadApiPlannerServiceSecret(env),
    timeoutMs: resolveSourceTimeoutMs(env),
    maxAttempts: resolveSourceMaxAttempts(env),
  };
}

// ---------------------------------------------------------------------------------------------------------
// W4-M — the Exams (Assessment) destination (same rules; the timeout and the attempt bound are SHARED with the other sources)
// ---------------------------------------------------------------------------------------------------------

export interface ExamsSourceConfig {
  readonly baseUrl: string;
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
}

/** The Exams API base URL. */
export function resolveExamsApiBaseUrl(env: EnvRecord = process.env): string {
  return requiredBaseUrl(env, "resolveExamsApiBaseUrl", "EXAMS_API_BASE_URL");
}

/**
 * The Stage-1 pair credential of caller `read-api` for the Exams destination only. Never Exams' own Stage-0 secret, never
 * another destination's credential, never a generic name.
 */
export function resolveReadApiExamsServiceSecret(env: EnvRecord = process.env): string {
  const secret = requiredSetting(env, "resolveReadApiExamsServiceSecret", EXAMS_CREDENTIAL_ENV);
  assertDistinctDestinationCredentials(env, "resolveReadApiExamsServiceSecret");
  return secret;
}

/** Everything the Exams snapshot source client needs; any missing or invalid setting fails closed. */
export function resolveExamsSourceConfig(env: EnvRecord = process.env): ExamsSourceConfig {
  return {
    baseUrl: resolveExamsApiBaseUrl(env),
    credential: resolveReadApiExamsServiceSecret(env),
    timeoutMs: resolveSourceTimeoutMs(env),
    maxAttempts: resolveSourceMaxAttempts(env),
  };
}

// ---------------------------------------------------------------------------------------------------------
// W4-N — the Analytics destination (same rules; the timeout and the attempt bound are SHARED with the other sources)
// ---------------------------------------------------------------------------------------------------------

export interface AnalyticsSourceConfig {
  readonly baseUrl: string;
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
}

/** The Analytics API base URL. */
export function resolveAnalyticsApiBaseUrl(env: EnvRecord = process.env): string {
  return requiredBaseUrl(env, "resolveAnalyticsApiBaseUrl", "ANALYTICS_API_BASE_URL");
}

/**
 * The Stage-1 pair credential of caller `read-api` for the Analytics destination only. Never Analytics' own Stage-0 secret,
 * never another destination's credential, never a generic name.
 */
export function resolveReadApiAnalyticsServiceSecret(env: EnvRecord = process.env): string {
  const secret = requiredSetting(env, "resolveReadApiAnalyticsServiceSecret", ANALYTICS_CREDENTIAL_ENV);
  assertDistinctDestinationCredentials(env, "resolveReadApiAnalyticsServiceSecret");
  return secret;
}

/** Everything the Analytics insight snapshot source client needs; any missing or invalid setting fails closed. */
export function resolveAnalyticsSourceConfig(env: EnvRecord = process.env): AnalyticsSourceConfig {
  return {
    baseUrl: resolveAnalyticsApiBaseUrl(env),
    credential: resolveReadApiAnalyticsServiceSecret(env),
    timeoutMs: resolveSourceTimeoutMs(env),
    maxAttempts: resolveSourceMaxAttempts(env),
  };
}

// ---------------------------------------------------------------------------------------------------------
// W4-O — the INBOUND read surface (the first HTTP server of this capability: health + the LearnerHome read route)
// ---------------------------------------------------------------------------------------------------------

/** The highest TCP port number. */
const MAX_TCP_PORT = 65_535;

/**
 * The port the read server listens on (`READ_API_PORT`) — ZERO fallback: required, a positive integer no greater than
 * 65535. Only the server entry needs it; the projection worker never does.
 */
export function resolveReadApiPort(env: EnvRecord = process.env): number {
  return positiveIntegerSetting(env, "resolveReadApiPort", "READ_API_PORT", MAX_TCP_PORT);
}

/**
 * The Stage-1 caller registry of the read server (`READ_API_SERVICE_AUTH_CALLERS_JSON`, a flat JSON object
 * `{ "<callerId>": "<pair credential>" }`) — ZERO fallback: required and non-empty. There is deliberately NO legacy
 * shared-secret (Stage-0) mode for this server. The registry is parsed (and a malformed one refused) by the server with
 * the accepted `@kpss/service-core` parser; this resolver never echoes the value.
 */
export function resolveReadApiServiceAuthCallersJson(env: EnvRecord = process.env): string {
  return requiredSetting(env, "resolveReadApiServiceAuthCallersJson", "READ_API_SERVICE_AUTH_CALLERS_JSON");
}

export interface ReadApiServerConfig {
  readonly readApiDatabaseUrl: string;
  readonly port: number;
  readonly serviceAuthCallersJson: string;
}

/**
 * Everything the read server needs; any missing or invalid setting fails closed. The L4 store must be a distinct logical
 * database from every other configured `*_DATABASE_URL` (the same rule as the worker's {@link resolveReadApiConfig}); the
 * server never needs the backbone. The inbound registry must not reuse an OUTBOUND destination credential this capability
 * holds (one distinct pair credential per directed caller -> callee pair).
 */
export function resolveReadApiServerConfig(env: EnvRecord = process.env): ReadApiServerConfig {
  const readApiDatabaseUrl = resolveReadApiDatabaseUrl(env);
  const own = logicalDatabase(readApiDatabaseUrl);
  for (const [name, value] of Object.entries(env)) {
    if (!value || !name.endsWith("DATABASE_URL")) continue;
    if (name === "READ_API_DATABASE_URL" || name === "TEST_READ_API_DATABASE_URL") continue;
    if (logicalDatabase(value) === own) {
      throw new Error(`resolveReadApiServerConfig: READ_API_DATABASE_URL must not resolve to the same logical database as ${name}.`);
    }
  }
  const serviceAuthCallersJson = resolveReadApiServiceAuthCallersJson(env);
  for (const name of DESTINATION_CREDENTIAL_ENVS) {
    const credential = env[name]?.trim();
    if (credential && serviceAuthCallersJson.includes(JSON.stringify(credential))) {
      throw new Error(`resolveReadApiServerConfig: READ_API_SERVICE_AUTH_CALLERS_JSON must not reuse the ${name} credential (one distinct pair credential per directed pair).`);
    }
  }
  return { readApiDatabaseUrl, port: resolveReadApiPort(env), serviceAuthCallersJson };
}

// ---------------------------------------------------------------------------------------------------------
// W10-P — the AI learner-context read route (OFF by default)
// ---------------------------------------------------------------------------------------------------------

/** The flag that registers `GET /v1/internal/ai-learner-context` (caller `ai-api`) on the read server. */
export const READ_API_AI_LEARNER_CONTEXT_ENABLED_ENV = "READ_API_AI_LEARNER_CONTEXT_ENABLED";

/**
 * Whether the read server registers the AI learner-context route (`READ_API_AI_LEARNER_CONTEXT_ENABLED`). OFF unless the
 * value is exactly `true` or `1`; unset, empty, `false` or `0` is off; any other value fails closed (never a guess).
 * Only the server entry reads it; the projection worker never does.
 */
export function resolveReadApiAiLearnerContextEnabled(env: EnvRecord = process.env): boolean {
  const raw = env[READ_API_AI_LEARNER_CONTEXT_ENABLED_ENV];
  if (raw === undefined) return false;
  const value = raw.trim().toLowerCase();
  if (value === "" || value === "false" || value === "0") return false;
  if (value === "true" || value === "1") return true;
  throw new Error(`resolveReadApiAiLearnerContextEnabled: ${READ_API_AI_LEARNER_CONTEXT_ENABLED_ENV} must be one of true, 1, false, 0 or unset.`);
}
