/**
 * W4-K — the composed Read API runtime end to end, over the real W4-B/W4-I/W4-J code: a `study.session.changed` v1 event
 * on the backbone → consumed into L4 (buffered: the learner is WARMING) → listed as waiting → historically bootstrapped
 * through the three owner clients over HTTP (local stand-in owners) → baseline attached and the buffered tail drained →
 * later events apply live. Also drives the same flow through the continuous runner loop.
 *
 * W4-L — the same runtime binds the Planner day stream beside it: a `planner.day.changed` v1 event is buffered for a WARMING
 * learner, the learner's planner state is bootstrapped from a local Planner stand-in owner over HTTP (the spec §2.2 route,
 * paginated), the buffered day drains and later day events apply live — alongside the study sessions, through the same
 * backbone pass, and unattended through the runner loop with both bootstrap targets.
 */

import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createEnrichedEventEnvelope, validatePlannerDayChangedEvent, type PlannerDayState } from "@kpss/contracts";
import { composeReadApiRuntime, READ_API_CONSUMER_NAME, type ReadApiRuntime } from "../runtime/composition.js";
import { runProjectionLoop } from "../runtime/projection-runner.js";
import { LEARNER_HOME_PROJECTION, STUDY_SESSIONS_SOURCE_NAME } from "../projection/study-session-source.js";
import { PLANNER_DAYS_SOURCE_NAME } from "../projection/planner-days-source.js";
import { PLANNER_SNAPSHOT_PATH } from "../sources/planner-snapshot-client.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../sources/preparation-baseline-client.js";
import { PROGRESS_SNAPSHOT_PATH } from "../sources/progress-snapshot-client.js";
import { json, startTestOwner, type TestOwner } from "./source-test-server.js";
import { createTestBackboneDatabase, createTestL4Database, type TestDb } from "./test-db.js";
import { hasReceipt, publish } from "./test-support.js";

const PREP = "00000000-0000-4000-8000-0000000f0002";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };

let l4: TestDb;
let backbone: TestDb;
let platform: TestOwner;
let progress: TestOwner;
let planner: TestOwner;
/** What the stand-in owners answer, per learner. */
const owners = new Map<string, { eligible: boolean; snapshotSequence: number; sessions: string[]; planner?: { snapshotSequence: number; days: PlannerDayState[] } }>();

function session(id: string) {
  return { studySessionId: id, date: "2026-09-07", subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 10, correct: 7, wrong: 2, blank: 1, durationMin: 25 };
}

function changedEvent(userId: string, sequence: number, sessionId: string): Record<string, unknown> {
  return createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "study.session.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4k-e2e",
    producer: "progress-api",
    payload: { userId, deleted: false, ...session(sessionId) },
    aggregateType: "learner_study_sessions",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4k-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
}

function task(taskId: string, sortOrder: number, status: "bekliyor" | "tamamlandi" = "bekliyor") {
  return { taskId, type: "konu_calisma" as const, status, title: `Görev ${sortOrder + 1} — paragraf`, subjectKey: "turkce", topicKey: null, targetQuestions: 20, carried: false, sortOrder };
}

function plannerDay(userId: string, programDayId: string, date: string, tasks: PlannerDayState["tasks"], closed = false): PlannerDayState {
  return { userId, programDayId, date, dayNumber: Number(date.slice(-2)), phase: "temel", isBuffer: false, isRestDay: false, isExamDay: false, closed, tasks };
}

function plannerEvent(userId: string, sequence: number, day: PlannerDayState): Record<string, unknown> {
  const event = createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "planner.day.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4l-e2e",
    producer: "kpss-planner-api",
    payload: day,
    aggregateType: "learner_planner_days",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4l-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
  expect(validatePlannerDayChangedEvent(event)).toBe(true); // the stand-in producer emits exactly the contract's event
  return event;
}

beforeAll(async () => {
  l4 = await createTestL4Database();
  backbone = await createTestBackboneDatabase();
  platform = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    const known = owners.get(userId);
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) {
      if (known?.eligible) return json(res, 200, { userId, eligible: true });
      // the owner's typed "not eligible" answer (409 CONFLICT), exactly as the Account client's contract expects
      return json(res, 409, { code: "MATERIALIZATION_NOT_ELIGIBLE", category: "CONFLICT", message: "owner message", requestId: "req-1", timestamp: "2026-01-01T00:00:00Z" });
    }
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });
  progress = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    const known = owners.get(userId);
    if (url.pathname !== PROGRESS_SNAPSHOT_PATH || !known) return json(res, 500, {});
    return json(res, 200, { userId, streamSequence: known.snapshotSequence, items: known.sessions.map(session), nextCursor: null });
  });
  // the Planner stand-in: spec §2.2 route, ONE day per page (opaque cursor = the next index), ascending date, W on every page
  planner = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    const known = owners.get(userId)?.planner;
    if (url.pathname !== PLANNER_SNAPSHOT_PATH || !known) return json(res, 500, {});
    const index = Number(url.searchParams.get("cursor")?.replace("opaque-", "") ?? "0");
    const days = [...known.days].sort((a, b) => a.date.localeCompare(b.date));
    const next = index + 1 < days.length ? `opaque-${index + 1}` : null;
    return json(res, 200, { userId, streamSequence: known.snapshotSequence, days: days.slice(index, index + 1), nextCursor: next });
  });
});

afterAll(async () => {
  await Promise.allSettled([platform?.close(), progress?.close(), planner?.close(), l4?.close(), backbone?.close()]);
});

function runtime(): ReadApiRuntime {
  return composeReadApiRuntime({
    l4: l4.sql,
    backbone: backbone.sql,
    platform: { baseUrl: platform.baseUrl, credential: "w4k-test-platform-credential-0001", ...SOURCE_CONFIG },
    progress: { baseUrl: progress.baseUrl, credential: "w4k-test-progress-credential-0001", ...SOURCE_CONFIG },
    planner: { baseUrl: planner.baseUrl, credential: "w4l-test-planner-credential-0001", ...SOURCE_CONFIG },
    batchSize: 50,
  });
}

async function sessionsOf(userId: string): Promise<string[]> {
  const rows = await l4.sql`
    SELECT session_id FROM learner_home_study_sessions
    WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid
    ORDER BY session_id
  `;
  return rows.map((r) => String(r.session_id));
}

async function streamOf(userId: string, sourceName: string = STUDY_SESSIONS_SOURCE_NAME): Promise<{ state: string; lastApplied: number } | null> {
  const rows = await l4.sql`
    SELECT stream_state, last_applied_sequence FROM projection_checkpoints
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND projection_version = ${LEARNER_HOME_PROJECTION.version}
      AND source_name = ${sourceName} AND source_stream = ${userId}
  `;
  return rows[0] ? { state: String(rows[0].stream_state), lastApplied: Number(rows[0].last_applied_sequence) } : null;
}

/** The learner's projected planner state: `date[closed]: taskId=status, …` per day, ascending. */
async function plannerOf(userId: string): Promise<string[]> {
  const days = await l4.sql`
    SELECT program_day_id, to_char(day_date, 'YYYY-MM-DD') AS d, closed FROM learner_home_planner_days
    WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid ORDER BY day_date
  `;
  const out: string[] = [];
  for (const day of days) {
    const tasks = await l4.sql`
      SELECT task_id, status FROM learner_home_planner_tasks
      WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid AND program_day_id = ${String(day.program_day_id)}::uuid
      ORDER BY sort_order, task_id
    `;
    out.push(`${String(day.d)}${day.closed ? "[closed]" : ""}: ${tasks.map((t) => `${String(t.task_id).slice(-2)}=${String(t.status)}`).join(", ")}`);
  }
  return out;
}

afterEach(() => owners.clear());

describe("W4-K composed runtime — event → warming → historical bootstrap → live", () => {
  it("buffers a new learner's first event, bootstraps the baseline over HTTP, drains the tail, then applies live", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [s1, s2, s3, s4] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()].sort();
    owners.set(userId, { eligible: true, snapshotSequence: 2, sessions: [s1, s2] });

    // 1. the first event arrives before any baseline: it is consumed, acked and BUFFERED (WARMING)
    const first = await publish(backbone.sql, changedEvent(userId, 3, s3));
    expect(await rt.projectionStats()).toMatchObject({ backbonePending: expect.any(Number) });
    expect(Number((await rt.projectionStats()).backbonePending)).toBeGreaterThanOrEqual(1);
    const pass1 = await rt.consume();
    expect(pass1.acked).toBeGreaterThanOrEqual(1);
    expect(await hasReceipt(backbone.sql, READ_API_CONSUMER_NAME, first)).toBe(true);
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(await sessionsOf(userId)).toEqual([]);

    // 2. the learner is on the work list of the bootstrap sweep
    expect(await rt.listWarmingLearners(50)).toContain(userId);

    // 3. the historical bootstrap attaches the snapshot @2 and the buffered event 3 drains in order
    const result = await rt.orchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { streamSequence: 2 }, itemCount: 2, streamState: "LIVE" });
    expect(await sessionsOf(userId)).toEqual([s1, s2, s3].sort());
    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 3 });
    expect(await rt.listWarmingLearners(50)).not.toContain(userId);
    // the composed stats observe THIS projection (L4) and THIS consumer's backbone backlog (everything consumed)
    const stats = await rt.projectionStats();
    expect(stats).toMatchObject({ backbonePending: 0, backboneOldestPendingAgeSeconds: null });
    expect(Number(stats.maxAppliedSequence)).toBeGreaterThanOrEqual(3);
    expect((stats.byState as Record<string, number>).LIVE).toBeGreaterThanOrEqual(1);

    // 4. a later event applies live
    await publish(backbone.sql, changedEvent(userId, 4, s4));
    const pass2 = await rt.consume();
    expect(pass2.byOutcome).toMatchObject({ APPLIED: 1 });
    expect(await sessionsOf(userId)).toEqual([s1, s2, s3, s4].sort());
    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 4 });
  });

  it("an ineligible learner stays WARMING with nothing projected", async () => {
    const rt = runtime();
    const userId = randomUUID();
    owners.set(userId, { eligible: false, snapshotSequence: 0, sessions: [] });
    await publish(backbone.sql, changedEvent(userId, 1, randomUUID()));
    await rt.consume();
    expect(await rt.orchestrator.bootstrapLearner({ userId })).toEqual({ status: "skipped_ineligible", userId, reason: "not_eligible" });
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(await sessionsOf(userId)).toEqual([]);
  });

  it("the continuous runner loop does the same work unattended and stops promptly on abort", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [s1, s2] = [randomUUID(), randomUUID()].sort();
    owners.set(userId, { eligible: true, snapshotSequence: 1, sessions: [s1] });
    await publish(backbone.sql, changedEvent(userId, 2, s2));

    const controller = new AbortController();
    let passes = 0;
    const summary = await runProjectionLoop({
      signal: controller.signal,
      consume: async () => {
        const r = await rt.consume();
        passes += 1;
        // stop once the learner is LIVE (the sweep ran after the first, buffering pass)
        if ((await streamOf(userId))?.state === "LIVE" || passes > 20) controller.abort();
        return r;
      },
      bootstrapTargets: rt.bootstrapTargets,
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });

    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 2 });
    expect(await sessionsOf(userId)).toEqual([s1, s2].sort());
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(1);
    expect(passes).toBeLessThanOrEqual(20);
  });
});

describe("W4-L composed runtime — the Planner day stream beside the study sessions", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

  it("buffers a planner day event, bootstraps the learner's planner state (paginated) over HTTP, drains it, then applies days live — next to study sessions", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [d1, d2] = [randomUUID(), randomUUID()];
    const [t1, t2, t3, t4] = [id(0x11), id(0x12), id(0x13), id(0x14)];
    const s1 = randomUUID();
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 0,
      sessions: [],
      planner: { snapshotSequence: 2, days: [plannerDay(userId, d2, "2026-09-08", [task(t3, 0)]), plannerDay(userId, d1, "2026-09-07", [task(t1, 0), task(t2, 1)])] },
    });

    // 1. both sources' first events arrive before any baseline: consumed in ONE pass, acked and BUFFERED (both WARMING)
    await publish(backbone.sql, plannerEvent(userId, 3, plannerDay(userId, d2, "2026-09-08", [task(t3, 0, "tamamlandi"), task(t4, 1)])));
    await publish(backbone.sql, changedEvent(userId, 1, s1));
    const pass1 = await rt.consume();
    expect(pass1.byOutcome).toMatchObject({ BUFFERED_WARMING: 2 });
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(await plannerOf(userId)).toEqual([]);

    // 2. the learner waits on BOTH sources' work lists, each listed by its own source
    expect(await rt.listWarmingLearners(50, [], PLANNER_DAYS_SOURCE_NAME)).toContain(userId);
    expect(await rt.listWarmingLearners(50)).toContain(userId);
    expect(rt.bootstrapTargets.map((t) => t.source)).toEqual([STUDY_SESSIONS_SOURCE_NAME, PLANNER_DAYS_SOURCE_NAME]);

    // 3. the planner bootstrap attaches the two-page snapshot @2 and the buffered day event 3 drains in order
    const result = await rt.plannerOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 2 }, itemCount: 2, streamState: "LIVE" });
    expect(planner.requests.filter((r) => r.query.get("userId") === userId).map((r) => r.query.get("cursor"))).toEqual([null, "opaque-1"]);
    expect(await plannerOf(userId)).toEqual(["2026-09-07: 11=bekliyor, 12=bekliyor", "2026-09-08: 13=tamamlandi, 14=bekliyor"]);
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 3 });
    expect(await rt.listWarmingLearners(50, [], PLANNER_DAYS_SOURCE_NAME)).not.toContain(userId);
    // the study-session stream is independent: still WARMING until its own bootstrap
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(await rt.orchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", watermark: { streamSequence: 0 }, streamState: "LIVE" });
    expect(await sessionsOf(userId)).toEqual([s1]);

    // 4. a later day event applies live: day 1 is sealed and its second task removed (the day's task set is REPLACED)
    await publish(backbone.sql, plannerEvent(userId, 4, plannerDay(userId, d1, "2026-09-07", [task(t1, 0, "tamamlandi")], true)));
    const pass2 = await rt.consume();
    expect(pass2.byOutcome).toMatchObject({ APPLIED: 1 });
    expect(await plannerOf(userId)).toEqual(["2026-09-07[closed]: 11=tamamlandi", "2026-09-08: 13=tamamlandi, 14=bekliyor"]);
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 4 });

    // 5. stats are reported per source (low-cardinality source names, no identifiers) and the backlog is drained
    const stats = await rt.projectionStats();
    const bySource = stats.bySource as Record<string, Record<string, unknown>>;
    expect(Object.keys(bySource).sort()).toEqual([PLANNER_DAYS_SOURCE_NAME, STUDY_SESSIONS_SOURCE_NAME].sort());
    expect(bySource[PLANNER_DAYS_SOURCE_NAME]).toMatchObject({ backbonePending: 0 });
    expect(Number(bySource[PLANNER_DAYS_SOURCE_NAME].maxAppliedSequence)).toBeGreaterThanOrEqual(4);
    expect(stats).toMatchObject({ backbonePending: 0 });
    expect(JSON.stringify(stats)).not.toContain(userId);
  });

  it("the continuous runner loop bootstraps BOTH sources of a learner unattended and stops promptly on abort", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const d1 = randomUUID();
    const [s1, s2] = [randomUUID(), randomUUID()].sort();
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 1,
      sessions: [s1],
      planner: { snapshotSequence: 0, days: [] }, // no program yet: an empty, valid snapshot
    });
    await publish(backbone.sql, changedEvent(userId, 2, s2));
    await publish(backbone.sql, plannerEvent(userId, 1, plannerDay(userId, d1, "2026-09-07", [task(id(0x21), 0)])));

    const controller = new AbortController();
    let passes = 0;
    const live = async () => (await streamOf(userId))?.state === "LIVE" && (await streamOf(userId, PLANNER_DAYS_SOURCE_NAME))?.state === "LIVE";
    const summary = await runProjectionLoop({
      signal: controller.signal,
      consume: async () => {
        const r = await rt.consume();
        passes += 1;
        if ((await live()) || passes > 20) controller.abort();
        return r;
      },
      bootstrapTargets: rt.bootstrapTargets,
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });

    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 2 });
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 1 });
    expect(await sessionsOf(userId)).toEqual([s1, s2].sort());
    expect(await plannerOf(userId)).toEqual(["2026-09-07: 21=bekliyor"]);
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(2);
    expect(passes).toBeLessThanOrEqual(20);
  });

  it("a learner the Account owner states ineligible stays WARMING on the planner source too, with nothing projected", async () => {
    const rt = runtime();
    const userId = randomUUID();
    owners.set(userId, { eligible: false, snapshotSequence: 0, sessions: [], planner: { snapshotSequence: 0, days: [] } });
    await publish(backbone.sql, plannerEvent(userId, 1, plannerDay(userId, randomUUID(), "2026-09-07", [])));
    await rt.consume();
    expect(await rt.plannerOrchestrator.bootstrapLearner({ userId })).toEqual({ status: "skipped_ineligible", userId, reason: "not_eligible" });
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await plannerOf(userId)).toEqual([]);
  });
});
