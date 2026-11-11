/**
 * @fileoverview W4-T — the projection READ POINTER (PLATFORM_ARCHITECTURE §R10 "atomically switch the projection / read
 * pointer", §J15 step 5): one `projection_pointer` row per projection naming the version that the read path and the runtime
 * serve. Source-agnostic: nothing here knows a source, a table of a read model or an owner.
 *
 *  - No row means the projection's INITIAL version (the caller states it: the version every row was written under before a
 *    rebuild ever ran), so a store migrated before W4-T keeps serving exactly what it served.
 *  - The switch is ONE compare-and-set inside the caller's transaction: it moves `active_version` from `fromVersion` to
 *    `toVersion` only while the pointer still names `fromVersion`, records the previous version and the rebuild that switched
 *    it, and is idempotent (a retry after a committed switch reports `ALREADY_ACTIVE`). A reader in its own transaction sees
 *    either the old or the new version, never a mix — the pointer is a single row.
 *  - The VERSION WRITE GUARD (W4-T review: retire / cancel are proof-based, not time-based). Every L4 transaction that writes
 *    rows of a projection version (the consume pass and its dual-apply, every snapshot attach, the quarantine and re-drive,
 *    the Preparation-scope record) first calls {@link assertProjectionVersionWritable}: under the projection's SHARED
 *    version lock it checks that the target version is still writable — the version the pointer names, or the `to_version`
 *    of a rebuild that is still building it from that version — and throws otherwise, so nothing of that write commits.
 *    Every step that takes writability AWAY (the switch, a cancel, a retire) first takes the same lock EXCLUSIVELY
 *    ({@link lockProjectionVersionWrites}): it waits for every writer that already passed the check to commit, and every
 *    later writer sees the committed new state. So once a version stopped being writable, no write to it can commit —
 *    whatever the timing of a stalled pass — and a purge after that is final. The lock is an advisory one keyed by the
 *    projection, so it works before the pointer row exists (no switch yet) and costs one shared lock per write.
 *    Without a pointer row no switch ever happened, so every rebuild was built from the initial version: the served version
 *    is then the latest rebuild's `from_version`, and with no rebuild at all every version is writable (a single-version
 *    store, as before W4-T).
 */

import type postgres from "postgres";
import { InvalidProjectionInputError, ProjectionVersionNotWritableError } from "./errors.js";
import { assertProjectionIdentity, isUuid, type L4Transaction, type ProjectionIdentity } from "./model.js";

const NAME_RE = /^[a-z][a-z0-9_.-]{0,63}$/;

function assertPointerName(name: string): void {
  if (typeof name !== "string" || !NAME_RE.test(name)) throw new InvalidProjectionInputError("projection name must match ^[a-z][a-z0-9_.-]{0,63}$");
}

function assertVersion(version: number, label: string): void {
  if (!Number.isSafeInteger(version) || version < 1) throw new InvalidProjectionInputError(`${label} must be an integer >= 1`);
}

export interface ProjectionPointer {
  readonly projectionName: string;
  readonly activeVersion: number;
  /** The version served before the last switch (null before any switch). */
  readonly previousVersion: number | null;
  /** The rebuild that performed the last switch (null before any switch). */
  readonly rebuildId: string | null;
  /** ISO instant of the last switch (null before any switch). */
  readonly switchedAt: string | null;
}

interface PointerRow {
  readonly active_version: number;
  readonly previous_version: number | null;
  readonly rebuild_id: string | null;
  readonly switched_at: string | null;
}

/** The projection's pointer (the initial version when no switch ever happened). Works on a pool or inside a transaction. */
export async function readProjectionPointer(sql: postgres.Sql | L4Transaction, projectionName: string, initialVersion: number): Promise<ProjectionPointer> {
  assertPointerName(projectionName);
  assertVersion(initialVersion, "the initial version");
  const rows = await sql<PointerRow[]>`
    SELECT active_version, previous_version, rebuild_id::text AS rebuild_id,
           to_char(switched_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS switched_at
    FROM projection_pointer WHERE projection_name = ${projectionName}
  `;
  const row = rows[0];
  if (!row) return { projectionName, activeVersion: initialVersion, previousVersion: null, rebuildId: null, switchedAt: null };
  return {
    projectionName,
    activeVersion: Number(row.active_version),
    previousVersion: row.previous_version === null ? null : Number(row.previous_version),
    rebuildId: row.rebuild_id === null ? null : String(row.rebuild_id),
    switchedAt: row.switched_at === null ? null : String(row.switched_at),
  };
}

/** The version the read path and the runtime serve right now. */
export async function readActiveProjectionVersion(sql: postgres.Sql | L4Transaction, projectionName: string, initialVersion: number): Promise<number> {
  return (await readProjectionPointer(sql, projectionName, initialVersion)).activeVersion;
}

export interface PointerSwitchRequest {
  readonly projectionName: string;
  readonly initialVersion: number;
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly rebuildId: string;
}

export type PointerSwitchOutcome =
  /** The pointer moved from `fromVersion` to `toVersion` in the caller's transaction. */
  | { readonly outcome: "SWITCHED" }
  /** The pointer already names `toVersion` (an idempotent retry). Nothing was written. */
  | { readonly outcome: "ALREADY_ACTIVE" }
  /** The pointer names another version: nothing was written. */
  | { readonly outcome: "CONFLICT"; readonly activeVersion: number };

/**
 * Compare-and-set of the read pointer INSIDE the caller's transaction (the caller commits it together with its own workflow
 * state, so the cutover and its record are one atomic unit). The pointer row is locked first, so two concurrent switches
 * serialize and the second sees the first one's result.
 */
export async function switchProjectionPointer(tx: L4Transaction, request: PointerSwitchRequest): Promise<PointerSwitchOutcome> {
  assertPointerName(request.projectionName);
  assertVersion(request.initialVersion, "the initial version");
  assertVersion(request.fromVersion, "fromVersion");
  assertVersion(request.toVersion, "toVersion");
  if (request.toVersion === request.fromVersion) throw new InvalidProjectionInputError("a switch needs two different versions");
  if (!isUuid(request.rebuildId)) throw new InvalidProjectionInputError("rebuildId must be a UUID");

  // make sure the row exists (at the initial version) so it can be locked; a concurrent insert is absorbed by the conflict clause
  await tx`
    INSERT INTO projection_pointer (projection_name, active_version)
    VALUES (${request.projectionName}, ${request.initialVersion})
    ON CONFLICT (projection_name) DO NOTHING
  `;
  const rows = await tx<{ active_version: number }[]>`
    SELECT active_version FROM projection_pointer WHERE projection_name = ${request.projectionName} FOR UPDATE
  `;
  const active = Number(rows[0]?.active_version);
  if (active === request.toVersion) return { outcome: "ALREADY_ACTIVE" };
  if (active !== request.fromVersion) return { outcome: "CONFLICT", activeVersion: active };
  await tx`
    UPDATE projection_pointer SET
      active_version = ${request.toVersion},
      previous_version = ${request.fromVersion},
      rebuild_id = ${request.rebuildId}::uuid,
      switched_at = now(),
      updated_at = now()
    WHERE projection_name = ${request.projectionName} AND active_version = ${request.fromVersion}
  `;
  return { outcome: "SWITCHED" };
}

// ---------------------------------------------------------------------------------------------------------------------
// the version write guard
// ---------------------------------------------------------------------------------------------------------------------

/** The rebuild states in which a rebuild is still building its `to_version` (the workflow's BUILDING states). */
export const VERSION_BUILDING_REBUILD_STATES = ["SNAPSHOTTING", "VALIDATING", "PAUSED"] as const;
const BUILDING_SQL_LIST = VERSION_BUILDING_REBUILD_STATES.map((s) => `'${s}'`).join(", ");

const versionLockKey = (projectionName: string): string => `kpss-read-api:projection-version:${projectionName}`;

/**
 * Takes the projection's version lock EXCLUSIVELY for the rest of the caller's transaction. Called FIRST (before any row
 * lock) by every step that takes writability away from a version — the switch, a cancel, a retire — so it waits for every
 * in-flight writer that already passed {@link assertProjectionVersionWritable} and every later writer sees its commit.
 */
export async function lockProjectionVersionWrites(tx: L4Transaction, projectionName: string): Promise<void> {
  assertPointerName(projectionName);
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${versionLockKey(projectionName)}::text, 0))`;
}

/**
 * Whether `projection.version` is writable right now, read under the projection's SHARED version lock (held for the rest of
 * the caller's transaction): the version the pointer names, or the `to_version` of a rebuild still building it from that
 * version. Without a pointer row the served version is the latest rebuild's `from_version` (no switch ever happened), and
 * with no rebuild either every version is writable.
 */
export async function isProjectionVersionWritable(tx: L4Transaction, projection: ProjectionIdentity): Promise<boolean> {
  assertProjectionIdentity(projection);
  await tx`SELECT pg_advisory_xact_lock_shared(hashtextextended(${versionLockKey(projection.name)}::text, 0))`;
  // one statement (one snapshot), taken after the lock: it sees every committed switch / cancel / retire
  const rows = await tx.unsafe(
    `SELECT
       (SELECT active_version FROM projection_pointer WHERE projection_name = $1)::text AS pointer_active,
       (SELECT from_version FROM projection_rebuilds WHERE projection_name = $1 ORDER BY created_at DESC LIMIT 1)::text AS latest_from,
       (SELECT from_version FROM projection_rebuilds
         WHERE projection_name = $1 AND to_version = $2 AND state IN (${BUILDING_SQL_LIST})
         ORDER BY created_at DESC LIMIT 1)::text AS building_from`,
    [projection.name, projection.version],
  );
  const row = rows[0] ?? {};
  const present = (v: unknown): v is string => v !== null && v !== undefined;
  const active = present(row.pointer_active) ? Number(row.pointer_active) : present(row.latest_from) ? Number(row.latest_from) : null;
  if (active === null) return true;
  if (active === projection.version) return true;
  return present(row.building_from) && Number(row.building_from) === active;
}

/**
 * The guard every L4 write of a projection version calls FIRST inside its own transaction (see the file overview): throws
 * {@link ProjectionVersionNotWritableError} when the version is no longer writable, so the whole write rolls back.
 */
export async function assertProjectionVersionWritable(tx: L4Transaction, projection: ProjectionIdentity): Promise<void> {
  if (!(await isProjectionVersionWritable(tx, projection))) throw new ProjectionVersionNotWritableError();
}
