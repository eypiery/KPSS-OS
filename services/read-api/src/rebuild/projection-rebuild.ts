/**
 * @fileoverview W4-T — the `RebuildProjection` workflow, owned by the Read API (docs/architecture/W4O_TO_W4T_READ_PATH.md
 * "W4-T"; PLATFORM_ARCHITECTURE §R10 / §J15). It builds `v_next = active + 1` beside the served version, source by source, and
 * cuts the read pointer over only after `v_next` validated. Source-agnostic: the sources, the per-learner bootstrap INTO a
 * version and the per-learner read-model comparison are ports the composition root supplies; nothing here calls an owner, names
 * a read-model table or knows a source's vocabulary. A rebuild NEVER writes to a source domain: its only owner contact is the
 * existing snapshot bootstrap (read-only snapshot queries), and its only writes are L4 rows of `v_next`, its own workflow
 * record, its per-learner resume rows and — at the cutover — the read pointer.
 *
 * Steps (§J15), each idempotent and resumable from its persisted state:
 *  1. init (`start`): ONE open rebuild per projection (`projection_rebuilds`, partial unique index); `from_version` = the
 *     pointer's active version, `to_version` = from + 1; any leftover `v_next` row of an earlier cancelled attempt and any row
 *     of a version BELOW the active one are purged first — in bounded batches, then a final check in the init transaction.
 *     With the version write guard (below) no guarded writer can leave such a row behind any more (a cancel / retire purges
 *     to the end); the sweep is defence in depth against rows written outside the guarded paths (raw SQL, a store written
 *     before the guard existed). Re-running `start` while a rebuild is open returns it (idempotent on (projection, v_next)).
 *  2. snapshot (`run`, state SNAPSHOTTING): per source, for every learner of the ROSTER, the source's existing W4-J bootstrap
 *     attaches the owner snapshot INTO `v_next` at that source's own watermark (each learner stream has its own position — there
 *     is no global snapshot). The roster is the distinct learners holding a checkpoint of `v_current` or `v_next` (any source),
 *     never a fenced one: a learner never seen by any source is out of scope until an owner roster query exists. Every learner
 *     outcome is recorded (`projection_rebuild_learners`: outcome + watermark), so a crash resumes at the next learner — a
 *     learner with a row is never fetched again. The roster is walked with a keyset cursor per source pass (newcomers behind
 *     the cursor are left to the validation's catch-up). A learner whose bootstrap fails — or whose snapshot attached but left
 *     the stream QUARANTINED — gets a FAILED row (code, attempt count, capped exponential backoff) and the walk CONTINUES with
 *     the next learner: one bad learner never blocks the others. A source with FAILED learners ends FAILED (the run stops before
 *     validation, `SOURCE_FAILED`); the next `run` retries only what is left and due. A learner that keeps failing is accepted
 *     only by the operator's explicit `run({ acceptFailures: true })` (SKIPPED_ACCEPTED: never retried, excluded from the
 *     validation's missing / blocked counts — its stream is then repaired by the runner after the switch, as any warming one).
 *  3. tails — DUAL-APPLY (chosen over attach-then-catch-up): while a rebuild is building (SNAPSHOTTING / VALIDATING / PAUSED)
 *     the runtime's consume pass applies every fetched message to the active version AND to `v_next`
 *     ({@link readLiveProjectionVersions}, resolved after the fetch). `v_next` streams are SNAPSHOT_REQUIRED, so an event that
 *     reaches `v_next` before the learner's snapshot is durably buffered (WARMING) by the existing apply engine, and the attach
 *     at watermark W drops every buffered event <= W and drains the tail > W in order — exactly the engine's
 *     snapshot + tail + idempotent-overlap rule. Nothing replays the transient backbone (its receipts are transport acks, not
 *     history), so no extra cursor or retention is needed.
 *  4. validate (state VALIDATING): a catch-up pass over the roster (learners that appeared meanwhile), then per source the row
 *     counts of the learners whose streams are attached, LIVE and at the SAME applied watermark in both versions, the learners
 *     attached in `v_current` but missing from `v_next` (without a recorded owner skip or operator acceptance), the `v_next`
 *     streams that are attached in both versions but NOT provably caught up — QUARANTINED, or (after one bounded settle and
 *     re-check) GAP or behind the position `v_current` had at the first check — and a deterministic sample of learners whose
 *     read models (`compareLearner`) must be equal at both versions. A difference is tolerated only when it is benign:
 *     `v_current` still WARMING, or `v_next` LIVE at or past `v_current`. Any mismatch PAUSES for the operator — no cutover.
 *     `run({ resumePaused: true })` re-validates after the operator's review; `cancel` abandons.
 *  5. switch (`switchActive`): ONE transaction takes the projection's version lock EXCLUSIVELY, locks the workflow record,
 *     compare-and-sets the read pointer `from -> to` and records SWITCHED — never partial, idempotent (a retry is
 *     ALREADY_SWITCHED). From its commit on `v_old` is no longer writable.
 *  6. retire (`retire`): a SEPARATE step, allowed only once the pointer is confirmed on `to` (plus an optional extra delay,
 *     `retireGraceMs`, default 0 — not needed for safety); under the EXCLUSIVE version lock it records RETIRED, then purges
 *     every `v_old` row in bounded batches; idempotent (a repeat finishes an interrupted purge).
 * `cancel` is allowed at any step BEFORE the switch: under the EXCLUSIVE version lock it closes the record (CANCELLED), then
 * purges the `v_next` rows.
 *
 * PROOF-BASED RETIRE / CANCEL (the version write guard, `projection-pointer.ts`). Every L4 write of a projection version —
 * the consume pass and its dual-apply, every bootstrap / snapshot attach (the rebuild's own included), the quarantine and
 * re-drive, the Preparation-scope record and its repair — proves inside its own transaction, under the projection's SHARED
 * version lock, that its target is still writable (the active version, or the `to_version` of a rebuild still building it)
 * and aborts otherwise. The switch, a cancel and a retire take that lock EXCLUSIVELY before they change the state, so they
 * wait for every writer already past the check, and every later writer sees the committed new state: after the switch no
 * write to `v_old` can commit, after a cancel none to `v_next` — whatever the timing of a stalled pass or bootstrap — and the
 * purge that follows is final (a consume pass refused that way does not ack the message; the next pass redelivers it to the
 * versions writable then).
 *
 * SINGLE RUNNER. `run` holds a SESSION-level advisory lock keyed by the rebuild id on one reserved connection for its whole
 * duration (released at its end, and by the server if the process dies). A second concurrent `run` of the same rebuild
 * returns at once, changing nothing, with the record's status marked `runRefused: "RUN_IN_PROGRESS"` (CLI exit 6).
 *
 * Every state transition is a compare-and-set on the expected current state (a cancel committed mid-run is never overwritten
 * back to an open state); the per-source progress and the validation are written only while the record is still working; a
 * resume row is inserted only under the record's share lock and the learner's purge guard. Every purge commits the closing
 * state FIRST (so the consume pass stops targeting the version) and then deletes in bounded batches of short transactions,
 * counting rows without returning them; each batch re-checks, under the workflow's advisory lock, that the version is still
 * neither served nor referenced by an open rebuild.
 *
 * The workflow record carries counts, states, versions, watermark extremes and upper-snake error codes only — never a learner,
 * an owner message or a business value.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { acquireUserGuard } from "../projection/checkpoint-store.js";
import { InvalidProjectionInputError } from "../projection/errors.js";
import { isUuid, type L4Transaction } from "../projection/model.js";
import { getProjectionStats } from "../projection/observability.js";
import {
  lockProjectionVersionWrites,
  readActiveProjectionVersion,
  readProjectionPointer,
  switchProjectionPointer,
  VERSION_BUILDING_REBUILD_STATES,
} from "../projection/projection-pointer.js";
import {
  addProjectionVersionPurges,
  compareSourceRowCounts,
  EMPTY_PROJECTION_VERSION_PURGE,
  projectionVersionPurgeTotal,
  purgeProjectionVersionRows,
  purgeProjectionVersionsBelow,
  type ProjectionVersionPurge,
} from "../projection/projection-versions.js";

// ---------------------------------------------------------------------------------------------------------------------
// vocabulary
// ---------------------------------------------------------------------------------------------------------------------

export const REBUILD_STATES = ["SNAPSHOTTING", "VALIDATING", "PAUSED", "SWITCHED", "RETIRED", "CANCELLED"] as const;
export type RebuildState = (typeof REBUILD_STATES)[number];
/** States of an OPEN rebuild (at most one per projection). SWITCHED stays open until `v_old` is retired. */
export const OPEN_REBUILD_STATES: readonly RebuildState[] = ["SNAPSHOTTING", "VALIDATING", "PAUSED", "SWITCHED"];
/** States in which `v_next` is still being built — the consume pass dual-applies to it and it is writable (the version guard's list). */
export const BUILDING_REBUILD_STATES: readonly RebuildState[] = VERSION_BUILDING_REBUILD_STATES;
/** States in which a `run` is working (per-source progress, resume rows and the validation are written only then). */
const WORKING_REBUILD_STATES: readonly RebuildState[] = ["SNAPSHOTTING", "VALIDATING"];

export type SourceStepState = "PENDING" | "RUNNING" | "COMPLETE" | "FAILED";

export interface SourceProgress {
  readonly state: SourceStepState;
  readonly learnersAttached: number;
  /** Owner skips (ineligible / no baseline / fenced). */
  readonly learnersSkipped: number;
  /** Learners whose last bootstrap failed (retried when due). */
  readonly learnersFailed: number;
  /** Failed learners the operator explicitly accepted (`acceptFailures`). */
  readonly learnersAccepted: number;
  /** Extremes of the per-learner source watermarks this source was attached at (stream positions, not identifiers). */
  readonly minWatermark: number | null;
  readonly maxWatermark: number | null;
  readonly errorCode: string | null;
}

export interface SourceValidation {
  readonly comparableLearners: number;
  readonly rowsCurrent: number;
  readonly rowsNext: number;
  readonly missingInNext: number;
  /** Learners attached in both versions whose streams are not LIVE at the same position (benign ones included). */
  readonly inFlight: number;
  /** `v_next` streams not provably caught up: QUARANTINED, or GAP / behind `v_current` after the settle re-check. Blocks. */
  readonly blockedInNext: number;
}

export interface RebuildValidation {
  readonly passed: boolean;
  readonly bySource: Readonly<Record<string, SourceValidation>>;
  readonly sampled: number;
  readonly sampleEqual: number;
  readonly sampleMismatches: number;
  readonly sampleInFlight: number;
  readonly errorCode: string | null;
}

export interface RebuildStatus {
  readonly rebuildId: string;
  readonly projectionName: string;
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly state: RebuildState;
  readonly errorCode: string | null;
  readonly sources: Readonly<Record<string, SourceProgress>>;
  readonly validation: RebuildValidation | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly validatedAt: string | null;
  readonly switchedAt: string | null;
  readonly retiredAt: string | null;
  readonly cancelledAt: string | null;
  /** Set only on what a `run` returns when another process is already running this rebuild (single runner): nothing was done. */
  readonly runRefused?: "RUN_IN_PROGRESS";
}

/** What one learner's bootstrap INTO a version reports (every W4-J `BootstrapOrchestrationResult` is one). */
export interface RebuildLearnerOutcome {
  readonly status: string;
  readonly watermark?: { readonly streamSequence: number };
  readonly code?: string;
  /** The L4 stream state after the attach's tail drain (QUARANTINED: the baseline landed but a later event is held). */
  readonly streamState?: string;
}

/** One source's bootstrap of one learner INTO a given projection version (the composition root binds it to the owner clients). */
export interface RebuildSourcePort {
  readonly source: string;
  bootstrapLearner(userId: string): Promise<RebuildLearnerOutcome>;
}

/** The per-learner read-model comparison of two versions. IN_FLIGHT: a source's position differs (still catching up). */
export type LearnerComparison = "EQUAL" | "DIFFERENT" | "IN_FLIGHT" | "FENCED";

export interface RebuildTuning {
  /** Learners per work-list query. Default 50. */
  readonly batchSize?: number;
  /** Learners compared through the read model at validation. Default 50. */
  readonly sampleSize?: number;
  /**
   * An OPTIONAL extra delay between the switch and the retire of `v_old`. Default 0: safety comes from the version write guard
   * (no write to `v_old` can commit after the switch), not from time.
   */
  readonly retireGraceMs?: number;
  /** The validation's one settle (a server-side wait) before re-checking `v_next` streams that are GAP or behind. Default 2 000 ms. */
  readonly settleMs?: number;
  /** First backoff of a FAILED learner (doubled per attempt). Default 30 000 ms. */
  readonly learnerRetryBaseMs?: number;
  /** Backoff cap of a FAILED learner. Default 900 000 ms. */
  readonly learnerRetryMaxMs?: number;
  /** Rows per table per purge transaction. Default 5 000. */
  readonly purgeBatchSize?: number;
}

/** Test seams. */
export interface RebuildHooks {
  /** After each learner's outcome is recorded (a throw simulates a crash at that point). */
  readonly afterLearner?: (ctx: { readonly source: string; readonly userId: string; readonly outcome: string }) => void | Promise<void>;
  /** Replaces the validation's settle wait (before the GAP / behind re-check). */
  readonly beforeSettleRecheck?: () => void | Promise<void>;
  /** After each committed purge batch. */
  readonly afterPurgeBatch?: (ctx: { readonly deleted: number }) => void | Promise<void>;
}

export interface ProjectionRebuildDeps {
  readonly sql: postgres.Sql;
  readonly projectionName: string;
  /** The version every row was written under before any switch (the pointer's default). */
  readonly initialVersion: number;
  /** The projection's ordered sources, in processing order. */
  readonly sources: readonly string[];
  /** The per-source bootstrap INTO `version` — one port per source in `sources`. */
  readonly sourcesAt: (version: number) => readonly RebuildSourcePort[];
  readonly compareLearner: (userId: string, fromVersion: number, toVersion: number, now: Date) => Promise<LearnerComparison>;
  readonly tuning?: RebuildTuning;
  readonly hooks?: RebuildHooks;
  /** Composition clock (validation's read-model instant). */
  readonly now?: () => Date;
}

export type RebuildStartOutcome =
  | { readonly outcome: "STARTED"; readonly status: RebuildStatus }
  | { readonly outcome: "ALREADY_OPEN"; readonly status: RebuildStatus }
  /** The last rebuild switched but `v_old` is not retired yet: retire it first. */
  | { readonly outcome: "RETIRE_PENDING"; readonly status: RebuildStatus };

export type RebuildSwitchOutcome =
  | { readonly outcome: "SWITCHED"; readonly status: RebuildStatus }
  | { readonly outcome: "ALREADY_SWITCHED"; readonly status: RebuildStatus }
  | { readonly outcome: "NOT_VALIDATED"; readonly status: RebuildStatus }
  | { readonly outcome: "POINTER_CONFLICT"; readonly status: RebuildStatus }
  | { readonly outcome: "NOT_FOUND" };

export type RebuildCancelOutcome =
  | { readonly outcome: "CANCELLED"; readonly status: RebuildStatus; readonly purged: ProjectionVersionPurge }
  /** A repeat finishes an interrupted purge of `v_next`. */
  | { readonly outcome: "ALREADY_CANCELLED"; readonly status: RebuildStatus; readonly purged: ProjectionVersionPurge }
  /** The pointer already switched: a cutover is never undone by cancel. */
  | { readonly outcome: "TOO_LATE"; readonly status: RebuildStatus }
  | { readonly outcome: "NOT_FOUND" };

export type RebuildRetireOutcome =
  | { readonly outcome: "RETIRED"; readonly status: RebuildStatus; readonly purged: ProjectionVersionPurge }
  /** A repeat finishes an interrupted purge of `v_old`. */
  | { readonly outcome: "ALREADY_RETIRED"; readonly status: RebuildStatus; readonly purged: ProjectionVersionPurge }
  /** The rebuild has not switched (or the pointer does not name its `to_version`): nothing is purged. */
  | { readonly outcome: "NOT_SWITCHED"; readonly status: RebuildStatus }
  /** Only with a configured `retireGraceMs` (an optional extra delay; default 0): the delay after the switch has not elapsed. */
  | { readonly outcome: "GRACE_PENDING"; readonly status: RebuildStatus }
  | { readonly outcome: "NOT_FOUND" };

export interface RunOptions {
  /** Stops between learners (the next `run` resumes). */
  readonly signal?: AbortSignal;
  /** Re-validate a rebuild that PAUSED on a validation failure (the operator's explicit resume). Default false. */
  readonly resumePaused?: boolean;
  /**
   * The operator's explicit acceptance of every learner whose bootstrap is currently FAILED: they become SKIPPED_ACCEPTED
   * (never retried by this rebuild, excluded from the validation's missing / blocked counts) and the run carries on. Default false.
   */
  readonly acceptFailures?: boolean;
}

export interface LiveProjectionVersions {
  /** The version the read pointer names. */
  readonly active: number;
  /** `v_next` while a rebuild is building it from the active version (the consume pass dual-applies), else null. */
  readonly building: number | null;
}

export interface ProjectionRebuild {
  start(): Promise<RebuildStartOutcome>;
  run(options?: RunOptions): Promise<RebuildStatus | null>;
  switchActive(): Promise<RebuildSwitchOutcome>;
  cancel(): Promise<RebuildCancelOutcome>;
  retire(): Promise<RebuildRetireOutcome>;
  /** The open rebuild, else the most recent one, else null. */
  status(): Promise<RebuildStatus | null>;
  /** Aggregate L4 stream stats of the active and (while building) the next version: counts only. */
  stats(): Promise<Record<string, unknown>>;
}

/** The operator CLI's exit codes (decision T12; BUSY: another process is running this rebuild). */
export const REBUILD_EXIT_CODES = { DONE: 0, FATAL: 1, REFUSED: 2, PAUSED: 3, SOURCE_FAILED: 4, STOPPED: 5, BUSY: 6 } as const;

/**
 * The exit code of a `start` / `resume` / `accept-failures` run: 0 only when nothing is left to do (switched, retired,
 * cancelled, or no rebuild), 3 paused for the operator, 4 a source failed, and 5 whenever the run returned before the switch
 * for any other reason — a SIGINT / SIGTERM stop above all (even over a stale SOURCE_FAILED code): `resume` continues it.
 * 6 when the run was refused because another process is running the same rebuild (it changed nothing).
 */
export function rebuildExitCode(status: RebuildStatus | null, stopped: boolean): number {
  if (status === null) return REBUILD_EXIT_CODES.DONE;
  if (status.runRefused === "RUN_IN_PROGRESS") return REBUILD_EXIT_CODES.BUSY;
  if (status.state === "SWITCHED" || status.state === "RETIRED" || status.state === "CANCELLED") return REBUILD_EXIT_CODES.DONE;
  if (status.state === "PAUSED") return REBUILD_EXIT_CODES.PAUSED;
  if (!stopped && status.errorCode === "SOURCE_FAILED") return REBUILD_EXIT_CODES.SOURCE_FAILED;
  return REBUILD_EXIT_CODES.STOPPED;
}

// ---------------------------------------------------------------------------------------------------------------------
// live versions (the consume pass's targets)
// ---------------------------------------------------------------------------------------------------------------------

/** A SQL list of state constants (never input). */
const sqlStates = (states: readonly RebuildState[]): string => states.map((s) => `'${s}'`).join(", ");
const BUILDING_SQL_LIST = sqlStates(BUILDING_REBUILD_STATES);
const OPEN_SQL_LIST = sqlStates(OPEN_REBUILD_STATES);
const WORKING_SQL_LIST = sqlStates(WORKING_REBUILD_STATES);

/**
 * The active version and the version being built, read in ONE statement (one snapshot): the switch commits the pointer and
 * the SWITCHED state together, so a reader can never see the old pointer with an already-switched record (which would drop
 * `v_next` from a pass while it is still the version about to be served).
 */
export async function readLiveProjectionVersions(sql: postgres.Sql, projectionName: string, initialVersion: number): Promise<LiveProjectionVersions> {
  const rows = await sql.unsafe(
    `SELECT
       (SELECT active_version FROM projection_pointer WHERE projection_name = $1)::text AS active,
       (SELECT from_version FROM projection_rebuilds WHERE projection_name = $1 AND state IN (${BUILDING_SQL_LIST}) ORDER BY created_at DESC LIMIT 1)::text AS building_from,
       (SELECT to_version FROM projection_rebuilds WHERE projection_name = $1 AND state IN (${BUILDING_SQL_LIST}) ORDER BY created_at DESC LIMIT 1)::text AS building_to`,
    [projectionName],
  );
  const row = rows[0] ?? {};
  const active = row.active === null || row.active === undefined ? initialVersion : Number(row.active);
  const building = row.building_to !== null && row.building_to !== undefined && Number(row.building_from) === active ? Number(row.building_to) : null;
  return { active, building };
}

// ---------------------------------------------------------------------------------------------------------------------
// the workflow record
// ---------------------------------------------------------------------------------------------------------------------

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;
const iso = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', ${ISO}) AS ${column}`;
const RECORD_COLUMNS = `rebuild_id::text AS rebuild_id, projection_name, from_version, to_version, state, source_progress, validation, error_code,
  ${iso("created_at")}, ${iso("updated_at")}, ${iso("validated_at")}, ${iso("switched_at")}, ${iso("retired_at")}, ${iso("cancelled_at")}`;

type RecordRow = Record<string, unknown>;

function parseJson(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value;
}

const textOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function emptyProgress(): SourceProgress {
  return { state: "PENDING", learnersAttached: 0, learnersSkipped: 0, learnersFailed: 0, learnersAccepted: 0, minWatermark: null, maxWatermark: null, errorCode: null };
}

function toStatus(row: RecordRow, sources: readonly string[]): RebuildStatus {
  const progress = (parseJson(row.source_progress) ?? {}) as Record<string, Partial<SourceProgress>>;
  const bySource: Record<string, SourceProgress> = {};
  for (const source of sources) bySource[source] = { ...emptyProgress(), ...(progress[source] ?? {}) };
  const validation = parseJson(row.validation) as RebuildValidation | null;
  return {
    rebuildId: String(row.rebuild_id),
    projectionName: String(row.projection_name),
    fromVersion: Number(row.from_version),
    toVersion: Number(row.to_version),
    state: String(row.state) as RebuildState,
    errorCode: textOrNull(row.error_code),
    sources: bySource,
    validation: validation ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    validatedAt: textOrNull(row.validated_at),
    switchedAt: textOrNull(row.switched_at),
    retiredAt: textOrNull(row.retired_at),
    cancelledAt: textOrNull(row.cancelled_at),
  };
}

const LEARNER_OUTCOMES: Readonly<Record<string, string>> = {
  attached: "ATTACHED",
  skipped_ineligible: "SKIPPED_INELIGIBLE",
  skipped_no_baseline: "SKIPPED_NO_BASELINE",
  skipped_fenced: "SKIPPED_FENCED",
};

const ERROR_CODE_RE = /^[A-Z][A-Z0-9_]{0,63}$/;
const safeCode = (code: string | undefined, fallback: string): string => (code !== undefined && ERROR_CODE_RE.test(code) ? code : fallback);

/** The most `v_next` streams one source re-checks after the settle; beyond it the source is blocked outright (far from caught up). */
const MAX_SETTLE_STREAMS = 1_000;

interface StreamSuspect {
  readonly source_stream: string;
  readonly a_seq: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// the workflow
// ---------------------------------------------------------------------------------------------------------------------

export function createProjectionRebuild(deps: ProjectionRebuildDeps): ProjectionRebuild {
  const { sql, projectionName, initialVersion } = deps;
  if (!Array.isArray(deps.sources) || deps.sources.length === 0) throw new InvalidProjectionInputError("a rebuild needs at least one source");
  const batchSize = deps.tuning?.batchSize ?? 50;
  const sampleSize = deps.tuning?.sampleSize ?? 50;
  const retireGraceMs = deps.tuning?.retireGraceMs ?? 0;
  const settleMs = deps.tuning?.settleMs ?? 2_000;
  const learnerRetryBaseMs = deps.tuning?.learnerRetryBaseMs ?? 30_000;
  const learnerRetryMaxMs = deps.tuning?.learnerRetryMaxMs ?? 900_000;
  const purgeBatchSize = deps.tuning?.purgeBatchSize ?? 5_000;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500) throw new InvalidProjectionInputError("batchSize must be 1..500");
  if (!Number.isSafeInteger(sampleSize) || sampleSize < 0 || sampleSize > 10_000) throw new InvalidProjectionInputError("sampleSize must be 0..10000");
  if (!Number.isSafeInteger(retireGraceMs) || retireGraceMs < 0) throw new InvalidProjectionInputError("retireGraceMs must be >= 0");
  if (!Number.isSafeInteger(settleMs) || settleMs < 0 || settleMs > 600_000) throw new InvalidProjectionInputError("settleMs must be 0..600000");
  if (!Number.isSafeInteger(learnerRetryBaseMs) || learnerRetryBaseMs < 0) throw new InvalidProjectionInputError("learnerRetryBaseMs must be >= 0");
  if (!Number.isSafeInteger(learnerRetryMaxMs) || learnerRetryMaxMs < learnerRetryBaseMs) throw new InvalidProjectionInputError("learnerRetryMaxMs must be >= learnerRetryBaseMs");
  if (!Number.isSafeInteger(purgeBatchSize) || purgeBatchSize < 1 || purgeBatchSize > 100_000) throw new InvalidProjectionInputError("purgeBatchSize must be 1..100000");
  const now = deps.now ?? (() => new Date());

  const portsAt = (version: number): ReadonlyMap<string, RebuildSourcePort> => {
    const ports = new Map(deps.sourcesAt(version).map((p) => [p.source, p]));
    for (const source of deps.sources) if (!ports.has(source)) throw new InvalidProjectionInputError("every rebuild source needs a bootstrap port");
    return ports;
  };

  /** The workflow's per-projection advisory lock (init and every purge batch serialize on it). */
  async function lockProjection(tx: L4Transaction): Promise<void> {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`kpss-read-api:rebuild:${projectionName}`}::text, 0))`;
  }

  async function loadOpen(db: postgres.Sql | L4Transaction, lock = false): Promise<RecordRow | null> {
    const rows = await db.unsafe(
      `SELECT ${RECORD_COLUMNS} FROM projection_rebuilds WHERE projection_name = $1 AND state IN (${OPEN_SQL_LIST})
       ORDER BY created_at DESC LIMIT 1${lock ? " FOR UPDATE" : ""}`,
      [projectionName],
    );
    return rows[0] ?? null;
  }

  async function loadLatest(db: postgres.Sql | L4Transaction): Promise<RecordRow | null> {
    const rows = await db.unsafe(`SELECT ${RECORD_COLUMNS} FROM projection_rebuilds WHERE projection_name = $1 ORDER BY created_at DESC LIMIT 1`, [projectionName]);
    return rows[0] ?? null;
  }

  async function loadById(db: postgres.Sql | L4Transaction, rebuildId: string): Promise<RebuildStatus> {
    const rows = await db.unsafe(`SELECT ${RECORD_COLUMNS} FROM projection_rebuilds WHERE rebuild_id = $1::uuid`, [rebuildId]);
    if (!rows[0]) throw new InvalidProjectionInputError("unknown rebuild");
    return toStatus(rows[0], deps.sources);
  }

  /**
   * A compare-and-set transition: applied only while the record is in one of `expected` (false = the record moved on — a
   * cancel, a concurrent run — and is left exactly as it is). Entering VALIDATING clears any earlier validation summary, so
   * a switch can only follow a validation of THIS pass.
   */
  async function setState(
    db: postgres.Sql | L4Transaction,
    rebuildId: string,
    state: RebuildState,
    errorCode: string | null,
    expected: readonly RebuildState[],
    stampColumn?: "switched_at" | "retired_at" | "cancelled_at",
  ): Promise<boolean> {
    const rows = await db.unsafe(
      `UPDATE projection_rebuilds SET state = $2, error_code = $3, updated_at = now()${state === "VALIDATING" ? ", validation = NULL" : ""}${stampColumn ? `, ${stampColumn} = now()` : ""}
       WHERE rebuild_id = $1::uuid AND state IN (${sqlStates(expected)}) RETURNING rebuild_id`,
      [rebuildId, state, errorCode],
    );
    return rows.length > 0;
  }

  /** Written only while the record is in `allowed` (default: working); false = cancelled / superseded. */
  async function setSourceProgress(rebuildId: string, source: string, progress: SourceProgress, allowed: readonly RebuildState[] = WORKING_REBUILD_STATES): Promise<boolean> {
    const rows = await sql.unsafe(
      `UPDATE projection_rebuilds
       SET source_progress = source_progress || jsonb_build_object($2::text, $3::jsonb), updated_at = now()
       WHERE rebuild_id = $1::uuid AND state IN (${sqlStates(allowed)}) RETURNING rebuild_id`,
      [rebuildId, source, JSON.stringify(progress)],
    );
    return rows.length > 0;
  }

  async function sourceCounts(rebuildId: string, source: string): Promise<Omit<SourceProgress, "state" | "errorCode">> {
    const rows = await sql<{ attached: string; skipped: string; failed: string; accepted: string; min_w: string | null; max_w: string | null }[]>`
      SELECT count(*) FILTER (WHERE outcome = 'ATTACHED')::text AS attached,
             count(*) FILTER (WHERE outcome IN ('SKIPPED_INELIGIBLE', 'SKIPPED_NO_BASELINE', 'SKIPPED_FENCED'))::text AS skipped,
             count(*) FILTER (WHERE outcome = 'FAILED')::text AS failed,
             count(*) FILTER (WHERE outcome = 'SKIPPED_ACCEPTED')::text AS accepted,
             min(watermark)::text AS min_w, max(watermark)::text AS max_w
      FROM projection_rebuild_learners WHERE rebuild_id = ${rebuildId}::uuid AND source_name = ${source}
    `;
    const r = rows[0];
    return {
      learnersAttached: Number(r?.attached ?? 0),
      learnersSkipped: Number(r?.skipped ?? 0),
      learnersFailed: Number(r?.failed ?? 0),
      learnersAccepted: Number(r?.accepted ?? 0),
      minWatermark: numOrNull(r?.min_w),
      maxWatermark: numOrNull(r?.max_w),
    };
  }

  async function lastFailureCode(rebuildId: string, source: string): Promise<string | null> {
    const rows = await sql<{ error_code: string | null }[]>`
      SELECT error_code FROM projection_rebuild_learners
      WHERE rebuild_id = ${rebuildId}::uuid AND source_name = ${source} AND outcome = 'FAILED'
      ORDER BY recorded_at DESC, user_id LIMIT 1
    `;
    return rows[0]?.error_code ?? null;
  }

  /**
   * The next learners of the roster, ascending and strictly after `after` (the source pass's keyset cursor), that have no
   * recorded outcome for this source — or a FAILED one whose backoff elapsed — and are never fenced. Each version is walked
   * off the roster index, so a batch costs O(batch), not a scan of every checkpoint.
   */
  async function workList(status: RebuildStatus, source: string, after: string | null): Promise<string[]> {
    const cursor = after === null ? "" : " AND c.user_id > $6::uuid";
    const branch = (version: string) =>
      `(SELECT DISTINCT c.user_id FROM projection_checkpoints c
         WHERE c.projection_name = $1 AND c.projection_version = ${version} AND c.user_id IS NOT NULL${cursor}
           AND NOT EXISTS (SELECT 1 FROM projection_subject_fence f WHERE f.user_id = c.user_id)
           AND NOT EXISTS (
             SELECT 1 FROM projection_rebuild_learners l
             WHERE l.rebuild_id = $4::uuid AND l.source_name = $5 AND l.user_id = c.user_id
               AND NOT (l.outcome = 'FAILED' AND l.next_attempt_at <= now())
           )
         ORDER BY c.user_id LIMIT ${batchSize})`;
    const params: (string | number)[] = [projectionName, status.fromVersion, status.toVersion, status.rebuildId, source];
    if (after !== null) params.push(after);
    const rows = await sql.unsafe(`SELECT u.user_id::text AS user_id FROM (${branch("$2")} UNION ${branch("$3")}) u ORDER BY u.user_id LIMIT ${batchSize}`, params);
    return rows.map((r) => String(r.user_id).toLowerCase()).filter(isUuid);
  }

  /**
   * Records one learner's outcome — ONLY while the record is still working (read under its share lock, so a cancel / retire
   * either already closed it and nothing is written, or waits and then deletes this row) and under the learner's SHARED purge
   * guard (so a concurrent `fenceAndPurgeUser` either already fenced it and nothing is written, or waits and then deletes it).
   * A failure keeps its code, counts the attempt and schedules the next one (capped exponential backoff).
   */
  async function recordLearner(rebuildId: string, source: string, userId: string, outcome: { readonly recorded: string; readonly watermark: number | null } | { readonly failure: string }): Promise<void> {
    await sql.begin(async (tx) => {
      await acquireUserGuard(tx, userId);
      const working = await tx.unsafe(`SELECT 1 FROM projection_rebuilds WHERE rebuild_id = $1::uuid AND state IN (${WORKING_SQL_LIST}) FOR SHARE`, [rebuildId]);
      if (working.length === 0) return;
      if ("failure" in outcome) {
        await tx`
          INSERT INTO projection_rebuild_learners (rebuild_id, source_name, user_id, outcome, watermark, error_code, attempts, next_attempt_at)
          SELECT ${rebuildId}::uuid, ${source}, ${userId}::uuid, 'FAILED', NULL, ${outcome.failure}, 1, now() + (${learnerRetryBaseMs}::float8 * interval '1 millisecond')
          WHERE NOT EXISTS (SELECT 1 FROM projection_subject_fence f WHERE f.user_id = ${userId}::uuid)
          ON CONFLICT (rebuild_id, source_name, user_id) DO UPDATE SET
            outcome = 'FAILED', watermark = NULL, error_code = EXCLUDED.error_code,
            attempts = projection_rebuild_learners.attempts + 1,
            next_attempt_at = now() + (LEAST(${learnerRetryBaseMs}::float8 * power(2, LEAST(projection_rebuild_learners.attempts, 30)), ${learnerRetryMaxMs}::float8) * interval '1 millisecond'),
            recorded_at = now()
        `;
        return;
      }
      await tx`
        INSERT INTO projection_rebuild_learners (rebuild_id, source_name, user_id, outcome, watermark)
        SELECT ${rebuildId}::uuid, ${source}, ${userId}::uuid, ${outcome.recorded}, ${outcome.watermark}
        WHERE NOT EXISTS (SELECT 1 FROM projection_subject_fence f WHERE f.user_id = ${userId}::uuid)
        ON CONFLICT (rebuild_id, source_name, user_id) DO UPDATE SET
          outcome = EXCLUDED.outcome, watermark = EXCLUDED.watermark, error_code = NULL, next_attempt_at = NULL, recorded_at = now()
      `;
    });
  }

  async function stillBuilding(rebuildId: string): Promise<boolean> {
    const rows = await sql<{ state: string }[]>`SELECT state FROM projection_rebuilds WHERE rebuild_id = ${rebuildId}::uuid`;
    const state = rows[0]?.state;
    return state === "SNAPSHOTTING" || state === "VALIDATING";
  }

  type SnapshotResult = "complete" | "failed" | "aborted" | "cancelled";

  /**
   * Step 2 (and the validation's catch-up): every source's remaining roster learners, bootstrapped INTO `v_next`. A failing
   * learner is recorded FAILED and the walk continues; a source with FAILED learners ends FAILED (+ the latest failure code);
   * the other sources continue. `catchUp` re-walks COMPLETE sources too.
   */
  async function snapshotSources(status: RebuildStatus, signal: AbortSignal | undefined, catchUp: boolean): Promise<SnapshotResult> {
    const ports = portsAt(status.toVersion);
    let anyFailed = false;
    for (const source of deps.sources) {
      const before = status.sources[source] ?? emptyProgress();
      if (before.state === "COMPLETE" && !catchUp) continue;
      if (before.state !== "COMPLETE" && !(await setSourceProgress(status.rebuildId, source, { ...before, state: "RUNNING", errorCode: null }))) return "cancelled";
      const port = ports.get(source)!;
      let after: string | null = null;
      for (let batch = await workList(status, source, after); batch.length > 0; batch = await workList(status, source, after)) {
        for (const userId of batch) {
          after = userId; // the keyset cursor: a learner is visited at most once per pass
          if (signal?.aborted) return "aborted";
          if (!(await stillBuilding(status.rebuildId))) return "cancelled";
          let outcome: RebuildLearnerOutcome;
          try {
            outcome = await port.bootstrapLearner(userId);
          } catch {
            outcome = { status: "failed", code: "BOOTSTRAP_THREW" };
          }
          const recorded = LEARNER_OUTCOMES[outcome.status];
          let written: string;
          if (recorded === undefined) {
            await recordLearner(status.rebuildId, source, userId, { failure: safeCode(outcome.code, "BOOTSTRAP_FAILED") });
            written = "FAILED";
          } else if (recorded === "ATTACHED" && outcome.streamState === "QUARANTINED") {
            // the baseline landed but a later event is held: never a clean attach (a retry re-snapshots past the held event)
            await recordLearner(status.rebuildId, source, userId, { failure: "ATTACHED_QUARANTINED" });
            written = "FAILED";
          } else {
            const watermark = recorded === "ATTACHED" && outcome.watermark && Number.isSafeInteger(outcome.watermark.streamSequence) ? outcome.watermark.streamSequence : null;
            await recordLearner(status.rebuildId, source, userId, { recorded, watermark });
            written = recorded;
          }
          await deps.hooks?.afterLearner?.({ source, userId, outcome: written });
        }
      }
      const counts = await sourceCounts(status.rebuildId, source);
      const failure = counts.learnersFailed > 0 ? ((await lastFailureCode(status.rebuildId, source)) ?? "BOOTSTRAP_FAILED") : null;
      if (failure !== null) anyFailed = true;
      const written = await setSourceProgress(status.rebuildId, source, { ...counts, state: failure === null ? "COMPLETE" : "FAILED", errorCode: failure });
      if (!written) return "cancelled";
    }
    return anyFailed ? "failed" : "complete";
  }

  /** The operator's acceptance: every FAILED learner of the record becomes SKIPPED_ACCEPTED; sources left without failures complete. */
  async function acceptFailures(status: RebuildStatus): Promise<void> {
    const accepted = await sql.begin(async (tx) => {
      const open = await tx.unsafe(`SELECT 1 FROM projection_rebuilds WHERE rebuild_id = $1::uuid AND state IN (${BUILDING_SQL_LIST}) FOR UPDATE`, [status.rebuildId]);
      if (open.length === 0) return false;
      await tx`
        UPDATE projection_rebuild_learners SET outcome = 'SKIPPED_ACCEPTED', next_attempt_at = NULL, recorded_at = now()
        WHERE rebuild_id = ${status.rebuildId}::uuid AND outcome = 'FAILED'
      `;
      return true;
    });
    if (!accepted) return;
    for (const source of deps.sources) {
      const before = status.sources[source] ?? emptyProgress();
      if (before.state !== "FAILED") continue;
      const counts = await sourceCounts(status.rebuildId, source);
      if (counts.learnersFailed === 0) await setSourceProgress(status.rebuildId, source, { ...counts, state: "COMPLETE", errorCode: null }, BUILDING_REBUILD_STATES);
    }
  }

  async function missingInNext(status: RebuildStatus, source: string): Promise<{ missing: number; inFlight: number }> {
    const rows = await sql<{ missing: string; in_flight: string }[]>`
      SELECT
        (SELECT count(DISTINCT a.user_id) FROM projection_checkpoints a
          WHERE a.projection_name = ${projectionName} AND a.projection_version = ${status.fromVersion} AND a.source_name = ${source}
            AND a.baseline_attached AND a.user_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM projection_subject_fence f WHERE f.user_id = a.user_id)
            AND NOT EXISTS (
              SELECT 1 FROM projection_checkpoints b
              WHERE b.projection_name = a.projection_name AND b.projection_version = ${status.toVersion}
                AND b.source_name = a.source_name AND b.source_stream = a.source_stream AND b.baseline_attached
            )
            AND NOT EXISTS (
              SELECT 1 FROM projection_rebuild_learners l
              WHERE l.rebuild_id = ${status.rebuildId}::uuid AND l.source_name = a.source_name AND l.user_id = a.user_id
                AND l.outcome NOT IN ('ATTACHED', 'FAILED')
            ))::text AS missing,
        (SELECT count(DISTINCT a.user_id) FROM projection_checkpoints a
          JOIN projection_checkpoints b
            ON b.projection_name = a.projection_name AND b.projection_version = ${status.toVersion}
           AND b.source_name = a.source_name AND b.source_stream = a.source_stream
          WHERE a.projection_name = ${projectionName} AND a.projection_version = ${status.fromVersion} AND a.source_name = ${source}
            AND a.baseline_attached AND b.baseline_attached AND a.user_id IS NOT NULL
            AND NOT (a.stream_state = 'LIVE' AND b.stream_state = 'LIVE' AND a.last_applied_sequence = b.last_applied_sequence))::text AS in_flight
    `;
    return { missing: Number(rows[0]?.missing ?? 0), inFlight: Number(rows[0]?.in_flight ?? 0) };
  }

  /**
   * The `v_next` streams attached in both versions that are NOT provably caught up (anything but LIVE at or past the
   * `v_current` position), split into QUARANTINED (blocked outright: only an operator redrive or a re-snapshot clears it) and
   * the rest (GAP / behind: re-checked once after the settle). Fenced and operator-accepted learners are left out.
   */
  async function streamSuspects(status: RebuildStatus, source: string): Promise<{ quarantined: number; recheck: StreamSuspect[]; overflow: boolean }> {
    const rows = await sql<{ source_stream: string; a_seq: string; b_state: string }[]>`
      SELECT a.source_stream, a.last_applied_sequence::text AS a_seq, b.stream_state AS b_state
      FROM projection_checkpoints a
      JOIN projection_checkpoints b
        ON b.projection_name = a.projection_name AND b.projection_version = ${status.toVersion}
       AND b.source_name = a.source_name AND b.source_stream = a.source_stream
      WHERE a.projection_name = ${projectionName} AND a.projection_version = ${status.fromVersion} AND a.source_name = ${source}
        AND a.baseline_attached AND b.baseline_attached AND a.user_id IS NOT NULL
        AND NOT (b.stream_state = 'LIVE' AND b.last_applied_sequence >= a.last_applied_sequence)
        AND NOT EXISTS (SELECT 1 FROM projection_subject_fence f WHERE f.user_id = a.user_id)
        AND NOT EXISTS (
          SELECT 1 FROM projection_rebuild_learners l
          WHERE l.rebuild_id = ${status.rebuildId}::uuid AND l.source_name = a.source_name AND l.user_id = a.user_id AND l.outcome = 'SKIPPED_ACCEPTED'
        )
      ORDER BY a.source_stream
      LIMIT ${MAX_SETTLE_STREAMS + 1}
    `;
    const quarantined = rows.filter((r) => r.b_state === "QUARANTINED").length;
    const recheck = rows.filter((r) => r.b_state !== "QUARANTINED").map((r) => ({ source_stream: String(r.source_stream), a_seq: Number(r.a_seq) }));
    return { quarantined, recheck, overflow: rows.length > MAX_SETTLE_STREAMS };
  }

  /** After the settle: the re-checked streams still not LIVE at or past the position `v_current` had at the first check. */
  async function stillBehind(status: RebuildStatus, source: string, suspects: readonly StreamSuspect[]): Promise<number> {
    if (suspects.length === 0) return 0;
    const rows = await sql<{ n: string }[]>`
      SELECT count(*)::text AS n
      FROM jsonb_to_recordset(${sql.json(suspects as never)}::jsonb) AS s(source_stream text, a_seq bigint)
      LEFT JOIN projection_checkpoints b
        ON b.projection_name = ${projectionName} AND b.projection_version = ${status.toVersion}
       AND b.source_name = ${source} AND b.source_stream = s.source_stream
      WHERE b.source_stream IS NULL OR NOT (b.stream_state = 'LIVE' AND b.last_applied_sequence >= s.a_seq)
    `;
    return Number(rows[0]?.n ?? 0);
  }

  async function sampleLearners(status: RebuildStatus): Promise<string[]> {
    if (sampleSize === 0) return [];
    const rows = await sql<{ user_id: string }[]>`
      SELECT r.user_id FROM (
        SELECT DISTINCT c.user_id::text AS user_id FROM projection_checkpoints c
        WHERE c.projection_name = ${projectionName} AND c.projection_version IN (${status.fromVersion}, ${status.toVersion}) AND c.user_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM projection_subject_fence f WHERE f.user_id = c.user_id)
      ) r
      ORDER BY md5(r.user_id || ${status.rebuildId}), r.user_id
      LIMIT ${sampleSize}
    `;
    return rows.map((r) => String(r.user_id).toLowerCase()).filter(isUuid);
  }

  /** Step 4. Returns the stored validation, or why it could not be stored (catch-up failed / stopped, record cancelled). */
  async function validate(status: RebuildStatus, signal: AbortSignal | undefined): Promise<RebuildValidation | SnapshotResult> {
    const catchUp = await snapshotSources(status, signal, true);
    if (catchUp !== "complete") return catchUp;

    const counted: Record<string, Omit<SourceValidation, "blockedInNext">> = {};
    const suspects: Record<string, { quarantined: number; recheck: StreamSuspect[]; overflow: boolean }> = {};
    let countsMatch = true;
    for (const source of deps.sources) {
      const rows = await compareSourceRowCounts(sql, { projectionName, fromVersion: status.fromVersion, toVersion: status.toVersion, sourceName: source });
      const { missing, inFlight } = await missingInNext(status, source);
      counted[source] = { comparableLearners: rows.comparableLearners, rowsCurrent: rows.rowsFrom, rowsNext: rows.rowsTo, missingInNext: missing, inFlight };
      if (rows.rowsFrom !== rows.rowsTo || missing > 0) countsMatch = false;
      suspects[source] = await streamSuspects(status, source);
    }

    // ONE bounded settle for every GAP / behind stream (the consume pass applies v_current before v_next), then the re-check.
    // The wait is server-side (the package ships no timer).
    if (Object.values(suspects).some((s) => s.recheck.length > 0 && !s.overflow)) {
      if (deps.hooks?.beforeSettleRecheck) await deps.hooks.beforeSettleRecheck();
      else if (settleMs > 0) await sql`SELECT pg_sleep(${settleMs / 1000}::float8)`;
    }
    const bySource: Record<string, SourceValidation> = {};
    let blocked = 0;
    for (const source of deps.sources) {
      const s = suspects[source]!;
      const blockedInNext = s.overflow ? s.quarantined + s.recheck.length : s.quarantined + (await stillBehind(status, source, s.recheck));
      bySource[source] = { ...counted[source]!, blockedInNext };
      blocked += blockedInNext;
    }

    const at = now();
    let sampleEqual = 0;
    let sampleMismatches = 0;
    let sampleInFlight = 0;
    const sample = await sampleLearners(status);
    for (const userId of sample) {
      const verdict = await deps.compareLearner(userId, status.fromVersion, status.toVersion, at);
      if (verdict === "EQUAL") sampleEqual += 1;
      else if (verdict === "DIFFERENT") sampleMismatches += 1;
      else if (verdict === "IN_FLIGHT") sampleInFlight += 1;
    }

    const passed = countsMatch && blocked === 0 && sampleMismatches === 0;
    const validation: RebuildValidation = {
      passed,
      bySource,
      sampled: sample.length,
      sampleEqual,
      sampleMismatches,
      sampleInFlight,
      errorCode: passed ? null : !countsMatch ? "ROW_COUNT_MISMATCH" : blocked > 0 ? "NEXT_STREAM_BLOCKED" : "READ_MODEL_MISMATCH",
    };
    const stored = await sql`
      UPDATE projection_rebuilds SET validation = ${sql.json(validation as never)}::jsonb, validated_at = now(), updated_at = now()
      WHERE rebuild_id = ${status.rebuildId}::uuid AND state = 'VALIDATING'
      RETURNING rebuild_id
    `;
    return stored.length > 0 ? validation : "cancelled";
  }

  async function switchActive(): Promise<RebuildSwitchOutcome> {
    return sql.begin(async (tx): Promise<RebuildSwitchOutcome> => {
      // FIRST, before any row lock: wait for every in-flight write of a version (from the commit on, v_old is not writable)
      await lockProjectionVersionWrites(tx, projectionName);
      const row = await loadOpen(tx, true);
      if (!row) return { outcome: "NOT_FOUND" };
      const status = toStatus(row, deps.sources);
      if (status.state === "SWITCHED") return { outcome: "ALREADY_SWITCHED", status };
      if (status.state !== "VALIDATING" || status.validation?.passed !== true) return { outcome: "NOT_VALIDATED", status };
      const pointer = await switchProjectionPointer(tx, {
        projectionName,
        initialVersion,
        fromVersion: status.fromVersion,
        toVersion: status.toVersion,
        rebuildId: status.rebuildId,
      });
      if (pointer.outcome === "CONFLICT") {
        await setState(tx, status.rebuildId, "PAUSED", "POINTER_CONFLICT", ["VALIDATING"]);
        return { outcome: "POINTER_CONFLICT", status: await loadById(tx, status.rebuildId) };
      }
      await setState(tx, status.rebuildId, "SWITCHED", null, ["VALIDATING"], "switched_at");
      return { outcome: "SWITCHED", status: await loadById(tx, status.rebuildId) };
    });
  }

  /**
   * Bounded purge: one short transaction per batch under the workflow lock, each re-checking `mayPurge` first (a version that
   * became served or referenced by an open rebuild meanwhile is left alone), until a batch deletes nothing.
   */
  async function purgeInBatches(
    purgeBatch: (tx: L4Transaction) => Promise<ProjectionVersionPurge>,
    mayPurge: (tx: L4Transaction) => Promise<boolean>,
  ): Promise<ProjectionVersionPurge> {
    let total = EMPTY_PROJECTION_VERSION_PURGE;
    let deleted = 0;
    do {
      const batch = await sql.begin(async (tx): Promise<ProjectionVersionPurge | null> => {
        await lockProjection(tx);
        if (!(await mayPurge(tx))) return null;
        return purgeBatch(tx);
      });
      if (batch === null) return total;
      total = addProjectionVersionPurges(total, batch);
      deleted = projectionVersionPurgeTotal(batch);
      await deps.hooks?.afterPurgeBatch?.({ deleted });
    } while (deleted > 0);
    return total;
  }

  /** A version is dead when the pointer does not name it and no open rebuild builds or still holds it. */
  const versionIsDead =
    (version: number) =>
    async (tx: L4Transaction): Promise<boolean> => {
      if ((await readActiveProjectionVersion(tx, projectionName, initialVersion)) === version) return false;
      const refs = await tx.unsafe(
        `SELECT 1 FROM projection_rebuilds WHERE projection_name = $1 AND state IN (${OPEN_SQL_LIST}) AND (from_version = $2 OR to_version = $2) LIMIT 1`,
        [projectionName, version],
      );
      return refs.length === 0;
    };

  const purgeDeadVersion = (version: number): Promise<ProjectionVersionPurge> =>
    purgeInBatches((tx) => purgeProjectionVersionRows(tx, { name: projectionName, version }, { limit: purgeBatchSize }), versionIsDead(version));

  /** The resume rows of a CLOSED rebuild, in bounded batches (no learner reference outlives the rebuild). */
  async function deleteResumeRows(rebuildId: string): Promise<void> {
    let deleted = 0;
    do {
      const rows = await sql<{ n: number }[]>`
        WITH d AS (
          DELETE FROM projection_rebuild_learners
          WHERE ctid = ANY(ARRAY(SELECT ctid FROM projection_rebuild_learners WHERE rebuild_id = ${rebuildId}::uuid LIMIT ${purgeBatchSize}))
          RETURNING 1
        ) SELECT count(*)::int AS n FROM d
      `;
      deleted = Number(rows[0]?.n ?? 0);
    } while (deleted > 0);
  }

  /** The single-runner lock key of one rebuild. */
  const runLockKey = (rebuildId: string): string => `kpss-read-api:rebuild-run:${rebuildId}`;

  /**
   * The single-runner lock: a SESSION-level advisory lock on a reserved connection, held until {@link releaseRunLock} (or
   * until that session ends — a crashed process never leaves it behind). Refused when ANY session already holds it, this one
   * included (session advisory locks are re-entrant, so the holder is looked up first; two other sessions racing past the
   * look-up are still decided by the atomic try-lock). Null = another `run` of this rebuild is in progress.
   */
  async function acquireRunLock(rebuildId: string): Promise<postgres.ReservedSql | null> {
    const conn = await sql.reserve();
    let locked = false;
    try {
      const rows = await conn<{ locked: boolean }[]>`
        WITH k AS (SELECT hashtextextended(${runLockKey(rebuildId)}::text, 0) AS key)
        SELECT CASE WHEN EXISTS (
            SELECT 1 FROM pg_locks l, k
            WHERE l.locktype = 'advisory' AND l.granted AND l.objsubid = 1
              AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database())
              AND l.classid::bigint = ((k.key >> 32) & 4294967295) AND l.objid::bigint = (k.key & 4294967295)
          ) THEN false ELSE pg_try_advisory_lock((SELECT key FROM k)) END AS locked
      `;
      locked = rows[0]?.locked === true;
    } finally {
      if (!locked) conn.release();
    }
    return locked ? conn : null;
  }

  async function releaseRunLock(conn: postgres.ReservedSql, rebuildId: string): Promise<void> {
    try {
      await conn`SELECT pg_advisory_unlock(hashtextextended(${runLockKey(rebuildId)}::text, 0))`;
    } finally {
      conn.release();
    }
  }

  /** The body of `run`, under the single-runner lock. */
  async function runLocked(id: string, options: RunOptions): Promise<RebuildStatus | null> {
    // re-read under the lock: a run that held it until just now may have moved the record on
    let status = await loadById(sql, id);
    if (!OPEN_REBUILD_STATES.includes(status.state)) return status;

    if (options.acceptFailures && BUILDING_REBUILD_STATES.includes(status.state)) {
      await acceptFailures(status);
      status = await loadById(sql, id);
    }

    if (status.state === "PAUSED") {
      if (!options.resumePaused) return status;
      if (!(await setState(sql, id, "VALIDATING", null, ["PAUSED"]))) return loadById(sql, id);
      status = await loadById(sql, id);
    }

    if (status.state === "SNAPSHOTTING") {
      const result = await snapshotSources(status, options.signal, false);
      if (result === "failed") await setState(sql, id, "SNAPSHOTTING", "SOURCE_FAILED", ["SNAPSHOTTING"]);
      if (result !== "complete") return loadById(sql, id);
      if (!(await setState(sql, id, "VALIDATING", null, ["SNAPSHOTTING"]))) return loadById(sql, id);
      status = await loadById(sql, id);
    }

    if (status.state === "VALIDATING") {
      const validation = await validate(status, options.signal);
      if (validation === "failed") {
        await setState(sql, id, "SNAPSHOTTING", "SOURCE_FAILED", ["VALIDATING"]);
        return loadById(sql, id);
      }
      if (typeof validation === "string") return loadById(sql, id);
      if (!validation.passed) {
        // §J15 step 4: pause for the operator — no cutover (never over a record cancelled meanwhile)
        await setState(sql, id, "PAUSED", "VALIDATION_FAILED", ["VALIDATING"]);
        return loadById(sql, id);
      }
      const switched = await switchActive();
      return switched.outcome === "NOT_FOUND" ? loadById(sql, id) : switched.status;
    }
    return status;
  }

  return {
    async start(): Promise<RebuildStartOutcome> {
      // first, outside the init transaction: leftover rows of v_next (a cancelled attempt) and of every version below the
      // active one — none can come from a guarded writer (defence in depth) — in bounded batches; each batch re-checks that
      // still no rebuild is open and the pointer has not moved
      if ((await loadOpen(sql)) === null) {
        const active = await readActiveProjectionVersion(sql, projectionName, initialVersion);
        const stillIdle = async (tx: L4Transaction): Promise<boolean> =>
          (await loadOpen(tx)) === null && (await readActiveProjectionVersion(tx, projectionName, initialVersion)) === active;
        await purgeInBatches((tx) => purgeProjectionVersionRows(tx, { name: projectionName, version: active + 1 }, { limit: purgeBatchSize }), stillIdle);
        await purgeInBatches((tx) => purgeProjectionVersionsBelow(tx, { name: projectionName, belowVersion: active }, { limit: purgeBatchSize }), stillIdle);
      }
      return sql.begin(async (tx): Promise<RebuildStartOutcome> => {
        // two starts never interleave (the partial unique index is the backstop)
        await lockProjection(tx);
        const open = await loadOpen(tx, true);
        if (open) {
          const status = toStatus(open, deps.sources);
          return status.state === "SWITCHED" ? { outcome: "RETIRE_PENDING", status } : { outcome: "ALREADY_OPEN", status };
        }
        const fromVersion = await readActiveProjectionVersion(tx, projectionName, initialVersion);
        const toVersion = fromVersion + 1;
        // start from nothing: normally empty already (the batches above), this closes the window up to the insert
        await purgeProjectionVersionRows(tx, { name: projectionName, version: toVersion });
        await purgeProjectionVersionsBelow(tx, { name: projectionName, belowVersion: fromVersion });
        const rebuildId = randomUUID();
        const progress = Object.fromEntries(deps.sources.map((s) => [s, emptyProgress()]));
        await tx`
          INSERT INTO projection_rebuilds (rebuild_id, projection_name, from_version, to_version, state, source_progress)
          VALUES (${rebuildId}::uuid, ${projectionName}, ${fromVersion}, ${toVersion}, 'SNAPSHOTTING', ${tx.json(progress as never)}::jsonb)
        `;
        return { outcome: "STARTED", status: await loadById(tx, rebuildId) };
      });
    },

    async run(options: RunOptions = {}): Promise<RebuildStatus | null> {
      const open = await loadOpen(sql);
      if (!open) return null;
      const id = toStatus(open, deps.sources).rebuildId;
      // single runner: a second concurrent run of this rebuild returns at once and changes nothing
      const lock = await acquireRunLock(id);
      if (lock === null) return { ...(await loadById(sql, id)), runRefused: "RUN_IN_PROGRESS" };
      try {
        return await runLocked(id, options);
      } finally {
        await releaseRunLock(lock, id);
      }
    },

    switchActive,

    async cancel(): Promise<RebuildCancelOutcome> {
      // 1. close the record under the EXCLUSIVE version lock (commits first: from then on no write to v_next can commit, the
      //    consume pass stops targeting it, a running step stops at its next learner)
      const closed = await sql.begin(
        async (tx): Promise<{ readonly kind: "CANCELLED" | "ALREADY_CANCELLED"; readonly status: RebuildStatus } | { readonly kind: "TOO_LATE"; readonly status: RebuildStatus } | null> => {
          await lockProjectionVersionWrites(tx, projectionName);
          const row = await loadOpen(tx, true);
          if (!row) {
            const latest = await loadLatest(tx);
            return latest && String(latest.state) === "CANCELLED" ? { kind: "ALREADY_CANCELLED", status: toStatus(latest, deps.sources) } : null;
          }
          const status = toStatus(row, deps.sources);
          const active = await readActiveProjectionVersion(tx, projectionName, initialVersion);
          if (status.state === "SWITCHED" || active === status.toVersion) return { kind: "TOO_LATE", status };
          await setState(tx, status.rebuildId, "CANCELLED", null, BUILDING_REBUILD_STATES, "cancelled_at");
          return { kind: "CANCELLED", status };
        },
      );
      if (closed === null) return { outcome: "NOT_FOUND" };
      if (closed.kind === "TOO_LATE") return { outcome: "TOO_LATE", status: closed.status };
      // 2. then purge v_next and the resume rows in bounded batches — final: v_next is no longer writable (a repeat finishes an
      //    interrupted purge)
      const purged = await purgeDeadVersion(closed.status.toVersion);
      await deleteResumeRows(closed.status.rebuildId);
      return { outcome: closed.kind, status: await loadById(sql, closed.status.rebuildId), purged };
    },

    async retire(): Promise<RebuildRetireOutcome> {
      type Closed =
        | { readonly kind: "RETIRED" | "ALREADY_RETIRED"; readonly status: RebuildStatus }
        | { readonly kind: "NOT_SWITCHED" | "GRACE_PENDING"; readonly status: RebuildStatus }
        | null;
      // 1. confirm and record RETIRED under the EXCLUSIVE version lock (commits first). v_old stopped being writable at the
      //    switch already; holding the lock proves no writer that passed the check before is still in flight.
      const closed = await sql.begin(async (tx): Promise<Closed> => {
        await lockProjectionVersionWrites(tx, projectionName);
        const open = await loadOpen(tx, true);
        if (!open) {
          const latest = await loadLatest(tx);
          if (!latest) return null;
          return { kind: String(latest.state) === "RETIRED" ? "ALREADY_RETIRED" : "NOT_SWITCHED", status: toStatus(latest, deps.sources) };
        }
        const status = toStatus(open, deps.sources);
        const pointer = await readProjectionPointer(tx, projectionName, initialVersion);
        // confirmed = the record says SWITCHED AND the pointer really names the new version
        if (status.state !== "SWITCHED" || pointer.activeVersion !== status.toVersion) return { kind: "NOT_SWITCHED", status };
        // the OPTIONAL extra delay (default 0): safety does not depend on it
        const grace = await tx<{ elapsed: boolean }[]>`
          SELECT (now() >= switched_at + (${retireGraceMs} * interval '1 millisecond')) AS elapsed
          FROM projection_rebuilds WHERE rebuild_id = ${status.rebuildId}::uuid
        `;
        if (grace[0]?.elapsed !== true) return { kind: "GRACE_PENDING", status };
        await setState(tx, status.rebuildId, "RETIRED", null, ["SWITCHED"], "retired_at");
        return { kind: "RETIRED", status };
      });
      if (closed === null) return { outcome: "NOT_FOUND" };
      if (closed.kind === "NOT_SWITCHED" || closed.kind === "GRACE_PENDING") return { outcome: closed.kind, status: closed.status };
      // 2. then purge v_old and the resume rows in bounded batches — final: no write to v_old can commit any more (a repeat
      //    finishes an interrupted purge)
      const purged = await purgeDeadVersion(closed.status.fromVersion);
      await deleteResumeRows(closed.status.rebuildId);
      return { outcome: closed.kind, status: await loadById(sql, closed.status.rebuildId), purged };
    },

    async status(): Promise<RebuildStatus | null> {
      const row = (await loadOpen(sql)) ?? (await loadLatest(sql));
      return row ? toStatus(row, deps.sources) : null;
    },

    async stats(): Promise<Record<string, unknown>> {
      const live = await readLiveProjectionVersions(sql, projectionName, initialVersion);
      const active = await getProjectionStats(sql, { projectionName, projectionVersion: live.active });
      const building = live.building === null ? null : await getProjectionStats(sql, { projectionName, projectionVersion: live.building });
      return { activeVersion: live.active, buildingVersion: live.building, active, building };
    },
  };
}
