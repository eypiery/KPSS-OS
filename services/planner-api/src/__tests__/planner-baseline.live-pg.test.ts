/**
 * W8-B — live PostgreSQL 17 lane of `planner.get-planner-baseline` v1 (WAVE8_EXECUTION_BRIEF T6, T17).
 *
 *   W8_LIVE_PG_REQUIRED=1 W8_PLANNER_LIVE_PG_URL=<PG17 admin URL> npx vitest run <this file>
 *
 * Default lane (`W8_LIVE_PG_REQUIRED` unset): SKIPPED, and that skip is evidence of nothing. With `W8_LIVE_PG_REQUIRED=1`
 * a missing URL or an unreachable server FAILS in `beforeAll`. Each describe creates and drops its own scratch database
 * (`support/w8-live-pg-lane.ts`; never PGlite — PGlite is never evidence for snapshot or late-commit claims).
 *
 * Proven here:
 *  1. paging is complete and stable under a concurrent writer: every learner that existed before paging started appears
 *     exactly once, pages are strictly ascending, and inside every page each learner's rows agree with BOTH positions
 *     (the writer keeps `#program_days == planner_stream.last_sequence` and `#tasks == planner_fact_stream.last_sequence`
 *     per learner in each transaction);
 *  2. a write committed BETWEEN two page reads (deterministically: right after the page's first statement, which fixes
 *     the snapshot) is never half-visible: wholly OUT of the learner's rows and positions on that page, wholly IN on the
 *     next read; `plannerStreamPosition` equals `planner_stream.last_sequence` of the same snapshot;
 *  3. the same interleaving between the row reads and the position read under READ COMMITTED tears rows and positions
 *     apart (bite) — exactly what the REPEATABLE READ page rules out;
 *  4. positions are 0 when no stream row exists.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasPlannerBaselinePageOrder, hasPlannerBaselineRowIntegrity, isGetPlannerBaselineResponse } from "@kpss/contracts";
import { createPlannerScratchDatabase, W8_LIVE_PG_REQUIRED, type PlannerScratchDatabase } from "./support/w8-live-pg-lane.js";
import { createPlannerBaselineSource } from "../adapters/planner-baseline-source.js";
import type { PlannerBaselineLearner, PlannerBaselinePage } from "../domain/planner-legacy-values.js";

const uuidN = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/**
 * ONE writer transaction for `userId`: a new program day (with one task) and both stream rows advanced — +1 day /
 * +1 task — so `#days == planner_stream` and `#tasks == planner_fact_stream` hold after every commit. Stream rows are
 * upserted then locked first (the T4 lock order `planner_stream` -> `planner_fact_stream`).
 */
async function writeDay(sql: postgres.Sql, userId: string, n: number): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`INSERT INTO planner_stream (user_id, last_sequence) VALUES (${userId}::uuid, 0) ON CONFLICT (user_id) DO NOTHING`;
    await tx`SELECT last_sequence FROM planner_stream WHERE user_id = ${userId}::uuid FOR UPDATE`;
    await tx`INSERT INTO planner_fact_stream (user_id, last_sequence) VALUES (${userId}::uuid, 0) ON CONFLICT (user_id) DO NOTHING`;
    await tx`SELECT last_sequence FROM planner_fact_stream WHERE user_id = ${userId}::uuid FOR UPDATE`;
    const [day] = await tx<{ id: string }[]>`
      INSERT INTO program_days (user_id, date, day_number, phase)
      VALUES (${userId}::uuid, DATE '2026-01-01' + ${n}::int, 1, 'temel')
      RETURNING id::text AS id
    `;
    await tx`
      INSERT INTO tasks (user_id, program_day_id, subject_key, topic_key, type, title, sort_order)
      VALUES (${userId}::uuid, ${day!.id}::uuid, 'matematik', 'temel-kavramlar', 'konu_calisma', ${`w${n}`}, 1)
    `;
    await tx`UPDATE planner_stream SET last_sequence = last_sequence + 1 WHERE user_id = ${userId}::uuid`;
    await tx`UPDATE planner_fact_stream SET last_sequence = last_sequence + 1 WHERE user_id = ${userId}::uuid`;
  });
}

function checkPage(page: PlannerBaselinePage, limit: number): void {
  expect(isGetPlannerBaselineResponse(page)).toBe(true);
  expect(hasPlannerBaselinePageOrder(page, limit)).toBe(true);
  expect(page.learners.every(hasPlannerBaselineRowIntegrity)).toBe(true);
}

async function readAll(source: ReturnType<typeof createPlannerBaselineSource>, limit: number): Promise<PlannerBaselinePage[]> {
  const pages: PlannerBaselinePage[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await source.getPlannerBaselinePage(after === undefined ? { limit } : { afterUserId: after, limit });
    checkPage(page, limit);
    pages.push(page);
    if (page.nextAfterUserId === null) return pages;
    after = page.nextAfterUserId;
  }
}

/**
 * A pass-through `postgres.Sql` whose `begin` runs `hook` once, right after the transaction's `afterStatement`-th
 * statement (1 = the page-id statement, which fixes the REPEATABLE READ snapshot; 2 = the day read; 3 = the task read;
 * 4 = the position read), and can replace the isolation clause (the READ COMMITTED bite).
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
              return async (text: string) => {
                const rows = await t.unsafe(text);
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

const counts = (l: PlannerBaselineLearner) => [l.days.length, l.tasks.length, l.plannerStreamPosition, l.plannerFactStreamPosition];

describe.skipIf(!W8_LIVE_PG_REQUIRED)("W8-B planner baseline — PostgreSQL 17 lane: snapshot consistency", () => {
  let scratch: PlannerScratchDatabase;
  let writer: postgres.Sql;

  beforeAll(async () => {
    scratch = await createPlannerScratchDatabase("w8b_baseline");
    writer = scratch.connect(4);
  });
  afterAll(async () => {
    await scratch?.drop();
  });

  it("paging is complete and stable while a concurrent writer commits (rows agree with both positions in every page)", async () => {
    const existing = Array.from({ length: 23 }, (_, i) => uuidN("5b000000", i + 1)).sort();
    let n = 0;
    for (const u of existing) {
      const days = 1 + (existing.indexOf(u) % 3);
      for (let k = 0; k < days; k++) await writeDay(scratch.sql, u, n++);
    }
    const source = createPlannerBaselineSource(scratch.sql);

    let stop = false;
    let writes = 0;
    const writerLoop = (async () => {
      while (!stop) {
        // existing learners AND brand-new ones (inserted anywhere in the uuid order)
        const target = writes % 3 === 0 ? randomUUID() : existing[writes % existing.length]!;
        await writeDay(writer, target, 1_000 + writes);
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
            // the rows and both positions come from ONE snapshot
            expect(learner.days.length, learner.userId).toBe(learner.plannerStreamPosition);
            expect(learner.tasks.length, learner.userId).toBe(learner.plannerFactStreamPosition);
          }
        }
        for (const u of existing) expect(seen.get(u), u).toBe(1);
        expect([...seen.values()].every((c) => c === 1)).toBe(true);
      }
    } finally {
      stop = true;
      await writerLoop;
    }
    expect(writes).toBeGreaterThan(0);
  });

  it("a write committed between two page reads is wholly out of the learner's rows AND positions; the next read has it wholly in", async () => {
    const u = uuidN("6b000000", 1);
    const after = uuidN("6affffff", 0);
    await writeDay(scratch.sql, u, 1);
    const before = await createPlannerBaselineSource(scratch.sql).getPlannerBaselinePage({ afterUserId: after, limit: 1 });
    expect(before.learners.map(counts)).toEqual([[1, 1, 1, 1]]);

    const midPageWrite = async () => {
      await writeDay(writer, u, 2);
      // non-vacuous: the write IS committed and visible to a fresh statement before the page's next statement runs
      const [{ c }] = await writer<{ c: number }[]>`SELECT count(*)::int AS c FROM program_days WHERE user_id = ${u}::uuid`;
      expect(c).toBe(2);
    };
    const torn = await createPlannerBaselineSource(interleaving(scratch.sql, midPageWrite)).getPlannerBaselinePage({ afterUserId: after, limit: 1 });
    checkPage(torn, 1);
    expect(torn.learners.map((l) => l.userId)).toEqual([u]);
    expect(torn.learners.map(counts)).toEqual([[1, 1, 1, 1]]);

    const next = await createPlannerBaselineSource(scratch.sql).getPlannerBaselinePage({ afterUserId: after, limit: 1 });
    expect(next.learners.map(counts)).toEqual([[2, 2, 2, 2]]);
    // plannerStreamPosition equals planner_stream.last_sequence (both read now, nothing writes this learner any more)
    const [{ s }] = await scratch.sql<{ s: string }[]>`SELECT last_sequence::text AS s FROM planner_stream WHERE user_id = ${u}::uuid`;
    expect(next.learners[0]!.plannerStreamPosition).toBe(Number(s));
  });

  it("a learner first written mid-page is not on that page at all (no half-visible new learner), and is on the next read", async () => {
    const u = uuidN("6e000000", 1);
    const after = uuidN("6dffffff", 0);
    const write = async () => {
      await writeDay(writer, u, 1);
    };
    const torn = await createPlannerBaselineSource(interleaving(scratch.sql, write)).getPlannerBaselinePage({ afterUserId: after, limit: 10 });
    expect(torn.learners.map((l) => l.userId)).not.toContain(u);
    const next = await createPlannerBaselineSource(scratch.sql).getPlannerBaselinePage({ afterUserId: after, limit: 10 });
    expect(next.learners.find((l) => l.userId === u)).toBeDefined();
    expect(counts(next.learners.find((l) => l.userId === u)!)).toEqual([1, 1, 1, 1]);
  });

  it("a commit between the row reads and the position read is invisible to both; bite: READ COMMITTED would tear them apart", async () => {
    const page = async (u: string, isolation?: string) => {
      const write = async () => {
        await writeDay(writer, u, 2);
      };
      const sql = interleaving(scratch.sql, write, isolation, 2);
      return (await createPlannerBaselineSource(sql).getPlannerBaselinePage({ afterUserId: u.replace(/.$/, "0"), limit: 1 })).learners[0]!;
    };
    const consistent = uuidN("6c000000", 1);
    await writeDay(scratch.sql, consistent, 1);
    const rr = await page(consistent);
    expect(rr.userId).toBe(consistent);
    expect(counts(rr)).toEqual([1, 1, 1, 1]);

    const torn = uuidN("6d000000", 1);
    await writeDay(scratch.sql, torn, 1);
    const rc = await page(torn, "isolation level read committed read only");
    expect(rc.userId).toBe(torn);
    // the interleaving really lands between the statements: under READ COMMITTED the days (read before the commit) and
    // the tasks and positions (read after it) disagree — exactly what the REPEATABLE READ page above rules out
    expect(counts(rc)).toEqual([1, 2, 2, 2]);
  });
});

describe.skipIf(!W8_LIVE_PG_REQUIRED)("W8-B planner baseline — PostgreSQL 17 lane: positions", () => {
  let scratch: PlannerScratchDatabase;

  beforeAll(async () => {
    scratch = await createPlannerScratchDatabase("w8b_positions");
  });
  afterAll(async () => {
    await scratch?.drop();
  });

  it("positions are 0 when no stream row exists, and each equals its own stream table otherwise", async () => {
    const a = uuidN("7a000000", 1);
    const b = uuidN("7a000000", 2);
    const c = uuidN("7a000000", 3);
    await scratch.sql`INSERT INTO program_days (user_id, date, day_number, phase) VALUES (${a}::uuid, DATE '2026-07-15', 1, 'temel')`;
    await scratch.sql`INSERT INTO planner_stream (user_id, last_sequence) VALUES (${b}::uuid, 4)`;
    await scratch.sql`INSERT INTO planner_fact_stream (user_id, last_sequence) VALUES (${c}::uuid, 481)`;
    const page = await createPlannerBaselineSource(scratch.sql).getPlannerBaselinePage({ afterUserId: uuidN("79ffffff", 0), limit: 10 });
    checkPage(page, 10);
    expect(page.learners.map((l) => [l.userId, ...counts(l)])).toEqual([
      [a, 1, 0, 0, 0],
      [b, 0, 0, 4, 0],
      [c, 0, 0, 0, 481],
    ]);
    expect(page.nextAfterUserId).toBeNull();
  });
});
