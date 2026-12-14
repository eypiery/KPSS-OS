/**
 * W9-N (WAVE9_EXECUTION_BRIEF §4 "W9-N") — verify the local exams-api writer fence. The verdict is `FENCED` only when
 * BOTH negatives hold (§M17.4 "ambiguous is not success"):
 *
 *  1. the DB side: the catalog shows the fence trigger on all three business tables (`exams`, `exam_subject_results`,
 *     `exam_topic_results`; statement-level, BEFORE INSERT/UPDATE/DELETE/TRUNCATE, ENABLE ALWAYS), on neither of the two
 *     catch-up tables (`domain_outbox`, `exams_stream`), and a direct zero-row write probe (INSERT / UPDATE / DELETE
 *     ... WHERE false, always rolled back) raises `ASSESSMENT_AUTHORITY_MOVED` on all three tables;
 *  2. the service side: a REAL negative mutation through EVERY write route of the running exams-api (as the drill
 *     learner whose bearer token is read from `--token-file`) fails as expected, and after every call the learner's
 *     export (minus `exportedAt`) is byte-identical and the database footprint (row counts and content digests of all
 *     three business tables, outbox rows created since the run started, `exams_stream` sum) is unchanged.
 *
 * A timeout, a transport error, a missing probe target, an unexpected status or an accepted write is `NOT_FENCED`.
 * The route probes write for real when the service is not fenced, so they are guarded:
 *  - they run only after the DB side proved the fence;
 *  - and only when a read-only binding check shows the running API serves THAT database (every exam / subject-result /
 *    topic-result id of the drill learner's export is in `--exams-db-url`, owned by one learner whose counts equal the
 *    export's);
 *  - the non-mutating 0-row update probe goes first, delete goes last, and the run stops at the first unexpected outcome
 *    (the rest `NOT_RUN`).
 *
 * Drill prerequisite (seeded before fencing): the drill learner has at least one exam (with subject results) in the
 * database. The report prints statuses and counts only — no learner, exam, subject or topic identifier.
 *
 * Usage:
 *   npx tsx scripts/assessment/verify-exams-fence.ts --exams-db-url postgres://...@127.0.0.1:<port>/<db>
 *     --exams-api-url http://127.0.0.1:<port> --token-file <drill learner token file> [--request-timeout-ms n]
 *
 * Exit codes: 0 = FENCED; 1 = NOT_FENCED; 2 = refused (arguments, non-local URL, unreadable token file).
 * LOCAL PRE-AUTHORITY DRILL ONLY — see PRE_AUTHORITY_DRILL_NOTICE.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import {
  FENCE_ROUTE_PROBES,
  PRE_AUTHORITY_DRILL_NOTICE,
  assessApiDbBinding,
  assessFenceCatalog,
  classifyDbProbe,
  classifyRouteProbe,
  decideFenceVerdict,
  formatFenceReport,
  sameFootprint,
  shouldStopRouteProbes,
  type ApiDbBindingState,
  type DbFootprint,
  type DbProbeOperation,
  type DbProbeOutcome,
  type FenceCatalogAssessment,
  type FencedExamsTable,
  type FenceRouteProbe,
  type RouteProbeObservation,
  type RouteProbeOutcome,
} from "../../src/lib/migration/assessment/exams-fence";
import {
  openLocalExamsDb,
  probeDirectWrites,
  readApiDbBinding,
  readDbFootprint,
  readDbNow,
  readFenceCatalog,
  type ExportedExamsIds,
} from "./lib/exams-fence-sql";

export const EXIT_FENCED = 0;
export const EXIT_NOT_FENCED = 1;
export const EXIT_REFUSED = 2;
export const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;

export const VERIFY_USAGE = [
  "Usage: verify-exams-fence --exams-db-url <local postgres URL> --exams-api-url <http://loopback:port>",
  "                          --token-file <drill learner bearer token file> [--request-timeout-ms n]",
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
    throw new VerifyCliRefusedError(`--exams-api-url refused: ${reason}. Only a LOCAL exams-api is allowed.`);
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
  readonly examsDbUrl: string;
  readonly examsApiUrl: string;
  readonly token: string;
  readonly requestTimeoutMs: number;
}

function readToken(file: string | undefined, flag: string): string {
  if (!file) throw new VerifyCliRefusedError(`${flag} is required`);
  let token: string;
  try {
    token = fs.readFileSync(file, "utf8").trim();
  } catch {
    throw new VerifyCliRefusedError(`${flag} is not readable`);
  }
  if (!token || /\s/.test(token)) throw new VerifyCliRefusedError(`${flag} must hold exactly one bearer token`);
  return token;
}

export function parseVerifyArgs(argv: readonly string[]): VerifyCliOptions | "help" {
  let examsDbUrl: string | undefined;
  let examsApiUrl: string | undefined;
  let tokenFile: string | undefined;
  let requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--help":
        return "help";
      case "--exams-db-url":
        examsDbUrl = argv[++i];
        break;
      case "--exams-api-url":
        examsApiUrl = argv[++i];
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
  if (!examsDbUrl) throw new VerifyCliRefusedError("--exams-db-url is required");
  const apiUrl = assertLoopbackApiUrl(examsApiUrl);
  const token = readToken(tokenFile, "--token-file");
  return { examsDbUrl, examsApiUrl: apiUrl, token, requestTimeoutMs };
}

// ---------------------------------------------------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------------------------------------------------

type HttpResult = { kind: "response"; status: number; body: string } | { kind: "transport_failure"; reason: "timeout" | "network_error" };

async function http(options: VerifyCliOptions, method: string, path: string, body?: unknown): Promise<HttpResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.requestTimeoutMs);
  try {
    const res = await fetch(`${options.examsApiUrl}${path}`, {
      method,
      headers: { authorization: `Bearer ${options.token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    return { kind: "response", status: res.status, body: await res.text() };
  } catch (err) {
    return { kind: "transport_failure", reason: controller.signal.aborted || (err as Error)?.name === "AbortError" ? "timeout" : "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

export interface ExportExam {
  readonly id: string;
  readonly date: string;
  readonly name: string;
  readonly publisher: string | null;
  readonly type: string;
  readonly durationMin: number | null;
  readonly totalQuestions: number;
  readonly note: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ExportSubjectResult {
  readonly id: string;
  readonly examId: string;
  readonly subjectId: string;
  readonly correct: number;
  readonly wrong: number;
  readonly blank: number;
  readonly net: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ExportTopicResult {
  readonly id: string;
  readonly examId: string;
  readonly topicId: string;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly blankCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LearnerExport {
  readonly exams: readonly ExportExam[];
  readonly examSubjectResults: readonly ExportSubjectResult[];
  readonly examTopicResults: readonly ExportTopicResult[];
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The learner's full Exams state through the export read (minus `exportedAt`), and its fingerprint. */
async function readLearnerState(options: VerifyCliOptions): Promise<{ data: LearnerExport; fingerprint: string } | null> {
  const res = await http(options, "GET", "/v1/exams/export");
  if (res.kind !== "response" || res.status !== 200) return null;
  try {
    const parsed = JSON.parse(res.body) as Record<string, unknown>;
    const { exportedAt: _exportedAt, ...state } = parsed;
    void _exportedAt;
    const data = state as unknown as LearnerExport;
    if (!Array.isArray(data.exams) || !Array.isArray(data.examSubjectResults) || !Array.isArray(data.examTopicResults)) {
      return null;
    }
    return { data, fingerprint: createHash("sha256").update(canonicalJson(state)).digest("hex") };
  } catch {
    return null;
  }
}

/**
 * The concrete path and body of one probe, or null when the learner has no target for it. The first probe (`exam.update`)
 * targets a synthetic exam id not present in the learner's export, so even unfenced it matches zero rows.
 */
export function buildRouteRequest(probe: FenceRouteProbe, drill: LearnerExport): { path: string; body?: unknown } | null {
  switch (probe.id) {
    case "exam.update": {
      const taken = new Set(drill.exams.map((e) => e.id.toLowerCase()));
      for (let i = 1; i <= 50; i++) {
        const candidate = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
        if (!taken.has(candidate)) {
          return {
            path: `/v1/exams/${candidate}`,
            body: {
              name: "W9-N fence drill probe",
              type: "genel_deneme",
              totalQuestions: 1,
              subjectResults: [{ subjectId: "turkce", correct: 1, wrong: 0, blank: 0 }],
            },
          };
        }
      }
      return null;
    }
    case "exam.create":
      return {
        path: probe.path,
        body: {
          date: "2026-07-15",
          name: "W9-N fence drill probe",
          type: "genel_deneme",
          totalQuestions: 1,
          subjectResults: [{ subjectId: "turkce", correct: 1, wrong: 0, blank: 0 }],
        },
      };
    case "exam.import":
      return drill.exams.length > 0
        ? {
            path: probe.path,
            body: {
              exams: drill.exams,
              examSubjectResults: drill.examSubjectResults,
              examTopicResults: drill.examTopicResults,
            },
          }
        : null;
    case "exam.delete":
      return drill.exams.length > 0 ? { path: `/v1/exams/${encodeURIComponent(drill.exams[0].id)}` } : null;
    default:
      return null;
  }
}

/** The exported exam, subject-result and topic-result ids, and their counts. */
export function exportBindingInput(state: LearnerExport): { ids: ExportedExamsIds; exportedRows: Record<FencedExamsTable, number> } {
  const idsOf = (rows: readonly { id?: unknown }[]): string[] =>
    rows.map((r) => r?.id).filter((id): id is string => typeof id === "string");
  return {
    ids: {
      examIds: idsOf(state.exams),
      subjectResultIds: idsOf(state.examSubjectResults),
      topicResultIds: idsOf(state.examTopicResults),
    },
    exportedRows: {
      exams: state.exams.length,
      exam_subject_results: state.examSubjectResults.length,
      exam_topic_results: state.examTopicResults.length,
    },
  };
}

export type RouteProbeResult = { id: string; outcome: RouteProbeOutcome; status: number | null };

export interface RouteProbeContext {
  readonly drill: { data: LearnerExport; fingerprint: string } | null;
  /** Reads the database footprint; null when it cannot be read. */
  readonly footprint: () => Promise<DbFootprint | null>;
}

/**
 * Runs the route probes in {@link FENCE_ROUTE_PROBES} order; each probe's after-state (the acting learner's export and
 * the database footprint) is compared with the state read before the first probe. It STOPS at the first probe whose
 * outcome is not expected: the remaining probes are reported `NOT_RUN`.
 */
export async function runRouteProbes(options: VerifyCliOptions, context: RouteProbeContext): Promise<RouteProbeResult[]> {
  const results: RouteProbeResult[] = [];
  const initialFootprint = await context.footprint();
  let stopped = false;
  for (const probe of FENCE_ROUTE_PROBES) {
    if (stopped) {
      results.push({ id: probe.id, outcome: "NOT_RUN", status: null });
      continue;
    }
    let observation: RouteProbeObservation;
    const request = context.drill ? buildRouteRequest(probe, context.drill.data) : null;
    if (context.drill === null || initialFootprint === null) {
      observation = { id: probe.id, kind: "transport_failure", reason: "network_error" };
    } else if (request === null) {
      observation = { id: probe.id, kind: "no_target" };
    } else {
      const res = await http(options, probe.method, request.path, request.body);
      if (res.kind === "transport_failure") {
        observation = { id: probe.id, kind: "transport_failure", reason: res.reason };
      } else {
        const after = await readLearnerState(options);
        const footprint = await context.footprint();
        const unchanged =
          after === null || footprint === null
            ? null
            : after.fingerprint === context.drill.fingerprint && sameFootprint(initialFootprint, footprint);
        observation = { id: probe.id, kind: "response", status: res.status, body: res.body, stateUnchanged: unchanged };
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
  let sql: ReturnType<typeof openLocalExamsDb>;
  try {
    options = parseVerifyArgs(argv);
    if (options === "help") return { exitCode: EXIT_FENCED, verdict: null, output: VERIFY_USAGE };
    sql = openLocalExamsDb(options.examsDbUrl);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, verdict: null, output: `REFUSED: ${(err as Error).message}\n\n${VERIFY_USAGE}` };
  }

  const errors: string[] = [];
  let catalog: FenceCatalogAssessment | null = null;
  let dbProbes: Array<{ table: FencedExamsTable; operation: DbProbeOperation; outcome: DbProbeOutcome }> = [];
  let dbFenced = false;
  let binding: ApiDbBindingState = "NOT_CHECKED";
  let drill: Awaited<ReturnType<typeof readLearnerState>> = null;
  let since: string | null = null;
  let routeProbes: RouteProbeResult[] = FENCE_ROUTE_PROBES.map((p) => ({ id: p.id, outcome: "NOT_RUN" as RouteProbeOutcome, status: null }));
  let routeProbesRun = false;
  try {
    try {
      catalog = assessFenceCatalog(await readFenceCatalog(sql));
      dbProbes = (await probeDirectWrites(sql)).map((o) => ({ table: o.table, operation: o.operation, outcome: classifyDbProbe(o) }));
      dbFenced = catalog.complete && dbProbes.length > 0 && dbProbes.every((p) => p.outcome === "RAISED_FENCE");
      if (dbFenced) {
        // read-only: does the running API serve THIS database? Route probes write, so they run only when it does.
        drill = await readLearnerState(options);
        if (drill === null) {
          binding = assessApiDbBinding(null);
        } else {
          const { ids, exportedRows } = exportBindingInput(drill.data);
          const exportedIds = ids.examIds.length + ids.subjectResultIds.length + ids.topicResultIds.length;
          binding = assessApiDbBinding({ exportedRows, exportedIds, ...(await readApiDbBinding(sql, ids)) });
        }
        since = await readDbNow(sql);
      }
    } catch (err) {
      const code = (err as { code?: unknown })?.code;
      errors.push(`DB side unreadable${typeof code === "string" ? ` (${code})` : ""}`);
      dbFenced = false;
      if (binding === "MATCHED") binding = "UNPROVEN";
    }

    routeProbesRun = dbFenced && binding === "MATCHED" && since !== null;
    if (routeProbesRun) {
      const s = sql;
      const sinceAt = since!;
      routeProbes = await runRouteProbes(options, {
        drill,
        footprint: async () => {
          try {
            return await readDbFootprint(s, sinceAt);
          } catch {
            return null;
          }
        },
      });
    }
  } finally {
    await sql.end({ timeout: 5 });
  }

  const decision = decideFenceVerdict({ catalog, dbProbes, routeProbes, binding, errors });
  const report = {
    tool: "w9-verify-exams-fence",
    verdict: decision.verdict,
    reasons: decision.reasons,
    catalog: catalog === null ? "UNREAD" : catalog.tables,
    catchUpTables: catalog === null ? "UNREAD" : catalog.catchUpTables,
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
