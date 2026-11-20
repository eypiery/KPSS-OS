/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N") — verify the local progress-api writer fence. The verdict is `FENCED` only when
 * BOTH negatives hold (§M17.4 "ambiguous is not success"):
 *
 *  1. the DB side: the catalog shows the fence trigger on all five Learning tables (statement-level, BEFORE
 *     INSERT/UPDATE/DELETE/TRUNCATE, ENABLE ALWAYS) and a direct zero-row write probe (INSERT / UPDATE / DELETE … WHERE
 *     false, always rolled back) raises `LEARNING_AUTHORITY_MOVED` on every table;
 *  2. the service side: a REAL negative mutation through EVERY write route of the running progress-api (as the drill
 *     learner whose bearer token is read from `--token-file`) fails as expected, and the learner's full export is
 *     byte-identical (minus `exportedAt`) after every call.
 *
 * A timeout, a transport error, a missing probe target, an unexpected status or an accepted write is `NOT_FENCED`.
 * The route probes write for real when the service is not fenced, so they are guarded three ways:
 *  - they run only after the DB side proved the fence;
 *  - and only when a read-only binding check shows the running API serves THAT database (every row id of the drill
 *    learner's export is in `--progress-db-url`, owned by one learner whose per-table row counts equal the export's;
 *    `apiDbBinding` in the report);
 *  - they stop at the first unexpected outcome (creates / updates are sent first; the import, the cron and the deletes
 *    last), the rest reported `NOT_RUN`.
 * Any probe not run is `NOT_RUN` and the verdict is `NOT_FENCED`.
 *
 * Drill prerequisite: the drill learner owns at least one study session, one wrong answer and one `aktif` review item
 * (seeded before fencing); otherwise the affected probes are `NO_TARGET` and the verdict is `NOT_FENCED`.
 * The report prints statuses and counts only — no learner, row or topic identifier.
 *
 * Usage:
 *   npx tsx scripts/learning/verify-progress-fence.ts --progress-db-url postgres://…@127.0.0.1:<port>/<db>
 *     --progress-api-url http://127.0.0.1:<port> --token-file <file holding the drill learner's bearer token>
 *     [--request-timeout-ms n]
 *
 * Exit codes: 0 = FENCED; 1 = NOT_FENCED; 2 = refused (arguments, non-local URL, unreadable token file).
 * LOCAL PRE-AUTHORITY DRILL ONLY — see PRE_AUTHORITY_DRILL_NOTICE.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { CANONICAL_TOPICS } from "@kpss/curriculum";
import {
  FENCE_ROUTE_PROBES,
  PRE_AUTHORITY_DRILL_NOTICE,
  assessApiDbBinding,
  assessFenceCatalog,
  classifyDbProbe,
  classifyRouteProbe,
  decideFenceVerdict,
  formatFenceReport,
  shouldStopRouteProbes,
  type ApiDbBindingState,
  type DbProbeOperation,
  type DbProbeOutcome,
  type FenceCatalogAssessment,
  type FencedProgressTable,
  type FenceRouteProbe,
  type RouteProbeObservation,
  type RouteProbeOutcome,
} from "../../src/lib/migration/learning/progress-fence";
import { openLocalProgressDb, probeDirectWrites, readApiDbBinding, readFenceCatalog, type ExportedRowIds } from "./lib/progress-fence-sql";

export const EXIT_FENCED = 0;
export const EXIT_NOT_FENCED = 1;
export const EXIT_REFUSED = 2;
export const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;

export const VERIFY_USAGE = [
  "Usage: verify-progress-fence --progress-db-url <local postgres URL> --progress-api-url <http://loopback:port>",
  "                             --token-file <drill learner bearer token file> [--request-timeout-ms n]",
  "",
  PRE_AUTHORITY_DRILL_NOTICE,
].join("\n");

export class VerifyCliRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VerifyCliRefusedError";
  }
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Accepts only `http://<loopback>[:port]` with no path beyond `/`, credentials, query or fragment. */
export function assertLoopbackApiUrl(url: string | undefined): string {
  const refuse = (reason: string): never => {
    throw new VerifyCliRefusedError(`--progress-api-url refused: ${reason}. Only a LOCAL progress-api is allowed.`);
  };
  if (!url || !url.trim()) return refuse("not set");
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return refuse("not a URL");
  }
  if (parsed.protocol !== "http:") return refuse("not an http:// URL");
  if (!LOOPBACK.has(parsed.hostname.toLowerCase())) return refuse("non-loopback host");
  if (parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.pathname !== "/" && parsed.pathname !== "")) {
    return refuse("credentials, a path, a query or a fragment");
  }
  return parsed.origin;
}

export interface VerifyCliOptions {
  readonly progressDbUrl: string;
  readonly progressApiUrl: string;
  readonly token: string;
  readonly requestTimeoutMs: number;
}

export function parseVerifyArgs(argv: readonly string[]): VerifyCliOptions | "help" {
  let progressDbUrl: string | undefined;
  let progressApiUrl: string | undefined;
  let tokenFile: string | undefined;
  let requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--help":
        return "help";
      case "--progress-db-url":
        progressDbUrl = argv[++i];
        break;
      case "--progress-api-url":
        progressApiUrl = argv[++i];
        break;
      case "--token-file":
        tokenFile = argv[++i];
        break;
      case "--request-timeout-ms": {
        const v = argv[++i];
        if (v === undefined || !/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 600_000) {
          throw new VerifyCliRefusedError("--request-timeout-ms needs an integer in 1..600000");
        }
        requestTimeoutMs = Number(v);
        break;
      }
      default:
        throw new VerifyCliRefusedError(`unknown argument ${JSON.stringify(arg)}`);
    }
  }
  if (!progressDbUrl) throw new VerifyCliRefusedError("--progress-db-url is required");
  const apiUrl = assertLoopbackApiUrl(progressApiUrl);
  if (!tokenFile) throw new VerifyCliRefusedError("--token-file is required");
  let token: string;
  try {
    token = fs.readFileSync(tokenFile, "utf8").trim();
  } catch {
    throw new VerifyCliRefusedError("--token-file is not readable");
  }
  if (!token || /\s/.test(token)) throw new VerifyCliRefusedError("--token-file must hold exactly one bearer token");
  return { progressDbUrl, progressApiUrl: apiUrl, token, requestTimeoutMs };
}

// ---------------------------------------------------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------------------------------------------------

type HttpResult = { kind: "response"; status: number; body: string } | { kind: "transport_failure"; reason: "timeout" | "network_error" };

async function http(options: VerifyCliOptions, method: string, path: string, body?: unknown): Promise<HttpResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.requestTimeoutMs);
  try {
    const res = await fetch(`${options.progressApiUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${options.token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    return { kind: "response", status: res.status, body: text };
  } catch (err) {
    return { kind: "transport_failure", reason: controller.signal.aborted || (err as Error)?.name === "AbortError" ? "timeout" : "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

interface LearnerExport {
  readonly userTopicProgress: Array<{ topicId: string }>;
  readonly wrongAnswers: Array<{
    id: string; subjectId: string; topicId: string; source?: string | null; difficulty: string;
    mistakeReason: string; correctReasoning: string; tags: string[]; photoPath?: string | null;
  }>;
  readonly srItems: Array<{ id: string; refType: string; topicId?: string | null; status: string }>;
  readonly srReviews: unknown[];
  readonly studySessions: Array<{
    id: string; subjectId: string; topicId: string; taskId?: string | null; questionCount: number;
    correct: number; wrong: number; blank: number; durationMin?: number | null; source?: string | null;
  }>;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The learner's full Progress state (all five datasets) through the export read, and its fingerprint. */
async function readLearnerState(options: VerifyCliOptions): Promise<{ data: LearnerExport; fingerprint: string } | null> {
  const res = await http(options, "GET", "/v1/progress/export");
  if (res.kind !== "response" || res.status !== 200) return null;
  try {
    const parsed = JSON.parse(res.body) as Record<string, unknown>;
    const { exportedAt: _exportedAt, ...state } = parsed;
    void _exportedAt;
    const data = state as unknown as LearnerExport;
    if (!Array.isArray(data.studySessions) || !Array.isArray(data.wrongAnswers) || !Array.isArray(data.srItems)) return null;
    return { data, fingerprint: createHash("sha256").update(canonicalJson(state)).digest("hex") };
  } catch {
    return null;
  }
}

/** The concrete path and body of one probe for this learner, or null when the learner has no target for it. */
export function buildRouteRequest(probe: FenceRouteProbe, state: LearnerExport): { path: string; body?: unknown } | null {
  const session = state.studySessions[0];
  const wrong = state.wrongAnswers[0];
  const active = state.srItems.find((i) => i.status === "aktif");
  const canonical = CANONICAL_TOPICS[0];
  const sessionBody = (s: NonNullable<typeof session>) => ({
    subjectId: s.subjectId, topicId: s.topicId, taskId: s.taskId ?? null, questionCount: s.questionCount,
    correct: s.correct, wrong: s.wrong, blank: s.blank, durationMin: s.durationMin ?? null, source: s.source ?? null,
  });
  const wrongBody = (w: NonNullable<typeof wrong>) => ({
    subjectId: w.subjectId, topicId: w.topicId, source: w.source ?? null, difficulty: w.difficulty,
    mistakeReason: w.mistakeReason, correctReasoning: w.correctReasoning, tags: w.tags,
  });
  switch (probe.id) {
    case "study-session.create":
      return { path: probe.path, body: { subjectId: canonical.subjectKey, topicId: canonical.key, questionCount: 1, correct: 1, wrong: 0, blank: 0 } };
    case "study-session.update":
      return session ? { path: `/v1/study-sessions/${encodeURIComponent(session.id)}`, body: sessionBody(session) } : null;
    case "study-session.delete":
      return session ? { path: `/v1/study-sessions/${encodeURIComponent(session.id)}` } : null;
    case "wrong-answer.create":
      return {
        path: probe.path,
        body: { subjectId: canonical.subjectKey, topicId: canonical.key, mistakeReason: "w7-fence-drill", correctReasoning: "w7-fence-drill" },
      };
    case "wrong-answer.update":
      return wrong ? { path: `/v1/wrong-answers/${encodeURIComponent(wrong.id)}`, body: wrongBody(wrong) } : null;
    case "wrong-answer.photo":
      return wrong ? { path: `/v1/wrong-answers/${encodeURIComponent(wrong.id)}/photo`, body: { photoPath: wrong.photoPath ?? null } } : null;
    case "wrong-answer.delete":
      return wrong ? { path: `/v1/wrong-answers/${encodeURIComponent(wrong.id)}` } : null;
    case "review.submit":
      return active ? { path: probe.path, body: { srItemId: active.id, result: "kismen" } } : null;
    case "topic.complete": {
      const topicId = state.userTopicProgress[0]?.topicId ?? canonical.key;
      return { path: `/v1/progress/topics/${encodeURIComponent(topicId)}/complete` };
    }
    case "progress.import": {
      const { userTopicProgress, wrongAnswers, srItems, srReviews, studySessions } = state;
      return { path: probe.path, body: { userTopicProgress, wrongAnswers, srItems, srReviews, studySessions } };
    }
    case "cron.mastery": {
      // the cron writes only for a learner with a session, a konu item or a topic row; otherwise it returns before any write
      const hasInput = state.studySessions.length > 0 || state.userTopicProgress.length > 0 || state.srItems.some((i) => i.refType === "konu");
      return hasInput ? { path: probe.path, body: {} } : null;
    }
    default:
      return null;
  }
}

/** The exported row ids per table (string `id` fields only) and the exported row count of all five tables. */
export function exportBindingInput(state: LearnerExport): { ids: ExportedRowIds; exportedRows: Record<FencedProgressTable, number> } {
  const idsOf = (rows: unknown): string[] =>
    Array.isArray(rows) ? rows.map((r) => (r as { id?: unknown })?.id).filter((id): id is string => typeof id === "string") : [];
  const len = (rows: unknown): number => (Array.isArray(rows) ? rows.length : -1);
  return {
    ids: {
      study_sessions: idsOf(state.studySessions),
      wrong_answers: idsOf(state.wrongAnswers),
      sr_items: idsOf(state.srItems),
      sr_reviews: idsOf(state.srReviews),
    },
    exportedRows: {
      study_sessions: len(state.studySessions),
      wrong_answers: len(state.wrongAnswers),
      sr_items: len(state.srItems),
      sr_reviews: len(state.srReviews),
      user_topic_progress: len(state.userTopicProgress),
    },
  };
}

export type RouteProbeResult = { id: string; outcome: RouteProbeOutcome; status: number | null };

/**
 * Runs the route probes in {@link FENCE_ROUTE_PROBES} order (creates / updates first; the import, the cron and the deletes
 * last); each probe's after-state is compared with `initial` (the state read before the first one). It STOPS at the
 * first probe whose outcome is not expected (`shouldStopRouteProbes`): the remaining probes are reported `NOT_RUN`, so a
 * service that is not fenced receives at most one write.
 */
export async function runRouteProbes(
  options: VerifyCliOptions,
  initial: { data: LearnerExport; fingerprint: string } | null,
): Promise<RouteProbeResult[]> {
  const results: RouteProbeResult[] = [];
  let stopped = false;
  for (const probe of FENCE_ROUTE_PROBES) {
    if (stopped) {
      results.push({ id: probe.id, outcome: "NOT_RUN", status: null });
      continue;
    }
    let observation: RouteProbeObservation;
    const request = initial ? buildRouteRequest(probe, initial.data) : null;
    if (initial === null) {
      observation = { id: probe.id, kind: "transport_failure", reason: "network_error" };
    } else if (request === null) {
      observation = { id: probe.id, kind: "no_target" };
    } else {
      const res = await http(options, probe.method, request.path, request.body);
      if (res.kind === "transport_failure") {
        observation = { id: probe.id, kind: "transport_failure", reason: res.reason };
      } else {
        const after = await readLearnerState(options);
        observation = { id: probe.id, kind: "response", status: res.status, body: res.body, stateUnchanged: after === null ? null : after.fingerprint === initial.fingerprint };
      }
    }
    const outcome = classifyRouteProbe(probe, observation);
    results.push({ id: probe.id, outcome, status: observation.kind === "response" ? observation.status : null });
    if (shouldStopRouteProbes(outcome)) stopped = true;
  }
  return results;
}

// ---------------------------------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------------------------------

export interface VerifyCliRun {
  readonly exitCode: number;
  readonly verdict: "FENCED" | "NOT_FENCED" | null;
  readonly output: string;
}

export async function runVerifyCli(argv: readonly string[]): Promise<VerifyCliRun> {
  let options: VerifyCliOptions | "help";
  let sql: ReturnType<typeof openLocalProgressDb>;
  try {
    options = parseVerifyArgs(argv);
    if (options === "help") return { exitCode: EXIT_FENCED, verdict: null, output: VERIFY_USAGE };
    sql = openLocalProgressDb(options.progressDbUrl);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, verdict: null, output: `REFUSED: ${(err as Error).message}\n\n${VERIFY_USAGE}` };
  }

  const errors: string[] = [];
  let catalog: FenceCatalogAssessment | null = null;
  let dbProbes: Array<{ table: FencedProgressTable; operation: DbProbeOperation; outcome: DbProbeOutcome }> = [];
  let dbFenced = false;
  let binding: ApiDbBindingState = "NOT_CHECKED";
  let initial: Awaited<ReturnType<typeof readLearnerState>> = null;
  try {
    catalog = assessFenceCatalog(await readFenceCatalog(sql));
    dbProbes = (await probeDirectWrites(sql)).map((o) => ({ table: o.table, operation: o.operation, outcome: classifyDbProbe(o) }));
    dbFenced = catalog.complete && dbProbes.length > 0 && dbProbes.every((p) => p.outcome === "RAISED_FENCE");
    if (dbFenced) {
      // read-only: does the running API serve THIS database? Route probes write, so they run only when it does.
      initial = await readLearnerState(options);
      if (initial === null) {
        binding = assessApiDbBinding(null);
      } else {
        const { ids, exportedRows } = exportBindingInput(initial.data);
        const exportedIds = ids.study_sessions.length + ids.wrong_answers.length + ids.sr_items.length + ids.sr_reviews.length;
        binding = assessApiDbBinding({ exportedRows, exportedIds, ...(await readApiDbBinding(sql, ids)) });
      }
    }
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    errors.push(`DB side unreadable${typeof code === "string" ? ` (${code})` : ""}`);
    dbFenced = false;
    if (binding === "MATCHED") binding = "UNPROVEN";
  } finally {
    await sql.end({ timeout: 5 });
  }

  const routeProbesRun = dbFenced && binding === "MATCHED";
  const routeProbes: RouteProbeResult[] = routeProbesRun
    ? await runRouteProbes(options, initial)
    : FENCE_ROUTE_PROBES.map((p) => ({ id: p.id, outcome: "NOT_RUN" as RouteProbeOutcome, status: null }));

  const decision = decideFenceVerdict({
    catalog,
    dbProbes,
    routeProbes,
    binding,
    errors,
  });
  const report = {
    tool: "w7-verify-progress-fence",
    verdict: decision.verdict,
    reasons: decision.reasons,
    catalog: catalog === null ? "UNREAD" : catalog.tables,
    dbProbes,
    apiDbBinding: binding,
    routeProbes,
    routeProbesRun,
    notice: PRE_AUTHORITY_DRILL_NOTICE,
  };
  return { exitCode: decision.verdict === "FENCED" ? EXIT_FENCED : EXIT_NOT_FENCED, verdict: decision.verdict, output: formatFenceReport(report) };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runVerifyCli(process.argv.slice(2)).then(
    (run) => {
      process.stdout.write(`${run.output}\n`);
      process.exit(run.exitCode);
    },
    (error: unknown) => {
      console.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
      process.exit(EXIT_NOT_FENCED);
    },
  );
}
