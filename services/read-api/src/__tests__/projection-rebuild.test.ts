/**
 * W4-T — the `RebuildProjection` workflow end to end over the real composition root, the real owner clients (HTTP against
 * local stand-in owners for all five sources plus Account / Preparation), the real apply engine and the read model, on a fresh
 * L4 store per test (PGlite unless the live lane is configured):
 *
 *  - the happy path: v1 bootstrapped → start → per-source snapshots into v2 → validation → atomic pointer switch → retire v1,
 *    with the read route answering from the ACTIVE version at every phase;
 *  - resume after a crash mid-source (no learner is fetched twice for a source);
 *  - one source failing (the others complete; a resume retries only the failed one);
 *  - a validation failure pauses for the operator and blocks the switch (operator resume / pointer conflict / cancel);
 *  - switch atomicity and idempotency; retire only after a confirmed switch and its grace;
 *  - events arriving during the rebuild are never lost (dual-apply + snapshot-at-watermark overlap);
 *  - W4-T review fixes (decisions T1 … T12): a v_next stream that is QUARANTINED / GAP / behind blocks the switch, one learner
 *    failing persistently never stalls the rebuild (backoff, operator acceptance), every transition is a compare-and-set (a
 *    cancel mid-run stays cancelled), resume rows are guarded, purges are bounded and commit the closing state first, retired
 *    and cancelled versions leave no late rows behind the next start, the catch-up and the missing-in-next guard are pinned,
 *    the CLI exit codes and its read-only schema check;
 *  - retire / cancel are PROOF-based (the version write guard): a consume pass, a bootstrap or a scope repair that resolved a
 *    version before the switch / retire / cancel and resumes afterwards can never write it (refused inside its own L4
 *    transaction; a refused message is not acked and redelivers to the versions writable then), the purge is complete, and
 *    a single runner per rebuild (a second concurrent `run` returns at once, RUN_IN_PROGRESS / exit 6). On the live lane the
 *    switch is also shown to WAIT for an in-flight write of the old version.
 */

import { randomUUID } from "node:crypto";
import {
  LEARNER_HOME_ROUTE_PATH,
  createEnrichedEventEnvelope,
  validatePlannerDayChangedEvent,
  type AssessmentExamLiveState,
  type InsightLiveState,
  type PlannerDayState,
  type ReviewItemLiveState,
} from "@kpss/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { missingRebuildSchemaRelations } from "../db/migrate.js";
import { attachSnapshotAtWatermark } from "../projection/apply-engine.js";
import { ProjectionVersionNotWritableError } from "../projection/errors.js";
import { fenceAndPurgeUser } from "../projection/subject-fence.js";
import { istanbulCalendarDate, readLearnerHome, recordLearnerHomePreparation } from "../projection/learner-home-read-model.js";
import { readProjectionPointer, switchProjectionPointer } from "../projection/projection-pointer.js";
import { PROJECTION_VERSION_SUBSTRATE_TABLES, PROJECTION_VERSION_TABLES } from "../projection/projection-versions.js";
import { LEARNER_HOME_PROJECTION, STUDY_SESSIONS_SOURCE_NAME } from "../projection/study-session-source.js";
import { PLANNER_DAYS_SOURCE_NAME } from "../projection/planner-days-source.js";
import { ASSESSMENT_EXAMS_SOURCE_NAME } from "../projection/assessment-exams-source.js";
import {
  createProjectionRebuild,
  readLiveProjectionVersions,
  rebuildExitCode,
  type LearnerComparison,
  type ProjectionRebuild,
  type RebuildHooks,
  type RebuildLearnerOutcome,
  type RebuildStatus,
  type RebuildTuning,
} from "../rebuild/projection-rebuild.js";
import { composeReadApiRuntime, RUNTIME_SOURCE_NAMES, type ReadApiRuntime } from "../runtime/composition.js";
import { createReadApiServer, startReadApiServer } from "../server/read-api-server.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../sources/account-materialization-client.js";
import { EXAMS_SNAPSHOT_PATH } from "../sources/exams-snapshot-client.js";
import { INSIGHTS_SNAPSHOT_PATH } from "../sources/insights-snapshot-client.js";
import { PLANNER_SNAPSHOT_PATH } from "../sources/planner-snapshot-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../sources/preparation-baseline-client.js";
import { PROGRESS_SNAPSHOT_PATH } from "../sources/progress-snapshot-client.js";
import { REVIEW_ITEM_SNAPSHOT_PATH } from "../sources/review-item-snapshot-client.js";
import { json, startTestOwner, type TestOwner } from "./source-test-server.js";
import { LIVE, createTestBackboneDatabase, createTestL4Database, type TestDb } from "./test-db.js";
import { publish } from "./test-support.js";

const PREP = "00000000-0000-4000-8000-0000000f0007";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const NAME = LEARNER_HOME_PROJECTION.name;

// ---------------------------------------------------------------------------------------------------------------------
// stand-in owners
// ---------------------------------------------------------------------------------------------------------------------

interface Session {
  readonly studySessionId: string;
  readonly date: string;
  readonly subjectId: string;
  readonly topicId: string;
  readonly questionCount: number;
  readonly correct: number;
  readonly wrong: number;
  readonly blank: number;
  readonly durationMin: number;
}

interface OwnerState {
  sessions: { seq: number; items: Session[] };
  planner: { seq: number; days: PlannerDayState[] };
  exams: { seq: number; exams: AssessmentExamLiveState[] };
  reviews: { seq: number; items: ReviewItemLiveState[] };
  insights: { seq: number; items: InsightLiveState[] };
}

const owners = new Map<string, OwnerState>();
/** Paths a stand-in answers with a transient 503 (a failing owner). */
const failingPaths = new Set<string>();
/** `${path}:${userId}` pairs a stand-in answers with a 503 (one learner failing at one owner). */
const failingFor = new Set<string>();

/** A one-shot stall of the NEXT request for (path, learner) at a stand-in owner: it answers only once `gate` resolves. */
interface Stall {
  readonly path: string;
  readonly userId: string;
  readonly reached: Promise<void>;
  readonly release: () => void;
  signal: () => void;
  gate: Promise<void>;
}
const stalls: Stall[] = [];

function stallNext(path: string, userId: string): Stall {
  let signal!: () => void;
  let release!: () => void;
  const reached = new Promise<void>((r) => (signal = r));
  const gate = new Promise<void>((r) => (release = r));
  const stall: Stall = { path, userId, reached, release, signal, gate };
  stalls.push(stall);
  return stall;
}

/** Waits at a stand-in while a stall for this request is armed (each stall is taken once). */
async function maybeStall(path: string, userId: string): Promise<void> {
  const index = stalls.findIndex((s) => s.path === path && s.userId === userId);
  if (index < 0) return;
  const [stall] = stalls.splice(index, 1);
  stall.signal();
  await stall.gate;
}

let platform: TestOwner;
let progress: TestOwner;
let planner: TestOwner;
let exams: TestOwner;
let analytics: TestOwner;

const YESTERDAY = (() => {
  const today = istanbulCalendarDate(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
})();

function session(id: string, correct = 7): Session {
  return { studySessionId: id, date: YESTERDAY, subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 10, correct, wrong: 2, blank: 1, durationMin: 25 };
}

function plannerDay(userId: string, programDayId: string, taskId: string, status: "bekliyor" | "tamamlandi" = "bekliyor"): PlannerDayState {
  return {
    userId,
    programDayId,
    date: YESTERDAY,
    dayNumber: 5,
    phase: "temel",
    isBuffer: false,
    isRestDay: false,
    isExamDay: false,
    closed: false,
    tasks: [{ taskId, type: "soru_cozumu", status, title: "Paragraf soruları", subjectKey: "turkce", topicKey: null, targetQuestions: 20, carried: false, sortOrder: 0 }],
  };
}

function seedOwner(userId: string): OwnerState {
  const state: OwnerState = {
    sessions: { seq: 2, items: [session(randomUUID()), session(randomUUID())] },
    planner: { seq: 2, days: [plannerDay(userId, randomUUID(), randomUUID())] },
    exams: {
      seq: 2,
      exams: [
        {
          userId,
          examId: randomUUID(),
          deleted: false,
          date: "2026-09-05",
          createdAt: "2026-09-05T10:00:00Z",
          type: "genel_deneme",
          totalQuestions: 120,
          subjectResults: [{ subjectId: "matematik", correct: 20, wrong: 4, blank: 6, net: 15.5 }],
        },
      ],
    },
    reviews: {
      seq: 2,
      items: [{ userId, reviewItemId: randomUUID(), deleted: false, refType: "yanlis", topicId: "tr-paragraf", wrongAnswerId: null, currentStep: 1, nextReviewDate: "2026-09-01", status: "aktif", lapseCount: 0 }],
    },
    insights: {
      seq: 2,
      items: [
        {
          userId,
          insightId: randomUUID(),
          deleted: false,
          type: "tekrar_birikimi",
          severity: "uyari",
          status: "aktif",
          title: "Tekrarlar birikiyor",
          body: "Bugün vadesi gelen tekrarlar var.",
          subjectId: null,
          topicId: null,
          createdAt: "2026-09-06T10:00:00Z",
        },
      ],
    },
  };
  owners.set(userId, state);
  return state;
}

function ownerOf(url: URL): OwnerState | undefined {
  return owners.get((url.searchParams.get("userId") ?? "").toLowerCase());
}

function snapshotHandler(paths: Record<string, (state: OwnerState, userId: string) => Record<string, unknown>>) {
  return async (req: { url?: string }, res: Parameters<typeof json>[0]) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    await maybeStall(url.pathname, userId);
    const build = paths[url.pathname];
    const state = ownerOf(url);
    if (!build || !state) return json(res, 500, {});
    if (failingPaths.has(url.pathname) || failingFor.has(`${url.pathname}:${userId}`)) return json(res, 503, {});
    return json(res, 200, { userId, ...build(state, userId), nextCursor: null });
  };
}

beforeAll(async () => {
  platform = await startTestOwner(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    await maybeStall(url.pathname, userId);
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) {
      if (owners.has(userId)) return json(res, 200, { userId, eligible: true });
      return json(res, 409, { code: "MATERIALIZATION_NOT_ELIGIBLE", category: "CONFLICT", message: "owner message", requestId: "req-1", timestamp: "2026-01-01T00:00:00Z" });
    }
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });
  progress = await startTestOwner(
    snapshotHandler({
      // the contract's page order: strictly ascending by studySessionId
      [PROGRESS_SNAPSHOT_PATH]: (s) => ({ streamSequence: s.sessions.seq, items: [...s.sessions.items].sort((x, y) => x.studySessionId.localeCompare(y.studySessionId)) }),
      [REVIEW_ITEM_SNAPSHOT_PATH]: (s) => ({ streamSequence: s.reviews.seq, reviewItems: s.reviews.items }),
    }),
  );
  planner = await startTestOwner(snapshotHandler({ [PLANNER_SNAPSHOT_PATH]: (s) => ({ streamSequence: s.planner.seq, days: s.planner.days }) }));
  exams = await startTestOwner(snapshotHandler({ [EXAMS_SNAPSHOT_PATH]: (s) => ({ streamSequence: s.exams.seq, exams: s.exams.exams }) }));
  analytics = await startTestOwner(snapshotHandler({ [INSIGHTS_SNAPSHOT_PATH]: (s) => ({ streamSequence: s.insights.seq, insights: s.insights.items }) }));
});

afterAll(async () => {
  await Promise.allSettled([platform?.close(), progress?.close(), planner?.close(), exams?.close(), analytics?.close()]);
});

// ---------------------------------------------------------------------------------------------------------------------
// per-test store + runtime
// ---------------------------------------------------------------------------------------------------------------------

let l4: TestDb;
let backbone: TestDb;
let hook: RebuildHooks["afterLearner"] | undefined;
let settleHook: (() => Promise<void>) | undefined;
let purgeHook: RebuildHooks["afterPurgeBatch"] | undefined;
/** The consume pass's seams: after it resolved its targets (a stalled pass) and before its primary L4 commit. */
let resolveHook: ((versions: readonly number[]) => Promise<void>) | undefined;
let commitHook: (() => Promise<void>) | undefined;

beforeEach(async () => {
  l4 = await createTestL4Database();
  backbone = await createTestBackboneDatabase();
  hook = undefined;
  settleHook = undefined;
  purgeHook = undefined;
  resolveHook = undefined;
  commitHook = undefined;
});

afterEach(async () => {
  owners.clear();
  failingPaths.clear();
  failingFor.clear();
  for (const stall of stalls.splice(0)) stall.release();
  for (const owner of [platform, progress, planner, exams, analytics]) owner.requests.length = 0;
  await Promise.allSettled([l4?.close(), backbone?.close()]);
});

const TEST_TUNING: RebuildTuning = { retireGraceMs: 0, sampleSize: 50, settleMs: 0, learnerRetryBaseMs: 0 };

function runtime(overrides: RebuildTuning = {}, options: { readonly sourceTimeoutMs?: number } = {}): ReadApiRuntime {
  const tuning: RebuildTuning = { ...TEST_TUNING, ...overrides };
  // a test that stalls a stand-in owner while other steps run gives the owner calls more room than the default deadline
  const source = { ...SOURCE_CONFIG, ...(options.sourceTimeoutMs === undefined ? {} : { timeoutMs: options.sourceTimeoutMs }) };
  return composeReadApiRuntime({
    l4: l4.sql,
    backbone: backbone.sql,
    platform: { baseUrl: platform.baseUrl, credential: "w4t-test-platform-credential-0001", ...source },
    progress: { baseUrl: progress.baseUrl, credential: "w4t-test-progress-credential-0001", ...source },
    planner: { baseUrl: planner.baseUrl, credential: "w4t-test-planner-credential-0001", ...source },
    exams: { baseUrl: exams.baseUrl, credential: "w4t-test-exams-credential-0001", ...source },
    analytics: { baseUrl: analytics.baseUrl, credential: "w4t-test-analytics-credential-0001", ...source },
    batchSize: 50,
    rebuild: tuning,
    rebuildHooks: {
      afterLearner: (ctx) => hook?.(ctx),
      beforeSettleRecheck: async () => {
        await settleHook?.();
      },
      afterPurgeBatch: (ctx) => purgeHook?.(ctx),
    },
    consumeFailpoints: {
      afterResolveTargets: async ({ versions }) => {
        await resolveHook?.(versions);
      },
      beforeL4Commit: async () => {
        await commitHook?.();
      },
    },
  });
}

/** Bootstraps every source of the learner into the ACTIVE version (what the runner's sweep does). */
async function bootstrapActive(rt: ReadApiRuntime, userId: string): Promise<void> {
  for (const target of rt.bootstrapTargets.filter((t) => (RUNTIME_SOURCE_NAMES as readonly string[]).includes(t.source))) {
    expect(await target.bootstrapLearner(userId), target.source).toMatchObject({ status: "attached" });
  }
}

/** Sorted fresh learners, seeded at the owners and bootstrapped into v1. */
async function learnersInV1(rt: ReadApiRuntime, n: number): Promise<string[]> {
  const ids = Array.from({ length: n }, () => randomUUID()).sort();
  for (const id of ids) {
    seedOwner(id);
    await bootstrapActive(rt, id);
  }
  return ids;
}

async function versionRowCount(version: number): Promise<number> {
  let total = 0;
  for (const { table } of PROJECTION_VERSION_TABLES) {
    const rows = await l4.sql.unsafe(`SELECT count(*)::int AS n FROM ${table} WHERE projection_version = $1`, [version]);
    total += Number(rows[0].n);
  }
  const cps = await l4.sql`SELECT count(*)::int AS n FROM projection_checkpoints WHERE projection_name = ${NAME} AND projection_version = ${version}`;
  return total + Number(cps[0].n);
}

async function sessionsAt(version: number, userId: string): Promise<string[]> {
  const rows = await l4.sql`
    SELECT session_id::text AS id FROM learner_home_study_sessions WHERE projection_version = ${version} AND user_id = ${userId}::uuid ORDER BY session_id
  `;
  return rows.map((r) => String(r.id));
}

async function checkpointAt(version: number, userId: string, source: string = STUDY_SESSIONS_SOURCE_NAME): Promise<{ state: string; lastApplied: number; attached: boolean } | null> {
  const rows = await l4.sql`
    SELECT stream_state, last_applied_sequence, baseline_attached FROM projection_checkpoints
    WHERE projection_name = ${NAME} AND projection_version = ${version} AND source_name = ${source} AND source_stream = ${userId}
  `;
  return rows[0] ? { state: String(rows[0].stream_state), lastApplied: Number(rows[0].last_applied_sequence), attached: rows[0].baseline_attached === true } : null;
}

/** A raw checkpoint row (simulating a late write or a stream state the engine reached). */
async function insertCheckpoint(
  version: number,
  userId: string,
  opts: { readonly attached: boolean; readonly state: string; readonly seq: number; readonly source?: string },
): Promise<void> {
  await l4.sql`
    INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode, baseline_attached, last_applied_sequence, highest_seen_sequence, stream_state)
    VALUES (${NAME}, ${version}, ${opts.source ?? STUDY_SESSIONS_SOURCE_NAME}, ${userId}, ${userId}::uuid, 'SNAPSHOT_REQUIRED', ${opts.attached}, ${opts.attached ? opts.seq : 0}, ${opts.seq}, ${opts.state})
    ON CONFLICT DO NOTHING
  `;
}

async function insertSessionRow(version: number, userId: string): Promise<void> {
  await l4.sql`
    INSERT INTO learner_home_study_sessions (projection_version, user_id, session_id, topic_id, subject_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at)
    VALUES (${version}, ${userId}::uuid, ${randomUUID()}::uuid, 't', 's', 1, 1, 1, 60, now())
  `;
}

async function learnerRows(): Promise<{ source: string; userId: string; outcome: string; errorCode: string | null; attempts: number; dueInMs: number | null }[]> {
  const rows = await l4.sql`
    SELECT source_name, user_id::text AS user_id, outcome, error_code, attempts,
           (EXTRACT(EPOCH FROM (next_attempt_at - now())) * 1000)::float8 AS due_in_ms
    FROM projection_rebuild_learners ORDER BY source_name, user_id
  `;
  return rows.map((r) => ({
    source: String(r.source_name),
    userId: String(r.user_id),
    outcome: String(r.outcome),
    errorCode: r.error_code === null ? null : String(r.error_code),
    attempts: Number(r.attempts),
    dueInMs: r.due_in_ms === null ? null : Number(r.due_in_ms),
  }));
}

const LAST_SOURCE = RUNTIME_SOURCE_NAMES[RUNTIME_SOURCE_NAMES.length - 1];

const requestsFor = (owner: TestOwner, path: string, userId: string) => owner.requests.filter((r) => r.path === path && r.query.get("userId") === userId).length;

async function tilesAt(userId: string, version: number | null) {
  const out = await readLearnerHome(l4.sql, userId, version === null ? {} : { projection: { name: NAME, version } });
  if (out.status !== "ok") throw new Error("unexpected fenced learner");
  return out.response;
}

function sessionEvent(userId: string, sequence: number, item: Session): Record<string, unknown> {
  return createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "study.session.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-11-10T09:00:00.000Z",
    traceId: "w4t-rebuild",
    producer: "progress-api",
    payload: { userId, deleted: false, ...item },
    aggregateType: "learner_study_sessions",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4t-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
}

function plannerEvent(userId: string, sequence: number, day: PlannerDayState): Record<string, unknown> {
  const event = createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "planner.day.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-11-10T09:00:00.000Z",
    traceId: "w4t-rebuild",
    producer: "kpss-planner-api",
    payload: day,
    aggregateType: "learner_planner_days",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4t-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
  expect(validatePlannerDayChangedEvent(event)).toBe(true);
  return event;
}

/** An owner commits a new session (sequence +1) and its relay publishes the event. */
async function ownerAddsSession(userId: string): Promise<Session> {
  const state = owners.get(userId)!;
  const item = session(randomUUID());
  state.sessions = { seq: state.sessions.seq + 1, items: [...state.sessions.items, item] };
  await publish(backbone.sql, sessionEvent(userId, state.sessions.seq, item));
  return item;
}

// ---------------------------------------------------------------------------------------------------------------------
// the tests
// ---------------------------------------------------------------------------------------------------------------------

describe("W4-T rebuild — structure", () => {
  it("every L4 table keyed by projection_version is covered by the version purge (a retired version can leave no row behind)", async () => {
    const rows = await l4.sql`
      SELECT c.table_name FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema
      WHERE c.table_schema = current_schema() AND c.column_name = 'projection_version' AND t.table_type = 'BASE TABLE'
        AND c.table_name NOT LIKE 'w4b\\_test\\_%'
    `;
    const covered = new Set([...PROJECTION_VERSION_TABLES.map((t) => t.table), ...PROJECTION_VERSION_SUBSTRATE_TABLES]);
    const actual = rows.map((r) => String(r.table_name)).sort();
    expect(actual.length).toBeGreaterThan(8);
    expect(actual.filter((t) => !covered.has(t))).toEqual([]);
    expect([...covered].sort()).toEqual(actual);
    // every source of the runtime owns at least one version-keyed table (the validation counts them)
    for (const source of RUNTIME_SOURCE_NAMES) expect(PROJECTION_VERSION_TABLES.some((t) => t.source === source), source).toBe(true);
  });
});

describe("W4-T rebuild — happy path, switch and retire", () => {
  it("builds v2 source by source, validates, switches the pointer atomically, retires v1 — and the read route serves the active version throughout", async () => {
    const rt = runtime();
    const [a, b] = await learnersInV1(rt, 2);
    const server = createReadApiServer({ sql: l4.sql, serviceAuthCallersJson: JSON.stringify({ core: "w4t-core-credential-0001" }) });
    const { port } = await startReadApiServer(server, 0, "127.0.0.1");
    const route = async (userId: string) => {
      const res = await fetch(`http://127.0.0.1:${port}${LEARNER_HOME_ROUTE_PATH}?userId=${userId}`, {
        headers: { "x-service-caller": "core", "x-service-auth": "w4t-core-credential-0001" },
      });
      expect(res.status).toBe(200);
      return (await res.json()) as { projectionVersion: number; tiles: unknown; preparationId: string | null };
    };
    try {
      const before = await route(a);
      expect(before.projectionVersion).toBe(1);
      expect(before.preparationId).toBe(PREP);

      const started = await rt.rebuild.start();
      expect(started).toMatchObject({ outcome: "STARTED", status: { fromVersion: 1, toVersion: 2, state: "SNAPSHOTTING" } });
      expect(await rt.rebuild.start()).toMatchObject({ outcome: "ALREADY_OPEN", status: { rebuildId: started.status.rebuildId } });
      expect(await readLiveProjectionVersions(l4.sql, NAME, 1)).toEqual({ active: 1, building: 2 });

      const midRebuild: number[] = [];
      hook = async () => {
        midRebuild.push((await route(a)).projectionVersion);
      };
      const done = await rt.rebuild.run();
      hook = undefined;
      expect(midRebuild.length).toBe(2 * RUNTIME_SOURCE_NAMES.length);
      expect(new Set(midRebuild)).toEqual(new Set([1])); // v1 is served until the switch

      expect(done).toMatchObject({ state: "SWITCHED", errorCode: null, fromVersion: 1, toVersion: 2 });
      for (const source of RUNTIME_SOURCE_NAMES) {
        expect(done!.sources[source], source).toMatchObject({ state: "COMPLETE", learnersAttached: 2, learnersSkipped: 0, minWatermark: 2, maxWatermark: 2, errorCode: null });
        expect(done!.validation!.bySource[source], source).toMatchObject({ comparableLearners: 2, missingInNext: 0, inFlight: 0 });
        expect(done!.validation!.bySource[source].rowsCurrent).toBe(done!.validation!.bySource[source].rowsNext);
      }
      expect(done!.validation).toMatchObject({ passed: true, sampled: 2, sampleEqual: 2, sampleMismatches: 0, errorCode: null });
      expect(await readProjectionPointer(l4.sql, NAME, 1)).toMatchObject({ activeVersion: 2, previousVersion: 1, rebuildId: started.status.rebuildId });
      expect(await readLiveProjectionVersions(l4.sql, NAME, 1)).toEqual({ active: 2, building: null });

      // the route now serves v2 — with exactly the tiles v1 had
      const after = await route(a);
      expect(after.projectionVersion).toBe(2);
      expect(after.tiles).toEqual(before.tiles);
      expect((await tilesAt(b, null)).tiles).toEqual((await tilesAt(b, 1)).tiles);
      expect(await sessionsAt(2, a)).toEqual(await sessionsAt(1, a));
      // the runtime duties follow the pointer
      expect(await rt.projectionStats()).toMatchObject({ projectionVersion: 2, streams: 2 * RUNTIME_SOURCE_NAMES.length });

      // retire v1: a separate, idempotent step after the confirmed switch
      const v1Rows = await versionRowCount(1);
      expect(v1Rows).toBeGreaterThan(0);
      const retired = await rt.rebuild.retire();
      expect(retired).toMatchObject({ outcome: "RETIRED", status: { state: "RETIRED" } });
      expect(await versionRowCount(1)).toBe(0);
      expect(await versionRowCount(2)).toBeGreaterThan(0);
      expect(await rt.rebuild.retire()).toMatchObject({ outcome: "ALREADY_RETIRED" });
      expect((await route(a)).projectionVersion).toBe(2);
      // the resume rows are gone with the retire (no learner reference outlives the rebuild)
      expect(await l4.sql`SELECT 1 FROM projection_rebuild_learners`).toHaveLength(0);

      // and the next rebuild builds v3 from v2
      expect(await rt.rebuild.start()).toMatchObject({ outcome: "STARTED", status: { fromVersion: 2, toVersion: 3 } });
    } finally {
      await server.close();
    }
  });

  it("switch is atomic and idempotent: a compare-and-set inside one transaction, never partial, a retry is a no-op", async () => {
    const id = randomUUID();
    // a switch whose transaction fails after the compare-and-set leaves the pointer untouched (never partial)
    await expect(
      l4.sql.begin(async (tx) => {
        expect(await switchProjectionPointer(tx, { projectionName: NAME, initialVersion: 1, fromVersion: 1, toVersion: 2, rebuildId: id })).toEqual({ outcome: "SWITCHED" });
        throw new Error("crash before commit");
      }),
    ).rejects.toThrow("crash before commit");
    expect(await readProjectionPointer(l4.sql, NAME, 1)).toMatchObject({ activeVersion: 1, previousVersion: null });

    expect(await l4.sql.begin((tx) => switchProjectionPointer(tx, { projectionName: NAME, initialVersion: 1, fromVersion: 1, toVersion: 2, rebuildId: id }))).toEqual({ outcome: "SWITCHED" });
    expect(await l4.sql.begin((tx) => switchProjectionPointer(tx, { projectionName: NAME, initialVersion: 1, fromVersion: 1, toVersion: 2, rebuildId: id }))).toEqual({ outcome: "ALREADY_ACTIVE" });
    expect(await l4.sql.begin((tx) => switchProjectionPointer(tx, { projectionName: NAME, initialVersion: 1, fromVersion: 3, toVersion: 4, rebuildId: id }))).toEqual({ outcome: "CONFLICT", activeVersion: 2 });
    expect(await readProjectionPointer(l4.sql, NAME, 1)).toMatchObject({ activeVersion: 2, previousVersion: 1, rebuildId: id });

    // through the workflow: a second switch of a switched rebuild is ALREADY_SWITCHED and changes nothing
    await l4.sql`DELETE FROM projection_pointer`;
    const rt = runtime();
    await learnersInV1(rt, 1);
    await rt.rebuild.start();
    const done = await rt.rebuild.run();
    expect(done).toMatchObject({ state: "SWITCHED" });
    const pointer = await readProjectionPointer(l4.sql, NAME, 1);
    expect(await rt.rebuild.switchActive()).toMatchObject({ outcome: "ALREADY_SWITCHED" });
    expect(await readProjectionPointer(l4.sql, NAME, 1)).toEqual(pointer);
  });

  it("retires v_old ONLY after a confirmed switch and its grace period; cancel is refused after the switch", async () => {
    const graceful = runtime({ retireGraceMs: 60_000 });
    expect(await graceful.rebuild.retire()).toEqual({ outcome: "NOT_FOUND" });
    const [a] = await learnersInV1(graceful, 1);
    await graceful.rebuild.start();
    // before the switch: nothing is purged
    expect(await graceful.rebuild.retire()).toMatchObject({ outcome: "NOT_SWITCHED", status: { state: "SNAPSHOTTING" } });
    expect(await sessionsAt(1, a)).toHaveLength(2);

    expect(await graceful.rebuild.run()).toMatchObject({ state: "SWITCHED" });
    // switched, but inside the grace period (an in-flight pass may still write v1): still nothing purged
    expect(await graceful.rebuild.retire()).toMatchObject({ outcome: "GRACE_PENDING" });
    expect(await sessionsAt(1, a)).toHaveLength(2);
    expect(await graceful.rebuild.cancel()).toMatchObject({ outcome: "TOO_LATE", status: { state: "SWITCHED" } });
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(2);

    // the pointer must really name the new version: a pointer moved away blocks the retire
    await l4.sql`UPDATE projection_pointer SET active_version = 1 WHERE projection_name = ${NAME}`;
    expect(await runtime().rebuild.retire()).toMatchObject({ outcome: "NOT_SWITCHED" });
    expect(await sessionsAt(1, a)).toHaveLength(2);
    await l4.sql`UPDATE projection_pointer SET active_version = 2 WHERE projection_name = ${NAME}`;

    const retired = await runtime().rebuild.retire();
    expect(retired).toMatchObject({ outcome: "RETIRED" });
    expect(await versionRowCount(1)).toBe(0);
    expect(await sessionsAt(2, a)).toHaveLength(2);
  });
});

describe("W4-T rebuild — resumable, per-source failure isolation", () => {
  it("resumes after a crash mid-source from the last completed learner: no learner is fetched twice for a source", async () => {
    const rt = runtime();
    const [a, b, c] = await learnersInV1(rt, 3);
    for (const owner of [platform, progress, planner, exams, analytics]) owner.requests.length = 0;
    await rt.rebuild.start();

    let plannerSeen = 0;
    hook = (ctx) => {
      if (ctx.source === PLANNER_DAYS_SOURCE_NAME && ++plannerSeen === 2) throw new Error("process crashed");
    };
    await expect(rt.rebuild.run()).rejects.toThrow("process crashed");
    hook = undefined;

    const crashed = await rt.rebuild.status();
    expect(crashed).toMatchObject({ state: "SNAPSHOTTING" });
    expect(crashed!.sources[STUDY_SESSIONS_SOURCE_NAME]).toMatchObject({ state: "COMPLETE", learnersAttached: 3 });
    expect(crashed!.sources[PLANNER_DAYS_SOURCE_NAME].state).toBe("RUNNING");
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);

    // a fresh process resumes the same rebuild
    const resumed = await runtime().rebuild.run();
    expect(resumed).toMatchObject({ state: "SWITCHED", errorCode: null });
    for (const userId of [a, b, c]) {
      expect(requestsFor(progress, PROGRESS_SNAPSHOT_PATH, userId), "study sessions fetched once").toBe(1);
      expect(requestsFor(planner, PLANNER_SNAPSHOT_PATH, userId), "planner fetched once").toBe(1);
      expect(requestsFor(exams, EXAMS_SNAPSHOT_PATH, userId), "exams fetched once").toBe(1);
    }
    expect(resumed!.sources[PLANNER_DAYS_SOURCE_NAME]).toMatchObject({ state: "COMPLETE", learnersAttached: 3 });
  });

  it("one source failing does not restart the others: they complete, the failed one is retried alone on resume, and nothing switches meanwhile", async () => {
    const rt = runtime();
    const [a, b] = await learnersInV1(rt, 2);
    failingPaths.add(EXAMS_SNAPSHOT_PATH);
    await rt.rebuild.start();
    const examsOfBBefore = requestsFor(exams, EXAMS_SNAPSHOT_PATH, b);
    const failed = await rt.rebuild.run();
    // decision T2: a failing learner no longer stops its source — the second learner is still asked (once) and recorded FAILED
    expect(requestsFor(exams, EXAMS_SNAPSHOT_PATH, b)).toBe(examsOfBBefore + 1);
    expect(failed).toMatchObject({ state: "SNAPSHOTTING", errorCode: "SOURCE_FAILED" });
    expect(failed!.sources[ASSESSMENT_EXAMS_SOURCE_NAME]).toMatchObject({ state: "FAILED", errorCode: "SNAPSHOT_UNAVAILABLE", learnersAttached: 0, learnersFailed: 2 });
    for (const source of RUNTIME_SOURCE_NAMES.filter((s) => s !== ASSESSMENT_EXAMS_SOURCE_NAME)) {
      expect(failed!.sources[source], source).toMatchObject({ state: "COMPLETE", learnersAttached: 2 });
    }
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
    expect((await tilesAt(a, null)).projectionVersion).toBe(1);

    failingPaths.clear();
    const sessionsFetched = progress.requests.length;
    const plannerFetched = planner.requests.length;
    const resumed = await rt.rebuild.run();
    expect(resumed).toMatchObject({ state: "SWITCHED", errorCode: null });
    expect(resumed!.sources[ASSESSMENT_EXAMS_SOURCE_NAME]).toMatchObject({ state: "COMPLETE", learnersAttached: 2, learnersFailed: 0, errorCode: null });
    expect(progress.requests.length).toBe(sessionsFetched); // the completed sources were not fetched again
    expect(planner.requests.length).toBe(plannerFetched);
    expect(requestsFor(exams, EXAMS_SNAPSHOT_PATH, b)).toBe(examsOfBBefore + 2); // the failed attempt + exactly the successful retry
  });
});

describe("W4-T rebuild — validation gates the switch", () => {
  it("a validation failure PAUSES for the operator: no switch until an explicit resume validates; a pointer conflict also pauses", async () => {
    const rt = runtime();
    const [a, b] = await learnersInV1(rt, 2);
    // v1 drifted: a row no owner holds (the kind of damage a rebuild exists to repair)
    await l4.sql`
      INSERT INTO learner_home_study_sessions (projection_version, user_id, session_id, topic_id, subject_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at)
      VALUES (1, ${a}::uuid, ${randomUUID()}::uuid, 't', 's', 1, 1, 1, 60, now())
    `;
    await rt.rebuild.start();
    const paused = await rt.rebuild.run();
    expect(paused).toMatchObject({ state: "PAUSED", errorCode: "VALIDATION_FAILED", validation: { passed: false, errorCode: "ROW_COUNT_MISMATCH" } });
    const sessions = paused!.validation!.bySource[STUDY_SESSIONS_SOURCE_NAME];
    expect(sessions.rowsCurrent).toBe(sessions.rowsNext + 1);
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
    expect((await tilesAt(a, null)).projectionVersion).toBe(1);
    // the switch is refused, a plain run does not pass the pause, retire has nothing to retire
    expect(await rt.rebuild.switchActive()).toMatchObject({ outcome: "NOT_VALIDATED" });
    expect(await rt.rebuild.run()).toMatchObject({ state: "PAUSED" });
    expect(await rt.rebuild.retire()).toMatchObject({ outcome: "NOT_SWITCHED" });
    // dual-apply continues while paused (v2 stays current for the re-validation)
    expect(await readLiveProjectionVersions(l4.sql, NAME, 1)).toEqual({ active: 1, building: 2 });

    // the operator repairs the count, but a learner's VALUES drifted: the sampled read-model comparison catches it
    await l4.sql`DELETE FROM learner_home_study_sessions WHERE projection_version = 1 AND user_id = ${a}::uuid AND topic_id = 't'`;
    await l4.sql`UPDATE learner_home_study_sessions SET correct_count = correct_count + 5 WHERE projection_version = 1 AND user_id = ${b}::uuid`;
    const stillPaused = await rt.rebuild.run({ resumePaused: true });
    expect(stillPaused).toMatchObject({ state: "PAUSED", errorCode: "VALIDATION_FAILED", validation: { errorCode: "READ_MODEL_MISMATCH", sampleMismatches: 1 } });
    await l4.sql`UPDATE learner_home_study_sessions SET correct_count = correct_count - 5 WHERE projection_version = 1 AND user_id = ${b}::uuid`;

    // a pointer moved by someone else meanwhile: the compare-and-set refuses, the rebuild pauses again
    await l4.sql`INSERT INTO projection_pointer (projection_name, active_version) VALUES (${NAME}, 7)`;
    expect(await rt.rebuild.run({ resumePaused: true })).toMatchObject({ state: "PAUSED", errorCode: "POINTER_CONFLICT" });
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(7);
    await l4.sql`UPDATE projection_pointer SET active_version = 1 WHERE projection_name = ${NAME}`;

    const switched = await rt.rebuild.run({ resumePaused: true });
    expect(switched).toMatchObject({ state: "SWITCHED", errorCode: null, validation: { passed: true } });
    expect((await tilesAt(a, null)).projectionVersion).toBe(2);
  });

  it("cancel before the switch purges v_next and leaves v_current served; it is idempotent and a new rebuild starts clean", async () => {
    const rt = runtime();
    const [a] = await learnersInV1(rt, 1);
    await l4.sql`
      INSERT INTO learner_home_study_sessions (projection_version, user_id, session_id, topic_id, subject_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at)
      VALUES (1, ${a}::uuid, ${randomUUID()}::uuid, 't', 's', 1, 1, 1, 60, now())
    `;
    const first = await rt.rebuild.start();
    expect(await rt.rebuild.run()).toMatchObject({ state: "PAUSED" });
    expect(await versionRowCount(2)).toBeGreaterThan(0);
    const cancelled = await rt.rebuild.cancel();
    expect(cancelled).toMatchObject({ outcome: "CANCELLED", status: { state: "CANCELLED" } });
    expect(await versionRowCount(2)).toBe(0);
    expect(await rt.rebuild.cancel()).toMatchObject({ outcome: "ALREADY_CANCELLED" });
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
    expect((await tilesAt(a, null)).projectionVersion).toBe(1);
    expect(await readLiveProjectionVersions(l4.sql, NAME, 1)).toEqual({ active: 1, building: null }); // dual-apply stopped

    await l4.sql`DELETE FROM learner_home_study_sessions WHERE projection_version = 1 AND topic_id = 't'`;
    // raw v2 rows AFTER the cancel (a guarded pass / bootstrap is refused — proven below; these bypass the guard): swept anyway
    await insertCheckpoint(2, a, { attached: true, state: "LIVE", seq: 9 });
    await insertSessionRow(2, a);
    expect(await versionRowCount(2)).toBe(2);
    const second = await rt.rebuild.start();
    expect(second).toMatchObject({ outcome: "STARTED", status: { fromVersion: 1, toVersion: 2 } });
    expect(second.status.rebuildId).not.toBe(first.status.rebuildId);
    // start purged the stale v_next rows BEFORE anything ran (else a learner skipped this time would serve them)
    expect(await versionRowCount(2)).toBe(0);
    expect(await rt.rebuild.run()).toMatchObject({ state: "SWITCHED" });
  });

  it("a cancelled run stops between learners and writes nothing more", async () => {
    const rt = runtime();
    await learnersInV1(rt, 2);
    await rt.rebuild.start();
    hook = async (ctx) => {
      if (ctx.source === STUDY_SESSIONS_SOURCE_NAME) await runtime().rebuild.cancel();
    };
    const stopped = await rt.rebuild.run();
    hook = undefined;
    expect(stopped).toMatchObject({ state: "CANCELLED" });
    expect(await l4.sql`SELECT 1 FROM projection_rebuild_learners`).toHaveLength(0);
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
  });
});

describe("W4-T rebuild — events arriving during the rebuild are not lost (dual-apply + snapshot overlap)", () => {
  it("before the snapshot, after the snapshot, published-before-but-consumed-after, a brand-new learner — all land in v2", async () => {
    const rt = runtime();
    const [a, b] = await learnersInV1(rt, 2);
    const newcomer = randomUUID();

    // published BEFORE the rebuild starts, consumed after it: v1 applies, v2 buffers (WARMING) until the snapshot covers it
    const aPlanner = owners.get(a)!.planner;
    const changedDay = plannerDay(a, aPlanner.days[0].programDayId, aPlanner.days[0].tasks[0].taskId, "tamamlandi");
    owners.get(a)!.planner = { seq: 3, days: [changedDay] };
    await publish(backbone.sql, plannerEvent(a, 3, changedDay));

    await rt.rebuild.start();
    const firstPass = await rt.consume();
    expect(firstPass.byOutcome).toMatchObject({ APPLIED: 1, "dual.BUFFERED_WARMING": 1 });

    // committed and consumed BEFORE a's session snapshot: v2 buffers it, the snapshot at W=3 already holds it
    const s3 = await ownerAddsSession(a);
    expect((await rt.consume()).byOutcome).toMatchObject({ APPLIED: 1, "dual.BUFFERED_WARMING": 1 });

    let s4: Session | null = null;
    let s3b: Session | null = null;
    hook = async (ctx) => {
      if (ctx.source !== STUDY_SESSIONS_SOURCE_NAME) return;
      if (ctx.userId === a) {
        // AFTER a's snapshot: v2 applies it live
        s4 = await ownerAddsSession(a);
        // a learner nobody knew: its first event reaches both versions (WARMING in both); the roster picks it up
        seedOwner(newcomer);
        await publish(backbone.sql, sessionEvent(newcomer, 3, owners.get(newcomer)!.sessions.items[0]));
        owners.get(newcomer)!.sessions.seq = 3;
        const pass = await rt.consume();
        expect(pass.byOutcome).toMatchObject({ APPLIED: 1, BUFFERED_WARMING: 1, "dual.APPLIED": 1, "dual.BUFFERED_WARMING": 1 });
        // committed BEFORE b's snapshot but consumed only AFTER b attached: v2 sees a duplicate (the snapshot holds it)
        s3b = await ownerAddsSession(b);
      }
      if (ctx.userId === b) {
        const pass = await rt.consume();
        expect(pass.byOutcome).toMatchObject({ APPLIED: 1, "dual.DUPLICATE": 1 });
      }
    };
    const done = await rt.rebuild.run();
    hook = undefined;
    expect(done).toMatchObject({ state: "SWITCHED", errorCode: null });
    expect(done!.sources[STUDY_SESSIONS_SOURCE_NAME]).toMatchObject({ state: "COMPLETE", learnersAttached: 3 });
    // the newcomer is WARMING in v1 (never bootstrapped there) — in flight, never a mismatch
    expect(done!.validation).toMatchObject({ passed: true, sampled: 3, sampleEqual: 2, sampleInFlight: 1 });

    // v2 holds every session of every event, at the owners' positions
    const owned = (userId: string) => owners.get(userId)!.sessions.items.map((s) => s.studySessionId).sort();
    expect(await sessionsAt(2, a)).toEqual(owned(a));
    expect(await sessionsAt(2, a)).toEqual(expect.arrayContaining([s3.studySessionId, s4!.studySessionId]));
    expect(await sessionsAt(2, b)).toEqual(owned(b));
    expect(await sessionsAt(2, b)).toContain(s3b!.studySessionId);
    expect(await sessionsAt(2, newcomer)).toEqual(owned(newcomer));
    expect(await checkpointAt(2, a)).toEqual({ state: "LIVE", lastApplied: 4, attached: true });
    expect(await checkpointAt(2, b)).toEqual({ state: "LIVE", lastApplied: 3, attached: true });
    expect(await checkpointAt(2, newcomer)).toEqual({ state: "LIVE", lastApplied: 3, attached: true });
    expect(await checkpointAt(2, a, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 3, attached: true });
    // and the served tiles match what v1 shows for the learners both versions know
    expect((await tilesAt(a, null)).tiles).toEqual((await tilesAt(a, 1)).tiles);
    expect((await tilesAt(newcomer, null)).tiles.todayTasks).not.toEqual({ status: "warming" });

    // after the switch a pass applies to v2 only — v1 is no longer a target
    const s5 = await ownerAddsSession(a);
    const after = await rt.consume();
    expect(after.byOutcome).toEqual({ APPLIED: 1 });
    expect(await sessionsAt(2, a)).toContain(s5.studySessionId);
    expect(await sessionsAt(1, a)).not.toContain(s5.studySessionId);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// W4-T review fixes (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-T decisions")
// ---------------------------------------------------------------------------------------------------------------------

/** The workflow alone over the test store with in-process ports (one source), for races a stand-in owner cannot stage. */
function directWorkflow(ports: {
  readonly bootstrap: (userId: string) => Promise<RebuildLearnerOutcome>;
  readonly compare?: (userId: string) => Promise<LearnerComparison>;
}): ProjectionRebuild {
  return createProjectionRebuild({
    sql: l4.sql,
    projectionName: NAME,
    initialVersion: 1,
    sources: [STUDY_SESSIONS_SOURCE_NAME],
    sourcesAt: () => [{ source: STUDY_SESSIONS_SOURCE_NAME, bootstrapLearner: ports.bootstrap }],
    compareLearner: (userId) => (ports.compare ?? (async () => "EQUAL" as const))(userId),
    tuning: TEST_TUNING,
  });
}

/** What a clean attach into v2 leaves behind (a LIVE v2 stream at the v1 position). */
async function attachInV2(userId: string, streamState = "LIVE"): Promise<RebuildLearnerOutcome> {
  await insertCheckpoint(2, userId, { attached: true, state: streamState, seq: 2 });
  return { status: "attached", watermark: { streamSequence: 2 }, streamState };
}

async function v1Learners(n: number): Promise<string[]> {
  const ids = Array.from({ length: n }, () => randomUUID()).sort();
  for (const id of ids) await insertCheckpoint(1, id, { attached: true, state: "LIVE", seq: 2 });
  return ids;
}

/** Runs `fn` once, at the last learner of the last source (after every snapshot, before the validation). */
function atSnapshotEnd(lastUserId: string, fn: () => Promise<void>): void {
  let done = false;
  hook = async (ctx) => {
    if (!done && ctx.source === LAST_SOURCE && ctx.userId === lastUserId) {
      done = true;
      await fn();
    }
  };
}

describe("W4-T review — validation blocks a v_next stream that is not provably caught up (T1)", () => {
  it("a QUARANTINED v_next stream PAUSES (NEXT_STREAM_BLOCKED) instead of switching; after the operator's repair a resume switches", async () => {
    const rt = runtime();
    const [a, b] = await learnersInV1(rt, 2);
    await rt.rebuild.start();
    // after a's v2 attach a tail event's projector effect exhausted its retries on v2 only: v2 holds the stream, v1 moves on
    atSnapshotEnd(b, async () => {
      await l4.sql`UPDATE projection_checkpoints SET stream_state = 'QUARANTINED' WHERE projection_name = ${NAME} AND projection_version = 2 AND source_name = ${STUDY_SESSIONS_SOURCE_NAME} AND source_stream = ${a}`;
    });
    const paused = await rt.rebuild.run();
    hook = undefined;
    expect(paused).toMatchObject({ state: "PAUSED", errorCode: "VALIDATION_FAILED", validation: { passed: false, errorCode: "NEXT_STREAM_BLOCKED" } });
    expect(paused!.validation!.bySource[STUDY_SESSIONS_SOURCE_NAME]).toMatchObject({ blockedInNext: 1, inFlight: 1, missingInNext: 0 });
    for (const source of RUNTIME_SOURCE_NAMES.filter((s) => s !== STUDY_SESSIONS_SOURCE_NAME)) expect(paused!.validation!.bySource[source].blockedInNext, source).toBe(0);
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
    expect(await rt.rebuild.switchActive()).toMatchObject({ outcome: "NOT_VALIDATED" });

    // the operator redrives the held event (the stream is LIVE again at v1's position): the explicit resume validates and switches
    await l4.sql`UPDATE projection_checkpoints SET stream_state = 'LIVE' WHERE projection_name = ${NAME} AND projection_version = 2 AND source_stream = ${a}`;
    expect(await rt.rebuild.run({ resumePaused: true })).toMatchObject({ state: "SWITCHED", validation: { passed: true } });
  });

  it("a v_next stream still BEHIND v_current after the settle (an event acked into v1 only — e.g. a worker that did not dual-apply) blocks; a GAP blocks too", async () => {
    const rt = runtime();
    const [a, b] = await learnersInV1(rt, 2);
    await rt.rebuild.start();
    let settles = 0;
    settleHook = async () => {
      settles += 1;
    };
    atSnapshotEnd(b, async () => {
      await l4.sql`UPDATE projection_checkpoints SET last_applied_sequence = last_applied_sequence - 1 WHERE projection_name = ${NAME} AND projection_version = 2 AND source_name = ${STUDY_SESSIONS_SOURCE_NAME} AND source_stream = ${a}`;
      await l4.sql`UPDATE projection_checkpoints SET stream_state = 'GAP' WHERE projection_name = ${NAME} AND projection_version = 2 AND source_name = ${PLANNER_DAYS_SOURCE_NAME} AND source_stream = ${b}`;
    });
    const paused = await rt.rebuild.run();
    hook = undefined;
    expect(settles).toBe(1); // ONE bounded settle, then the re-check
    expect(paused).toMatchObject({ state: "PAUSED", validation: { passed: false, errorCode: "NEXT_STREAM_BLOCKED" } });
    expect(paused!.validation!.bySource[STUDY_SESSIONS_SOURCE_NAME].blockedInNext).toBe(1);
    expect(paused!.validation!.bySource[PLANNER_DAYS_SOURCE_NAME].blockedInNext).toBe(1);
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
  });

  it("benign lag is tolerated: a v_next stream that catches up to v_current's position within the settle switches", async () => {
    const rt = runtime();
    const [a, b] = await learnersInV1(rt, 2);
    await rt.rebuild.start();
    atSnapshotEnd(b, async () => {
      await l4.sql`UPDATE projection_checkpoints SET last_applied_sequence = last_applied_sequence - 1 WHERE projection_name = ${NAME} AND projection_version = 2 AND source_name = ${STUDY_SESSIONS_SOURCE_NAME} AND source_stream = ${a}`;
    });
    // the consume pass applies v2 right after v1: by the re-check v2 is back at v1's position
    settleHook = async () => {
      await l4.sql`UPDATE projection_checkpoints SET last_applied_sequence = last_applied_sequence + 1 WHERE projection_name = ${NAME} AND projection_version = 2 AND source_name = ${STUDY_SESSIONS_SOURCE_NAME} AND source_stream = ${a}`;
    };
    const done = await rt.rebuild.run();
    hook = undefined;
    expect(done).toMatchObject({ state: "SWITCHED", validation: { passed: true } });
    expect(done!.validation!.bySource[STUDY_SESSIONS_SOURCE_NAME]).toMatchObject({ blockedInNext: 0, inFlight: 1 });
  });

  it("an attach that left the v_next stream QUARANTINED is recorded FAILED (ATTACHED_QUARANTINED), never a clean ATTACHED; a later re-snapshot attaches it", async () => {
    const [u] = await v1Learners(1);
    let held = true;
    const wf = directWorkflow({ bootstrap: (userId) => attachInV2(userId, held ? "QUARANTINED" : "LIVE") });
    await wf.start();
    const failed = await wf.run();
    expect(failed).toMatchObject({ state: "SNAPSHOTTING", errorCode: "SOURCE_FAILED" });
    expect(failed!.sources[STUDY_SESSIONS_SOURCE_NAME]).toMatchObject({ state: "FAILED", errorCode: "ATTACHED_QUARANTINED", learnersAttached: 0, learnersFailed: 1 });
    expect(await learnerRows()).toMatchObject([{ userId: u, outcome: "FAILED", errorCode: "ATTACHED_QUARANTINED", attempts: 1 }]);

    held = false;
    await l4.sql`UPDATE projection_checkpoints SET stream_state = 'LIVE' WHERE projection_name = ${NAME} AND projection_version = 2`;
    expect(await wf.run()).toMatchObject({ state: "SWITCHED" });
    expect(await learnerRows()).toMatchObject([{ userId: u, outcome: "ATTACHED", errorCode: null }]);
  });
});

describe("W4-T review — one learner failing never stalls the rebuild (T2)", () => {
  it("the walk continues past a persistently failing learner; it is retried with a capped exponential backoff; the operator's accept-failures lets the rebuild switch", async () => {
    const rt = runtime({ learnerRetryBaseMs: 60_000 });
    const [a, b, c] = await learnersInV1(rt, 3);
    failingFor.add(`${EXAMS_SNAPSHOT_PATH}:${b}`);
    for (const owner of [platform, progress, planner, exams, analytics]) owner.requests.length = 0;
    await rt.rebuild.start();

    const first = await rt.rebuild.run();
    expect(first).toMatchObject({ state: "SNAPSHOTTING", errorCode: "SOURCE_FAILED" });
    // b failed, but c (after b in the walk) was still attached: no head-of-line block
    expect(first!.sources[ASSESSMENT_EXAMS_SOURCE_NAME]).toMatchObject({ state: "FAILED", errorCode: "SNAPSHOT_UNAVAILABLE", learnersAttached: 2, learnersFailed: 1 });
    expect(requestsFor(exams, EXAMS_SNAPSHOT_PATH, c)).toBe(1);
    const failedRow = (await learnerRows()).find((r) => r.source === ASSESSMENT_EXAMS_SOURCE_NAME && r.userId === b)!;
    expect(failedRow).toMatchObject({ outcome: "FAILED", errorCode: "SNAPSHOT_UNAVAILABLE", attempts: 1 });
    expect(failedRow.dueInMs).toBeGreaterThan(50_000);

    // not due yet: a resume asks nobody again
    expect(await rt.rebuild.run()).toMatchObject({ state: "SNAPSHOTTING", errorCode: "SOURCE_FAILED" });
    expect(requestsFor(exams, EXAMS_SNAPSHOT_PATH, b)).toBe(1);

    // time passes: due again — retried alone, fails again, the backoff doubles
    await l4.sql`UPDATE projection_rebuild_learners SET next_attempt_at = now() - interval '1 second' WHERE outcome = 'FAILED'`;
    expect(await rt.rebuild.run()).toMatchObject({ state: "SNAPSHOTTING", errorCode: "SOURCE_FAILED" });
    expect(requestsFor(exams, EXAMS_SNAPSHOT_PATH, b)).toBe(2);
    expect(requestsFor(exams, EXAMS_SNAPSHOT_PATH, a)).toBe(1);
    const retried = (await learnerRows()).find((r) => r.source === ASSESSMENT_EXAMS_SOURCE_NAME && r.userId === b)!;
    expect(retried).toMatchObject({ outcome: "FAILED", attempts: 2 });
    expect(retried.dueInMs).toBeGreaterThan(110_000);

    // the operator accepts the failure: b is never retried by this rebuild, is not counted missing, and the rebuild switches
    const accepted = await rt.rebuild.run({ acceptFailures: true });
    expect(accepted).toMatchObject({ state: "SWITCHED", errorCode: null, validation: { passed: true } });
    expect(accepted!.sources[ASSESSMENT_EXAMS_SOURCE_NAME]).toMatchObject({ state: "COMPLETE", learnersAttached: 2, learnersFailed: 0, learnersAccepted: 1 });
    expect(accepted!.validation!.bySource[ASSESSMENT_EXAMS_SOURCE_NAME]).toMatchObject({ missingInNext: 0, blockedInNext: 0 });
    expect(requestsFor(exams, EXAMS_SNAPSHOT_PATH, b)).toBe(2);
    expect((await learnerRows()).find((r) => r.source === ASSESSMENT_EXAMS_SOURCE_NAME && r.userId === b)).toMatchObject({ outcome: "SKIPPED_ACCEPTED", errorCode: "SNAPSHOT_UNAVAILABLE" });
  });

  it("without the operator's acceptance a FAILED learner attached in v_current is never switched away (it counts as missing)", async () => {
    const [u, w] = await v1Learners(2);
    const wf = directWorkflow({ bootstrap: async (userId) => (userId === u ? { status: "failed", code: "ATTACHMENT_FAILED" } : attachInV2(userId)) });
    await wf.start();
    expect(await wf.run()).toMatchObject({ state: "SNAPSHOTTING", errorCode: "SOURCE_FAILED" });
    expect(await learnerRows()).toMatchObject([
      { userId: u, outcome: "FAILED", errorCode: "ATTACHMENT_FAILED" },
      { userId: w, outcome: "ATTACHED" },
    ].sort((x, y) => x.userId.localeCompare(y.userId)));
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
  });
});

describe("W4-T review — transitions are compare-and-set; resume rows are guarded (T4, T7)", () => {
  it("a cancel committed during the validation's comparisons stays CANCELLED (the failed validation never reopens it)", async () => {
    await v1Learners(1);
    let wf: ProjectionRebuild | null = null;
    wf = directWorkflow({
      bootstrap: (userId) => attachInV2(userId),
      compare: async () => {
        await wf!.cancel();
        return "DIFFERENT";
      },
    });
    await wf.start();
    const after = await wf.run();
    expect(after).toMatchObject({ state: "CANCELLED", validation: null });
    expect(after!.cancelledAt).not.toBeNull();
    expect(await readLiveProjectionVersions(l4.sql, NAME, 1)).toEqual({ active: 1, building: null }); // no dual-apply into a purged v2
    expect(await versionRowCount(2)).toBe(0);
    expect(await wf.start()).toMatchObject({ outcome: "STARTED" });
  });

  it("a cancel committed while the last source's bootstrap hangs stays CANCELLED: the failing bootstrap writes no resume row and no SOURCE_FAILED", async () => {
    await v1Learners(1);
    let wf: ProjectionRebuild | null = null;
    wf = directWorkflow({
      bootstrap: async () => {
        await wf!.cancel();
        return { status: "failed", code: "SNAPSHOT_UNAVAILABLE" };
      },
    });
    await wf.start();
    const after = await wf.run();
    expect(after).toMatchObject({ state: "CANCELLED", errorCode: null });
    // the record is exactly as the cancel left it: the step's progress was not written after the cancel either
    expect(after!.sources[STUDY_SESSIONS_SOURCE_NAME].state).toBe("RUNNING");
    expect(await learnerRows()).toEqual([]);
    expect(await readLiveProjectionVersions(l4.sql, NAME, 1)).toEqual({ active: 1, building: null });
    expect(await wf.run()).toBeNull(); // nothing open: a resume cannot revive the cancelled cutover
  });

  it("a successful bootstrap returning after a cancel leaves no orphan resume row, and its late v_next attach is purged by the next start", async () => {
    await v1Learners(1);
    let wf: ProjectionRebuild | null = null;
    wf = directWorkflow({
      bootstrap: async (userId) => {
        await wf!.cancel();
        return attachInV2(userId); // the attach lands AFTER the cancel's purge
      },
    });
    await wf.start();
    expect(await wf.run()).toMatchObject({ state: "CANCELLED" });
    expect(await learnerRows()).toEqual([]);
    expect(await versionRowCount(2)).toBe(1);
    expect(await wf.start()).toMatchObject({ outcome: "STARTED" });
    expect(await versionRowCount(2)).toBe(0);
  });

  it("a learner fenced while its bootstrap is in flight gets no resume row", async () => {
    const [u] = await v1Learners(1);
    const wf = directWorkflow({
      bootstrap: async (userId) => {
        await fenceAndPurgeUser(l4.sql, userId);
        return { status: "attached", watermark: { streamSequence: 2 }, streamState: "LIVE" };
      },
    });
    await wf.start();
    await wf.run();
    expect((await learnerRows()).filter((r) => r.userId === u)).toEqual([]);
  });
});

describe("W4-T review — bounded purges commit the closing state first; no late rows survive (T3, T5, T6)", () => {
  it("cancel and retire purge in bounded batches AFTER the closing state committed; the keyset walk asks each learner once per source", async () => {
    const rt = runtime({ purgeBatchSize: 1, batchSize: 1 });
    const ids = await learnersInV1(rt, 3);
    for (const owner of [platform, progress, planner, exams, analytics]) owner.requests.length = 0;
    await insertSessionRow(1, ids[0]); // v1 drift: the first rebuild pauses
    await rt.rebuild.start();
    expect(await rt.rebuild.run()).toMatchObject({ state: "PAUSED" });
    for (const id of ids) expect(requestsFor(progress, PROGRESS_SNAPSHOT_PATH, id), "fetched once with a batch of 1").toBe(1);

    const v2Rows = await versionRowCount(2);
    expect(v2Rows).toBeGreaterThan(3);
    const seen: { state: string; building: number | null; deleted: number }[] = [];
    purgeHook = async ({ deleted }) => {
      seen.push({ state: (await rt.rebuild.status())!.state, building: (await readLiveProjectionVersions(l4.sql, NAME, 1)).building, deleted });
    };
    const cancelled = await rt.rebuild.cancel();
    expect(cancelled).toMatchObject({ outcome: "CANCELLED" });
    if (cancelled.outcome !== "CANCELLED") throw new Error("unreachable");
    expect(cancelled.purged.rows + cancelled.purged.checkpoints).toBe(v2Rows);
    expect(seen.length).toBeGreaterThan(2); // several short transactions, not one
    expect(seen.every((s) => s.state === "CANCELLED" && s.building === null)).toBe(true); // the consume pass no longer targets v2
    expect(seen[seen.length - 1].deleted).toBe(0);
    expect(await versionRowCount(2)).toBe(0);
    expect(await l4.sql`SELECT 1 FROM projection_rebuild_learners`).toHaveLength(0);
    expect(await rt.rebuild.cancel()).toMatchObject({ outcome: "ALREADY_CANCELLED", purged: { rows: 0, checkpoints: 0 } });

    await l4.sql`DELETE FROM learner_home_study_sessions WHERE projection_version = 1 AND topic_id = 't'`;
    seen.length = 0;
    purgeHook = undefined;
    await rt.rebuild.start();
    expect(await rt.rebuild.run()).toMatchObject({ state: "SWITCHED" });
    const v1Rows = await versionRowCount(1);
    purgeHook = async ({ deleted }) => {
      seen.push({ state: (await rt.rebuild.status())!.state, building: null, deleted });
    };
    const retired = await rt.rebuild.retire();
    expect(retired).toMatchObject({ outcome: "RETIRED" });
    if (retired.outcome !== "RETIRED") throw new Error("unreachable");
    expect(retired.purged.rows + retired.purged.checkpoints).toBe(v1Rows);
    expect(seen.length).toBeGreaterThan(2);
    expect(seen.every((s) => s.state === "RETIRED")).toBe(true);
    expect(await versionRowCount(1)).toBe(0);
  });

  it("rows of a RETIRED version written outside the guarded paths (raw SQL — a guarded writer is refused) are still swept by the next start", async () => {
    const rt = runtime();
    const [a] = await learnersInV1(rt, 1);
    await rt.rebuild.start();
    expect(await rt.rebuild.run()).toMatchObject({ state: "SWITCHED" });
    expect(await rt.rebuild.retire()).toMatchObject({ outcome: "RETIRED" });
    expect(await versionRowCount(1)).toBe(0);
    // raw rows of v1 after the purge (no guarded writer can add them any more): a WARMING checkpoint and a read-model row
    await insertCheckpoint(1, a, { attached: false, state: "WARMING", seq: 5 });
    await insertSessionRow(1, a);
    expect(await versionRowCount(1)).toBe(2);
    expect(await rt.rebuild.start()).toMatchObject({ outcome: "STARTED", status: { fromVersion: 2, toVersion: 3 } });
    expect(await versionRowCount(1)).toBe(0);
    expect(await versionRowCount(2)).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// proof-based retire / cancel (the version write guard) and the single runner
// ---------------------------------------------------------------------------------------------------------------------

/** A consume pass that stalls right after resolving its targets, until `release` (no L4 transaction is open meanwhile). */
function stallNextPass(): { readonly resolved: Promise<readonly number[]>; readonly release: () => void } {
  let signal!: (versions: readonly number[]) => void;
  let release!: () => void;
  const resolved = new Promise<readonly number[]>((r) => (signal = r));
  const gate = new Promise<void>((r) => (release = r));
  resolveHook = async (versions) => {
    resolveHook = undefined;
    signal(versions);
    await gate;
  };
  return { resolved, release };
}

const NO_OP_PROJECTOR = { applyEvent: async () => undefined };

async function preparationRowsAt(version: number): Promise<number> {
  const rows = await l4.sql`SELECT count(*)::int AS n FROM learner_home_preparations WHERE projection_version = ${version}`;
  return Number(rows[0].n);
}

/** Every guarded write path refuses `version` (the attach of every bootstrap, the scope record, an apply via the pass is shown apart). */
async function expectVersionRefused(version: number, userId: string): Promise<void> {
  await expect(recordLearnerHomePreparation(l4.sql, { name: NAME, version }, userId, PREP)).rejects.toBeInstanceOf(ProjectionVersionNotWritableError);
  await expect(
    attachSnapshotAtWatermark(l4.sql, {
      projection: { name: NAME, version },
      sourceName: STUDY_SESSIONS_SOURCE_NAME,
      sourceStream: userId,
      userId,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      watermark: 9,
      applySnapshot: async () => undefined,
      projector: NO_OP_PROJECTOR,
      retry: { maxAttempts: 1 },
    }),
  ).rejects.toBeInstanceOf(ProjectionVersionNotWritableError);
}

describe("W4-T review — retire and cancel are proof-based: no write to a version that stopped being writable can commit", () => {
  it("a consume pass stalled after resolving [v1, v2] that resumes after the switch AND the retire cannot write v1: refused, not acked, redelivered to v2 only — v1 stays fully purged", async () => {
    const rt = runtime();
    const [a] = await learnersInV1(rt, 1);
    await rt.rebuild.start();
    await ownerAddsSession(a);
    const pass = stallNextPass();
    const consuming = rt.consume();
    expect(await pass.resolved).toEqual([1, 2]); // dual-apply targets, resolved while v2 is building

    expect(await rt.rebuild.run()).toMatchObject({ state: "SWITCHED" });
    expect(await rt.rebuild.retire()).toMatchObject({ outcome: "RETIRED" });
    expect(await versionRowCount(1)).toBe(0);

    pass.release();
    const resumed = await consuming;
    // the v1 transaction rolled back inside the guard; v2 (now active) already holds it from its snapshot
    expect(resumed.byOutcome).toEqual({ VERSION_NOT_WRITABLE: 1, "dual.DUPLICATE": 1 });
    expect(resumed.acked).toBe(0);
    expect(await versionRowCount(1)).toBe(0);
    expect(await sessionsAt(2, a)).toHaveLength(3);

    // the message redelivers to the versions writable NOW (v2 only) and is acked there
    const next = await rt.consume();
    expect(next).toMatchObject({ acked: 1, byOutcome: { DUPLICATE: 1 } });
    expect(await versionRowCount(1)).toBe(0);
    await expectVersionRefused(1, a);
    expect(await versionRowCount(1)).toBe(0);
  });

  it("a bootstrap and a Preparation-scope repair that resolved v1 before the switch and reach L4 after the retire write nothing", async () => {
    const rt = runtime({}, { sourceTimeoutMs: 60_000 });
    const [a] = await learnersInV1(rt, 1);
    await rt.rebuild.start();
    // both resolve the ACTIVE version (v1) first, then stall at the owner — the bootstrap at its snapshot, the repair at the baseline
    const snapshotStall = stallNext(PROGRESS_SNAPSHOT_PATH, a);
    const sessionsTarget = rt.bootstrapTargets.find((t) => t.source === STUDY_SESSIONS_SOURCE_NAME)!;
    const bootstrapping = sessionsTarget.bootstrapLearner(a);
    await snapshotStall.reached;
    const baselineStall = stallNext(MIGRATED_BASELINE_PREPARATION_PATH, a);
    const repairing = rt.refreshPreparationScope(a);
    await baselineStall.reached;

    expect(await rt.rebuild.run()).toMatchObject({ state: "SWITCHED" });
    expect(await rt.rebuild.retire()).toMatchObject({ outcome: "RETIRED" });
    expect(await versionRowCount(1)).toBe(0);

    snapshotStall.release();
    baselineStall.release();
    // the attach into v1 and the scope record into v1 are refused inside their own transactions
    expect(await bootstrapping).toMatchObject({ status: "failed" });
    expect(await repairing).toEqual({ status: "failed", code: "BASELINE_UNAVAILABLE" });
    expect(await versionRowCount(1)).toBe(0);
    expect(await preparationRowsAt(1)).toBe(0);
    // the active version is untouched and a fresh repair / bootstrap now lands in v2
    expect(await rt.refreshPreparationScope(a)).toEqual({ status: "attached" });
    expect(await sessionsTarget.bootstrapLearner(a)).toMatchObject({ status: "attached" });
    expect(await sessionsAt(2, a)).toHaveLength(2);
  });

  it("after a cancel no late v_next write can commit: a stalled pass, the rebuild's own in-flight bootstrap and a direct attach are all refused; the purge is final", async () => {
    const rt = runtime({}, { sourceTimeoutMs: 60_000 });
    const [a] = await learnersInV1(rt, 1);
    await rt.rebuild.start();

    // the rebuild's own bootstrap of `a` into v2 stalls at the owner's snapshot, then the operator cancels
    const snapshotStall = stallNext(PROGRESS_SNAPSHOT_PATH, a);
    const running = rt.rebuild.run();
    await snapshotStall.reached;
    // meanwhile a pass resolved [v1, v2] and stalls
    await ownerAddsSession(a);
    const pass = stallNextPass();
    const consuming = rt.consume();
    expect(await pass.resolved).toEqual([1, 2]);

    const cancelled = await rt.rebuild.cancel();
    expect(cancelled).toMatchObject({ outcome: "CANCELLED" });
    expect(await versionRowCount(2)).toBe(0);
    expect(await readLiveProjectionVersions(l4.sql, NAME, 1)).toEqual({ active: 1, building: null });

    snapshotStall.release();
    expect(await running).toMatchObject({ state: "CANCELLED" });
    pass.release();
    const resumed = await consuming;
    expect(resumed.byOutcome).toEqual({ APPLIED: 1, "dual.VERSION_NOT_WRITABLE": 1 });
    expect(resumed.acked).toBe(0); // not acked: the target set was stale
    expect(await versionRowCount(2)).toBe(0); // nothing reached the cancelled version
    expect(await sessionsAt(1, a)).toHaveLength(3);
    await expectVersionRefused(2, a);
    expect(await versionRowCount(2)).toBe(0);

    // the redelivery goes to v1 only (a duplicate there) and is acked
    expect(await rt.consume()).toMatchObject({ acked: 1, byOutcome: { DUPLICATE: 1 } });
    expect(await l4.sql`SELECT 1 FROM projection_rebuild_learners`).toHaveLength(0);
    // a new rebuild of v2 starts from nothing and switches
    expect(await rt.rebuild.start()).toMatchObject({ outcome: "STARTED", status: { fromVersion: 1, toVersion: 2 } });
    expect(await rt.rebuild.run()).toMatchObject({ state: "SWITCHED" });
    expect(await sessionsAt(2, a)).toHaveLength(3);
  });

  it("normal flows are unaffected: the active version and the building one are writable, a store without any rebuild writes every version, and the retire delay is optional (default 0)", async () => {
    // no pointer row and no rebuild: a single-version store writes as before
    const u = randomUUID();
    expect(await recordLearnerHomePreparation(l4.sql, { name: NAME, version: 1 }, u, PREP)).toBe("recorded");
    const rt = runtime();
    const [a] = await learnersInV1(rt, 1);
    await rt.rebuild.start();
    expect(await recordLearnerHomePreparation(l4.sql, { name: NAME, version: 1 }, a, PREP)).toBe("recorded"); // active
    expect(await recordLearnerHomePreparation(l4.sql, { name: NAME, version: 2 }, a, PREP)).toBe("recorded"); // building
    // a version neither active nor being built is refused (v3 has no rebuild)
    await expect(recordLearnerHomePreparation(l4.sql, { name: NAME, version: 3 }, a, PREP)).rejects.toBeInstanceOf(ProjectionVersionNotWritableError);
    await ownerAddsSession(a);
    expect(await rt.consume()).toMatchObject({ acked: 1, byOutcome: { APPLIED: 1, "dual.BUFFERED_WARMING": 1 } });
    expect(await rt.rebuild.run()).toMatchObject({ state: "SWITCHED" });
    // the default extra delay is 0: the retire is immediate and complete
    const defaults = createProjectionRebuild({
      sql: l4.sql,
      projectionName: NAME,
      initialVersion: 1,
      sources: [STUDY_SESSIONS_SOURCE_NAME],
      sourcesAt: () => [],
      compareLearner: async () => "EQUAL",
    });
    expect(await defaults.retire()).toMatchObject({ outcome: "RETIRED" });
    expect(await versionRowCount(1)).toBe(0);
    expect(await sessionsAt(2, a)).toHaveLength(3);
  });
});

describe("W4-T review — a single runner per rebuild", () => {
  it("a second concurrent run returns at once with RUN_IN_PROGRESS (exit 6) and changes nothing; the lock is released at the end and after a crash", async () => {
    const rt = runtime();
    await learnersInV1(rt, 2);
    await rt.rebuild.start();
    const seen: { second: RebuildStatus | null; rowsBefore: number; rowsAfter: number } = { second: null, rowsBefore: 0, rowsAfter: 0 };
    hook = async () => {
      if (seen.second !== null) return;
      seen.rowsBefore = (await learnerRows()).length;
      seen.second = await runtime().rebuild.run({ resumePaused: true, acceptFailures: true });
      seen.rowsAfter = (await learnerRows()).length;
    };
    const done = await rt.rebuild.run();
    hook = undefined;
    expect(seen.second).toMatchObject({ runRefused: "RUN_IN_PROGRESS", state: "SNAPSHOTTING" });
    expect(seen.rowsAfter).toBe(seen.rowsBefore); // the refused run did nothing
    expect(rebuildExitCode(seen.second, false)).toBe(6);
    expect(done).toMatchObject({ state: "SWITCHED" });
    expect(done!.runRefused).toBeUndefined();
    // released at the end: the next run of the (switched) record is not refused
    expect((await rt.rebuild.run())!.runRefused).toBeUndefined();
    expect(await rt.rebuild.retire()).toMatchObject({ outcome: "RETIRED" });

    // released after a crash mid-run
    await rt.rebuild.start();
    hook = () => {
      throw new Error("process crashed");
    };
    await expect(rt.rebuild.run()).rejects.toThrow("process crashed");
    hook = undefined;
    const resumed = await rt.rebuild.run();
    expect(resumed).toMatchObject({ state: "SWITCHED" });
    expect(resumed!.runRefused).toBeUndefined();
  });
});

describe.skipIf(!LIVE)("W4-T review — live PostgreSQL: the switch waits for an in-flight write of the old version", () => {
  async function until(check: () => Promise<boolean>): Promise<void> {
    for (let i = 0; i < 500; i++) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("condition not reached");
  }

  it("a v1 transaction holding the shared version lock makes the switch WAIT; it commits first, and the retire then purges it completely", async () => {
    const rt = runtime();
    const [a] = await learnersInV1(rt, 1);
    await rt.rebuild.start();
    await ownerAddsSession(a);
    let release!: () => void;
    let reached!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const inside = new Promise<void>((r) => (reached = r));
    commitHook = async () => {
      commitHook = undefined;
      reached();
      await gate;
    };
    const consuming = rt.consume();
    await inside; // the v1 apply is past the guard, uncommitted
    const running = rt.rebuild.run();
    // the switch queues behind it on the exclusive version lock
    await until(async () => Number((await l4.sql`SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`)[0].n) > 0);
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
    release();
    expect(await consuming).toMatchObject({ acked: 1 });
    expect(await running).toMatchObject({ state: "SWITCHED" });
    expect(await sessionsAt(1, a)).toHaveLength(3); // committed BEFORE the switch
    expect(await rt.rebuild.retire()).toMatchObject({ outcome: "RETIRED" });
    expect(await versionRowCount(1)).toBe(0);
  });
});

describe("W4-T review — the catch-up and the missing-in-next guard are pinned (T9)", () => {
  it("a learner attached in v_current but with no attached v_next stream PAUSES (ROW_COUNT_MISMATCH, missingInNext) — nothing else would catch it", async () => {
    const rt = runtime();
    const [a, b] = await learnersInV1(rt, 2);
    await rt.rebuild.start();
    // a's v2 stream of one source is lost after its ATTACHED row was recorded
    atSnapshotEnd(b, async () => {
      await l4.sql`DELETE FROM projection_checkpoints WHERE projection_name = ${NAME} AND projection_version = 2 AND source_name = ${STUDY_SESSIONS_SOURCE_NAME} AND source_stream = ${a}`;
      await l4.sql`DELETE FROM learner_home_study_sessions WHERE projection_version = 2 AND user_id = ${a}::uuid`;
    });
    const paused = await rt.rebuild.run();
    hook = undefined;
    expect(paused).toMatchObject({ state: "PAUSED", errorCode: "VALIDATION_FAILED", validation: { passed: false, errorCode: "ROW_COUNT_MISMATCH" } });
    const sessions = paused!.validation!.bySource[STUDY_SESSIONS_SOURCE_NAME];
    expect(sessions.missingInNext).toBe(1);
    expect(sessions.rowsCurrent).toBe(sessions.rowsNext); // the row counts alone are blind to it
    expect(sessions.blockedInNext).toBe(0);
    expect((await readProjectionPointer(l4.sql, NAME, 1)).activeVersion).toBe(1);
  });

  it("a learner first attached in v_current AFTER its source's walk finished is bootstrapped by the validation's catch-up, and the rebuild switches", async () => {
    const rt = runtime();
    await learnersInV1(rt, 2);
    const late = randomUUID();
    await rt.rebuild.start();
    let added = false;
    hook = async (ctx) => {
      if (!added && ctx.source === PLANNER_DAYS_SOURCE_NAME) {
        added = true; // the study-sessions walk is COMPLETE: only the catch-up can still reach this learner for that source
        seedOwner(late);
        await bootstrapActive(rt, late);
      }
    };
    const done = await rt.rebuild.run();
    hook = undefined;
    expect(done).toMatchObject({ state: "SWITCHED", errorCode: null });
    expect((await learnerRows()).find((r) => r.source === STUDY_SESSIONS_SOURCE_NAME && r.userId === late)).toMatchObject({ outcome: "ATTACHED" });
    expect(await checkpointAt(2, late)).toEqual({ state: "LIVE", lastApplied: 2, attached: true });
    expect(done!.sources[STUDY_SESSIONS_SOURCE_NAME]).toMatchObject({ learnersAttached: 3 });
  });
});

describe("W4-T review — the operator CLI (T8, T12)", () => {
  const status = (state: RebuildStatus["state"], errorCode: string | null = null): RebuildStatus =>
    ({ state, errorCode }) as unknown as RebuildStatus;

  it("exit codes: 0 only when nothing is left to do; a signal stop (or any other early return) is 5, never 0", () => {
    expect(rebuildExitCode(null, false)).toBe(0);
    expect(rebuildExitCode(status("SWITCHED"), false)).toBe(0);
    expect(rebuildExitCode(status("CANCELLED"), false)).toBe(0);
    expect(rebuildExitCode(status("RETIRED"), false)).toBe(0);
    expect(rebuildExitCode(status("PAUSED", "VALIDATION_FAILED"), false)).toBe(3);
    expect(rebuildExitCode(status("SNAPSHOTTING", "SOURCE_FAILED"), false)).toBe(4);
    // SIGTERM mid-snapshot / mid-validation: not done
    expect(rebuildExitCode(status("SNAPSHOTTING"), true)).toBe(5);
    expect(rebuildExitCode(status("VALIDATING"), true)).toBe(5);
    // a stop while an old SOURCE_FAILED code is still on the record is a stop, not a source failure
    expect(rebuildExitCode(status("SNAPSHOTTING", "SOURCE_FAILED"), true)).toBe(5);
    // returned before the switch without a stop (superseded): still not done
    expect(rebuildExitCode(status("VALIDATING"), false)).toBe(5);
    // a paused or switched record keeps its meaning even after a signal
    expect(rebuildExitCode(status("PAUSED", "VALIDATION_FAILED"), true)).toBe(3);
    expect(rebuildExitCode(status("SWITCHED"), true)).toBe(0);
  });

  it("the CLI's schema check is read-only and names what is missing (the roster index included)", async () => {
    expect(await missingRebuildSchemaRelations(l4.sql)).toEqual([]);
    await l4.sql`DROP INDEX idx_projection_checkpoints_roster`;
    await l4.sql`DROP TABLE projection_rebuild_learners`;
    expect((await missingRebuildSchemaRelations(l4.sql)).sort()).toEqual(["idx_projection_checkpoints_roster", "projection_rebuild_learners"]);
  });
});
