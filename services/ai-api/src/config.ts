/**
 * @fileoverview Configuration schema and environment loader for AI API service.
 * Enforces secrets isolation: NVIDIA_NIM_API_KEY lives strictly in AI service runtime.
 *
 * W10-A1 (WAVE10_EXECUTION_BRIEF D-W10-6) — every Wave 10 orchestration key is declared HERE and nowhere else, and this is
 * the only module that reads them from the environment. Every new capability is OFF by default:
 *
 *   AI_COACH_ORCHESTRATION_ENABLED   off  mounts the coach route (wired by W10-A2)
 *   AI_CONTEXT_SOURCE                owner (legacy-equivalent owner reads) | projection (read-api read model, W10-A2)
 *   AI_RETRIEVAL_ENABLED             off  published-plane snippets in the coach prompt (W10-D index)
 *   AI_RETRIEVAL_VECTOR_ENABLED      off  refused at startup: no vector engine exists (TBD, §AI38)
 *   AI_RETRIEVAL_POLL_MS             manifest ETag poll interval
 *   AI_TOOLS_ENABLED                 off  tool gateway (W10-T; the shipped registry is empty)
 *   AI_API_{PROGRESS,EXAMS,PLANNER,SETTINGS,READ_API,CONTENT}_BASE_URL
 *   AI_API_{PROGRESS,EXAMS,PLANNER,SETTINGS,READ_API}_SERVICE_SECRET    (empty defaults)
 *
 * No `AI_API_CONTENT_SERVICE_SECRET` exists: W6-F's delivery routes (`GET /v1/content/manifest`,
 * `GET /v1/content/artifacts/:artifactKey`) are public and unauthenticated (G0-R1 check (c)).
 *
 * Fail closed: an enabled source whose owner base URL or credential is missing, a half-configured owner pair, an
 * unparsable flag, or the vector port switched on all throw {@link AiOrchestrationConfigError} at startup — the service
 * refuses to start rather than run with a silently degraded configuration. Error messages name the offending KEY, never a
 * value (no secret or URL is echoed).
 */

export interface AiOwnerEndpointConfig {
  /** The owner's base URL (http(s), no credentials, query or fragment), or `undefined` when unset. */
  readonly baseUrl?: string;
  /** The Stage-1 pair credential ai-api presents to that owner as caller `ai-api`, or `undefined` when unset. */
  readonly serviceSecret?: string;
}

export type AiContextSourceMode = "owner" | "projection";

export interface AiOrchestrationConfig {
  readonly coachOrchestrationEnabled: boolean;
  readonly contextSource: AiContextSourceMode;
  readonly retrievalEnabled: boolean;
  readonly retrievalVectorEnabled: boolean;
  readonly retrievalPollMs: number;
  readonly toolsEnabled: boolean;
  readonly progress: AiOwnerEndpointConfig;
  readonly exams: AiOwnerEndpointConfig;
  readonly planner: AiOwnerEndpointConfig;
  readonly settings: AiOwnerEndpointConfig;
  readonly readApi: AiOwnerEndpointConfig;
  /** Public delivery plane of content-api: a base URL only (its delivery routes take no credential). */
  readonly content: { readonly baseUrl?: string };
}

export interface AiApiConfig {
  serviceName: string;
  port: number;
  environment: "development" | "test" | "production";
  nvidiaApiKey?: string;
  nvidiaBaseUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  fakeAiEnabled?: boolean;
  databaseUrl?: string;
  serviceAuthCallersJson?: string;
  serviceSecret?: string;
  /** W10-A1 — the Wave 10 orchestration configuration (every capability off by default). */
  orchestration: AiOrchestrationConfig;
}

/** Thrown at startup when the Wave 10 orchestration configuration is unusable. Names keys, never values. */
export class AiOrchestrationConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiOrchestrationConfigError";
  }
}

/**
 * Lead default for `AI_RETRIEVAL_POLL_MS` (one manifest ETag poll per minute; a 304 costs no work). WAVE10 §7 did not
 * record a value before A1 started, so A1 took this conservative one and reported it as a DECISION.
 */
export const DEFAULT_AI_RETRIEVAL_POLL_MS = 60_000;
/** Inclusive bounds for `AI_RETRIEVAL_POLL_MS`: never a busy loop, never effectively disabled. */
export const MIN_AI_RETRIEVAL_POLL_MS = 1_000;
export const MAX_AI_RETRIEVAL_POLL_MS = 3_600_000;

type EnvSource = Readonly<Record<string, string | undefined>>;

function parseFlag(env: EnvSource, key: string): boolean {
  const raw = env[key];
  if (raw === undefined) return false;
  const value = raw.trim().toLowerCase();
  if (value === "" || value === "false" || value === "0") return false;
  if (value === "true" || value === "1") return true;
  throw new AiOrchestrationConfigError(`${key} must be one of true, 1, false, 0 or unset.`);
}

function parseContextSource(env: EnvSource): AiContextSourceMode {
  const raw = env.AI_CONTEXT_SOURCE?.trim() ?? "";
  if (raw === "" || raw === "owner") return "owner";
  if (raw === "projection") return "projection";
  throw new AiOrchestrationConfigError("AI_CONTEXT_SOURCE must be 'owner' or 'projection'.");
}

function parsePollMs(env: EnvSource): number {
  const raw = env.AI_RETRIEVAL_POLL_MS?.trim() ?? "";
  if (raw === "") return DEFAULT_AI_RETRIEVAL_POLL_MS;
  if (!/^\d+$/.test(raw)) {
    throw new AiOrchestrationConfigError("AI_RETRIEVAL_POLL_MS must be a positive integer number of milliseconds.");
  }
  const value = Number.parseInt(raw, 10);
  if (value < MIN_AI_RETRIEVAL_POLL_MS || value > MAX_AI_RETRIEVAL_POLL_MS) {
    throw new AiOrchestrationConfigError(
      `AI_RETRIEVAL_POLL_MS must be between ${MIN_AI_RETRIEVAL_POLL_MS} and ${MAX_AI_RETRIEVAL_POLL_MS}.`,
    );
  }
  return value;
}

function optionalTrimmed(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

/** True when `value` is an absolute http(s) URL without credentials, query or fragment. */
export function isUsableOwnerBaseUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (url.search || url.hash) return false;
  return true;
}

const OWNER_KEYS = {
  progress: { url: "AI_API_PROGRESS_BASE_URL", secret: "AI_API_PROGRESS_SERVICE_SECRET" },
  exams: { url: "AI_API_EXAMS_BASE_URL", secret: "AI_API_EXAMS_SERVICE_SECRET" },
  planner: { url: "AI_API_PLANNER_BASE_URL", secret: "AI_API_PLANNER_SERVICE_SECRET" },
  settings: { url: "AI_API_SETTINGS_BASE_URL", secret: "AI_API_SETTINGS_SERVICE_SECRET" },
  readApi: { url: "AI_API_READ_API_BASE_URL", secret: "AI_API_READ_API_SERVICE_SECRET" },
} as const;

type OwnerName = keyof typeof OWNER_KEYS;

/** Owners each context source reads (D-W10-3: projection keeps progress + settings for the owner-Query fields). */
export const REQUIRED_OWNERS_BY_CONTEXT_SOURCE: Readonly<Record<AiContextSourceMode, readonly OwnerName[]>> = {
  owner: ["progress", "exams", "planner", "settings"],
  projection: ["readApi", "progress", "settings"],
};

/**
 * Reads the Wave 10 keys from `env` (the process environment by default). Parsing only; call
 * {@link validateAiOrchestrationConfig} (done by {@link loadConfig}) to enforce the startup rules.
 */
export function loadOrchestrationConfig(env: EnvSource = process.env): AiOrchestrationConfig {
  return {
    coachOrchestrationEnabled: parseFlag(env, "AI_COACH_ORCHESTRATION_ENABLED"),
    contextSource: parseContextSource(env),
    retrievalEnabled: parseFlag(env, "AI_RETRIEVAL_ENABLED"),
    retrievalVectorEnabled: parseFlag(env, "AI_RETRIEVAL_VECTOR_ENABLED"),
    retrievalPollMs: parsePollMs(env),
    toolsEnabled: parseFlag(env, "AI_TOOLS_ENABLED"),
    progress: {
      baseUrl: optionalTrimmed(env.AI_API_PROGRESS_BASE_URL),
      serviceSecret: optionalTrimmed(env.AI_API_PROGRESS_SERVICE_SECRET),
    },
    exams: {
      baseUrl: optionalTrimmed(env.AI_API_EXAMS_BASE_URL),
      serviceSecret: optionalTrimmed(env.AI_API_EXAMS_SERVICE_SECRET),
    },
    planner: {
      baseUrl: optionalTrimmed(env.AI_API_PLANNER_BASE_URL),
      serviceSecret: optionalTrimmed(env.AI_API_PLANNER_SERVICE_SECRET),
    },
    settings: {
      baseUrl: optionalTrimmed(env.AI_API_SETTINGS_BASE_URL),
      serviceSecret: optionalTrimmed(env.AI_API_SETTINGS_SERVICE_SECRET),
    },
    readApi: {
      baseUrl: optionalTrimmed(env.AI_API_READ_API_BASE_URL),
      serviceSecret: optionalTrimmed(env.AI_API_READ_API_SERVICE_SECRET),
    },
    content: {
      baseUrl: optionalTrimmed(env.AI_API_CONTENT_BASE_URL),
    },
  };
}

/**
 * Enforces the startup rules on a parsed configuration and returns it unchanged. Throws
 * {@link AiOrchestrationConfigError} when:
 *  - the vector retrieval port is switched on (no engine exists);
 *  - any owner has a base URL without a credential or a credential without a base URL, or an unusable base URL;
 *  - the coach orchestration is enabled and an owner its context source reads is not fully configured;
 *  - retrieval is enabled without a usable content-api base URL.
 */
export function validateAiOrchestrationConfig(config: AiOrchestrationConfig): AiOrchestrationConfig {
  if (config.retrievalVectorEnabled) {
    throw new AiOrchestrationConfigError(
      "AI_RETRIEVAL_VECTOR_ENABLED is on but no vector engine is configured; vector retrieval is refused at startup.",
    );
  }

  for (const owner of Object.keys(OWNER_KEYS) as OwnerName[]) {
    const endpoint = config[owner];
    const keys = OWNER_KEYS[owner];
    if (endpoint.baseUrl !== undefined && !isUsableOwnerBaseUrl(endpoint.baseUrl)) {
      throw new AiOrchestrationConfigError(`${keys.url} must be an http(s) URL without credentials, query or fragment.`);
    }
    if (endpoint.baseUrl !== undefined && endpoint.serviceSecret === undefined) {
      throw new AiOrchestrationConfigError(`${keys.url} is set but ${keys.secret} is empty.`);
    }
    if (endpoint.serviceSecret !== undefined && endpoint.baseUrl === undefined) {
      throw new AiOrchestrationConfigError(`${keys.secret} is set but ${keys.url} is empty.`);
    }
  }

  if (config.coachOrchestrationEnabled) {
    for (const owner of REQUIRED_OWNERS_BY_CONTEXT_SOURCE[config.contextSource]) {
      const endpoint = config[owner];
      const keys = OWNER_KEYS[owner];
      if (endpoint.baseUrl === undefined || endpoint.serviceSecret === undefined) {
        throw new AiOrchestrationConfigError(
          `AI_COACH_ORCHESTRATION_ENABLED with AI_CONTEXT_SOURCE=${config.contextSource} requires ${keys.url} and ${keys.secret}.`,
        );
      }
    }
  }

  if (config.content.baseUrl !== undefined && !isUsableOwnerBaseUrl(config.content.baseUrl)) {
    throw new AiOrchestrationConfigError(
      "AI_API_CONTENT_BASE_URL must be an http(s) URL without credentials, query or fragment.",
    );
  }
  if (config.retrievalEnabled && config.content.baseUrl === undefined) {
    throw new AiOrchestrationConfigError("AI_RETRIEVAL_ENABLED requires AI_API_CONTENT_BASE_URL.");
  }

  return config;
}

export function loadConfig(): AiApiConfig {
  const portStr = process.env.AI_API_PORT ?? process.env.PORT ?? "3002";
  const port = parseInt(portStr, 10);

  const envStr = process.env.NODE_ENV ?? process.env.AI_API_ENV ?? "development";
  const environment: AiApiConfig["environment"] =
    envStr === "production" ? "production" : envStr === "test" ? "test" : "development";

  const fakeAiEnabled =
    process.env.FAKE_AI_PROVIDER === "true" ||
    process.env.FAKE_AI_PROVIDER === "1" ||
    environment === "test";

  return {
    serviceName: "kpss-ai-api",
    port: Number.isNaN(port) ? 3002 : port,
    environment,
    nvidiaApiKey: process.env.NVIDIA_NIM_API_KEY,
    nvidiaBaseUrl: process.env.NVIDIA_NIM_BASE_URL ?? "https://integrate.api.nvidia.com/v1",
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    fakeAiEnabled,
    databaseUrl: process.env.AI_DATABASE_URL ?? process.env.TEST_AI_DATABASE_URL,
    serviceAuthCallersJson: process.env.AI_SERVICE_AUTH_CALLERS_JSON,
    serviceSecret: process.env.AI_SERVICE_SECRET,
    orchestration: validateAiOrchestrationConfig(loadOrchestrationConfig(process.env)),
  };
}
