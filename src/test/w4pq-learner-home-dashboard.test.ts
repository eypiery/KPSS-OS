/**
 * W4-P / W4-Q — the dashboard data module (`src/app/(app)/dashboard-data.ts`) with the LearnerHome rollout flags, against
 * mocked owner edge clients and a mocked read-api edge client (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-P", "W4-Q").
 *
 * W4-Q, for EVERY one of the nine tiles: listed + ready → the read-model value (at-risk labels rendered from topicId);
 * listed + read model unavailable → the fan-out value; listed + tile warming → the fan-out value; not listed → the
 * fan-out value and no read-model fetch at all. Unlisted tiles are untouched by a listed one; the core fan-out is skipped
 * only when all of its tiles are served from the read model.
 * W4-P: the comparison never delays the page (a read model that never answers does not block `getDashboardCore`), it is
 * classified with the allowlist, sampled, counted per tile, and its log lines carry no business value.
 * W4-S: with LEARNER_HOME_TILES UNSET every tile is served from the read model (the fan-out only as the selective per-tile
 * fallback); an explicit value — `LEARNER_HOME_TILES=` (empty) or a list — restores the fan-out for every unlisted tile
 * (rollback). The W4-P / W4-Q cases start from the explicit empty value, i.e. the pre-cutover fan-out, so each of them
 * still proves exactly the behaviour it proved before the default flip; the W4-S cases unset the flag.
 */

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { LEARNER_HOME_TILE_NAMES, type LearnerHomeResponse, type LearnerHomeTileName } from "@kpss/contracts";
import {
  ALLOWED_LOG_KEYS,
  EQUIVALENT_READ_MODEL_VALUES,
  FAN_OUT_VALUES,
  LISTED_FALLBACK_VALUES,
  FIXTURE_BUSINESS_STRINGS,
  FIXTURE_TODAY,
  FIXTURE_USER_ID,
  READ_MODEL_VALUES,
  learnerHomeResponse,
  responseWithWarmingTile,
} from "@/lib/learner-home/__tests__/learner-home-fixtures";

const owners = vi.hoisted(() => ({
  userId: "",
  token: "",
  getToday: vi.fn(),
  getRangeSummary: vi.fn(),
  getProgramOverview: vi.fn(),
  getDueReviews: vi.fn(),
  getDailyActivity: vi.fn(),
  listActiveInsights: vi.fn(),
  listExams: vi.fn(),
  getTodayComputedMetrics: vi.fn(),
  getLearnerHome: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: async () => (owners.userId ? { id: owners.userId, email: "w4pq@kpss.test" } : null),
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
vi.mock("@/lib/derived-daily-metrics", () => ({ getTodayComputedMetrics: owners.getTodayComputedMetrics }));
vi.mock("@/lib/trt-date", () => ({ trtToday: () => "2026-11-11" }));

import { getActiveInsight, getDashboardCore, getExamTrend, getProgramStartInfo, getReviewQueueCount } from "@/app/(app)/dashboard-data";
import { renderAtRiskLabel, type DashboardTileValues } from "@/lib/learner-home/dashboard-tiles";
import { getLearnerHomeCompareCounters, resetLearnerHomeCompareCounters } from "@/lib/learner-home/compare";
import { getLearnerHomeRoutingCounters, resetLearnerHomeRoutingCounters } from "@/lib/learner-home/routing";
import { resetReportedLearnerHomeFlags } from "@/lib/learner-home/compare-runner";

const TOKEN = "synthetic-w4pq-user-jwt";

/** Mock owner replies whose dashboard computation yields exactly FAN_OUT_VALUES. */
function installFanOutOwners(): void {
  const [risk1, risk2] = FAN_OUT_VALUES.atRiskTopics;
  owners.getToday.mockResolvedValue({ programDay: { phase: "temel", tasks: FAN_OUT_VALUES.todayTasks.map((t) => ({ ...t })) } });
  owners.getRangeSummary.mockResolvedValue({ tasksTotal: 10, tasksCompleted: 5, tasksCarried: 1, questionsTarget: 100 });
  owners.getDailyActivity.mockResolvedValue([
    { date: "2026-11-10", totalQuestions: 40 },
    { date: "2026-11-11", totalQuestions: 500 }, // today: outside the week window
  ]);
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

/** The value every exported getter yields for each tile. */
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

/** The read-model fixture value of `tile` in the dashboard's shape. */
function readModelValue<K extends LearnerHomeTileName>(tile: K): DashboardTileValues[K] {
  const values: DashboardTileValues = {
    ...READ_MODEL_VALUES,
    atRiskTopics: READ_MODEL_VALUES.atRiskTopics.map((a) => ({ id: a.id, label: renderAtRiskLabel(a.topicId) })),
  };
  return values[tile];
}

const ENV_KEYS = ["LEARNER_HOME_COMPARE", "LEARNER_HOME_TILES"] as const;
const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};
let warn: MockInstance<typeof console.warn>;

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  // Explicit rollback value (W4-S): the W4-P / W4-Q cases below start from the pre-cutover fan-out. W4-S cases unset it.
  process.env.LEARNER_HOME_TILES = "";
  owners.userId = FIXTURE_USER_ID;
  owners.token = TOKEN;
  vi.clearAllMocks();
  installFanOutOwners();
  owners.getLearnerHome.mockResolvedValue(learnerHomeResponse());
  resetLearnerHomeCompareCounters();
  resetLearnerHomeRoutingCounters();
  resetReportedLearnerHomeFlags();
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  warn.mockRestore();
  vi.restoreAllMocks();
});

/** How many owner reads of the dashboard's fan-out happened (the read-api client is not an owner read). */
function fanOutOwnerReads(): number {
  return [
    owners.getToday,
    owners.getRangeSummary,
    owners.getDueReviews,
    owners.getDailyActivity,
    owners.getTodayComputedMetrics,
    owners.getProgramOverview,
    owners.listExams,
    owners.listActiveInsights,
  ].reduce((sum, fn) => sum + fn.mock.calls.length, 0);
}

describe("W4-S — cutover: LEARNER_HOME_TILES unset serves every tile from the read model", () => {
  beforeEach(() => {
    delete process.env.LEARNER_HOME_TILES;
  });

  it("every tile is the read-model value and no owner fan-out read runs (compare is off outside development)", async () => {
    const values = await allTiles();
    for (const tile of LEARNER_HOME_TILE_NAMES) expect(values[tile], tile).toEqual(readModelValue(tile));
    expect(owners.getLearnerHome).toHaveBeenCalledWith(FIXTURE_USER_ID);
    expect(fanOutOwnerReads()).toBe(0);
    const routing = getLearnerHomeRoutingCounters();
    for (const tile of LEARNER_HOME_TILE_NAMES) expect(routing[tile].readModel, tile).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 0));
    expect(getLearnerHomeCompareCounters().runs.started).toBe(0);
  });

  it("read model unavailable → every tile falls back to its fan-out value (selective fallback, page still served)", async () => {
    owners.getLearnerHome.mockResolvedValue(null);
    expect(await allTiles()).toEqual(LISTED_FALLBACK_VALUES);
    const routing = getLearnerHomeRoutingCounters();
    for (const tile of LEARNER_HOME_TILE_NAMES) {
      expect(routing[tile].readModel, tile).toBe(0);
      expect(routing[tile].fallbackUnavailable, tile).toBeGreaterThan(0);
    }
  });

  it("a read-api client that throws is treated as unavailable under the default too", async () => {
    owners.getLearnerHome.mockRejectedValue(new Error("unreachable"));
    expect(await allTiles()).toEqual(LISTED_FALLBACK_VALUES);
  });

  it("one warming source → only its tiles use the fan-out; the other groups' fan-out reads stay skipped", async () => {
    owners.getLearnerHome.mockResolvedValue(responseWithWarmingTile("examTrend"));
    const values = await allTiles();
    expect(values.examTrend).toEqual(FAN_OUT_VALUES.examTrend);
    for (const tile of LEARNER_HOME_TILE_NAMES.filter((n) => n !== "examTrend")) expect(values[tile], tile).toEqual(readModelValue(tile));
    expect(owners.listExams).toHaveBeenCalled();
    expect(owners.getToday).not.toHaveBeenCalled();
    expect(owners.getDueReviews).not.toHaveBeenCalled();
    expect(owners.listActiveInsights).not.toHaveBeenCalled();
    expect(getLearnerHomeRoutingCounters().examTrend.fallbackWarming).toBeGreaterThan(0);
  });

  it.each(LEARNER_HOME_TILE_NAMES)("%s warming under the default → that tile is its fan-out value", async (tile) => {
    owners.getLearnerHome.mockResolvedValue(responseWithWarmingTile(tile));
    expect(await TILE_GETTERS[tile]()).toEqual(LISTED_FALLBACK_VALUES[tile]);
    expect(getLearnerHomeRoutingCounters()[tile].fallbackWarming).toBeGreaterThan(0);
  });

  it("compare mode stays available under the default: the fan-out runs in the background, the page serves the read model", async () => {
    process.env.LEARNER_HOME_COMPARE = "on";
    owners.getLearnerHome.mockResolvedValue(learnerHomeResponse({ values: EQUIVALENT_READ_MODEL_VALUES }));
    const core = await getDashboardCore();
    expect(core.todayTasks).toEqual(EQUIVALENT_READ_MODEL_VALUES.todayTasks);
    await vi.waitFor(() => {
      const { runs } = getLearnerHomeCompareCounters();
      expect(runs.started).toBe(1);
      expect(runs.completed + runs.failed + runs.skippedDayBoundary).toBe(1);
    });
    expect(getLearnerHomeCompareCounters().runs.completed).toBe(1);
    expect(owners.getToday).toHaveBeenCalled();
    for (const tile of LEARNER_HOME_TILE_NAMES) expect(getLearnerHomeCompareCounters().tiles[tile].mismatches, tile).toBe(0);
  });

  it.each([
    {
      name: "planner outage (core catch path)",
      fail: () => owners.getToday.mockRejectedValue(new Error("Planner API 503")),
      excused: ["todayTasks", "atRiskTopics", "weekSummary", "disciplineScore", "streak"] as const,
    },
    { name: "due reviews answer null", fail: () => owners.getDueReviews.mockResolvedValue(null), excused: ["atRiskTopics", "reviewQueueCount"] as const },
    { name: "exams answer null", fail: () => owners.listExams.mockResolvedValue(null), excused: ["examTrend"] as const },
    { name: "program overview throws", fail: () => owners.getProgramOverview.mockRejectedValue(new Error("Planner API 503")), excused: ["programStart"] as const },
  ])("compare: an owner failure on the fan-out side ($name) is `fanOutUnavailable`, never a read-model mismatch (review finding)", async (c) => {
    process.env.LEARNER_HOME_COMPARE = "on";
    owners.getLearnerHome.mockResolvedValue(learnerHomeResponse({ values: EQUIVALENT_READ_MODEL_VALUES }));
    c.fail();
    await getDashboardCore();
    await vi.waitFor(() => expect(getLearnerHomeCompareCounters().runs.completed).toBe(1));
    const { tiles } = getLearnerHomeCompareCounters();
    const excused: readonly LearnerHomeTileName[] = c.excused;
    for (const tile of LEARNER_HOME_TILE_NAMES) {
      expect(tiles[tile].mismatches, tile).toBe(0);
      expect(tiles[tile].fanOutUnavailable, tile).toBe(excused.includes(tile) ? 1 : 0);
    }
    const lines = warn.mock.calls.map((call) => String(call[0]));
    expect(lines.some((l) => l.includes("learner_home.compare.mismatch"))).toBe(false);
    expect(lines.filter((l) => l.includes("learner_home.compare.fan_out_unavailable"))).toHaveLength(excused.length);
  });
});

describe("W4-S — rollback: an explicit LEARNER_HOME_TILES restores the fan-out", () => {
  it("LEARNER_HOME_TILES= (empty) → every tile is the fan-out value and the read model is never fetched", async () => {
    process.env.LEARNER_HOME_TILES = "";
    expect(await allTiles()).toEqual(FAN_OUT_VALUES);
    await new Promise((r) => setTimeout(r, 0));
    expect(owners.getLearnerHome).not.toHaveBeenCalled();
    expect(getLearnerHomeCompareCounters().runs.started).toBe(0);
    const routing = getLearnerHomeRoutingCounters();
    for (const tile of LEARNER_HOME_TILE_NAMES) {
      expect(routing[tile], tile).toEqual({ readModel: 0, fallbackUnavailable: 0, fallbackWarming: 0, fallbackBehind: 0 });
    }
  });

  it("an explicit list → only the listed tiles from the read model; every other tile is the fan-out again", async () => {
    process.env.LEARNER_HOME_TILES = "examTrend,streak";
    const values = await allTiles();
    expect(values.examTrend).toEqual(readModelValue("examTrend"));
    expect(values.streak).toEqual(readModelValue("streak"));
    for (const tile of LEARNER_HOME_TILE_NAMES.filter((n) => n !== "examTrend" && n !== "streak")) {
      expect(values[tile], tile).toEqual(FAN_OUT_VALUES[tile]);
    }
  });

  it("a list of only unknown names serves no tile (never the all-tiles default) and is reported by flag name only", async () => {
    process.env.LEARNER_HOME_TILES = "all";
    expect(await allTiles()).toEqual(FAN_OUT_VALUES);
    expect(owners.getLearnerHome).not.toHaveBeenCalled();
    const lines = warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("learner_home.flags.invalid"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('"all"');
  });

  it("the flag is read per request: unset → read model, LEARNER_HOME_TILES= → fan-out, unset again → read model", async () => {
    delete process.env.LEARNER_HOME_TILES;
    expect((await getDashboardCore()).streak).toBe(READ_MODEL_VALUES.streak);
    process.env.LEARNER_HOME_TILES = "";
    expect((await getDashboardCore()).streak).toBe(FAN_OUT_VALUES.streak);
    delete process.env.LEARNER_HOME_TILES;
    expect((await getDashboardCore()).streak).toBe(READ_MODEL_VALUES.streak);
  });
});

describe("W4-Q — LEARNER_HOME_TILES per tile", () => {
  it.each(LEARNER_HOME_TILE_NAMES)("%s: listed + ready → read model; every other tile stays the fan-out value", async (tile) => {
    process.env.LEARNER_HOME_TILES = tile;
    const values = await allTiles();
    expect(values[tile]).toEqual(readModelValue(tile));
    expect(values[tile]).not.toEqual(FAN_OUT_VALUES[tile]);
    for (const other of LEARNER_HOME_TILE_NAMES.filter((n) => n !== tile)) expect(values[other], other).toEqual(FAN_OUT_VALUES[other]);
    expect(owners.getLearnerHome).toHaveBeenCalledWith(FIXTURE_USER_ID);
    expect(getLearnerHomeRoutingCounters()[tile].readModel).toBeGreaterThan(0);
  });

  it.each(LEARNER_HOME_TILE_NAMES)("%s: listed + read model unavailable → fan-out value", async (tile) => {
    process.env.LEARNER_HOME_TILES = tile;
    owners.getLearnerHome.mockResolvedValue(null);
    expect(await TILE_GETTERS[tile]()).toEqual(LISTED_FALLBACK_VALUES[tile]);
    expect(getLearnerHomeRoutingCounters()[tile]).toMatchObject({ readModel: 0, fallbackWarming: 0 });
    expect(getLearnerHomeRoutingCounters()[tile].fallbackUnavailable).toBeGreaterThan(0);
  });

  it.each(LEARNER_HOME_TILE_NAMES)("%s: listed + tile warming → fan-out value", async (tile) => {
    process.env.LEARNER_HOME_TILES = tile;
    const home = responseWithWarmingTile(tile);
    expect(home.tiles[tile]).toEqual({ status: "warming" });
    owners.getLearnerHome.mockResolvedValue(home);
    expect(await TILE_GETTERS[tile]()).toEqual(LISTED_FALLBACK_VALUES[tile]);
    expect(getLearnerHomeRoutingCounters()[tile]).toMatchObject({ readModel: 0, fallbackUnavailable: 0 });
    expect(getLearnerHomeRoutingCounters()[tile].fallbackWarming).toBeGreaterThan(0);
  });

  it("a read-api client that throws is treated as unavailable (fan-out served, nothing surfaces)", async () => {
    process.env.LEARNER_HOME_TILES = "examTrend,streak";
    owners.getLearnerHome.mockRejectedValue(new Error("unreachable"));
    expect(await getExamTrend()).toEqual(FAN_OUT_VALUES.examTrend);
    expect((await getDashboardCore()).streak).toBe(FAN_OUT_VALUES.streak);
  });

  it("all nine listed and ready → every tile from the read model; the core fan-out is skipped entirely", async () => {
    process.env.LEARNER_HOME_TILES = LEARNER_HOME_TILE_NAMES.join(",");
    const values = await allTiles();
    for (const tile of LEARNER_HOME_TILE_NAMES) expect(values[tile], tile).toEqual(readModelValue(tile));
    expect(owners.getToday).not.toHaveBeenCalled();
    expect(owners.getRangeSummary).not.toHaveBeenCalled();
    expect(owners.getDueReviews).not.toHaveBeenCalled();
    expect(owners.getTodayComputedMetrics).not.toHaveBeenCalled();
    expect(owners.getProgramOverview).not.toHaveBeenCalled();
    expect(owners.listExams).not.toHaveBeenCalled();
    expect(owners.listActiveInsights).not.toHaveBeenCalled();
  });

  it("a partially served core bundle still runs the fan-out for its unlisted / warming tiles (selective fallback)", async () => {
    process.env.LEARNER_HOME_TILES = "todayTasks,weekSummary";
    // study sessions WARMING: weekSummary is warming while todayTasks (planner days only) is ready
    owners.getLearnerHome.mockResolvedValue(learnerHomeResponse({ warmingSources: ["progress.study_sessions"] }));
    const core = await getDashboardCore();
    expect(core.todayTasks).toEqual(READ_MODEL_VALUES.todayTasks);
    expect(core.weekSummary).toEqual(FAN_OUT_VALUES.weekSummary); // warming → fan-out
    expect(core.streak).toBe(FAN_OUT_VALUES.streak); // unlisted
    expect(owners.getToday).toHaveBeenCalled();
  });

  it("no signed-in learner: the read model is not fetched and the fan-out's empty values are served", async () => {
    process.env.LEARNER_HOME_TILES = LEARNER_HOME_TILE_NAMES.join(",");
    owners.userId = "";
    owners.token = "";
    const core = await getDashboardCore();
    expect(core).toEqual({ todayTasks: [], atRiskTopics: [], weekSummary: null, disciplineScore: null, streak: null });
    expect(await getReviewQueueCount()).toBe(0);
    expect(owners.getLearnerHome).not.toHaveBeenCalled();
  });

  it("unknown names are ignored and reported once by flag name only", async () => {
    process.env.LEARNER_HOME_TILES = "streak,not-a-tile";
    expect((await getDashboardCore()).streak).toBe(READ_MODEL_VALUES.streak);
    await getDashboardCore();
    const lines = warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("learner_home.flags.invalid"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("not-a-tile");
  });
});

describe("W4-P — LEARNER_HOME_COMPARE", () => {
  async function settled(): Promise<void> {
    await vi.waitFor(() => {
      const { runs } = getLearnerHomeCompareCounters();
      expect(runs.completed + runs.failed + runs.skippedDayBoundary).toBe(runs.started);
    });
  }

  function compareLines(): string[] {
    return warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("learner_home.compare"));
  }

  it("never delays the page: a read model that never answers does not block getDashboardCore", async () => {
    process.env.LEARNER_HOME_COMPARE = "on";
    let release: (v: LearnerHomeResponse) => void = () => undefined;
    owners.getLearnerHome.mockReturnValue(new Promise<LearnerHomeResponse>((resolve) => (release = resolve)));
    const core = await getDashboardCore();
    expect(core).toEqual({
      todayTasks: FAN_OUT_VALUES.todayTasks,
      atRiskTopics: FAN_OUT_VALUES.atRiskTopics,
      weekSummary: FAN_OUT_VALUES.weekSummary,
      disciplineScore: FAN_OUT_VALUES.disciplineScore,
      streak: FAN_OUT_VALUES.streak,
    });
    await vi.waitFor(() => expect(getLearnerHomeCompareCounters().runs.started).toBe(1));
    expect(getLearnerHomeCompareCounters().runs.completed).toBe(0);
    release(learnerHomeResponse({ values: EQUIVALENT_READ_MODEL_VALUES }));
    await settled();
    expect(getLearnerHomeCompareCounters().runs.completed).toBe(1);
  });

  it("an equivalent read model (allowlisted differences only) records zero mismatches and logs nothing", async () => {
    process.env.LEARNER_HOME_COMPARE = "on";
    owners.getLearnerHome.mockResolvedValue(learnerHomeResponse({ values: EQUIVALENT_READ_MODEL_VALUES }));
    await getDashboardCore();
    await settled();
    const { tiles, runs } = getLearnerHomeCompareCounters();
    expect(runs).toEqual({ started: 1, completed: 1, skippedDayBoundary: 0, failed: 0 });
    for (const tile of LEARNER_HOME_TILE_NAMES) {
      expect(tiles[tile].samples, tile).toBe(1);
      expect(tiles[tile].mismatches, tile).toBe(0);
    }
    expect(tiles.reviewQueueCount.allowed).toBe(1);
    expect(tiles.examTrend.allowed).toBe(1);
    expect(tiles.atRiskTopics.matches).toBe(1);
    expect(compareLines()).toEqual([]);
  });

  it("mismatches are counted per tile and logged with tile + field + class only — never a business value", async () => {
    process.env.LEARNER_HOME_COMPARE = "on";
    await getDashboardCore();
    await settled();
    const { tiles } = getLearnerHomeCompareCounters();
    for (const tile of LEARNER_HOME_TILE_NAMES) expect(tiles[tile].mismatches, tile).toBe(1);
    const lines = compareLines();
    expect(lines.length).toBeGreaterThanOrEqual(LEARNER_HOME_TILE_NAMES.length);
    for (const line of lines) {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      expect(Object.keys(parsed).every((k) => ALLOWED_LOG_KEYS.has(k)), line).toBe(true);
      expect(parsed.event).toBe("learner_home.compare.mismatch");
      for (const value of FIXTURE_BUSINESS_STRINGS) expect(line.includes(value), "a log line leaks a business value").toBe(false);
      expect(line).not.toContain(TOKEN);
      expect(line).not.toMatch(/\d/);
    }
  });

  it("the comparison runs even when tiles are served from the read model (fan-out computed as today)", async () => {
    process.env.LEARNER_HOME_COMPARE = "on";
    process.env.LEARNER_HOME_TILES = LEARNER_HOME_TILE_NAMES.join(",");
    owners.getLearnerHome.mockResolvedValue(learnerHomeResponse({ values: EQUIVALENT_READ_MODEL_VALUES }));
    await getDashboardCore();
    await settled();
    expect(owners.getToday).toHaveBeenCalled();
    expect(getLearnerHomeCompareCounters().tiles.todayTasks).toMatchObject({ samples: 1, matches: 1 });
  });

  it("an unavailable read model is one bare event and `unavailable` on every tile", async () => {
    process.env.LEARNER_HOME_COMPARE = "on";
    owners.getLearnerHome.mockResolvedValue(null);
    await getDashboardCore();
    await settled();
    expect(compareLines().map((l) => JSON.parse(l))).toEqual([{ level: "warn", service: "kpss-bff", event: "learner_home.compare.unavailable" }]);
    for (const tile of LEARNER_HOME_TILE_NAMES) expect(getLearnerHomeCompareCounters().tiles[tile].unavailable, tile).toBe(1);
  });

  it("sample:N compares only the sampled loads", async () => {
    process.env.LEARNER_HOME_COMPARE = "sample:20";
    const random = vi.spyOn(Math, "random");
    random.mockReturnValue(0.5);
    await getDashboardCore();
    await new Promise((r) => setTimeout(r, 0));
    expect(getLearnerHomeCompareCounters().runs.started).toBe(0);
    expect(owners.getLearnerHome).not.toHaveBeenCalled();

    random.mockReturnValue(0.1);
    await getDashboardCore();
    await settled();
    expect(getLearnerHomeCompareCounters().runs.started).toBe(1);
  });

  it("off never fetches the read model; nor does a load without a signed-in learner", async () => {
    process.env.LEARNER_HOME_COMPARE = "off";
    await getDashboardCore();
    await new Promise((r) => setTimeout(r, 0));
    expect(owners.getLearnerHome).not.toHaveBeenCalled();

    process.env.LEARNER_HOME_COMPARE = "on";
    owners.userId = "";
    owners.token = "";
    await getDashboardCore();
    await new Promise((r) => setTimeout(r, 0));
    expect(owners.getLearnerHome).not.toHaveBeenCalled();
    expect(getLearnerHomeCompareCounters().runs.started).toBe(0);
  });
});
