/**
 * @fileoverview W7-P — lossless legacy values in the five Learning facts (WAVE7_EXECUTION_BRIEF T22, C31, D-W7-26; the
 * W4-N rule: any row the owner table can hold yields a contract-valid fact, and the owner write never fails).
 *
 * On the W4-N degradation fixtures (empty `ref_type` / `status`, a negative `lapse_count`, BC / `infinity` /
 * five-digit-year `next_review_date`) written through `recordReview`, `deleteWrongAnswer` and `importBackup`, and on an
 * import carrying unknown `status` / `result` / `difficulty` / `refType` codes, a `consecutive_correct` of −1, an
 * off-ladder step and a mastery score of 101 (pre-CHECK tables, emulated by dropping the two CHECKs in THIS file's
 * private database): every write commits as it does today and emits Ajv-valid facts carrying the RAW values and
 * `"UNREPRESENTABLE"`, and a fact's state equals W7-B's baseline row for the same learner in canonical mirror form
 * (T19), computed here with Node `crypto` — not with the production projection.
 */

import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ProgressImportRequest } from "@kpss/contracts";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { createLearningBaselineSource } from "../adapters/learning-baseline-source.js";
import type { ProgressRepositories } from "../domain/types.js";
import type { LearningBaselineLearner } from "../domain/learning-legacy-values.js";

type Json = Record<string, unknown>;
interface Fact {
  type: string;
  aggregateVersion: number;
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
  // a table created before `chk_sr_items_step` / `chk_progress_mastery_score` (every table is CREATE TABLE IF NOT
  // EXISTS) can violate them — emulated here, in this file's private database only
  await db.sql.unsafe(`ALTER TABLE sr_items DROP CONSTRAINT IF EXISTS chk_sr_items_step`);
  await db.sql.unsafe(`ALTER TABLE user_topic_progress DROP CONSTRAINT IF EXISTS chk_progress_mastery_score`);
  repos = createPostgresProgressRepositories(db.sql);
  const { resolveGraph } = await import("../../../../contracts/codegen/resolve.mjs");
  const { def } = await resolveGraph();
  ajvFor = (type) => def(FACT_SCHEMAS[type][0], FACT_SCHEMAS[type][1]) as ((v: unknown) => boolean) & { errors?: unknown };
});

afterAll(async () => {
  await db?.close();
});

// ---------------------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------------------

const sha256 = (text: string): string => createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
const digest = (text: string) => ({ sha256: sha256(text), length: Buffer.byteLength(text, "utf8") });
const digestOrNull = (text: string | null) => (text === null ? null : digest(text));
const leafCount = (v: unknown): number => (Array.isArray(v) ? v.reduce((n: number, e) => n + leafCount(e), 0) : 1);

async function facts(userId: string): Promise<Fact[]> {
  const rows = await db.sql<{ envelope: unknown }[]>`
    SELECT envelope FROM domain_outbox WHERE aggregate_type = 'learner_learning_facts' AND aggregate_id = ${userId}
  `;
  const all = rows.map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as Fact).sort((a, b) => a.aggregateVersion - b.aggregateVersion);
  all.forEach((f, i) => {
    const validate = ajvFor(f.type);
    expect(validate(f), `${f.type} #${i + 1} Ajv-valid: ${JSON.stringify(validate.errors)}`).toBe(true);
    expect(f.aggregateVersion).toBe(i + 1);
  });
  return all;
}

async function emittedBy(userId: string, write: () => Promise<unknown>): Promise<Fact[]> {
  const before = (await facts(userId)).length;
  await write();
  return (await facts(userId)).slice(before);
}

/** W7-B's baseline row set of ONE learner (all pages scanned). */
async function baselineOf(userId: string): Promise<LearningBaselineLearner> {
  const source = createLearningBaselineSource(db.sql);
  let after: string | undefined;
  for (;;) {
    const page = await source.getLearningBaselinePage({ afterUserId: after, limit: 20 });
    const hit = page.learners.find((l) => l.userId === userId);
    if (hit) return hit;
    if (page.nextAfterUserId === null) throw new Error(`learner ${userId} not in the baseline`);
    after = page.nextAfterUserId;
  }
}

/** Canonical mirror form (T19) of a baseline learner, keyed like the facts — computed here with Node crypto. */
function canonical(b: LearningBaselineLearner): Map<string, Json> {
  const out = new Map<string, Json>();
  for (const s of b.studySessions) {
    const { studySessionId, source, ...rest } = s;
    out.set(`study.session.state.changed:${studySessionId}`, { ...rest, source: digestOrNull(source) });
  }
  for (const w of b.wrongAnswers) {
    const { wrongAnswerId, source, correctReasoning, tags, ...rest } = w;
    out.set(`wrong.answer.changed:${wrongAnswerId}`, {
      ...rest,
      source: digestOrNull(source),
      correctReasoning: digest(correctReasoning),
      tags: { sha256: sha256(JSON.stringify(tags)), count: leafCount(tags) },
    });
  }
  for (const i of b.srItems) {
    const { reviewItemId, ...rest } = i;
    out.set(`sr.item.state.changed:${reviewItemId}`, rest);
  }
  for (const r of b.srReviews) {
    const { srReviewId, reviewItemId, ...review } = r;
    out.set(`sr.review.recorded:${srReviewId}`, { reviewItemId, ...review });
  }
  for (const t of b.topicProgress) {
    out.set(`topic.progress.changed:${t.topicKey}`, {
      isCompleted: t.isCompleted,
      masteryScore: t.masteryScore,
      masteryComponents: digestOrNull(t.masteryComponentsText),
      masteryCalculatedAt: t.masteryCalculatedAt,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    });
  }
  return out;
}

function factKey(f: Fact): string {
  const p = f.payload;
  return `${f.type}:${String(p.topicKey ?? p.studySessionId ?? p.wrongAnswerId ?? p.srReviewId ?? p.reviewItemId)}`;
}

/** The fact's state in the same canonical form (null for a tombstone / removal). */
function factState(f: Fact): Json | null {
  const p = f.payload;
  if (f.type === "sr.review.recorded") return p.change === "removed" ? null : { reviewItemId: p.reviewItemId, ...(p.review as Json) };
  return p.deleted === true ? null : (p.state as Json);
}

/** Replay the learner's whole stream into live states (removals delete). */
function replay(all: readonly Fact[]): Map<string, Json> {
  const live = new Map<string, Json>();
  for (const f of all) {
    const s = factState(f);
    if (s === null) live.delete(factKey(f));
    else live.set(factKey(f), s);
  }
  return live;
}

async function insertLegacyItem(userId: string, cols: { ref: string; status: string; lapse: number; topic: string | null; dateSql: string; step?: number; wrongAnswerId?: string }): Promise<string> {
  const id = randomUUID();
  // the date is a SQL literal (BC / five-digit years / infinity cannot travel as a driver parameter)
  await db.sql.unsafe(
    `INSERT INTO sr_items (id, user_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count)
     VALUES ($1::uuid, $2::uuid, $3, $4, $5::uuid, $6, ${cols.dateSql}, $7, $8)`,
    [id, userId, cols.ref, cols.topic, cols.wrongAnswerId ?? null, cols.step ?? 1, cols.status, cols.lapse],
  );
  return id;
}

// ---------------------------------------------------------------------------------------------------------
describe("W7-P T22 — W4-N degradation rows written through the legacy write paths", () => {
  it("recordReview over an empty ref_type, a negative lapse_count and an `infinity` date commits; the fact carries the raw values and equals the baseline row", async () => {
    const u = randomUUID();
    const id = await insertLegacyItem(u, { ref: "", status: "aktif", lapse: -5, topic: "", dateSql: "'infinity'::date" });
    const sibling = await insertLegacyItem(u, { ref: "konu", status: "", lapse: 0, topic: "t", dateSql: "'0044-03-15 BC'::date" });
    const emitted = await emittedBy(u, () => repos.sr.recordReview(u, id, "kismen", "2026-09-05"));
    expect(emitted.map((f) => f.type)).toEqual(["sr.item.state.changed", "sr.review.recorded"]);
    expect((emitted[0].payload.state as Json)).toMatchObject({ refType: "", topicId: "", lapseCount: -5, status: "aktif" });
    const base = canonical(await baselineOf(u));
    for (const f of emitted) expect(factState(f), factKey(f)).toEqual(base.get(factKey(f)));
    // the untouched sibling keeps its UNREPRESENTABLE date in the baseline; the owner rows are never modified
    expect(base.get(`sr.item.state.changed:${sibling}`)).toMatchObject({ status: "", nextReviewDate: "UNREPRESENTABLE" });
    const [row] = await db.sql`SELECT ref_type, lapse_count FROM sr_items WHERE id = ${id}::uuid`;
    expect([row.ref_type, Number(row.lapse_count)]).toEqual(["", -5]);
  });

  it("importBackup over items with five-digit-year / BC / infinity dates emits their removal; re-imported such dates are live states with UNREPRESENTABLE (never a tombstone)", async () => {
    const u = randomUUID();
    const future = await insertLegacyItem(u, { ref: "konu", status: "aktif", lapse: 0, topic: "t", dateSql: "'10000-01-01'::date" });
    const bc = await insertLegacyItem(u, { ref: "konu", status: "aktif", lapse: 0, topic: "t", dateSql: "'0044-03-15 BC'::date" });
    const payload: ProgressImportRequest = {
      srItems: [
        { id: future, userId: u, refType: "konu", topicId: "t", wrongAnswerId: null, currentStep: 1, nextReviewDate: "10000-01-01", status: "aktif", lapseCount: 0, createdAt: "2026-09-01T08:00:00.000Z" },
        { id: bc, userId: u, refType: "konu", topicId: "t", wrongAnswerId: null, currentStep: 1, nextReviewDate: "0044-03-15 BC", status: "aktif", lapseCount: 0, createdAt: "2026-09-01T08:00:00.000Z" },
        { id: randomUUID(), userId: u, refType: "konu", topicId: "t", wrongAnswerId: null, currentStep: 1, nextReviewDate: "infinity", status: "aktif", lapseCount: 0, createdAt: "2026-09-01T08:00:00.000Z" },
      ],
    };
    const emitted = await emittedBy(u, () => repos.backup.importBackup(u, payload));
    expect(emitted).toHaveLength(5); // 2 removals (each followed by its state) + 1 new state
    const states = emitted.filter((f) => f.payload.deleted === false);
    expect(states).toHaveLength(3);
    for (const s of states) expect((s.payload.state as Json).nextReviewDate).toBe("UNREPRESENTABLE");
    expect(replay(await facts(u))).toEqual(canonical(await baselineOf(u)));
  });

  it("deleteWrongAnswer over a linked legacy item (empty status, BC date) and a legacy review code commits and emits valid removals", async () => {
    const u = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(u, {
      subjectId: "matematik",
      topicId: "temel-kavramlar",
      mistakeReason: "x",
      correctReasoning: "y",
      tags: [],
    });
    const legacy = await insertLegacyItem(u, { ref: "yanlis", status: "", lapse: -2, topic: null, dateSql: "'0044-03-15 BC'::date", wrongAnswerId: waId });
    await db.sql`
      INSERT INTO sr_reviews (id, user_id, sr_item_id, result, step_before, step_after)
      VALUES (${randomUUID()}::uuid, ${u}::uuid, ${legacy}::uuid, '', -1, 32767)
    `;
    const emitted = await emittedBy(u, () => repos.wrongAnswers.deleteWrongAnswer(u, waId));
    expect(emitted.map((f) => f.type)).toEqual(["sr.review.recorded", "sr.item.state.changed", "sr.item.state.changed", "wrong.answer.changed"]);
    expect(emitted.every((f) => factState(f) === null)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W7-P T22 — an import carrying unknown codes and out-of-CHECK values commits as today and emits them exactly", () => {
  it("unknown status / result / difficulty / refType, consecutive_correct −1, an off-ladder step and a mastery score of 101", async () => {
    const u = randomUUID();
    const wa = randomUUID();
    const item = randomUUID();
    const payload: ProgressImportRequest = {
      userTopicProgress: [{ userId: u, topicId: "paragraf", isCompleted: true, masteryScore: 101, masteryComponents: null, masteryCalculatedAt: null } as never],
      wrongAnswers: [
        {
          id: wa, userId: u, subjectId: "matematik", topicId: "kumeler", photoPath: "p/x.webp", source: "çok uzun olmayan kaynak", difficulty: "çok-zor" as never,
          mistakeReason: "bilinmeyen", correctReasoning: "gerekçe", tags: ["a", "b", "c"], status: "beklemede" as never, consecutiveCorrect: -1, examId: null,
          createdAt: "2026-09-01T08:00:00.123456Z", updatedAt: "2026-09-02T08:00:00.000Z",
        },
      ],
      srItems: [
        { id: item, userId: u, refType: "zzz" as never, topicId: null, wrongAnswerId: wa, currentStep: 2 as never, nextReviewDate: "2026-09-10", status: "bilinmez" as never, lapseCount: -5, createdAt: "2026-09-01T08:00:00.000Z" },
      ],
      srReviews: [
        { id: randomUUID(), userId: u, srItemId: item, reviewedAt: "2026-09-02T08:00:00.000Z", result: "bilinmez", stepBefore: -3, stepAfter: 2 },
      ],
      studySessions: [
        { id: randomUUID(), userId: u, date: "2026-09-01", subjectId: "matematik", topicId: "kumeler", taskId: null, questionCount: 0, correct: 0, wrong: 0, blank: 0, durationMin: null, source: "ss", createdAt: "2026-09-01T08:00:00.000Z" },
      ],
    };
    const res = await repos.backup.importBackup(u, payload);
    expect(res.success).toBe(true);
    const all = await facts(u);
    expect(all).toHaveLength(5);
    const byType = new Map(all.map((f) => [f.type, f.payload]));
    expect((byType.get("topic.progress.changed")!.state as Json).masteryScore).toBe(101);
    expect((byType.get("wrong.answer.changed")!.state as Json)).toMatchObject({ difficulty: "çok-zor", status: "beklemede", consecutiveCorrect: -1, hasPhoto: true });
    expect((byType.get("sr.item.state.changed")!.state as Json)).toMatchObject({ refType: "zzz", status: "bilinmez", currentStep: 2, lapseCount: -5 });
    expect((byType.get("sr.review.recorded")!.review as Json)).toMatchObject({ result: "bilinmez", stepBefore: -3, stepAfter: 2 });
    // snapshot@W == replay(1..W) in canonical mirror form: every fact state equals B's baseline row
    expect(replay(all)).toEqual(canonical(await baselineOf(u)));
  });
});
