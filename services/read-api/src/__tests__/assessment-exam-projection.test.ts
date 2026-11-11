/**
 * @fileoverview W4-M — the `assessment.exam.changed` v1 OrderedProjector and the exams replace-at-watermark snapshot attach,
 * against the real L4 schema (hermetic: embedded PGlite by default). Watermark / gap / idempotence are the apply engine's;
 * these tests prove the effect (an exam's COMPLETE state replaces that exam, a tombstone removes it), the poison rules and the
 * attach semantics. Expected rows are written out literally (SQL text renderings), never derived from the production mapper.
 */

import { randomUUID } from "node:crypto";
import { createEnrichedEventEnvelope, type AssessmentExamLiveState, type AssessmentExamState, type AssessmentExamSubjectResult } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InvalidProjectionInputError,
  PoisonEventError,
  applyOrderedEvent,
  fenceAndPurgeUser,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";
import { createAssessmentExamProjector } from "../projection/assessment-exam-projector.js";
import { attachAssessmentExamSnapshot } from "../projection/assessment-exam-snapshot.js";
import { ASSESSMENT_EXAMS_SOURCE_NAME } from "../projection/assessment-exams-source.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { uniqueProjection } from "./test-support.js";

let db: TestDb;
beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

function result(subjectId: string, net: number, over: Partial<AssessmentExamSubjectResult> = {}): AssessmentExamSubjectResult {
  return { subjectId, correct: 10, wrong: 4, blank: 1, net, ...over };
}

function exam(userId: string, examId: string, date: string, subjectResults: AssessmentExamSubjectResult[], over: Partial<AssessmentExamLiveState> = {}): AssessmentExamLiveState {
  return { userId, examId, deleted: false, date, createdAt: `${date}T08:30:00.000001Z`, type: "genel_deneme", totalQuestions: 120, subjectResults, ...over };
}

function envelopeFor(userId: string, sequence: number, payload: AssessmentExamState | Record<string, unknown>, eventId: string = randomUUID()): Record<string, unknown> {
  return createEnrichedEventEnvelope({
    eventId,
    type: "assessment.exam.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4m-test",
    producer: "kpss-exams-api",
    payload,
    aggregateType: "learner_exams",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4m-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
}

function streamEvent(userId: string, envelope: Record<string, unknown>, over: Partial<OrderedStreamEvent> = {}): OrderedStreamEvent {
  return {
    eventId: String(envelope.eventId),
    sourceName: ASSESSMENT_EXAMS_SOURCE_NAME,
    sourceStream: userId,
    userId,
    sequence: Number(envelope.aggregateVersion),
    occurredAt: "2026-09-08T09:00:00.000Z",
    envelope,
    ...over,
  };
}

/**
 * The learner's projected exams at `projection`, newest first: `examId-tail date createdAt(UTC, µs) type/total: subject=c/w/b/net, …`
 * — every column rendered by SQL itself, results in the store's own key order.
 */
async function state(projection: ProjectionIdentity, userId: string): Promise<string[]> {
  const exams = await db.sql`
    SELECT exam_id, to_char(exam_date, 'YYYY-MM-DD') AS d,
           to_char(exam_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS c, exam_type, total_questions
    FROM learner_home_exams WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid
    ORDER BY exam_date DESC, exam_created_at DESC, exam_id
  `;
  const out: string[] = [];
  for (const e of exams) {
    const results = await db.sql`
      SELECT subject_id, correct, wrong, blank, net::text AS net FROM learner_home_exam_subject_results
      WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid AND exam_id = ${String(e.exam_id)}::uuid
      ORDER BY subject_id
    `;
    const list = results.map((r) => `${String(r.subject_id)}=${Number(r.correct)}/${Number(r.wrong)}/${Number(r.blank)}/${String(r.net)}`).join(", ");
    out.push(`${String(e.exam_id).slice(-2)} ${String(e.d)} ${String(e.c)} ${String(e.exam_type)}/${Number(e.total_questions)}: ${list}`);
  }
  return out;
}

function direct(projection: ProjectionIdentity, event: OrderedStreamEvent): Promise<unknown> {
  return db.sql.begin((tx) => createAssessmentExamProjector(projection).applyEvent(tx, event));
}

const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

describe("assessment-exam projector", () => {
  it("writes the exam and all of its subject results, mapping every field of the closed live state (net exact, createdAt to the microsecond)", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    // code-point order: "Z" (U+005A) < "a" < "é" (U+00E9) < "😀" (U+1F600); the contract lists them so
    const results = [result("Zooloji", 0), result("aritmetik", 18.75, { correct: 32767, wrong: 0, blank: 0 }), result("édebiyat", -999.99), result("😀-özel", 0.29)];
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, exam(userId, hex(0xa1), "2026-09-07", results, { type: "konu_denemesi", totalQuestions: 32767 }))));
    expect(await state(projection, userId)).toEqual([
      "a1 2026-09-07 2026-09-07T08:30:00.000001 konu_denemesi/32767: Zooloji=10/4/1/0.00, aritmetik=32767/0/0/18.75, édebiyat=10/4/1/-999.99, 😀-özel=10/4/1/0.29",
    ]);
  });

  it("a later event for the same exam REPLACES it: fields change, a dropped result disappears, a new one appears; no results empties it", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const id = hex(0xb1);
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, exam(userId, id, "2026-09-07", [result("matematik", 10), result("turkce", 12.5)]))));
    await direct(
      projection,
      streamEvent(userId, envelopeFor(userId, 2, exam(userId, id, "2026-09-06", [result("tarih", 7.25), result("turkce", 13)], { type: "gy_brans", totalQuestions: 60, createdAt: "2026-09-06T23:59:59Z" }))),
    );
    expect(await state(projection, userId)).toEqual(["b1 2026-09-06 2026-09-06T23:59:59.000000 gy_brans/60: tarih=10/4/1/7.25, turkce=10/4/1/13.00"]);
    await direct(projection, streamEvent(userId, envelopeFor(userId, 3, exam(userId, id, "2026-09-06", []))));
    expect(await state(projection, userId)).toEqual(["b1 2026-09-06 2026-09-06T08:30:00.000001 genel_deneme/120: "]);
  });

  it("a TOMBSTONE removes the exam and its results; a tombstone for an exam this store does not hold is a no-op; other exams, versions and learners are untouched", async () => {
    const v1 = uniqueProjection(1);
    const v2 = { ...v1, version: 2 };
    const userId = randomUUID();
    const other = randomUUID();
    const [e1, e2] = [hex(0xc1), hex(0xc2)];
    await direct(v1, streamEvent(userId, envelopeFor(userId, 1, exam(userId, e1, "2026-09-07", [result("matematik", 1)]))));
    await direct(v1, streamEvent(userId, envelopeFor(userId, 2, exam(userId, e2, "2026-09-08", [result("turkce", 2)]))));
    await direct(v2, streamEvent(userId, envelopeFor(userId, 1, exam(userId, e1, "2026-09-07", []))));
    await direct(v1, streamEvent(other, envelopeFor(other, 1, exam(other, e1, "2026-09-07", [result("matematik", 3)]))));

    await direct(v1, streamEvent(userId, envelopeFor(userId, 3, { userId, examId: e1, deleted: true })));
    expect(await state(v1, userId)).toEqual(["c2 2026-09-08 2026-09-08T08:30:00.000001 genel_deneme/120: turkce=10/4/1/2.00"]);
    const leftover = await db.sql`SELECT count(*)::int AS n FROM learner_home_exam_subject_results WHERE projection_version = ${v1.version} AND user_id = ${userId}::uuid AND exam_id = ${e1}::uuid`;
    expect(Number(leftover[0].n)).toBe(0);
    // unknown exam: nothing happens, nothing fails
    await direct(v1, streamEvent(userId, envelopeFor(userId, 4, { userId, examId: hex(0xcf), deleted: true })));
    expect(await state(v1, userId)).toHaveLength(1);
    expect(await state(v2, userId)).toEqual(["c1 2026-09-07 2026-09-07T08:30:00.000001 genel_deneme/120: "]);
    expect(await state(v1, other)).toEqual(["c1 2026-09-07 2026-09-07T08:30:00.000001 genel_deneme/120: matematik=10/4/1/3.00"]);
  });

  it("rejects invalid envelopes, mismatches and unstorable dates as poison, writing nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const good = envelopeFor(userId, 1, exam(userId, hex(0xd1), "2026-09-07", [result("matematik", 1.5), result("turkce", 2)]));
    const payload = good.payload as AssessmentExamLiveState;
    const [r0, r1] = payload.subjectResults;
    const cases: Array<[string, OrderedStreamEvent, string]> = [
      ["not an envelope", streamEvent(userId, good, { envelope: { synthetic: true } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["wrong type", streamEvent(userId, { ...good, type: "planner.day.changed" }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["wrong aggregate type", streamEvent(userId, { ...good, aggregateType: "learner_planner_days" }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["free text in the exam (closed object)", streamEvent(userId, { ...good, payload: { ...payload, name: "Deneme 1" } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["undeclared result field", streamEvent(userId, { ...good, payload: { ...payload, subjectResults: [{ ...r0, topicResults: [] }, r1] } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["tombstone carrying live fields", streamEvent(userId, { ...good, payload: { userId, examId: hex(0xd1), deleted: true, date: "2026-09-07" } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["live state without results", streamEvent(userId, { ...good, payload: { userId, examId: hex(0xd1), deleted: false } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["inexact net (0.1 + 0.2)", streamEvent(userId, { ...good, payload: { ...payload, subjectResults: [{ ...r0, net: 0.1 + 0.2 }, r1] } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["results out of order", streamEvent(userId, { ...good, payload: { ...payload, subjectResults: [r1, r0] } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["duplicate subject", streamEvent(userId, { ...good, payload: { ...payload, subjectResults: [r0, r0] } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["unknown exam type", streamEvent(userId, { ...good, payload: { ...payload, type: "mini" } }), "ASSESSMENT_EXAM_INVALID_ENVELOPE"],
      ["other owner", streamEvent(userId, good, { userId: randomUUID() }), "ASSESSMENT_EXAM_EVENT_MISMATCH"],
      ["null owner", streamEvent(userId, good, { userId: null }), "ASSESSMENT_EXAM_EVENT_MISMATCH"],
      ["sequence differs", streamEvent(userId, good, { sequence: 2 }), "ASSESSMENT_EXAM_EVENT_MISMATCH"],
      ["different event id", streamEvent(userId, good, { eventId: randomUUID() }), "ASSESSMENT_EXAM_EVENT_MISMATCH"],
      ["aggregateId mismatch", streamEvent(userId, { ...good, aggregateId: randomUUID() }), "ASSESSMENT_EXAM_EVENT_MISMATCH"],
      ["payload userId mismatch", streamEvent(userId, { ...good, payload: { ...payload, userId: randomUUID() } }), "ASSESSMENT_EXAM_EVENT_MISMATCH"],
      ["tombstone of another learner", streamEvent(userId, { ...good, payload: { userId: randomUUID(), examId: hex(0xd1), deleted: true } }), "ASSESSMENT_EXAM_EVENT_MISMATCH"],
      ["year 0000 date", streamEvent(userId, { ...good, payload: { ...payload, date: "0000-01-01" } }), "ASSESSMENT_EXAM_UNSTORABLE_DATE"],
      ["year 0000 createdAt", streamEvent(userId, { ...good, payload: { ...payload, createdAt: "0000-02-29T00:00:00Z" } }), "ASSESSMENT_EXAM_UNSTORABLE_DATE"],
    ];
    for (const [label, event, code] of cases) {
      const err = await direct(projection, event).then(() => null, (e: unknown) => e);
      expect(err, label).toBeInstanceOf(PoisonEventError);
      expect((err as PoisonEventError).code, label).toBe(code);
    }
    expect(await state(projection, userId)).toEqual([]);
  });

  it("matches ids case-insensitively and stores them canonical lower-case (a tombstone in upper case still removes the exam)", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const examId = "00000000-0000-4000-8000-0000000000EA";
    const eventId = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId.toUpperCase(), 1, exam(userId.toUpperCase(), examId, "2026-09-07", []), eventId.toUpperCase()), { eventId }));
    const [row] = await db.sql`SELECT exam_id::text AS id FROM learner_home_exams WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid`;
    expect(String(row.id)).toBe("00000000-0000-4000-8000-0000000000ea");
    await direct(projection, streamEvent(userId, envelopeFor(userId, 2, { userId: userId.toUpperCase(), examId, deleted: true })));
    expect(await state(projection, userId)).toEqual([]);
  });

  it("through the engine: SNAPSHOT_REQUIRED buffers while WARMING, quarantines a poison exam, and a rollback persists nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const buffered = await applyOrderedEvent(db.sql, {
      projection,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      projector: createAssessmentExamProjector(projection),
      retry: { maxAttempts: 1 },
      event: streamEvent(userId, envelopeFor(userId, 1, exam(userId, hex(0xe1), "2026-09-07", [result("matematik", 1)]))),
    });
    expect(buffered).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await state(projection, userId)).toEqual([]);

    const live = uniqueProjection();
    const bad = envelopeFor(userId, 1, exam(userId, hex(0xe2), "0000-01-01", []));
    const quarantined = await applyOrderedEvent(db.sql, { projection: live, bootstrapMode: "FROM_ZERO", projector: createAssessmentExamProjector(live), retry: { maxAttempts: 1 }, event: streamEvent(userId, bad) });
    expect(quarantined).toMatchObject({ outcome: "QUARANTINED", errorCode: "ASSESSMENT_EXAM_UNSTORABLE_DATE" });

    const err = await db.sql
      .begin(async (tx) => {
        await createAssessmentExamProjector(projection).applyEvent(tx, streamEvent(userId, envelopeFor(userId, 1, exam(userId, hex(0xe3), "2026-09-07", [result("turkce", 2)]))));
        throw new Error("boom after the effect");
      })
      .then(() => null, (e: unknown) => e);
    expect((err as Error).message).toBe("boom after the effect");
    expect(await state(projection, userId)).toEqual([]);
  });
});

describe("exams snapshot attach (replace at watermark)", () => {
  const base = (projection: ProjectionIdentity, userId: string, watermark: number, exams: AssessmentExamLiveState[]) => ({
    projection,
    sourceName: ASSESSMENT_EXAMS_SOURCE_NAME,
    userId,
    bootstrapMode: "SNAPSHOT_REQUIRED" as const,
    watermark,
    exams,
    retry: { maxAttempts: 1 },
  });

  it("replaces the learner's whole exam state at W and drains the buffered tail above W (a tombstone included); events <= W become duplicates", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const [e1, e2, e3, stale] = [hex(0xf1), hex(0xf2), hex(0xf3), hex(0xf9)];
    const projector = createAssessmentExamProjector(projection);
    const apply = (sequence: number, payload: AssessmentExamState) =>
      applyOrderedEvent(db.sql, { projection, bootstrapMode: "SNAPSHOT_REQUIRED", projector, retry: { maxAttempts: 1 }, event: streamEvent(userId, envelopeFor(userId, sequence, payload)) });
    // a row of an older life of this learner at this version is replaced by the snapshot, not merged
    await db.sql.begin((tx) => projector.applyEvent(tx, streamEvent(userId, envelopeFor(userId, 1, exam(userId, stale, "2026-01-01", [result("eski", 1)])))));
    expect(await apply(2, exam(userId, e1, "2026-09-07", [result("matematik", 99)]))).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await apply(4, exam(userId, e3, "2026-09-09", [result("tarih", 4.5)]))).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await apply(5, { userId, examId: e2, deleted: true })).toMatchObject({ outcome: "BUFFERED_WARMING" });

    const outcome = await attachAssessmentExamSnapshot(
      db.sql,
      base(projection, userId, 3, [exam(userId, e2, "2026-09-08", [result("turkce", 20)]), exam(userId, e1, "2026-09-07", [result("matematik", 11.25), result("turkce", 9)])]),
    );
    expect(outcome).toMatchObject({ outcome: "ATTACHED", watermark: 3, appliedThrough: 5, drained: 2, streamState: "LIVE" });
    // event 2 (<= W) was covered by the snapshot; event 4 added e3 and the tombstone 5 removed e2 on top of it
    expect(await state(projection, userId)).toEqual([
      "f3 2026-09-09 2026-09-09T08:30:00.000001 genel_deneme/120: tarih=10/4/1/4.50",
      "f1 2026-09-07 2026-09-07T08:30:00.000001 genel_deneme/120: matematik=10/4/1/11.25, turkce=10/4/1/9.00",
    ]);
    expect(await apply(3, exam(userId, e1, "2026-09-07", []))).toMatchObject({ outcome: "DUPLICATE" });
  });

  it("an empty snapshot is a valid baseline (no exams): it clears the learner's rows and goes LIVE", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, exam(userId, hex(0x101), "2026-09-07", [result("matematik", 1)]))));
    expect(await attachAssessmentExamSnapshot(db.sql, base(projection, userId, 0, []))).toMatchObject({ outcome: "ATTACHED", streamState: "LIVE" });
    expect(await state(projection, userId)).toEqual([]);
    const leftover = await db.sql`SELECT count(*)::int AS n FROM learner_home_exam_subject_results WHERE user_id = ${userId}::uuid`;
    expect(Number(leftover[0].n)).toBe(0);
  });

  it("refuses an invalid snapshot before any write: foreign learner, a tombstone, invalid exam, duplicate exam, unstorable date, non-UUID learner", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const id = hex(0x111);
    const bad: Array<[string, AssessmentExamLiveState[]]> = [
      ["foreign learner", [exam(randomUUID(), id, "2026-09-07", [])]],
      ["a tombstone", [{ userId, examId: id, deleted: true } as unknown as AssessmentExamLiveState]],
      ["invalid exam", [{ ...exam(userId, id, "2026-09-07", []), totalQuestions: 0 }]],
      ["free text", [{ ...exam(userId, id, "2026-09-07", []), note: "x" } as unknown as AssessmentExamLiveState]],
      ["duplicate exam", [exam(userId, id, "2026-09-07", []), exam(userId, id.toUpperCase(), "2026-09-06", [])]],
      ["unstorable date", [exam(userId, id, "0000-01-01", [])]],
    ];
    for (const [label, exams] of bad) {
      await expect(attachAssessmentExamSnapshot(db.sql, base(projection, userId, 1, exams)), label).rejects.toBeInstanceOf(InvalidProjectionInputError);
    }
    await expect(attachAssessmentExamSnapshot(db.sql, base(projection, "nope", 1, []))).rejects.toBeInstanceOf(InvalidProjectionInputError);
    const cp = await db.sql`SELECT count(*)::int AS n FROM projection_checkpoints WHERE projection_name = ${projection.name}`;
    expect(Number(cp[0].n)).toBe(0);
  });

  it("is all-or-nothing: a failure just before COMMIT leaves neither rows nor a checkpoint", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const err = await attachAssessmentExamSnapshot(db.sql, {
      ...base(projection, userId, 2, [exam(userId, hex(0x121), "2026-09-07", [result("matematik", 1)])]),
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

  it("a purged (fenced) learner: the purge removes the exam rows, and a later attach is FENCED and writes nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await attachAssessmentExamSnapshot(db.sql, base(projection, userId, 1, [exam(userId, hex(0x131), "2026-09-07", [result("matematik", 1)])]));
    expect(await state(projection, userId)).toHaveLength(1);
    await fenceAndPurgeUser(db.sql, userId);
    expect(await state(projection, userId)).toEqual([]);
    const leftover = await db.sql`SELECT count(*)::int AS n FROM learner_home_exam_subject_results WHERE user_id = ${userId}::uuid`;
    expect(Number(leftover[0].n)).toBe(0);
    expect(await attachAssessmentExamSnapshot(db.sql, base(projection, userId, 2, [exam(userId, hex(0x131), "2026-09-07", [])]))).toEqual({ outcome: "FENCED" });
    expect(await state(projection, userId)).toEqual([]);
  });
});
