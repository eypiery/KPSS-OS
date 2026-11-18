/**
 * @fileoverview W7-P — the Learning fact producer on the live PostgreSQL 17 lane (WAVE7_EXECUTION_BRIEF §4 W7-P, T4,
 * T17, T20). Run:
 *
 *   W7_LIVE_PG_REQUIRED=1 W7_PROGRESS_LIVE_PG_URL=<PG17 admin URL> npx vitest run \
 *     services/progress-api/src/__tests__/learning-fact-producer.live-pg.test.ts
 *
 * Without `W7_LIVE_PG_REQUIRED=1` the describes SKIP (evidence of nothing, T17); with it, an unusable lane FAILS in
 * `beforeAll` (never a PGlite fallback — PGlite has one connection and hides every race proven here).
 *
 *  - gapless per-learner learning-fact sequence under concurrent writers of one learner;
 *  - no deadlock with the W4-N ordering in a cross-learner tombstone race;
 *  - the CRON RACE (T20): a `createStudySession` on topic X racing `runCronMastery` either is included in the cron's
 *    50-session read or receives a HIGHER `learning_fact_stream` position than the cron fact — never a lower position
 *    while excluded — over >= 50 interleavings with a start barrier, half of them for learners that have NO
 *    `learning_fact_stream` row when the race starts (the upsert-then-lock path), plus forced interleavings where a
 *    blocker holds the row until both writers queue on it; no deadlock;
 *  - the 64 KiB free-text and 64 KiB `masteryComponents` cases on PG17.
 */

import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Sql } from "postgres";
import { isServiceError, type MasteryComponentsDto } from "@kpss/contracts";
import { createProgressScratchDatabase, W7_LIVE_PG_REQUIRED, type ProgressScratchDatabase } from "./support/w7-live-pg-lane.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../domain/types.js";
import { ReviewItemOwnerSetChangedError } from "../events/review-item-stream.js";

type Json = Record<string, unknown>;
interface Fact {
  type: string;
  aggregateVersion: number;
  payload: Json & { userId: string };
}

const sha256 = (text: string): string => createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
const digest = (text: string) => ({ sha256: sha256(text), length: Buffer.byteLength(text, "utf8") });
const RACE_TIMEOUT_MS = 30_000;

async function factsOf(sql: Sql, userId: string): Promise<Fact[]> {
  const rows = await sql<{ envelope: unknown }[]>`
    SELECT envelope FROM domain_outbox WHERE aggregate_type = 'learner_learning_facts' AND aggregate_id = ${userId}
  `;
  return rows
    .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as Fact)
    .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

async function streamPos(sql: Sql, userId: string): Promise<number> {
  const rows = await sql<{ last_sequence: unknown }[]>`SELECT last_sequence FROM learning_fact_stream WHERE user_id = ${userId}::uuid`;
  return rows.length === 0 ? 0 : Number(rows[0].last_sequence);
}

async function expectGapless(sql: Sql, userId: string): Promise<Fact[]> {
  const facts = await factsOf(sql, userId);
  facts.forEach((f, i) => expect(f.aggregateVersion, `${userId} fact #${i + 1}`).toBe(i + 1));
  expect(await streamPos(sql, userId)).toBe(facts.length);
  return facts;
}

function withTimeout<T>(p: Promise<T>, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what}: no progress within ${RACE_TIMEOUT_MS} ms (deadlock?)`)), RACE_TIMEOUT_MS)),
  ]);
}

/** SQLSTATEs PostgreSQL uses to abort a transaction it picked as a deadlock / serialization victim. */
const LOCK_VICTIM_SQLSTATES = new Set(["40P01", "40001"]);

/**
 * A racing call may LOSE its row to a concurrent writer — and only in these domain ways: the wrong answer is gone
 * (NOT_FOUND), the SR item is gone (the active-item lookup fails), or the owner set kept changing until the retry
 * budget ran out. Anything else — above all a deadlock / serialization abort (40P01 / 40001), which PostgreSQL reports by
 * aborting a victim rather than by hanging — is rethrown and fails the race.
 */
function lostRowOnly(what: string): (err: unknown) => undefined {
  return (err: unknown) => {
    const code = (err as { code?: unknown } | null)?.code;
    if (typeof code === "string" && LOCK_VICTIM_SQLSTATES.has(code)) throw err;
    if (isServiceError(err) && err.code === "NOT_FOUND") return undefined;
    if (err instanceof ReviewItemOwnerSetChangedError) return undefined;
    if (err instanceof Error && err.message === "Aktif tekrar maddesi bulunamadı.") return undefined;
    throw new Error(`${what}: unexpected failure in the cross-learner race`, { cause: err });
  };
}

function wrongAnswer() {
  return { subjectId: "matematik", topicId: "temel-kavramlar", mistakeReason: "işlem hatası", correctReasoning: "önce parantez", tags: [] as string[] };
}

function session(topicId: string, correct: number, wrong: number, source: string | null = null) {
  return { subjectId: "matematik", topicId, questionCount: correct + wrong, correct, wrong, blank: 0, durationMin: 10, source, date: "2026-09-08" };
}

/** Wait until some backend of the scratch database waits on a lock. */
async function waitForLockWaiters(sql: Sql, n: number): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid WHERE NOT l.granted AND a.datname = current_database()`;
    if (Number(row.n) >= n) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`fewer than ${n} backends ever waited on a lock`);
}

// ---------------------------------------------------------------------------------------------------------
describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-P live PG17 — concurrency of the learning-fact stream", () => {
  let scratch: ProgressScratchDatabase;
  let repos: ProgressRepositories;

  beforeAll(async () => {
    scratch = await createProgressScratchDatabase("w7p_facts", 12);
    repos = createPostgresProgressRepositories(scratch.sql);
  });

  afterAll(async () => {
    await scratch?.drop();
  });

  it("concurrent writers of ONE learner commit a contiguous learning-fact sequence", async () => {
    const u = randomUUID();
    const items = await Promise.all(
      Array.from({ length: 5 }, (_, i) => repos.sr.createSrItem(u, { refType: "konu", topicId: `t${i}`, nextReviewDate: "2026-09-01" })),
    );
    const was = await Promise.all(Array.from({ length: 3 }, () => repos.wrongAnswers.createWrongAnswer(u, wrongAnswer())));
    await withTimeout(
      Promise.all([
        ...items.map((s, i) => repos.sr.recordReview(u, s.id, i % 2 === 0 ? "hatirladim" : "unuttum", "2026-09-05")),
        ...was.map((w) => repos.wrongAnswers.deleteWrongAnswer(u, w.id)),
        ...Array.from({ length: 4 }, (_, i) => repos.studySessions.createStudySession(u, session(`s${i}`, 2, 1))),
        repos.progress.setTopicCompleted(u, "paragraf"),
        repos.progress.updateMastery(u, "kumeler", 40),
        repos.progress.runCronMastery(u),
      ]),
      "one-learner writers",
    );
    const facts = await expectGapless(scratch.sql, u);
    // 5 item creates + 3×2 wrong-answer creates + 5×2 reviews + 3×2 cascaded deletes + 4 sessions + 2 + 1 (cron: 0..n)
    expect(facts.length).toBeGreaterThanOrEqual(5 + 6 + 10 + 6 + 4 + 2 + 1);
  });

  it("no deadlock with the W4-N ordering in a cross-learner tombstone race; both streams stay gapless", async () => {
    for (let round = 0; round < 10; round++) {
      const a = randomUUID();
      const b = randomUUID();
      const { id: waA } = await repos.wrongAnswers.createWrongAnswer(a, wrongAnswer());
      const { id: waB } = await repos.wrongAnswers.createWrongAnswer(b, wrongAnswer());
      // legacy cross links in BOTH directions: a's item → b's wrong answer, b's item → a's wrong answer
      const itemA = randomUUID();
      const itemB = randomUUID();
      await scratch.sql`
        INSERT INTO sr_items (id, user_id, ref_type, wrong_answer_id, current_step, next_review_date, status, lapse_count)
        VALUES (${itemA}::uuid, ${a}::uuid, 'yanlis', ${waB}::uuid, 1, '2026-09-01', 'aktif', 0),
               (${itemB}::uuid, ${b}::uuid, 'yanlis', ${waA}::uuid, 1, '2026-09-01', 'aktif', 0)
      `;
      await withTimeout(
        Promise.all([
          repos.wrongAnswers.deleteWrongAnswer(a, waA), // tombstones b's itemB on b's streams
          // tombstones a's itemA — or NOT_FOUND when b's import removed waB first
          repos.wrongAnswers.deleteWrongAnswer(b, waB).catch(lostRowOnly("deleteWrongAnswer(b)")),
          // may lose the item to b's delete / import (itemA) or to a's delete / b's import (itemB)
          repos.sr.recordReview(a, itemA, "hatirladim", "2026-09-05").catch(lostRowOnly("recordReview(a)")),
          repos.sr.recordReview(b, itemB, "unuttum", "2026-09-05").catch(lostRowOnly("recordReview(b)")),
          repos.studySessions.createStudySession(a, session("kumeler", 1, 1)),
          // b replaces everything; an empty payload has no domain failure, so ANY error (a deadlock victim above all) fails
          repos.backup.importBackup(b, {}),
        ]),
        `cross-learner race round ${round}`,
      );
      await expectGapless(scratch.sql, a);
      await expectGapless(scratch.sql, b);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-P live PG17 — the cron race (T20)", () => {
  let scratch: ProgressScratchDatabase;
  let repos: ProgressRepositories;

  beforeAll(async () => {
    scratch = await createProgressScratchDatabase("w7p_cron", 12);
    repos = createPostgresProgressRepositories(scratch.sql);
  });

  afterAll(async () => {
    await scratch?.drop();
  });

  // topic X already has one 4/4 session; the racing session is 0/4. No konu item → srLevel 0. weights 0.625 / 0.375.
  const SCORE_WITHOUT = Math.round(0.625 * 100); // 63
  const SCORE_WITH = Math.round(0.625 * 50); // 31
  const X = "kumeler";

  /** Seed topic X's first session; `withStreamRow = false` writes it directly so the learner has NO stream row yet. */
  async function seed(u: string, withStreamRow: boolean): Promise<void> {
    if (withStreamRow) {
      await repos.studySessions.createStudySession(u, { ...session(X, 4, 0), date: "2026-09-01" });
    } else {
      await scratch.sql`
        INSERT INTO study_sessions (user_id, date, subject_id, topic_id, question_count, correct, wrong, blank)
        VALUES (${u}::uuid, '2026-09-01', 'matematik', ${X}, 4, 4, 0, 0)
      `;
      expect(await streamPos(scratch.sql, u)).toBe(0);
    }
  }

  /** The invariant: excluded ⇒ the session's fact is AFTER the cron fact; included ⇒ before it. */
  async function expectOrdered(u: string): Promise<"included" | "excluded"> {
    const facts = await expectGapless(scratch.sql, u);
    const cron = facts.filter((f) => f.type === "topic.progress.changed" && f.payload.cause === "cron_mastery");
    expect(cron, "exactly one cron fact (a new topic row)").toHaveLength(1);
    const racing = facts.filter((f) => f.type === "study.session.state.changed" && (f.payload.state as Json | null)?.correct === 0);
    expect(racing).toHaveLength(1);
    const score = (cron[0].payload.state as Json).masteryScore;
    expect([SCORE_WITH, SCORE_WITHOUT]).toContain(score);
    const included = score === SCORE_WITH;
    if (included) expect(racing[0].aggregateVersion, `${u}: included ⇒ lower position`).toBeLessThan(cron[0].aggregateVersion);
    else expect(racing[0].aggregateVersion, `${u}: excluded ⇒ HIGHER position`).toBeGreaterThan(cron[0].aggregateVersion);
    return included ? "included" : "excluded";
  }

  it("over >= 50 barrier-started interleavings (half without a stream row) the session is included or ordered after the cron fact; no deadlock", async () => {
    const outcomes: string[] = [];
    for (let i = 0; i < 60; i++) {
      const u = randomUUID();
      await seed(u, i % 2 === 1);
      let release!: () => void;
      const barrier = new Promise<void>((r) => (release = r));
      const jitter = i % 4; // ms; shifts which side reaches the stream row first
      const cron = barrier.then(() => repos.progress.runCronMastery(u));
      const write = barrier.then(async () => {
        if (jitter > 0) await new Promise((r) => setTimeout(r, jitter));
        return repos.studySessions.createStudySession(u, session(X, 0, 4));
      });
      release();
      await withTimeout(Promise.all([cron, write]), `cron race ${i}`);
      outcomes.push(await expectOrdered(u));
    }
    // Every run asserted the invariant itself (expectOrdered). Which order a barrier run produces is timing-dependent,
    // so no outcome mix is required here; BOTH orders are forced deterministically by the two tests below.
    console.info(`W7-P cron race: ${outcomes.filter((o) => o === "included").length}/60 included, ${outcomes.filter((o) => o === "excluded").length}/60 excluded`);
  });

  it("forced interleaving: a blocker holds the learner's stream row until the cron AND the session queue on it — the excluded session lands AFTER the cron fact", async () => {
    const blocker = scratch.connect(1);
    try {
      for (let i = 0; i < 10; i++) {
        const u = randomUUID();
        await seed(u, false);
        // a committed stream row at 0, so both writers queue on its ROW lock (FIFO), the cron first
        await scratch.sql`INSERT INTO learning_fact_stream (user_id, last_sequence) VALUES (${u}::uuid, 0)`;
        let releaseBlocker!: () => void;
        const hold = new Promise<void>((r) => (releaseBlocker = r));
        let locked!: () => void;
        const isLocked = new Promise<void>((r) => (locked = r));
        const blocking = blocker.begin(async (tx) => {
          await tx`SELECT last_sequence FROM learning_fact_stream WHERE user_id = ${u}::uuid FOR UPDATE`;
          locked();
          await hold;
        });
        await isLocked;
        const cron = repos.progress.runCronMastery(u);
        await waitForLockWaiters(scratch.sql, 1); // the cron queued first on the row
        const write = repos.studySessions.createStudySession(u, session(X, 0, 4));
        await waitForLockWaiters(scratch.sql, 2);
        releaseBlocker();
        await withTimeout(Promise.all([blocking, cron, write]), `forced cron race ${i}`);
        expect(await expectOrdered(u)).toBe("excluded");
      }
    } finally {
      await blocker.end({ timeout: 2 });
    }
  });

  it("forced interleaving: the SESSION queues first on the blocked stream row, the cron second — the cron's input read sees the committed session (included, lower position)", async () => {
    // The order that proves T20: the session takes the learner's stream row before the cron and commits while the cron
    // waits on it. A cron that read its 50 sessions BEFORE taking the row (or locked only to allocate) would miss the
    // session and still allocate AFTER it — excluded at a lower position — which expectOrdered rejects.
    const blocker = scratch.connect(1);
    try {
      for (let i = 0; i < 10; i++) {
        const u = randomUUID();
        await seed(u, i % 2 === 1);
        await scratch.sql`INSERT INTO learning_fact_stream (user_id, last_sequence) VALUES (${u}::uuid, 0) ON CONFLICT (user_id) DO NOTHING`;
        let releaseBlocker!: () => void;
        const hold = new Promise<void>((r) => (releaseBlocker = r));
        let locked!: () => void;
        const isLocked = new Promise<void>((r) => (locked = r));
        const blocking = blocker.begin(async (tx) => {
          await tx`SELECT last_sequence FROM learning_fact_stream WHERE user_id = ${u}::uuid FOR UPDATE`;
          locked();
          await hold;
        });
        await isLocked;
        const write = repos.studySessions.createStudySession(u, session(X, 0, 4));
        await waitForLockWaiters(scratch.sql, 1); // the session queued first on the row
        const cron = repos.progress.runCronMastery(u);
        await waitForLockWaiters(scratch.sql, 2);
        releaseBlocker();
        await withTimeout(Promise.all([blocking, write, cron]), `forced session-first cron race ${i}`);
        expect(await expectOrdered(u)).toBe("included");
      }
    } finally {
      await blocker.end({ timeout: 2 });
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-P live PG17 — 64 KiB text and masteryComponents cross only as digests", () => {
  let scratch: ProgressScratchDatabase;
  let repos: ProgressRepositories;
  const KIB64 = 64 * 1024;
  const big = (seed: string): string => seed.repeat(Math.ceil(KIB64 / Buffer.byteLength(seed, "utf8"))).slice(0, KIB64);

  beforeAll(async () => {
    scratch = await createProgressScratchDatabase("w7p_digest", 4);
    repos = createPostgresProgressRepositories(scratch.sql);
  });

  afterAll(async () => {
    await scratch?.drop();
  });

  async function maxOutboxSize(userId: string): Promise<number> {
    const [row] = await scratch.sql<{ n: number }[]>`
      SELECT coalesce(max(pg_column_size(envelope)), 0)::int AS n FROM domain_outbox WHERE aggregate_type = 'learner_learning_facts' AND aggregate_id = ${userId}
    `;
    return Number(row.n);
  }

  it("64 KiB correctReasoning / source and a 64 KiB session source commit; digests equal Node crypto; rows pass the 8 KiB CHECK", async () => {
    const u = randomUUID();
    const reasoning = big("çözüm adımı ");
    const source = big("kaynak ğüşiöç ");
    const { id } = await repos.wrongAnswers.createWrongAnswer(u, { ...wrongAnswer(), correctReasoning: reasoning, source });
    await repos.studySessions.createStudySession(u, session(X_TOPIC, 1, 1, big("deneme ")));
    const facts = await expectGapless(scratch.sql, u);
    const wa = facts.find((f) => f.type === "wrong.answer.changed" && f.payload.wrongAnswerId === id)!;
    const [stored] = await scratch.sql<{ r: string; s: string }[]>`SELECT correct_reasoning AS r, source AS s FROM wrong_answers WHERE id = ${id}::uuid`;
    expect((wa.payload.state as Json).correctReasoning).toEqual(digest(stored.r));
    expect((wa.payload.state as Json).source).toEqual(digest(stored.s));
    const ss = facts.find((f) => f.type === "study.session.state.changed")!;
    expect((ss.payload.state as Json).source).toEqual(digest(big("deneme ")));
    expect(await maxOutboxSize(u)).toBeLessThanOrEqual(8192);
  });

  it("updateMastery and importBackup with a 64 KiB masteryComponents object commit; digest = crypto over mastery_components::text", async () => {
    const components = { accuracy: 1, srLevel: 2, exam: null, weights: { ws: 1, wr: 0, wd: 0 }, note: big("bileşen ") } as unknown as MasteryComponentsDto;
    const u = randomUUID();
    await repos.progress.updateMastery(u, "paragraf", 50, components);
    const v = randomUUID();
    await repos.backup.importBackup(v, {
      userTopicProgress: [{ userId: v, topicId: "paragraf", isCompleted: false, masteryScore: 50, masteryComponents: components, masteryCalculatedAt: "2026-09-01T08:00:00.000Z" } as never],
    });
    for (const learner of [u, v]) {
      const [row] = await scratch.sql<{ t: string; kind: string; same: boolean }[]>`
        SELECT mastery_components::text AS t, jsonb_typeof(mastery_components) AS kind,
               (mastery_components = ${scratch.sql.json(components as never)}::jsonb) AS same
        FROM user_topic_progress WHERE user_id = ${learner}::uuid
      `;
      // SW4: the stored value is the components OBJECT, not a JSON-text string scalar (postgres.js double encoding)
      expect(row.kind).toBe("object");
      expect(row.same).toBe(true);
      const [fact] = await expectGapless(scratch.sql, learner);
      expect((fact.payload.state as Json).masteryComponents).toEqual(digest(row.t));
      expect(await maxOutboxSize(learner)).toBeLessThanOrEqual(8192);
    }
  });

  it("runCronMastery stores mastery_components as a jsonb object on PG17 (SW4)", async () => {
    const c = randomUUID();
    await repos.studySessions.createStudySession(c, session(X_TOPIC, 1, 1));
    await repos.progress.runCronMastery(c);
    const rows = await scratch.sql<{ topic_id: string; kind: string | null }[]>`
      SELECT topic_id, jsonb_typeof(mastery_components) AS kind FROM user_topic_progress WHERE user_id = ${c}::uuid
    `;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.kind, r.topic_id).toBe("object");
  });
});

const X_TOPIC = "kumeler";
