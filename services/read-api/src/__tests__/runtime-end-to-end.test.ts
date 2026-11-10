/**
 * W4-K — the composed Read API runtime end to end, over the real W4-B/W4-I/W4-J code: a `study.session.changed` v1 event
 * on the backbone → consumed into L4 (buffered: the learner is WARMING) → listed as waiting → historically bootstrapped
 * through the three owner clients over HTTP (local stand-in owners) → baseline attached and the buffered tail drained →
 * later events apply live. Also drives the same flow through the continuous runner loop.
 */

import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createEnrichedEventEnvelope } from "@kpss/contracts";
import { composeReadApiRuntime, READ_API_CONSUMER_NAME, type ReadApiRuntime } from "../runtime/composition.js";
import { runProjectionLoop } from "../runtime/projection-runner.js";
import { LEARNER_HOME_PROJECTION, STUDY_SESSIONS_SOURCE_NAME } from "../projection/study-session-source.js";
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
/** What the stand-in owners answer, per learner. */
const owners = new Map<string, { eligible: boolean; snapshotSequence: number; sessions: string[] }>();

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
});

afterAll(async () => {
  await Promise.allSettled([platform?.close(), progress?.close(), l4?.close(), backbone?.close()]);
});

function runtime(): ReadApiRuntime {
  return composeReadApiRuntime({
    l4: l4.sql,
    backbone: backbone.sql,
    platform: { baseUrl: platform.baseUrl, credential: "w4k-test-platform-credential-0001", ...SOURCE_CONFIG },
    progress: { baseUrl: progress.baseUrl, credential: "w4k-test-progress-credential-0001", ...SOURCE_CONFIG },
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

async function streamOf(userId: string): Promise<{ state: string; lastApplied: number } | null> {
  const rows = await l4.sql`
    SELECT stream_state, last_applied_sequence FROM projection_checkpoints
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND projection_version = ${LEARNER_HOME_PROJECTION.version}
      AND source_name = ${STUDY_SESSIONS_SOURCE_NAME} AND source_stream = ${userId}
  `;
  return rows[0] ? { state: String(rows[0].stream_state), lastApplied: Number(rows[0].last_applied_sequence) } : null;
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
      listWarmingLearners: rt.listWarmingLearners,
      bootstrapLearner: (u) => rt.orchestrator.bootstrapLearner({ userId: u }),
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });

    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 2 });
    expect(await sessionsOf(userId)).toEqual([s1, s2].sort());
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(1);
    expect(passes).toBeLessThanOrEqual(20);
  });
});
