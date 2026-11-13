/**
 * @fileoverview W5-D1 (WAVE5_EXECUTION_BRIEF §4 "W5-D1"; WAVE5_KE_QB_PLAN §2.3) — the Core Knowledge Engine AUTHORING
 * FACT producer: every committed KE write op writes exactly ONE `knowledge_engine.legacy.mutation_recorded` v1 fact
 * (`contracts/schema/events/knowledge-engine-legacy-mutation-recorded.v1.json`) into `ke_authoring_fact` (migration
 * 0054) IN THE SAME TRANSACTION as the op.
 *
 * How an op is run — {@link runKeAuthoringOp}:
 *   1. `runKeOp` (W5-D1a) opens ONE transaction and binds it as the ambient KE transaction, so every repository the op
 *      reaches (service → service → repository, none of them taking `tx`) writes in it. A SERIALIZABLE op takes
 *      `LOCK TABLE ke_authoring_stream IN SHARE ROW EXCLUSIVE MODE` as its FIRST statement (before its snapshot), so the
 *      hot stream row can never make it fail with a "concurrent update" 40001 at the very end; a retry
 *      (`withSerializationRetry`) re-runs the WHOLE attempt — fresh transaction, fresh recorder, fresh sequence.
 *   2. The op body runs and DECLARES the rows it wrote through the {@link KeAuthoringOpRecorder} (`touch`,
 *      `touchWhere` before a delete / re-key, `touchWrittenInTx` for rows whose identity the database generated).
 *   3. Finalization, still inside the transaction: every touched row is re-read in the authoring-snapshot ROW
 *      ENCODING and hashed (`effects[].postStateHash`, `null` = deleted); the generated values (ids, `seq`,
 *      `created_at` / `updated_at`) are copied into `generated`; a publishing op gets `publication` (the content_hash
 *      of the published body, rebuilt from the post-state); the payload is checked against the strict W5-C runtime
 *      predicate; then — as the LAST statements — `UPDATE ke_authoring_stream ... RETURNING` allocates the gapless
 *      sequence (its row lock is held to commit: commit order = sequence order) and the fact row is inserted. Any
 *      admission failure (`NON_CANONICAL_JSON`, `INVALID_ENVELOPE`, `INVALID_PAYLOAD`, `ENVELOPE_OVERSIZE`) throws
 *      {@link KeAuthoringFactRejectedError} and rolls the whole op back — no op commits without its fact.
 *   An op that wrote nothing (a typed rejection, a lost CAS, a refused edge) emits NO fact.
 *
 * Nested ops: an authoring op started while another is active JOINS it (same transaction, no second fact): its effects
 * are merged into the outer op and its op / input / generated values are carried in `generated.nestedOps`. A nested
 * op's publications are recorded ONLY in `generated.nestedOps[].generated.publications`, never lifted into the
 * top-level `publication` (that field belongs to the root op's own kind). W5-D2 DECISION: nested publications are NOT
 * lifted (and not forbidden): `publication` always describes the root op's own publish, so a consumer reads a nested
 * one only from `generated.nestedOps[].generated.publications`. No D2 op nests a publishing op: `review.submit_outcome`
 * only records the reviewer's decision, and the Server Action's follow-up `lifecycle.transition` is its own root op
 * with its own fact (`ReviewService.outcomeToNextStatus` is pure). D2 ops that DO nest: `review.assert_exit` →
 * `validation.run`; `block.promote_update_version` → `validation.run` (through `assertExitForVersion`);
 * `fact_node.approve_version` → `fact_node.approve_version` (the review-service half of the same op).
 *
 * Retries: a SERIALIZABLE op runs under its caller's `withSerializationRetry` (a 40P01 is mapped to a retryable 40001
 * by {@link mapKeDeadlockToRetryable}). A top-level READ COMMITTED op that OPENS its transaction is re-run ONCE when it
 * is chosen as a deadlock victim (40P01, e.g. against a serializable op holding the stream table lock): the aborted
 * attempt left nothing behind and the retry is a fresh transaction ({@link retryKeDeadlockOnce}). An op joining an
 * enclosing transaction is never retried here (the enclosing owner decides).
 *
 * Load expectations (W5-E / W5-I): (a) a SERIALIZABLE op holds `ke_authoring_stream` in SHARE ROW EXCLUSIVE mode for
 * its whole transaction, so every read-committed op waits at its final stream UPDATE until the serializable op commits
 * — fine at authoring volume, a throughput ceiling under bulk load; (b) {@link retryKeDeadlockOnce} re-runs a 40P01
 * victim ONCE — a second deadlock reaches the caller as an error (fails closed, nothing committed); (c) the op state is
 * an AsyncLocalStorage: a detached promise that outlives its op must not call KE services (none does today).
 *
 * `xmin` scans: `touchWrittenInTx` and `carryValidationResults` find rows by `xmin = pg_current_xact_id()::xid`, the
 * TOP-LEVEL xid. A row written inside a savepoint (`withKeSavepoint`) carries its subtransaction xid and would be
 * silently missed, so both fail closed: declaring one inside a savepoint frame throws, and an op that opened a savepoint
 * — or that was itself started inside a savepoint frame — while such a declaration is pending throws at finalization
 * (the op rolls back) instead of committing a fact with missing effects. Rows with a known key are declared with `touch` instead.
 * W5-D2: `validation_result` rows are always declared BY ID by their only writer (`recordValidationResultWrites`, which
 * finds the rows of its own transaction tree — top-level or savepoint — right after the insert), so a savepoint no longer
 * invalidates `carryValidationResults` (its scan only adds top-level rows to the declared set); only `touchWrittenInTx`
 * keeps the savepoint guard. Best-effort steps that may fail with a SQL error run in {@link withKeAuthoringSavepoint},
 * which also rolls the recorder back with the savepoint.
 * The scans are limited to {@link KE_XMIN_SCANNABLE_TABLES}. A ROOT op that JOINS an enclosing transaction which has
 * already written (no production path does this; tests and future D2 compositions may) would otherwise also pick up
 * matching rows the enclosing transaction wrote BEFORE the op started (e.g. a second `concept.split` of the same concept
 * repeating the first split's `concept_lifecycle_event`). So such an op snapshots, at its start, the row hashes of every
 * xmin-scannable row the transaction has written so far, and at finalization drops a scanned row whose post-state hash
 * is unchanged from that snapshot (the op did not change it; a row the op re-wrote with a new state is kept).
 *
 * Actor: the contract needs `{ userId, role }`. The frozen service signatures carry only one of the two (`actingAs:
 * Role` or `actor: UserId`), so the authenticated caller binds the actor with {@link withKeActor} (the Server Action
 * layer, which already resolves both with `requireKeRole()`). When nothing is bound (direct service callers: tests,
 * scripts) the actor is DERIVED from the call (`userId` from the service argument, `role` from the argument or the
 * caller's `profiles.ke_role`); a part that cannot be derived is filled with an explicit sentinel
 * ({@link KE_UNRESOLVED_ACTOR_USER_ID}, role `author`) and `generated.actorSource = "unresolved"` — never silently
 * presented as authenticated. The Spring consumer re-checks the actor against its role-grant mirror, so an
 * unresolved actor surfaces there as an authorization parity incident.
 *
 * Runtime validation is the strict W5-C predicate (`keLegacyFactAdmissionFailure`, parity-locked to the Ajv schema
 * validators in `packages/contracts/src/__tests__/knowledge-engine-contracts.test.ts`): Ajv is a dev dependency only,
 * so — like the W2 `account.registered` producer — the Ajv check lives in the integration tests. (Documented deviation
 * from the brief's "validates it with Ajv": no new runtime dependency is allowed in this slice; lead/owner sign-off
 * pending.) Size: `envelope_bytes` is computed here as the UTF-8 length of `JSON.stringify(envelope)` and carries the
 * 262144 CHECK (migration 0054); the database cannot recompute it from the jsonb `envelope`, so a W5-E relay should
 * re-check it and must never treat `envelope::text` length as `envelope_bytes` (accepted deviation, see 0054 header).
 *
 * ACTOR ATTRIBUTION (closed by W5-D1b): every KE mutation Server Action in `src/actions/knowledge-engine/` wraps its
 * `*Core(...)` call in {@link withKeActor} with the actor `requireKeRole()` resolved (enforced by
 * `ke-actor-attribution.test.ts`). Residual, accepted (brief §7 W3-4): the three role-ungated actions
 * (validation.run, review.assert_exit, governance.record_audit_log) bind an actor only when the caller holds a KE role;
 * otherwise their fact records `generated.actorSource = "unresolved"`, which consumers must accept.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import {
  KE_AUTHORING_TABLE_KEY_COLUMNS,
  KE_LEGACY_MUTATION_AGGREGATE_ID,
  KE_LEGACY_MUTATION_AGGREGATE_TYPE,
  KE_LEGACY_MUTATION_EVENT_TYPE,
  KE_LEGACY_MUTATION_PRODUCER,
  KE_LEGACY_MUTATION_V1_EVENT_VERSION,
  KE_PUBLISHING_OPS,
  KE_ROLES,
  KE_VALIDATION_WRITING_OPS,
  isKeCanonicalizable,
  isKeLegacyMutationPayload,
  isKeLowerUuid,
  keAuthoringRowKey,
  keCompareEffects,
  keCompareUtf16,
  keLegacyFactAdmissionFailure,
  keParseStrictJson,
  keSortIdSet,
  keUtf8ByteLength,
  type KeArtifactKind,
  type KeAuthoringOp,
  type KeAuthoringTable,
  type KeLegacyFactFailureCode,
  type KeLegacyMutationEffect,
  type KeLegacyMutationPayload,
  type KeLegacyMutationPublication,
  type KeLegacyMutationRecordedEvent,
  type KeLegacyValidationResult,
  type KePublishedBody,
  type KeRole,
} from "@kpss/contracts";
import { keAuthoringRowHash, keContentHash } from "@/lib/knowledge-engine/content-hash";
import {
  ambientKeSavepointCount,
  currentAmbientKeTx,
  isAmbientKeSavepointFrame,
  resolveExecutor,
  withKeSavepoint,
} from "@/repositories/knowledge-engine/drizzle/executor";
import { runKeOp, type KeOpOptions } from "@/repositories/knowledge-engine/drizzle/ke-op";

// ---------------------------------------------------------------------------------------------------------------------
// errors
// ---------------------------------------------------------------------------------------------------------------------

/** The fact for an op failed producer-side admission; the op (and the fact) roll back. */
export class KeAuthoringFactRejectedError extends Error {
  constructor(
    readonly code: Extract<KeLegacyFactFailureCode, "ENVELOPE_OVERSIZE" | "NON_CANONICAL_JSON" | "INVALID_ENVELOPE" | "INVALID_PAYLOAD">,
    readonly op: KeAuthoringOp,
    detail?: string,
  ) {
    super(`Knowledge Engine fact for ${op} rejected (${code})${detail ? `: ${detail}` : ""} — the op was rolled back.`);
    this.name = "KeAuthoringFactRejectedError";
  }
}

/**
 * A deadlock (40P01) re-thrown as a retryable serialization failure (it carries `code = "40001"`), so a
 * `withSerializationRetry` runner re-runs the aborted attempt. Only for SERIALIZABLE authoring ops: they hold the
 * stream table lock from their first statement, so a concurrent read-committed op that already holds a row they need
 * while waiting for that lock is a genuine (rare) deadlock — the aborted attempt left nothing behind and is safe to
 * re-run exactly like a 40001.
 */
export class KeRetryableDeadlockError extends Error {
  readonly code = "40001";
  constructor(cause: unknown) {
    super("Knowledge Engine op aborted by a deadlock (40P01) — retrying as a serialization failure.", { cause });
    this.name = "KeRetryableDeadlockError";
  }
}

function sqlStateOf(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current === "object" && current !== null && typeof (current as { code?: unknown }).code === "string") {
      return (current as { code: string }).code;
    }
    current = current instanceof Error ? current.cause : undefined;
  }
  return undefined;
}

/**
 * The retry runner of a top-level READ COMMITTED authoring op: re-runs the attempt ONCE when it failed with a deadlock
 * (40P01). Each attempt opens a fresh transaction (`runKeOp`), so the aborted one left nothing behind.
 */
export async function retryKeDeadlockOnce<R>(attempt: () => Promise<R>): Promise<R> {
  try {
    return await attempt();
  } catch (error) {
    if (sqlStateOf(error) !== "40P01") throw error;
    return attempt();
  }
}

/** Wraps one attempt so a deadlock becomes retryable (see {@link KeRetryableDeadlockError}). */
export async function mapKeDeadlockToRetryable<T>(attempt: () => Promise<T>): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (sqlStateOf(error) === "40P01") throw new KeRetryableDeadlockError(error);
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// actor binding
// ---------------------------------------------------------------------------------------------------------------------

/** The authenticated actor of the KE ops started inside {@link withKeActor}. */
export interface KeBoundActor {
  readonly userId: string;
  readonly role: KeRole;
  /** The request lineage (strict LineageId, 1–64 chars of [A-Za-z0-9_-]); derived from the event id when absent. */
  readonly correlationId?: string;
}

/** Explicit sentinel for an actor part that could not be resolved (never a real Supabase Auth `sub`). */
export const KE_UNRESOLVED_ACTOR_USER_ID = "00000000-0000-0000-0000-000000000000";
const KE_UNRESOLVED_ACTOR_ROLE: KeRole = "author";
const LINEAGE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const actorStore = new AsyncLocalStorage<KeBoundActor>();

/**
 * Binds the authenticated KE actor for every authoring op started inside `fn` (its async context only). Throws on a
 * malformed actor — a fact never carries an identity that is not a lowercase UUID plus a KE role.
 */
export function withKeActor<T>(actor: KeBoundActor, fn: () => Promise<T>): Promise<T> {
  const userId = typeof actor.userId === "string" ? actor.userId.toLowerCase() : actor.userId;
  if (!isKeLowerUuid(userId)) throw new Error("withKeActor: userId must be a UUID");
  if (!(KE_ROLES as readonly string[]).includes(actor.role)) throw new Error(`withKeActor: unknown KE role ${JSON.stringify(actor.role)}`);
  if (actor.correlationId !== undefined && !LINEAGE_ID_RE.test(actor.correlationId)) {
    throw new Error("withKeActor: correlationId must be a LineageId (1-64 chars of [A-Za-z0-9_-])");
  }
  return actorStore.run({ userId, role: actor.role, correlationId: actor.correlationId }, fn);
}

/** The actor bound by {@link withKeActor}, if any. */
export function currentKeActor(): KeBoundActor | undefined {
  return actorStore.getStore();
}

/** What a service knows about its caller from its (frozen) signature. */
export interface KeActorHint {
  readonly userId?: string | null;
  readonly role?: KeRole | null;
}

type ActorSource = "bound" | "derived" | "unresolved";

async function resolveActor(hint: KeActorHint): Promise<{ actor: { userId: string; role: KeRole }; source: ActorSource; correlationId?: string }> {
  const bound = currentKeActor();
  if (bound) return { actor: { userId: bound.userId, role: bound.role }, source: "bound", correlationId: bound.correlationId };

  const hintedUserId = typeof hint.userId === "string" ? hint.userId.toLowerCase() : null;
  const userId = hintedUserId !== null && isKeLowerUuid(hintedUserId) ? hintedUserId : null;
  let role: KeRole | null = hint.role ?? null;
  if (role === null && userId !== null) {
    const rows = await rowsOf(sql`select ke_role::text as role from profiles where user_id = ${userId} limit 1`);
    const found = rows[0]?.role;
    if (typeof found === "string" && (KE_ROLES as readonly string[]).includes(found)) role = found as KeRole;
  }
  if (userId !== null && role !== null) return { actor: { userId, role }, source: "derived" };
  return {
    actor: { userId: userId ?? KE_UNRESOLVED_ACTOR_USER_ID, role: role ?? KE_UNRESOLVED_ACTOR_ROLE },
    source: "unresolved",
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// SQL helpers (the ambient KE transaction; table / column identifiers only from the closed KE table list)
// ---------------------------------------------------------------------------------------------------------------------

type Row = Record<string, unknown>;
export type KeRowKey = Readonly<Record<string, string | number>>;

async function rowsOf(query: SQL): Promise<Row[]> {
  const result = await resolveExecutor().execute(query);
  return Array.from(result as unknown as Iterable<Row>);
}

const KE_TABLES = new Set<string>(Object.keys(KE_AUTHORING_TABLE_KEY_COLUMNS));
const SAFE_IDENTIFIER_RE = /^[a-z_][a-z0-9_]*$/;

function assertKeTable(table: string): asserts table is KeAuthoringTable {
  if (!KE_TABLES.has(table)) throw new Error(`not a Knowledge Engine authoring table: ${JSON.stringify(table)}`);
}

function assertSafeIdentifier(name: string): void {
  if (!SAFE_IDENTIFIER_RE.test(name)) throw new Error(`unsafe SQL identifier ${JSON.stringify(name)}`);
}

const timestampColumnsCache = new Map<string, Promise<readonly string[]>>();

/** The `timestamp with time zone` columns of a KE table (cached per process; the schema is fixed at runtime). */
function timestampColumnsOf(table: KeAuthoringTable): Promise<readonly string[]> {
  let cached = timestampColumnsCache.get(table);
  if (!cached) {
    cached = rowsOf(sql`
      select a.attname::text as name
      from pg_attribute a
      where a.attrelid = to_regclass(${`public.${table}`})
        and a.attnum > 0 and not a.attisdropped
        and a.atttypid = 'timestamp with time zone'::regtype
      order by a.attnum`).then((rows) => rows.map((r) => String(r.name)));
    cached.catch(() => timestampColumnsCache.delete(table));
    timestampColumnsCache.set(table, cached);
  }
  return cached;
}

/**
 * The authoring-snapshot ROW ENCODING of `t` (contract `knowledge-engine.get-authoring-snapshot.v1`): every column by
 * name, SQL NULL as null, uuid lowercase, timestamptz as RFC 3339 UTC with exactly six fractional digits, integers as
 * numbers, text[] in stored order, jsonb verbatim — as JSON text.
 */
async function encodedRowSql(table: KeAuthoringTable): Promise<SQL> {
  const timestamps = await timestampColumnsOf(table);
  if (timestamps.length === 0) return sql`to_jsonb(t)::text`;
  const pairs = timestamps.map((column) => {
    assertSafeIdentifier(column);
    return sql`${column}::text, to_char(t.${sql.identifier(column)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
  });
  return sql`(to_jsonb(t) || jsonb_build_object(${sql.join(pairs, sql`, `)}))::text`;
}

function whereSql(filter: KeRowKey): SQL {
  const conditions = Object.entries(filter).map(([column, value]) => {
    assertSafeIdentifier(column);
    return sql`t.${sql.identifier(column)} = ${value}`;
  });
  if (conditions.length === 0) throw new Error("an empty row filter would match the whole table");
  return sql.join(conditions, sql` and `);
}

/** Every row of a KE table matching `filter` (optionally only rows this transaction wrote), in the row encoding. */
export async function readKeAuthoringRows(table: KeAuthoringTable, filter: KeRowKey, onlyWrittenInThisTx = false): Promise<Row[]> {
  assertKeTable(table);
  const encoded = await encodedRowSql(table);
  const writtenHere = onlyWrittenInThisTx ? sql` and t.xmin = pg_current_xact_id()::xid` : sql``;
  const rows = await rowsOf(sql`select ${encoded} as row from ${sql.identifier(table)} t where ${whereSql(filter)}${writtenHere}`);
  return rows.map((r) => JSON.parse(String(r.row)) as Row);
}

/** The one row of `table` with key `key`, in the row encoding, or `null` when it does not exist. */
export async function readKeAuthoringRow(table: KeAuthoringTable, key: KeRowKey): Promise<Row | null> {
  const rows = await readKeAuthoringRows(table, key);
  if (rows.length > 1) throw new Error(`${table} key ${JSON.stringify(key)} matched ${rows.length} rows`);
  return rows[0] ?? null;
}

function keyOf(table: KeAuthoringTable, row: Row): KeRowKey {
  const key: Record<string, string | number> = {};
  for (const column of KE_AUTHORING_TABLE_KEY_COLUMNS[table]) {
    const value = row[column];
    if (typeof value !== "string" && typeof value !== "number") throw new Error(`${table} row has no usable key column ${column}`);
    key[column] = value;
  }
  return key;
}

/**
 * The only tables an op may declare through an xmin scan (`touchWrittenInTx`; `carryValidationResults` reads
 * `validation_result`). Kept closed so a root op joining an enclosing transaction can snapshot them all at its start
 * (see the file header). Extend it — never bypass it — when a new op needs an xmin scan on another table.
 */
export const KE_XMIN_SCANNABLE_TABLES: readonly KeAuthoringTable[] = [
  "block_concept",
  "concept_lifecycle_event",
  "review_record",
  "validation_result",
];

function rowIdentity(table: KeAuthoringTable, row: Row): string {
  return `${table}\u0000${keAuthoringRowKey(table, keyOf(table, row))}`;
}

/**
 * For a root op joining an enclosing transaction: the post-state hashes of every xmin-scannable row the transaction
 * has written BEFORE the op started (`null` when the transaction has no xid yet, i.e. it has written nothing).
 */
async function snapshotRowsWrittenEarlierInTx(): Promise<ReadonlyMap<string, string> | null> {
  const [assigned] = await rowsOf(sql`select pg_current_xact_id_if_assigned() is not null as assigned`);
  if (assigned?.assigned !== true) return null;
  const hashes = new Map<string, string>();
  for (const table of KE_XMIN_SCANNABLE_TABLES) {
    const encoded = await encodedRowSql(table);
    const rows = await rowsOf(sql`select ${encoded} as row from ${sql.identifier(table)} t where t.xmin = pg_current_xact_id()::xid`);
    for (const r of rows) {
      const row = JSON.parse(String(r.row)) as Row;
      hashes.set(rowIdentity(table, row), keAuthoringRowHash(row));
    }
  }
  return hashes;
}

/** W5-D2 — the highest `validation_result.seq` of `entityRef` this statement can see (0 when none). */
async function validationResultSeqFloor(entityRef: string): Promise<number> {
  const [row] = await rowsOf(sql`select coalesce(max(seq), 0)::text as floor from validation_result where entity_ref = ${entityRef}`);
  return Number(row?.floor ?? 0);
}

const XID_MODULUS = "4294967296"; // 2^32: a 32-bit xid is the low half of its 64-bit xid8
const XID_HALF_RANGE = "2147483648"; // 2^31: modular xid comparison window

/**
 * W5-D2 — the ids of the `validation_result` rows of `entityRef` with `seq > floor` that THIS transaction tree wrote: the
 * top-level transaction OR any of its live subtransactions (savepoints). Why not `xmin = pg_current_xact_id()`: a row
 * inserted inside a savepoint carries the SUBtransaction xid, which no SQL function exposes. Instead:
 *   - a row is visible to us and its `xmin` is still "in progress" ⇔ it was written by our own transaction tree (rows
 *     of a concurrent in-progress transaction are invisible; rows of a rolled-back savepoint are invisible);
 *   - `pg_xact_status` needs a 64-bit xid8, so the 32-bit `xmin` is widened against our top-level xid8: our
 *     subtransaction xids are allocated AFTER the top-level one, i.e. they are the top-level xid8 plus the modular
 *     distance `(xmin - top) mod 2^32`, which is < 2^31. A row whose distance is ≥ 2^31 is OLDER than our top-level
 *     transaction and therefore not ours — it is excluded WITHOUT calling `pg_xact_status` (which would otherwise
 *     raise "transaction ID is in the future" for a mis-widened xid);
 *   - the `seq > floor` bound (floor read right before the write) keeps the scan to rows inserted during the write,
 *     so no ancient (wrapped) `xmin` is ever widened.
 * A row a concurrent transaction committed in between (read committed) has a "committed" xmin and is excluded.
 */
async function validationResultIdsWrittenByThisTransactionSince(entityRef: string, floor: number): Promise<string[]> {
  const rows = await rowsOf(sql`
    with top as (select pg_current_xact_id_if_assigned()::text::numeric as xid8),
    candidate as (
      select t.id::text as id, t.seq, mod(t.xmin::text::numeric - mod(top.xid8, ${XID_MODULUS}::numeric) + ${XID_MODULUS}::numeric, ${XID_MODULUS}::numeric) as distance, top.xid8 as top_xid8
      from validation_result t, top
      where top.xid8 is not null and t.entity_ref = ${entityRef} and t.seq > ${floor}
    )
    select id from candidate
    where case
      when distance = 0 then true
      when distance < ${XID_HALF_RANGE}::numeric then pg_xact_status((top_xid8 + distance)::text::xid8) = 'in progress'
      else false
    end
    order by seq`);
  return rows.map((r) => str(r.id, "id"));
}

// ---------------------------------------------------------------------------------------------------------------------
// published bodies (rebuilt from the post-state, closed W5-C body contract)
// ---------------------------------------------------------------------------------------------------------------------

function str(value: unknown, what: string): string {
  if (typeof value !== "string") throw new Error(`${what} is not text`);
  return value;
}

function strOrNull(value: unknown, what: string): string | null {
  return value === null || value === undefined ? null : str(value, what);
}

/**
 * The `KePublishedArtifactBody` of an artifact as the current transaction sees it, or `null` when it has no
 * publishable body (an unknown artifact, or a fact node / block without a `latest_published_version`).
 */
export async function buildKePublishedBody(kind: KeArtifactKind, artifactId: string): Promise<KePublishedBody | null> {
  switch (kind) {
    case "concept": {
      const row = await readKeAuthoringRow("concept", { id: artifactId });
      if (!row) return null;
      const aliases = (await rowsOf(sql`select alias from concept_alias where concept_id = ${artifactId}`)).map((r) => str(r.alias, "alias"));
      aliases.sort(keCompareUtf16);
      const redirect = await rowsOf(sql`select to_concept_id::text as to_id from concept_redirect where from_concept_id = ${artifactId}`);
      return {
        kind: "concept",
        artifactId,
        canonicalName: str(row.canonical_name, "canonical_name"),
        shortDefinition: str(row.short_definition, "short_definition"),
        subject: str(row.subject, "subject") as Extract<KePublishedBody, { kind: "concept" }>["subject"],
        aliases,
        redirectToConceptId: redirect[0] ? str(redirect[0].to_id, "to_concept_id") : null,
      };
    }
    case "fact_node": {
      const row = await readKeAuthoringRow("fact_node", { id: artifactId });
      const version = row ? strOrNull(row.latest_published_version, "latest_published_version") : null;
      if (!row || version === null) return null;
      const versionRow = await readKeAuthoringRow("fact_node_version", { fact_node_id: artifactId, version });
      if (!versionRow) return null;
      return {
        kind: "fact_node",
        artifactId,
        conceptId: str(row.concept_id, "concept_id"),
        volatilityTier: str(row.volatility_tier, "volatility_tier") as Extract<KePublishedBody, { kind: "fact_node" }>["volatilityTier"],
        version,
        canonicalValue: str(versionRow.canonical_value, "canonical_value"),
      };
    }
    case "block": {
      const row = await readKeAuthoringRow("block", { id: artifactId });
      const version = row ? strOrNull(row.latest_published_version, "latest_published_version") : null;
      if (!row || version === null) return null;
      const versionRows = await rowsOf(sql`select body::text as body from block_version where block_id = ${artifactId} and version = ${version}`);
      if (!versionRows[0]) return null;
      const learningObjectiveIds = keSortIdSet(
        (await rowsOf(sql`select learning_objective_id::text as id from block_learning_objective where block_id = ${artifactId}`)).map((r) => str(r.id, "id")),
      );
      const conceptIds = keSortIdSet(
        (await rowsOf(sql`select concept_id::text as id from block_concept where block_id = ${artifactId}`)).map((r) => str(r.id, "id")),
      );
      const factRefs = (await rowsOf(sql`select fact_node_id::text as id, resolution_mode::text as mode from block_fact_ref where block_id = ${artifactId}`))
        .map((r) => ({ factNodeId: str(r.id, "fact_node_id"), resolutionMode: str(r.mode, "resolution_mode") as "pinned" | "tracking" }))
        .sort((a, b) => keCompareUtf16(a.factNodeId, b.factNodeId));
      const type = str(row.type, "type");
      let quizAssessmentBlockIds: string[] | null = null;
      if (type === "quiz") {
        quizAssessmentBlockIds = (await rowsOf(sql`select assessment_block_id::text as id, position from quiz_assessment where quiz_block_id = ${artifactId}`))
          .map((r) => ({ id: str(r.id, "assessment_block_id"), position: Number(r.position) }))
          .sort((a, b) => a.position - b.position || keCompareUtf16(a.id, b.id))
          .map((r) => r.id);
      }
      return {
        kind: "block",
        artifactId,
        type,
        plane: str(row.plane, "plane") as Extract<KePublishedBody, { kind: "block" }>["plane"],
        subject: str(row.subject, "subject") as Extract<KePublishedBody, { kind: "block" }>["subject"],
        scope: str(row.scope, "scope"),
        supportsRef: strOrNull(row.supports_ref, "supports_ref"),
        version,
        body: keParseStrictJson(str(versionRows[0].body, "body")),
        learningObjectiveIds,
        conceptIds,
        factRefs,
        quizAssessmentBlockIds,
      } as KePublishedBody;
    }
    case "page": {
      const row = await readKeAuthoringRow("page", { id: artifactId });
      if (!row) return null;
      const learningObjectiveIds = keSortIdSet(
        (await rowsOf(sql`select learning_objective_id::text as id from page_learning_objective where page_id = ${artifactId}`)).map((r) => str(r.id, "id")),
      );
      const blocks = (
        await rowsOf(sql`
          select block_id::text as block_id, block_version, resolution_mode::text as mode
          from page_block where page_id = ${artifactId} order by position`)
      ).map((r) => ({
        blockId: str(r.block_id, "block_id"),
        blockVersion: str(r.block_version, "block_version"),
        resolutionMode: str(r.mode, "resolution_mode") as "pinned" | "tracking",
      }));
      return { kind: "page", artifactId, scope: str(row.scope, "scope"), learningObjectiveIds, blocks };
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// the op recorder
// ---------------------------------------------------------------------------------------------------------------------

/** What an op body declares about its writes. */
export interface KeAuthoringOpRecorder {
  /** A row the op inserted, updated or deleted, by its key columns (snake_case, as in the row encoding). */
  touch(table: KeAuthoringTable, key: KeRowKey): void;
  /** Every row CURRENTLY matching `filter` — call BEFORE an update that re-keys or a delete, so its old key is kept. */
  touchWhere(table: KeAuthoringTable, filter: KeRowKey): Promise<void>;
  /** At finalization: every row matching `filter` that THIS transaction wrote (for database-generated identities). */
  touchWrittenInTx(table: KeAuthoringTable, filter: KeRowKey): void;
  /** At finalization: the `validation_result` rows this transaction wrote for `entityRef` (effects + evidence). */
  carryValidationResults(entityRef: string): void;
  /**
   * W5-D2 — runs `write` (which inserts `validation_result` rows for `entityRef`) and declares EXACTLY the rows it
   * inserted, by id, as effects AND as validation evidence. Savepoint-safe, unlike {@link carryValidationResults}: right
   * after the write the rows are found as "visible rows of `entityRef` above the pre-write `seq` floor whose `xmin`
   * belongs to THIS transaction tree (the top-level transaction or one of its subtransactions)", see
   * {@link validationResultIdsWrittenByThisTransactionSince}. The only `validation_result` writer
   * (`DrizzleValidationService.runForPhase` / `runForVersion`) declares every row through this; the write-path scan
   * (`src/test/ke-write-path-scan.test.ts`) enforces that.
   */
  recordValidationResultWrites(entityRef: string, write: () => Promise<void>): Promise<void>;
  /** A CAS-observed prior state the op asserted (copied into `generated.prior`). */
  prior(name: string, value: unknown): void;
  /** Any other value the op generated or decided (copied into `generated`). */
  note(name: string, value: unknown): void;
  /** The op published this artifact (only for the publishing ops); the body hash is computed at finalization. */
  publish(kind: KeArtifactKind, artifactId: string): void;
}

/**
 * W5-D2 — a recorder that records nothing, for a Drizzle service that runs over IN-MEMORY test doubles (no PostgreSQL
 * transaction exists, so there is nothing to record a fact in). Production wiring never takes this path.
 */
export const KE_NO_FACT_RECORDER: KeAuthoringOpRecorder = Object.freeze({
  touch: () => {},
  touchWhere: async () => {},
  touchWrittenInTx: () => {},
  carryValidationResults: () => {},
  recordValidationResultWrites: async (_entityRef: string, write: () => Promise<void>) => write(),
  prior: () => {},
  note: () => {},
  publish: () => {},
});

interface OpFrame {
  readonly op: KeAuthoringOp;
  readonly input: Record<string, unknown>;
  readonly actorHint: KeActorHint;
  readonly prior: Record<string, unknown>;
  readonly notes: Record<string, unknown>;
  readonly publications: { kind: KeArtifactKind; artifactId: string }[];
}

interface RootState {
  /**
   * The root op itself started inside a savepoint frame (e.g. `withKeSavepoint(() => op())` within an enclosing
   * `runKeOp`): EVERY row it writes then carries a subtransaction xid, so no xmin-scanned declaration can be honoured.
   */
  readonly startedInSavepoint: boolean;
  /** `ambientKeSavepointCount()` when the root op started (it may join a transaction that already used savepoints). */
  readonly savepointsAtStart: number;
  /**
   * Only for a root op that joined an enclosing transaction which had already written: row identity → post-state hash
   * of every xmin-scannable row written before the op started (see {@link snapshotRowsWrittenEarlierInTx}).
   */
  readonly preOpRowHashes: ReadonlyMap<string, string> | null;
  readonly root: OpFrame;
  readonly nested: OpFrame[];
  readonly touched: Map<string, { table: KeAuthoringTable; key: KeRowKey }>;
  readonly writtenInTx: { table: KeAuthoringTable; filter: KeRowKey }[];
  readonly validationRefs: Set<string>;
  /** W5-D2 — `validation_result` ids declared by {@link KeAuthoringOpRecorder.recordValidationResultWrites}. */
  readonly declaredValidationIds: Set<string>;
}

interface ActiveOp {
  readonly state: RootState;
  readonly frame: OpFrame;
}

const opStore = new AsyncLocalStorage<ActiveOp>();

function recorderFor(state: RootState, frame: OpFrame): KeAuthoringOpRecorder {
  const touch = (table: KeAuthoringTable, key: KeRowKey): void => {
    assertKeTable(table);
    state.touched.set(`${table}\u0000${keAuthoringRowKey(table, key)}`, { table, key: { ...key } });
  };
  return {
    touch,
    async touchWhere(table, filter) {
      for (const row of await readKeAuthoringRows(table, filter)) touch(table, keyOf(table, row));
    },
    touchWrittenInTx(table, filter) {
      assertKeTable(table);
      if (!KE_XMIN_SCANNABLE_TABLES.includes(table)) {
        throw new Error(`touchWrittenInTx(${table}): not an xmin-scannable table (KE_XMIN_SCANNABLE_TABLES); declare the rows with touch() by key`);
      }
      assertNotInSavepoint(`touchWrittenInTx(${table})`);
      state.writtenInTx.push({ table, filter: { ...filter } });
    },
    carryValidationResults(entityRef) {
      assertNotInSavepoint("carryValidationResults");
      state.validationRefs.add(entityRef);
    },
    async recordValidationResultWrites(entityRef, write) {
      const floor = await validationResultSeqFloor(entityRef);
      await write();
      for (const id of await validationResultIdsWrittenByThisTransactionSince(entityRef, floor)) {
        touch("validation_result", { id });
        state.declaredValidationIds.add(id);
      }
    },
    prior(name, value) {
      frame.prior[name] = value;
    },
    note(name, value) {
      frame.notes[name] = value;
    },
    publish(kind, artifactId) {
      frame.publications.push({ kind, artifactId });
    },
  };
}

/**
 * The xmin scans see only TOP-LEVEL writes (see the file header): never declare one from inside a savepoint frame —
 * whether the op body opened it or the root op itself was started inside one.
 */
function assertNotInSavepoint(what: string): void {
  if (isAmbientKeSavepointFrame()) {
    throw new Error(
      `${what} was declared inside a savepoint: rows written there carry a subtransaction xid the xmin scan cannot see; declare them with touch() by key`,
    );
  }
}

/** Converts a value into the JSON form a fact carries: `Date` → ISO-8601 UTC, `undefined` members dropped. */
export function toKeFactJson(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => (v === undefined ? null : toKeFactJson(v)));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) if (v !== undefined) out[k] = toKeFactJson(v);
    return out;
  }
  return value;
}

export interface KeAuthoringOpSpec {
  readonly op: KeAuthoringOp;
  /** The op's input exactly as the service accepted it (identity arguments excluded — they form the actor). */
  readonly input: Record<string, unknown>;
  readonly actor: KeActorHint;
  /** Only `serializable` is used by the KE ops (merge, appendBlock); omitted = read committed. */
  readonly isolation?: KeOpOptions["isolation"];
  /** A `withSerializationRetry` runner; each attempt is a fresh transaction (see `runKeOp`). */
  readonly retry?: KeOpOptions["retry"];
}

/** Runs one Knowledge Engine write op with its fact (see the file header). */
export async function runKeAuthoringOp<T>(spec: KeAuthoringOpSpec, body: (recorder: KeAuthoringOpRecorder) => Promise<T>): Promise<T> {
  const newFrame = (): OpFrame => ({
    op: spec.op,
    input: toKeFactJson(spec.input) as Record<string, unknown>,
    actorHint: spec.actor,
    prior: {},
    notes: {},
    publications: [],
  });

  const active = opStore.getStore();
  if (active !== undefined) {
    // Nested op: join the outer op's transaction and fact.
    const frame = newFrame();
    active.state.nested.push(frame);
    return runKeOp(() => opStore.run({ state: active.state, frame }, () => body(recorderFor(active.state, frame))), {
      isolation: spec.isolation,
    });
  }

  const opensTransaction = currentAmbientKeTx() === undefined;
  const retry = spec.retry ?? (opensTransaction && spec.isolation !== "serializable" ? retryKeDeadlockOnce : undefined);
  return runKeOp(
    async () => {
      if (opensTransaction && spec.isolation === "serializable") {
        // Before the transaction snapshot (utility statement): serializes SERIALIZABLE ops with every stream writer.
        await resolveExecutor().execute(sql`lock table ke_authoring_stream in share row exclusive mode`);
      }
      const frame = newFrame();
      const state: RootState = {
        startedInSavepoint: isAmbientKeSavepointFrame(),
        savepointsAtStart: ambientKeSavepointCount(),
        // A transaction this op opened has written nothing yet: only a joined one can hold earlier writes.
        preOpRowHashes: opensTransaction ? null : await snapshotRowsWrittenEarlierInTx(),
        root: frame,
        nested: [],
        touched: new Map(),
        writtenInTx: [],
        validationRefs: new Set(),
        declaredValidationIds: new Set(),
      };
      const result = await opStore.run({ state, frame }, () => body(recorderFor(state, frame)));
      await opStore.run({ state, frame }, () => emitFact(state));
      return result;
    },
    { isolation: spec.isolation, retry },
  );
}

/** True while a Knowledge Engine authoring op is running in this async context. */
export function isKeAuthoringOpActive(): boolean {
  return opStore.getStore() !== undefined;
}

interface FrameSnapshot {
  readonly frame: OpFrame;
  readonly prior: Record<string, unknown>;
  readonly notes: Record<string, unknown>;
  readonly publications: number;
}

function snapshotFrame(frame: OpFrame): FrameSnapshot {
  return { frame, prior: { ...frame.prior }, notes: { ...frame.notes }, publications: frame.publications.length };
}

function restoreFrame(snapshot: FrameSnapshot): void {
  const { frame } = snapshot;
  for (const key of Object.keys(frame.prior)) delete frame.prior[key];
  Object.assign(frame.prior, snapshot.prior);
  for (const key of Object.keys(frame.notes)) delete frame.notes[key];
  Object.assign(frame.notes, snapshot.notes);
  frame.publications.length = snapshot.publications;
}

/**
 * W5-D2 — runs a BEST-EFFORT (error-swallowing) step inside a SAVEPOINT (`withKeSavepoint`) AND keeps the op recorder
 * consistent with what the savepoint keeps: when the step throws, PostgreSQL rolls the savepoint back, so everything the
 * step declared to the active authoring op (touched rows, xmin-scan / validation declarations, nested op frames, notes,
 * priors, publications of the frames that existed before) is rolled back too, and the error is re-thrown for the
 * caller to swallow. Without an active op it is exactly `withKeSavepoint` (no ambient transaction → `fn()` directly).
 *
 * Why: a swallowed SQL error inside the ambient transaction would otherwise abort it (SQLSTATE 25P02), so the op would
 * fail closed at its next statement instead of returning its typed rejection (the D1 open note on
 * `ReviewService.assertExitForVersion` inside `block.promote_update_version`).
 */
export async function withKeAuthoringSavepoint<T>(fn: () => Promise<T>): Promise<T> {
  const active = opStore.getStore();
  if (active === undefined) return withKeSavepoint(fn);
  const { state } = active;
  const touched = new Map(state.touched);
  const writtenInTx = state.writtenInTx.length;
  const validationRefs = new Set(state.validationRefs);
  const declaredValidationIds = new Set(state.declaredValidationIds);
  const nested = state.nested.length;
  const frames = [state.root, ...state.nested].map(snapshotFrame);
  try {
    return await withKeSavepoint(fn);
  } catch (error) {
    state.touched.clear();
    for (const [key, value] of touched) state.touched.set(key, value);
    state.writtenInTx.length = writtenInTx;
    state.validationRefs.clear();
    for (const ref of validationRefs) state.validationRefs.add(ref);
    state.declaredValidationIds.clear();
    for (const id of declaredValidationIds) state.declaredValidationIds.add(id);
    state.nested.length = nested;
    frames.forEach(restoreFrame);
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// finalization
// ---------------------------------------------------------------------------------------------------------------------

const GENERATED_COLUMNS = ["id", "seq", "created_at", "updated_at"] as const;
const OCCURRED_AT_FORMAT = 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"';
const MAX_OCCURRED_AT = "9999-12-31T23:59:59.999999Z";

function generatedOf(frame: OpFrame, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const generated: Record<string, unknown> = { ...frame.notes, ...extra };
  if (Object.keys(frame.prior).length > 0) generated.prior = frame.prior;
  return toKeFactJson(generated) as Record<string, unknown>;
}

async function publicationOf(kind: KeArtifactKind, artifactId: string): Promise<KeLegacyMutationPublication | { skipped: string }> {
  const body = await buildKePublishedBody(kind, artifactId);
  if (body === null) return { skipped: `${kind} ${artifactId} has no publishable body (no latest_published_version)` };
  return {
    kind,
    artifactId,
    semver: body.kind === "fact_node" || body.kind === "block" ? body.version : null,
    bodyHash: keContentHash(body),
  };
}

/** False for a scanned row the enclosing transaction wrote before the op started and the op left unchanged. */
function writtenByThisOp(state: RootState, table: KeAuthoringTable, row: Row): boolean {
  const before = state.preOpRowHashes?.get(rowIdentity(table, row));
  return before === undefined || before !== keAuthoringRowHash(row);
}

/**
 * The validation evidence of the op: the TOP-LEVEL rows the xmin scan finds for the carried refs
 * ({@link KeAuthoringOpRecorder.carryValidationResults}) UNION the rows declared by id
 * ({@link KeAuthoringOpRecorder.recordValidationResultWrites}, savepoint-safe), deduplicated by id, in `seq` order.
 */
async function validationResultsWrittenHere(
  state: RootState,
  refs: Iterable<string>,
): Promise<{ rows: KeLegacyValidationResult[]; keys: KeRowKey[] }> {
  const byId = new Map<string, Row>();
  for (const entityRef of refs) {
    for (const row of await readKeAuthoringRows("validation_result", { entity_ref: entityRef }, true)) {
      if (writtenByThisOp(state, "validation_result", row)) byId.set(str(row.id, "id"), row);
    }
  }
  for (const id of state.declaredValidationIds) {
    if (byId.has(id)) continue;
    const row = await readKeAuthoringRow("validation_result", { id });
    if (row === null) throw new Error(`declared validation_result ${id} is not visible at finalization`);
    byId.set(id, row);
  }
  const collected = [...byId.values()];
  collected.sort((a, b) => Number(a.seq) - Number(b.seq));
  return {
    rows: collected.map((r) => ({
      id: str(r.id, "id"),
      seq: Number(r.seq),
      entityRef: str(r.entity_ref, "entity_ref"),
      version: strOrNull(r.version, "version"),
      overall: str(r.overall, "overall") as KeLegacyValidationResult["overall"],
      violatedCodes: (r.violated_codes as unknown[]).map((c) => str(c, "violated_code")),
      loci: (r.loci as unknown[]).map((l) => str(l, "locus")),
      registryVersion: str(r.registry_version, "registry_version"),
    })),
    keys: collected.map((r) => ({ id: str(r.id, "id") })),
  };
}

async function emitFact(state: RootState): Promise<void> {
  const { root } = state;
  const recorder = recorderFor(state, root);

  // W5-D2: only `touchWrittenInTx` makes the op's EFFECTS depend on the xmin scan. Validation evidence does not: every
  // `validation_result` row is declared by id by its only writer (`recordValidationResultWrites`, savepoint-safe — the
  // write-path scan pins that), and the carried-ref scan below only ADDS top-level rows to that set. So a savepoint
  // opened while `carryValidationResults` is pending (e.g. `ReviewService.assertExitForVersion`'s best-effort steps
  // inside `block.promote_update_version`) is fine; `carryValidationResults` itself is still refused INSIDE a savepoint.
  const xminScanPending = state.writtenInTx.length > 0;
  if (xminScanPending && (state.startedInSavepoint || isAmbientKeSavepointFrame() || ambientKeSavepointCount() > state.savepointsAtStart)) {
    // Fail closed: a row written inside a savepoint (one the op opened, or the one the op itself runs in) carries a
    // subtransaction xid and would be invisible to the xmin scan below — the op would commit with missing effects.
    throw new Error(
      `${root.op}: an xmin-scanned declaration (touchWrittenInTx / carryValidationResults) is pending but the op ran in or opened a savepoint, so its rows could be missed; declare them with touch() by key`,
    );
  }

  for (const { table, filter } of state.writtenInTx) {
    for (const row of await readKeAuthoringRows(table, filter, true)) {
      if (writtenByThisOp(state, table, row)) recorder.touch(table, keyOf(table, row));
    }
  }
  const validation =
    state.validationRefs.size > 0 || state.declaredValidationIds.size > 0
      ? await validationResultsWrittenHere(state, state.validationRefs)
      : { rows: [], keys: [] };
  for (const key of validation.keys) recorder.touch("validation_result", key);

  if (state.touched.size === 0) return; // the op wrote nothing: no fact

  // effects (post-state hashes) + the generated values of every surviving row
  const effects: KeLegacyMutationEffect[] = [];
  const generatedRows: { table: KeAuthoringTable; key: string; values: Record<string, unknown> }[] = [];
  for (const { table, key } of state.touched.values()) {
    const row = await readKeAuthoringRow(table, key);
    const canonicalKey = keAuthoringRowKey(table, key);
    effects.push({ table, key: canonicalKey, postStateHash: row === null ? null : keAuthoringRowHash(row) });
    if (row !== null) {
      const values: Record<string, unknown> = {};
      for (const column of GENERATED_COLUMNS) if (column in row) values[column] = row[column];
      if (Object.keys(values).length > 0) generatedRows.push({ table, key: canonicalKey, values });
    }
  }
  effects.sort(keCompareEffects);
  generatedRows.sort(keCompareEffects);

  const { actor, source, correlationId: boundCorrelationId } = await resolveActor(root.actorHint);

  // publication: only the root op of a publishing kind carries it; anything else is recorded in `generated`. Nested
  // ops' publications stay in `generated.nestedOps[].generated.publications` (never lifted; W5-D2 decides, see header).
  const extra: Record<string, unknown> = { actorSource: source };
  if (generatedRows.length > 0) extra.rows = generatedRows;
  let publication: KeLegacyMutationPublication | undefined;
  for (const requested of root.publications) {
    const outcome = await publicationOf(requested.kind, requested.artifactId);
    if ("skipped" in outcome) extra.publicationSkipped = outcome.skipped;
    else if (publication === undefined && (KE_PUBLISHING_OPS as readonly string[]).includes(root.op)) publication = outcome;
    else throw new KeAuthoringFactRejectedError("INVALID_PAYLOAD", root.op, "more than one publication, or a publication on a non-publishing op");
  }
  if (state.nested.length > 0) {
    const nestedOps: Record<string, unknown>[] = [];
    for (const frame of state.nested) {
      const nestedExtra: Record<string, unknown> = {};
      const publications: unknown[] = [];
      for (const requested of frame.publications) publications.push(await publicationOf(requested.kind, requested.artifactId));
      if (publications.length > 0) nestedExtra.publications = publications;
      nestedOps.push({ op: frame.op, input: frame.input, generated: generatedOf(frame, nestedExtra) });
    }
    extra.nestedOps = nestedOps;
  }
  const carriesValidation = (KE_VALIDATION_WRITING_OPS as readonly string[]).includes(root.op);
  if (validation.rows.length > 0 && !carriesValidation) extra.validationResults = validation.rows;

  const payload: KeLegacyMutationPayload = {
    op: root.op,
    actor,
    input: root.input,
    generated: generatedOf(root, extra),
    effects: effects as KeLegacyMutationPayload["effects"], // non-empty: checked above (state.touched.size > 0)
    ...(publication ? { publication } : {}),
    ...(carriesValidation && validation.rows.length > 0 ? { validationResults: validation.rows } : {}),
  };
  if (!isKeCanonicalizable(payload)) throw new KeAuthoringFactRejectedError("NON_CANONICAL_JSON", root.op);
  if (!isKeLegacyMutationPayload(payload)) throw new KeAuthoringFactRejectedError("INVALID_PAYLOAD", root.op);

  const eventId = randomUUID();
  const correlationId = boundCorrelationId ?? `ke-fact-${eventId.replace(/-/g, "")}`;
  const envelopeFor = (aggregateVersion: number, occurredAt: string): KeLegacyMutationRecordedEvent => ({
    eventId,
    type: KE_LEGACY_MUTATION_EVENT_TYPE,
    version: KE_LEGACY_MUTATION_V1_EVENT_VERSION,
    occurredAt,
    traceId: correlationId,
    producer: KE_LEGACY_MUTATION_PRODUCER,
    payload,
    correlationId,
    causationId: null,
    aggregateType: KE_LEGACY_MUTATION_AGGREGATE_TYPE,
    aggregateId: KE_LEGACY_MUTATION_AGGREGATE_ID,
    aggregateVersion,
  });

  // Cheap pre-check with the widest possible sequence / timestamp, so an oversize fact never takes the stream lock.
  const widest = keLegacyFactAdmissionFailure(envelopeFor(Number.MAX_SAFE_INTEGER, MAX_OCCURRED_AT));
  if (widest !== null) throw new KeAuthoringFactRejectedError(widest as KeAuthoringFactRejectedError["code"], root.op);

  // LAST statements: allocate the gapless sequence (row lock held to commit), then insert the fact.
  const allocated = await rowsOf(sql`
    update ke_authoring_stream set last_sequence = last_sequence + 1
    where stream = 'global'
    returning last_sequence, to_char(clock_timestamp() at time zone 'UTC', ${OCCURRED_AT_FORMAT}) as occurred_at`);
  if (allocated.length !== 1) throw new Error("ke_authoring_stream 'global' row is missing (migration 0054 not applied?)");
  const sequence = Number(allocated[0].last_sequence);
  const envelope = envelopeFor(sequence, str(allocated[0].occurred_at, "occurred_at"));
  const failure = keLegacyFactAdmissionFailure(envelope);
  if (failure !== null) throw new KeAuthoringFactRejectedError(failure as KeAuthoringFactRejectedError["code"], root.op);
  const envelopeText = JSON.stringify(envelope);

  await resolveExecutor().execute(sql`
    insert into ke_authoring_fact
      (event_type, aggregate_type, aggregate_id, actor_user_id, payload, sequence, event_id, envelope, envelope_bytes)
    values (
      ${KE_LEGACY_MUTATION_EVENT_TYPE}, ${KE_LEGACY_MUTATION_AGGREGATE_TYPE}, ${KE_LEGACY_MUTATION_AGGREGATE_ID},
      ${actor.userId === KE_UNRESOLVED_ACTOR_USER_ID ? null : actor.userId}, ${JSON.stringify(payload)}::jsonb, ${sequence}, ${eventId},
      ${envelopeText}::jsonb, ${keUtf8ByteLength(envelopeText)}
    )`);
}
