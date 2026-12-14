/**
 * W9-N (WAVE9_EXECUTION_BRIEF §4 "W9-N", §3.6) — the PURE half of the local exams-api writer fence drill:
 * the fence identity, the catalog / probe classification, the per-route expectations, the `--unfence` refusal rule and
 * the verdict.
 *
 * No SQL text and no database client live here: every statement against the Exams database is in
 * `scripts/assessment/lib/exams-fence-sql.ts`, outside the scanned runtime roots of
 * `scripts/check-core-runtime-boundaries.ts` (the W7-N / W8-N placement). This module only names the three fenced
 * business tables and the two catch-up tables as data.
 *
 * The fence reuses the W7-N / W8-N mechanism: one statement-level `BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE` trigger
 * per business table, `ENABLE ALWAYS` (it fires for the table owner and under `session_replication_role = replica`),
 * raising `ASSESSMENT_AUTHORITY_MOVED`. It covers ONLY the three business tables (`exams`, `exam_subject_results`,
 * `exam_topic_results`). `domain_outbox` and `exams_stream` stay writable, so the Node outbox relay keeps draining
 * every fact committed before the fence.
 *
 * Verdict rule (§M17.4 "ambiguous is not success"): `FENCED` only when (a) all three business tables carry the fence
 * trigger in the exact expected shape and neither catch-up table carries it, (b) the direct DB write probe raised
 * `ASSESSMENT_AUTHORITY_MOVED` for every table and operation, and (c) a real negative mutation through EVERY public
 * write route of exams-api failed as expected with the learner state and the database footprint unchanged, sent only
 * after (d) the API was shown to serve that same database (read-only), stopping at the first unexpected outcome.
 * Anything else — a timeout, a transport error, a missing probe target, an unexpected status, an accepted write — is
 * `NOT_FENCED`.
 */

/** The three Exams business tables the fence covers. */
export const FENCED_EXAMS_TABLES = ["exams", "exam_subject_results", "exam_topic_results"] as const;
export type FencedExamsTable = (typeof FENCED_EXAMS_TABLES)[number];

/**
 * The tables that MUST stay writable while fenced (relay catch-up / stream metadata). A fence trigger on either of them
 * is a mis-fence.
 */
export const CATCH_UP_TABLES = ["domain_outbox", "exams_stream"] as const;
export type CatchUpTable = (typeof CATCH_UP_TABLES)[number];

/** The marker every fenced write raises (and the message the HTTP layer surfaces). */
export const ASSESSMENT_AUTHORITY_MOVED = "ASSESSMENT_AUTHORITY_MOVED";
/** The trigger name installed on each of the three business tables. */
export const FENCE_TRIGGER_NAME = "assessment_authority_moved_fence";
/** The trigger function the three triggers execute. */
export const FENCE_FUNCTION_NAME = "assessment_authority_moved_fence";

/**
 * `pg_trigger.tgtype` bits: ROW = 1, BEFORE = 2, INSERT = 4, DELETE = 8, UPDATE = 16, TRUNCATE = 32. The fence is ONE
 * statement-level BEFORE trigger for INSERT, UPDATE, DELETE and TRUNCATE (row bit clear): a statement-level trigger
 * fires even when the statement touches zero rows, so every attempted write raises, a no-op included.
 */
export const FENCE_TRIGGER_TGTYPE = 2 | 4 | 8 | 16 | 32;
/** `pg_trigger.tgenabled = 'A'` (`ENABLE ALWAYS`): fires for the owner and under `session_replication_role = replica`. */
export const FENCE_TRIGGER_ENABLED_ALWAYS = "A";

/**
 * The Spring-write marker (`--unfence` refuses once it exists). A single-purpose marker table in the Exams database
 * created only when an operator records that Spring has accepted an authoritative Assessment write
 * (`fence-exams-writer --record-spring-write-marker`, a `W9-EXT-CUTOVER` step); no Wave 9 path records it.
 */
export const SPRING_WRITE_MARKER_TABLE = "assessment_spring_write_marker";
export const SPRING_WRITE_MARKER_VALUE = "SPRING_WRITE_ACCEPTED";

/** The operations the direct DB write probe attempts on each table (each touches zero rows and is rolled back). */
export const DB_PROBE_OPERATIONS = ["INSERT", "UPDATE", "DELETE"] as const;
export type DbProbeOperation = (typeof DB_PROBE_OPERATIONS)[number];

/** SQLSTATEs that mean the server gave up waiting (lock_not_available, query_canceled / statement_timeout). */
const TIMEOUT_SQLSTATES = new Set(["55P03", "57014"]);

/** Printed by `--help` and in every fence / unfence / verify / marker report. */
export const PRE_AUTHORITY_DRILL_NOTICE =
  "LOCAL PRE-AUTHORITY DRILL ONLY (WAVE9 §3.6, §4 W9-N): this fence and its --unfence are valid only while Spring has " +
  "accepted no Assessment write; --unfence refuses once the Spring-write marker exists. --unfence is NOT the cutover " +
  "rollback: after any authoritative Spring write, rollback is traffic fallback to the fenced exams-api, and " +
  "re-enabling exams-api as a writer needs the §M36 designed reverse-sync (W9-EXT-CUTOVER). Production fence runs " +
  "are W9-EXT-CUTOVER.";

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
  readonly tables: ReadonlyArray<{ readonly table: FencedExamsTable; readonly state: FenceTableState }>;
  readonly catchUpTables: ReadonlyArray<{ readonly table: CatchUpTable; readonly state: CatchUpTableState }>;
  readonly fencedTables: number;
  /** All three business tables fenced in the exact shape and neither catch-up table fenced. */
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

/** Assesses the catalog rows for the three fenced and the two catch-up tables; a table with no row counts as missing. */
export function assessFenceCatalog(rows: readonly FenceCatalogRow[]): FenceCatalogAssessment {
  const byTable = new Map(rows.map((r) => [r.table, r]));
  const tables = FENCED_EXAMS_TABLES.map((table) => ({ table, state: classifyFenceCatalogRow(byTable.get(table)) }));
  const catchUpTables = CATCH_UP_TABLES.map((table) => ({ table, state: classifyCatchUpCatalogRow(byTable.get(table)) }));
  const fencedTables = tables.filter((t) => t.state === "FENCED").length;
  const overFenced = catchUpTables.some((t) => t.state === "OVER_FENCED");
  return { tables, catchUpTables, fencedTables, complete: fencedTables === FENCED_EXAMS_TABLES.length && !overFenced };
}

/** The catalog state an `--unfence` must reach: no fence trigger on any business table, no catch-up table fenced. */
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
  | { readonly table: FencedExamsTable; readonly operation: DbProbeOperation; readonly kind: "accepted" }
  | { readonly table: FencedExamsTable; readonly operation: DbProbeOperation; readonly kind: "error"; readonly sqlState: string | null; readonly message: string };

export type DbProbeOutcome = "RAISED_FENCE" | "ACCEPTED" | "TIMEOUT" | "UNEXPECTED_ERROR";

export function classifyDbProbe(observation: DbProbeObservation): DbProbeOutcome {
  if (observation.kind === "accepted") return "ACCEPTED";
  if (observation.message.includes(ASSESSMENT_AUTHORITY_MOVED)) return "RAISED_FENCE";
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

/** The four exams-api writers (`adapters/postgres-exams-repository.ts`); every one is reached by a route probe. */
export const EXAMS_WRITERS = ["updateExam", "createExam", "importBackup", "deleteExam"] as const;
export type ExamsWriter = (typeof EXAMS_WRITERS)[number];

/**
 * Every exams-api write route propagates repository errors through `HttpServer.sendError` as HTTP 500 carrying
 * {@link ASSESSMENT_AUTHORITY_MOVED}.
 */
export type RouteFenceExpectation = "FENCE_ERROR";

export interface FenceRouteProbe {
  readonly id: string;
  readonly writer: ExamsWriter;
  readonly method: "POST" | "PUT" | "DELETE";
  readonly path: string;
  readonly expectation: RouteFenceExpectation;
  readonly expectedStatus: 500;
}

/**
 * Every write route of exams-api, in send order: the non-mutating 0-row update probe comes first, then create,
 * re-import, and delete last. `w9-exams-fence.test.ts` pins this list against the registered routes.
 */
export const FENCE_ROUTE_PROBES: readonly FenceRouteProbe[] = [
  { id: "exam.update", writer: "updateExam", method: "PUT", path: "/v1/exams/:id", expectation: "FENCE_ERROR", expectedStatus: 500 },
  { id: "exam.create", writer: "createExam", method: "POST", path: "/v1/exams", expectation: "FENCE_ERROR", expectedStatus: 500 },
  { id: "exam.import", writer: "importBackup", method: "PUT", path: "/v1/exams/import", expectation: "FENCE_ERROR", expectedStatus: 500 },
  { id: "exam.delete", writer: "deleteExam", method: "DELETE", path: "/v1/exams/:id", expectation: "FENCE_ERROR", expectedStatus: 500 },
];

/** What one route probe observed. `stateUnchanged` is null when the after-read could not be made. */
export type RouteProbeObservation =
  | { readonly id: string; readonly kind: "no_target" }
  | { readonly id: string; readonly kind: "transport_failure"; readonly reason: "timeout" | "network_error" }
  | { readonly id: string; readonly kind: "response"; readonly status: number; readonly body: string; readonly stateUnchanged: boolean | null };

export type RouteProbeOutcome =
  | "REJECTED_BY_FENCE"
  | "WRITE_ACCEPTED"
  | "STATE_CHANGED"
  | "UNEXPECTED_REJECTION"
  | "AMBIGUOUS_TRANSPORT"
  | "NO_TARGET"
  | "NOT_RUN";

export const EXPECTED_ROUTE_OUTCOMES: ReadonlySet<RouteProbeOutcome> = new Set(["REJECTED_BY_FENCE"]);

/**
 * Route probes STOP at the first probe whose outcome is not expected: a service that accepts one write is not fenced,
 * and the remaining probes are reported `NOT_RUN`.
 */
export function shouldStopRouteProbes(outcome: RouteProbeOutcome): boolean {
  return !EXPECTED_ROUTE_OUTCOMES.has(outcome);
}

export function classifyRouteProbe(probe: FenceRouteProbe, observation: RouteProbeObservation): RouteProbeOutcome {
  if (observation.kind === "no_target") return "NO_TARGET";
  if (observation.kind === "transport_failure") return "AMBIGUOUS_TRANSPORT";
  if (observation.status >= 200 && observation.status < 300) return "WRITE_ACCEPTED";
  if (observation.stateUnchanged !== true) return "STATE_CHANGED";
  const marked = observation.status === probe.expectedStatus && observation.body.includes(ASSESSMENT_AUTHORITY_MOVED);
  return marked ? "REJECTED_BY_FENCE" : "UNEXPECTED_REJECTION";
}

// ---------------------------------------------------------------------------------------------------------------------
// API <-> DB binding (route probes run only against the database the DB side proved fenced)
// ---------------------------------------------------------------------------------------------------------------------

export type ApiDbBindingState = "MATCHED" | "MISMATCH" | "UNPROVEN" | "NOT_CHECKED";

export interface ApiDbBindingObservation {
  readonly exportedRows: Readonly<Record<FencedExamsTable, number>>;
  /** How many exported ids (exams + subject results + topic results) were looked up in the database. */
  readonly exportedIds: number;
  /** How many of them the database holds. */
  readonly foundIds: number;
  /** Distinct learners owning the found rows. */
  readonly owners: number;
  /** The single owner's row count per table in the database (null when `owners !== 1`). */
  readonly ownerRows: Readonly<Record<FencedExamsTable, number>> | null;
}

export function assessApiDbBinding(observation: ApiDbBindingObservation | null): Exclude<ApiDbBindingState, "NOT_CHECKED"> {
  if (observation === null || observation.exportedIds === 0) return "UNPROVEN";
  if (observation.foundIds !== observation.exportedIds || observation.owners !== 1 || observation.ownerRows === null) return "MISMATCH";
  const ownerRows = observation.ownerRows;
  return FENCED_EXAMS_TABLES.every((t) => ownerRows[t] === observation.exportedRows[t]) ? "MATCHED" : "MISMATCH";
}

// ---------------------------------------------------------------------------------------------------------------------
// database footprint (the "no row, outbox or stream change" half of a route probe)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Database-wide facts read before and after every route probe. Counts and digests only: no identifier leaves the
 * database. `newOutboxRows` counts outbox rows created since the probe run started; `examsStreamSum` is null when the
 * stream table is absent.
 */
export interface DbFootprint {
  readonly examRows: number;
  readonly subjectResultRows: number;
  readonly topicResultRows: number;
  readonly examDigest: string;
  readonly subjectResultDigest: string;
  readonly topicResultDigest: string;
  readonly newOutboxRows: number;
  readonly examsStreamSum: number | null;
}

export function sameFootprint(a: DbFootprint | null, b: DbFootprint | null): boolean {
  if (a === null || b === null) return false;
  return (
    a.examRows === b.examRows &&
    a.subjectResultRows === b.subjectResultRows &&
    a.topicResultRows === b.topicResultRows &&
    a.examDigest === b.examDigest &&
    a.subjectResultDigest === b.subjectResultDigest &&
    a.topicResultDigest === b.topicResultDigest &&
    a.newOutboxRows === b.newOutboxRows &&
    a.examsStreamSum === b.examsStreamSum
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// verdict
// ---------------------------------------------------------------------------------------------------------------------

export type FenceVerdict = "FENCED" | "NOT_FENCED";

export interface FenceVerdictInput {
  readonly catalog: FenceCatalogAssessment | null;
  readonly dbProbes: ReadonlyArray<{ readonly table: FencedExamsTable; readonly operation: DbProbeOperation; readonly outcome: DbProbeOutcome }>;
  readonly routeProbes: ReadonlyArray<{ readonly id: string; readonly outcome: RouteProbeOutcome }>;
  /** Whether the API serves the probed database; anything but `MATCHED` is not success. */
  readonly binding: ApiDbBindingState;
  /** A failure that prevented a complete check (connection refused, catalog unreadable ...). */
  readonly errors?: readonly string[];
}

export interface FenceVerdictReport {
  readonly verdict: FenceVerdict;
  readonly reasons: readonly string[];
}

/**
 * `FENCED` only when the catalog is complete (all three business tables fenced, neither catch-up table fenced), every
 * DB probe raised the fence, the API was bound to the probed database and every route failed as expected.
 */
export function decideFenceVerdict(input: FenceVerdictInput): FenceVerdictReport {
  const reasons: string[] = [...(input.errors ?? []).map((e) => `ERROR: ${e}`)];

  if (input.catalog === null) reasons.push("CATALOG_UNREAD");
  else {
    for (const t of input.catalog.tables) if (t.state !== "FENCED") reasons.push(`CATALOG ${t.table}: ${t.state}`);
    for (const t of input.catalog.catchUpTables) if (t.state === "OVER_FENCED") reasons.push(`CATCH_UP ${t.table}: OVER_FENCED`);
  }

  for (const table of FENCED_EXAMS_TABLES) {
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
 * `verify-exams-fence`); anything else rolled back.
 */
export function classifyFenceChangeFailure(
  sqlState: string | null | undefined,
  connectionLost: boolean,
): Exclude<FenceChangeOutcome, "APPLIED" | "REFUSED_SPRING_WRITE_MARKER"> {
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
 * `--unfence` may proceed only while NO Spring-write marker exists: once Spring has accepted an authoritative
 * Assessment write, re-enabling exams-api as a writer is the §M36 reverse-sync (W9-EXT-CUTOVER), never this drill.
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
