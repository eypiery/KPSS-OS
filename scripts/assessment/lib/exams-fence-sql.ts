/**
 * W9-N (WAVE9_EXECUTION_BRIEF §4 "W9-N") — EVERY SQL statement of the local exams-api writer fence drill.
 *
 * Lives under `scripts/assessment/lib/`, outside the runtime roots scanned by `scripts/check-core-runtime-boundaries.ts`
 * (the W7-N / W8-N placement): the sealed Exams tables may be named here without a governance row. Classification and
 * verdicts are in the pure `src/lib/migration/assessment/exams-fence.ts`.
 *
 * Safety:
 *  - LOCAL ONLY: every connection URL is an explicit argument and must name a local host (refused before connecting);
 *    nothing is read from the environment;
 *  - install and remove are ONE transaction each with a server-side `lock_timeout` / `statement_timeout`, so a timeout
 *    rolls the whole change back (all three tables or none);
 *  - remove first reads the Spring-write marker under a SHARE lock inside the same transaction and refuses (rolls back)
 *    when it exists;
 *  - the direct write probe runs zero-row statements (`... WHERE false`) and rolls every one of them back: it changes no
 *    row whether or not the fence is in place;
 *  - only the three business tables are ever fenced; `domain_outbox` and `exams_stream` are only read in the catalog.
 */

import postgres, { type Sql, type TransactionSql } from "postgres";
import { assertLocalPostgresUrl } from "../../../src/lib/knowledge-engine/authoring-snapshot";
import {
  ASSESSMENT_AUTHORITY_MOVED,
  CATCH_UP_TABLES,
  DB_PROBE_OPERATIONS,
  FENCED_EXAMS_TABLES,
  FENCE_FUNCTION_NAME,
  FENCE_TRIGGER_NAME,
  SPRING_WRITE_MARKER_TABLE,
  SPRING_WRITE_MARKER_VALUE,
  decideUnfence,
  type DbFootprint,
  type DbProbeObservation,
  type DbProbeOperation,
  type FenceCatalogRow,
  type FencedExamsTable,
  type SpringWriteMarkerObservation,
} from "../../../src/lib/migration/assessment/exams-fence";

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function ident(name: string): string {
  if (!IDENTIFIER.test(name)) throw new Error(`unsafe SQL identifier: ${JSON.stringify(name)}`);
  return name;
}

function positiveMs(value: number, what: string): number {
  if (!Number.isInteger(value) || value < 1 || value > 600_000) throw new Error(`${what} must be an integer in 1..600000 ms`);
  return value;
}

export interface FenceTimeouts {
  readonly lockTimeoutMs: number;
  readonly statementTimeoutMs: number;
}

export const DEFAULT_FENCE_TIMEOUTS: FenceTimeouts = { lockTimeoutMs: 5_000, statementTimeoutMs: 15_000 };
export const DEFAULT_PROBE_TIMEOUTS: FenceTimeouts = { lockTimeoutMs: 2_000, statementTimeoutMs: 5_000 };

/** Opens a small pool on a LOCAL Exams database (refuses any other URL before connecting). */
export function openLocalExamsDb(url: string | undefined, what = "--exams-db-url"): Sql {
  assertLocalPostgresUrl(url, what);
  return postgres(url!.trim(), { max: 2, onnotice: () => undefined, connect_timeout: 10, idle_timeout: 5 });
}

async function setLocalTimeouts(tx: TransactionSql, timeouts: FenceTimeouts): Promise<void> {
  await tx.unsafe(`SET LOCAL lock_timeout = ${positiveMs(timeouts.lockTimeoutMs, "lock timeout")}`);
  await tx.unsafe(`SET LOCAL statement_timeout = ${positiveMs(timeouts.statementTimeoutMs, "statement timeout")}`);
}

/**
 * Installs the fence in ONE transaction: the trigger function (raises `ASSESSMENT_AUTHORITY_MOVED`) and, on each of
 * the three business tables, one statement-level `BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE` trigger,
 * `ENABLE ALWAYS` (so it fires for the table owner and under `session_replication_role = replica`). Idempotent
 * (`CREATE OR REPLACE`).
 */
export async function installExamsWriterFence(sql: Sql, timeouts: FenceTimeouts = DEFAULT_FENCE_TIMEOUTS): Promise<void> {
  const fn = ident(FENCE_FUNCTION_NAME);
  const trigger = ident(FENCE_TRIGGER_NAME);
  await sql.begin(async (tx) => {
    await setLocalTimeouts(tx, timeouts);
    await tx.unsafe(`
      CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $fence$
      BEGIN
        RAISE EXCEPTION '${ASSESSMENT_AUTHORITY_MOVED}: % on % is fenced (W9-N local pre-authority drill)', TG_OP, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END
      $fence$`);
    for (const table of FENCED_EXAMS_TABLES) {
      const t = ident(table);
      await tx.unsafe(
        `CREATE OR REPLACE TRIGGER ${trigger} BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ${t} ` +
          `FOR EACH STATEMENT EXECUTE FUNCTION ${fn}()`,
      );
      await tx.unsafe(`ALTER TABLE ${t} ENABLE ALWAYS TRIGGER ${trigger}`);
    }
  });
}

/** Raised inside the remove transaction (so it rolls back) when the Spring-write marker exists. */
export class SpringWriteMarkerRefusal extends Error {
  constructor() {
    super("unfence refused: the Spring-write marker exists (Spring has accepted an authoritative Assessment write)");
    this.name = "SpringWriteMarkerRefusal";
  }
}

/** Reads the Spring-write marker inside `tx`; when the table exists it is SHARE-locked first (no concurrent insert). */
async function readMarkerLocked(tx: TransactionSql): Promise<SpringWriteMarkerObservation> {
  const table = ident(SPRING_WRITE_MARKER_TABLE);
  const [{ present }] = await tx<{ present: boolean }[]>`SELECT to_regclass(${table}) IS NOT NULL AS present`;
  if (!present) return { markerTablePresent: false, markerRows: 0 };
  await tx.unsafe(`LOCK TABLE ${table} IN SHARE MODE`);
  const [{ n }] = await tx.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${table}`);
  return { markerTablePresent: true, markerRows: Number(n) };
}

/**
 * Removes the fence (the three triggers, then the function) in ONE transaction — unless the Spring-write marker exists,
 * in which case the transaction raises {@link SpringWriteMarkerRefusal} and nothing changes. Idempotent.
 */
export async function removeExamsWriterFence(sql: Sql, timeouts: FenceTimeouts = DEFAULT_FENCE_TIMEOUTS): Promise<void> {
  const fn = ident(FENCE_FUNCTION_NAME);
  const trigger = ident(FENCE_TRIGGER_NAME);
  await sql.begin(async (tx) => {
    await setLocalTimeouts(tx, timeouts);
    if (decideUnfence(await readMarkerLocked(tx)) !== "PROCEED") throw new SpringWriteMarkerRefusal();
    for (const table of FENCED_EXAMS_TABLES) {
      const [{ exists }] = await tx<{ exists: boolean }[]>`SELECT to_regclass(${table}) IS NOT NULL AS exists`;
      if (exists) await tx.unsafe(`DROP TRIGGER IF EXISTS ${trigger} ON ${ident(table)}`);
    }
    await tx.unsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
  });
}

/**
 * Records the Spring-write marker (a `W9-EXT-CUTOVER` operator step, taken before Spring's first authoritative
 * Assessment write). Creates the single-purpose marker table on first use; recording twice is a no-op.
 */
export async function recordSpringWriteMarker(sql: Sql, timeouts: FenceTimeouts = DEFAULT_FENCE_TIMEOUTS): Promise<void> {
  const table = ident(SPRING_WRITE_MARKER_TABLE);
  await sql.begin(async (tx) => {
    await setLocalTimeouts(tx, timeouts);
    await tx.unsafe(`
      CREATE TABLE IF NOT EXISTS ${table} (
        marker TEXT PRIMARY KEY CHECK (marker = '${SPRING_WRITE_MARKER_VALUE}'),
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
    await tx.unsafe(`INSERT INTO ${table} (marker) VALUES ('${SPRING_WRITE_MARKER_VALUE}') ON CONFLICT (marker) DO NOTHING`);
  });
}

/** Reads the Spring-write marker read-only (for reports). */
export async function readSpringWriteMarker(sql: Sql): Promise<SpringWriteMarkerObservation> {
  const table = ident(SPRING_WRITE_MARKER_TABLE);
  const [{ present }] = await sql<{ present: boolean }[]>`SELECT to_regclass(${table}) IS NOT NULL AS present`;
  if (!present) return { markerTablePresent: false, markerRows: 0 };
  const [{ n }] = await sql.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${table}`);
  return { markerTablePresent: true, markerRows: Number(n) };
}

/**
 * Reads the fence trigger of the three fenced AND the two catch-up tables from the catalog (resolved through the
 * session's search_path).
 */
export async function readFenceCatalog(sql: Sql): Promise<FenceCatalogRow[]> {
  const tables = [...FENCED_EXAMS_TABLES, ...CATCH_UP_TABLES] as string[];
  const rows = await sql<
    { table_name: string; relation_exists: boolean; trigger_present: boolean; enabled: string | null; tgtype: number | null; function_name: string | null }[]
  >`
    SELECT t.table_name,
           to_regclass(t.table_name) IS NOT NULL AS relation_exists,
           tr.oid IS NOT NULL AS trigger_present,
           tr.tgenabled::text AS enabled,
           tr.tgtype::int AS tgtype,
           p.proname::text AS function_name
    FROM unnest(${tables}::text[]) AS t(table_name)
    LEFT JOIN pg_trigger tr ON tr.tgrelid = to_regclass(t.table_name) AND tr.tgname = ${FENCE_TRIGGER_NAME} AND NOT tr.tgisinternal
    LEFT JOIN pg_proc p ON p.oid = tr.tgfoid
    ORDER BY t.table_name
  `;
  return rows.map((r) => ({
    table: r.table_name,
    relationExists: r.relation_exists,
    triggerPresent: r.trigger_present,
    enabled: r.enabled,
    tgtype: r.tgtype,
    functionName: r.function_name,
  }));
}

function probeStatement(table: FencedExamsTable, operation: DbProbeOperation): string {
  const t = ident(table);
  switch (operation) {
    case "INSERT":
      return `INSERT INTO ${t} SELECT * FROM ${t} WHERE false`;
    case "UPDATE":
      return `UPDATE ${t} SET user_id = user_id WHERE false`;
    case "DELETE":
      return `DELETE FROM ${t} WHERE false`;
  }
}

class ProbeRollback extends Error {}

/**
 * The direct DB write probe: for each fenced table and operation, ONE zero-row statement inside its own transaction that
 * is always rolled back. A statement-level BEFORE trigger fires even for zero rows, so a fenced table raises; an
 * unfenced one accepts the statement and nothing changes.
 */
export async function probeDirectWrites(sql: Sql, timeouts: FenceTimeouts = DEFAULT_PROBE_TIMEOUTS): Promise<DbProbeObservation[]> {
  const observations: DbProbeObservation[] = [];
  for (const table of FENCED_EXAMS_TABLES) {
    for (const operation of DB_PROBE_OPERATIONS) {
      try {
        await sql.begin(async (tx) => {
          await setLocalTimeouts(tx, timeouts);
          await tx.unsafe(probeStatement(table, operation));
          throw new ProbeRollback();
        });
        throw new Error("probe transaction committed unexpectedly");
      } catch (err) {
        if (err instanceof ProbeRollback) {
          observations.push({ table, operation, kind: "accepted" });
        } else {
          const e = err as { code?: unknown; message?: unknown };
          observations.push({
            table,
            operation,
            kind: "error",
            sqlState: typeof e.code === "string" ? e.code : null,
            message: typeof e.message === "string" ? e.message : String(err),
          });
        }
      }
    }
  }
  return observations;
}

export interface ExportedExamsIds {
  readonly examIds: readonly string[];
  readonly subjectResultIds: readonly string[];
  readonly topicResultIds: readonly string[];
}

/**
 * The read-only API <-> DB binding facts (one `REPEATABLE READ READ ONLY` snapshot): how many of the exported exam,
 * subject-result and topic-result ids the database holds, how many learners own them, and — when exactly one does —
 * that learner's row counts across the three tables. The owner id never leaves the database.
 */
export async function readApiDbBinding(
  sql: Sql,
  ids: ExportedExamsIds,
): Promise<{ foundIds: number; owners: number; ownerRows: Record<FencedExamsTable, number> | null }> {
  return (await sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => {
    const [row] = await tx<
      { found: number; owners: number; exams: number; exam_subject_results: number; exam_topic_results: number }[]
    >`
      WITH f AS (
        SELECT user_id FROM exams WHERE id::text = ANY(${ids.examIds as string[]}::text[])
        UNION ALL SELECT user_id FROM exam_subject_results WHERE id::text = ANY(${ids.subjectResultIds as string[]}::text[])
        UNION ALL SELECT user_id FROM exam_topic_results WHERE id::text = ANY(${ids.topicResultIds as string[]}::text[])
      ), o AS (
        SELECT count(*)::int AS found, count(DISTINCT user_id)::int AS owners,
               CASE WHEN count(DISTINCT user_id) = 1 THEN min(user_id::text)::uuid END AS uid
          FROM f
      )
      SELECT o.found, o.owners,
             (SELECT count(*)::int FROM exams e WHERE e.user_id = o.uid) AS exams,
             (SELECT count(*)::int FROM exam_subject_results s WHERE s.user_id = o.uid) AS exam_subject_results,
             (SELECT count(*)::int FROM exam_topic_results t WHERE t.user_id = o.uid) AS exam_topic_results
        FROM o
    `;
    const ownerRows =
      row.owners === 1
        ? {
            exams: row.exams,
            exam_subject_results: row.exam_subject_results,
            exam_topic_results: row.exam_topic_results,
          }
        : null;
    return { foundIds: row.found, owners: row.owners, ownerRows };
  })) as { foundIds: number; owners: number; ownerRows: Record<FencedExamsTable, number> | null };
}

/** The database clock (the `since` of {@link readDbFootprint}). */
export async function readDbNow(sql: Sql): Promise<string> {
  const [{ now }] = await sql<{ now: string }[]>`SELECT now()::text AS now`;
  return now;
}

/**
 * The database-wide footprint (one `REPEATABLE READ READ ONLY` snapshot): row counts and full-content digests of all
 * three business tables, outbox rows created at or after `since`, and the sum of `exams_stream.last_sequence` (null
 * when the table is absent). Counts and digests only.
 */
export async function readDbFootprint(sql: Sql, since: string): Promise<DbFootprint> {
  return (await sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => {
    const [row] = await tx<
      {
        exam_rows: number;
        subject_rows: number;
        topic_rows: number;
        exam_digest: string | null;
        subject_digest: string | null;
        topic_digest: string | null;
        new_outbox: number;
      }[]
    >`
      SELECT (SELECT count(*)::int FROM exams) AS exam_rows,
             (SELECT count(*)::int FROM exam_subject_results) AS subject_rows,
             (SELECT count(*)::int FROM exam_topic_results) AS topic_rows,
             (SELECT md5(coalesce(string_agg(e::text, E'\\n' ORDER BY e.id), '')) FROM exams e) AS exam_digest,
             (SELECT md5(coalesce(string_agg(s::text, E'\\n' ORDER BY s.id), '')) FROM exam_subject_results s) AS subject_digest,
             (SELECT md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t.id), '')) FROM exam_topic_results t) AS topic_digest,
             (SELECT count(*)::int FROM domain_outbox WHERE created_at >= ${since}::text::timestamptz) AS new_outbox
    `;
    const [{ present }] = await tx<{ present: boolean }[]>`SELECT to_regclass('exams_stream') IS NOT NULL AS present`;
    let examsStreamSum: number | null = null;
    if (present) {
      const [{ s }] = await tx.unsafe<{ s: string }[]>("SELECT coalesce(sum(last_sequence), 0)::text AS s FROM exams_stream");
      examsStreamSum = Number(s);
    }
    return {
      examRows: row.exam_rows,
      subjectResultRows: row.subject_rows,
      topicResultRows: row.topic_rows,
      examDigest: row.exam_digest ?? "",
      subjectResultDigest: row.subject_digest ?? "",
      topicResultDigest: row.topic_digest ?? "",
      newOutboxRows: row.new_outbox,
      examsStreamSum,
    };
  })) as DbFootprint;
}

/** The SQLSTATE of a postgres.js error, or null; and whether the failure was a lost / refused connection. */
export function describePgFailure(err: unknown): { sqlState: string | null; connectionLost: boolean } {
  const e = err as { code?: unknown };
  const code = typeof e?.code === "string" ? e.code : null;
  const connectionCodes = new Set(["CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "CONNECT_TIMEOUT", "ECONNRESET", "ECONNREFUSED", "EPIPE"]);
  const isSqlState = code !== null && /^[0-9A-Z]{5}$/.test(code) && !connectionCodes.has(code);
  return { sqlState: isSqlState ? code : null, connectionLost: code !== null && connectionCodes.has(code) };
}
