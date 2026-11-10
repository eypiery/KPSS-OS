/**
 * @fileoverview W4-L — the `planner.day.changed` v1 OrderedProjector and the planner replace-at-watermark snapshot attach,
 * against the real L4 schema (hermetic: embedded PGlite by default). Watermark / gap / idempotence are the apply engine's;
 * these tests prove the effect (a day's COMPLETE state replaces that day), the poison rules and the attach semantics.
 */

import { randomUUID } from "node:crypto";
import { createEnrichedEventEnvelope, type PlannerDayState, type PlannerTaskState } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InvalidProjectionInputError,
  PoisonEventError,
  applyOrderedEvent,
  fenceAndPurgeUser,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";
import { createPlannerDayProjector } from "../projection/planner-day-projector.js";
import { attachPlannerDaySnapshot } from "../projection/planner-day-snapshot.js";
import { PLANNER_DAYS_SOURCE_NAME } from "../projection/planner-days-source.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { uniqueProjection } from "./test-support.js";

let db: TestDb;
beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

function task(n: number, over: Partial<PlannerTaskState> = {}): PlannerTaskState {
  return { taskId: hex(n), type: "soru_cozumu", status: "bekliyor", title: `Görev ${n} 📘`, subjectKey: "matematik", topicKey: "problemler", targetQuestions: 30, carried: false, sortOrder: n, ...over };
}

function day(userId: string, programDayId: string, date: string, tasks: PlannerTaskState[], over: Partial<PlannerDayState> = {}): PlannerDayState {
  return { userId, programDayId, date, dayNumber: 3, phase: "gelisim", isBuffer: false, isRestDay: false, isExamDay: false, closed: false, tasks, ...over };
}

function envelopeFor(userId: string, sequence: number, payload: PlannerDayState, eventId: string = randomUUID()): Record<string, unknown> {
  return createEnrichedEventEnvelope({
    eventId,
    type: "planner.day.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4l-test",
    producer: "kpss-planner-api",
    payload,
    aggregateType: "learner_planner_days",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4l-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
}

function streamEvent(userId: string, envelope: Record<string, unknown>, over: Partial<OrderedStreamEvent> = {}): OrderedStreamEvent {
  return {
    eventId: String(envelope.eventId),
    sourceName: PLANNER_DAYS_SOURCE_NAME,
    sourceStream: userId,
    userId,
    sequence: Number(envelope.aggregateVersion),
    occurredAt: "2026-09-08T09:00:00.000Z",
    envelope,
    ...over,
  };
}

/** `date[flags]: task=status/sort, …` per day (ascending), the learner's projected planner state at `projection`. */
async function state(projection: ProjectionIdentity, userId: string): Promise<string[]> {
  const days = await db.sql`
    SELECT program_day_id, to_char(day_date, 'YYYY-MM-DD') AS d, day_number, phase, is_buffer, is_rest_day, is_exam_day, closed
    FROM learner_home_planner_days WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid ORDER BY day_date
  `;
  const out: string[] = [];
  for (const d of days) {
    const tasks = await db.sql`
      SELECT task_id, task_type, status, title, subject_key, topic_key, target_questions, carried, sort_order
      FROM learner_home_planner_tasks
      WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid AND program_day_id = ${String(d.program_day_id)}::uuid
      ORDER BY sort_order, task_id
    `;
    const flags = [d.closed ? "closed" : "", d.is_rest_day ? "rest" : "", d.is_buffer ? "buffer" : "", d.is_exam_day ? "exam" : ""].filter(Boolean).join(",");
    const list = tasks.map((t) => `${String(t.task_id).slice(-2)}=${String(t.status)}/${Number(t.sort_order)}${t.carried ? "+c" : ""}`).join(", ");
    out.push(`${String(d.d)}#${Number(d.day_number)}:${String(d.phase)}[${flags}]: ${list}`);
  }
  return out;
}

function direct(projection: ProjectionIdentity, event: OrderedStreamEvent): Promise<unknown> {
  return db.sql.begin((tx) => createPlannerDayProjector(projection).applyEvent(tx, event));
}

describe("planner-day projector", () => {
  it("writes the day and all of its tasks, mapping every field of the closed day / task state", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const d = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, day(userId, d, "2026-09-07", [task(1), task(2, { carried: true, targetQuestions: null, subjectKey: null, topicKey: null })]))));
    expect(await state(projection, userId)).toEqual(["2026-09-07#3:gelisim[]: 01=bekliyor/1, 02=bekliyor/2+c"]);
    const [t2] = await db.sql`SELECT title, subject_key, topic_key, target_questions, task_type FROM learner_home_planner_tasks WHERE projection_version = ${projection.version} AND task_id = ${hex(2)}::uuid AND user_id = ${userId}::uuid`;
    expect(t2).toMatchObject({ title: "Görev 2 📘", subject_key: null, topic_key: null, target_questions: null, task_type: "soru_cozumu" });
  });

  it("a later event for the same day REPLACES it: flags change, a dropped task disappears, a new one appears", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const d = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, day(userId, d, "2026-09-07", [task(1), task(2)]))));
    await direct(projection, streamEvent(userId, envelopeFor(userId, 2, day(userId, d, "2026-09-07", [task(2, { status: "tamamlandi" }), task(3, { sortOrder: -5 })], { closed: true, isRestDay: true, phase: "taper" }))));
    expect(await state(projection, userId)).toEqual(["2026-09-07#3:taper[closed,rest]: 03=bekliyor/-5, 02=tamamlandi/2"]);
    // an event with no tasks empties the day but keeps it
    await direct(projection, streamEvent(userId, envelopeFor(userId, 3, day(userId, d, "2026-09-07", []))));
    expect(await state(projection, userId)).toEqual(["2026-09-07#3:gelisim[]: "]);
  });

  it("days are independent; a task id that moves to another day is re-homed; other versions and learners are untouched", async () => {
    const v1 = uniqueProjection(1);
    const v2 = { ...v1, version: 2 };
    const userId = randomUUID();
    const other = randomUUID();
    const [d1, d2] = [randomUUID(), randomUUID()];
    await direct(v1, streamEvent(userId, envelopeFor(userId, 1, day(userId, d1, "2026-09-07", [task(1), task(2)]))));
    await direct(v2, streamEvent(userId, envelopeFor(userId, 1, day(userId, d1, "2026-09-07", [task(1)]))));
    await direct(v1, streamEvent(other, envelopeFor(other, 1, day(other, randomUUID(), "2026-09-07", [task(1)]))));
    // carry-over: task 2 now lives on day 2 (the producer's next event for day 1 may arrive after this one)
    await direct(v1, streamEvent(userId, envelopeFor(userId, 2, day(userId, d2, "2026-09-08", [task(2, { status: "devredildi" })]))));
    expect(await state(v1, userId)).toEqual(["2026-09-07#3:gelisim[]: 01=bekliyor/1", "2026-09-08#3:gelisim[]: 02=devredildi/2"]);
    expect(await state(v2, userId)).toEqual(["2026-09-07#3:gelisim[]: 01=bekliyor/1"]);
    expect(await state(v1, other)).toEqual(["2026-09-07#3:gelisim[]: 01=bekliyor/1"]);
  });

  it("rejects invalid envelopes, mismatches and duplicate task ids as poison, writing nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const good = envelopeFor(userId, 1, day(userId, randomUUID(), "2026-09-07", [task(1)]));
    const payload = good.payload as PlannerDayState;
    const cases: Array<[string, OrderedStreamEvent, string]> = [
      ["not an envelope", streamEvent(userId, good, { envelope: { synthetic: true } }), "PLANNER_DAY_INVALID_ENVELOPE"],
      ["wrong type", streamEvent(userId, { ...good, type: "study.session.changed" }), "PLANNER_DAY_INVALID_ENVELOPE"],
      ["wrong aggregate type", streamEvent(userId, { ...good, aggregateType: "learner_study_sessions" }), "PLANNER_DAY_INVALID_ENVELOPE"],
      ["undeclared day field (closed object)", streamEvent(userId, { ...good, payload: { ...payload, note: "x" } }), "PLANNER_DAY_INVALID_ENVELOPE"],
      ["undeclared task field", streamEvent(userId, { ...good, payload: { ...payload, tasks: [{ ...payload.tasks[0], note: "x" }] } }), "PLANNER_DAY_INVALID_ENVELOPE"],
      ["day number out of range", streamEvent(userId, { ...good, payload: { ...payload, dayNumber: 83 } }), "PLANNER_DAY_INVALID_ENVELOPE"],
      ["other owner", streamEvent(userId, good, { userId: randomUUID() }), "PLANNER_DAY_EVENT_MISMATCH"],
      ["null owner", streamEvent(userId, good, { userId: null }), "PLANNER_DAY_EVENT_MISMATCH"],
      ["sequence differs", streamEvent(userId, good, { sequence: 2 }), "PLANNER_DAY_EVENT_MISMATCH"],
      ["different event id", streamEvent(userId, good, { eventId: randomUUID() }), "PLANNER_DAY_EVENT_MISMATCH"],
      ["aggregateId mismatch", streamEvent(userId, { ...good, aggregateId: randomUUID() }), "PLANNER_DAY_EVENT_MISMATCH"],
      ["payload userId mismatch", streamEvent(userId, { ...good, payload: { ...payload, userId: randomUUID() } }), "PLANNER_DAY_EVENT_MISMATCH"],
      ["duplicate task id", streamEvent(userId, { ...good, payload: { ...payload, tasks: [task(1), task(1, { sortOrder: 9 })] } }), "PLANNER_DAY_DUPLICATE_TASK"],
    ];
    for (const [label, event, code] of cases) {
      const err = await direct(projection, event).then(() => null, (e: unknown) => e);
      expect(err, label).toBeInstanceOf(PoisonEventError);
      expect((err as PoisonEventError).code, label).toBe(code);
    }
    expect(await state(projection, userId)).toEqual([]);
  });

  it("matches ids case-insensitively and stores them canonical lower-case", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const eventId = randomUUID();
    const upperDay = day(userId.toUpperCase(), randomUUID().toUpperCase(), "2026-09-07", [task(10, { taskId: hex(10).toUpperCase() })]);
    await direct(projection, streamEvent(userId, envelopeFor(userId.toUpperCase(), 1, upperDay, eventId.toUpperCase()), { eventId: eventId.toLowerCase() }));
    expect(await state(projection, userId)).toEqual(["2026-09-07#3:gelisim[]: 0a=bekliyor/10"]);
  });

  it("through the engine: SNAPSHOT_REQUIRED buffers while WARMING, quarantines a poison day, and a rollback persists nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const buffered = await applyOrderedEvent(db.sql, {
      projection,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      projector: createPlannerDayProjector(projection),
      retry: { maxAttempts: 1 },
      event: streamEvent(userId, envelopeFor(userId, 1, day(userId, randomUUID(), "2026-09-07", [task(1)]))),
    });
    expect(buffered).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await state(projection, userId)).toEqual([]);

    const live = uniqueProjection();
    const bad = envelopeFor(userId, 1, day(userId, randomUUID(), "2026-09-07", [task(1), task(1)]));
    const quarantined = await applyOrderedEvent(db.sql, { projection: live, bootstrapMode: "FROM_ZERO", projector: createPlannerDayProjector(live), retry: { maxAttempts: 1 }, event: streamEvent(userId, bad) });
    expect(quarantined).toMatchObject({ outcome: "QUARANTINED", errorCode: "PLANNER_DAY_DUPLICATE_TASK" });

    const err = await db.sql
      .begin(async (tx) => {
        await createPlannerDayProjector(projection).applyEvent(tx, streamEvent(userId, envelopeFor(userId, 1, day(userId, randomUUID(), "2026-09-07", [task(1)]))));
        throw new Error("boom after the effect");
      })
      .then(() => null, (e: unknown) => e);
    expect((err as Error).message).toBe("boom after the effect");
    expect(await state(projection, userId)).toEqual([]);
  });
});

describe("planner snapshot attach (replace at watermark)", () => {
  const base = (projection: ProjectionIdentity, userId: string, watermark: number, days: PlannerDayState[]) => ({
    projection,
    sourceName: PLANNER_DAYS_SOURCE_NAME,
    userId,
    bootstrapMode: "SNAPSHOT_REQUIRED" as const,
    watermark,
    days,
    retry: { maxAttempts: 1 },
  });

  it("replaces the learner's whole planner state at W and drains the buffered tail above W; events <= W become duplicates", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const [d1, d2, stale] = [randomUUID(), randomUUID(), randomUUID()];
    const projector = createPlannerDayProjector(projection);
    const apply = (sequence: number, payload: PlannerDayState) =>
      applyOrderedEvent(db.sql, { projection, bootstrapMode: "SNAPSHOT_REQUIRED", projector, retry: { maxAttempts: 1 }, event: streamEvent(userId, envelopeFor(userId, sequence, payload)) });
    // a row of an older life of this learner at this version is replaced by the snapshot, not merged
    await db.sql.begin((tx) => projector.applyEvent(tx, streamEvent(userId, envelopeFor(userId, 1, day(userId, stale, "2026-01-01", [task(99)])))));
    expect(await apply(2, day(userId, d1, "2026-09-07", [task(1, { status: "tamamlandi" })]))).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await apply(4, day(userId, d2, "2026-09-08", [task(3), task(4)]))).toMatchObject({ outcome: "BUFFERED_WARMING" });

    const outcome = await attachPlannerDaySnapshot(db.sql, base(projection, userId, 3, [day(userId, d1, "2026-09-07", [task(1), task(2)]), day(userId, d2, "2026-09-08", [task(3)])]));
    expect(outcome).toMatchObject({ outcome: "ATTACHED", watermark: 3, appliedThrough: 4, drained: 1, streamState: "LIVE" });
    // event 2 (<= W) was covered by the snapshot; event 4 drained on top of it
    expect(await state(projection, userId)).toEqual(["2026-09-07#3:gelisim[]: 01=bekliyor/1, 02=bekliyor/2", "2026-09-08#3:gelisim[]: 03=bekliyor/3, 04=bekliyor/4"]);
    expect(await apply(3, day(userId, d1, "2026-09-07", []))).toMatchObject({ outcome: "DUPLICATE" });
  });

  it("an empty snapshot is a valid baseline (no program): it clears the learner's rows and goes LIVE", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, day(userId, randomUUID(), "2026-09-07", [task(1)]))));
    expect(await attachPlannerDaySnapshot(db.sql, base(projection, userId, 0, []))).toMatchObject({ outcome: "ATTACHED", streamState: "LIVE" });
    expect(await state(projection, userId)).toEqual([]);
  });

  it("refuses an invalid snapshot before any write: foreign learner, invalid day, duplicate day / date / task, non-UUID learner", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const d = randomUUID();
    const bad: Array<[string, PlannerDayState[]]> = [
      ["foreign learner", [day(randomUUID(), d, "2026-09-07", [])]],
      ["invalid day", [{ ...day(userId, d, "2026-09-07", []), dayNumber: 0 }]],
      ["undeclared field", [{ ...day(userId, d, "2026-09-07", []), note: "x" } as unknown as PlannerDayState]],
      ["duplicate program day", [day(userId, d, "2026-09-07", []), day(userId, d, "2026-09-08", [])]],
      ["duplicate date", [day(userId, d, "2026-09-07", []), day(userId, randomUUID(), "2026-09-07", [])]],
      ["duplicate task within a day", [day(userId, d, "2026-09-07", [task(1), task(1)])]],
      ["same task on two days", [day(userId, d, "2026-09-07", [task(1)]), day(userId, randomUUID(), "2026-09-08", [task(1)])]],
    ];
    for (const [label, days] of bad) {
      await expect(attachPlannerDaySnapshot(db.sql, base(projection, userId, 1, days)), label).rejects.toBeInstanceOf(InvalidProjectionInputError);
    }
    await expect(attachPlannerDaySnapshot(db.sql, base(projection, "nope", 1, []))).rejects.toBeInstanceOf(InvalidProjectionInputError);
    const cp = await db.sql`SELECT count(*)::int AS n FROM projection_checkpoints WHERE projection_name = ${projection.name}`;
    expect(Number(cp[0].n)).toBe(0);
  });

  it("is all-or-nothing: a failure just before COMMIT leaves neither rows nor a checkpoint", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const err = await attachPlannerDaySnapshot(db.sql, {
      ...base(projection, userId, 2, [day(userId, randomUUID(), "2026-09-07", [task(1)])]),
      hooks: {
        beforeCommit: () => {
          throw new Error("crash before commit");
        },
      },
    }).then(() => null, (e: unknown) => e);
    expect((err as Error).message).toBe("crash before commit");
    expect(await state(projection, userId)).toEqual([]);
    const cp = await db.sql`SELECT count(*)::int AS n FROM projection_checkpoints WHERE projection_name = ${projection.name}`;
    expect(Number(cp[0].n)).toBe(0);
  });

  it("a purged (fenced) learner: the purge removes the planner rows, and a later attach is FENCED and writes nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await attachPlannerDaySnapshot(db.sql, base(projection, userId, 1, [day(userId, randomUUID(), "2026-09-07", [task(1)])]));
    expect(await state(projection, userId)).toHaveLength(1);
    await fenceAndPurgeUser(db.sql, userId);
    expect(await state(projection, userId)).toEqual([]);
    const leftover = await db.sql`SELECT count(*)::int AS n FROM learner_home_planner_tasks WHERE user_id = ${userId}::uuid`;
    expect(Number(leftover[0].n)).toBe(0);
    expect(await attachPlannerDaySnapshot(db.sql, base(projection, userId, 2, [day(userId, randomUUID(), "2026-09-07", [task(1)])]))).toEqual({ outcome: "FENCED" });
    expect(await state(projection, userId)).toEqual([]);
  });
});
