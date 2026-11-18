/* eslint-disable @typescript-eslint/no-explicit-any -- the predicate vectors mutate an untyped page */
/**
 * W7-B — the ONE T22 projection (`domain/learning-legacy-values.ts`; WAVE7_EXECUTION_BRIEF T19, T22, C31, C32).
 *
 * The SQL renderings run on a real PostgreSQL engine (embedded PG16 under `npm test`, or the database of
 * `TEST_PROGRESS_DATABASE_URL`); they are value checks, not concurrency proofs (the PG17 lane covers those in
 * `learning-baseline.live-pg.test.ts`). Digests are checked against an independent Node `crypto` computation.
 */

import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import {
  isLearningBaselinePage,
  isLegacyTags,
  LEGACY_UNREPRESENTABLE,
  LegacyValueError,
  legacyCode24,
  legacyDate,
  legacyDateSql,
  legacyKey128,
  legacySmallint,
  legacySrItemSelectSql,
  legacySrReviewSelectSql,
  legacyStudySessionSelectSql,
  legacyTimestamp,
  legacyTimestampSql,
  legacyTopicProgressSelectSql,
  legacyWrongAnswerSelectSql,
  masteryComponentsDigest,
  masteryComponentsTextSql,
  srItemFactState,
  srReviewFactReview,
  studySessionFactState,
  tagsDigest,
  textDigest,
  toBaselineSrItem,
  toBaselineSrReview,
  toBaselineStudySession,
  toBaselineTopicProgress,
  toBaselineWrongAnswer,
  topicProgressFactState,
  wrongAnswerFactState,
} from "../domain/learning-legacy-values.js";

const sha = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");

let db: TestPostgresInstance;

beforeAll(async () => {
  db = await createTestProgressDatabase();
});
afterAll(async () => {
  await db?.close();
});

async function one(text: string): Promise<Record<string, unknown>> {
  const rows = (await db.sql.unsafe(text)) as unknown as Record<string, unknown>[];
  expect(rows).toHaveLength(1);
  return rows[0];
}

describe("T22 c — DATE projection (computed in SQL, fixed width, token for no ISO form)", () => {
  it.each([
    ["DATE '2026-09-10'", "2026-09-10"],
    ["DATE '0001-01-01'", "0001-01-01"],
    ["DATE '9999-12-31'", "9999-12-31"],
    ["'0044-03-15 BC'::date", LEGACY_UNREPRESENTABLE],
    ["'10000-01-01'::date", LEGACY_UNREPRESENTABLE],
    ["'infinity'::date", LEGACY_UNREPRESENTABLE],
    ["'-infinity'::date", LEGACY_UNREPRESENTABLE],
    ["NULL::date", null],
  ])("%s → %s", async (literal, expected) => {
    const row = await one(`SELECT ${legacyDateSql("d")} AS v FROM (SELECT ${literal} AS d) t`);
    expect(row.v).toBe(expected);
  });
});

describe("T22 c — TIMESTAMPTZ projection (UTC, microseconds, independent of TimeZone and DateStyle)", () => {
  it.each([
    ["TIMESTAMPTZ '2025-02-10 08:00:00.123456+00'", "2025-02-10T08:00:00.123456Z"],
    ["TIMESTAMPTZ '2025-02-10 11:00:00+03'", "2025-02-10T08:00:00.000000Z"],
    ["TIMESTAMPTZ '2025-02-10 08:00:00.5+00'", "2025-02-10T08:00:00.500000Z"],
    ["TIMESTAMPTZ '0001-01-01 00:00:00+00'", "0001-01-01T00:00:00.000000Z"],
    ["TIMESTAMPTZ '9999-12-31 23:59:59.999999+00'", "9999-12-31T23:59:59.999999Z"],
    ["'infinity'::timestamptz", LEGACY_UNREPRESENTABLE],
    ["'-infinity'::timestamptz", LEGACY_UNREPRESENTABLE],
    ["'10000-01-01 00:00:00+00'::timestamptz", LEGACY_UNREPRESENTABLE],
    ["'0044-03-15 00:00:00+00 BC'::timestamptz", LEGACY_UNREPRESENTABLE],
    ["NULL::timestamptz", null],
  ])("%s → %s", async (literal, expected) => {
    const row = await one(`SELECT ${legacyTimestampSql("t")} AS v FROM (SELECT ${literal} AS t) x`);
    expect(row.v).toBe(expected);
  });

  it("the session TimeZone and DateStyle do not change the rendering", async () => {
    const out = (await db.sql.begin(async (tx) => {
      await tx.unsafe("SET LOCAL TimeZone = 'Asia/Istanbul'");
      await tx.unsafe("SET LOCAL DateStyle = 'SQL, DMY'");
      return tx.unsafe(
        `SELECT ${legacyTimestampSql("t")} AS ts, ${legacyDateSql("d")} AS d FROM (SELECT TIMESTAMPTZ '2025-02-10 08:00:00.000001+00' AS t, DATE '2025-02-10' AS d) x`,
      );
    })) as unknown as Array<{ ts: string; d: string }>;
    expect(out[0]).toEqual({ ts: "2025-02-10T08:00:00.000001Z", d: "2025-02-10" });
  });

  it("refuses an unsafe column reference (the select lists are SQL text)", () => {
    expect(() => legacyDateSql("d; DROP TABLE x")).toThrow(/unsafe column/);
    expect(() => legacyTimestampSql("t)")).toThrow(/unsafe column/);
    expect(() => masteryComponentsTextSql("a.b.c")).toThrow(/unsafe column/);
  });
});

describe("T22 a/b — open codes, keys and SMALLINTs are exact; anything outside the column domain fails closed", () => {
  it("LegacyCode24: raw value of 0–24 code points (4-byte included), empty and unknown values accepted", () => {
    for (const v of ["", "konu", "bilinmeyen-durum", "𝒜".repeat(24)]) expect(legacyCode24("f", v)).toBe(v);
    expect(() => legacyCode24("f", "𝒜".repeat(25))).toThrow(LegacyValueError);
    expect(() => legacyCode24("f", null)).toThrow(LegacyValueError);
    expect(legacyKey128("f", "a".repeat(128))).toHaveLength(128);
    expect(() => legacyKey128("f", "a".repeat(129))).toThrow(LegacyValueError);
  });

  it("LegacySmallint: the full −32 768..32 767 range, no ladder or score CHECK assumed", () => {
    for (const v of [-32768, -5, 0, 2, 101, 32767]) expect(legacySmallint("f", v)).toBe(v);
    for (const v of [32768, -32769, 1.5, Number.NaN, null, "x"]) expect(() => legacySmallint("f", v)).toThrow(LegacyValueError);
  });

  it("projected dates / timestamps only: a raw driver Date or a millisecond timestamp is refused", () => {
    expect(legacyDate("f", "UNREPRESENTABLE")).toBe("UNREPRESENTABLE");
    expect(() => legacyDate("f", new Date())).toThrow(LegacyValueError);
    expect(() => legacyDate("f", "10000-01-01")).toThrow(LegacyValueError);
    expect(legacyTimestamp("f", "2025-02-10T08:00:00.000000Z")).toBe("2025-02-10T08:00:00.000000Z");
    expect(() => legacyTimestamp("f", "2025-02-10T08:00:00.000Z")).toThrow(LegacyValueError);
  });
});

describe("T19 — digests equal an independent Node crypto computation", () => {
  it.each([
    ["empty", ""],
    ["Turkish multi-byte", "Çalışma kaydı: ğüşöıİ — doğru akıl yürütme"],
    ["64 KiB", "ş".repeat(32 * 1024)],
  ])("TextDigest of %s text", (_label, text) => {
    expect(textDigest(text)).toEqual({ sha256: sha(text), length: Buffer.byteLength(text, "utf8") });
  });

  it("TagsDigest = sha256 of the canonical JSON array (order kept) + count", () => {
    expect(tagsDigest(["sayılar", "dikkat"])).toEqual({ sha256: sha('["sayılar","dikkat"]'), count: 2 });
    expect(tagsDigest([])).toEqual({ sha256: sha("[]"), count: 0 });
    expect(tagsDigest(["b", "a"]).sha256).not.toBe(tagsDigest(["a", "b"]).sha256);
  });

  it("TagsDigest of NULL elements and multi-dimensional tags: exact, count = leaf count, NULL never equal to the text \"NULL\"", () => {
    expect(tagsDigest([null, "x"])).toEqual({ sha256: sha('[null,"x"]'), count: 2 });
    expect(tagsDigest([["a", "b"], ["c", null]])).toEqual({ sha256: sha('[["a","b"],["c",null]]'), count: 4 });
    expect(tagsDigest([null]).sha256).not.toBe(tagsDigest(["NULL"]).sha256);
    expect(tagsDigest([["a", "b"]]).sha256).not.toBe(tagsDigest(["a", "b"]).sha256);
  });

  it.each<[string, unknown, boolean]>([
    ["a flat text array", ["a", "b"], true],
    ["the empty array", [], true],
    ["NULL elements", [null, "x", null], true],
    ["a rectangular 2-D array", [["a", null], ["c", "d"]], true],
    ["a 6-D array", [[[[[["a"]]]]]], true],
    ["a 7-D array (above MAXDIM)", [[[[[[["a"]]]]]]], false],
    ["a ragged 2-D array", [["a", "b"], ["c"]], false],
    ["mixed depth", ["a", ["b"]], false],
    ["a nested empty array", [[]], false],
    ["a number element", ["a", 1], false],
    ["an object element", [{}], false],
    ["not an array", "{a,b}", false],
  ])("isLegacyTags: %s", (_label, value, expected) => {
    expect(isLegacyTags(value)).toBe(expected);
  });

  it("every tags value a TEXT[] column holds projects to a valid value (W4-N rule: no row fails the read)", async () => {
    const cases: Array<[string, unknown]> = [
      ["ARRAY[NULL, 'x', 'NULL']::text[]", [null, "x", "NULL"]],
      ["'{{a,b},{c,NULL}}'::text[]", [["a", "b"], ["c", null]]],
      ["'[0:1]={a,b}'::text[]", ["a", "b"]],
      ["'[2:2][1:2]={{\"q,\\\"r\",NULL}}'::text[]", [['q,"r', null]]],
      ["'{}'::text[]", []],
    ];
    for (const [literal, expected] of cases) {
      const u = randomUUID();
      const wa = randomUUID();
      await db.sql.unsafe(
        `INSERT INTO wrong_answers (id, user_id, subject_id, topic_id, mistake_reason, correct_reasoning, tags) VALUES ($1::uuid, $2::uuid, 'turkce', 'paragraf', 'm', 'r', ${literal})`,
        [wa, u],
      );
      const w = toBaselineWrongAnswer(await one(`SELECT ${legacyWrongAnswerSelectSql()} FROM wrong_answers WHERE id = '${wa}'::uuid`));
      expect(w.tags, literal).toEqual(expected);
      expect(wrongAnswerFactState(w).tags, literal).toEqual(tagsDigest(expected as never));
    }
  });

  it("a tags value outside the TEXT[] domain fails closed (a driver / projection bug, never legacy data)", () => {
    const row = (tags: unknown) => ({
      id: randomUUID(), subject_id: "s", topic_id: "t", has_photo: false, source: null, difficulty: "orta", mistake_reason: "m",
      correct_reasoning: "r", tags, status: "acik", consecutive_correct: 0, exam_id: null,
      created_at: "2025-01-01T00:00:00.000000Z", updated_at: "2025-01-01T00:00:00.000000Z",
    });
    expect(() => toBaselineWrongAnswer(row(["a"]))).toThrow(LegacyValueError); // unprojected driver array
    expect(() => toBaselineWrongAnswer(row(null))).toThrow(LegacyValueError);
    expect(() => toBaselineWrongAnswer(row("{a,b}"))).toThrow(LegacyValueError);
    expect(() => toBaselineWrongAnswer(row('[["a"],"b"]'))).toThrow(LegacyValueError);
    expect(toBaselineWrongAnswer(row('[null, "x"]')).tags).toEqual([null, "x"]);
  });

  it("the mastery_components digest is over PostgreSQL's `::text` rendering, read exactly as the baseline reads it", async () => {
    const u = randomUUID();
    const components = { sessionCount: 3, accuracy: 0.7, "ağırlık": "yüksek", nested: { z: [1, 2], a: null } };
    await db.sql.unsafe(
      `INSERT INTO user_topic_progress (user_id, topic_id, mastery_score, mastery_components) VALUES ($1::uuid, 'paragraf', 40, $2::jsonb)`,
      [u, JSON.stringify(components)],
    );
    const row = await one(`SELECT ${legacyTopicProgressSelectSql()} FROM user_topic_progress WHERE user_id = '${u}'::uuid`);
    const [{ rendering }] = (await db.sql.unsafe(`SELECT mastery_components::text AS rendering FROM user_topic_progress WHERE user_id = $1::uuid`, [u])) as unknown as Array<{ rendering: string }>;
    expect(row.mastery_components_text).toBe(rendering);
    // PostgreSQL's jsonb text form (key order by length then bytes, ", " / ": " separators), not JS JSON.stringify
    expect(rendering).not.toBe(JSON.stringify(components));
    const baseline = toBaselineTopicProgress(row);
    expect(baseline.masteryComponentsText).toBe(rendering);
    expect(masteryComponentsDigest(rendering)).toEqual({ sha256: sha(rendering), length: Buffer.byteLength(rendering, "utf8") });
    expect(topicProgressFactState(baseline).masteryComponents).toEqual(masteryComponentsDigest(rendering));
    expect(masteryComponentsDigest(null)).toBeNull();
  });
});

describe("the five row projections: baseline form (raw) and fact form (digests) agree field by field", () => {
  it("degraded and unknown legacy values travel exactly; free text becomes a digest only in the fact form", async () => {
    const u = randomUUID();
    const wa = randomUUID();
    const sr = randomUUID();
    const rv = randomUUID();
    const ss = randomUUID();
    await db.sql.unsafe(
      `INSERT INTO wrong_answers (id, user_id, subject_id, topic_id, photo_path, source, difficulty, mistake_reason, correct_reasoning, tags, status, consecutive_correct, created_at, updated_at)
       VALUES ($1::uuid, $2::uuid, 'turkce', '', '', NULL, '', 'neden', 'Gerekçe ç', ARRAY['x','ğ'], 'gizemli', -1, TIMESTAMPTZ '2025-01-01 00:00:00.000001+00', 'infinity')`,
      [wa, u],
    );
    await db.sql.unsafe(
      `INSERT INTO sr_items (id, user_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count, created_at, updated_at)
       VALUES ($1::uuid, $2::uuid, '', NULL, $3::uuid, 7, '0044-03-15 BC'::date, '', -5, TIMESTAMPTZ '2025-01-02 00:00:00+00', TIMESTAMPTZ '2025-01-02 00:00:00+00')`,
      [sr, u, wa],
    );
    await db.sql.unsafe(
      `INSERT INTO sr_reviews (id, user_id, sr_item_id, reviewed_at, result, step_before, step_after) VALUES ($1::uuid, $2::uuid, $3::uuid, TIMESTAMPTZ '2025-01-03 00:00:00+00', 'belki', 30, -2)`,
      [rv, u, sr],
    );
    await db.sql.unsafe(
      `INSERT INTO study_sessions (id, user_id, date, subject_id, topic_id, question_count, correct, wrong, blank, duration_min, source, created_at)
       VALUES ($1::uuid, $2::uuid, '10000-01-01'::date, 'matematik', 'temel-kavramlar', 3, 1, 1, 1, NULL, 'Kaynak ş', TIMESTAMPTZ '2025-01-04 00:00:00+00')`,
      [ss, u],
    );

    const w = toBaselineWrongAnswer(await one(`SELECT ${legacyWrongAnswerSelectSql("w")} FROM wrong_answers w WHERE w.id = '${wa}'::uuid`));
    expect(w).toEqual({
      wrongAnswerId: wa,
      subjectId: "turkce",
      topicId: "",
      hasPhoto: true,
      source: null,
      difficulty: "",
      mistakeReason: "neden",
      correctReasoning: "Gerekçe ç",
      tags: ["x", "ğ"],
      status: "gizemli",
      consecutiveCorrect: -1,
      examId: null,
      createdAt: "2025-01-01T00:00:00.000001Z",
      updatedAt: LEGACY_UNREPRESENTABLE,
    });
    expect(wrongAnswerFactState(w)).toEqual({
      subjectId: "turkce",
      topicId: "",
      source: null,
      difficulty: "",
      mistakeReason: "neden",
      correctReasoning: { sha256: sha("Gerekçe ç"), length: Buffer.byteLength("Gerekçe ç") },
      tags: { sha256: sha('["x","ğ"]'), count: 2 },
      status: "gizemli",
      consecutiveCorrect: -1,
      examId: null,
      hasPhoto: true,
      createdAt: "2025-01-01T00:00:00.000001Z",
      updatedAt: LEGACY_UNREPRESENTABLE,
    });

    const s = toBaselineSrItem(await one(`SELECT ${legacySrItemSelectSql()} FROM sr_items WHERE id = '${sr}'::uuid`));
    expect(s).toMatchObject({ reviewItemId: sr, refType: "", status: "", lapseCount: -5, currentStep: 7, nextReviewDate: LEGACY_UNREPRESENTABLE, topicId: null, wrongAnswerId: wa });
    expect(srItemFactState(s)).toEqual({
      refType: "",
      topicId: null,
      wrongAnswerId: wa,
      currentStep: 7,
      nextReviewDate: LEGACY_UNREPRESENTABLE,
      status: "",
      lapseCount: -5,
      createdAt: "2025-01-02T00:00:00.000000Z",
      updatedAt: "2025-01-02T00:00:00.000000Z",
    });

    const r = toBaselineSrReview(await one(`SELECT ${legacySrReviewSelectSql()} FROM sr_reviews WHERE id = '${rv}'::uuid`));
    expect(r).toEqual({ srReviewId: rv, reviewItemId: sr, result: "belki", stepBefore: 30, stepAfter: -2, reviewedAt: "2025-01-03T00:00:00.000000Z" });
    expect(srReviewFactReview(r)).toEqual({ result: "belki", stepBefore: 30, stepAfter: -2, reviewedAt: "2025-01-03T00:00:00.000000Z" });

    const st = toBaselineStudySession(await one(`SELECT ${legacyStudySessionSelectSql()} FROM study_sessions WHERE id = '${ss}'::uuid`));
    expect(st).toMatchObject({ studySessionId: ss, date: LEGACY_UNREPRESENTABLE, durationMin: null, source: "Kaynak ş", taskId: null });
    expect(studySessionFactState(st).source).toEqual({ sha256: sha("Kaynak ş"), length: Buffer.byteLength("Kaynak ş") });
    expect(studySessionFactState(st).date).toBe(LEGACY_UNREPRESENTABLE);
  });
});

describe("the baseline page predicate (closed objects, T22 types, DDL nullability)", () => {
  const learner = () => ({
    userId: "a7000000-0000-4000-8000-00000000000a",
    watermark: { studySessionStream: 0, reviewItemStream: 0, learningFactStream: 0 },
    studySessions: [],
    wrongAnswers: [
      {
        wrongAnswerId: "a7e00000-0000-4000-8000-000000000001", subjectId: "turkce", topicId: "", hasPhoto: false, source: null, difficulty: "",
        mistakeReason: "m", correctReasoning: "r", tags: [], status: "gizemli", consecutiveCorrect: -1, examId: null,
        createdAt: "2025-01-01T00:00:00.000000Z", updatedAt: LEGACY_UNREPRESENTABLE,
      },
    ],
    srItems: [],
    srReviews: [],
    topicProgress: [],
  });

  it("accepts a well-formed page with open codes and UNREPRESENTABLE tokens", () => {
    expect(isLearningBaselinePage({ learners: [learner()], nextAfterUserId: null })).toBe(true);
  });

  it("accepts NULL-element and multi-dimensional tags (values the TEXT[] column holds)", () => {
    const l = learner();
    l.wrongAnswers[0].tags = [["a", null], ["NULL", "b"]] as never;
    expect(isLearningBaselinePage({ learners: [l], nextAfterUserId: null })).toBe(true);
  });

  it.each([
    ["an extra key", (p: Record<string, any>) => { p.learners[0].wrongAnswers[0].photoPath = "x"; }],
    ["a null difficulty (NOT NULL column)", (p: Record<string, any>) => { p.learners[0].wrongAnswers[0].difficulty = null; }],
    ["a null correctReasoning (NOT NULL column)", (p: Record<string, any>) => { p.learners[0].wrongAnswers[0].correctReasoning = null; }],
    ["a 25-code-point code", (p: Record<string, any>) => { p.learners[0].wrongAnswers[0].status = "a".repeat(25); }],
    ["a millisecond-only timestamp", (p: Record<string, any>) => { p.learners[0].wrongAnswers[0].createdAt = "2025-01-01T00:00:00.000Z"; }],
    ["a SMALLINT overflow", (p: Record<string, any>) => { p.learners[0].wrongAnswers[0].consecutiveCorrect = 32768; }],
    ["a missing watermark position", (p: Record<string, any>) => { delete p.learners[0].watermark.learningFactStream; }],
    ["a preparation key", (p: Record<string, any>) => { p.learners[0].preparation = "x"; }],
    ["learners out of order", (p: Record<string, any>) => { p.learners.push({ ...learner(), userId: "07000000-0000-4000-8000-00000000000a" }); }],
    ["ragged tags", (p: Record<string, any>) => { p.learners[0].wrongAnswers[0].tags = [["a"], ["b", "c"]]; }],
    ["a non-text tag", (p: Record<string, any>) => { p.learners[0].wrongAnswers[0].tags = [1]; }],
  ])("rejects %s", (_label, mutate) => {
    const page = { learners: [learner()], nextAfterUserId: null } as Record<string, any>;
    mutate(page);
    expect(isLearningBaselinePage(page)).toBe(false);
  });
});
