/**
 * W8-N (WAVE8_EXECUTION_BRIEF §4 "W8-N", §3.6 item 4) — the PURE half of the local planner-api writer fence drill:
 * the fence identity, the catalog / probe classification, the per-route expectations, the `--unfence` refusal rule and
 * the verdict.
 *
 * No SQL text and no database client live here: every statement against the Planner database is in
 * `scripts/planner/lib/planner-fence-sql.ts`, outside the scanned runtime roots of
 * `scripts/check-core-runtime-boundaries.ts` (the W7-N placement, D-W7-28). This module only names the two fenced
 * business tables and the four catch-up tables as data.
 *
 * The fence is the W7-N mechanism: one statement-level `BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE` trigger per
 * table, `ENABLE ALWAYS` (it fires for the table owner and under `session_replication_role = replica`), raising
 * `PLANNER_AUTHORITY_MOVED`. It covers ONLY the two business tables `program_days` and `tasks`. The outbox, both
 * stream tables and the platform delivery table stay writable, so the Node relay's processed / failed marks and the
 * platform relay's delivery rows keep draining every fact committed before the fence (that catch-up is what the fence
 * is for). Every planner writer writes a business row before it emits, so a fenced write aborts before any outbox or
 * stream row and rolls back as a whole.
 *
 * Verdict rule (§M17.4 "ambiguous is not success"): `FENCED` only when (a) both business tables carry the fence
 * trigger in the exact expected shape and no catch-up table carries it, (b) the direct DB write probe raised
 * `PLANNER_AUTHORITY_MOVED` for every table and operation, and (c) a real negative mutation through EVERY public write
 * route of planner-api failed exactly as expected with the learner state and the database footprint unchanged, sent
 * only after (d) the API was shown to serve that same database (read-only), stopping at the first unexpected outcome.
 * Anything else — a timeout, a transport error, a missing probe target, an unexpected status, an accepted write — is
 * `NOT_FENCED`.
 */

/** The two Planner business tables the fence covers (WAVE8 §4 W8-N: "the two business tables only"). */
export const FENCED_PLANNER_TABLES = ["program_days", "tasks"] as const;
export type FencedPlannerTable = (typeof FENCED_PLANNER_TABLES)[number];

/**
 * The tables that MUST stay writable while fenced (relay catch-up): the source outbox (processed / failed marks), both
 * per-learner stream positions and the W8-T platform delivery table. A fence trigger on any of them is a mis-fence.
 */
export const CATCH_UP_TABLES = ["domain_outbox", "planner_stream", "planner_fact_stream", "domain_outbox_platform_delivery"] as const;
export type CatchUpTable = (typeof CATCH_UP_TABLES)[number];

/** The marker every fenced write raises (and the message the HTTP layer surfaces for unmasked routes). */
export const PLANNER_AUTHORITY_MOVED = "PLANNER_AUTHORITY_MOVED";
/** The trigger name installed on each of the two tables. */
export const FENCE_TRIGGER_NAME = "planner_authority_moved_fence";
/** The trigger function the two triggers execute. */
export const FENCE_FUNCTION_NAME = "planner_authority_moved_fence";

/**
 * `pg_trigger.tgtype` bits: ROW = 1, BEFORE = 2, INSERT = 4, DELETE = 8, UPDATE = 16, TRUNCATE = 32. The fence is ONE
 * statement-level BEFORE trigger for INSERT, UPDATE, DELETE and TRUNCATE (row bit clear): a statement-level trigger
 * fires even when the statement touches zero rows, so every attempted write raises, a no-op included.
 */
export const FENCE_TRIGGER_TGTYPE = 2 | 4 | 8 | 16 | 32;
/** `pg_trigger.tgenabled = 'A'` (`ENABLE ALWAYS`): fires for the owner and under `session_replication_role = replica`. */
export const FENCE_TRIGGER_ENABLED_ALWAYS = "A";

/**
 * The Spring-write marker (`--unfence` refuses once it exists). A single-purpose table in the Planner database that is
 * created only when an operator records that Spring has accepted an authoritative Planner write
 * (`fence-planner-writer --record-spring-write-marker`, a `W8-EXT-CUTOVER` step); no Wave 8 path records it.
 */
export const SPRING_WRITE_MARKER_TABLE = "planner_spring_write_marker";
export const SPRING_WRITE_MARKER_VALUE = "SPRING_WRITE_ACCEPTED";

/** The operations the direct DB write probe attempts on each table (each touches zero rows and is rolled back). */
export const DB_PROBE_OPERATIONS = ["INSERT", "UPDATE", "DELETE"] as const;
export type DbProbeOperation = (typeof DB_PROBE_OPERATIONS)[number];

/** SQLSTATEs that mean the server gave up waiting (lock_not_available, query_canceled / statement_timeout). */
const TIMEOUT_SQLSTATES = new Set(["55P03", "57014"]);

/** Printed by `--help` and in every fence / unfence / verify / marker report. */
export const PRE_AUTHORITY_DRILL_NOTICE =
  "LOCAL PRE-AUTHORITY DRILL ONLY (WAVE8 §3.6 item 4): this fence and its --unfence are valid only while Spring has " +
  "accepted no Planner write; --unfence refuses once the Spring-write marker exists. --unfence is NOT the cutover " +
  "rollback: after any authoritative Spring write, rollback is traffic fallback to the fenced planner-api, and " +
  "re-enabling planner-api as a writer needs the §M36 designed reverse-sync (W8-EXT-CUTOVER). Production fence runs " +
  "are W8-EXT-WRITER-FENCE.";

// ---------------------------------------------------------------------------------------------------------------------
// catalog
// ---------------------------------------------------------------------------------------------------------------------

/** One table's fence trigger as read from the catalog (`relationExists = false` when the table is absent). */
export interface FenceCatalogRow {
  readonly table: string;
  readonly relationExists: boolean;
  readonly triggerPresent: boolean;
  readonly enabled: string | null;
  readonly tgtype: number | null;
  readonly functionName: string | null;
}

export type FenceTableState = "FENCED" | "TABLE_MISSING" | "TRIGGER_MISSING" | "TRIGGER_NOT_ALWAYS_ENABLED" | "TRIGGER_WRONG_SHAPE";
/** A catch-up table must NOT carry the fence trigger (an absent table is reported, not a failure). */
export type CatchUpTableState = "WRITABLE" | "TABLE_MISSING" | "OVER_FENCED";

export interface FenceCatalogAssessment {
  readonly tables: ReadonlyArray<{ readonly table: FencedPlannerTable; readonly state: FenceTableState }>;
  readonly catchUpTables: ReadonlyArray<{ readonly table: CatchUpTable; readonly state: CatchUpTableState }>;
  readonly fencedTables: number;
  /** Both business tables fenced in the exact shape and no catch-up table fenced. */
  readonly complete: boolean;
}

export function classifyFenceCatalogRow(row: FenceCatalogRow | undefined): FenceTableState {
  if (!row || !row.relationExists) return "TABLE_MISSING";
  if (!row.triggerPresent) return "TRIGGER_MISSING";
  if (row.enabled !== FENCE_TRIGGER_ENABLED_ALWAYS) return "TRIGGER_NOT_ALWAYS_ENABLED";
  if (row.tgtype !== FENCE_TRIGGER_TGTYPE || row.functionName !== FENCE_FUNCTION_NAME) return "TRIGGER_WRONG_SHAPE";
  return "FENCED";
}

export function classifyCatchUpCatalogRow(row: FenceCatalogRow | undefined): CatchUpTableState {
  if (!row || !row.relationExists) return "TABLE_MISSING";
  return row.triggerPresent ? "OVER_FENCED" : "WRITABLE";
}

/** Assesses the catalog rows for the two fenced and the four catch-up tables; a table with no row counts as missing. */
export function assessFenceCatalog(rows: readonly FenceCatalogRow[]): FenceCatalogAssessment {
  const byTable = new Map(rows.map((r) => [r.table, r]));
  const tables = FENCED_PLANNER_TABLES.map((table) => ({ table, state: classifyFenceCatalogRow(byTable.get(table)) }));
  const catchUpTables = CATCH_UP_TABLES.map((table) => ({ table, state: classifyCatchUpCatalogRow(byTable.get(table)) }));
  const fencedTables = tables.filter((t) => t.state === "FENCED").length;
  const overFenced = catchUpTables.some((t) => t.state === "OVER_FENCED");
  return { tables, catchUpTables, fencedTables, complete: fencedTables === FENCED_PLANNER_TABLES.length && !overFenced };
}

/** The catalog state an `--unfence` must reach: no fence trigger on either business table, no catch-up table fenced. */
export function isUnfencedCatalog(assessment: FenceCatalogAssessment): boolean {
  return (
    assessment.tables.every((t) => t.state === "TRIGGER_MISSING") &&
    assessment.catchUpTables.every((t) => t.state !== "OVER_FENCED")
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// direct DB write probe
// ---------------------------------------------------------------------------------------------------------------------

/** What one zero-row probe statement did: it was accepted, or failed with a SQLSTATE / message. */
export type DbProbeObservation =
  | { readonly table: FencedPlannerTable; readonly operation: DbProbeOperation; readonly kind: "accepted" }
  | { readonly table: FencedPlannerTable; readonly operation: DbProbeOperation; readonly kind: "error"; readonly sqlState: string | null; readonly message: string };

export type DbProbeOutcome = "RAISED_FENCE" | "ACCEPTED" | "TIMEOUT" | "UNEXPECTED_ERROR";

export function classifyDbProbe(observation: DbProbeObservation): DbProbeOutcome {
  if (observation.kind === "accepted") return "ACCEPTED";
  if (observation.message.includes(PLANNER_AUTHORITY_MOVED)) return "RAISED_FENCE";
  if (observation.sqlState !== null && TIMEOUT_SQLSTATES.has(observation.sqlState)) return "TIMEOUT";
  return "UNEXPECTED_ERROR";
}

/** True iff the SQLSTATE means a server-side lock / statement timeout. */
export function isTimeoutSqlState(sqlState: string | null | undefined): boolean {
  return typeof sqlState === "string" && TIMEOUT_SQLSTATES.has(sqlState);
}

// ---------------------------------------------------------------------------------------------------------------------
// route probes
// ---------------------------------------------------------------------------------------------------------------------

/** The eight planner-api writers (`adapters/postgres-planner-repository.ts`); every one is reached by a route probe. */
export const PLANNER_WRITERS = [
  "setTaskStatus",
  "declareRestDay",
  "ensureProvisioned",
  "carryOverPendingTasks",
  "sealDay",
  "reconcileTasks",
  "appendTask",
  "importProgram",
] as const;
export type PlannerWriter = (typeof PLANNER_WRITERS)[number];

/**
 * How a fenced route is expected to fail (from the UNCHANGED route code, `routes/planner.ts`; W8-N edits no route and
 * no error mapping):
 *  - `FENCE_ERROR`: the repository error reaches the HTTP layer with its message, so the body carries
 *    {@link PLANNER_AUTHORITY_MOVED}; `expectedStatus` is 400 where the route rewraps the message as a bad request
 *    (rest day, append) and 500 where it propagates (`HttpServer.sendError`);
 *  - `MASKED_404`: `POST /v1/planner/tasks/:id/status` maps EVERY repository failure to 404 "Görev bulunamadı.", so the
 *    fence surfaces as 404. It counts as the expected failure only because the probe target was read back as existing
 *    before the call and the learner state and database footprint are identical after it.
 */
export type RouteFenceExpectation = "FENCE_ERROR" | "MASKED_404";

/** Which learner a probe acts as: the seeded drill learner, or a learner with NO program (only provisioning writes). */
export type ProbeLearner = "drill" | "fresh";

export interface FenceRouteProbe {
  readonly id: string;
  readonly writer: PlannerWriter;
  readonly method: "POST";
  readonly path: string;
  readonly learner: ProbeLearner;
  readonly expectation: RouteFenceExpectation;
  readonly expectedStatus: 400 | 404 | 500;
}

/**
 * Every user-reachable write route of planner-api, in send order: the probes that change nothing even when the service
 * is NOT fenced come first (a seal of a date the learner has no day for, a re-import of one exported day, a same-status
 * re-set), the writes that would change state last (reconcile, append, rest day, carryover, and provisioning a fresh
 * learner). `w8-planner-fence.test.ts` pins this list against the registered routes.
 */
export const FENCE_ROUTE_PROBES: readonly FenceRouteProbe[] = [
  { id: "day.seal", writer: "sealDay", method: "POST", path: "/v1/internal/planner/closing/:date/seal", learner: "drill", expectation: "FENCE_ERROR", expectedStatus: 500 },
  { id: "program.import", writer: "importProgram", method: "POST", path: "/v1/planner/import", learner: "drill", expectation: "FENCE_ERROR", expectedStatus: 500 },
  { id: "task.status", writer: "setTaskStatus", method: "POST", path: "/v1/planner/tasks/:id/status", learner: "drill", expectation: "MASKED_404", expectedStatus: 404 },
  { id: "task.reconcile", writer: "reconcileTasks", method: "POST", path: "/v1/planner/tasks/reconcile", learner: "drill", expectation: "FENCE_ERROR", expectedStatus: 500 },
  { id: "task.append", writer: "appendTask", method: "POST", path: "/v1/planner/tasks/append", learner: "drill", expectation: "FENCE_ERROR", expectedStatus: 400 },
  { id: "day.rest", writer: "declareRestDay", method: "POST", path: "/v1/planner/program-days/:id/rest", learner: "drill", expectation: "FENCE_ERROR", expectedStatus: 400 },
  { id: "day.carryover", writer: "carryOverPendingTasks", method: "POST", path: "/v1/internal/planner/closing/:date/carryover", learner: "drill", expectation: "FENCE_ERROR", expectedStatus: 500 },
  { id: "program.provision", writer: "ensureProvisioned", method: "POST", path: "/v1/planner/provisioning/ensure", learner: "fresh", expectation: "FENCE_ERROR", expectedStatus: 500 },
];

/**
 * Write routes the drill does NOT probe: they accept only a workload credential (no learner token can call them), and
 * their writer is probed through a user route above (`declareRestDay` through `day.rest`).
 */
export const SERVICE_ONLY_WRITE_ROUTES = ["POST /v1/internal/planner/program-days/:id/rest"] as const;

/** What one route probe observed. `stateUnchanged` is null when the after-read could not be made. */
export type RouteProbeObservation =
  | { readonly id: string; readonly kind: "no_target" }
  | { readonly id: string; readonly kind: "transport_failure"; readonly reason: "timeout" | "network_error" }
  | { readonly id: string; readonly kind: "response"; readonly status: number; readonly body: string; readonly stateUnchanged: boolean | null };

export type RouteProbeOutcome =
  | "REJECTED_BY_FENCE"
  | "REJECTED_MASKED"
  | "WRITE_ACCEPTED"
  | "STATE_CHANGED"
  | "UNEXPECTED_REJECTION"
  | "AMBIGUOUS_TRANSPORT"
  | "NO_TARGET"
  | "NOT_RUN";

export const EXPECTED_ROUTE_OUTCOMES: ReadonlySet<RouteProbeOutcome> = new Set(["REJECTED_BY_FENCE", "REJECTED_MASKED"]);

/**
 * Route probes STOP at the first probe whose outcome is not expected: a service that accepts one write is not fenced,
 * and the remaining (more state-changing) probes would only write more. They are reported `NOT_RUN`.
 */
export function shouldStopRouteProbes(outcome: RouteProbeOutcome): boolean {
  return !EXPECTED_ROUTE_OUTCOMES.has(outcome);
}

export function classifyRouteProbe(probe: FenceRouteProbe, observation: RouteProbeObservation): RouteProbeOutcome {
  if (observation.kind === "no_target") return "NO_TARGET";
  if (observation.kind === "transport_failure") return "AMBIGUOUS_TRANSPORT";
  if (observation.status >= 200 && observation.status < 300) return "WRITE_ACCEPTED";
  if (observation.stateUnchanged !== true) return "STATE_CHANGED";
  if (probe.expectation === "MASKED_404") {
    return observation.status === 404 ? "REJECTED_MASKED" : "UNEXPECTED_REJECTION";
  }
  const marked = observation.status === probe.expectedStatus && observation.body.includes(PLANNER_AUTHORITY_MOVED);
  return marked ? "REJECTED_BY_FENCE" : "UNEXPECTED_REJECTION";
}

// ---------------------------------------------------------------------------------------------------------------------
// API ↔ DB binding (route probes run only against the database the DB side proved fenced)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Whether the running planner-api serves the database given as `--planner-db-url`, judged read-only BEFORE any route
 * probe from the drill learner's export: every exported day and task id is found in that database, all of them belong
 * to ONE learner, and that learner's day / task counts equal the export's.
 *  - `MATCHED`     — route probes may run;
 *  - `MISMATCH`    — the API serves another database (or another state): no route probe (it would write to an
 *                    unfenced database), verdict `NOT_FENCED`;
 *  - `UNPROVEN`    — the export held no id (no drill rows) or could not be read: no route probe;
 *  - `NOT_CHECKED` — the DB side was not proven fenced, so neither the binding nor the routes were checked.
 * A byte-identical copy of the database behind the API cannot be told apart read-only; the stop-at-first-unexpected
 * rule ({@link shouldStopRouteProbes}) and the non-mutating first probes bound that residual case.
 */
export type ApiDbBindingState = "MATCHED" | "MISMATCH" | "UNPROVEN" | "NOT_CHECKED";

export interface ApiDbBindingObservation {
  readonly exportedDays: number;
  readonly exportedTasks: number;
  /** How many exported ids (days + tasks) were looked up in the database. */
  readonly exportedIds: number;
  /** How many of them the database holds. */
  readonly foundIds: number;
  /** Distinct learners owning the found rows. */
  readonly owners: number;
  /** The single owner's day / task counts in the database (null when `owners !== 1`). */
  readonly ownerRows: { readonly days: number; readonly tasks: number } | null;
}

export function assessApiDbBinding(observation: ApiDbBindingObservation | null): Exclude<ApiDbBindingState, "NOT_CHECKED"> {
  if (observation === null || observation.exportedIds === 0) return "UNPROVEN";
  if (observation.foundIds !== observation.exportedIds || observation.owners !== 1 || observation.ownerRows === null) return "MISMATCH";
  return observation.ownerRows.days === observation.exportedDays && observation.ownerRows.tasks === observation.exportedTasks ? "MATCHED" : "MISMATCH";
}

// ---------------------------------------------------------------------------------------------------------------------
// database footprint (the "no row, outbox or stream change" half of a route probe)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Database-wide facts read before and after every route probe. Counts and digests only: no identifier leaves the
 * database. `newOutboxRows` counts outbox rows created since the probe run started (so a relay marking or pruning older
 * rows does not count as a change); the stream sums are null when the table is absent.
 */
export interface DbFootprint {
  readonly dayRows: number;
  readonly taskRows: number;
  readonly dayDigest: string;
  readonly taskDigest: string;
  readonly newOutboxRows: number;
  readonly plannerStreamSum: number | null;
  readonly plannerFactStreamSum: number | null;
}

export function sameFootprint(a: DbFootprint | null, b: DbFootprint | null): boolean {
  if (a === null || b === null) return false;
  return (
    a.dayRows === b.dayRows &&
    a.taskRows === b.taskRows &&
    a.dayDigest === b.dayDigest &&
    a.taskDigest === b.taskDigest &&
    a.newOutboxRows === b.newOutboxRows &&
    a.plannerStreamSum === b.plannerStreamSum &&
    a.plannerFactStreamSum === b.plannerFactStreamSum
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// verdict
// ---------------------------------------------------------------------------------------------------------------------

export type FenceVerdict = "FENCED" | "NOT_FENCED";

export interface FenceVerdictInput {
  readonly catalog: FenceCatalogAssessment | null;
  readonly dbProbes: ReadonlyArray<{ readonly table: FencedPlannerTable; readonly operation: DbProbeOperation; readonly outcome: DbProbeOutcome }>;
  readonly routeProbes: ReadonlyArray<{ readonly id: string; readonly outcome: RouteProbeOutcome }>;
  /** Whether the API serves the probed database; anything but `MATCHED` is not success. */
  readonly binding: ApiDbBindingState;
  /** A failure that prevented a complete check (connection refused, catalog unreadable …). */
  readonly errors?: readonly string[];
}

export interface FenceVerdictReport {
  readonly verdict: FenceVerdict;
  readonly reasons: readonly string[];
}

/**
 * `FENCED` only when the catalog is complete (both tables fenced, no catch-up table fenced), every DB probe raised the
 * fence, the API was bound to the probed database and every route failed exactly as expected.
 */
export function decideFenceVerdict(input: FenceVerdictInput): FenceVerdictReport {
  const reasons: string[] = [...(input.errors ?? []).map((e) => `ERROR: ${e}`)];

  if (input.catalog === null) reasons.push("CATALOG_UNREAD");
  else {
    for (const t of input.catalog.tables) if (t.state !== "FENCED") reasons.push(`CATALOG ${t.table}: ${t.state}`);
    for (const t of input.catalog.catchUpTables) if (t.state === "OVER_FENCED") reasons.push(`CATCH_UP ${t.table}: OVER_FENCED`);
  }

  for (const table of FENCED_PLANNER_TABLES) {
    for (const operation of DB_PROBE_OPERATIONS) {
      const probe = input.dbProbes.find((p) => p.table === table && p.operation === operation);
      if (!probe) reasons.push(`DB_PROBE ${table} ${operation}: NOT_RUN`);
      else if (probe.outcome !== "RAISED_FENCE") reasons.push(`DB_PROBE ${table} ${operation}: ${probe.outcome}`);
    }
  }

  if (input.binding !== "MATCHED") reasons.push(`API_DB_BINDING: ${input.binding}`);

  for (const route of FENCE_ROUTE_PROBES) {
    const probe = input.routeProbes.find((p) => p.id === route.id);
    if (!probe) reasons.push(`ROUTE ${route.id}: NOT_RUN`);
    else if (!EXPECTED_ROUTE_OUTCOMES.has(probe.outcome)) reasons.push(`ROUTE ${route.id}: ${probe.outcome}`);
  }

  return { verdict: reasons.length === 0 ? "FENCED" : "NOT_FENCED", reasons };
}

// ---------------------------------------------------------------------------------------------------------------------
// fence install / remove outcome and the --unfence refusal
// ---------------------------------------------------------------------------------------------------------------------

export type FenceChangeOutcome = "APPLIED" | "NOT_APPLIED_TIMEOUT" | "NOT_APPLIED_ERROR" | "STATE_UNKNOWN" | "REFUSED_SPRING_WRITE_MARKER";

/**
 * Classifies a failed install / remove transaction: a server-side lock or statement timeout rolled it back (nothing
 * changed); a connection lost mid-way leaves the state unknown (the commit may or may not have landed — run
 * `verify-planner-fence`); anything else rolled back.
 */
export function classifyFenceChangeFailure(sqlState: string | null | undefined, connectionLost: boolean): Exclude<FenceChangeOutcome, "APPLIED" | "REFUSED_SPRING_WRITE_MARKER"> {
  if (isTimeoutSqlState(sqlState)) return "NOT_APPLIED_TIMEOUT";
  if (connectionLost) return "STATE_UNKNOWN";
  return "NOT_APPLIED_ERROR";
}

/** The Spring-write marker as read (under a share lock) inside the `--unfence` transaction. */
export interface SpringWriteMarkerObservation {
  readonly markerTablePresent: boolean;
  /** Marker rows found (0 when the table is absent). */
  readonly markerRows: number;
}

/**
 * `--unfence` may proceed only while NO Spring-write marker exists: once Spring has accepted an authoritative Planner
 * write, re-enabling planner-api as a writer is the §M36 reverse-sync (W8-EXT-CUTOVER), never this drill.
 */
export function decideUnfence(marker: SpringWriteMarkerObservation): "PROCEED" | "REFUSE_SPRING_WRITE_MARKER" {
  return marker.markerTablePresent && marker.markerRows > 0 ? "REFUSE_SPRING_WRITE_MARKER" : "PROCEED";
}

// ---------------------------------------------------------------------------------------------------------------------
// formatting
// ---------------------------------------------------------------------------------------------------------------------

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Serializes a drill report as one JSON document; refuses (throws) if any UUID-shaped value would be printed. */
export function formatFenceReport(report: Record<string, unknown>): string {
  const text = JSON.stringify(report, null, 2);
  if (UUID_RE.test(text)) throw new Error("fence report refused: it would print an identifier");
  return text;
}
