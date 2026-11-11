/**
 * @fileoverview W4-T — VERSION-WIDE operations on the LearnerHome L4 rows (PLATFORM_ARCHITECTURE §R10 / §J15): the exact
 * registry of the version-keyed read-model tables and the source each one belongs to, the purge of ONE whole projection
 * version (the rebuild's "retire v_old" and "cancel v_next" steps) and the per-source row-count comparison of two versions
 * (the rebuild's validation). It is the ONLY place outside the migration, the projectors / snapshot helpers, the read model
 * and the user purge that names those tables, so the rebuild workflow itself stays source-agnostic.
 *
 * Every statement here works on the caller's transaction; none writes to a source domain (there is no source domain in this
 * store) and none touches another version than the one (or, for the retired-version sweep, the range below the one) it is
 * given. A purge counts what it deletes without returning the rows, and can be bounded per call (W4-T decision T5).
 */

import type postgres from "postgres";
import { ANALYTICS_INSIGHTS_SOURCE_NAME } from "./analytics-insights-source.js";
import { ASSESSMENT_EXAMS_SOURCE_NAME } from "./assessment-exams-source.js";
import { InvalidProjectionInputError } from "./errors.js";
import { assertProjectionIdentity, assertSourceName, type L4Transaction, type ProjectionIdentity } from "./model.js";
import { PLANNER_DAYS_SOURCE_NAME } from "./planner-days-source.js";
import { PROGRESS_REVIEW_ITEMS_SOURCE_NAME } from "./progress-review-items-source.js";
import { STUDY_SESSIONS_SOURCE_NAME } from "./study-session-source.js";

export interface ProjectionVersionTable {
  readonly table: string;
  /** The ordered source whose snapshot / events write the table; `null` for the learner's Preparation scope cache. */
  readonly source: string | null;
}

/**
 * Every L4 read-model table keyed by `projection_version` (a structural test pins that no version-keyed table is missing, so
 * a retired version can never leave rows behind). The checkpoint substrate (checkpoints, gap buffer, quarantine) is keyed by
 * projection name AND version and is purged separately below.
 */
export const PROJECTION_VERSION_TABLES: readonly ProjectionVersionTable[] = [
  { table: "learner_home_study_sessions", source: STUDY_SESSIONS_SOURCE_NAME },
  { table: "learner_home_planner_days", source: PLANNER_DAYS_SOURCE_NAME },
  { table: "learner_home_planner_tasks", source: PLANNER_DAYS_SOURCE_NAME },
  { table: "learner_home_exams", source: ASSESSMENT_EXAMS_SOURCE_NAME },
  { table: "learner_home_exam_subject_results", source: ASSESSMENT_EXAMS_SOURCE_NAME },
  { table: "learner_home_review_items", source: PROGRESS_REVIEW_ITEMS_SOURCE_NAME },
  { table: "learner_home_insights", source: ANALYTICS_INSIGHTS_SOURCE_NAME },
  { table: "learner_home_preparations", source: null },
];

/** The version-keyed substrate tables (keyed by projection name + version), purged before the read-model rows. */
export const PROJECTION_VERSION_SUBSTRATE_TABLES: readonly string[] = ["projection_gap_buffer", "projection_quarantine", "projection_checkpoints"];

export interface ProjectionVersionPurge {
  readonly checkpoints: number;
  readonly bufferedEvents: number;
  readonly quarantine: number;
  /** Read-model rows deleted across every version-keyed table. */
  readonly rows: number;
}

export interface ProjectionPurgeOptions {
  /**
   * W4-T: at most this many rows per table in THIS call (a bounded batch the caller repeats in short transactions until a
   * call deletes nothing). Omitted: everything in one statement per table.
   */
  readonly limit?: number;
}

export const EMPTY_PROJECTION_VERSION_PURGE: ProjectionVersionPurge = { checkpoints: 0, bufferedEvents: 0, quarantine: 0, rows: 0 };

export const addProjectionVersionPurges = (a: ProjectionVersionPurge, b: ProjectionVersionPurge): ProjectionVersionPurge => ({
  checkpoints: a.checkpoints + b.checkpoints,
  bufferedEvents: a.bufferedEvents + b.bufferedEvents,
  quarantine: a.quarantine + b.quarantine,
  rows: a.rows + b.rows,
});

export const projectionVersionPurgeTotal = (p: ProjectionVersionPurge): number => p.checkpoints + p.bufferedEvents + p.quarantine + p.rows;

/**
 * One DELETE that COUNTS what it removed without returning a single row to the process (W4-T: a version purge of a large
 * roster must never materialise its rows in Node). With a limit the statement removes at most that many rows, picked by
 * their physical row ids over the table's version-leading primary key. `table` and `where` are constants of this module;
 * the values are parameters.
 */
async function deleteCounted(tx: L4Transaction, table: string, where: string, params: readonly (string | number)[], limit: number | undefined): Promise<number> {
  const target =
    limit === undefined ? where : `ctid = ANY(ARRAY(SELECT ctid FROM ${table} WHERE ${where} LIMIT ${limit}))`;
  const rows = await tx.unsafe(`WITH d AS (DELETE FROM ${table} WHERE ${target} RETURNING 1) SELECT count(*)::int AS n FROM d`, [...params]);
  return Number(rows[0]?.n ?? 0);
}

function assertPurgeLimit(options: ProjectionPurgeOptions): number | undefined {
  const { limit } = options;
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1 || limit > 1_000_000)) throw new InvalidProjectionInputError("purge limit must be 1..1000000");
  return limit;
}

async function purgeWhere(tx: L4Transaction, name: string, op: "=" | "<", version: number, limit: number | undefined): Promise<ProjectionVersionPurge> {
  const substrate = `projection_name = $1 AND projection_version ${op} $2`;
  const bufferedEvents = await deleteCounted(tx, "projection_gap_buffer", substrate, [name, version], limit);
  const quarantine = await deleteCounted(tx, "projection_quarantine", substrate, [name, version], limit);
  const checkpoints = await deleteCounted(tx, "projection_checkpoints", substrate, [name, version], limit);
  let rows = 0;
  for (const { table } of PROJECTION_VERSION_TABLES) rows += await deleteCounted(tx, table, `projection_version ${op} $1`, [version], limit);
  return { checkpoints, bufferedEvents, quarantine, rows };
}

/**
 * Deletes the rows of ONE projection version, in the caller's transaction: its gap buffer, its quarantine (routable and
 * unroutable), its checkpoints and its read-model rows — all of them, or at most `limit` per table (a batch). Idempotent (a
 * repeat finds nothing). The caller decides WHEN a version may be purged (never the version the read pointer names) and
 * holds that decision in the same transaction.
 */
export async function purgeProjectionVersionRows(tx: L4Transaction, projection: ProjectionIdentity, options: ProjectionPurgeOptions = {}): Promise<ProjectionVersionPurge> {
  assertProjectionIdentity(projection);
  return purgeWhere(tx, projection.name, "=", projection.version, assertPurgeLimit(options));
}

/**
 * W4-T — deletes the rows of EVERY version BELOW `belowVersion` (versions an earlier rebuild retired; a pass that resolved
 * its targets before a switch may still have written one after its retire). Same contract as
 * {@link purgeProjectionVersionRows}: the caller proves, in the same transaction, that no version below is served or built.
 */
export async function purgeProjectionVersionsBelow(tx: L4Transaction, projection: { readonly name: string; readonly belowVersion: number }, options: ProjectionPurgeOptions = {}): Promise<ProjectionVersionPurge> {
  assertProjectionIdentity({ name: projection.name, version: projection.belowVersion });
  return purgeWhere(tx, projection.name, "<", projection.belowVersion, assertPurgeLimit(options));
}

export interface SourceRowComparisonRequest {
  readonly projectionName: string;
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly sourceName: string;
}

export interface SourceRowComparison {
  /** Learners whose stream of this source is attached, LIVE and at the SAME applied watermark in both versions. */
  readonly comparableLearners: number;
  /** Rows of the source's tables for those learners, per version. */
  readonly rowsFrom: number;
  readonly rowsTo: number;
}

/**
 * The validation's per-source row counts: only learners whose two streams have provably applied the same source position
 * are compared (a stream still catching up in either version is "in flight", counted by the caller, never a mismatch).
 */
export async function compareSourceRowCounts(sql: postgres.Sql | L4Transaction, request: SourceRowComparisonRequest): Promise<SourceRowComparison> {
  assertProjectionIdentity({ name: request.projectionName, version: request.fromVersion });
  assertProjectionIdentity({ name: request.projectionName, version: request.toVersion });
  assertSourceName(request.sourceName);
  const tables = PROJECTION_VERSION_TABLES.filter((t) => t.source === request.sourceName).map((t) => t.table);
  if (tables.length === 0) throw new InvalidProjectionInputError("the source owns no version-keyed table");
  const countIn = (param: string) =>
    tables.map((t) => `(SELECT count(*) FROM ${t} WHERE projection_version = ${param} AND user_id IN (SELECT user_id FROM comparable))`).join(" + ");
  const rows = await sql.unsafe(
    `WITH comparable AS (
       SELECT DISTINCT a.user_id FROM projection_checkpoints a
       JOIN projection_checkpoints b
         ON b.projection_name = a.projection_name AND b.source_name = a.source_name AND b.source_stream = a.source_stream
        AND b.projection_version = $3 AND b.user_id = a.user_id
       WHERE a.projection_name = $1 AND a.projection_version = $2 AND a.source_name = $4 AND a.user_id IS NOT NULL
         AND a.baseline_attached AND b.baseline_attached AND a.stream_state = 'LIVE' AND b.stream_state = 'LIVE'
         AND a.last_applied_sequence = b.last_applied_sequence
     )
     SELECT (SELECT count(*) FROM comparable)::text AS learners, (${countIn("$2")})::text AS rows_from, (${countIn("$3")})::text AS rows_to`,
    [request.projectionName, request.fromVersion, request.toVersion, request.sourceName],
  );
  const row = rows[0] ?? {};
  return { comparableLearners: Number(row.learners ?? 0), rowsFrom: Number(row.rows_from ?? 0), rowsTo: Number(row.rows_to ?? 0) };
}
