import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import postgres, { type Sql } from "postgres";
import {
  FINAL_PORT_BLOCK,
  LOCAL_SECRETS,
  REPO_ROOT,
  assertLoopbackUrl,
  buildStackTopology,
} from "../../../../scripts/final/stack-topology.mjs";
import { DEFAULT_LEARNERS } from "../../../../scripts/final/seed-final.mjs";

export { FINAL_PORT_BLOCK, LOCAL_SECRETS, REPO_ROOT, DEFAULT_LEARNERS };

export interface StackDbEntry {
  id: string;
  dbName: string;
  hostPort: number;
  composeService: string;
  source: string;
  envVar: string;
  url: string;
}

export interface StackProcessEntry {
  kind: string;
  name: string;
  port?: number;
  baseUrl?: string;
  healthUrl?: string | null;
  liveUrl?: string;
  jwksUrl?: string;
  workspace?: string;
  script?: string;
  command?: string[];
  ports?: number[];
  env?: Record<string, string>;
}

export interface StackTopology {
  portBlock: typeof FINAL_PORT_BLOCK;
  declaredPorts: readonly number[];
  apiUrls: {
    game: string;
    ai: string;
    social: string;
    content: string;
    progress: string;
    analytics: string;
    exams: string;
    settings: string;
    planner: string;
    readApi: string;
    notifications: string;
    spring: string;
    stub: string;
    core: string;
  };
  databases: StackDbEntry[];
  composeServices: Array<{ name: string; healthUrl: string | null; ports: number[]; env: Record<string, string> }>;
  overrideServices: Array<{ name: string; ports: number[] }>;
  relays: StackProcessEntry[];
  notificationsWorker: StackProcessEntry;
  workers: StackProcessEntry[];
  spring: StackProcessEntry & { port: number; healthUrl: string; liveUrl: string; env: Record<string, string> };
  stub: StackProcessEntry & { port: number; baseUrl: string; jwksUrl: string; issuer: string; env: Record<string, string> };
  core: StackProcessEntry & { port: number; baseUrl: string; healthUrl: string; env: Record<string, string> };
  processes: StackProcessEntry[];
}

export interface HttpResponse<T = unknown> {
  status: number;
  headers: Headers;
  text: string;
  json: T;
}

export interface StubLearnerSession {
  userId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
  cookieHeader: string;
}

export interface TopologyDbClients {
  core: Sql;
  eventBackbone: Sql;
  platformBackbone: Sql;
  spring: Sql;
  game: Sql;
  progress: Sql;
  planner: Sql;
  exams: Sql;
  analytics: Sql;
  social: Sql;
  notifications: Sql;
  readApi: Sql;
  ai: Sql;
  closeAll(): Promise<void>;
}

export interface JourneyProbeRecord {
  journeyId: string;
  canonicalM38Name: string;
  status: "CURRENTLY_RUNNABLE" | "FUTURE_CONTEXT_REQUIRED";
  verificationMode: "api_integration" | "future_gate";
  outcome: "PASS" | "PINNED_FUTURE" | "FAIL";
  durationMs: number;
  recordedAt: string;
  blockerReason?: string;
  metrics?: Record<string, unknown>;
}

export interface PerWaveE2ESuiteSpec {
  id: string;
  wave: string;
  file: string;
  javaDrivers?: readonly string[];
}

export const PER_WAVE_E2E_SUITES: readonly PerWaveE2ESuiteSpec[] = Object.freeze([
  {
    id: "W7-X",
    wave: "Wave 7 - Learning",
    file: "src/test/w7-learning-shadow-e2e.test.ts",
    javaDrivers: [
      "services/spring-platform/platform-app/src/test/java/dev/kpssos/platform/app/it/support/LearningShadowE2EDriver.java",
    ],
  },
  {
    id: "W8-X",
    wave: "Wave 8 - Planner",
    file: "src/test/w8-planner-shadow-e2e.test.ts",
    javaDrivers: [
      "services/spring-platform/platform-app/src/test/java/dev/kpssos/platform/app/it/support/PlannerShadowE2EDriver.java",
    ],
  },
  {
    id: "W9-X",
    wave: "Wave 9 - Assessment",
    file: "src/test/w9-assessment-e2e.test.ts",
    javaDrivers: [
      "services/spring-platform/platform-app/src/test/java/dev/kpssos/platform/app/it/support/AssessmentE2EDriver.java",
    ],
  },
  {
    id: "W10-X",
    wave: "Wave 10 - AI boundary hardening",
    file: "src/test/w10-ai-boundary-e2e.test.ts",
  },
  {
    id: "W11-X",
    wave: "Wave 11 - Node domain cleanup",
    file: "src/test/w11-node-domains-e2e.test.ts",
  },
]);

/**
 * D-FP-18 gating:
 * Live stack suites skip unless `KPSS_FINAL_STACK=1` or `KPSS_FINAL_STACK_LIVE=1`
 * (or `KPSS_FINAL_STACK_REQUIRED=1`, which forces `beforeAll` to run and fail closed
 * if the stack is unreachable).
 */
export function isFinalStackEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.KPSS_FINAL_STACK === "1" ||
    env.KPSS_FINAL_STACK_LIVE === "1" ||
    env.KPSS_FINAL_STACK_REQUIRED === "1"
  );
}

export function isFinalStackRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.KPSS_FINAL_STACK_REQUIRED === "1";
}

export function getFinalTopology(envOverrides: Record<string, string | undefined> = process.env): StackTopology {
  return buildStackTopology(envOverrides) as unknown as StackTopology;
}

export async function httpRequest<T = unknown>(
  url: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
    bearerToken?: string;
    cookie?: string;
    headers?: Record<string, string>;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<HttpResponse<T>> {
  assertLoopbackUrl(url, "httpRequest target");
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.bearerToken) {
    headers.authorization = `Bearer ${options.bearerToken}`;
  }
  if (options.cookie) {
    headers.cookie = options.cookie;
  }
  let bodyPayload: string | undefined;
  if (options.body !== undefined) {
    if (!headers["content-type"]) {
      headers["content-type"] = "application/json";
    }
    bodyPayload = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }

  const res = await fetch(url, {
    method,
    headers,
    body: bodyPayload,
    redirect: "manual",
    signal: AbortSignal.timeout(options.timeoutMs ?? 8_000),
  });
  const text = await res.text();
  let json: unknown = null;
  if (text.length > 0) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }
  return {
    status: res.status,
    headers: res.headers,
    text,
    json: json as T,
  };
}

export async function callSpringAsWorkload<T = unknown>(
  springBaseUrl: string,
  callerId: string,
  secret: string,
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
  routePath: string,
  options: { bearerJwt?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<HttpResponse<T>> {
  return httpRequest<T>(`${springBaseUrl.replace(/\/+$/, "")}${routePath}`, {
    method,
    bearerToken: options.bearerJwt,
    body: options.body,
    timeoutMs: options.timeoutMs,
    headers: {
      "x-service-caller": callerId,
      "x-service-auth": secret,
    },
  });
}

export async function callSpringAsCore<T = unknown>(
  springBaseUrl: string,
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
  routePath: string,
  options: { bearerJwt?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<HttpResponse<T>> {
  return callSpringAsWorkload<T>(
    springBaseUrl,
    "core",
    LOCAL_SECRETS.coreToPlatform,
    method,
    routePath,
    options,
  );
}

/**
 * Signs in a learner against the Final Phase local identity stub and constructs
 * the exact `@supabase/ssr` session cookie header accepted by `core-next` middleware.
 */
export async function signInStubLearner(
  topology: StackTopology,
  email: string,
  password: string,
): Promise<StubLearnerSession> {
  const stubUrl = topology.stub.baseUrl;
  const anonKey = LOCAL_SECRETS.anonKey;
  const cookieJar = new Map<string, string>();

  const supabase = createServerClient(stubUrl, anonKey, {
    cookies: {
      getAll() {
        return [...cookieJar.entries()].map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          if (value === "") cookieJar.delete(name);
          else cookieJar.set(name, value);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) {
    throw new Error(`signInStubLearner(${email}) failed: ${error?.message ?? "missing session"}`);
  }

  const cookieHeader = [...cookieJar.entries()]
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");

  return {
    userId: data.user.id,
    email: data.user.email ?? email,
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    cookieHeader,
  };
}

/**
 * Creates (or resets) an ephemeral synthetic learner on the identity stub via the
 * admin endpoint, then signs in to return both bearer JWT and Core SSR cookies.
 */
export async function createEphemeralStubLearner(
  topology: StackTopology,
  label = "final-probe",
): Promise<StubLearnerSession> {
  const id = randomUUID();
  const email = `${label}-${id.slice(0, 8)}@kpss.local`;
  const password = `KpssFinal!${id.slice(0, 8)}A1`;
  const adminRes = await httpRequest(`${topology.stub.baseUrl}/auth/v1/admin/users`, {
    method: "POST",
    bearerToken: LOCAL_SECRETS.serviceRoleToken,
    headers: { apikey: LOCAL_SECRETS.serviceRoleToken },
    body: {
      id,
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Probe ${id.slice(0, 8)}` },
    },
  });
  if (adminRes.status !== 200) {
    throw new Error(`createEphemeralStubLearner failed (${adminRes.status}): ${adminRes.text}`);
  }
  return signInStubLearner(topology, email, password);
}

export async function deleteStubLearner(topology: StackTopology, userId: string): Promise<void> {
  await httpRequest(`${topology.stub.baseUrl}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    bearerToken: LOCAL_SECRETS.serviceRoleToken,
    headers: { apikey: LOCAL_SECRETS.serviceRoleToken },
  }).catch(() => undefined);
}

/**
 * Verifies every critical endpoint on the composed Final stack is reachable and healthy.
 * Fails closed with a complete list of unreachable / unhealthy endpoints.
 */
export async function assertStackReachable(topology: StackTopology): Promise<void> {
  const checks: Array<{ name: string; url: string; allowedStatuses?: number[] }> = [
    { name: "identity-stub", url: topology.stub.jwksUrl },
    { name: "spring-platform-app", url: topology.spring.healthUrl },
    { name: "core-next", url: topology.core.healthUrl, allowedStatuses: [200, 307] },
    ...topology.composeServices
      .filter((s) => Boolean(s.healthUrl))
      .map((s) => ({ name: s.name, url: s.healthUrl! })),
  ];

  const failures: string[] = [];
  await Promise.all(
    checks.map(async (ep) => {
      const allowed = ep.allowedStatuses ?? [200];
      try {
        const res = await httpRequest(ep.url, { timeoutMs: 3_000 });
        if (!allowed.includes(res.status)) {
          failures.push(`${ep.name} (${ep.url}) returned HTTP ${res.status}`);
        }
      } catch (err) {
        failures.push(`${ep.name} (${ep.url}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }),
  );

  if (failures.length > 0) {
    throw new Error(
      `FINAL_STACK_UNREACHABLE: composed stack is not ready (run \`node scripts/final/stack.mjs up\`):\n  - ${failures.join("\n  - ")}`,
    );
  }
}

function connectDb(db: StackDbEntry): Sql {
  assertLoopbackUrl(db.url, db.id);
  return postgres(db.url, { max: 2, prepare: false, connect_timeout: 5, onnotice: () => {} });
}

export function openTopologyDbClients(topology: StackTopology): TopologyDbClients {
  const byId = Object.fromEntries(topology.databases.map((d) => [d.id, d]));
  const clients: TopologyDbClients = {
    core: connectDb(byId["core-db"]),
    eventBackbone: connectDb(byId["event-backbone-db"]),
    platformBackbone: connectDb(byId["platform-backbone-db"]),
    spring: connectDb(byId["spring-db"]),
    game: connectDb(byId["game-db"]),
    progress: connectDb(byId["progress-db"]),
    planner: connectDb(byId["planner-db"]),
    exams: connectDb(byId["exams-db"]),
    analytics: connectDb(byId["analytics-db"]),
    social: connectDb(byId["social-db"]),
    notifications: connectDb(byId["notifications-db"]),
    readApi: connectDb(byId["read-api-db"]),
    ai: connectDb(byId["ai-db"]),
    async closeAll() {
      await Promise.allSettled([
        clients.core.end({ timeout: 2 }),
        clients.eventBackbone.end({ timeout: 2 }),
        clients.platformBackbone.end({ timeout: 2 }),
        clients.spring.end({ timeout: 2 }),
        clients.game.end({ timeout: 2 }),
        clients.progress.end({ timeout: 2 }),
        clients.planner.end({ timeout: 2 }),
        clients.exams.end({ timeout: 2 }),
        clients.analytics.end({ timeout: 2 }),
        clients.social.end({ timeout: 2 }),
        clients.notifications.end({ timeout: 2 }),
        clients.readApi.end({ timeout: 2 }),
        clients.ai.end({ timeout: 2 }),
      ]);
    },
  };
  return clients;
}

export async function scalarCount(query: PromiseLike<ReadonlyArray<Record<string, unknown>>>): Promise<number> {
  const [row] = await query;
  return Number(row?.n ?? row?.count ?? 0);
}

export async function pollUntil<T>(
  label: string,
  probe: () => Promise<T | null | false>,
  timeoutMs = 25_000,
  intervalMs = 150,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value !== null && value !== false) return value;
    } catch (err) {
      lastError = err;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for ${label}${lastError ? ` (lastError=${lastError instanceof Error ? lastError.message : String(lastError)})` : ""}`,
  );
}

export const FINAL_TEST_RESULTS_DIR = path.join(REPO_ROOT, "test-results", "final");

export function writeFinalTestReport(filename: string, payload: unknown): string {
  fs.mkdirSync(FINAL_TEST_RESULTS_DIR, { recursive: true });
  const target = path.join(FINAL_TEST_RESULTS_DIR, filename);
  fs.writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return target;
}

export function recordJourneyProbeResult(entry: JourneyProbeRecord): string {
  fs.mkdirSync(FINAL_TEST_RESULTS_DIR, { recursive: true });
  const reportPath = path.join(FINAL_TEST_RESULTS_DIR, "journeys-j.json");

  let existing: { schemaVersion: string; updatedAt: string; journeys: Record<string, JourneyProbeRecord> } = {
    schemaVersion: "kpss.final.journeys-j.v1",
    updatedAt: new Date().toISOString(),
    journeys: {},
  };

  if (fs.existsSync(reportPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(reportPath, "utf8")) as typeof existing;
      if (parsed && typeof parsed === "object" && parsed.journeys) {
        existing = parsed;
      }
    } catch {
      // Overwrite corrupted partial artifact cleanly
    }
  }

  existing.updatedAt = new Date().toISOString();
  existing.journeys[entry.journeyId] = entry;
  fs.writeFileSync(reportPath, `${JSON.stringify(existing, null, 2)}\n`, "utf8");
  return reportPath;
}
