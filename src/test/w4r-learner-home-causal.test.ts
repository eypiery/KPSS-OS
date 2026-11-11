/**
 * W4-R — causal read-your-writes on the dashboard (`src/app/(app)/dashboard-data.ts`; docs/architecture/W4O_TO_W4T_READ_PATH.md
 * "W4-R"; PLATFORM_ARCHITECTURE §R6), against mocked owner edge clients, a mocked read-api edge client and a mocked
 * session highwater.
 *
 *  - The session's highwater is passed to the read route only when there is one (none → the plain W4-O call).
 *  - For EVERY one of the nine tiles served from the read model (W4-Q): when one of its sources is reported NOT covered,
 *    that tile is served from its selective authoritative fallback; when covered, from the read model. Tiles whose
 *    sources are covered keep the read-model value.
 *  - Never a full fan-out: a behind single-tile group runs only that tile's owner read; a behind core tile runs only the
 *    core bundle (once), never the other groups' reads.
 *  - Never blocks: the read model is fetched once per request and never retried or awaited for convergence.
 */

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import {
  LEARNER_HOME_SOURCE_NAMES,
  LEARNER_HOME_TILE_NAMES,
  LEARNER_HOME_TILE_SOURCES,
  type CausalWriteToken,
  type LearnerHomeCausalResponse,
  type LearnerHomeSourceName,
  type LearnerHomeTileName,
} from "@kpss/contracts";
import { FAN_OUT_VALUES, FIXTURE_TODAY, FIXTURE_USER_ID, LISTED_FALLBACK_VALUES, READ_MODEL_VALUES, learnerHomeResponse } from "@/lib/learner-home/__tests__/learner-home-fixtures";

const owners = vi.hoisted(() => ({
  userId: "",
  token: "",
  highwater: [] as CausalWriteToken[],
  getToday: vi.fn(),
  getRangeSummary: vi.fn(),
  getProgramOverview: vi.fn(),
  getDueReviews: vi.fn(),
  getDailyActivity: vi.fn(),
  listActiveInsights: vi.fn(),
  listExams: vi.fn(),
  getTodayComputedMetrics: vi.fn(),
  getLearnerHome: vi.fn(),
  readCausalHighwater: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: async () => (owners.userId ? { id: owners.userId, email: "w4r@kpss.test" } : null),
  getAuthenticatedUserToken: async () => (owners.token ? owners.token : null),
}));
vi.mock("@/lib/api-edge/planner-client", () => ({
  plannerServiceClient: { getToday: owners.getToday, getRangeSummary: owners.getRangeSummary, getProgramOverview: owners.getProgramOverview },
}));
vi.mock("@/lib/api-edge/progress-client", () => ({
  progressServiceClient: { getDueReviews: owners.getDueReviews, getDailyActivity: owners.getDailyActivity },
}));
vi.mock("@/lib/api-edge/analytics-client", () => ({ analyticsServiceClient: { listActiveInsights: owners.listActiveInsights } }));
vi.mock("@/lib/api-edge/exams-client", () => ({ examsServiceClient: { listExams: owners.listExams } }));
vi.mock("@/lib/api-edge/settings-client", () => ({ settingsServiceClient: { getSettings: vi.fn() } }));
vi.mock("@/lib/api-edge/read-api-client", () => ({ readApiServiceClient: { getLearnerHome: owners.getLearnerHome } }));
vi.mock("@/lib/causal-highwater", () => ({ readCausalHighwater: owners.readCausalHighwater }));
vi.mock("@/lib/derived-daily-metrics", () => ({ getTodayComputedMetrics: owners.getTodayComputedMetrics }));
vi.mock("@/lib/trt-date", () => ({ trtToday: () => "2026-11-11" }));

import { getActiveInsight, getDashboardCore, getExamTrend, getProgramStartInfo, getReviewQueueCount } from "@/app/(app)/dashboard-data";
import { renderAtRiskLabel, type DashboardTileValues } from "@/lib/learner-home/dashboard-tiles";
import { getLearnerHomeRoutingCounters, resetLearnerHomeRoutingCounters } from "@/lib/learner-home/routing";
import { resetReportedLearnerHomeFlags } from "@/lib/learner-home/compare-runner";

function installFanOutOwners(): void {
  const [risk1, risk2] = FAN_OUT_VALUES.atRiskTopics;
  owners.getToday.mockResolvedValue({ programDay: { phase: "temel", tasks: FAN_OUT_VALUES.todayTasks.map((t) => ({ ...t })) } });
  owners.getRangeSummary.mockResolvedValue({ tasksTotal: 10, tasksCompleted: 5, tasksCarried: 1, questionsTarget: 100 });
  owners.getDailyActivity.mockResolvedValue([{ date: "2026-11-10", totalQuestions: 40 }]);
  owners.getDueReviews.mockResolvedValue({
    items: [
      { id: risk1.id, topicId: "sayi-problemleri", nextReviewDate: "2026-11-09" },
      { id: risk2.id, topicId: null, nextReviewDate: FIXTURE_TODAY },
    ],
    dueTodayCount: 2,
    overdueCount: 1,
  });
  owners.getTodayComputedMetrics.mockResolvedValue({ disciplineScore: 61, streak: 4 });
  owners.getProgramOverview.mockResolvedValue({ days: [{ date: "2026-11-14" }] });
  owners.listExams.mockResolvedValue({ items: [{ totalNet: 50.123 }, { totalNet: 40 }] });
  owners.listActiveInsights.mockResolvedValue([{ ...FAN_OUT_VALUES.activeInsight }]);
}

const TILE_GETTERS: { readonly [K in LearnerHomeTileName]: () => Promise<DashboardTileValues[K]> } = {
  todayTasks: async () => (await getDashboardCore()).todayTasks,
  programStart: () => getProgramStartInfo(),
  weekSummary: async () => (await getDashboardCore()).weekSummary,
  atRiskTopics: async () => (await getDashboardCore()).atRiskTopics,
  reviewQueueCount: () => getReviewQueueCount(),
  examTrend: () => getExamTrend(),
  activeInsight: () => getActiveInsight(),
  disciplineScore: async () => (await getDashboardCore()).disciplineScore,
  streak: async () => (await getDashboardCore()).streak,
};

async function allTiles(): Promise<DashboardTileValues> {
  const entries = await Promise.all(LEARNER_HOME_TILE_NAMES.map(async (name) => [name, await TILE_GETTERS[name]()] as const));
  return Object.fromEntries(entries) as DashboardTileValues;
}

function readModelValue<K extends LearnerHomeTileName>(tile: K): DashboardTileValues[K] {
  const values: DashboardTileValues = {
    ...READ_MODEL_VALUES,
    atRiskTopics: READ_MODEL_VALUES.atRiskTopics.map((a) => ({ id: a.id, label: renderAtRiskLabel(a.topicId) })),
  };
  return values[tile];
}

/** A ready read-model response carrying coverage for a highwater over every source, `behind` ones NOT covered. */
function responseWithCoverage(behind: readonly LearnerHomeSourceName[]): LearnerHomeCausalResponse {
  return {
    ...learnerHomeResponse(),
    causalCoverage: LEARNER_HOME_SOURCE_NAMES.map((source) => ({ source, highwater: 30, covered: !behind.includes(source) })),
  };
}

const FULL_HIGHWATER: CausalWriteToken[] = LEARNER_HOME_SOURCE_NAMES.map((stream) => ({ stream, streamSequence: 30 }));
let warn: MockInstance<typeof console.warn>;
const savedTiles = process.env.LEARNER_HOME_TILES;
const savedCompare = process.env.LEARNER_HOME_COMPARE;

beforeEach(() => {
  delete process.env.LEARNER_HOME_COMPARE;
  process.env.LEARNER_HOME_TILES = LEARNER_HOME_TILE_NAMES.join(",");
  owners.userId = FIXTURE_USER_ID;
  owners.token = "synthetic-w4r-user-jwt";
  vi.clearAllMocks();
  installFanOutOwners();
  owners.readCausalHighwater.mockResolvedValue(FULL_HIGHWATER);
  owners.getLearnerHome.mockResolvedValue(responseWithCoverage([]));
  resetLearnerHomeRoutingCounters();
  resetReportedLearnerHomeFlags();
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  if (savedTiles === undefined) delete process.env.LEARNER_HOME_TILES;
  else process.env.LEARNER_HOME_TILES = savedTiles;
  if (savedCompare === undefined) delete process.env.LEARNER_HOME_COMPARE;
  else process.env.LEARNER_HOME_COMPARE = savedCompare;
  warn.mockRestore();
  vi.restoreAllMocks();
});

describe("W4-R — the session highwater reaches the read route", () => {
  it("with a highwater the read model is fetched with it", async () => {
    await getExamTrend();
    expect(owners.readCausalHighwater).toHaveBeenCalledWith(FIXTURE_USER_ID);
    expect(owners.getLearnerHome).toHaveBeenCalledWith(FIXTURE_USER_ID, FULL_HIGHWATER);
  });

  it("without one it is the plain W4-O call (no second argument)", async () => {
    owners.readCausalHighwater.mockResolvedValue([]);
    owners.getLearnerHome.mockResolvedValue(learnerHomeResponse());
    expect(await getExamTrend()).toEqual(readModelValue("examTrend"));
    expect(owners.getLearnerHome).toHaveBeenCalledWith(FIXTURE_USER_ID);
  });

  it("every source covered → every tile from the read model; no owner read at all", async () => {
    const values = await allTiles();
    for (const tile of LEARNER_HOME_TILE_NAMES) expect(values[tile], tile).toEqual(readModelValue(tile));
    for (const read of [owners.getToday, owners.getRangeSummary, owners.getDueReviews, owners.getProgramOverview, owners.listExams, owners.listActiveInsights, owners.getTodayComputedMetrics]) {
      expect(read).not.toHaveBeenCalled();
    }
  });
});

describe("W4-R — a tile BEHIND the session's write is served from its selective authoritative fallback", () => {
  it.each(LEARNER_HOME_TILE_NAMES)("%s: a source behind → the fallback value; covered tiles keep the read model", async (tile) => {
    const behind = [LEARNER_HOME_TILE_SOURCES[tile][0]];
    owners.getLearnerHome.mockResolvedValue(responseWithCoverage(behind));
    const values = await allTiles();
    expect(values[tile]).toEqual(LISTED_FALLBACK_VALUES[tile]);
    expect(getLearnerHomeRoutingCounters()[tile].fallbackBehind).toBeGreaterThan(0);
    expect(getLearnerHomeRoutingCounters()[tile].readModel).toBe(0);
    for (const other of LEARNER_HOME_TILE_NAMES) {
      const otherBehind = LEARNER_HOME_TILE_SOURCES[other].some((s) => behind.includes(s));
      if (!otherBehind) expect(getLearnerHomeRoutingCounters()[other].readModel, other).toBeGreaterThan(0);
    }
  });

  it.each(LEARNER_HOME_TILE_NAMES)("%s: the same sources covered → the read-model value", async (tile) => {
    owners.getLearnerHome.mockResolvedValue(responseWithCoverage(LEARNER_HOME_SOURCE_NAMES.filter((s) => !LEARNER_HOME_TILE_SOURCES[tile].includes(s))));
    expect(await TILE_GETTERS[tile]()).toEqual(readModelValue(tile));
    expect(getLearnerHomeRoutingCounters()[tile].fallbackBehind).toBe(0);
  });

  it("never a full fan-out: exams behind → only the exam owner read runs (the other eight tiles stay on the read model)", async () => {
    owners.getLearnerHome.mockResolvedValue(responseWithCoverage(["assessment.exams"]));
    const values = await allTiles();
    expect(values.examTrend).toEqual(FAN_OUT_VALUES.examTrend);
    for (const tile of LEARNER_HOME_TILE_NAMES.filter((t) => t !== "examTrend")) expect(values[tile], tile).toEqual(readModelValue(tile));
    expect(owners.listExams).toHaveBeenCalled();
    for (const read of [owners.getToday, owners.getRangeSummary, owners.getDueReviews, owners.getProgramOverview, owners.listActiveInsights, owners.getTodayComputedMetrics]) {
      expect(read).not.toHaveBeenCalled();
    }
  });

  it("never a full fan-out: insights behind → only the insight owner read runs", async () => {
    owners.getLearnerHome.mockResolvedValue(responseWithCoverage(["analytics.insights"]));
    expect(await getActiveInsight()).toEqual(FAN_OUT_VALUES.activeInsight);
    expect(await getExamTrend()).toEqual(readModelValue("examTrend"));
    expect(owners.listActiveInsights).toHaveBeenCalledTimes(1);
    expect(owners.listExams).not.toHaveBeenCalled();
    expect(owners.getToday).not.toHaveBeenCalled();
  });

  it("a behind core tile runs only the core bundle; the single-tile groups whose sources are covered stay on the read model", async () => {
    owners.getLearnerHome.mockResolvedValue(responseWithCoverage(["progress.study_sessions"]));
    const values = await allTiles();
    // study sessions feed weekSummary, disciplineScore and streak (behind) — todayTasks / atRiskTopics stay read model
    expect(values.weekSummary).toEqual(FAN_OUT_VALUES.weekSummary);
    expect(values.disciplineScore).toEqual(FAN_OUT_VALUES.disciplineScore);
    expect(values.streak).toEqual(FAN_OUT_VALUES.streak);
    expect(values.todayTasks).toEqual(readModelValue("todayTasks"));
    expect(values.atRiskTopics).toEqual(readModelValue("atRiskTopics"));
    for (const tile of ["programStart", "reviewQueueCount", "examTrend", "activeInsight"] as const) expect(values[tile], tile).toEqual(readModelValue(tile));
    expect(owners.getProgramOverview).not.toHaveBeenCalled();
    expect(owners.listExams).not.toHaveBeenCalled();
    expect(owners.listActiveInsights).not.toHaveBeenCalled();
  });

  it("never blocks or retries: the read model is fetched once per tile group and never awaited for convergence", async () => {
    owners.getLearnerHome.mockResolvedValue(responseWithCoverage([...LEARNER_HOME_SOURCE_NAMES]));
    const values = await allTiles();
    expect(values).toEqual(LISTED_FALLBACK_VALUES);
    // one read per tile group at most (React `cache()` is per request; outside a request each getter reads once)
    expect(owners.getLearnerHome.mock.calls.length).toBeLessThanOrEqual(LEARNER_HOME_TILE_NAMES.length);
  });

  it("reviewQueueCount behind after the learner's own review: the fallback counts each due item ONCE, never the double count (review finding)", async () => {
    // Before: A and B overdue, C due today → the read model shows 3. The learner reviews C; the projection has not
    // applied it (progress.review_items behind). Progress now answers A and B, both overdue: dueTodayCount 2 already
    // includes them, overdueCount 2. The double count would show 4 (higher than before the review); the right answer is 2.
    owners.getLearnerHome.mockResolvedValue(responseWithCoverage(["progress.review_items"]));
    owners.getDueReviews.mockResolvedValue({
      items: [
        { id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", topicId: "sayi-problemleri", nextReviewDate: "2026-11-08" },
        { id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e", topicId: null, nextReviewDate: "2026-11-09" },
      ],
      dueTodayCount: 2,
      overdueCount: 2,
    });
    expect(await getReviewQueueCount()).toBe(2);
    expect(getLearnerHomeRoutingCounters().reviewQueueCount.fallbackBehind).toBe(1);
    // counted against the Istanbul day the read model counts against
    expect(owners.getDueReviews).toHaveBeenCalledWith(owners.token, "2026-11-11");
  });

  it("reviewQueueCount UNLISTED keeps the pre-cutover fan-out (double count) — the rollback path is unchanged", async () => {
    process.env.LEARNER_HOME_TILES = "examTrend";
    expect(await getReviewQueueCount()).toBe(FAN_OUT_VALUES.reviewQueueCount);
    expect(getLearnerHomeRoutingCounters().reviewQueueCount).toEqual({ readModel: 0, fallbackUnavailable: 0, fallbackWarming: 0, fallbackBehind: 0 });
  });

  it("an unlisted tile is untouched by the highwater (W4-Q rollback still restores the old path)", async () => {
    process.env.LEARNER_HOME_TILES = "examTrend";
    owners.getLearnerHome.mockResolvedValue(responseWithCoverage(["planner.days"]));
    expect(await getExamTrend()).toEqual(readModelValue("examTrend"));
    expect((await getDashboardCore()).todayTasks).toEqual(FAN_OUT_VALUES.todayTasks);
    expect(getLearnerHomeRoutingCounters().todayTasks).toEqual({ readModel: 0, fallbackUnavailable: 0, fallbackWarming: 0, fallbackBehind: 0 });
  });
});
