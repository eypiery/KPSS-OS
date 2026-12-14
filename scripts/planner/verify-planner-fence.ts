/**
 * W8-N (WAVE8_EXECUTION_BRIEF §4 "W8-N") — verify the local planner-api writer fence. The verdict is `FENCED` only when
 * BOTH negatives hold (§M17.4 "ambiguous is not success"):
 *
 *  1. the DB side: the catalog shows the fence trigger on both business tables (`program_days`, `tasks`;
 *     statement-level, BEFORE INSERT/UPDATE/DELETE/TRUNCATE, ENABLE ALWAYS), on none of the four catch-up tables, and a
 *     direct zero-row write probe (INSERT / UPDATE / DELETE … WHERE false, always rolled back) raises
 *     `PLANNER_AUTHORITY_MOVED` on both tables;
 *  2. the service side: a REAL negative mutation through EVERY user-reachable write route of the running planner-api
 *     (as the drill learner whose bearer token is read from `--token-file`; provisioning as a learner with NO program,
 *     `--fresh-token-file`) fails exactly as expected, and after every call the learner's export is byte-identical and
 *     the database footprint (both business tables' row counts and content digests, outbox rows created since the run
 *     started, both stream sums) is unchanged.
 *
 * A timeout, a transport error, a missing probe target, an unexpected status or an accepted write is `NOT_FENCED`.
 * The route probes write for real when the service is not fenced, so they are guarded:
 *  - they run only after the DB side proved the fence;
 *  - and only when a read-only binding check shows the running API serves THAT database (every day / task id of the
 *    drill learner's export is in `--planner-db-url`, owned by one learner whose day / task counts equal the export's);
 *  - the probes that change nothing even unfenced go first (a seal of a date the learner has no day for, a re-import of
 *    one exported day, a same-status re-set), and the run stops at the first unexpected outcome (the rest `NOT_RUN`).
 *
 * Drill prerequisites (seeded before fencing): the drill learner has a program with at least one `bekliyor` task, one
 * `tamamlandi` `soru_cozumu` task with a target its progress total does not reach (so reconcile writes), a non-rest day
 * with a next day, a day with a carry-eligible `bekliyor` task whose next day has room, and a day with fewer than 100
 * tasks; the fresh learner has no program day. A probe without its target is `NO_TARGET` → `NOT_FENCED`.
 * Note: `POST /v1/planner/provisioning/ensure` calls the settings service (`ensureDefaultSettings`, errors ignored)
 * before the repository; that call is outside the Planner database and outside this drill.
 * The report prints statuses and counts only — no learner, day or task identifier.
 *
 * Usage:
 *   npx tsx scripts/planner/verify-planner-fence.ts --planner-db-url postgres://…@127.0.0.1:<port>/<db>
 *     --planner-api-url http://127.0.0.1:<port> --token-file <drill learner token file>
 *     --fresh-token-file <token file of a learner with no program> [--request-timeout-ms n]
 *
 * Exit codes: 0 = FENCED; 1 = NOT_FENCED; 2 = refused (arguments, non-local URL, unreadable token file).
 * LOCAL PRE-AUTHORITY DRILL ONLY — see PRE_AUTHORITY_DRILL_NOTICE.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { PROGRAM_FIRST_DATE } from "@kpss/planner-program";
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
  type FencedPlannerTable,
  type FenceRouteProbe,
  type RouteProbeObservation,
  type RouteProbeOutcome,
} from "../../src/lib/migration/planner/planner-fence";
import {
  openLocalPlannerDb,
  probeDirectWrites,
  readApiDbBinding,
  readDbFootprint,
  readDbNow,
  readFenceCatalog,
} from "./lib/planner-fence-sql";

export const EXIT_FENCED = 0;
export const EXIT_NOT_FENCED = 1;
export const EXIT_REFUSED = 2;
export const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
/** `PLANNER_DAY_TASK_LIMIT` (`domain/day-task-capacity.ts`): a day at the limit takes no appended / carried task. */
const DAY_TASK_LIMIT = 100;

export const VERIFY_USAGE = [
  "Usage: verify-planner-fence --planner-db-url <local postgres URL> --planner-api-url <http://loopback:port>",
  "                            --token-file <drill learner bearer token file>",
  "                            --fresh-token-file <bearer token file of a learner with no program> [--request-timeout-ms n]",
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
    throw new VerifyCliRefusedError(`--planner-api-url refused: ${reason}. Only a LOCAL planner-api is allowed.`);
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
  readonly plannerDbUrl: string;
  readonly plannerApiUrl: string;
  readonly token: string;
  readonly freshToken: string;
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
  let plannerDbUrl: string | undefined;
  let plannerApiUrl: string | undefined;
  let tokenFile: string | undefined;
  let freshTokenFile: string | undefined;
  let requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--help":
        return "help";
      case "--planner-db-url":
        plannerDbUrl = argv[++i];
        break;
      case "--planner-api-url":
        plannerApiUrl = argv[++i];
        break;
      case "--token-file":
        tokenFile = argv[++i];
        break;
      case "--fresh-token-file":
        freshTokenFile = argv[++i];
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
  if (!plannerDbUrl) throw new VerifyCliRefusedError("--planner-db-url is required");
  const apiUrl = assertLoopbackApiUrl(plannerApiUrl);
  const token = readToken(tokenFile, "--token-file");
  const freshToken = readToken(freshTokenFile, "--fresh-token-file");
  if (token === freshToken) throw new VerifyCliRefusedError("--fresh-token-file must belong to a different learner than --token-file");
  return { plannerDbUrl, plannerApiUrl: apiUrl, token, freshToken, requestTimeoutMs };
}

// ---------------------------------------------------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------------------------------------------------

type HttpResult = { kind: "response"; status: number; body: string } | { kind: "transport_failure"; reason: "timeout" | "network_error" };

async function http(options: VerifyCliOptions, token: string, method: string, path: string, body?: unknown): Promise<HttpResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.requestTimeoutMs);
  try {
    const res = await fetch(`${options.plannerApiUrl}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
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

export interface ExportTask {
  readonly id: string;
  readonly type: string;
  readonly status: string;
  readonly targetQuestions: number | null;
  readonly cancelNote: string | null;
  readonly carryCount: number;
}

export interface ExportDay {
  readonly id: string;
  readonly date: string;
  readonly dayNumber: number;
  readonly isRestDay: boolean;
  readonly tasks: readonly ExportTask[];
}

export interface LearnerExport {
  readonly days: readonly ExportDay[];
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

/** The learner's full program (days + tasks) through the export read, and its fingerprint. */
async function readLearnerState(options: VerifyCliOptions, token: string): Promise<{ data: LearnerExport; fingerprint: string } | null> {
  const res = await http(options, token, "GET", "/v1/planner/export");
  if (res.kind !== "response" || res.status !== 200) return null;
  try {
    const parsed = JSON.parse(res.body) as { days?: unknown };
    if (!Array.isArray(parsed.days) || !parsed.days.every((d) => d !== null && typeof d === "object" && Array.isArray((d as { tasks?: unknown }).tasks))) return null;
    return { data: parsed as unknown as LearnerExport, fingerprint: createHash("sha256").update(canonicalJson(parsed)).digest("hex") };
  } catch {
    return null;
  }
}

const carryEligible = (t: ExportTask) =>
  t.status === "bekliyor" && t.carryCount < 2 && !(t.type === "soru_cozumu" && t.targetQuestions !== null);
const pendingSoruWithTarget = (d: ExportDay) => d.tasks.some((t) => t.status === "bekliyor" && t.type === "soru_cozumu" && t.targetQuestions !== null);

/**
 * The concrete path and body of one probe, or null when the learner has no target for it. Each body is one the
 * UNFENCED service would execute a write statement for (the first three change nothing even then).
 */
export function buildRouteRequest(probe: FenceRouteProbe, drill: LearnerExport, fresh: LearnerExport | null): { path: string; body: unknown } | null {
  const days = drill.days;
  const byNumber = new Map(days.map((d) => [d.dayNumber, d]));
  switch (probe.id) {
    case "day.seal": {
      // a date the learner has no day for: the seal UPDATE runs and matches zero rows (a statement-level trigger fires)
      const taken = new Set(days.map((d) => d.date));
      for (let day = 1; day <= 28; day++) {
        const date = `2000-01-${String(day).padStart(2, "0")}`;
        if (!taken.has(date)) return { path: `/v1/internal/planner/closing/${date}/seal`, body: {} };
      }
      return null;
    }
    case "program.import":
      return days.length > 0 ? { path: probe.path, body: { days: [days[0]] } } : null;
    case "task.status": {
      const tasks = days.flatMap((d) => d.tasks);
      const pending = tasks.find((t) => t.status === "bekliyor");
      if (pending) return { path: `/v1/planner/tasks/${encodeURIComponent(pending.id)}/status`, body: { status: "bekliyor" } };
      const cancelled = tasks.find((t) => t.status === "iptal" && typeof t.cancelNote === "string" && t.cancelNote.trim() && t.cancelNote.length <= 500);
      if (cancelled) return { path: `/v1/planner/tasks/${encodeURIComponent(cancelled.id)}/status`, body: { status: "iptal", cancelNote: cancelled.cancelNote } };
      const done = tasks.find((t) => t.status === "tamamlandi");
      return done ? { path: `/v1/planner/tasks/${encodeURIComponent(done.id)}/status`, body: { status: "tamamlandi" } } : null;
    }
    case "task.reconcile": {
      const t = days.flatMap((d) => d.tasks).find((x) => x.status === "tamamlandi" && x.type === "soru_cozumu" && (x.targetQuestions ?? 0) > 0);
      return t ? { path: probe.path, body: { taskIds: [t.id] } } : null;
    }
    case "task.append": {
      const d = days.find((x) => x.tasks.length < DAY_TASK_LIMIT);
      return d ? { path: probe.path, body: { type: "tekrar", title: "W8-N fence drill probe", date: d.date } } : null;
    }
    case "day.rest": {
      const d = days.find((x) => !x.isRestDay && byNumber.has(x.dayNumber + 1));
      return d ? { path: `/v1/planner/program-days/${encodeURIComponent(d.id)}/rest`, body: {} } : null;
    }
    case "day.carryover": {
      const candidates = days.filter((d) => {
        const next = byNumber.get(d.dayNumber + 1);
        return next !== undefined && next.tasks.length < DAY_TASK_LIMIT && d.tasks.some(carryEligible);
      });
      const d = candidates.find((x) => !pendingSoruWithTarget(x)) ?? candidates[0];
      return d ? { path: `/v1/internal/planner/closing/${d.date}/carryover`, body: {} } : null;
    }
    case "program.provision":
      return fresh !== null && fresh.days.length === 0 ? { path: probe.path, body: { provisioningDate: PROGRAM_FIRST_DATE } } : null;
    default:
      return null;
  }
}

/** The exported day and task ids, and their counts. */
export function exportBindingInput(state: LearnerExport): { dayIds: string[]; taskIds: string[] } {
  return {
    dayIds: state.days.map((d) => d.id).filter((id): id is string => typeof id === "string"),
    taskIds: state.days.flatMap((d) => d.tasks.map((t) => t.id)).filter((id): id is string => typeof id === "string"),
  };
}

export type RouteProbeResult = { id: string; outcome: RouteProbeOutcome; status: number | null };

export interface RouteProbeContext {
  readonly drill: { data: LearnerExport; fingerprint: string } | null;
  readonly fresh: { data: LearnerExport; fingerprint: string } | null;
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
    const token = probe.learner === "fresh" ? options.freshToken : options.token;
    const before = probe.learner === "fresh" ? context.fresh : context.drill;
    let observation: RouteProbeObservation;
    const request = context.drill ? buildRouteRequest(probe, context.drill.data, context.fresh?.data ?? null) : null;
    if (context.drill === null || before === null || initialFootprint === null) {
      observation = { id: probe.id, kind: "transport_failure", reason: "network_error" };
    } else if (request === null) {
      observation = { id: probe.id, kind: "no_target" };
    } else {
      const res = await http(options, token, probe.method, request.path, request.body);
      if (res.kind === "transport_failure") {
        observation = { id: probe.id, kind: "transport_failure", reason: res.reason };
      } else {
        const after = await readLearnerState(options, token);
        const footprint = await context.footprint();
        const unchanged = after === null || footprint === null ? null : after.fingerprint === before.fingerprint && sameFootprint(initialFootprint, footprint);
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
  let sql: ReturnType<typeof openLocalPlannerDb>;
  try {
    options = parseVerifyArgs(argv);
    if (options === "help") return { exitCode: EXIT_FENCED, verdict: null, output: VERIFY_USAGE };
    sql = openLocalPlannerDb(options.plannerDbUrl);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, verdict: null, output: `REFUSED: ${(err as Error).message}\n\n${VERIFY_USAGE}` };
  }

  const errors: string[] = [];
  let catalog: FenceCatalogAssessment | null = null;
  let dbProbes: Array<{ table: FencedPlannerTable; operation: DbProbeOperation; outcome: DbProbeOutcome }> = [];
  let dbFenced = false;
  let binding: ApiDbBindingState = "NOT_CHECKED";
  let drill: Awaited<ReturnType<typeof readLearnerState>> = null;
  let fresh: Awaited<ReturnType<typeof readLearnerState>> = null;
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
        drill = await readLearnerState(options, options.token);
        fresh = await readLearnerState(options, options.freshToken);
        if (drill === null) {
          binding = assessApiDbBinding(null);
        } else {
          const ids = exportBindingInput(drill.data);
          binding = assessApiDbBinding({
            exportedDays: ids.dayIds.length,
            exportedTasks: ids.taskIds.length,
            exportedIds: ids.dayIds.length + ids.taskIds.length,
            ...(await readApiDbBinding(sql, ids)),
          });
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
        fresh,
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
    tool: "w8-verify-planner-fence",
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
