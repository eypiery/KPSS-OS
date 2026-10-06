/**
 * @fileoverview W4-I — the study.session.changed v1 OrderedProjector (hermetic: embedded PGlite by
 * default). Watermark / gap / idempotence are the apply engine's; these tests prove only the effect.
 */

import { randomUUID } from "node:crypto";
import { createEnrichedEventEnvelope } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PoisonEventError,
  applyOrderedEvent,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";
import { createStudySessionProjector } from "../projection/study-session-projector.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { SOURCE, uniqueProjection } from "./test-support.js";

let db: TestDb;
beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

interface Owner {
  userId: string;
}
interface Overrides {
  eventId?: string;
  sessionId?: string;
  deleted?: boolean;
  correct?: number;
  durationMin?: number | null;
}

function envelopeFor(owner: Owner, sequence: number, o: Overrides = {}): Record<string, unknown> {
  return createEnrichedEventEnvelope({
    eventId: o.eventId ?? randomUUID(),
    type: "study.session.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4i-corr",
    producer: "w4i-test",
    payload: {
      userId: owner.userId,
      deleted: o.deleted ?? false,
      studySessionId: o.sessionId ?? randomUUID(),
      date: "2026-09-07",
      subjectId: "matematik",
      topicId: "problemler",
      questionCount: 10,
      correct: o.correct ?? 6,
      wrong: 3,
      blank: 1,
      durationMin: o.durationMin === undefined ? 25 : o.durationMin,
    },
    aggregateType: "learner_study_sessions",
    aggregateId: owner.userId,
    aggregateVersion: sequence,
    correlationId: "w4i-corr",
    causationId: null,
  }) as unknown as Record<string, unknown>;
}

function streamEvent(owner: Owner, envelope: Record<string, unknown>, over: Partial<OrderedStreamEvent> = {}): OrderedStreamEvent {
  return {
    eventId: String(envelope.eventId),
    sourceName: SOURCE,
    sourceStream: owner.userId,
    userId: owner.userId,
    sequence: Number(envelope.aggregateVersion),
    occurredAt: "2026-09-08T09:00:00.000Z",
    envelope,
    ...over,
  };
}

function newOwner(): Owner {
  return { userId: randomUUID() };
}

async function rows(projection: ProjectionIdentity, userId: string) {
  return db.sql`
    SELECT session_id, correct_count, duration_seconds, completed_at, topic_id, subject_id
    FROM learner_home_study_sessions
    WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid
    ORDER BY session_id
  `;
}

function direct(projection: ProjectionIdentity, event: OrderedStreamEvent): Promise<unknown> {
  const projector = createStudySessionProjector(projection);
  return db.sql.begin((tx) => projector.applyEvent(tx, event));
}

function applyViaEngine(projection: ProjectionIdentity, event: OrderedStreamEvent) {
  return applyOrderedEvent(db.sql, {
    projection,
    bootstrapMode: "FROM_ZERO",
    projector: createStudySessionProjector(projection),
    retry: { maxAttempts: 1 },
    event,
  });
}

describe("study-session projector", () => {
  it("inserts then updates the session row in place", async () => {
    const projection = uniqueProjection();
    const owner = newOwner();
    const sessionId = randomUUID();
    await direct(projection, streamEvent(owner, envelopeFor(owner, 1, { sessionId })));
    let r = await rows(projection, owner.userId);
    expect(r).toHaveLength(1);
    expect(Number(r[0].correct_count)).toBe(6);
    expect(Number(r[0].duration_seconds)).toBe(1500);
    expect(new Date(r[0].completed_at as string).toISOString()).toBe("2026-09-07T00:00:00.000Z");

    await direct(projection, streamEvent(owner, envelopeFor(owner, 2, { sessionId, correct: 9, durationMin: null })));
    r = await rows(projection, owner.userId);
    expect(r).toHaveLength(1);
    expect(Number(r[0].correct_count)).toBe(9);
    expect(r[0].duration_seconds).toBeNull();
  });

  it("a deleted event removes the row; rows of another projection version are untouched", async () => {
    const owner = newOwner();
    const v1 = uniqueProjection(1);
    const v2 = { ...v1, version: 2 };
    const sessionId = randomUUID();
    await direct(v1, streamEvent(owner, envelopeFor(owner, 1, { sessionId })));
    await direct(v2, streamEvent(owner, envelopeFor(owner, 1, { sessionId })));
    await direct(v1, streamEvent(owner, envelopeFor(owner, 2, { sessionId, deleted: true })));
    expect(await rows(v1, owner.userId)).toHaveLength(0);
    expect(await rows(v2, owner.userId)).toHaveLength(1);
  });

  it("rejects invalid envelopes and mismatches as poison, writing nothing", async () => {
    const projection = uniqueProjection();
    const owner = newOwner();
    const good = envelopeFor(owner, 1);
    const cases: Array<[string, OrderedStreamEvent, string]> = [
      ["not an envelope", streamEvent(owner, good, { envelope: { synthetic: true } }), "STUDY_SESSION_INVALID_ENVELOPE"],
      ["wrong type", streamEvent(owner, { ...good, type: "study.session.completed" }), "STUDY_SESSION_INVALID_ENVELOPE"],
      ["bad payload", streamEvent(owner, { ...good, payload: { ...(good.payload as object), correct: -1 } }), "STUDY_SESSION_INVALID_ENVELOPE"],
      ["other owner", streamEvent(owner, good, { userId: randomUUID() }), "STUDY_SESSION_EVENT_MISMATCH"],
      ["null owner", streamEvent(owner, good, { userId: null }), "STUDY_SESSION_EVENT_MISMATCH"],
      ["sequence differs", streamEvent(owner, good, { sequence: 2 }), "STUDY_SESSION_EVENT_MISMATCH"],
      ["genuinely different event id", streamEvent(owner, good, { eventId: randomUUID() }), "STUDY_SESSION_EVENT_MISMATCH"],
      ["aggregateId mismatch", streamEvent(owner, { ...good, aggregateId: randomUUID() }), "STUDY_SESSION_EVENT_MISMATCH"],
      ["payload userId mismatch", streamEvent(owner, { ...good, payload: { ...(good.payload as object), userId: randomUUID() } }), "STUDY_SESSION_EVENT_MISMATCH"],
    ];
    for (const [label, event, code] of cases) {
      const err = await direct(projection, event).then(() => null, (e: unknown) => e);
      expect(err, label).toBeInstanceOf(PoisonEventError);
      expect((err as PoisonEventError).code, label).toBe(code);
    }
    expect(await rows(projection, owner.userId)).toHaveLength(0);
  });

  it("matches event ids case-insensitively in both directions", async () => {
    const projection = uniqueProjection();
    const owner = newOwner();
    const id = randomUUID();
    // envelope uppercase, stream event lowercase (a gap-buffered event rebuilt from a PG uuid)
    await direct(projection, streamEvent(owner, envelopeFor(owner, 1, { eventId: id.toUpperCase() }), { eventId: id.toLowerCase() }));
    // envelope lowercase, stream event uppercase
    await direct(projection, streamEvent(owner, envelopeFor(owner, 2, { eventId: id.toLowerCase() }), { eventId: id.toUpperCase() }));
    expect(await rows(projection, owner.userId)).toHaveLength(2);
  });

  it("rolls the whole transaction back on failure — no partial persistence", async () => {
    const projection = uniqueProjection();
    const owner = newOwner();
    const first = streamEvent(owner, envelopeFor(owner, 1));
    const err = await db.sql
      .begin(async (tx) => {
        await createStudySessionProjector(projection).applyEvent(tx, first);
        throw new Error("boom after the effect");
      })
      .then(() => null, (e: unknown) => e);
    expect((err as Error).message).toBe("boom after the effect");
    expect(await rows(projection, owner.userId)).toHaveLength(0);
  });

  it("through the engine: an uppercase-id event is buffered at a gap, then drained without quarantine", async () => {
    const projection = uniqueProjection();
    const owner = newOwner();
    const upper = randomUUID().toUpperCase();
    const second = streamEvent(owner, envelopeFor(owner, 2, { eventId: upper }));
    const buffered = await applyViaEngine(projection, second);
    expect(buffered.outcome).not.toBe("APPLIED");
    expect(await rows(projection, owner.userId)).toHaveLength(0);

    const applied = await applyViaEngine(projection, streamEvent(owner, envelopeFor(owner, 1)));
    expect(applied.outcome).toBe("APPLIED");
    expect(await rows(projection, owner.userId)).toHaveLength(2);
    const q = await db.sql`SELECT count(*)::int AS n FROM projection_quarantine WHERE projection_name = ${projection.name}`;
    expect(Number(q[0].n)).toBe(0);
  });

  it("deleting a non-existent session succeeds cleanly; deleting one session leaves others intact", async () => {
    const projection = uniqueProjection();
    const owner = newOwner();
    const session1 = randomUUID();
    const session2 = randomUUID();
    const nonExistent = randomUUID();

    await direct(projection, streamEvent(owner, envelopeFor(owner, 1, { sessionId: nonExistent, deleted: true })));
    expect(await rows(projection, owner.userId)).toHaveLength(0);

    await direct(projection, streamEvent(owner, envelopeFor(owner, 2, { sessionId: session1 })));
    await direct(projection, streamEvent(owner, envelopeFor(owner, 3, { sessionId: session2 })));
    expect(await rows(projection, owner.userId)).toHaveLength(2);

    await direct(projection, streamEvent(owner, envelopeFor(owner, 4, { sessionId: session1, deleted: true })));
    const remaining = await rows(projection, owner.userId);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].session_id).toBe(session2);
  });

  it("updates all session columns (counts, subject, topic, date) on conflict", async () => {
    const projection = uniqueProjection();
    const owner = newOwner();
    const sessionId = randomUUID();

    await direct(projection, streamEvent(owner, envelopeFor(owner, 1, { sessionId })));
    let full = await db.sql`
      SELECT session_id, subject_id, topic_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at
      FROM learner_home_study_sessions
      WHERE projection_version = ${projection.version} AND user_id = ${owner.userId}::uuid
    `;
    expect(full).toHaveLength(1);
    expect(full[0].subject_id).toBe("matematik");
    expect(full[0].topic_id).toBe("problemler");
    expect(Number(full[0].correct_count)).toBe(6);
    expect(Number(full[0].wrong_count)).toBe(3);
    expect(Number(full[0].blank_count)).toBe(1);

    const updatedEnv = envelopeFor(owner, 2, { sessionId, correct: 10, durationMin: 45 });
    const payload = updatedEnv.payload as Record<string, unknown>;
    payload.subjectId = "turkce";
    payload.topicId = "paragraf";
    payload.wrong = 0;
    payload.blank = 0;
    payload.date = "2026-09-10";

    await direct(projection, streamEvent(owner, updatedEnv));
    full = await db.sql`
      SELECT session_id, subject_id, topic_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at
      FROM learner_home_study_sessions
      WHERE projection_version = ${projection.version} AND user_id = ${owner.userId}::uuid
    `;
    expect(full).toHaveLength(1);
    expect(full[0].subject_id).toBe("turkce");
    expect(full[0].topic_id).toBe("paragraf");
    expect(Number(full[0].correct_count)).toBe(10);
    expect(Number(full[0].wrong_count)).toBe(0);
    expect(Number(full[0].blank_count)).toBe(0);
    expect(Number(full[0].duration_seconds)).toBe(2700);
    expect(new Date(full[0].completed_at as string).toISOString()).toBe("2026-09-10T00:00:00.000Z");
  });

  it("through the engine: redelivered sequence is recognized as DUPLICATE and does not re-apply", async () => {
    const projection = uniqueProjection();
    const owner = newOwner();
    const sessionId = randomUUID();
    const ev1 = streamEvent(owner, envelopeFor(owner, 1, { sessionId, correct: 5 }));

    const r1 = await applyViaEngine(projection, ev1);
    expect(r1.outcome).toBe("APPLIED");

    const r2 = await applyViaEngine(projection, ev1);
    expect(r2.outcome).toBe("DUPLICATE");
    const r = await rows(projection, owner.userId);
    expect(r).toHaveLength(1);
    expect(Number(r[0].correct_count)).toBe(5);
  });
});
