/**
 * @fileoverview W9-B — live PostgreSQL 17 lane of `assessment.get-historical-results-baseline` v1
 * (WAVE9_EXECUTION_BRIEF §2 T7, T8, T11, §4 "W9-B").
 *
 *   W9_LIVE_PG_REQUIRED=1 W9_EXAMS_LIVE_PG_URL=<PG17 admin URL> npx vitest run <this file>
 *
 * Default lane (`W9_LIVE_PG_REQUIRED` unset): SKIPPED, and that skip is evidence of nothing. With `W9_LIVE_PG_REQUIRED=1`
 * a missing URL or an unreachable server FAILS in `beforeAll`. Each describe creates and drops its own scratch database
 * (`support/w9-live-pg-lane.ts`; never PGlite).
 *
 * Proven here:
 *  1. the dataset seeded through the real routes on PG17 is served exactly as W9-C's 3-page golden (the all-deleted user
 *     with `exams: []` and its stream watermark 4; the never-had user absent);
 *  2. a writer committing MID-PAGE (right after the page's first statement, or between the exam read and the watermark
 *     read) is wholly OUT of the user's exams AND watermark; the next read sees it wholly IN; the same interleaving under
 *     READ COMMITTED tears exams and watermark apart (bite);
 *  3. under a concurrent writer (the real `createExam` write path, one stream step per exam) every page agrees with its
 *     watermark for every user (`#exams == watermark`), pages are strictly ascending and no user is skipped;
 *  4. microsecond timestamps survive (`.US` present and equal to the row's `to_char`, and to the imported value).
 */

import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  hasHistoricalResultsBaselinePageOrder,
  hasHistoricalResultsBaselineRecordOrder,
  isGetHistoricalResultsBaselineResponse,
  type GetHistoricalResultsBaselineResponseV1,
} from "@kpss/contracts";
import { createHistoricalResultsBaselineSource } from "../adapters/historical-results-baseline-source.js";
import { createPostgresExamsRepository } from "../adapters/postgres-exams-repository.js";
import {
  W9B_PAGES_GOLDEN_PATH,
  W9_LIVE_PG_REQUIRED,
  createExamsScratchDatabase,
  readW9BJson,
  seedW9BaselineDataset,
  startW9BHarness,
  w9bDatasetUserIds,
  type ExamsScratchDatabase,
  type W9BPagesGolden,
} from "./support/w9-live-pg-lane.js";

const uuidN = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
type Source = ReturnType<typeof createHistoricalResultsBaselineSource>;

async function readAll(source: Source, limit: number): Promise<GetHistoricalResultsBaselineResponseV1[]> {
  const pages: GetHistoricalResultsBaselineResponseV1[] = [];
  let after: string | null = null;
  for (let i = 0; i < 1000; i++) {
    const page = await source.listHistoricalResultsBaseline(after, limit);
    expect(isGetHistoricalResultsBaselineResponse(page)).toBe(true);
    expect(hasHistoricalResultsBaselinePageOrder(page, limit)).toBe(true);
    expect(page.users.every(hasHistoricalResultsBaselineRecordOrder)).toBe(true);
    pages.push(page);
    if (page.nextAfterUserId === null) return pages;
    after = page.nextAfterUserId;
  }
  throw new Error("paging did not terminate");
}

/** One genel_deneme for `userId` through the REAL write path (emits its event and advances the exams stream by one). */
async function writeExam(sql: postgres.Sql, userId: string, n: number): Promise<void> {
  await createPostgresExamsRepository(sql).createExam(userId, {
    date: "2026-03-01",
    name: `w9b live ${n}`,
    type: "genel_deneme",
    totalQuestions: 120,
    subjectResults: [{ subjectId: "9b000000-0000-4000-8000-000000000001", correct: 10, wrong: 4, blank: 16 }],
  });
}

/**
 * A pass-through `postgres.Sql` whose `begin` runs `hook` once, right after the transaction's `afterStatement`-th
 * statement (1 = the page-id statement, which fixes the REPEATABLE READ snapshot; 2 = the exam read), and can replace
 * the isolation clause (the READ COMMITTED bite).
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
                count += 1;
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

describe.skipIf(!W9_LIVE_PG_REQUIRED)("W9-B live PG17 — the seeded dataset is served as W9-C's pages golden", () => {
  let db: ExamsScratchDatabase;
  beforeAll(async () => {
    db = await createExamsScratchDatabase("w9b_golden");
    const h = await startW9BHarness(db.sql, w9bDatasetUserIds());
    try {
      await seedW9BaselineDataset(h);
    } finally {
      await h.close();
    }
  }, 120_000);
  afterAll(async () => {
    await db?.drop();
  });

  it("limit 2 reproduces the 3-page golden; the all-deleted user has exams: [] at watermark 4; the never-had user is absent", async () => {
    const golden = readW9BJson<W9BPagesGolden>(W9B_PAGES_GOLDEN_PATH);
    const pages = await readAll(createHistoricalResultsBaselineSource(db.sql), golden.limit);
    expect(pages).toEqual(golden.pages.map((p) => p.response));
    const users = pages.flatMap((p) => p.users);
    expect(users.find((u) => u.userId === "9a000000-0000-4000-8000-000000000003")).toEqual({ userId: "9a000000-0000-4000-8000-000000000003", watermark: 4, exams: [] });
    expect(users.some((u) => u.userId === "9a000000-0000-4000-8000-000000000004")).toBe(false);
  });

  it("microsecond timestamps survive: equal to the row's to_char(.US) and to the imported values", async () => {
    const users = (await readAll(createHistoricalResultsBaselineSource(db.sql), 20)).flatMap((p) => p.users);
    const exam = users.flatMap((u) => u.exams).find((e) => e.id === "9e000000-0001-4000-8000-000000000003")!;
    expect(exam.createdAt).toBe("2026-07-05T09:30:00.250125Z");
    const [row] = await db.sql<{ c: string; u: string; us: string }[]>`
      SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS c,
             to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS u,
             (extract(microseconds FROM created_at)::bigint % 1000000)::text AS us
      FROM exams WHERE id = ${exam.id}::uuid`;
    expect(exam.createdAt).toBe(row!.c);
    expect(exam.updatedAt).toBe(row!.u);
    expect(row!.us).toBe("250125");
  });
});

describe.skipIf(!W9_LIVE_PG_REQUIRED)("W9-B live PG17 — snapshot consistency (one REPEATABLE READ READ ONLY transaction per page)", () => {
  let db: ExamsScratchDatabase;
  let writer: postgres.Sql;
  const A = uuidN("9b9b0000", 1);
  const B = uuidN("9b9b0000", 2);

  beforeAll(async () => {
    db = await createExamsScratchDatabase("w9b_mid");
    writer = db.connect(2);
    for (const [u, k] of [
      [A, 1],
      [A, 2],
      [B, 3],
    ] as const) await writeExam(writer, u, k);
  }, 120_000);
  afterAll(async () => {
    await db?.drop();
  });

  it("a writer committing right after the page's FIRST statement is wholly out; the next read sees it wholly in", async () => {
    const source = createHistoricalResultsBaselineSource(interleaving(db.sql, () => writeExam(writer, A, 10)));
    const page = await source.listHistoricalResultsBaseline(null, 10);
    const a = page.users.find((u) => u.userId === A)!;
    expect(a.exams.length).toBe(2);
    expect(a.watermark).toBe(2);
    const after = await createHistoricalResultsBaselineSource(db.sql).listHistoricalResultsBaseline(null, 10);
    const a2 = after.users.find((u) => u.userId === A)!;
    expect(a2.exams.length).toBe(3);
    expect(a2.watermark).toBe(3);
  });

  it("a writer committing between the exam read and the watermark read is wholly out; READ COMMITTED tears them apart (bite)", async () => {
    const before = (await createHistoricalResultsBaselineSource(db.sql).listHistoricalResultsBaseline(null, 10)).users.find((u) => u.userId === B)!;
    const rr = createHistoricalResultsBaselineSource(interleaving(db.sql, () => writeExam(writer, B, 20), undefined, 2));
    const consistent = (await rr.listHistoricalResultsBaseline(null, 10)).users.find((u) => u.userId === B)!;
    expect(consistent.exams.length).toBe(before.exams.length);
    expect(consistent.watermark).toBe(before.watermark);

    const rc = createHistoricalResultsBaselineSource(interleaving(db.sql, () => writeExam(writer, B, 21), "isolation level read committed read only", 2));
    const torn = (await rc.listHistoricalResultsBaseline(null, 10)).users.find((u) => u.userId === B)!;
    expect(torn.watermark).toBe(torn.exams.length + 1); // exams read before the commit, watermark after it
  });
});

describe.skipIf(!W9_LIVE_PG_REQUIRED)("W9-B live PG17 — paging under a concurrent writer", () => {
  let db: ExamsScratchDatabase;
  let writer: postgres.Sql;
  const USERS = Array.from({ length: 12 }, (_, i) => uuidN("9b9c0000", i + 1));

  beforeAll(async () => {
    db = await createExamsScratchDatabase("w9b_conc");
    writer = db.connect(4);
    for (const [i, u] of USERS.entries()) await writeExam(writer, u, i);
  }, 120_000);
  afterAll(async () => {
    await db?.drop();
  });

  it("every page agrees with its watermarks, no user is skipped or duplicated, while exams are being written", async () => {
    let stop = false;
    let n = 1000;
    const loop = (async () => {
      while (!stop) await writeExam(writer, USERS[n++ % USERS.length]!, n);
    })();
    try {
      for (let round = 0; round < 5; round++) {
        const pages = await readAll(createHistoricalResultsBaselineSource(db.sql), 3);
        const seen = pages.flatMap((p) => p.users);
        expect(seen.map((u) => u.userId)).toEqual(USERS);
        for (const u of seen) expect(u.exams.length, `${u.userId} round ${round}`).toBe(u.watermark);
      }
    } finally {
      stop = true;
      await loop;
    }
    expect(n).toBeGreaterThan(1000);
  });
});
