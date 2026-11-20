/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N", C22, D-W7-12) — the read-only Progress topic reference census: every seeded
 * class counted exactly, one `REPEATABLE READ READ ONLY` snapshot (writes rejected), and no seeded learner id, row id or
 * row value anywhere in the output.
 *
 * The classification half always runs. The database half runs on the W7 live PostgreSQL 17 lane only
 * (`W7_LIVE_PG_REQUIRED=1 W7_PROGRESS_LIVE_PG_URL=<PG17 admin URL>`; T17 — unset → that describe is skipped, which is
 * evidence of nothing), on a scratch database with the real Progress migrations applied.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CANONICAL_TOPICS } from "@kpss/curriculum";
import {
  buildCanonicalTopicIndex,
  buildTopicReferenceCensus,
  classifyTopicReference,
  formatTopicReferenceCensus,
  selectStrictGroups,
  type TopicReferenceGroup,
  type WrongAnswerLink,
} from "@/lib/migration/learning/topic-reference-census";
import {
  createProgressScratchDatabase,
  W7_LIVE_PG_REQUIRED,
  type ProgressScratchDatabase,
} from "../../services/progress-api/src/__tests__/support/w7-live-pg-lane";
import { readTopicReferenceCensus, withReadOnlySnapshot } from "../../scripts/learning/lib/topic-reference-census-sql";
import { runCensusCli } from "../../scripts/learning/progress-topic-reference-census";

const index = buildCanonicalTopicIndex(CANONICAL_TOPICS);
const UUID_ANYWHERE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

describe("W7-N topic reference census — classification (pure)", () => {
  const g = (
    dataset: TopicReferenceGroup["dataset"],
    topicRef: string | null,
    subjectRef: string | null = null,
    refType: string | null = null,
    wrongAnswerLink: WrongAnswerLink | null = dataset === "sr_items" ? (refType === "yanlis" ? "OWN" : "NONE") : null,
  ): TopicReferenceGroup => ({ dataset, topicRef, subjectRef, refType, wrongAnswerLink, rows: 1 });

  it("classifies canonical keys, legacy UUIDs, unknown strings and NULL review-item topics", () => {
    expect(index.totalKeys).toBe(104);
    expect(classifyTopicReference(g("study_sessions", "sozcukte-anlam", "turkce"), index)).toEqual({ cls: "CANONICAL_KEY", subjectMismatch: false, guncel: false });
    expect(classifyTopicReference(g("study_sessions", "sozcukte-anlam", "matematik"), index).subjectMismatch).toBe(true);
    expect(classifyTopicReference(g("wrong_answers", "sozcukte-anlam", null), index).subjectMismatch).toBe(true);
    expect(classifyTopicReference(g("user_topic_progress", "sozcukte-anlam"), index).subjectMismatch).toBe(false); // no subject column
    expect(classifyTopicReference(g("user_topic_progress", "onemli-gunler-mevzuat"), index).guncel).toBe(true);
    expect(classifyTopicReference(g("sr_items", randomUUID().toUpperCase(), null, "konu"), index).cls).toBe("LEGACY_UUID");
    expect(classifyTopicReference(g("study_sessions", "", "turkce"), index).cls).toBe("UNKNOWN_STRING");
    expect(classifyTopicReference(g("study_sessions", "Sozcukte-Anlam", "turkce"), index).cls).toBe("UNKNOWN_STRING"); // exact keys only
    expect(classifyTopicReference(g("sr_items", null, null, "konu"), index).cls).toBe("KONU_NULL");
    expect(classifyTopicReference(g("sr_items", null, null, "yanlis"), index).cls).toBe("NULL_NOT_KONU");
  });

  it("classifies the structural review-item shapes the backfill quarantines, whatever the topic (LearningBackfillService.invalidSrItem)", () => {
    // unknown ref_type (exact, case-sensitive), with or without a topic
    for (const refType of ["", "Konu", "YANLIS", "deneme", null]) {
      expect(classifyTopicReference(g("sr_items", null, null, refType, "NONE"), index).cls).toBe("UNKNOWN_REF_TYPE");
      expect(classifyTopicReference(g("sr_items", "sozcukte-anlam", null, refType, "OWN"), index).cls).toBe("UNKNOWN_REF_TYPE");
    }
    // yanlis without a wrong answer / with one that is not the learner's own
    expect(classifyTopicReference(g("sr_items", null, null, "yanlis", "NONE"), index).cls).toBe("YANLIS_WITHOUT_WRONG_ANSWER");
    expect(classifyTopicReference(g("sr_items", "sozcukte-anlam", null, "yanlis", "NONE"), index).cls).toBe("YANLIS_WITHOUT_WRONG_ANSWER");
    expect(classifyTopicReference(g("sr_items", null, null, "yanlis", "UNKNOWN"), index).cls).toBe("UNKNOWN_WRONG_ANSWER");
    expect(classifyTopicReference(g("sr_items", null, null, "yanlis", null), index).cls).toBe("UNKNOWN_WRONG_ANSWER"); // missing fact: fail closed
    // a valid yanlis item that carries a topic is classified by it; a valid konu item ignores the wrong-answer link
    expect(classifyTopicReference(g("sr_items", "sozcukte-anlam", null, "yanlis", "OWN"), index).cls).toBe("CANONICAL_KEY");
    expect(classifyTopicReference(g("sr_items", "eski-konu", null, "yanlis", "OWN"), index).cls).toBe("UNKNOWN_STRING");
    expect(classifyTopicReference(g("sr_items", "sozcukte-anlam", null, "konu", "UNKNOWN"), index).cls).toBe("CANONICAL_KEY");
    // every structural class fails --strict
    const structural = [g("sr_items", null, null, "deneme", "NONE"), g("sr_items", null, null, "yanlis", "NONE"), g("sr_items", null, null, "yanlis", "UNKNOWN")];
    expect(selectStrictGroups(structural, index)).toHaveLength(3);
    const report = buildTopicReferenceCensus(
      { groups: structural, learnersByDataset: { study_sessions: 0, wrong_answers: 0, sr_items: 1, user_topic_progress: 0, sr_reviews: 0 }, learnersTotal: 1, reviewRows: 0, orphanReviews: 0, learnersWithStrictClass: 1 },
      index,
    );
    expect(report.datasets.sr_items).toMatchObject({ rows: 3, unknownRefType: 1, yanlisWithoutWrongAnswer: 1, unknownWrongAnswer: 1, nullNotKonu: 0 });
    expect(report.strict).toMatchObject({ offendingRows: 3, wouldFail: true });
  });

  it("strict fails only on quarantine classes and orphan reviews; a clean census does not fail", () => {
    const clean = buildTopicReferenceCensus(
      {
        groups: [g("study_sessions", "sozcukte-anlam", "turkce"), g("sr_items", null, null, "yanlis")],
        learnersByDataset: { study_sessions: 1, wrong_answers: 0, sr_items: 1, user_topic_progress: 0, sr_reviews: 0 },
        learnersTotal: 1,
        reviewRows: 0,
        orphanReviews: 0,
        learnersWithStrictClass: 0,
      },
      index,
    );
    expect(clean.strict).toEqual({
      classes: ["LEGACY_UUID", "UNKNOWN_STRING", "KONU_NULL", "UNKNOWN_REF_TYPE", "YANLIS_WITHOUT_WRONG_ANSWER", "UNKNOWN_WRONG_ANSWER", "ORPHAN_REVIEW"],
      offendingRows: 0,
      wouldFail: false,
    });
    const orphanOnly = buildTopicReferenceCensus(
      { groups: [], learnersByDataset: { study_sessions: 0, wrong_answers: 0, sr_items: 0, user_topic_progress: 0, sr_reviews: 1 }, learnersTotal: 1, reviewRows: 1, orphanReviews: 1, learnersWithStrictClass: 1 },
      index,
    );
    expect(orphanOnly.strict.wouldFail).toBe(true);
    expect(selectStrictGroups([g("study_sessions", "x", "turkce"), g("study_sessions", "sozcukte-anlam", "matematik")], index)).toHaveLength(1);
  });

  it("refuses to format a report that would print an identifier", () => {
    const report = buildTopicReferenceCensus(
      { groups: [], learnersByDataset: { study_sessions: 0, wrong_answers: 0, sr_items: 0, user_topic_progress: 0, sr_reviews: 0 }, learnersTotal: 0, reviewRows: 0, orphanReviews: 0, learnersWithStrictClass: 0 },
      index,
    );
    expect(() => formatTopicReferenceCensus({ ...report, census: randomUUID() } as never)).toThrow(/identifier/);
    expect(UUID_ANYWHERE.test(formatTopicReferenceCensus(report))).toBe(false);
  });
});

describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-N topic reference census — PostgreSQL 17 lane", () => {
  let db: ProgressScratchDatabase;
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "w7n-census-"));
  const users = Array.from({ length: 6 }, () => randomUUID());
  const [u1, u2, u3, u4, u5, u6] = users;
  const legacyTopicA = randomUUID();
  const legacyTopicB = randomUUID();
  const unknownTopic = "eski-konu-silinmis-xyz";
  const unknownProgressTopic = "bilinmeyen-ilerleme-konusu";
  const seededIds: string[] = [];

  beforeAll(async () => {
    db = await createProgressScratchDatabase("w7n_census");
    const sql = db.sql;
    const ids = async (rows: Promise<{ id: string }[]>) => {
      for (const r of await rows) seededIds.push(r.id);
    };
    // study_sessions: 4 canonical (1 subject mismatch, 1 guncel), 1 legacy UUID, 1 unknown string
    await ids(sql<{ id: string }[]>`
      INSERT INTO study_sessions (user_id, subject_id, topic_id, question_count, correct, wrong, blank) VALUES
        (${u1}, 'turkce', 'sozcukte-anlam', 1, 1, 0, 0),
        (${u1}, 'turkce', 'sozcukte-anlam', 2, 1, 1, 0),
        (${u1}, 'matematik', 'sozcukte-anlam', 1, 0, 1, 0),
        (${u2}, 'guncel', 'onemli-gunler-mevzuat', 1, 1, 0, 0),
        (${u3}, 'turkce', ${legacyTopicA}, 1, 1, 0, 0),
        (${u3}, 'turkce', ${unknownTopic}, 1, 1, 0, 0)
      RETURNING id::text`);
    // wrong_answers: 1 canonical, 1 empty string
    const [wa] = await sql<{ id: string }[]>`
      INSERT INTO wrong_answers (user_id, subject_id, topic_id, mistake_reason, correct_reasoning)
      VALUES (${u1}, 'turkce', 'sozcukte-anlam', 'r', 'c') RETURNING id::text`;
    seededIds.push(wa.id);
    await ids(sql<{ id: string }[]>`
      INSERT INTO wrong_answers (user_id, subject_id, topic_id, mistake_reason, correct_reasoning)
      VALUES (${u4}, 'turkce', '', 'r', 'c') RETURNING id::text`);
    // sr_items: 1 konu canonical, 2 konu NULL, 1 yanlis with no own topic, 1 konu legacy UUID
    const [item] = await sql<{ id: string }[]>`
      INSERT INTO sr_items (user_id, ref_type, topic_id, next_review_date) VALUES (${u1}, 'konu', 'sozcukte-anlam', CURRENT_DATE) RETURNING id::text`;
    seededIds.push(item.id);
    await ids(sql<{ id: string }[]>`
      INSERT INTO sr_items (user_id, ref_type, topic_id, wrong_answer_id, next_review_date) VALUES
        (${u2}, 'konu', NULL, NULL, CURRENT_DATE),
        (${u2}, 'konu', NULL, NULL, CURRENT_DATE),
        (${u1}, 'yanlis', NULL, ${wa.id}, CURRENT_DATE),
        (${u4}, 'konu', ${legacyTopicB}, NULL, CURRENT_DATE)
      RETURNING id::text`);
    // sr_items the backfill quarantines structurally (u6 only): unknown ref_type (with a canonical topic), yanlis without
    // a wrong answer, yanlis naming another learner's wrong answer (FK-valid, not u6's own)
    await ids(sql<{ id: string }[]>`
      INSERT INTO sr_items (user_id, ref_type, topic_id, wrong_answer_id, next_review_date) VALUES
        (${u6}, 'deneme', 'sozcukte-anlam', NULL, CURRENT_DATE),
        (${u6}, 'yanlis', NULL, NULL, CURRENT_DATE),
        (${u6}, 'yanlis', NULL, ${wa.id}, CURRENT_DATE)
      RETURNING id::text`);
    // sr_reviews: 1 attached, 2 orphans (a pre-FK table can hold them: the FK is dropped to reproduce one)
    await ids(sql<{ id: string }[]>`
      INSERT INTO sr_reviews (user_id, sr_item_id, result, step_before, step_after) VALUES (${u1}, ${item.id}, 'kismen', 1, 1) RETURNING id::text`);
    await sql.unsafe("ALTER TABLE sr_reviews DROP CONSTRAINT IF EXISTS sr_reviews_sr_item_id_fkey");
    const ghostA = randomUUID();
    const ghostB = randomUUID();
    seededIds.push(ghostA, ghostB);
    await ids(sql<{ id: string }[]>`
      INSERT INTO sr_reviews (user_id, sr_item_id, result, step_before, step_after) VALUES
        (${u4}, ${ghostA}, 'unuttum', 3, 1),
        (${u5}, ${ghostB}, 'hatirladim', 1, 3)
      RETURNING id::text`);
    // user_topic_progress: 2 canonical (1 guncel), 1 unknown
    await ids(sql<{ id: string }[]>`
      INSERT INTO user_topic_progress (user_id, topic_id) VALUES
        (${u1}, 'sozcukte-anlam'), (${u2}, 'onemli-gunler-mevzuat'), (${u3}, ${unknownProgressTopic})
      RETURNING id::text`);
  }, 120_000);

  afterAll(async () => {
    await db?.drop();
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  it("counts every seeded class exactly", async () => {
    const report = buildTopicReferenceCensus(await readTopicReferenceCensus(db.sql, (groups) => selectStrictGroups(groups, index)), index);
    expect(report.datasets.study_sessions).toEqual({
      rows: 6, learners: 3, canonicalKey: 4, legacyUuid: 1, unknownString: 1, konuNull: 0, nullNotKonu: 0,
      unknownRefType: 0, yanlisWithoutWrongAnswer: 0, unknownWrongAnswer: 0, subjectMismatch: 1, guncel: 1, distinctCanonicalKeys: 2,
    });
    expect(report.datasets.wrong_answers).toEqual({
      rows: 2, learners: 2, canonicalKey: 1, legacyUuid: 0, unknownString: 1, konuNull: 0, nullNotKonu: 0,
      unknownRefType: 0, yanlisWithoutWrongAnswer: 0, unknownWrongAnswer: 0, subjectMismatch: 0, guncel: 0, distinctCanonicalKeys: 1,
    });
    expect(report.datasets.sr_items).toEqual({
      rows: 8, learners: 4, canonicalKey: 1, legacyUuid: 1, unknownString: 0, konuNull: 2, nullNotKonu: 1,
      unknownRefType: 1, yanlisWithoutWrongAnswer: 1, unknownWrongAnswer: 1, subjectMismatch: 0, guncel: 0, distinctCanonicalKeys: 1,
    });
    expect(report.datasets.user_topic_progress).toEqual({
      rows: 3, learners: 3, canonicalKey: 2, legacyUuid: 0, unknownString: 1, konuNull: 0, nullNotKonu: 0,
      unknownRefType: 0, yanlisWithoutWrongAnswer: 0, unknownWrongAnswer: 0, subjectMismatch: 0, guncel: 1, distinctCanonicalKeys: 2,
    });
    expect(report.datasets.sr_reviews).toEqual({ rows: 3, learners: 3, orphanReviews: 2 });
    expect(report.distinctCanonicalKeysInUse).toBe(2);
    expect(report.learners).toBe(6);
    // u2 (konu NULL), u3 (UUID + unknown), u4 (empty string, UUID, orphan), u5 (orphan), u6 (structural review items only)
    expect(report.learnersWithStrictClass).toBe(5);
    expect(report.strict).toMatchObject({ offendingRows: 12, wouldFail: true });
  });

  it("--strict fails on a database whose only quarantine rows are structurally invalid review items", async () => {
    const only = await createProgressScratchDatabase("w7n_census_sr");
    try {
      const learner = randomUUID();
      const other = randomUUID();
      const [foreign] = await only.sql<{ id: string }[]>`
        INSERT INTO wrong_answers (user_id, subject_id, topic_id, mistake_reason, correct_reasoning)
        VALUES (${other}, 'turkce', 'sozcukte-anlam', 'r', 'c') RETURNING id::text`;
      // canonical topics everywhere; the only quarantine shape is a yanlis item naming another learner's wrong answer
      await only.sql`
        INSERT INTO sr_items (user_id, ref_type, topic_id, wrong_answer_id, next_review_date) VALUES
          (${learner}, 'konu', 'sozcukte-anlam', NULL, CURRENT_DATE),
          (${learner}, 'yanlis', NULL, ${foreign.id}, CURRENT_DATE)`;
      const report = buildTopicReferenceCensus(await readTopicReferenceCensus(only.sql, (groups) => selectStrictGroups(groups, index)), index);
      expect(report.datasets.sr_items).toMatchObject({ rows: 2, canonicalKey: 1, unknownWrongAnswer: 1, nullNotKonu: 0 });
      expect(report.learnersWithStrictClass).toBe(1);
      const strict = await runCensusCli(["--progress-db-url", only.url, "--strict"]);
      expect(strict.exitCode, strict.output).toBe(1);
      expect(UUID_ANYWHERE.test(strict.output)).toBe(false);
    } finally {
      await only.drop();
    }
  }, 120_000);

  it("prints no seeded learner id, row id, legacy topic id or unknown value; --strict exits non-zero", async () => {
    const outFile = path.join(outDir, "census.json");
    const strict = await runCensusCli(["--progress-db-url", db.url, "--strict", "--out", outFile]);
    expect(strict.exitCode, strict.output).toBe(1);
    const relaxed = await runCensusCli(["--progress-db-url", db.url]);
    expect(relaxed.exitCode, relaxed.output).toBe(0);
    for (const text of [strict.output, relaxed.output, fs.readFileSync(outFile, "utf8")]) {
      expect(UUID_ANYWHERE.test(text)).toBe(false);
      for (const id of [...users, ...seededIds, legacyTopicA, legacyTopicB]) expect(text.toLowerCase()).not.toContain(id.toLowerCase());
      for (const value of [unknownTopic, unknownProgressTopic, "sozcukte-anlam", "onemli-gunler-mevzuat"]) expect(text).not.toContain(value);
    }
  });

  it("reads in one REPEATABLE READ READ ONLY transaction: writes are rejected", async () => {
    const settings = await withReadOnlySnapshot(db.sql, async (tx) => {
      const [row] = await tx<{ iso: string; ro: string }[]>`SELECT current_setting('transaction_isolation') AS iso, current_setting('transaction_read_only') AS ro`;
      return row;
    });
    expect(settings).toEqual({ iso: "repeatable read", ro: "on" });
    await expect(
      withReadOnlySnapshot(db.sql, async (tx) => tx`INSERT INTO user_topic_progress (user_id, topic_id) VALUES (${randomUUID()}, 'paragraf')`),
    ).rejects.toMatchObject({ code: "25006" });
    await expect(withReadOnlySnapshot(db.sql, async (tx) => tx`DELETE FROM sr_reviews`)).rejects.toMatchObject({ code: "25006" });
    const [{ n }] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sr_reviews`;
    expect(n).toBe(3);
  });

  it("refuses a non-local URL unless --allow-non-local-read-only, without echoing it", async () => {
    const run = await runCensusCli(["--progress-db-url", "postgres://u:secret@progress.example.com:5432/p"]);
    expect(run.exitCode).toBe(2);
    expect(run.output).not.toContain("progress.example.com");
    expect(run.output).not.toContain("secret");
  });
});
