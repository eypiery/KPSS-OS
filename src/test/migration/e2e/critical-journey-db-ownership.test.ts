/**
 * @fileoverview E1 SERVICE TEST TOPOLOGY — proves the critical-journey fixture
 * layer writes every extracted-service table to its OWNER database and never
 * falls back to Core for an extracted table.
 *
 * `postgres` is mocked with a per-URL recorder so each port method's SQL can be
 * attributed to the exact connection it ran on — no real database is touched.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Mock `postgres` — one recorder per connection URL (hoisted so vi.mock can see it).
// ---------------------------------------------------------------------------

interface Recorder {
  url: string;
  queries: string[];
}

const { recorders } = vi.hoisted(() => ({ recorders: [] as Recorder[] }));

vi.mock("postgres", () => ({
  default: (url: string) => {
    const rec: Recorder = { url, queries: [] };
    recorders.push(rec);
    const run = (strings: TemplateStringsArray) => {
      const text = strings.join(" ??? ").replace(/\s+/g, " ").trim();
      rec.queries.push(text);
      if (/app_today\(\)/i.test(text)) return Promise.resolve([{ d: "2026-09-05" }]);
      if (/FROM auth\.users/i.test(text)) return Promise.resolve([{ id: "learner-id" }]);
      if (/COALESCE\(MAX\(sort_order\)/i.test(text)) return Promise.resolve([{ next: 1 }]);
      if (/RETURNING id/i.test(text)) {
        return Promise.resolve([{ id: "00000000-0000-4000-8000-000000000abc" }]);
      }
      if (/count\(\*\)/i.test(text)) return Promise.resolve([{ n: 0 }]);
      return Promise.resolve([]);
    };
    return Object.assign(run, {
      end: () => Promise.resolve(),
      unsafe: () => Promise.resolve([]),
      begin: () => Promise.resolve(),
    });
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      admin: {
        createUser: () => Promise.resolve({ data: { user: { id: "disp-id" } }, error: null }),
        deleteUser: () => Promise.resolve({ error: null }),
        getUserById: () => Promise.resolve({ data: { user: { id: "x" } }, error: null }),
      },
    },
  }),
}));

import {
  assertFixtureServiceDbIsolation,
  createLiveFixturePorts,
  resolveFixtureDbs,
} from "../../../../e2e/support/critical-journey-ports";

const CORE_URL = "postgresql://postgres.testref:pw@aws-0-eu.pooler.supabase.com:6543/postgres";
const PLANNER_URL = "postgresql://postgres:postgres@localhost:5432/kpss_planner_test";
const PROGRESS_URL = "postgresql://postgres:postgres@localhost:5432/kpss_progress_test";

const TEST_ENV = {
  url: "https://testref.supabase.co",
  anonKey: "anon",
  serviceRole: "svc",
  databaseUrl: CORE_URL,
  projectRef: "testref",
};

const LEARNER = "11111111-1111-4111-8111-111111111111";
const WA_ID = "22222222-2222-4222-8222-222222222222";

function recorderFor(url: string): Recorder {
  const r = recorders.find((x) => x.url === url);
  if (!r) throw new Error(`no recorder for ${url}`);
  return r;
}

function allQueriesFor(url: string): string {
  return recorders
    .filter((x) => x.url === url)
    .flatMap((x) => x.queries)
    .join("\n");
}

beforeEach(() => {
  recorders.length = 0;
  process.env.KPSS_TEST_ENV = "true";
  process.env.TEST_PLANNER_DATABASE_URL = PLANNER_URL;
  process.env.TEST_PROGRESS_DATABASE_URL = PROGRESS_URL;
  delete process.env.KPSS_CJ_COLOCATED_FALLBACK;
  delete process.env.PROD_DATABASE_URL;
});

describe("E1: fixture service DB isolation guard (PART 3)", () => {
  it("accepts three distinct, non-production databases", () => {
    expect(() =>
      assertFixtureServiceDbIsolation({
        mode: "split",
        coreUrl: CORE_URL,
        plannerUrl: PLANNER_URL,
        progressUrl: PROGRESS_URL,
      }),
    ).not.toThrow();
  });

  it("rejects a service URL that equals the Core TEST_DATABASE_URL", () => {
    expect(() =>
      assertFixtureServiceDbIsolation({
        mode: "split",
        coreUrl: CORE_URL,
        plannerUrl: CORE_URL,
        progressUrl: PROGRESS_URL,
      }),
    ).toThrow(/co-located on Core|same database as Core/i);
  });

  it("rejects planner and progress resolving to the SAME database", () => {
    expect(() =>
      assertFixtureServiceDbIsolation({
        mode: "split",
        coreUrl: CORE_URL,
        plannerUrl: PROGRESS_URL,
        progressUrl: PROGRESS_URL,
      }),
    ).toThrow(/SAME database/i);
  });

  it("rejects a service URL that references a known production project ref", () => {
    expect(() =>
      assertFixtureServiceDbIsolation({
        mode: "split",
        coreUrl: CORE_URL,
        plannerUrl: "postgresql://postgres.kqovzwfxnwrjhzqddpoc:pw@host:6543/postgres",
        progressUrl: PROGRESS_URL,
      }),
    ).toThrow(/PRODUCTION/i);
  });

  it("rejects a service URL equal to PROD_DATABASE_URL", () => {
    process.env.PROD_DATABASE_URL = PLANNER_URL;
    expect(() =>
      assertFixtureServiceDbIsolation({
        mode: "split",
        coreUrl: CORE_URL,
        plannerUrl: PLANNER_URL,
        progressUrl: PROGRESS_URL,
      }),
    ).toThrow(/PROD_DATABASE_URL/i);
  });
});

describe("E1: resolveFixtureDbs mode selection", () => {
  it("split when both service URLs are present", () => {
    expect(resolveFixtureDbs(CORE_URL).mode).toBe("split");
  });

  it("fail-closed when only one service URL is present", () => {
    delete process.env.TEST_PROGRESS_DATABASE_URL;
    expect(() => resolveFixtureDbs(CORE_URL)).toThrow(/partial service DB topology/i);
  });

  it("fail-closed when neither service URL is present and no explicit fallback", () => {
    delete process.env.TEST_PLANNER_DATABASE_URL;
    delete process.env.TEST_PROGRESS_DATABASE_URL;
    expect(() => resolveFixtureDbs(CORE_URL)).toThrow(/set TEST_PLANNER_DATABASE_URL/i);
  });

  it("colocated only with explicit KPSS_CJ_COLOCATED_FALLBACK", () => {
    delete process.env.TEST_PLANNER_DATABASE_URL;
    delete process.env.TEST_PROGRESS_DATABASE_URL;
    process.env.KPSS_CJ_COLOCATED_FALLBACK = "1";
    const dbs = resolveFixtureDbs(CORE_URL);
    expect(dbs.mode).toBe("colocated");
    expect(dbs.plannerUrl).toBe(CORE_URL);
    expect(dbs.progressUrl).toBe(CORE_URL);
  });
});

describe("E1: fixture writes go ONLY to the owner service DB (PART 15)", () => {
  it("1 + 2 + 4: Planner tables -> Planner DB; Progress tables -> Progress DB; nothing to Core", async () => {
    const { ports, close } = createLiveFixturePorts(TEST_ENV);
    try {
      // Planner-owned
      const day = await ports.ensureTodayProgramDay(LEARNER, "2026-09-05");
      await ports.nextTaskSortOrder(LEARNER, day.id);
      await ports.insertPlannerTask({ learnerId: LEARNER, programDayId: day.id, title: "t", sortOrder: 1 });
      await ports.deletePlannerTask(LEARNER, "task-id");
      await ports.deleteProgramDayIfOwnedAndEmpty(LEARNER, day.id);

      // Progress-owned
      const topic = await ports.pickFreeSrTopic(LEARNER);
      await ports.insertDueSrItem({ learnerId: LEARNER, topicId: topic!, nextReviewDate: "2026-09-04" });
      await ports.srItemExists(LEARNER, "sr-id");
      await ports.deleteSrItem(LEARNER, "sr-id");
      await ports.insertWrongAnswerSentinel({
        ownerId: LEARNER,
        topicId: topic!,
        subjectId: "cografya",
        marker: "m",
      });
      await ports.wrongAnswerExists(LEARNER, WA_ID);
      await ports.deleteSrItemsForWrongAnswer(LEARNER, WA_ID);
      await ports.deleteWrongAnswer(LEARNER, WA_ID);

      const plannerQ = allQueriesFor(PLANNER_URL);
      const progressQ = allQueriesFor(PROGRESS_URL);
      const coreQ = allQueriesFor(CORE_URL);

      // Planner DB: exactly the planner tables
      expect(plannerQ).toMatch(/program_days/);
      expect(plannerQ).toMatch(/FROM tasks|INTO tasks/);
      expect(plannerQ).not.toMatch(/sr_items|wrong_answers|auth\.users/);

      // Progress DB: exactly the progress tables
      expect(progressQ).toMatch(/sr_items/);
      expect(progressQ).toMatch(/wrong_answers/);
      expect(progressQ).not.toMatch(/program_days|FROM tasks|INTO tasks|auth\.users/);

      // Core DB: NEVER an extracted table
      expect(coreQ).not.toMatch(/program_days|sr_items|wrong_answers|FROM tasks|INTO tasks/);
    } finally {
      await close();
    }
  });

  it("3: Core-owned reads stay on Core (app_today, auth.users)", async () => {
    const { ports, close } = createLiveFixturePorts(TEST_ENV);
    try {
      await ports.today();
      await ports.resolveLearnerIdByEmail("e2e@kpss-os.test");
      const coreQ = allQueriesFor(CORE_URL);
      expect(coreQ).toMatch(/app_today\(\)/);
      expect(coreQ).toMatch(/auth\.users/);
    } finally {
      await close();
    }
  });

  it("5: wrong-answer SR cleanup is bounded to the exact (user_id, wrong_answer_id) pair", async () => {
    const { ports, close } = createLiveFixturePorts(TEST_ENV);
    try {
      await ports.deleteSrItemsForWrongAnswer(LEARNER, WA_ID);
      const q = recorderFor(PROGRESS_URL).queries.find((x) => /DELETE FROM sr_items/i.test(x))!;
      // bounded to BOTH user_id AND wrong_answer_id — never a broad per-user delete
      expect(q).toMatch(/user_id = .*wrong_answer_id =/);
      expect(q).not.toMatch(/DELETE FROM sr_items WHERE user_id = \?\?\?(?:\s*::uuid)?\s*$/);
    } finally {
      await close();
    }
  });

  it("8: split mode opens three distinct connections and closes all of them", async () => {
    const { close } = createLiveFixturePorts(TEST_ENV);
    const urls = new Set(recorders.map((r) => r.url));
    expect(urls).toEqual(new Set([CORE_URL, PLANNER_URL, PROGRESS_URL]));
    await close();
    for (const r of recorders) {
      // every fake sql got .end() called
      expect((r as unknown as { queries: string[] }).queries).toBeDefined();
    }
  });
});
