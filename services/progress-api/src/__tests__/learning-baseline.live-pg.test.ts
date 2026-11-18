/**
 * W7-B — live PostgreSQL 17 lane of `progress.get-learning-baseline` v1 (WAVE7_EXECUTION_BRIEF T6, T17, T22).
 *
 *   W7_LIVE_PG_REQUIRED=1 W7_PROGRESS_LIVE_PG_URL=<PG17 admin URL> npx vitest run <this file>
 *
 * Default lane (`W7_LIVE_PG_REQUIRED` unset): SKIPPED, and that skip is evidence of nothing. With `W7_LIVE_PG_REQUIRED=1`
 * a missing URL or an unreachable server FAILS in `beforeAll`. Each describe creates and drops its own scratch database
 * (`support/w7-live-pg-lane.ts`; never PGlite).
 *
 * Proven here:
 *  1. paging is complete and stable under a concurrent writer: every learner that existed before paging started appears
 *     exactly once, pages are strictly ascending, and inside every page each learner's rows agree with its watermark
 *     (the writer keeps `#study_sessions == study_session_stream.last_sequence` per learner in each transaction);
 *  2. a writer committing MID-PAGE (deterministically, right after the page's first statement, or between the row
 *     reads and the watermark read) is wholly OUT of the learner's rows AND watermark; the next page read sees it wholly
 *     IN; and the same interleaving under READ COMMITTED tears rows and watermark apart (bite);
 *  3. positions are 0 when a stream row is absent;
 *  4. W4-N degradation rows (empty `ref_type` / `status`, negative lapse, BC / infinity / five-digit-year dates, an
 *     off-ladder step in a pre-CHECK table) and unknown imported codes are returned exactly per T22, never dropped.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createProgressScratchDatabase, W7_LIVE_PG_REQUIRED, type ProgressScratchDatabase } from "./support/w7-live-pg-lane.js";
import { createLearningBaselineSource } from "../adapters/learning-baseline-source.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import {
  isLearningBaselinePage,
  LEGACY_UNREPRESENTABLE,
  tagsDigest,
  wrongAnswerFactState,
  type LearningBaselineLearner,
  type LearningBaselinePage,
} from "../domain/learning-legacy-values.js";

const uuidN = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** Inserts one study session for `userId` and advances its study-session stream by one, in ONE transaction. */
async function writeSession(sql: postgres.Sql, userId: string, n: number): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`INSERT INTO study_session_stream (user_id, last_sequence) VALUES (${userId}::uuid, 0) ON CONFLICT (user_id) DO NOTHING`;
    await tx`SELECT last_sequence FROM study_session_stream WHERE user_id = ${userId}::uuid FOR UPDATE`;
    await tx`
      INSERT INTO study_sessions (user_id, date, subject_id, topic_id, question_count, correct, wrong, blank, source)
      VALUES (${userId}::uuid, DATE '2025-01-01', 'matematik', 'temel-kavramlar', 1, 1, 0, 0, ${`w${n}`})
    `;
    await tx`UPDATE study_session_stream SET last_sequence = last_sequence + 1 WHERE user_id = ${userId}::uuid`;
  });
}

async function readAll(source: ReturnType<typeof createLearningBaselineSource>, limit: number): Promise<LearningBaselinePage[]> {
  const pages: LearningBaselinePage[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await source.getLearningBaselinePage(after === undefined ? { limit } : { afterUserId: after, limit });
    expect(isLearningBaselinePage(page)).toBe(true);
    pages.push(page);
    if (page.nextAfterUserId === null) return pages;
    after = page.nextAfterUserId;
  }
}

/**
 * A pass-through `postgres.Sql` whose `begin` runs `hook` once, right after the transaction's `afterStatement`-th
 * statement (1 = the page-id statement, which fixes the REPEATABLE READ snapshot; 2 = the study-session read), and can
 * replace the isolation clause (the READ COMMITTED bite).
 */
function interleaving(sql: postgres.Sql, hook: () => Promise<void>, isolation?: string, afterStatement = 1): postgres.Sql {
  return new Proxy(sql, {
    get(target, prop, receiver) {
      if (prop !== "begin") return Reflect.get(target, prop, receiver);
      return (options: string, cb: (tx: postgres.Sql) => Promise<unknown>) =>
        target.begin(isolation ?? options, async (tx) => {
          let count = 0;
          const wrapped = new Proxy(tx, {
            get(t, p, r) {
              if (p !== "unsafe") return Reflect.get(t, p, r);
              return async (text: string, params?: unknown[]) => {
                const rows = await t.unsafe(text, params as never[]);
                count++;
                if (count === afterStatement) await hook();
                return rows;
              };
            },
          });
          return cb(wrapped as unknown as postgres.Sql);
        });
    },
  }) as postgres.Sql;
}

describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-B learning baseline — PostgreSQL 17 lane: snapshot consistency", () => {
  let scratch: ProgressScratchDatabase;
  let writer: postgres.Sql;

  beforeAll(async () => {
    scratch = await createProgressScratchDatabase("w7b_baseline");
    writer = scratch.connect(4);
  });
  afterAll(async () => {
    await scratch?.drop();
  });

  it("paging is complete and stable while a concurrent writer commits (rows agree with the watermark in every page)", async () => {
    const existing = Array.from({ length: 30 }, (_, i) => uuidN("5a000000", i + 1)).sort();
    let n = 0;
    for (const u of existing) {
      const sessions = 1 + (existing.indexOf(u) % 3);
      for (let k = 0; k < sessions; k++) await writeSession(scratch.sql, u, n++);
    }
    const source = createLearningBaselineSource(scratch.sql);

    let stop = false;
    let writes = 0;
    const writerLoop = (async () => {
      while (!stop) {
        // existing learners AND brand-new ones (inserted anywhere in the uuid order)
        const target = writes % 3 === 0 ? randomUUID() : existing[writes % existing.length];
        await writeSession(writer, target, 10_000 + writes);
        writes++;
      }
    })();

    const seen = new Map<string, number>();
    try {
      for (let round = 0; round < 3; round++) {
        seen.clear();
        const pages = await readAll(source, 7);
        let previous = "";
        for (const page of pages) {
          for (const learner of page.learners) {
            expect(learner.userId > previous).toBe(true);
            previous = learner.userId;
            seen.set(learner.userId, (seen.get(learner.userId) ?? 0) + 1);
            // the rows and the watermark come from ONE snapshot
            expect(learner.studySessions.length, learner.userId).toBe(learner.watermark.studySessionStream);
          }
        }
        for (const u of existing) expect(seen.get(u), u).toBe(1);
        expect([...seen.values()].every((count) => count === 1)).toBe(true);
      }
    } finally {
      stop = true;
      await writerLoop;
    }
    expect(writes).toBeGreaterThan(0);
  });

  it("a writer committing mid-page is wholly out of the learner's rows AND watermark; the next read has it wholly in", async () => {
    const u = uuidN("6b000000", 1);
    await writeSession(scratch.sql, u, 1);
    const before = await createLearningBaselineSource(scratch.sql).getLearningBaselinePage({ afterUserId: uuidN("6affffff", 0), limit: 1 });
    expect(before.learners[0]).toMatchObject({ userId: u, watermark: { studySessionStream: 1, reviewItemStream: 0, learningFactStream: 0 } });

    const midPageWrite = async () => {
      // one writer transaction touching three datasets and two streams of the learner
      await writer.begin(async (tx) => {
        await tx`INSERT INTO study_sessions (user_id, subject_id, topic_id, question_count, correct, wrong, blank) VALUES (${u}::uuid, 'turkce', 'paragraf', 2, 1, 1, 0)`;
        await tx`UPDATE study_session_stream SET last_sequence = last_sequence + 1 WHERE user_id = ${u}::uuid`;
        await tx`INSERT INTO sr_items (user_id, ref_type, topic_id, next_review_date) VALUES (${u}::uuid, 'konu', 'paragraf', DATE '2025-01-05')`;
        await tx`INSERT INTO review_item_stream (user_id, last_sequence) VALUES (${u}::uuid, 1)`;
        await tx`INSERT INTO user_topic_progress (user_id, topic_id, is_completed) VALUES (${u}::uuid, 'paragraf', TRUE)`;
        await tx`INSERT INTO learning_fact_stream (user_id, last_sequence) VALUES (${u}::uuid, 3)`;
      });
      // non-vacuous: the write IS committed and visible to a fresh statement before the page's next statement runs
      const [{ c }] = await writer`SELECT count(*)::int AS c FROM study_sessions WHERE user_id = ${u}::uuid`;
      expect(c).toBe(2);
    };

    const torn = await createLearningBaselineSource(interleaving(scratch.sql, midPageWrite)).getLearningBaselinePage({ afterUserId: uuidN("6affffff", 0), limit: 1 });
    const [out] = torn.learners as LearningBaselineLearner[];
    expect(out.userId).toBe(u);
    expect(out.watermark).toEqual({ studySessionStream: 1, reviewItemStream: 0, learningFactStream: 0 });
    expect(out.studySessions).toHaveLength(1);
    expect(out.srItems).toEqual([]);
    expect(out.topicProgress).toEqual([]);

    const after = (await createLearningBaselineSource(scratch.sql).getLearningBaselinePage({ afterUserId: uuidN("6affffff", 0), limit: 1 })).learners[0];
    expect(after.watermark).toEqual({ studySessionStream: 2, reviewItemStream: 1, learningFactStream: 3 });
    expect(after.studySessions).toHaveLength(2);
    expect(after.srItems).toHaveLength(1);
    expect(after.topicProgress).toHaveLength(1);
  });

  it("a commit between the row reads and the watermark read is invisible to both; bite: READ COMMITTED would tear them apart", async () => {
    const page = async (u: string, isolation?: string) => {
      const write = async () => {
        await writeSession(writer, u, 2);
      };
      const sql = interleaving(scratch.sql, write, isolation, 2);
      return (await createLearningBaselineSource(sql).getLearningBaselinePage({ afterUserId: u.replace(/.$/, "0"), limit: 1 })).learners[0];
    };
    const consistent = uuidN("6c000000", 1);
    await writeSession(scratch.sql, consistent, 1);
    const rr = await page(consistent);
    expect(rr.userId).toBe(consistent);
    expect([rr.studySessions.length, rr.watermark.studySessionStream]).toEqual([1, 1]);

    const torn = uuidN("6d000000", 1);
    await writeSession(scratch.sql, torn, 1);
    const rc = await page(torn, "isolation level read committed read only");
    expect(rc.userId).toBe(torn);
    // the interleaving really lands between the statements: under READ COMMITTED the rows (read before the commit) and
    // the watermark (read after it) disagree — exactly what the REPEATABLE READ page above rules out
    expect([rc.studySessions.length, rc.watermark.studySessionStream]).toEqual([1, 2]);
  });
});

describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-B learning baseline — PostgreSQL 17 lane: T22 legacy values are returned exactly", () => {
  let scratch: ProgressScratchDatabase;

  beforeAll(async () => {
    scratch = await createProgressScratchDatabase("w7b_t22");
  });
  afterAll(async () => {
    await scratch?.drop();
  });

  it("positions are 0 when a stream row is absent", async () => {
    const u = uuidN("7a000000", 1);
    await scratch.sql`INSERT INTO user_topic_progress (user_id, topic_id) VALUES (${u}::uuid, 'paragraf')`;
    const page = await createLearningBaselineSource(scratch.sql).getLearningBaselinePage({ afterUserId: uuidN("79ffffff", 0), limit: 1 });
    expect(page.learners[0]).toMatchObject({ userId: u, watermark: { studySessionStream: 0, reviewItemStream: 0, learningFactStream: 0 } });
  });

  it("W4-N degradation rows and unknown imported codes travel raw, with UNREPRESENTABLE dates, and nothing is dropped", async () => {
    const u = uuidN("7b000000", 1);
    const v = uuidN("7c000000", 1);
    // a pre-CHECK sr_items table (created before chk_sr_items_step existed): the constraint is simply absent
    await scratch.sql.unsafe("ALTER TABLE sr_items DROP CONSTRAINT chk_sr_items_step");
    const ins = (id: string, ref: string, step: number, date: string, status: string, lapse: number) =>
      scratch.sql.unsafe(
        `INSERT INTO sr_items (id, user_id, ref_type, topic_id, current_step, next_review_date, status, lapse_count, created_at, updated_at)
         VALUES ($1::uuid, $2::uuid, $3, 't', $4, ${date}, $5, $6, TIMESTAMPTZ '2025-01-01 00:00:00+00', 'infinity')`,
        [id, u, ref, step, status, lapse],
      );
    await ins(uuidN("7b100000", 1), "", 1, "DATE '2026-09-10'", "", -5);
    await ins(uuidN("7b100000", 2), "konu", 2, "'0044-03-15 BC'::date", "aktif", 0);
    await ins(uuidN("7b100000", 3), "konu", 31, "'infinity'::date", "aktif", 0);
    await ins(uuidN("7b100000", 4), "konu", -32768, "'10000-01-01'::date", "aktif", 32767);
    await scratch.sql.unsafe(
      `INSERT INTO study_sessions (user_id, date, subject_id, topic_id, question_count, correct, wrong, blank, created_at) VALUES ($1::uuid, '-infinity'::date, 'tarih', '', 0, 0, 0, 0, '0010-01-01 00:00:00+00 BC'::timestamptz)`,
      [u],
    );

    const page = await createLearningBaselineSource(scratch.sql).getLearningBaselinePage({ afterUserId: uuidN("7affffff", 0), limit: 1 });
    expect(isLearningBaselinePage(page)).toBe(true);
    const [l] = page.learners;
    expect(l.userId).toBe(u);
    expect(l.srItems.map((s) => [s.refType, s.currentStep, s.nextReviewDate, s.status, s.lapseCount, s.updatedAt])).toEqual([
      ["", 1, "2026-09-10", "", -5, LEGACY_UNREPRESENTABLE],
      ["konu", 2, LEGACY_UNREPRESENTABLE, "aktif", 0, LEGACY_UNREPRESENTABLE],
      ["konu", 31, LEGACY_UNREPRESENTABLE, "aktif", 0, LEGACY_UNREPRESENTABLE],
      ["konu", -32768, LEGACY_UNREPRESENTABLE, "aktif", 32767, LEGACY_UNREPRESENTABLE],
    ]);
    expect(l.studySessions).toEqual([expect.objectContaining({ date: LEGACY_UNREPRESENTABLE, createdAt: LEGACY_UNREPRESENTABLE, topicId: "" })]);

    // an import (the legacy repository, unchanged) carrying unknown codes: committed as today, returned exactly
    const repos = createPostgresProgressRepositories(scratch.sql);
    const wa = uuidN("7c200000", 1);
    const si = uuidN("7c300000", 1);
    await repos.backup.importBackup(v, {
      wrongAnswers: [{ id: wa, subjectId: "turkce", topicId: "paragraf", difficulty: "çok-zor", mistakeReason: "x", correctReasoning: "y", tags: [], status: "beklemede", consecutiveCorrect: -1 } as never],
      srItems: [{ id: si, refType: "baska", topicId: null, wrongAnswerId: wa, currentStep: 14, nextReviewDate: "2025-04-01", status: "askida", lapseCount: 0 } as never],
      srReviews: [{ id: uuidN("7c400000", 1), srItemId: si, result: "belki", stepBefore: 7, stepAfter: 14, reviewedAt: "2025-03-01T00:00:00.000Z" } as never],
    });
    const imported = (await createLearningBaselineSource(scratch.sql).getLearningBaselinePage({ afterUserId: uuidN("7bffffff", 0), limit: 1 })).learners[0];
    expect(imported.userId).toBe(v);
    expect(imported.wrongAnswers.map((w) => [w.difficulty, w.status, w.consecutiveCorrect])).toEqual([["çok-zor", "beklemede", -1]]);
    expect(imported.srItems.map((s) => [s.refType, s.status, s.currentStep])).toEqual([["baska", "askida", 14]]);
    expect(imported.srReviews.map((r) => [r.result, r.stepBefore, r.stepAfter, r.reviewedAt])).toEqual([["belki", 7, 14, "2025-03-01T00:00:00.000000Z"]]);
    expect(imported.watermark.reviewItemStream).toBeGreaterThan(0);

    // tags values the TEXT[] column holds and the unvalidated import writes today (NULL elements, a 2-D array, explicit
    // lower bounds): every import commits, and the page and the fact form stay valid instead of failing with a 500
    const tagged = "7c500000-0000-4000-8000-00000000000a";
    const waTags = (n: number, tags: unknown) =>
      ({ id: uuidN("7c600000", n), subjectId: "turkce", topicId: "paragraf", mistakeReason: "x", correctReasoning: "y", tags }) as never;
    await repos.backup.importBackup(tagged, {
      wrongAnswers: [waTags(1, [null, "x", "NULL"]), waTags(2, [["a", "b"], ["c", "d"]]), waTags(3, "[0:1]={a,NULL}"), waTags(4, [])],
    });
    const taggedPage = await createLearningBaselineSource(scratch.sql).getLearningBaselinePage({ afterUserId: uuidN("7c4fffff", 0), limit: 1 });
    expect(isLearningBaselinePage(taggedPage)).toBe(true);
    const [tl] = taggedPage.learners;
    expect(tl.userId).toBe(tagged);
    expect(tl.wrongAnswers.map((w) => w.tags)).toEqual([[null, "x", "NULL"], [["a", "b"], ["c", "d"]], ["a", null], []]);
    expect(tl.wrongAnswers.map((w) => wrongAnswerFactState(w).tags)).toEqual([
      tagsDigest([null, "x", "NULL"]),
      tagsDigest([["a", "b"], ["c", "d"]]),
      tagsDigest(["a", null]),
      tagsDigest([]),
    ]);
    expect(tl.wrongAnswers.map((w) => wrongAnswerFactState(w).tags.count)).toEqual([3, 4, 2, 0]);
    // a NULL element and the text "NULL" never collapse to the same digest
    expect(tagsDigest([null]).sha256).not.toBe(tagsDigest(["NULL"]).sha256);
  });
});
