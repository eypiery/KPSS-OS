/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N", §3.6 item 4) — the PURE half of the local progress-api writer fence drill:
 * the fence identity, the catalog / probe classification, the per-route expectations and the verdict.
 *
 * No SQL text and no database client live here: every statement against the Progress database is in
 * `scripts/learning/lib/progress-fence-sql.ts`, outside the scanned runtime roots of
 * `scripts/check-core-runtime-boundaries.ts` (D-W7-28). This module only names the five fenced tables as data.
 *
 * Verdict rule (§M17.4 "ambiguous is not success"): `FENCED` only when (a) every one of the five tables carries the
 * fence trigger in the exact expected shape, (b) the direct DB write probe raised `LEARNING_AUTHORITY_MOVED` for every
 * table and operation, and (c) a real negative mutation through EVERY public write route of progress-api failed as
 * expected with the learner state unchanged, sent only after (d) the API was shown to serve that same database
 * (`assessApiDbBinding`, read-only), stopping at the first unexpected outcome. Anything else — a timeout, a transport error, a missing probe target, an
 * unexpected status, an accepted write — is `NOT_FENCED`.
 */

/** The five Learning tables of the Progress database (T4: the full row state of all five learner datasets). */
export const FENCED_PROGRESS_TABLES = [
  "study_sessions",
  "wrong_answers",
  "sr_items",
  "sr_reviews",
  "user_topic_progress",
] as const;
export type FencedProgressTable = (typeof FENCED_PROGRESS_TABLES)[number];

/** The marker every fenced write raises (and the message prefix the HTTP layer surfaces for unmasked routes). */
export const LEARNING_AUTHORITY_MOVED = "LEARNING_AUTHORITY_MOVED";
/** The trigger name installed on each of the five tables. */
export const FENCE_TRIGGER_NAME = "learning_authority_moved_fence";
/** The trigger function the five triggers execute. */
export const FENCE_FUNCTION_NAME = "learning_authority_moved_fence";

/**
 * `pg_trigger.tgtype` bits: ROW = 1, BEFORE = 2, INSERT = 4, DELETE = 8, UPDATE = 16, TRUNCATE = 32. The fence is ONE
 * statement-level BEFORE trigger for INSERT, UPDATE, DELETE and TRUNCATE (row bit clear): a statement-level trigger
 * fires even when the statement touches zero rows, so every attempted write raises, a no-op included.
 */
export const FENCE_TRIGGER_TGTYPE = 2 | 4 | 8 | 16 | 32;
/** `pg_trigger.tgenabled = 'A'` (`ENABLE ALWAYS`): fires for the owner and under `session_replication_role = replica`. */
export const FENCE_TRIGGER_ENABLED_ALWAYS = "A";

/** The operations the direct DB write probe attempts on each table (each touches zero rows and is rolled back). */
export const DB_PROBE_OPERATIONS = ["INSERT", "UPDATE", "DELETE"] as const;
export type DbProbeOperation = (typeof DB_PROBE_OPERATIONS)[number];

/** SQLSTATEs that mean the server gave up waiting (lock_not_available, query_canceled / statement_timeout). */
const TIMEOUT_SQLSTATES = new Set(["55P03", "57014"]);

/** Printed by `--help` and in every fence / unfence / verify report. */
export const PRE_AUTHORITY_DRILL_NOTICE =
  "LOCAL PRE-AUTHORITY DRILL ONLY (WAVE7 §3.6 item 4): this fence and its --unfence are valid only while Spring has " +
  "accepted no Learning write. --unfence is NOT the §M17.4 rollback: after any authoritative Spring write, rollback is " +
  "traffic fallback to the fenced progress-api, and re-enabling progress-api as a writer needs the §M36 designed " +
  "reverse-sync (W7-EXT-CUTOVER). Production fence runs are W7-EXT-WRITER-FENCE.";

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

export interface FenceCatalogAssessment {
  readonly tables: ReadonlyArray<{ readonly table: FencedProgressTable; readonly state: FenceTableState }>;
  readonly fencedTables: number;
  readonly complete: boolean;
}

export function classifyFenceCatalogRow(row: FenceCatalogRow | undefined): FenceTableState {
  if (!row || !row.relationExists) return "TABLE_MISSING";
  if (!row.triggerPresent) return "TRIGGER_MISSING";
  if (row.enabled !== FENCE_TRIGGER_ENABLED_ALWAYS) return "TRIGGER_NOT_ALWAYS_ENABLED";
  if (row.tgtype !== FENCE_TRIGGER_TGTYPE || row.functionName !== FENCE_FUNCTION_NAME) return "TRIGGER_WRONG_SHAPE";
  return "FENCED";
}

/** Assesses the catalog rows for the five tables; a table with no row counts as missing. */
export function assessFenceCatalog(rows: readonly FenceCatalogRow[]): FenceCatalogAssessment {
  const byTable = new Map(rows.map((r) => [r.table, r]));
  const tables = FENCED_PROGRESS_TABLES.map((table) => ({ table, state: classifyFenceCatalogRow(byTable.get(table)) }));
  const fencedTables = tables.filter((t) => t.state === "FENCED").length;
  return { tables, fencedTables, complete: fencedTables === FENCED_PROGRESS_TABLES.length };
}

// ---------------------------------------------------------------------------------------------------------------------
// direct DB write probe
// ---------------------------------------------------------------------------------------------------------------------

/** What one zero-row probe statement did: it was accepted, or failed with a SQLSTATE / message. */
export type DbProbeObservation =
  | { readonly table: FencedProgressTable; readonly operation: DbProbeOperation; readonly kind: "accepted" }
  | { readonly table: FencedProgressTable; readonly operation: DbProbeOperation; readonly kind: "error"; readonly sqlState: string | null; readonly message: string };

export type DbProbeOutcome = "RAISED_FENCE" | "ACCEPTED" | "TIMEOUT" | "UNEXPECTED_ERROR";

export function classifyDbProbe(observation: DbProbeObservation): DbProbeOutcome {
  if (observation.kind === "accepted") return "ACCEPTED";
  if (observation.message.includes(LEARNING_AUTHORITY_MOVED)) return "RAISED_FENCE";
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

/**
 * How a fenced route is expected to fail:
 *  - `FENCE_ERROR_500`: the repository error propagates; the service answers 500 with the raised message, which carries
 *    {@link LEARNING_AUTHORITY_MOVED};
 *  - `MASKED_404`: the route maps EVERY repository failure to 404 (`routes/study-sessions.ts` PUT / DELETE wrap the call
 *    in `try { … } catch { throw createNotFoundError(…) }`), so the fence surfaces as 404. It counts as the expected
 *    failure only because the probe target was read back as existing before the call and the learner state is
 *    byte-identical after it; a 500 carrying the marker is accepted as well.
 */
export type RouteFenceExpectation = "FENCE_ERROR_500" | "MASKED_404";

export interface FenceRouteProbe {
  readonly id: string;
  readonly method: "POST" | "PUT" | "DELETE";
  readonly path: string;
  readonly expectation: RouteFenceExpectation;
}

/**
 * Every write route of progress-api (the user routes plus the internal cron mastery route, which accepts the learner's
 * own token). The two `batch-total-questions` POSTs are reads and are not probed; `w7-progress-fence.test.ts` pins this
 * list against the registered routes.
 */
export const FENCE_ROUTE_PROBES: readonly FenceRouteProbe[] = [
  { id: "study-session.create", method: "POST", path: "/v1/study-sessions", expectation: "FENCE_ERROR_500" },
  { id: "study-session.update", method: "PUT", path: "/v1/study-sessions/:id", expectation: "MASKED_404" },
  { id: "wrong-answer.create", method: "POST", path: "/v1/wrong-answers", expectation: "FENCE_ERROR_500" },
  { id: "wrong-answer.update", method: "PUT", path: "/v1/wrong-answers/:id", expectation: "FENCE_ERROR_500" },
  { id: "wrong-answer.photo", method: "PUT", path: "/v1/wrong-answers/:id/photo", expectation: "FENCE_ERROR_500" },
  { id: "review.submit", method: "POST", path: "/v1/reviews/submit", expectation: "FENCE_ERROR_500" },
  { id: "topic.complete", method: "POST", path: "/v1/progress/topics/:topicId/complete", expectation: "FENCE_ERROR_500" },
  { id: "progress.import", method: "PUT", path: "/v1/progress/import", expectation: "FENCE_ERROR_500" },
  { id: "cron.mastery", method: "POST", path: "/v1/internal/progress/cron/mastery", expectation: "FENCE_ERROR_500" },
  { id: "study-session.delete", method: "DELETE", path: "/v1/study-sessions/:id", expectation: "MASKED_404" },
  { id: "wrong-answer.delete", method: "DELETE", path: "/v1/wrong-answers/:id", expectation: "FENCE_ERROR_500" },
];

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
 * Route probes are sent in {@link FENCE_ROUTE_PROBES} order (creates / updates first, the import, the cron and the
 * deletes last) and STOP at the first probe whose outcome is not expected: a service that accepts one write is not
 * fenced, and the remaining (more destructive) probes would only write more. They are reported `NOT_RUN`.
 */
export function shouldStopRouteProbes(outcome: RouteProbeOutcome): boolean {
  return !EXPECTED_ROUTE_OUTCOMES.has(outcome);
}

// ---------------------------------------------------------------------------------------------------------------------
// API ↔ DB binding (route probes run only against the database the DB side proved fenced)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Whether the running progress-api serves the database given as `--progress-db-url`, judged read-only BEFORE any route
 * probe from the drill learner's export: every exported row id is found in that database, all of them belong to ONE
 * learner, and that learner's row count per table equals the export's.
 *  - `MATCHED`     — route probes may run;
 *  - `MISMATCH`    — the API serves another database (or another state): route probes are NOT run (they would write
 *                    to an unfenced database), verdict `NOT_FENCED`;
 *  - `UNPROVEN`    — the export held no row id (no drill rows) or could not be read: route probes are NOT run;
 *  - `NOT_CHECKED` — the DB side was not proven fenced, so neither the binding nor the routes were checked.
 * A byte-identical copy of the database behind the API cannot be told apart read-only; the stop-at-first-unexpected
 * rule ({@link shouldStopRouteProbes}) bounds that residual case to one non-destructive create.
 */
export type ApiDbBindingState = "MATCHED" | "MISMATCH" | "UNPROVEN" | "NOT_CHECKED";

export interface ApiDbBindingObservation {
  /** Row count per table in the API export of the drill learner. */
  readonly exportedRows: Readonly<Record<FencedProgressTable, number>>;
  /** How many exported row ids were looked up in the database. */
  readonly exportedIds: number;
  /** How many of them the database holds. */
  readonly foundIds: number;
  /** Distinct learners owning the found rows. */
  readonly owners: number;
  /** The single owner's row count per table in the database (null when `owners !== 1`). */
  readonly ownerRows: Readonly<Record<FencedProgressTable, number>> | null;
}

export function assessApiDbBinding(observation: ApiDbBindingObservation | null): Exclude<ApiDbBindingState, "NOT_CHECKED"> {
  if (observation === null || observation.exportedIds === 0) return "UNPROVEN";
  if (observation.foundIds !== observation.exportedIds || observation.owners !== 1 || observation.ownerRows === null) return "MISMATCH";
  const ownerRows = observation.ownerRows;
  return FENCED_PROGRESS_TABLES.every((t) => ownerRows[t] === observation.exportedRows[t]) ? "MATCHED" : "MISMATCH";
}

export function classifyRouteProbe(probe: FenceRouteProbe, observation: RouteProbeObservation): RouteProbeOutcome {
  if (observation.kind === "no_target") return "NO_TARGET";
  if (observation.kind === "transport_failure") return "AMBIGUOUS_TRANSPORT";
  if (observation.status >= 200 && observation.status < 300) return "WRITE_ACCEPTED";
  if (observation.stateUnchanged !== true) return "STATE_CHANGED";
  const marked = observation.status === 500 && observation.body.includes(LEARNING_AUTHORITY_MOVED);
  if (marked) return "REJECTED_BY_FENCE";
  if (probe.expectation === "MASKED_404" && observation.status === 404) return "REJECTED_MASKED";
  return "UNEXPECTED_REJECTION";
}

// ---------------------------------------------------------------------------------------------------------------------
// verdict
// ---------------------------------------------------------------------------------------------------------------------

export type FenceVerdict = "FENCED" | "NOT_FENCED";

export interface FenceVerdictInput {
  readonly catalog: FenceCatalogAssessment | null;
  readonly dbProbes: ReadonlyArray<{ readonly table: FencedProgressTable; readonly operation: DbProbeOperation; readonly outcome: DbProbeOutcome }>;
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
 * `FENCED` only when the catalog is complete, every DB probe raised the fence, the API was bound to the probed database
 * and every route failed as expected.
 */
export function decideFenceVerdict(input: FenceVerdictInput): FenceVerdictReport {
  const reasons: string[] = [...(input.errors ?? []).map((e) => `ERROR: ${e}`)];

  if (input.catalog === null) reasons.push("CATALOG_UNREAD");
  else for (const t of input.catalog.tables) if (t.state !== "FENCED") reasons.push(`CATALOG ${t.table}: ${t.state}`);

  for (const table of FENCED_PROGRESS_TABLES) {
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
// fence install outcome
// ---------------------------------------------------------------------------------------------------------------------

export type FenceChangeOutcome = "APPLIED" | "NOT_APPLIED_TIMEOUT" | "NOT_APPLIED_ERROR" | "STATE_UNKNOWN";

/**
 * Classifies a failed install / remove transaction: a server-side lock or statement timeout rolled it back (nothing
 * changed); a connection lost mid-way leaves the state unknown (the commit may or may not have landed — run
 * `verify-progress-fence`); anything else rolled back.
 */
export function classifyFenceChangeFailure(sqlState: string | null | undefined, connectionLost: boolean): FenceChangeOutcome {
  if (isTimeoutSqlState(sqlState)) return "NOT_APPLIED_TIMEOUT";
  if (connectionLost) return "STATE_UNKNOWN";
  return "NOT_APPLIED_ERROR";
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
