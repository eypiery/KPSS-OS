/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N") — EVERY SQL statement of the local progress-api writer fence drill.
 *
 * It lives under `scripts/learning/lib/`, outside the runtime roots scanned by `scripts/check-core-runtime-boundaries.ts`
 * (D-W7-28): the sealed Progress tables may be named here without a governance row. Classification and verdicts are in
 * the pure `src/lib/migration/learning/progress-fence.ts`.
 *
 * Safety:
 *  - LOCAL ONLY: every connection URL is an explicit argument and must name a local host (refused before connecting);
 *    nothing is read from the environment (C25);
 *  - install and remove are ONE transaction each with a server-side `lock_timeout` / `statement_timeout`, so a timeout
 *    rolls the whole change back (all five tables or none);
 *  - the direct write probe runs zero-row statements (`… WHERE false`) and rolls every one of them back: it changes no
 *    row whether or not the fence is in place.
 */

import postgres, { type Sql, type TransactionSql } from "postgres";
import { assertLocalPostgresUrl } from "../../../src/lib/knowledge-engine/authoring-snapshot";
import {
  DB_PROBE_OPERATIONS,
  FENCED_PROGRESS_TABLES,
  FENCE_FUNCTION_NAME,
  FENCE_TRIGGER_NAME,
  LEARNING_AUTHORITY_MOVED,
  type DbProbeObservation,
  type DbProbeOperation,
  type FenceCatalogRow,
  type FencedProgressTable,
} from "../../../src/lib/migration/learning/progress-fence";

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

/** Opens a small pool on a LOCAL Progress database (refuses any other URL before connecting). */
export function openLocalProgressDb(url: string | undefined): Sql {
  assertLocalPostgresUrl(url, "--progress-db-url");
  return postgres(url!.trim(), { max: 2, onnotice: () => undefined, connect_timeout: 10, idle_timeout: 5 });
}

async function setLocalTimeouts(tx: TransactionSql, timeouts: FenceTimeouts): Promise<void> {
  await tx.unsafe(`SET LOCAL lock_timeout = ${positiveMs(timeouts.lockTimeoutMs, "lock timeout")}`);
  await tx.unsafe(`SET LOCAL statement_timeout = ${positiveMs(timeouts.statementTimeoutMs, "statement timeout")}`);
}

/**
 * Installs the fence in ONE transaction: the trigger function (raises `LEARNING_AUTHORITY_MOVED`) and, on each of the
 * five tables, one statement-level `BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE` trigger, `ENABLE ALWAYS` (so it fires
 * for the table owner and under `session_replication_role = replica`). Idempotent (`CREATE OR REPLACE`).
 */
export async function installProgressWriterFence(sql: Sql, timeouts: FenceTimeouts = DEFAULT_FENCE_TIMEOUTS): Promise<void> {
  const fn = ident(FENCE_FUNCTION_NAME);
  const trigger = ident(FENCE_TRIGGER_NAME);
  await sql.begin(async (tx) => {
    await setLocalTimeouts(tx, timeouts);
    await tx.unsafe(`
      CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $fence$
      BEGIN
        RAISE EXCEPTION '${LEARNING_AUTHORITY_MOVED}: % on % is fenced (W7-N local pre-authority drill)', TG_OP, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END
      $fence$`);
    for (const table of FENCED_PROGRESS_TABLES) {
      const t = ident(table);
      await tx.unsafe(
        `CREATE OR REPLACE TRIGGER ${trigger} BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ${t} ` +
          `FOR EACH STATEMENT EXECUTE FUNCTION ${fn}()`,
      );
      await tx.unsafe(`ALTER TABLE ${t} ENABLE ALWAYS TRIGGER ${trigger}`);
    }
  });
}

/** Removes the fence (the five triggers, then the function) in ONE transaction. Idempotent. */
export async function removeProgressWriterFence(sql: Sql, timeouts: FenceTimeouts = DEFAULT_FENCE_TIMEOUTS): Promise<void> {
  const fn = ident(FENCE_FUNCTION_NAME);
  const trigger = ident(FENCE_TRIGGER_NAME);
  await sql.begin(async (tx) => {
    await setLocalTimeouts(tx, timeouts);
    for (const table of FENCED_PROGRESS_TABLES) {
      // DROP TRIGGER IF EXISTS still needs the table; a missing table is reported by the catalog read, not here.
      const [{ exists }] = await tx<{ exists: boolean }[]>`SELECT to_regclass(${table}) IS NOT NULL AS exists`;
      if (exists) await tx.unsafe(`DROP TRIGGER IF EXISTS ${trigger} ON ${ident(table)}`);
    }
    await tx.unsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
  });
}

/** Reads the fence trigger of each of the five tables from the catalog (resolved through the session's search_path). */
export async function readFenceCatalog(sql: Sql): Promise<FenceCatalogRow[]> {
  const rows = await sql<
    { table_name: string; relation_exists: boolean; trigger_present: boolean; enabled: string | null; tgtype: number | null; function_name: string | null }[]
  >`
    SELECT t.table_name,
           to_regclass(t.table_name) IS NOT NULL AS relation_exists,
           tr.oid IS NOT NULL AS trigger_present,
           tr.tgenabled::text AS enabled,
           tr.tgtype::int AS tgtype,
           p.proname::text AS function_name
    FROM unnest(${FENCED_PROGRESS_TABLES as unknown as string[]}::text[]) AS t(table_name)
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

function probeStatement(table: FencedProgressTable, operation: DbProbeOperation): string {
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
 * The direct DB write probe: for each table and operation, ONE zero-row statement inside its own transaction that is
 * always rolled back. A statement-level BEFORE trigger fires even for zero rows, so a fenced table raises; an unfenced
 * one accepts the statement and nothing changes.
 */
export async function probeDirectWrites(sql: Sql, timeouts: FenceTimeouts = DEFAULT_PROBE_TIMEOUTS): Promise<DbProbeObservation[]> {
  const observations: DbProbeObservation[] = [];
  for (const table of FENCED_PROGRESS_TABLES) {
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

/** The exported row ids of the drill learner, per table that carries an `id` in the export. */
export interface ExportedRowIds {
  readonly study_sessions: readonly string[];
  readonly wrong_answers: readonly string[];
  readonly sr_items: readonly string[];
  readonly sr_reviews: readonly string[];
}

/**
 * The read-only API ↔ DB binding facts (one `REPEATABLE READ READ ONLY` snapshot): how many of the exported row ids the
 * database holds, how many learners own them, and — when exactly one does — that learner's row count per table. The
 * owner id never leaves the database; ids are compared as text, so a malformed id is simply not found.
 */
export async function readApiDbBinding(
  sql: Sql,
  ids: ExportedRowIds,
): Promise<{ foundIds: number; owners: number; ownerRows: Record<FencedProgressTable, number> | null }> {
  return (await sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => {
    const [row] = await tx<
      { found: number; owners: number; study_sessions: number; wrong_answers: number; sr_items: number; sr_reviews: number; user_topic_progress: number }[]
    >`
      WITH f AS (
        SELECT user_id FROM study_sessions WHERE id::text = ANY(${ids.study_sessions as string[]}::text[])
        UNION ALL SELECT user_id FROM wrong_answers WHERE id::text = ANY(${ids.wrong_answers as string[]}::text[])
        UNION ALL SELECT user_id FROM sr_items WHERE id::text = ANY(${ids.sr_items as string[]}::text[])
        UNION ALL SELECT user_id FROM sr_reviews WHERE id::text = ANY(${ids.sr_reviews as string[]}::text[])
      ), o AS (
        SELECT count(*)::int AS found, count(DISTINCT user_id)::int AS owners,
               CASE WHEN count(DISTINCT user_id) = 1 THEN min(user_id::text)::uuid END AS uid
          FROM f
      )
      SELECT o.found, o.owners,
             (SELECT count(*)::int FROM study_sessions t WHERE t.user_id = o.uid) AS study_sessions,
             (SELECT count(*)::int FROM wrong_answers t WHERE t.user_id = o.uid) AS wrong_answers,
             (SELECT count(*)::int FROM sr_items t WHERE t.user_id = o.uid) AS sr_items,
             (SELECT count(*)::int FROM sr_reviews t WHERE t.user_id = o.uid) AS sr_reviews,
             (SELECT count(*)::int FROM user_topic_progress t WHERE t.user_id = o.uid) AS user_topic_progress
        FROM o
    `;
    const ownerRows =
      row.owners === 1
        ? {
            study_sessions: row.study_sessions,
            wrong_answers: row.wrong_answers,
            sr_items: row.sr_items,
            sr_reviews: row.sr_reviews,
            user_topic_progress: row.user_topic_progress,
          }
        : null;
    return { foundIds: row.found, owners: row.owners, ownerRows };
  })) as { foundIds: number; owners: number; ownerRows: Record<FencedProgressTable, number> | null };
}

/** The SQLSTATE of a postgres.js error, or null; and whether the failure was a lost / refused connection. */
export function describePgFailure(err: unknown): { sqlState: string | null; connectionLost: boolean } {
  const e = err as { code?: unknown; errno?: unknown };
  const code = typeof e?.code === "string" ? e.code : null;
  const connectionCodes = new Set(["CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "CONNECT_TIMEOUT", "ECONNRESET", "ECONNREFUSED", "EPIPE"]);
  const isSqlState = code !== null && /^[0-9A-Z]{5}$/.test(code) && !connectionCodes.has(code);
  return { sqlState: isSqlState ? code : null, connectionLost: code !== null && connectionCodes.has(code) };
}
