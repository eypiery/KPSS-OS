/**
 * @fileoverview W5-E (WAVE5_EXECUTION_BRIEF §4 "W5-E", §7 W3-6; WAVE5_KE_QB_PLAN §2.3 "Snapshot / backfill") — the
 * Core Knowledge Engine AUTHORING SNAPSHOT reader: the pages of `knowledgeEngine.getAuthoringSnapshot` v1
 * (`contracts/schema/queries/knowledge-engine.get-authoring-snapshot.v1.json`, golden
 * `contracts/conformance/knowledge-engine.get-authoring-snapshot.v1.golden.json`) read from a Core database.
 *
 * Consistency: everything is read in ONE `REPEATABLE READ READ ONLY` transaction whose FIRST read is the watermark
 * W = `ke_authoring_stream.last_sequence` (migration 0054). Every KE write op commits its fact in the SAME transaction
 * as its writes and the stream row lock orders commits by sequence, so the transaction snapshot shows exactly the state
 * after fact W: the Spring backfill (W5-F) imports it and resumes the shadow stream at `aggregateVersion = W + 1`.
 *
 * Page format (the contract's ROW ENCODING, byte-identical to the producer's `effects[].postStateHash` input —
 * `src/application/ke-authoring-facts.ts` `encodedRowSql`): every column keyed by name via `to_jsonb(t)`, with each
 * `timestamptz` column re-rendered as RFC 3339 UTC with exactly six fractional digits. Tables in `KE_AUTHORING_TABLES`
 * order (FK order); rows ascending by `KE_AUTHORING_TABLE_KEY_COLUMNS` (uuid in its native byte order = lowercase text
 * order, text under COLLATE "C", integers numerically); a page never mixes two tables and EVERY table is emitted at
 * least once (an empty page for an empty table); `nextCursor` is `null` only on the last page. The role mirror
 * `profile_role_assignment` is `{user_id, role}` for every Core profile whose `ke_role` is non-null.
 *
 * Two readers:
 *  - {@link exportKeAuthoringSnapshot}: the operator path (scripts/ke/export-authoring-snapshot.ts). All pages from one
 *    transaction — fully consistent, byte-reproducible for a fixed database state. It also takes the BODY NUMBER
 *    CENSUS (brief §2 T4): every JSON number of every row, counted as safe integer / non-integer / unsafe integer, and
 *    every number whose stored decimal text does not survive the IEEE-754 double round trip (LOSSY) — the export fails
 *    closed on a lossy number, because the page would silently carry a different value than Core holds.
 *  - {@link readKeAuthoringSnapshotPage}: the stateless page API of the query contract (one request → one page, each
 *    in its own transaction). A continuation is served only while the database still is AT the request's watermark:
 *    otherwise `SNAPSHOT_STALE`. HONEST LIMIT: staleness is detected through the fact stream only — a write that emits
 *    no fact (a seed script, a manual SQL change) between two calls is not detected. The operator export is immune.
 *
 * Cursors are opaque to consumers (`c:<W>:<table>:<offset>` = where the next page starts); the Spring file adapter
 * issues its own.
 *
 * Server-side only. Reads only — no statement here writes.
 */

import {
  KE_AUTHORING_SNAPSHOT_MAX_LIMIT,
  KE_AUTHORING_TABLE_KEY_COLUMNS,
  KE_AUTHORING_TABLES,
  isKeGetAuthoringSnapshotRequest,
  keAuthoringSnapshotRequestFailure,
  keParseStrictJson,
  keSerializeJsonNumber,
  type KeAuthoringSnapshotFailureCode,
  type KeAuthoringTable,
  type KeGetAuthoringSnapshotRequest,
  type KeGetAuthoringSnapshotResponse,
} from "@kpss/contracts";

// ---------------------------------------------------------------------------------------------------------------------
// SQL runner (postgres.js / PGlite adapters; parameters always bound)
// ---------------------------------------------------------------------------------------------------------------------

/** A minimal SQL runner. Parameters are always bound, never interpolated. */
export interface KeSqlRunner {
  query<T extends Record<string, unknown>>(text: string, params?: readonly unknown[]): Promise<T[]>;
  transaction<R>(fn: (tx: KeSqlRunner) => Promise<R>): Promise<R>;
}

/** The structural subset of a postgres.js `Sql` / `TransactionSql` this module needs. */
export interface PostgresJsLike {
  unsafe(text: string, params?: unknown[]): PromiseLike<unknown>;
  begin?<R>(fn: (tx: PostgresJsLike) => Promise<R>): PromiseLike<unknown>;
}

/** Adapts a postgres.js client (`postgres(url)`) to {@link KeSqlRunner}. Nested transactions are refused. */
export function kePostgresJsRunner(sql: PostgresJsLike): KeSqlRunner {
  return {
    async query<T extends Record<string, unknown>>(text: string, params: readonly unknown[] = []): Promise<T[]> {
      return Array.from((await sql.unsafe(text, [...params])) as Iterable<T>);
    },
    async transaction<R>(fn: (tx: KeSqlRunner) => Promise<R>): Promise<R> {
      if (typeof sql.begin !== "function") throw new Error("nested transactions are not supported by this runner");
      return (await sql.begin((tx) => fn(kePostgresJsRunner({ unsafe: tx.unsafe.bind(tx) })))) as R;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// LOCAL-only database guard (the scripts/export-curriculum-snapshot.ts precedent)
// ---------------------------------------------------------------------------------------------------------------------

export class NonLocalKeDatabaseError extends Error {
  constructor(what: string, reason: string) {
    super(`${what} refused: ${reason}. Only a LOCAL, disposable database is allowed.`);
    this.name = "NonLocalKeDatabaseError";
  }
}

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (LOCAL_HOSTNAMES.has(host) || host.endsWith(".localhost")) return true;
  return /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host) && host.split(".").every((part) => Number(part) <= 255);
}

/**
 * Accepts only a postgres URL whose every host is local (localhost, 127.0.0.0/8, ::1, *.localhost or a unix socket).
 * Throws {@link NonLocalKeDatabaseError} otherwise — before any connection is opened. Never echoes the URL.
 */
export function assertLocalPostgresUrl(databaseUrl: string | undefined, what: string): void {
  if (!databaseUrl || !databaseUrl.trim()) throw new NonLocalKeDatabaseError(what, "the database URL is not set");
  let url: URL;
  try {
    url = new URL(databaseUrl.trim());
  } catch {
    throw new NonLocalKeDatabaseError(what, "the database URL is not parseable");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new NonLocalKeDatabaseError(what, "the database URL is not a postgres:// URL");
  }
  const hostParams = url.searchParams.getAll("host");
  for (const hostParam of hostParams) {
    for (const host of hostParam.split(",")) {
      if (!(host.startsWith("/") || isLocalHostname(host.trim()))) throw new NonLocalKeDatabaseError(what, "the database URL names a non-local host");
    }
  }
  if (url.hostname === "") {
    if (hostParams.length === 0) throw new NonLocalKeDatabaseError(what, "the database URL names no host");
    return;
  }
  if (url.host.includes(",") || !isLocalHostname(url.hostname)) {
    throw new NonLocalKeDatabaseError(what, "the database URL names a non-local host");
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// errors + cursors
// ---------------------------------------------------------------------------------------------------------------------

/** A typed snapshot failure of the query contract (`SNAPSHOT_STALE` / `INVALID_CURSOR`). */
export class KeAuthoringSnapshotError extends Error {
  constructor(
    readonly code: KeAuthoringSnapshotFailureCode,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = "KeAuthoringSnapshotError";
  }
}

/** A request outside the contract's request schema (the contract's VALIDATION failure). */
export class KeAuthoringSnapshotRequestError extends Error {
  constructor(detail: string) {
    super(`invalid knowledgeEngine.getAuthoringSnapshot request: ${detail}`);
    this.name = "KeAuthoringSnapshotRequestError";
  }
}

/** The snapshot holds a value it cannot carry faithfully (schema drift, a lossy number); the export stops. */
export class KeAuthoringSnapshotIntegrityError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "KeAuthoringSnapshotIntegrityError";
  }
}

export interface KeSnapshotPosition {
  readonly table: KeAuthoringTable;
  readonly offset: number;
}

const CURSOR_RE = /^c:(0|[1-9]\d{0,15}):([a-z_]{1,64}):(0|[1-9]\d{0,15})$/;
const TABLE_INDEX = new Map<string, number>(KE_AUTHORING_TABLES.map((t, i) => [t, i]));

/** The opaque continuation token for the page that starts at `position` of the snapshot at `watermark`. */
export function formatKeSnapshotCursor(watermark: number, position: KeSnapshotPosition): string {
  return `c:${watermark}:${position.table}:${position.offset}`;
}

/** Parses a cursor this module issued; `null` when it is not one. */
export function parseKeSnapshotCursor(cursor: string): { watermark: number; position: KeSnapshotPosition } | null {
  const match = CURSOR_RE.exec(cursor);
  if (!match) return null;
  const watermark = Number(match[1]);
  const offset = Number(match[3]);
  const table = match[2];
  if (!Number.isSafeInteger(watermark) || !Number.isSafeInteger(offset) || !TABLE_INDEX.has(table)) return null;
  return { watermark, position: { table: table as KeAuthoringTable, offset } };
}

// ---------------------------------------------------------------------------------------------------------------------
// number census (brief §2 T4)
// ---------------------------------------------------------------------------------------------------------------------

export interface KeNumberCensus {
  numbers: number;
  safeIntegers: number;
  nonIntegers: number;
  unsafeIntegers: number;
  /** Stored decimal text that does not survive the IEEE-754 double round trip (the export refuses these). */
  lossy: number;
}

export function emptyKeNumberCensus(): KeNumberCensus {
  return { numbers: 0, safeIntegers: 0, nonIntegers: 0, unsafeIntegers: 0, lossy: 0 };
}

/** Every JSON number token of a (valid) JSON text, as written, in order. Strings are skipped. */
export function scanJsonNumberTokens(text: string): string[] {
  const tokens: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
    } else if (ch === "-" || (ch >= "0" && ch <= "9")) {
      let j = i + 1;
      while (j < text.length && /[0-9eE.+-]/.test(text[j])) j++;
      tokens.push(text.slice(i, j));
      i = j - 1;
    }
  }
  return tokens;
}

/** Normal form of a finite decimal literal: sign, significant digits (no leading / trailing zeros), exponent. */
function normalizeDecimal(literal: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(literal);
  if (!match) return `?${literal}`;
  const digitsRaw = match[2] + (match[3] ?? "");
  let exponent = Number(match[4] ?? "0") - (match[3]?.length ?? 0);
  const lead = digitsRaw.replace(/^0+/, "");
  if (lead === "") return "0";
  const digits = lead.replace(/0+$/, "");
  exponent += lead.length - digits.length;
  return `${match[1]}${digits}e${exponent}`;
}

/** True iff the decimal literal names exactly the value its IEEE-754 double carries. */
export function isExactDoubleLiteral(literal: string): boolean {
  const value = Number(literal);
  if (!Number.isFinite(value)) return false;
  return normalizeDecimal(literal) === normalizeDecimal(keSerializeJsonNumber(value));
}

/** Adds every number of one row's raw JSON text to `census`. */
export function addRowToKeNumberCensus(census: KeNumberCensus, rawRowText: string): void {
  for (const token of scanJsonNumberTokens(rawRowText)) {
    census.numbers++;
    const value = Number(token);
    if (!Number.isInteger(value)) census.nonIntegers++;
    else if (Number.isSafeInteger(value)) census.safeIntegers++;
    else census.unsafeIntegers++;
    if (!isExactDoubleLiteral(token)) census.lossy++;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// row source (SQL) + paging
// ---------------------------------------------------------------------------------------------------------------------

/** Reads rows of one table in snapshot order (raw ROW ENCODING JSON texts) — the SQL boundary of the pager. */
export interface KeSnapshotRowSource {
  /** Up to `limit` rows of `table` from 0-based `offset`, in key order. */
  readRows(table: KeAuthoringTable, limit: number, offset: number): Promise<string[]>;
}

const SAFE_IDENTIFIER_RE = /^[a-z_][a-z0-9_]*$/;
const TEXT_TYPES = new Set(["text", "character varying", "character", "name"]);
const NATIVE_ORDER_TYPES = new Set(["uuid", "smallint", "integer", "bigint"]);
const TIMESTAMP_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

function quoteIdent(name: string): string {
  if (!SAFE_IDENTIFIER_RE.test(name)) throw new KeAuthoringSnapshotIntegrityError(`unsafe SQL identifier ${JSON.stringify(name)}`);
  return `"${name}"`;
}

/** The ROW ENCODING select over `public.<table>` (same expression as the fact producer's `encodedRowSql`). */
async function tableSelectSql(tx: KeSqlRunner, table: Exclude<KeAuthoringTable, "profile_role_assignment">): Promise<string> {
  const columns = await tx.query<{ name: string; type: string }>(
    `select a.attname::text as name, format_type(a.atttypid, null) as type
     from pg_attribute a
     where a.attrelid = to_regclass($1) and a.attnum > 0 and not a.attisdropped
     order by a.attnum`,
    [`public.${table}`],
  );
  if (columns.length === 0) throw new KeAuthoringSnapshotIntegrityError(`Core table public.${table} does not exist (migrations not applied?)`);
  const typeOf = new Map(columns.map((c) => [String(c.name), String(c.type)]));
  const timestamps = columns.filter((c) => c.type === "timestamp with time zone").map((c) => String(c.name));
  const encoded =
    timestamps.length === 0
      ? "to_jsonb(t)::text"
      : `(to_jsonb(t) || jsonb_build_object(${timestamps
          .map((c) => `'${c}', to_char(t.${quoteIdent(c)} at time zone 'UTC', ${TIMESTAMP_FORMAT})`)
          .join(", ")}))::text`;
  const order = KE_AUTHORING_TABLE_KEY_COLUMNS[table].map((column) => {
    const type = typeOf.get(column);
    if (type === undefined) throw new KeAuthoringSnapshotIntegrityError(`public.${table} has no key column ${column}`);
    if (TEXT_TYPES.has(type)) return `t.${quoteIdent(column)} collate "C"`;
    if (NATIVE_ORDER_TYPES.has(type)) return `t.${quoteIdent(column)}`;
    throw new KeAuthoringSnapshotIntegrityError(`public.${table}.${column} has key type ${type}, which has no pinned snapshot order`);
  });
  return `select ${encoded} as row from public.${quoteIdent(table)} t order by ${order.join(", ")} limit $1 offset $2`;
}

const ROLE_MIRROR_SQL = `select jsonb_build_object('user_id', p.user_id, 'role', p.ke_role::text)::text as row
  from public.profiles p where p.ke_role is not null order by p.user_id limit $1 offset $2`;

/** The SQL row source over a transaction (statement texts cached per transaction). */
export function keSqlSnapshotRowSource(tx: KeSqlRunner): KeSnapshotRowSource {
  const statements = new Map<KeAuthoringTable, Promise<string>>();
  return {
    async readRows(table, limit, offset) {
      let statement = statements.get(table);
      if (!statement) {
        statement = table === "profile_role_assignment" ? Promise.resolve(ROLE_MIRROR_SQL) : tableSelectSql(tx, table);
        statements.set(table, statement);
      }
      const rows = await tx.query<{ row: string }>(await statement, [limit, offset]);
      return rows.map((r) => String(r.row));
    },
  };
}

/** One page plus the raw row texts it was built from (the census input). */
export interface KeSnapshotPageRead {
  readonly page: KeGetAuthoringSnapshotResponse;
  readonly rawRows: readonly string[];
}

function parseRow(table: KeAuthoringTable, raw: string): Record<string, unknown> {
  let row: unknown;
  try {
    row = keParseStrictJson(raw);
  } catch (error) {
    throw new KeAuthoringSnapshotIntegrityError(`a ${table} row has no strict JSON form (${error instanceof Error ? error.message : "parse failure"})`);
  }
  if (typeof row !== "object" || row === null || Array.isArray(row)) throw new KeAuthoringSnapshotIntegrityError(`a ${table} row is not a JSON object`);
  for (const column of KE_AUTHORING_TABLE_KEY_COLUMNS[table]) {
    const value = (row as Record<string, unknown>)[column];
    if (value === undefined || value === null) throw new KeAuthoringSnapshotIntegrityError(`a ${table} row has no value for key column ${column}`);
  }
  return row as Record<string, unknown>;
}

/** Reads the page that starts at `position` (at most `limit` rows) and computes where the next page starts. */
export async function readKeSnapshotPageAt(
  source: KeSnapshotRowSource,
  watermark: number,
  position: KeSnapshotPosition,
  limit: number,
): Promise<KeSnapshotPageRead> {
  const raw = await source.readRows(position.table, limit + 1, position.offset);
  const more = raw.length > limit;
  const rawRows = more ? raw.slice(0, limit) : raw;
  const tableIndex = TABLE_INDEX.get(position.table)!;
  let next: KeSnapshotPosition | null;
  if (more) next = { table: position.table, offset: position.offset + rawRows.length };
  else if (tableIndex + 1 < KE_AUTHORING_TABLES.length) next = { table: KE_AUTHORING_TABLES[tableIndex + 1], offset: 0 };
  else next = null;
  const page: KeGetAuthoringSnapshotResponse = {
    watermark,
    table: position.table,
    tableRowOffset: position.offset,
    rows: rawRows.map((r) => parseRow(position.table, r)),
    nextCursor: next === null ? null : formatKeSnapshotCursor(watermark, next),
  };
  return { page, rawRows };
}

/** Every page of the snapshot at `watermark`, in order (first table, offset 0, until `nextCursor` is null). */
export async function* keAuthoringSnapshotPages(source: KeSnapshotRowSource, watermark: number, limit: number): AsyncGenerator<KeSnapshotPageRead> {
  let position: KeSnapshotPosition | null = { table: KE_AUTHORING_TABLES[0], offset: 0 };
  while (position !== null) {
    const read = await readKeSnapshotPageAt(source, watermark, position, limit);
    yield read;
    position = read.page.nextCursor === null ? null : parseKeSnapshotCursor(read.page.nextCursor)!.position;
  }
}

function checkLimit(limit: number | undefined): number {
  const value = limit ?? KE_AUTHORING_SNAPSHOT_MAX_LIMIT;
  if (!Number.isInteger(value) || value < 1 || value > KE_AUTHORING_SNAPSHOT_MAX_LIMIT) {
    throw new KeAuthoringSnapshotRequestError(`limit must be an integer 1-${KE_AUTHORING_SNAPSHOT_MAX_LIMIT}`);
  }
  return value;
}

/** Opens the snapshot transaction (REPEATABLE READ READ ONLY) and reads W as its FIRST read. */
async function inSnapshotTransaction<R>(runner: KeSqlRunner, fn: (tx: KeSqlRunner, watermark: number) => Promise<R>): Promise<R> {
  return runner.transaction(async (tx) => {
    await tx.query("set transaction isolation level repeatable read, read only");
    const rows = await tx.query<{ last_sequence: string | number }>(
      "select last_sequence::text as last_sequence from public.ke_authoring_stream where stream = 'global'",
    );
    if (rows.length !== 1) throw new KeAuthoringSnapshotIntegrityError("ke_authoring_stream 'global' row is missing (migration 0054 not applied?)");
    const watermark = Number(rows[0].last_sequence);
    if (!Number.isSafeInteger(watermark) || watermark < 0) throw new KeAuthoringSnapshotIntegrityError("ke_authoring_stream.last_sequence is not a safe integer");
    return fn(tx, watermark);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// operator export (all pages, one transaction)
// ---------------------------------------------------------------------------------------------------------------------

export interface KeAuthoringSnapshotExport {
  readonly watermark: number;
  readonly pageCount: number;
  readonly rowCounts: Readonly<Record<KeAuthoringTable, number>>;
  readonly census: { readonly total: KeNumberCensus; readonly byTable: Readonly<Record<KeAuthoringTable, KeNumberCensus>> };
}

export interface KeAuthoringSnapshotExportOptions {
  /** Rows per page, 1–1000 (default 1000). */
  readonly pageSize?: number;
  /** Receives every page in order, inside the snapshot transaction (e.g. to write it to a file). */
  readonly onPage?: (page: KeGetAuthoringSnapshotResponse, index: number) => Promise<void> | void;
}

/**
 * Exports the whole snapshot from ONE `REPEATABLE READ READ ONLY` transaction. Fails closed with
 * {@link KeAuthoringSnapshotIntegrityError} on schema drift, a row without a strict JSON form, or a LOSSY number.
 */
export async function exportKeAuthoringSnapshot(runner: KeSqlRunner, options: KeAuthoringSnapshotExportOptions = {}): Promise<KeAuthoringSnapshotExport> {
  const pageSize = checkLimit(options.pageSize);
  return inSnapshotTransaction(runner, async (tx, watermark) => {
    const rowCounts = Object.fromEntries(KE_AUTHORING_TABLES.map((t) => [t, 0])) as Record<KeAuthoringTable, number>;
    const byTable = Object.fromEntries(KE_AUTHORING_TABLES.map((t) => [t, emptyKeNumberCensus()])) as Record<KeAuthoringTable, KeNumberCensus>;
    let pageCount = 0;
    for await (const { page, rawRows } of keAuthoringSnapshotPages(keSqlSnapshotRowSource(tx), watermark, pageSize)) {
      for (const raw of rawRows) addRowToKeNumberCensus(byTable[page.table], raw);
      if (byTable[page.table].lossy > 0) {
        throw new KeAuthoringSnapshotIntegrityError(
          `${page.table} holds a number whose stored decimal does not survive the double round trip (T4 census): the snapshot would not carry Core's value`,
        );
      }
      rowCounts[page.table] += page.rows.length;
      await options.onPage?.(page, pageCount);
      pageCount++;
    }
    const total = emptyKeNumberCensus();
    for (const census of Object.values(byTable)) {
      for (const key of Object.keys(total) as (keyof KeNumberCensus)[]) total[key] += census[key];
    }
    return { watermark, pageCount, rowCounts, census: { total, byTable } };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// stateless page API (the query contract)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Serves ONE page of `knowledgeEngine.getAuthoringSnapshot` v1. First page: no `watermark`, no `cursor` (W is fixed
 * now). Continuation: the first page's `watermark` and the previous page's `nextCursor`. Throws
 * {@link KeAuthoringSnapshotRequestError} for a request outside the schema and {@link KeAuthoringSnapshotError}
 * (`INVALID_CURSOR` — a cursor without a watermark, a malformed / foreign cursor or one issued for another watermark;
 * `SNAPSHOT_STALE` — the database moved past the requested watermark).
 */
export async function readKeAuthoringSnapshotPage(runner: KeSqlRunner, request: KeGetAuthoringSnapshotRequest): Promise<KeGetAuthoringSnapshotResponse> {
  if (!isKeGetAuthoringSnapshotRequest(request)) throw new KeAuthoringSnapshotRequestError("outside the request schema");
  const limit = checkLimit(request.limit);
  const typed = keAuthoringSnapshotRequestFailure(request);
  if (typed !== null) throw new KeAuthoringSnapshotError(typed, "a cursor was sent without a watermark");
  let position: KeSnapshotPosition = { table: KE_AUTHORING_TABLES[0], offset: 0 };
  if (request.cursor !== undefined) {
    const parsed = parseKeSnapshotCursor(request.cursor);
    if (parsed === null) throw new KeAuthoringSnapshotError("INVALID_CURSOR", "not a cursor of this source");
    if (parsed.watermark !== request.watermark) throw new KeAuthoringSnapshotError("INVALID_CURSOR", "the cursor was issued for another watermark");
    position = parsed.position;
  }
  return inSnapshotTransaction(runner, async (tx, watermark) => {
    if (request.watermark !== undefined && request.watermark !== watermark) {
      throw new KeAuthoringSnapshotError("SNAPSHOT_STALE", `the database is at watermark ${watermark}, not ${request.watermark}: restart from the first page`);
    }
    return (await readKeSnapshotPageAt(keSqlSnapshotRowSource(tx), watermark, position, limit)).page;
  });
}
