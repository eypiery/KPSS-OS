/**
 * @fileoverview W7-P — the Progress PRODUCER of the five Learning facts (WAVE7_EXECUTION_BRIEF §4 W7-P, T4, T19, T20,
 * T22): `topic.progress.changed`, `wrong.answer.changed`, `sr.review.recorded`, `study.session.state.changed` and
 * `sr.item.state.changed`, all v1, on the ONE per-learner `learner_learning_facts` stream (`learning_fact_stream`).
 *
 * Proves against the real PostgreSQL repository (embedded PGlite under `npm test`) that every writer of the five tables
 * emits, in its OWN transaction, exactly one Ajv-valid fact per changed row on the learner's gapless stream; that a
 * rollback leaves neither fact nor sequence; that the cron emits only on a canonical change; that an import emits a
 * removal per removed row and a state per written row (preserved ids: tombstone then state, consecutive); that the
 * existing W4-A / W4-N facts are still emitted next to the row-state facts; and that 64 KiB free text / a 64 KiB
 * `masteryComponents` object commit with a digest equal to Node `crypto` and an outbox row under the 8 KiB CHECK.
 *
 * Expected values are computed HERE (Node `crypto`, SQL `to_char` written in this file, hand-written fixture values),
 * never with the production projection (`domain/learning-legacy-values.ts`) or the emitter. Synthetic learners only.
 */

import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MasteryComponentsDto, ProgressImportRequest } from "@kpss/contracts";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../domain/types.js";
import { checkProgressSourceRow } from "../events/progress-source-contract.js";
import type { StudySessionEventContext } from "../events/event-write-context.js";
import { readTopicProgressRows } from "../events/learning-fact-emitter.js";

type Json = Record<string, unknown>;
interface Fact {
  eventId: string;
  type: string;
  version: string;
  producer: string;
  aggregateType: string;
  aggregateId: string;
  aggregateVersion: number;
  correlationId: string;
  payload: Json & { userId: string };
}

const FACT_SCHEMAS: Record<string, [string, string]> = {
  "topic.progress.changed": ["events/topic-progress-changed.v1.json", "TopicProgressChangedEvent"],
  "wrong.answer.changed": ["events/wrong-answer-changed.v1.json", "WrongAnswerChangedEvent"],
  "sr.review.recorded": ["events/sr-review-recorded.v1.json", "SrReviewRecordedEvent"],
  "study.session.state.changed": ["events/study-session-state-changed.v1.json", "StudySessionStateChangedEvent"],
  "sr.item.state.changed": ["events/sr-item-state-changed.v1.json", "SrItemStateChangedEvent"],
};

let db: TestPostgresInstance;
let repos: ProgressRepositories;
let ajvFor: (type: string) => ((v: unknown) => boolean) & { errors?: unknown };

beforeAll(async () => {
  db = await createTestProgressDatabase();
  repos = createPostgresProgressRepositories(db.sql);
  const { resolveGraph } = await import("../../../../contracts/codegen/resolve.mjs");
  const { def } = await resolveGraph();
  ajvFor = (type) => {
    const s = FACT_SCHEMAS[type];
    if (!s) throw new Error(`no schema for ${type}`);
    return def(s[0], s[1]) as ((v: unknown) => boolean) & { errors?: unknown };
  };
});

afterAll(async () => {
  await db?.close();
});

// ---------------------------------------------------------------------------------------------------------
// helpers (independent of the production projection / emitter)
// ---------------------------------------------------------------------------------------------------------

const sha256 = (text: string): string => createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
const digest = (text: string) => ({ sha256: sha256(text), length: Buffer.byteLength(text, "utf8") });
const TS = (col: string) => `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

function parse<T>(raw: unknown): T {
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
}

/** Every learning fact of the learner, in stream order; the redundant source columns agree with the envelope. */
async function factsOf(userId: string): Promise<Fact[]> {
  const rows = await db.sql<{ event_id: string; envelope: unknown; event_type: string; aggregate_type: string; aggregate_id: string; contract_version: string; created_at: unknown }[]>`
    SELECT event_id::text AS event_id, envelope, event_type, aggregate_type, aggregate_id, contract_version, created_at
    FROM domain_outbox WHERE aggregate_type = 'learner_learning_facts' AND aggregate_id = ${userId}
  `;
  return rows
    .map((r) => {
      const env = parse<Fact>(r.envelope);
      expect(r.event_type).toBe(env.type);
      expect(r.aggregate_type).toBe(env.aggregateType);
      expect(r.aggregate_id).toBe(env.aggregateId);
      expect(r.contract_version).toBe(env.version);
      // the relay fence accepts every produced row as-is
      expect(
        checkProgressSourceRow({
          eventId: r.event_id,
          eventType: r.event_type,
          contractVersion: r.contract_version,
          aggregateType: r.aggregate_type,
          aggregateId: r.aggregate_id,
          envelope: env,
          createdAt: String(r.created_at),
          attemptCount: 0,
        }),
        `${env.type} passes the source fence`,
      ).toEqual({ ok: true });
      return env;
    })
    .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

async function streamPos(userId: string): Promise<number> {
  const rows = await db.sql<{ last_sequence: unknown }[]>`SELECT last_sequence FROM learning_fact_stream WHERE user_id = ${userId}::uuid`;
  return rows.length === 0 ? 0 : Number(rows[0].last_sequence);
}

/** The learner's WHOLE learning-fact stream is gapless 1..N, Ajv-valid, keyed by the learner; the stream row equals N. */
async function expectGapless(userId: string): Promise<Fact[]> {
  const facts = await factsOf(userId);
  facts.forEach((f, i) => {
    const validate = ajvFor(f.type);
    expect(validate(f), `fact #${i + 1} (${f.type}) Ajv-valid: ${JSON.stringify(validate.errors)}`).toBe(true);
    expect(f.aggregateVersion).toBe(i + 1);
    expect(f.version).toBe("1.0.0");
    expect(f.producer).toBe("kpss-progress-api");
    expect(f.aggregateType).toBe("learner_learning_facts");
    expect(f.aggregateId).toBe(userId);
    expect(f.payload.userId).toBe(userId);
  });
  expect(await streamPos(userId)).toBe(facts.length);
  return facts;
}

/** The facts a write emitted on the learner's stream (everything after the position captured before it). */
async function emittedBy(userId: string, write: () => Promise<unknown>): Promise<Fact[]> {
  const before = await streamPos(userId);
  await write();
  return (await expectGapless(userId)).filter((f) => f.aggregateVersion > before);
}

async function countOf(eventType: string, aggregateId: string): Promise<number> {
  const [row] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox WHERE event_type = ${eventType} AND aggregate_id = ${aggregateId}`;
  return Number(row.n);
}

const learner = (): string => randomUUID();

function wrongAnswer(over: Partial<{ topicId: string; mistakeReason: string; correctReasoning: string; source: string | null; tags: string[] }> = {}) {
  return {
    subjectId: "matematik",
    topicId: over.topicId ?? "temel-kavramlar",
    mistakeReason: over.mistakeReason ?? "işlem hatası",
    correctReasoning: over.correctReasoning ?? "önce parantez",
    source: over.source ?? null,
    difficulty: "orta" as const,
    tags: over.tags ?? [],
  };
}

function session(over: Partial<{ topicId: string; source: string | null; date: string; correct: number; wrong: number }> = {}) {
  const correct = over.correct ?? 3;
  const wrong = over.wrong ?? 1;
  return {
    subjectId: "matematik",
    topicId: over.topicId ?? "temel-kavramlar",
    questionCount: correct + wrong,
    correct,
    wrong,
    blank: 0,
    durationMin: 20,
    source: over.source ?? null,
    date: over.date ?? "2026-09-08",
  };
}

const types = (facts: readonly Fact[]) => facts.map((f) => f.type);
const withState = (f: Fact): Json & { state: Json } => f.payload as unknown as Json & { state: Json };
const stateOf = (f: Fact): Json => withState(f).state;

// ---------------------------------------------------------------------------------------------------------
describe("W7-P — the learner learning-fact stream", () => {
  it("is a per-learner gapless counter created by upsert-then-lock on the first write", async () => {
    const u = learner();
    expect(await streamPos(u)).toBe(0);
    const [row] = await db.sql`SELECT count(*)::int AS n FROM learning_fact_stream WHERE user_id = ${u}::uuid`;
    expect(Number(row.n)).toBe(0); // no row before the first write: the upsert-then-lock path creates it
    await repos.progress.setTopicCompleted(u, "paragraf");
    expect(await streamPos(u)).toBe(2);
    await expectGapless(u);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W7-P — exactly one fact per changed row, in the write's own transaction", () => {
  it("setTopicCompleted: the topic row (cause topic_completed) then the konu item it opens; an already active item adds nothing", async () => {
    const u = learner();
    const first = await emittedBy(u, () => repos.progress.setTopicCompleted(u, "paragraf"));
    expect(types(first)).toEqual(["topic.progress.changed", "sr.item.state.changed"]);
    const [tp] = await db.sql.unsafe(`SELECT ${TS("created_at")} AS c, ${TS("updated_at")} AS u FROM user_topic_progress WHERE user_id = $1::uuid`, [u]);
    expect(first[0].payload).toEqual({
      userId: u,
      topicKey: "paragraf",
      deleted: false,
      cause: "topic_completed",
      state: { isCompleted: true, masteryScore: 0, masteryComponents: null, masteryCalculatedAt: null, createdAt: tp.c, updatedAt: tp.u },
    });
    const item = withState(first[1]);
    expect(item.deleted).toBe(false);
    expect(item.state).toMatchObject({ refType: "konu", topicId: "paragraf", wrongAnswerId: null, currentStep: 1, status: "aktif", lapseCount: 0 });
    // the existing W4-N fact is still emitted on its own stream
    expect(await countOf("review.item.changed", u)).toBe(1);

    const again = await emittedBy(u, () => repos.progress.setTopicCompleted(u, "paragraf"));
    expect(types(again)).toEqual(["topic.progress.changed"]);
  });

  it("updateMastery: one topic.progress.changed (cause mastery_updated) whose components digest is crypto over mastery_components::text", async () => {
    const u = learner();
    const components: MasteryComponentsDto = { accuracy: 80, srLevel: 40, exam: null, weights: { ws: 0.625, wr: 0.375, wd: 0 } };
    const facts = await emittedBy(u, () => repos.progress.updateMastery(u, "paragraf", 65, components));
    expect(types(facts)).toEqual(["topic.progress.changed"]);
    const [row] = await db.sql.unsafe(`SELECT mastery_components::text AS t, ${TS("mastery_calculated_at")} AS m FROM user_topic_progress WHERE user_id = $1::uuid`, [u]);
    const p = withState(facts[0]);
    expect(p.cause).toBe("mastery_updated");
    expect(p.state).toMatchObject({ isCompleted: false, masteryScore: 65, masteryComponents: digest(String(row.t)), masteryCalculatedAt: row.m });
  });

  it("createWrongAnswer: the wrong answer (free text as digests) then its yanlis item; setPhotoPath / updateWrongAnswer one fact each; misses emit nothing", async () => {
    const u = learner();
    let id = "";
    const created = await emittedBy(u, async () => {
      id = (await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer({ source: "deneme kitabı", tags: ["kesir", "ölçü"] }))).id;
    });
    expect(types(created)).toEqual(["wrong.answer.changed", "sr.item.state.changed"]);
    const [wa] = await db.sql.unsafe(`SELECT ${TS("created_at")} AS c, ${TS("updated_at")} AS u FROM wrong_answers WHERE id = $1::uuid`, [id]);
    expect(created[0].payload).toEqual({
      userId: u,
      wrongAnswerId: id,
      deleted: false,
      state: {
        subjectId: "matematik",
        topicId: "temel-kavramlar",
        source: digest("deneme kitabı"),
        difficulty: "orta",
        mistakeReason: "işlem hatası",
        correctReasoning: digest("önce parantez"),
        tags: { sha256: sha256(JSON.stringify(["kesir", "ölçü"])), count: 2 },
        status: "acik",
        consecutiveCorrect: 0,
        examId: null,
        hasPhoto: false,
        createdAt: wa.c,
        updatedAt: wa.u,
      },
    });
    expect(stateOf(created[1])).toMatchObject({ refType: "yanlis", topicId: null, wrongAnswerId: id });

    const photo = await emittedBy(u, () => repos.wrongAnswers.setPhotoPath(u, id, "users/x/photo.webp"));
    expect(types(photo)).toEqual(["wrong.answer.changed"]);
    expect(stateOf(photo[0]).hasPhoto).toBe(true);

    const retopic = await emittedBy(u, () =>
      repos.wrongAnswers.updateWrongAnswer(u, { id, subjectId: "matematik", topicId: "kumeler", mistakeReason: "dikkatsizlik", correctReasoning: "yeniden oku" }),
    );
    expect(types(retopic)).toEqual(["wrong.answer.changed"]);
    expect(stateOf(retopic[0])).toMatchObject({
      topicId: "kumeler",
      mistakeReason: "dikkatsizlik",
      correctReasoning: digest("yeniden oku"),
      source: null,
      tags: { sha256: sha256("[]"), count: 0 },
      hasPhoto: true,
    });

    const before = await streamPos(u);
    expect(await repos.wrongAnswers.setPhotoPath(u, randomUUID(), null)).toBe(false);
    await expect(
      repos.wrongAnswers.updateWrongAnswer(u, { id: randomUUID(), subjectId: "matematik", topicId: "kumeler", mistakeReason: "x", correctReasoning: "y" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await streamPos(u)).toBe(before);
  });

  it("recordReview: item state + review recorded (+ the wrong answer when its counter row is written)", async () => {
    const u = learner();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer());
    const [{ id: itemId }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_items WHERE wrong_answer_id = ${waId}::uuid`;
    const yanlis = await emittedBy(u, () => repos.sr.recordReview(u, itemId, "hatirladim", "2026-09-05"));
    expect(types(yanlis)).toEqual(["sr.item.state.changed", "sr.review.recorded", "wrong.answer.changed"]);
    expect(stateOf(yanlis[0])).toMatchObject({ currentStep: 3, nextReviewDate: "2026-09-08", status: "aktif" });
    const [rv] = await db.sql.unsafe(`SELECT id::text AS id, ${TS("reviewed_at")} AS r FROM sr_reviews WHERE sr_item_id = $1::uuid`, [itemId]);
    expect(yanlis[1].payload).toEqual({
      userId: u,
      srReviewId: rv.id,
      reviewItemId: itemId,
      change: "recorded",
      review: { result: "hatirladim", stepBefore: 1, stepAfter: 3, reviewedAt: rv.r },
    });
    expect(stateOf(yanlis[2])).toMatchObject({ consecutiveCorrect: 1, status: "acik" });

    const konu = await repos.sr.createSrItem(u, { refType: "konu", topicId: "kumeler", nextReviewDate: "2026-09-01" });
    const konuFacts = await emittedBy(u, () => repos.sr.recordReview(u, konu.id, "kismen", "2026-09-05"));
    expect(types(konuFacts)).toEqual(["sr.item.state.changed", "sr.review.recorded"]);
  });

  it("deleteWrongAnswer: removed reviews, deleted items and the wrong-answer tombstone (dependents first)", async () => {
    const u = learner();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer());
    const [{ id: itemId }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_items WHERE wrong_answer_id = ${waId}::uuid`;
    await repos.sr.recordReview(u, itemId, "unuttum", "2026-09-05");
    const [{ id: reviewId }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_reviews WHERE sr_item_id = ${itemId}::uuid`;
    const facts = await emittedBy(u, () => repos.wrongAnswers.deleteWrongAnswer(u, waId));
    expect(facts.map((f) => f.payload)).toEqual([
      { userId: u, srReviewId: reviewId, reviewItemId: itemId, change: "removed", review: null },
      { userId: u, reviewItemId: itemId, deleted: true, state: null },
      { userId: u, wrongAnswerId: waId, deleted: true, state: null },
    ]);
    // a missing wrong answer: NOT_FOUND, nothing consumed
    const before = await streamPos(u);
    await expect(repos.wrongAnswers.deleteWrongAnswer(u, randomUUID())).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await streamPos(u)).toBe(before);
  });

  it("every study-session write emits its existing W4-A fact AND the full row state; every review-item write likewise", async () => {
    const u = learner();
    const longish = "kaynak: ".repeat(5);
    let sid = "";
    const created = await emittedBy(u, async () => {
      sid = (await repos.studySessions.createStudySession(u, { ...session({ source: longish }), taskId: randomUUID() })).summary.id;
    });
    expect(types(created)).toEqual(["study.session.state.changed"]);
    const [ss] = await db.sql.unsafe(`SELECT task_id::text AS t, ${TS("created_at")} AS c FROM study_sessions WHERE id = $1::uuid`, [sid]);
    expect(created[0].payload).toEqual({
      userId: u,
      studySessionId: sid,
      deleted: false,
      state: {
        date: "2026-09-08",
        subjectId: "matematik",
        topicId: "temel-kavramlar",
        taskId: ss.t,
        questionCount: 4,
        correct: 3,
        wrong: 1,
        blank: 0,
        durationMin: 20,
        source: digest(longish),
        createdAt: ss.c,
      },
    });
    expect(await countOf("study.session.changed", u)).toBe(1);
    expect(await countOf("study.session.completed", sid)).toBe(1);

    const updated = await emittedBy(u, () => repos.studySessions.updateStudySession(u, { id: sid, ...session({ topicId: "kumeler" }) }));
    expect(types(updated)).toEqual(["study.session.state.changed"]);
    expect(stateOf(updated[0])).toMatchObject({ topicId: "kumeler", taskId: null, source: null });
    expect(await countOf("study.session.changed", u)).toBe(2);

    const deleted = await emittedBy(u, () => repos.studySessions.deleteStudySession(u, sid));
    expect(deleted.map((f) => f.payload)).toEqual([{ userId: u, studySessionId: sid, deleted: true, state: null }]);
    expect(await countOf("study.session.changed", u)).toBe(3);

    const item = await emittedBy(u, () => repos.sr.createSrItem(u, { refType: "konu", topicId: "kumeler", nextReviewDate: "2026-09-10" }));
    expect(types(item)).toEqual(["sr.item.state.changed"]);
    expect(await countOf("review.item.changed", u)).toBe(1);
  });

  it("stamps the write's lineage on every fact (one correlation id per write)", async () => {
    const u = learner();
    const ctx: StudySessionEventContext = { correlationId: `w7p-${randomUUID()}`, causationId: null, traceparent: null, tracestate: null };
    const facts = await emittedBy(u, () => repos.progress.setTopicCompleted(u, "paragraf", { eventContext: ctx }));
    expect(facts).toHaveLength(2);
    for (const f of facts) expect(f.correlationId).toBe(ctx.correlationId);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W7-P — cross-learner rows (legacy links) go to THAT learner's stream", () => {
  it("deleteWrongAnswer tombstones another learner's linked item and removes its reviews on that learner's stream", async () => {
    const owner = learner();
    const other = learner();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(owner, wrongAnswer());
    const foreignItem = randomUUID();
    await db.sql`
      INSERT INTO sr_items (id, user_id, ref_type, wrong_answer_id, current_step, next_review_date, status, lapse_count)
      VALUES (${foreignItem}::uuid, ${other}::uuid, 'yanlis', ${waId}::uuid, 1, '2026-09-20', 'aktif', 0)
    `;
    await repos.sr.recordReview(other, foreignItem, "kismen", "2026-09-05");
    const [{ id: reviewId }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_reviews WHERE sr_item_id = ${foreignItem}::uuid`;
    const otherFacts = await emittedBy(other, () => repos.wrongAnswers.deleteWrongAnswer(owner, waId));
    expect(otherFacts.map((f) => f.payload)).toEqual([
      { userId: other, srReviewId: reviewId, reviewItemId: foreignItem, change: "removed", review: null },
      { userId: other, reviewItemId: foreignItem, deleted: true, state: null },
    ]);
    const ownerFacts = (await expectGapless(owner)).slice(-2);
    expect(types(ownerFacts)).toEqual(["sr.item.state.changed", "wrong.answer.changed"]);
    expect(ownerFacts.every((f) => f.payload.deleted === true)).toBe(true);
  });

  it("recordReview on an item linked to ANOTHER learner's wrong answer puts that wrong answer's fact on its owner's stream", async () => {
    const owner = learner();
    const reviewer = learner();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(owner, wrongAnswer());
    const item = randomUUID();
    await db.sql`
      INSERT INTO sr_items (id, user_id, ref_type, wrong_answer_id, current_step, next_review_date, status, lapse_count)
      VALUES (${item}::uuid, ${reviewer}::uuid, 'yanlis', ${waId}::uuid, 1, '2026-09-01', 'aktif', 0)
    `;
    const ownerBefore = await streamPos(owner);
    const reviewerFacts = await emittedBy(reviewer, () => repos.sr.recordReview(reviewer, item, "hatirladim", "2026-09-05"));
    expect(types(reviewerFacts)).toEqual(["sr.item.state.changed", "sr.review.recorded"]);
    const ownerFacts = (await expectGapless(owner)).filter((f) => f.aggregateVersion > ownerBefore);
    expect(types(ownerFacts)).toEqual(["wrong.answer.changed"]);
    expect(stateOf(ownerFacts[0])).toMatchObject({ consecutiveCorrect: 1 });
  });

  /** A legacy review row written directly (no runtime path writes a review on another learner's item). */
  async function insertReview(userId: string, srItemId: string): Promise<string> {
    const id = randomUUID();
    await db.sql`
      INSERT INTO sr_reviews (id, user_id, sr_item_id, reviewed_at, result, step_before, step_after)
      VALUES (${id}::uuid, ${userId}::uuid, ${srItemId}::uuid, '2026-09-03T08:00:00Z', 'hatirladim', 1, 3)
    `;
    return id;
  }

  const removedReview = (userId: string, srReviewId: string, reviewItemId: string) => ({
    userId,
    srReviewId,
    reviewItemId,
    change: "removed",
    review: null,
  });

  it("importBackup removes OTHER learners' reviews on its own items and on the foreign items linked to its wrong answers, and tombstones those foreign items, on THEIR streams", async () => {
    const importer = learner();
    const other = learner();
    const third = learner();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(importer, wrongAnswer());
    const [{ id: ownItem }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_items WHERE wrong_answer_id = ${waId}::uuid`;
    // (1) another learner's review on the importer's OWN item (removedReviewsOnOwnItems)
    const otherOnOwn = await insertReview(other, ownItem);
    // (2) another learner's item linked to the importer's wrong answer, with reviews by that learner and by a third
    //     learner (removedReviewsOnForeignItems + removedForeignReviewItems)
    const foreignItem = randomUUID();
    await db.sql`
      INSERT INTO sr_items (id, user_id, ref_type, wrong_answer_id, current_step, next_review_date, status, lapse_count)
      VALUES (${foreignItem}::uuid, ${other}::uuid, 'yanlis', ${waId}::uuid, 1, '2026-09-20', 'aktif', 0)
    `;
    const otherOnForeign = await insertReview(other, foreignItem);
    const thirdOnForeign = await insertReview(third, foreignItem);
    const otherBefore = await streamPos(other);
    const thirdBefore = await streamPos(third);

    const importerFacts = await emittedBy(importer, () => repos.backup.importBackup(importer, {}));
    // the importer's own removals stay on the importer's stream: its item, then its wrong answer (no review of its own)
    expect(types(importerFacts)).toEqual(["sr.item.state.changed", "wrong.answer.changed"]);
    expect(importerFacts.every((f) => f.payload.deleted === true)).toBe(true);

    const otherFacts = (await expectGapless(other)).filter((f) => f.aggregateVersion > otherBefore);
    expect(otherFacts.map((f) => f.payload)).toEqual([
      ...[removedReview(other, otherOnOwn, ownItem), removedReview(other, otherOnForeign, foreignItem)].sort((a, b) =>
        a.srReviewId.localeCompare(b.srReviewId),
      ),
      { userId: other, reviewItemId: foreignItem, deleted: true, state: null },
    ]);
    const thirdFacts = (await expectGapless(third)).filter((f) => f.aggregateVersion > thirdBefore);
    expect(thirdFacts.map((f) => f.payload)).toEqual([removedReview(third, thirdOnForeign, foreignItem)]);
    const [{ n }] = await db.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM sr_reviews WHERE id IN (${otherOnOwn}::uuid, ${otherOnForeign}::uuid, ${thirdOnForeign}::uuid)
    `;
    expect(Number(n)).toBe(0);
  });

  it("importBackup's legacy review upsert takes over ANOTHER learner's review id: that learner's stream gets `removed`, the importer's the new state", async () => {
    const importer = learner();
    const other = learner();
    const otherItem = (await repos.sr.createSrItem(other, { refType: "konu", topicId: "kumeler", nextReviewDate: "2026-09-01" })).id;
    await repos.sr.recordReview(other, otherItem, "hatirladim", "2026-09-05");
    const [{ id: takenId }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_reviews WHERE sr_item_id = ${otherItem}::uuid`;
    const otherBefore = await streamPos(other);
    const importedItem = randomUUID();

    const importerFacts = await emittedBy(importer, () =>
      repos.backup.importBackup(importer, {
        srItems: [
          { id: importedItem, userId: importer, refType: "konu", topicId: "paragraf", wrongAnswerId: null, currentStep: 3, nextReviewDate: "2026-09-10", status: "aktif", lapseCount: 0, createdAt: "2026-09-01T08:00:00.000Z" },
        ],
        srReviews: [
          { id: takenId, userId: importer, srItemId: importedItem, reviewedAt: "2026-09-02T08:00:00.000Z", result: "hatirladim", stepBefore: 1, stepAfter: 3 },
        ],
      } as ProgressImportRequest),
    );
    expect(types(importerFacts)).toEqual(["sr.item.state.changed", "sr.review.recorded"]);
    expect(importerFacts[1].payload).toMatchObject({ userId: importer, srReviewId: takenId, reviewItemId: importedItem, change: "recorded" });

    const otherFacts = (await expectGapless(other)).filter((f) => f.aggregateVersion > otherBefore);
    expect(otherFacts.map((f) => f.payload)).toEqual([removedReview(other, takenId, otherItem)]);
    const [row] = await db.sql<{ user_id: string }[]>`SELECT user_id::text AS user_id FROM sr_reviews WHERE id = ${takenId}::uuid`;
    expect(row.user_id).toBe(importer);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W7-P — runCronMastery (T20, D-W7-14)", () => {
  it("emits cron_mastery facts only on a canonical change; a no-op run emits nothing", async () => {
    const u = learner();
    await repos.studySessions.createStudySession(u, session({ topicId: "kumeler", correct: 3, wrong: 1 }));
    await repos.progress.setTopicCompleted(u, "paragraf");
    const first = await emittedBy(u, () => repos.progress.runCronMastery(u));
    expect(types(first)).toEqual(["topic.progress.changed", "topic.progress.changed"]);
    for (const f of first) expect(f.payload.cause).toBe("cron_mastery");
    const keys = first.map((f) => f.payload.topicKey).sort();
    expect(keys).toEqual(["kumeler", "paragraf"]);
    const [row] = await db.sql.unsafe(`SELECT mastery_components::text AS t, mastery_score AS s FROM user_topic_progress WHERE user_id = $1::uuid AND topic_id = 'kumeler'`, [u]);
    const kumeler = withState(first.find((f) => f.payload.topicKey === "kumeler")!);
    expect(kumeler.state.masteryComponents).toEqual(digest(String(row.t)));
    expect(kumeler.state.masteryScore).toBe(Number(row.s));

    // no input changed: the cron rewrites every topic (input version, calculated_at) but emits nothing
    const noop = await emittedBy(u, () => repos.progress.runCronMastery(u));
    expect(noop).toEqual([]);

    // a new session on ONE topic changes only that topic's mastery
    await repos.studySessions.createStudySession(u, session({ topicId: "kumeler", correct: 0, wrong: 4 }));
    const third = await emittedBy(u, () => repos.progress.runCronMastery(u));
    expect(third.map((f) => f.payload.topicKey)).toEqual(["kumeler"]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W7-P — importBackup (cause import_backup)", () => {
  function importPayload(userId: string): ProgressImportRequest {
    const wa = randomUUID();
    const item = randomUUID();
    return {
      userTopicProgress: [
        { userId, topicId: "paragraf", isCompleted: true, masteryScore: 40, masteryComponents: null, masteryCalculatedAt: null } as never,
      ],
      studySessions: [
        { id: randomUUID(), userId, date: "2026-09-01", subjectId: "matematik", topicId: "kumeler", taskId: null, questionCount: 2, correct: 1, wrong: 1, blank: 0, durationMin: null, source: null, createdAt: "2026-09-01T08:00:00.000Z" },
      ],
      wrongAnswers: [
        {
          id: wa, userId, subjectId: "matematik", topicId: "kumeler", photoPath: null, source: null, difficulty: "orta", mistakeReason: "x",
          correctReasoning: "y", tags: [], status: "acik", consecutiveCorrect: 0, examId: null, createdAt: "2026-09-01T08:00:00.000Z", updatedAt: "2026-09-01T08:00:00.000Z",
        },
      ],
      srItems: [
        { id: item, userId, refType: "yanlis", topicId: null, wrongAnswerId: wa, currentStep: 3, nextReviewDate: "2026-09-10", status: "aktif", lapseCount: 0, createdAt: "2026-09-01T08:00:00.000Z" },
      ],
      srReviews: [
        { id: randomUUID(), userId, srItemId: item, reviewedAt: "2026-09-02T08:00:00.000Z", result: "hatirladim", stepBefore: 1, stepAfter: 3 },
      ],
    };
  }

  it("an import of N rows over k existing rows emits k removals + N states (not a net difference)", async () => {
    const u = learner();
    await repos.progress.setTopicCompleted(u, "paragraf"); // 1 topic row + 1 konu item
    await repos.studySessions.createStudySession(u, session());
    const facts = await emittedBy(u, () => repos.backup.importBackup(u, importPayload(u)));
    const removals = facts.filter((f) => f.payload.deleted === true || f.payload.change === "removed");
    const states = facts.filter((f) => !(f.payload.deleted === true || f.payload.change === "removed"));
    expect(removals).toHaveLength(3); // topic + konu item + session
    expect(states).toHaveLength(5); // 1 per imported row
    for (const f of facts) if (f.type === "topic.progress.changed") expect(f.payload.cause).toBe("import_backup");
    // removals of rows not written again come first, dependents first; then states, referenced rows first
    expect(types(facts)).toEqual([
      "sr.item.state.changed",
      "study.session.state.changed",
      "topic.progress.changed", // removal of `paragraf`, immediately followed by its new state (same topic key)
      "topic.progress.changed",
      "study.session.state.changed",
      "wrong.answer.changed",
      "sr.item.state.changed",
      "sr.review.recorded",
    ]);
    expect(facts[2].payload).toMatchObject({ topicKey: "paragraf", deleted: true, state: null });
    expect(facts[3].payload).toMatchObject({ topicKey: "paragraf", deleted: false });
  });

  it("an import with PRESERVED ids (the learner's own export) emits, per row, its tombstone then its full state at consecutive positions", async () => {
    const u = learner();
    await repos.progress.setTopicCompleted(u, "paragraf");
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer());
    const [{ id: itemId }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_items WHERE wrong_answer_id = ${waId}::uuid`;
    await repos.sr.recordReview(u, itemId, "kismen", "2026-09-05");
    await repos.studySessions.createStudySession(u, session());
    const exported = await repos.backup.exportBackup(u);
    const rowCount =
      exported.userTopicProgress.length + exported.studySessions.length + exported.wrongAnswers.length + exported.srItems.length + exported.srReviews.length;

    const facts = await emittedBy(u, () => repos.backup.importBackup(u, exported));
    expect(facts).toHaveLength(2 * rowCount);
    const keyOf = (f: Fact): string =>
      String(f.payload.topicKey ?? f.payload.studySessionId ?? f.payload.wrongAnswerId ?? f.payload.srReviewId ?? f.payload.reviewItemId);
    for (let i = 0; i < facts.length; i += 2) {
      const [tomb, state] = [facts[i], facts[i + 1]];
      expect(tomb.type).toBe(state.type);
      expect(keyOf(tomb)).toBe(keyOf(state));
      expect(tomb.payload.deleted === true || tomb.payload.change === "removed").toBe(true);
      expect(state.payload.deleted === false || state.payload.change === "recorded").toBe(true);
      expect(state.aggregateVersion).toBe(tomb.aggregateVersion + 1);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W7-P — atomicity: the fact, the sequence and the write commit or roll back together", () => {
  const MARK = "w7p-fail-at-commit";

  it("a commit-time failure leaves neither the row, nor a fact, nor a stream row", async () => {
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w7p_test_fail_wa() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.mistake_reason = '${MARK}' THEN RAISE EXCEPTION 'w7p-fail-at-commit'; END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w7p_test_fail_wa ON wrong_answers`);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w7p_test_fail_wa AFTER INSERT OR UPDATE ON wrong_answers
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w7p_test_fail_wa()
    `);
    const u = learner();
    try {
      await expect(repos.wrongAnswers.createWrongAnswer(u, wrongAnswer({ mistakeReason: MARK }))).rejects.toThrow(/w7p-fail-at-commit/);
      const mastery: MasteryComponentsDto = { accuracy: 1, srLevel: 1, exam: null, weights: { ws: 1, wr: 0, wd: 0 } };
      await repos.progress.updateMastery(u, "paragraf", 10, mastery); // an unrelated write still commits afterwards
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w7p_test_fail_wa ON wrong_answers`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w7p_test_fail_wa()`);
    }
    const facts = await expectGapless(u);
    expect(types(facts)).toEqual(["topic.progress.changed"]); // only the later committed write, at position 1
    const [wa] = await db.sql`SELECT count(*)::int AS n FROM wrong_answers WHERE user_id = ${u}::uuid`;
    expect(Number(wa.n)).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W7-P — unbounded text and mastery_components cross only as digests (T19, C29, C32)", () => {
  const KIB64 = 64 * 1024;
  const big = (seed: string): string => seed.repeat(Math.ceil(KIB64 / Buffer.byteLength(seed, "utf8"))).slice(0, KIB64);

  async function outboxSizes(userId: string): Promise<number[]> {
    const rows = await db.sql<{ n: number }[]>`
      SELECT pg_column_size(envelope)::int AS n FROM domain_outbox WHERE aggregate_type = 'learner_learning_facts' AND aggregate_id = ${userId}
    `;
    return rows.map((r) => Number(r.n));
  }

  it("a wrong answer with a 64 KiB correctReasoning and a 64 KiB source commits; digests equal Node crypto; outbox rows pass the 8 KiB CHECK", async () => {
    const u = learner();
    const reasoning = big("çözüm adımı ");
    const source = big("kaynak ğüşiöç ");
    let id = "";
    const facts = await emittedBy(u, async () => {
      id = (await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer({ correctReasoning: reasoning, source }))).id;
    });
    const [stored] = await db.sql<{ r: string; s: string }[]>`SELECT correct_reasoning AS r, source AS s FROM wrong_answers WHERE id = ${id}::uuid`;
    const state = stateOf(facts[0]);
    expect(state.correctReasoning).toEqual(digest(stored.r));
    expect(state.source).toEqual(digest(stored.s));
    expect(Buffer.byteLength(stored.r, "utf8")).toBeGreaterThan(60_000);
    for (const n of await outboxSizes(u)) expect(n).toBeLessThanOrEqual(8192);
  });

  it("a study session with a 64 KiB source commits with a crypto digest", async () => {
    const u = learner();
    const source = big("deneme sınavı ");
    const facts = await emittedBy(u, () => repos.studySessions.createStudySession(u, session({ source })));
    expect(stateOf(facts[0]).source).toEqual(digest(source));
    for (const n of await outboxSizes(u)) expect(n).toBeLessThanOrEqual(8192);
  });

  it("updateMastery and importBackup with a 64 KiB masteryComponents object commit; the digest is crypto over mastery_components::text", async () => {
    const u = learner();
    const components = { accuracy: 1, srLevel: 2, exam: null, weights: { ws: 1, wr: 0, wd: 0 }, note: big("bileşen ") } as unknown as MasteryComponentsDto;
    const viaUpdate = await emittedBy(u, () => repos.progress.updateMastery(u, "paragraf", 50, components));
    const [row1] = await db.sql.unsafe(`SELECT mastery_components::text AS t FROM user_topic_progress WHERE user_id = $1::uuid`, [u]);
    expect(stateOf(viaUpdate[0]).masteryComponents).toEqual(digest(String(row1.t)));
    expect(Buffer.byteLength(String(row1.t), "utf8")).toBeGreaterThan(60_000);

    const v = learner();
    const viaImport = await emittedBy(v, () =>
      repos.backup.importBackup(v, {
        userTopicProgress: [{ userId: v, topicId: "paragraf", isCompleted: false, masteryScore: 50, masteryComponents: components, masteryCalculatedAt: "2026-09-01T08:00:00.000Z" } as never],
      }),
    );
    const [row2] = await db.sql.unsafe(`SELECT mastery_components::text AS t FROM user_topic_progress WHERE user_id = $1::uuid`, [v]);
    expect(viaImport).toHaveLength(1);
    expect(stateOf(viaImport[0]).masteryComponents).toEqual(digest(String(row2.t)));
    for (const n of [...(await outboxSizes(u)), ...(await outboxSizes(v))]) expect(n).toBeLessThanOrEqual(8192);
  });
});

// ---------------------------------------------------------------------------------------------------------
// SW4 live-lane fix: postgres.js types a positional parameter from the SERVER's ParameterDescription and serializes
// it with that type's serializer. For json/jsonb that serializer is JSON.stringify, so a string that is already JSON
// text, bound to `$N::jsonb` through `.unsafe()`, arrives DOUBLE-encoded (a jsonb string scalar) and
// `jsonb_array_elements_text` fails with "cannot extract elements from a scalar" on real PostgreSQL. The embedded
// lane's PGlite adapter (test-pg-helper) hands `.unsafe()` parameters straight to PGlite, whose jsonb serializer
// leaves strings as they are, so it could not see this. These tests reproduce the postgres.js typing on PGlite.
// ---------------------------------------------------------------------------------------------------------
describe("W7-P — positional parameters keep their meaning under postgres.js parameter typing (SW4 live-lane fix)", () => {
  /** postgres.js's OWN serializers by type OID (a lazy client: nothing connects). */
  const pgjs = postgres({ host: "127.0.0.1", port: 1, max: 1 });
  const serializers = pgjs.options.serializers as unknown as Record<number, (x: unknown) => string>;
  const OID: Record<string, number> = { json: 114, jsonb: 3802 };
  afterAll(async () => {
    await pgjs.end({ timeout: 0 });
  });

  /**
   * On the embedded engine: a `.unsafe()` that serializes each `$N` whose FIRST cast is `::json` / `::jsonb` with
   * postgres.js's serializer for that OID, as postgres.js does once the server describes the parameter as that type.
   * On live PostgreSQL the real postgres.js client is used as is.
   */
  function postgresJsTyped(sql: postgres.Sql): postgres.TransactionSql {
    // (`isRealPostgres` is true for PGlite too; the engine names the driver)
    if (db.engine === "live-pg") return sql as unknown as postgres.TransactionSql;
    const unsafe = (text: string, params: unknown[] = []) =>
      sql.unsafe(
        text,
        params.map((p, i) => {
          const cast = new RegExp(String.raw`\$${i + 1}(?!\d)::([a-z_]+)`).exec(text)?.[1];
          const oid = cast === undefined ? undefined : OID[cast];
          return oid === undefined || p === null ? p : serializers[oid](p);
        }) as never,
      );
    return { unsafe } as unknown as postgres.TransactionSql;
  }

  /**
   * On the embedded engine: the whole client (tagged templates, `.begin`, `.unsafe`, `.json`) under postgres.js's typing.
   * A tagged-template value is a PLAIN parameter whose type the server infers; when the SQL right after it is
   * `::json` / `::jsonb`, postgres.js serializes it with that type's serializer, so a string that is already JSON text
   * is encoded a SECOND time (a jsonb string scalar). A `sql.json(x)` value is typed by the client and encoded once,
   * which the embedded adapter already does. On live PostgreSQL the real postgres.js client is used as is.
   */
  function postgresJsTypedClient(sql: postgres.Sql): postgres.Sql {
    if (db.engine === "live-pg") return sql;
    const wrap = (inner: postgres.Sql): postgres.Sql => {
      const tag = (strings: TemplateStringsArray, ...values: postgres.ParameterOrFragment<never>[]) =>
        inner(
          strings,
          ...values.map((v, i) => {
            const cast = /^::(jsonb?)(?![a-z_])/.exec(strings[i + 1] ?? "")?.[1];
            return cast !== undefined && typeof v === "string" ? serializers[OID[cast]](v) : v;
          }),
        );
      const begin = (a: unknown, b?: unknown) => {
        const cb = (typeof a === "string" ? b : a) as (tx: postgres.Sql) => Promise<unknown>;
        const run = (tx: postgres.Sql) => cb(wrap(tx));
        return typeof a === "string" ? inner.begin(a, run as never) : inner.begin(run as never);
      };
      return Object.assign(tag, {
        json: inner.json,
        unsafe: postgresJsTyped(inner).unsafe,
        begin,
        end: inner.end,
      }) as unknown as postgres.Sql;
    };
    return wrap(sql);
  }

  it("mastery_components is stored as a jsonb OBJECT by updateMastery, runCronMastery and importBackup (never a JSON-text string scalar)", async () => {
    const typedRepos = createPostgresProgressRepositories(postgresJsTypedClient(db.sql));
    const components = { accuracy: 1, srLevel: 2, exam: null, weights: { ws: 1, wr: 0, wd: 0 } } as unknown as MasteryComponentsDto;
    const shapes = async (userId: string) =>
      db.sql.unsafe(`SELECT topic_id, jsonb_typeof(mastery_components) AS kind, mastery_components FROM user_topic_progress WHERE user_id = $1::uuid`, [userId]);

    const u = learner();
    await typedRepos.progress.updateMastery(u, "paragraf", 50, components);
    const [viaUpdate] = await shapes(u);
    expect(viaUpdate.kind).toBe("object");
    expect(parse(viaUpdate.mastery_components)).toEqual(components);

    const c = learner();
    await typedRepos.studySessions.createStudySession(c, session());
    await typedRepos.progress.runCronMastery(c);
    const viaCron = await shapes(c);
    expect(viaCron.length).toBeGreaterThan(0);
    for (const r of viaCron) expect(r.kind, String(r.topic_id)).toBe("object");

    const v = learner();
    await typedRepos.backup.importBackup(v, {
      userTopicProgress: [{ userId: v, topicId: "paragraf", isCompleted: false, masteryScore: 50, masteryComponents: components, masteryCalculatedAt: "2026-09-01T08:00:00.000Z" } as never],
    });
    const [viaImport] = await shapes(v);
    expect(viaImport.kind).toBe("object");
    expect(parse(viaImport.mastery_components)).toEqual(components);
  });

  it("the tagged-template emulation bites: a `${JSON.stringify(x)}::jsonb` value is stored as a jsonb string scalar, `sql.json(x)` as an object", async () => {
    const tx = postgresJsTypedClient(db.sql);
    const value = { a: 1 };
    const [doubled] = await tx`SELECT jsonb_typeof(${JSON.stringify(value)}::jsonb) AS kind`;
    const [once] = await tx`SELECT jsonb_typeof(${tx.json(value)}::jsonb) AS kind`;
    expect(doubled.kind).toBe("string");
    expect(once.kind).toBe("object");
  });

  it("readTopicProgressRows finds the listed topic keys (legacy keys with separators, quotes and non-ASCII)", async () => {
    const u = learner();
    const keys = ["paragraf", "a,b", 'tırnak "x"'];
    for (const k of keys) await repos.progress.updateMastery(u, k, 40);
    const rows = await readTopicProgressRows(postgresJsTyped(db.sql), u, [...keys, "yok"]);
    expect(rows.map((r) => r.topicKey).sort()).toEqual([...keys].sort());
  });

  it("the emulation bites: the pre-fix `$N::jsonb` binding of a JSON-text string fails exactly as on PG17", async () => {
    const tx = postgresJsTyped(db.sql);
    await expect(tx.unsafe(`SELECT jsonb_array_elements_text($1::jsonb) AS v`, [JSON.stringify(["paragraf"])])).rejects.toThrow(
      /cannot extract elements from a scalar/,
    );
    const ok = await tx.unsafe(`SELECT jsonb_array_elements_text($1::text::jsonb) AS v`, [JSON.stringify(["paragraf"])]);
    expect(ok.map((r) => r.v)).toEqual(["paragraf"]);
  });

  it("no W7-P events module binds a positional parameter directly as json/jsonb (JSON text goes through ::text::jsonb)", () => {
    const DIRECT_JSON_PARAM = /\$\d+::jsonb?\b/;
    const files = [
      "learning-fact-emitter.ts",
      "learning-fact-stream.ts",
      "materialize-topic-progress-changed.ts",
      "materialize-wrong-answer-changed.ts",
      "materialize-sr-review-recorded.ts",
      "materialize-study-session-state-changed.ts",
      "materialize-sr-item-state-changed.ts",
    ];
    for (const f of files) {
      const source = readFileSync(fileURLToPath(new URL(`../events/${f}`, import.meta.url)), "utf8");
      expect(DIRECT_JSON_PARAM.exec(source)?.[0], f).toBeUndefined();
    }
    // bite case: the pre-fix text is detected, the fixed text is not
    expect(DIRECT_JSON_PARAM.test("topic_id IN (SELECT jsonb_array_elements_text($2::jsonb))")).toBe(true);
    expect(DIRECT_JSON_PARAM.test("topic_id IN (SELECT jsonb_array_elements_text($2::text::jsonb))")).toBe(false);
  });
});
