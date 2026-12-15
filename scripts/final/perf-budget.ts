#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import {
  CANONICAL_O36_ROW_IDS,
  MEASURED_BUDGETS,
  MIN_SAMPLE_COUNT,
  O36_DISPOSITIONS,
  PERF_REPORT_LABEL,
  evaluateBudgetSamples,
  type BudgetStatus,
  type EvaluatedBudgetResult,
  type O36Disposition,
} from "./budgets";
import { REPO_ROOT, buildStackTopology } from "./stack-topology.mjs";
import { resolveLearnerRoutes, type ResolvedLearnerRoute } from "../../e2e/final/support/routes";

export const DEFAULT_LOAD_CONCURRENCY = 8;
export const DEFAULT_SAMPLES_PER_ROUTE = MIN_SAMPLE_COUNT;
const SUPABASE_MAX_COOKIE_CHUNK_SIZE = 3180;

export interface FixedLoadTaskResult {
  readonly ok: boolean;
  readonly durationMs: number;
  readonly status?: number;
}

export interface O36RowReportEntry {
  readonly rowId: string;
  readonly source: string;
  readonly title: string;
  readonly disposition: O36Disposition;
  readonly reason: string;
  readonly evaluations: readonly EvaluatedBudgetResult[];
}

export interface PerfBudgetReport {
  readonly reportVersion: "1.0.0";
  readonly label: typeof PERF_REPORT_LABEL;
  readonly commit: string;
  readonly executedAt: string;
  readonly sampleCountTarget: number;
  readonly concurrency: number;
  readonly status: "PASS" | "PARTIAL" | "FAIL";
  readonly budgets: readonly EvaluatedBudgetResult[];
  readonly o36Rows: readonly O36RowReportEntry[];
}

export interface BudgetMeasurementInput {
  readonly samples?: readonly number[];
  readonly notExecutedReason?: string;
}

export function resolveHeadCommit(repoRoot: string = REPO_ROOT): string {
  const res = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (res.status === 0 && res.stdout.trim().length > 0) {
    return res.stdout.trim();
  }
  return "UNKNOWN";
}

/**
 * Pure Node fixed-concurrency load driver (zero external dependencies, D-FP-3).
 */
export async function runFixedConcurrencyLoad<T extends FixedLoadTaskResult>(options: {
  count: number;
  concurrency: number;
  task: (index: number) => Promise<T>;
}): Promise<T[]> {
  const { count, task } = options;
  const concurrency = Math.max(1, Math.min(options.concurrency, count || 1));
  const results: T[] = new Array<T>(count);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= count) return;
      results[idx] = await task(idx);
    }
  }

  const workers: Promise<void>[] = [];
  for (let i = 0; i < concurrency; i += 1) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return results;
}

/**
 * Builds the canonical `PerfBudgetReport` from collected measurements, ensuring:
 * - `label: "INDICATIVE_LOCAL"`
 * - `commit` present
 * - every canonical §O36 row ID + design-rule vital appears in `o36Rows`
 * - any sample count < `minSamples` becomes `INSUFFICIENT_SAMPLE`, never `PASS`.
 */
export function buildPerfReportFromMeasurements(options: {
  commit?: string;
  sampleCountTarget?: number;
  concurrency?: number;
  measurementsByBudgetId: Readonly<Record<string, BudgetMeasurementInput>>;
}): PerfBudgetReport {
  const commit = options.commit ?? resolveHeadCommit();
  const sampleCountTarget = options.sampleCountTarget ?? DEFAULT_SAMPLES_PER_ROUTE;
  const concurrency = options.concurrency ?? DEFAULT_LOAD_CONCURRENCY;

  const budgets = MEASURED_BUDGETS.map((budget) => {
    const input = options.measurementsByBudgetId[budget.id];
    if (!input) {
      return evaluateBudgetSamples(budget, [], {
        notExecutedReason: "Target not measured in this perf-budget run.",
      });
    }
    return evaluateBudgetSamples(budget, input.samples ?? [], {
      notExecutedReason: input.notExecutedReason,
    });
  });

  const o36Rows: O36RowReportEntry[] = CANONICAL_O36_ROW_IDS.map((rowId) => {
    const spec = O36_DISPOSITIONS.find((d) => d.rowId === rowId);
    if (!spec) {
      throw new Error(`Missing §5.2 disposition for canonical §O36 row '${rowId}'`);
    }
    const evaluations = budgets.filter((b) => b.o36RowId === rowId);
    return {
      rowId: spec.rowId,
      source: spec.source,
      title: spec.title,
      disposition: spec.disposition,
      reason: spec.reason,
      evaluations,
    };
  });

  const hasMiss = budgets.some((b) => b.status === "MISS");
  const hasInsufficientOrUnexecuted = budgets.some(
    (b) => b.status === "INSUFFICIENT_SAMPLE" || b.status === "NOT_EXECUTED",
  );
  const allPassed = budgets.every((b) => b.status === "PASS");

  let status: "PASS" | "PARTIAL" | "FAIL";
  if (allPassed) {
    status = "PASS";
  } else if (hasMiss || hasInsufficientOrUnexecuted) {
    // Per D-FP-10: local misses / partial coverage are PARTIAL, never fake PASS.
    status = budgets.some((b) => b.status === "PASS") || !hasMiss ? "PARTIAL" : "FAIL";
  } else {
    status = "PARTIAL";
  }

  return {
    reportVersion: "1.0.0",
    label: PERF_REPORT_LABEL,
    commit,
    executedAt: new Date().toISOString(),
    sampleCountTarget,
    concurrency,
    status,
    budgets,
    o36Rows,
  };
}

async function timedFetch(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; durationMs: number; bodyText?: string }> {
  const start = performance.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    const bodyText = await res.text();
    const durationMs = performance.now() - start;
    return { ok: res.ok, status: res.status, durationMs, bodyText };
  } catch {
    return { ok: false, status: 0, durationMs: performance.now() - start };
  }
}

export interface SupabaseSessionCookie {
  readonly name: string;
  readonly value: string;
}

export interface StubSessionBundle {
  readonly accessToken: string;
  readonly userId: string;
  readonly cookies: readonly SupabaseSessionCookie[];
  readonly cookieHeader: string;
}

/**
 * Resolves all 32 learner routes (30 protected `(app)` + 2 public `(auth)`, excluding `/globe-test`)
 * using `.final-stack/seed-routes.json` when present.
 */
export function resolveCorePerfRoutes(
  manifestPath: string = path.join(REPO_ROOT, ".final-stack", "seed-routes.json"),
): ResolvedLearnerRoute[] {
  return resolveLearnerRoutes({ manifestPath });
}

/**
 * Encodes a GoTrue session payload into `@supabase/ssr`-compatible
 * `sb-<host0>-auth-token` cookies (`base64-` + base64url + 3180-byte chunking).
 */
export function buildSupabaseSessionCookies(
  supabaseUrl: string,
  sessionPayload: Record<string, unknown>,
): SupabaseSessionCookie[] {
  const hostPrefix = new URL(supabaseUrl).hostname.split(".")[0];
  const storageKey = `sb-${hostPrefix}-auth-token`;
  const encoded = `base64-${Buffer.from(JSON.stringify(sessionPayload), "utf8").toString("base64url")}`;
  const uriEncoded = encodeURIComponent(encoded);

  if (uriEncoded.length <= SUPABASE_MAX_COOKIE_CHUNK_SIZE) {
    return [{ name: storageKey, value: encoded }];
  }

  const chunks: SupabaseSessionCookie[] = [];
  let remaining = uriEncoded;
  let chunkIndex = 0;
  while (remaining.length > 0) {
    let head = remaining.slice(0, SUPABASE_MAX_COOKIE_CHUNK_SIZE);
    const lastEscape = head.lastIndexOf("%");
    if (lastEscape > SUPABASE_MAX_COOKIE_CHUNK_SIZE - 3) {
      head = head.slice(0, lastEscape);
    }
    while (head.length > 0) {
      try {
        const decoded = decodeURIComponent(head);
        chunks.push({ name: `${storageKey}.${chunkIndex}`, value: decoded });
        chunkIndex += 1;
        break;
      } catch (err) {
        if (err instanceof URIError && head.at(-3) === "%" && head.length > 3) {
          head = head.slice(0, head.length - 3);
        } else {
          throw err;
        }
      }
    }
    remaining = remaining.slice(head.length);
  }
  return chunks;
}

export function formatSupabaseCookieHeader(cookies: readonly SupabaseSessionCookie[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
}

async function acquireStubSession(): Promise<StubSessionBundle | null> {
  const topology = buildStackTopology(process.env);
  const seedRoutesPath = path.join(REPO_ROOT, ".final-stack", "seed-routes.json");
  let email = "aday1@kpss.local";
  let password = "KpssFinal!2026A";

  if (fs.existsSync(seedRoutesPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(seedRoutesPath, "utf8")) as {
        learners?: { learnerA?: { email?: string; password?: string } };
      };
      if (manifest.learners?.learnerA?.email && manifest.learners.learnerA.password) {
        email = manifest.learners.learnerA.email;
        password = manifest.learners.learnerA.password;
      }
    } catch {
      // fall back to default learnerA credentials
    }
  }

  try {
    const res = await fetch(`${topology.stub.baseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: topology.stub.env.KPSS_FINAL_STUB_ANON_KEY,
      },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      access_token?: string;
      user?: { id?: string };
      [key: string]: unknown;
    };
    if (!data.access_token || !data.user?.id) return null;
    const cookies = buildSupabaseSessionCookies(topology.stub.baseUrl, data);
    return {
      accessToken: data.access_token,
      userId: data.user.id,
      cookies,
      cookieHeader: formatSupabaseCookieHeader(cookies),
    };
  } catch {
    return null;
  }
}

/**
 * Probes Core page TTFB (`o36-2-core-ttfb`) across all 32 resolved learner routes.
 * Sends the Supabase SSR auth cookie only on protected `(app)` routes, leaves `(auth)`
 * routes unauthenticated (preventing authenticated redirects to `/`), and rejects
 * 3xx/4xx/5xx responses so redirects never masquerade as rendered page TTFB.
 */
export async function measureCoreRoutesTtfb(options: {
  coreBaseUrl: string;
  routes: readonly ResolvedLearnerRoute[];
  session: StubSessionBundle | null;
  samplesPerTarget: number;
  concurrency: number;
  fetchImpl?: typeof fetch;
}): Promise<BudgetMeasurementInput> {
  const fetchFn = options.fetchImpl ?? fetch;
  if (options.routes.length === 0) {
    return { notExecutedReason: "No core routes resolved for TTFB probing." };
  }

  let probeStatus = 0;
  try {
    const probeRes = await fetchFn(`${options.coreBaseUrl}/giris`, {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    probeStatus = probeRes.status;
    await probeRes.arrayBuffer();
  } catch {
    probeStatus = 0;
  }

  if (probeStatus === 0) {
    return {
      notExecutedReason: `Core Next.js unreachable at ${options.coreBaseUrl}`,
    };
  }

  const hasProtectedRoutes = options.routes.some((r) => r.authRequired);
  if (hasProtectedRoutes && !options.session) {
    return {
      notExecutedReason:
        "Identity stub unreachable; cannot acquire Supabase SSR session cookie for protected (app) routes.",
    };
  }

  const passesPerRoute = Math.max(1, Math.ceil(options.samplesPerTarget / options.routes.length));
  const totalSamples = options.routes.length * passesPerRoute;

  const coreSamples = await runFixedConcurrencyLoad({
    count: totalSamples,
    concurrency: options.concurrency,
    task: async (i) => {
      const route = options.routes[i % options.routes.length];
      const start = performance.now();
      try {
        const res = await fetchFn(`${options.coreBaseUrl}${route.urlPath}`, {
          headers:
            route.authRequired && options.session
              ? { cookie: options.session.cookieHeader }
              : undefined,
          redirect: "manual",
          signal: AbortSignal.timeout(10_000),
        });
        const durationMs = performance.now() - start;
        await res.arrayBuffer();
        return {
          ok: res.status >= 200 && res.status < 300,
          status: res.status,
          durationMs,
        };
      } catch {
        return { ok: false, status: 0, durationMs: performance.now() - start };
      }
    },
  });

  return {
    samples: coreSamples.filter((s) => s.ok).map((s) => s.durationMs),
  };
}

function loadVitalsMeasurements(vitalsPath: string): Record<string, BudgetMeasurementInput> {
  if (!fs.existsSync(vitalsPath)) {
    return {
      "design-rule-lcp": { notExecutedReason: `Vitals report missing (${vitalsPath}); run vitals.spec.ts in L4.` },
      "design-rule-inp": { notExecutedReason: `Vitals report missing (${vitalsPath}); run vitals.spec.ts in L4.` },
      "design-rule-cls": { notExecutedReason: `Vitals report missing (${vitalsPath}); run vitals.spec.ts in L4.` },
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(vitalsPath, "utf8")) as {
      samples?: Array<{ lcpMs?: number | null; inpMs?: number | null; cls?: number | null }>;
    };
    const rows = Array.isArray(raw.samples) ? raw.samples : [];
    const lcp = rows.map((r) => r.lcpMs).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const inp = rows.map((r) => r.inpMs).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const cls = rows.map((r) => r.cls).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    return {
      "design-rule-lcp": { samples: lcp },
      "design-rule-inp": { samples: inp },
      "design-rule-cls": { samples: cls },
    };
  } catch (err) {
    const reason = `Failed to parse vitals report: ${err instanceof Error ? err.message : String(err)}`;
    return {
      "design-rule-lcp": { notExecutedReason: reason },
      "design-rule-inp": { notExecutedReason: reason },
      "design-rule-cls": { notExecutedReason: reason },
    };
  }
}

/**
 * Executes the live fixed-concurrency HTTP probes against the composed local Final stack
 * (lane L4, run alone) and merges vitals measurements.
 */
export async function runPerfBudgetSuite(options: {
  samplesPerTarget?: number;
  concurrency?: number;
  vitalsReportPath?: string;
  dryRun?: boolean;
}): Promise<PerfBudgetReport> {
  const samplesPerTarget = options.samplesPerTarget ?? DEFAULT_SAMPLES_PER_ROUTE;
  const concurrency = options.concurrency ?? DEFAULT_LOAD_CONCURRENCY;
  const vitalsPath =
    options.vitalsReportPath ?? path.join(REPO_ROOT, "test-results", "final", "vitals.json");

  if (options.dryRun) {
    const dryMeasurements: Record<string, BudgetMeasurementInput> = {};
    for (const budget of MEASURED_BUDGETS) {
      dryMeasurements[budget.id] = { samples: [] };
    }
    return buildPerfReportFromMeasurements({
      sampleCountTarget: samplesPerTarget,
      concurrency,
      measurementsByBudgetId: dryMeasurements,
    });
  }

  const topology = buildStackTopology(process.env);
  const measurements: Record<string, BudgetMeasurementInput> = {
    ...loadVitalsMeasurements(vitalsPath),
  };

  const session = await acquireStubSession();

  // §O36 #2 PROXY: Core page TTFB under next start (all 32 resolved learner routes)
  const coreRoutes = resolveCorePerfRoutes();
  measurements["o36-2-core-ttfb"] = await measureCoreRoutesTtfb({
    coreBaseUrl: topology.core.baseUrl,
    routes: coreRoutes,
    session,
    samplesPerTarget,
    concurrency,
  });

  const bearerHeaders = session
    ? { "content-type": "application/json", authorization: `Bearer ${session.accessToken}` }
    : null;

  // §O36 #3: Learning mutation (progress-api)
  if (!bearerHeaders) {
    measurements["o36-3-learning-mutation"] = { notExecutedReason: "Identity stub unreachable; cannot acquire bearer token." };
    measurements["o36-5-authoritative-read"] = { notExecutedReason: "Identity stub unreachable; cannot acquire bearer token." };
    measurements["o36-11-game-finalize"] = { notExecutedReason: "Identity stub unreachable; cannot acquire bearer token." };
    measurements["o36-12-A-ai-contract"] = { notExecutedReason: "Identity stub unreachable; cannot acquire bearer token." };
    measurements["o36-12-lat-ai-ttft"] = { notExecutedReason: "Identity stub unreachable; cannot acquire bearer token." };
    measurements["o36-12-lat-ai-completion"] = { notExecutedReason: "Identity stub unreachable; cannot acquire bearer token." };
  } else {
    // Progress mutation probe
    const progressHealth = await timedFetch(`${topology.apiUrls.progress}/health/ready`);
    if (progressHealth.status !== 200) {
      measurements["o36-3-learning-mutation"] = { notExecutedReason: "progress-api not ready." };
    } else {
      const results = await runFixedConcurrencyLoad({
        count: samplesPerTarget,
        concurrency,
        task: async () =>
          timedFetch(`${topology.apiUrls.progress}/v1/study-sessions`, {
            method: "POST",
            headers: bearerHeaders,
            body: JSON.stringify({
              subjectId: "turkce",
              topicId: "sozcukte-anlam",
              questionCount: 10,
              correct: 8,
              wrong: 1,
              blank: 1,
              durationMin: 15,
              source: "perf-budget",
            }),
          }),
      });
      measurements["o36-3-learning-mutation"] = {
        samples: results.filter((r) => r.ok).map((r) => r.durationMs),
      };
    }

    // §O36 #5: Authoritative result read (exams-api)
    const examsHealth = await timedFetch(`${topology.apiUrls.exams}/health/ready`);
    if (examsHealth.status !== 200) {
      measurements["o36-5-authoritative-read"] = { notExecutedReason: "exams-api not ready." };
    } else {
      const results = await runFixedConcurrencyLoad({
        count: samplesPerTarget,
        concurrency,
        task: async () =>
          timedFetch(`${topology.apiUrls.exams}/v1/exams?limit=10`, {
            method: "GET",
            headers: bearerHeaders,
          }),
      });
      measurements["o36-5-authoritative-read"] = {
        samples: results.filter((r) => r.ok).map((r) => r.durationMs),
      };
    }

    // §O36 #11: Game finalization (Node path)
    const gameHealth = await timedFetch(`${topology.apiUrls.game}/health/ready`);
    if (gameHealth.status !== 200) {
      measurements["o36-11-game-finalize"] = { notExecutedReason: "game-api not ready." };
    } else {
      const results = await runFixedConcurrencyLoad({
        count: samplesPerTarget,
        concurrency,
        task: async () => {
          const started = await timedFetch(`${topology.apiUrls.game}/v1/sessions`, {
            method: "POST",
            headers: bearerHeaders,
            body: JSON.stringify({ mode: "hizli-tur" }),
          });
          if (!started.ok || !started.bodyText) return { ok: false, durationMs: 0 };
          let sessionId: string | undefined;
          try {
            const parsedStart = JSON.parse(started.bodyText) as { sessionId?: string; id?: string };
            sessionId = parsedStart.sessionId ?? parsedStart.id;
          } catch {
            return { ok: false, durationMs: 0 };
          }
          if (!sessionId) return { ok: false, durationMs: 0 };
          return timedFetch(`${topology.apiUrls.game}/v1/sessions/${sessionId}/finish`, {
            method: "POST",
            headers: bearerHeaders,
            body: JSON.stringify({}),
          });
        },
      });
      measurements["o36-11-game-finalize"] = {
        samples: results.filter((r) => r.ok).map((r) => r.durationMs),
      };
    }

    // §O36 #12-A & #12-lat: AI contract & streaming TTFT/completion (FAKE_AI_PROVIDER)
    const aiHealth = await timedFetch(`${topology.apiUrls.ai}/health/ready`);
    if (aiHealth.status !== 200) {
      measurements["o36-12-A-ai-contract"] = { notExecutedReason: "ai-api not ready." };
      measurements["o36-12-lat-ai-ttft"] = { notExecutedReason: "ai-api not ready." };
      measurements["o36-12-lat-ai-completion"] = { notExecutedReason: "ai-api not ready." };
    } else {
      const aiRuns = await runFixedConcurrencyLoad({
        count: samplesPerTarget,
        concurrency,
        task: async (idx) => {
          const start = performance.now();
          let ttftMs = 0;
          try {
            const res = await fetch(`${topology.apiUrls.ai}/v1/chat`, {
              method: "POST",
              headers: { ...bearerHeaders, accept: "application/x-ndjson" },
              body: JSON.stringify({ message: `Performans ornek sorusu ${idx}`, stream: true }),
              signal: AbortSignal.timeout(25_000),
            });
            if (!res.ok || !res.body) {
              const cleanTyped = res.status === 429 || res.status === 503;
              return { ok: cleanTyped, durationMs: performance.now() - start, ttftMs: null as number | null };
            }
            const reader = res.body.getReader();
            let firstChunkSeen = false;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!firstChunkSeen && value && value.byteLength > 0) {
                ttftMs = performance.now() - start;
                firstChunkSeen = true;
              }
            }
            const completionMs = performance.now() - start;
            return { ok: true, durationMs: completionMs, ttftMs: firstChunkSeen ? ttftMs : completionMs };
          } catch {
            return { ok: false, durationMs: performance.now() - start, ttftMs: null as number | null };
          }
        },
      });
      measurements["o36-12-A-ai-contract"] = {
        samples: aiRuns.map((r) => (r.ok ? 1 : 0)),
      };
      measurements["o36-12-lat-ai-ttft"] = {
        samples: aiRuns.map((r) => r.ttftMs).filter((v): v is number => typeof v === "number"),
      };
      measurements["o36-12-lat-ai-completion"] = {
        samples: aiRuns.filter((r) => r.ok).map((r) => r.durationMs),
      };
    }
  }

  // Rows populated from sibling evidence files if produced during L1 (FP-J / FP-X)
  const journeysJPath = path.join(REPO_ROOT, "test-results", "final", "journeys-j.json");
  if (fs.existsSync(journeysJPath)) {
    try {
      const jData = JSON.parse(fs.readFileSync(journeysJPath, "utf8")) as {
        assessmentSubmitLatenciesMs?: number[];
        notificationFirstAttemptMs?: number[];
      };
      measurements["o36-4-assessment-submit"] = jData.assessmentSubmitLatenciesMs?.length
        ? { samples: jData.assessmentSubmitLatenciesMs }
        : { notExecutedReason: "Assessment submit latencies not emitted by journeys-j.json." };
      measurements["o36-9-notification-first-attempt"] = jData.notificationFirstAttemptMs?.length
        ? { samples: jData.notificationFirstAttemptMs }
        : { notExecutedReason: "Notification first-attempt delays not emitted by journeys-j.json." };
    } catch {
      measurements["o36-4-assessment-submit"] = { notExecutedReason: "Failed to parse journeys-j.json." };
      measurements["o36-9-notification-first-attempt"] = { notExecutedReason: "Failed to parse journeys-j.json." };
    }
  } else {
    measurements["o36-4-assessment-submit"] = { notExecutedReason: "journeys-j.json not present (run L1 FP-J first)." };
    measurements["o36-9-notification-first-attempt"] = { notExecutedReason: "journeys-j.json not present (run L1 FP-J first)." };
  }

  const lagSamplesPath = path.join(REPO_ROOT, "test-results", "final", "projection-lag-samples.json");
  if (fs.existsSync(lagSamplesPath)) {
    try {
      const lagData = JSON.parse(fs.readFileSync(lagSamplesPath, "utf8")) as {
        freshnessMs?: number[];
        projectionLagMs?: number[];
      };
      measurements["o36-6-freshness"] = { samples: lagData.freshnessMs ?? [] };
      measurements["o36-7-projection-lag"] = { samples: lagData.projectionLagMs ?? [] };
    } catch {
      measurements["o36-6-freshness"] = { notExecutedReason: "Failed to parse projection-lag-samples.json." };
      measurements["o36-7-projection-lag"] = { notExecutedReason: "Failed to parse projection-lag-samples.json." };
    }
  } else {
    measurements["o36-6-freshness"] = { notExecutedReason: "projection-lag-samples.json not present (run L1 FP-X first)." };
    measurements["o36-7-projection-lag"] = { notExecutedReason: "projection-lag-samples.json not present (run L1 FP-X first)." };
  }

  measurements["o36-8-queue-age"] = {
    notExecutedReason: "Notifications delivery worker does not expose oldest-work-age endpoint (G0-3).",
  };

  return buildPerfReportFromMeasurements({
    sampleCountTarget: samplesPerTarget,
    concurrency,
    measurementsByBudgetId: measurements,
  });
}

function parseArgValue(argv: readonly string[], flag: string): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === flag && i + 1 < argv.length) return argv[i + 1];
    if (argv[i].startsWith(`${flag}=`)) return argv[i].slice(flag.length + 1);
  }
  return undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes("--dry-run");
  const jsonOut = argv.includes("--json");
  const samplesRaw = parseArgValue(argv, "--samples");
  const concurrencyRaw = parseArgValue(argv, "--concurrency");
  const vitalsReportPath = parseArgValue(argv, "--vitals-report");
  const outPath =
    parseArgValue(argv, "--out") ??
    path.join(REPO_ROOT, "test-results", "final", "perf-budget.json");

  const samplesPerTarget = samplesRaw ? Number.parseInt(samplesRaw, 10) : DEFAULT_SAMPLES_PER_ROUTE;
  const concurrency = concurrencyRaw ? Number.parseInt(concurrencyRaw, 10) : DEFAULT_LOAD_CONCURRENCY;

  const report = await runPerfBudgetSuite({
    samplesPerTarget,
    concurrency,
    vitalsReportPath,
    dryRun,
  });

  if (!dryRun) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }

  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(
      `[final:perf] label=${report.label} status=${report.status} commit=${report.commit} budgets=${report.budgets.length}\n`,
    );
    for (const b of report.budgets) {
      const val = b.measuredValue !== null ? `${b.measuredValue.toFixed(2)}${b.unit}` : "N/A";
      process.stdout.write(
        `  - [${b.status}] ${b.source} (${b.kind}) ${b.name}: ${val} vs ${b.threshold}${b.unit} (n=${b.sampleCount})\n`,
      );
    }
  }

  const exitStatus: BudgetStatus[] = report.budgets.map((b) => b.status);
  if (process.env.KPSS_PERF_STRICT === "1" && exitStatus.some((s) => s === "MISS")) {
    process.exit(1);
  }
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[final:perf] FATAL: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
