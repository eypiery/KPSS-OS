/**
 * @fileoverview W4-I — replace-at-watermark snapshot attachment for LearnerHome study sessions
 * (hermetic: embedded PGlite by default). The watermark lives ONLY in projection_checkpoints.
 */

import { randomUUID } from "node:crypto";
import { createEnrichedEventEnvelope, type StudySessionSnapshotItem } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InvalidProjectionInputError,
  SnapshotRegressionError,
  applyOrderedEvent,
  fenceAndPurgeUser,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";
import { createStudySessionProjector } from "../projection/study-session-projector.js";
import { attachStudySessionSnapshot } from "../projection/study-session-snapshot.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { SOURCE, uniqueProjection } from "./test-support.js";

let db: TestDb;
beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

const retry = { maxAttempts: 1 };

function item(over: Partial<StudySessionSnapshotItem> = {}): StudySessionSnapshotItem {
  return {
    studySessionId: randomUUID(),
    date: "2026-09-07",
    subjectId: "matematik",
    topicId: "problemler",
    questionCount: 10,
    correct: 6,
    wrong: 3,
    blank: 1,
    durationMin: 25,
    ...over,
  };
}

function attach(
  projection: ProjectionIdentity,
  userId: string,
  watermark: number,
  items: StudySessionSnapshotItem[],
  hooks?: { beforeCommit?: () => Promise<void> },
) {
  return attachStudySessionSnapshot(db.sql, {
    projection,
    sourceName: SOURCE,
    userId,
    bootstrapMode: "SNAPSHOT_REQUIRED",
    watermark,
    items,
    retry,
    hooks,
  });
}

function eventFor(userId: string, sequence: number, o: { sessionId: string; correct?: number; deleted?: boolean }): OrderedStreamEvent {
  const envelope = createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "study.session.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4i-corr",
    producer: "w4i-test",
    payload: {
      userId,
      deleted: o.deleted ?? false,
      studySessionId: o.sessionId,
      date: "2026-09-07",
      subjectId: "matematik",
      topicId: "problemler",
      questionCount: 10,
      correct: o.correct ?? 7,
      wrong: 2,
      blank: 1,
      durationMin: 10,
    },
    aggregateType: "learner_study_sessions",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4i-corr",
    causationId: null,
  }) as unknown as Record<string, unknown>;
  return {
    eventId: String(envelope.eventId),
    sourceName: SOURCE,
    sourceStream: userId,
    userId,
    sequence,
    occurredAt: "2026-09-08T09:00:00.000Z",
    envelope,
  };
}

function offer(projection: ProjectionIdentity, event: OrderedStreamEvent) {
  return applyOrderedEvent(db.sql, {
    projection,
    bootstrapMode: "SNAPSHOT_REQUIRED",
    projector: createStudySessionProjector(projection),
    retry,
    event,
  });
}

async function sessions(projection: ProjectionIdentity, userId: string) {
  const rows = await db.sql`
    SELECT session_id, correct_count, duration_seconds, completed_at
    FROM learner_home_study_sessions
    WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid
    ORDER BY session_id
  `;
  return rows.map((r) => ({
    id: String(r.session_id),
    correct: Number(r.correct_count),
    duration: r.duration_seconds === null ? null : Number(r.duration_seconds),
    completedAt: new Date(r.completed_at as string).toISOString(),
  }));
}

async function checkpoint(projection: ProjectionIdentity, userId: string) {
  const [r] = await db.sql`
    SELECT last_applied_sequence, baseline_attached
    FROM projection_checkpoints
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${SOURCE} AND source_stream = ${userId}
  `;
  return r ? { last: Number(r.last_applied_sequence), attached: Boolean(r.baseline_attached) } : null;
}

describe("study-session snapshot attachment", () => {
  it("replaces the user's rows at W, maps fields, and moves only that user and version", async () => {
    const projection = uniqueProjection(1);
    const v2 = { ...projection, version: 2 };
    const userId = randomUUID();
    const other = randomUUID();
    const stale = item();
    const keep = item({ correct: 4 });
    await attach(projection, userId, 1, [stale]);
    await attach(v2, userId, 1, [keep]);
    await attach(projection, other, 1, [keep]);

    const fresh = item({ correct: 9, durationMin: null, date: "2026-09-01" });
    const outcome = await attach(projection, userId, 5, [fresh]);
    expect(outcome).toMatchObject({ outcome: "ATTACHED", watermark: 5, appliedThrough: 5 });

    expect(await sessions(projection, userId)).toEqual([
      { id: fresh.studySessionId, correct: 9, duration: null, completedAt: "2026-09-01T00:00:00.000Z" },
    ]);
    expect(await sessions(v2, userId)).toHaveLength(1);
    expect(await sessions(projection, other)).toHaveLength(1);
    expect(await checkpoint(projection, userId)).toEqual({ last: 5, attached: true });
  });

  it("maps durationMin to seconds", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await attach(projection, userId, 2, [item({ durationMin: 25 })]);
    expect((await sessions(projection, userId))[0].duration).toBe(1500);
  });

  it("an empty snapshot clears existing rows and still attaches the watermark", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await attach(projection, userId, 1, [item(), item()]);
    expect(await sessions(projection, userId)).toHaveLength(2);

    await attach(projection, userId, 3, []);
    expect(await sessions(projection, userId)).toHaveLength(0);
    expect(await checkpoint(projection, userId)).toEqual({ last: 3, attached: true });
  });

  it("an empty snapshot for a brand-new learner attaches the baseline", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await attach(projection, userId, 0, []);
    expect(await checkpoint(projection, userId)).toEqual({ last: 0, attached: true });
  });

  it("rolls back rows AND checkpoint when the batch fails mid-insert (DB-side failure)", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const old = item({ correct: 2 });
    await attach(projection, userId, 2, [old]);
    const before = await sessions(projection, userId);

    // valid per the contract guard, but a duplicate primary key: Postgres rejects the second INSERT
    // AFTER the DELETE and the first INSERT have already run inside the transaction
    const dup = randomUUID();
    let error: unknown;
    await attach(projection, userId, 9, [item({ studySessionId: dup }), item({ studySessionId: dup })]).catch((e: unknown) => {
      error = e;
    });
    expect(error).toBeDefined();
    expect(error).not.toBeInstanceOf(InvalidProjectionInputError);

    expect(await sessions(projection, userId)).toEqual(before);
    expect(before.map((s) => s.id)).toEqual([old.studySessionId]);
    expect(await checkpoint(projection, userId)).toEqual({ last: 2, attached: true });
  });

  it("rolls back rows AND checkpoint when the commit hook throws after everything was written", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const old = item();
    await attach(projection, userId, 2, [old]);

    await expect(
      attach(projection, userId, 8, [item(), item()], {
        beforeCommit: async () => {
          throw new Error("boom before commit");
        },
      }),
    ).rejects.toThrow("boom before commit");

    expect((await sessions(projection, userId)).map((s) => s.id)).toEqual([old.studySessionId]);
    expect(await checkpoint(projection, userId)).toEqual({ last: 2, attached: true });
  });

  it("rejects invalid items before touching the database", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await expect(attach(projection, userId, 1, [item({ correct: -1 })])).rejects.toBeInstanceOf(InvalidProjectionInputError);
    await expect(attach(projection, userId, 1, null as unknown as StudySessionSnapshotItem[])).rejects.toBeInstanceOf(
      InvalidProjectionInputError,
    );
    await expect(attach(projection, "not-a-uuid", 1, [])).rejects.toBeInstanceOf(InvalidProjectionInputError);
    expect(await checkpoint(projection, userId)).toBeNull();
  });

  it("refuses to regress below an already-applied watermark", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const s = item();
    await attach(projection, userId, 6, [s]);
    await expect(attach(projection, userId, 4, [])).rejects.toBeInstanceOf(SnapshotRegressionError);
    expect((await sessions(projection, userId)).map((r) => r.id)).toEqual([s.studySessionId]);
  });

  it("events <= W are skipped as duplicates; events > W project on top of the snapshot", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const snap = item({ correct: 5 });
    await attach(projection, userId, 3, [snap]);

    const old = await offer(projection, eventFor(userId, 3, { sessionId: snap.studySessionId, correct: 99 }));
    expect(old.outcome).toBe("DUPLICATE");
    expect((await sessions(projection, userId))[0].correct).toBe(5);

    const next = await offer(projection, eventFor(userId, 4, { sessionId: snap.studySessionId, correct: 8 }));
    expect(next.outcome).toBe("APPLIED");
    const added = randomUUID();
    await offer(projection, eventFor(userId, 5, { sessionId: added }));

    const rows = await sessions(projection, userId);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === snap.studySessionId)?.correct).toBe(8);
    expect((await checkpoint(projection, userId))?.last).toBe(5);
  });

  it("a buffered tail above W is drained by the attach and below-W events are discarded", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const snap = item({ correct: 1 });
    const buffered = await offer(projection, eventFor(userId, 3, { sessionId: snap.studySessionId, correct: 50 }));
    expect(buffered.outcome).not.toBe("APPLIED");
    await offer(projection, eventFor(userId, 2, { sessionId: snap.studySessionId, correct: 60 }));

    const out = await attach(projection, userId, 2, [snap]);
    expect(out).toMatchObject({ outcome: "ATTACHED", watermark: 2, appliedThrough: 3 });
    expect((await sessions(projection, userId))[0].correct).toBe(50);
  });

  it("a locally fenced user returns FENCED and writes no sessions or checkpoint", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await fenceAndPurgeUser(db.sql, userId);

    const outcome = await attach(projection, userId, 1, [item()]);
    expect(outcome).toEqual({ outcome: "FENCED" });
    expect(await sessions(projection, userId)).toHaveLength(0);
    expect(await checkpoint(projection, userId)).toBeNull();
  });

  it("re-attaching at the same watermark is idempotent and replaces rows", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const item1 = item({ correct: 3 });
    const item2 = item({ correct: 9 });
    await attach(projection, userId, 4, [item1]);
    expect((await sessions(projection, userId))[0].correct).toBe(3);

    const outcome = await attach(projection, userId, 4, [item2]);
    expect(outcome).toMatchObject({ outcome: "ATTACHED", watermark: 4, appliedThrough: 4 });
    const rows = await sessions(projection, userId);
    expect(rows).toHaveLength(1);
    expect(rows[0].correct).toBe(9);
    expect(await checkpoint(projection, userId)).toEqual({ last: 4, attached: true });
  });
});
