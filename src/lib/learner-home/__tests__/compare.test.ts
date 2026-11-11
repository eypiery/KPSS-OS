/**
 * W4-P — tile-by-tile classification of the fan-out against the read model, the W4-O allowlist (and its exact bounds),
 * the per-tile counters, the log events (tile + field + class only) and the background runner (never throws, never
 * awaited by the caller, day-boundary skip, sampling).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEARNER_HOME_TILE_NAMES, type LearnerHomeTileName } from "@kpss/contracts";
import {
  compareLearnerHome,
  compareLearnerHomeTile,
  getLearnerHomeCompareCounters,
  learnerHomeCompareLogEvents,
  recordLearnerHomeComparison,
  resetLearnerHomeCompareCounters,
  type LearnerHomeCompareLogEvent,
  type LearnerHomeTileComparison,
} from "../compare";
import { reportInvalidLearnerHomeFlags, resetReportedLearnerHomeFlags, runLearnerHomeComparison, scheduleLearnerHomeComparison } from "../compare-runner";
import { renderAtRiskLabel, type DashboardTileValues } from "../dashboard-tiles";
import { readLearnerHomeFlags } from "../flags";
import {
  ALLOWED_LOG_KEYS,
  EQUIVALENT_READ_MODEL_VALUES,
  FAN_OUT_VALUES,
  FIXTURE_BUSINESS_STRINGS,
  FIXTURE_TODAY,
  READ_MODEL_VALUES,
  learnerHomeResponse,
  responseWithWarmingTile,
} from "./learner-home-fixtures";

const clone = <T>(v: T): T => structuredClone(v);

function fanOut(patch: Partial<DashboardTileValues> = {}): DashboardTileValues {
  return { ...clone(FAN_OUT_VALUES), ...patch };
}

function equivalentHome(patch: Partial<typeof EQUIVALENT_READ_MODEL_VALUES> = {}) {
  return learnerHomeResponse({ values: { ...clone(EQUIVALENT_READ_MODEL_VALUES), ...patch } });
}

function outcomeOf(results: LearnerHomeTileComparison[], tile: LearnerHomeTileName): LearnerHomeTileComparison {
  const r = results.find((x) => x.tile === tile);
  if (!r) throw new Error(`no result for ${tile}`);
  return r;
}

beforeEach(() => {
  resetLearnerHomeCompareCounters();
  resetReportedLearnerHomeFlags();
});

describe("classification", () => {
  it("an equivalent read model matches every tile; the documented differences are `allowed`, never `mismatch`", () => {
    const results = compareLearnerHome(fanOut(), equivalentHome());
    expect(results.map((r) => r.tile)).toEqual([...LEARNER_HOME_TILE_NAMES]);
    expect(results.filter((r) => r.outcome === "mismatch")).toEqual([]);
    expect(outcomeOf(results, "reviewQueueCount")).toEqual({ tile: "reviewQueueCount", outcome: "allowed", allowances: ["review_queue_overdue_double_count"] });
    expect(outcomeOf(results, "examTrend")).toEqual({ tile: "examTrend", outcome: "allowed", allowances: ["exam_net_two_decimals"] });
    // the at-risk label is rendered from topicId by the BFF and then simply matches
    expect(outcomeOf(results, "atRiskTopics")).toEqual({ tile: "atRiskTopics", outcome: "match" });
    for (const tile of ["todayTasks", "programStart", "weekSummary", "activeInsight", "disciplineScore", "streak"] as const) {
      expect(outcomeOf(results, tile).outcome, tile).toBe("match");
    }
  });

  it("allowance 1 (review queue double count) holds only for read < fan <= 2 * read", () => {
    const at = (fan: number, read: number) => compareLearnerHomeTile("reviewQueueCount", fan, equivalentHome({ reviewQueueCount: read }));
    expect(at(4, 4).outcome).toBe("match");
    expect(at(5, 4).outcome).toBe("allowed");
    expect(at(8, 4).outcome).toBe("allowed");
    expect(at(9, 4)).toEqual({ tile: "reviewQueueCount", outcome: "mismatch", mismatches: [{ field: "reviewQueueCount", class: "value" }] });
    expect(at(3, 4).outcome).toBe("mismatch"); // the read model never counts MORE than the fan-out
    expect(at(1, 0).outcome).toBe("mismatch"); // no due item: an overdue extra is impossible
  });

  it("allowance 3 (exam net at 2 decimals) holds only when the rounded fan-out net equals the read model", () => {
    const trend = (fan: DashboardTileValues["examTrend"], read: DashboardTileValues["examTrend"]) =>
      compareLearnerHomeTile("examTrend", fan, equivalentHome({ examTrend: read }));
    expect(trend({ latestNet: 50.12, previousNet: 40 }, { latestNet: 50.12, previousNet: 40 }).outcome).toBe("match");
    expect(trend({ latestNet: 50.123, previousNet: 39.996 }, { latestNet: 50.12, previousNet: 40 }).outcome).toBe("allowed");
    expect(trend({ latestNet: 50.13, previousNet: 40 }, { latestNet: 50.12, previousNet: 40 })).toEqual({
      tile: "examTrend",
      outcome: "mismatch",
      mismatches: [{ field: "examTrend.latestNet", class: "value" }],
    });
    expect(trend({ latestNet: 50.12, previousNet: null }, { latestNet: 50.12, previousNet: 40 })).toEqual({
      tile: "examTrend",
      outcome: "mismatch",
      mismatches: [{ field: "examTrend.previousNet", class: "presence" }],
    });
    expect(trend(null, { latestNet: 1, previousNet: null })).toEqual({ tile: "examTrend", outcome: "mismatch", mismatches: [{ field: "examTrend", class: "presence" }] });
  });

  it("allowance 4 (streak) holds only for a null fan-out against a read-model number", () => {
    expect(compareLearnerHomeTile("streak", null, equivalentHome({ streak: 4 }))).toEqual({ tile: "streak", outcome: "allowed", allowances: ["streak_fan_out_error_path"] });
    expect(compareLearnerHomeTile("streak", 4, equivalentHome({ streak: 4 })).outcome).toBe("match");
    expect(compareLearnerHomeTile("streak", 5, equivalentHome({ streak: 4 }))).toEqual({ tile: "streak", outcome: "mismatch", mismatches: [{ field: "streak", class: "value" }] });
  });

  it("allowance 2 is the rendering only: a different rendered label is a mismatch", () => {
    const fan = fanOut({ atRiskTopics: [{ id: FAN_OUT_VALUES.atRiskTopics[0].id, label: "Tekrar maddesi" }, FAN_OUT_VALUES.atRiskTopics[1]] });
    expect(renderAtRiskLabel("sayi-problemleri")).toBe(FAN_OUT_VALUES.atRiskTopics[0].label);
    expect(compareLearnerHomeTile("atRiskTopics", fan.atRiskTopics, equivalentHome())).toEqual({
      tile: "atRiskTopics",
      outcome: "mismatch",
      mismatches: [{ field: "atRiskTopics[].label", class: "value" }],
    });
  });

  it("classifies list differences as length, membership or order, and field differences by schema field", () => {
    const tasks = FAN_OUT_VALUES.todayTasks;
    const second = { id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", title: "IKINCI", type: "tekrar", status: "bekliyor" } as const;
    const home = equivalentHome({ todayTasks: [...EQUIVALENT_READ_MODEL_VALUES.todayTasks, second] });
    expect(compareLearnerHomeTile("todayTasks", tasks, home)).toEqual({ tile: "todayTasks", outcome: "mismatch", mismatches: [{ field: "todayTasks[]", class: "length" }] });
    expect(compareLearnerHomeTile("todayTasks", [second, ...tasks], home)).toEqual({
      tile: "todayTasks",
      outcome: "mismatch",
      mismatches: [{ field: "todayTasks[].id", class: "order" }],
    });
    expect(compareLearnerHomeTile("todayTasks", [tasks[0], { ...second, id: "b1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d" }], home)).toEqual({
      tile: "todayTasks",
      outcome: "mismatch",
      mismatches: [{ field: "todayTasks[].id", class: "membership" }],
    });
    expect(compareLearnerHomeTile("todayTasks", [{ ...tasks[0], title: "BASKA", status: "tamamlandi" }], equivalentHome())).toEqual({
      tile: "todayTasks",
      outcome: "mismatch",
      mismatches: [
        { field: "todayTasks[].title", class: "value" },
        { field: "todayTasks[].status", class: "value" },
      ],
    });
    expect(compareLearnerHomeTile("weekSummary", { ...FAN_OUT_VALUES.weekSummary!, questionsActual: 41 }, equivalentHome())).toEqual({
      tile: "weekSummary",
      outcome: "mismatch",
      mismatches: [{ field: "weekSummary.questionsActual", class: "value" }],
    });
    expect(compareLearnerHomeTile("weekSummary", null, equivalentHome())).toEqual({ tile: "weekSummary", outcome: "mismatch", mismatches: [{ field: "weekSummary", class: "presence" }] });
    expect(compareLearnerHomeTile("programStart", null, equivalentHome({ programStart: null })).outcome).toBe("match");
    expect(compareLearnerHomeTile("programStart", { startsInDays: 3, startDate: "2026-11-15" }, equivalentHome())).toEqual({
      tile: "programStart",
      outcome: "mismatch",
      mismatches: [{ field: "programStart.startDate", class: "value" }],
    });
    expect(compareLearnerHomeTile("activeInsight", { ...FAN_OUT_VALUES.activeInsight!, severity: "kritik" }, equivalentHome())).toEqual({
      tile: "activeInsight",
      outcome: "mismatch",
      mismatches: [{ field: "activeInsight.severity", class: "value" }],
    });
    expect(compareLearnerHomeTile("disciplineScore", null, equivalentHome())).toEqual({
      tile: "disciplineScore",
      outcome: "mismatch",
      mismatches: [{ field: "disciplineScore", class: "presence" }],
    });
  });

  it("a warming tile is `warming` and a missing read model is `unavailable` for every tile (never a mismatch)", () => {
    for (const tile of LEARNER_HOME_TILE_NAMES) {
      expect(compareLearnerHomeTile(tile, FAN_OUT_VALUES[tile], responseWithWarmingTile(tile)).outcome, tile).toBe("warming");
      expect(compareLearnerHomeTile(tile, FAN_OUT_VALUES[tile], null).outcome, tile).toBe("unavailable");
    }
  });
});

describe("fan-out owner failures (review finding)", () => {
  // The fan-out's outage fallbacks: the core catch path (EMPTY_CORE) and a single owner returning null.
  const EMPTY_CORE_PATCH: Partial<DashboardTileValues> = { todayTasks: [], atRiskTopics: [], weekSummary: null, disciplineScore: null, streak: null };
  const CORE: readonly LearnerHomeTileName[] = ["todayTasks", "atRiskTopics", "weekSummary", "disciplineScore", "streak"];

  it("tiles the fan-out could not read are `fanOutUnavailable` — never `mismatch` or `allowed` — and the rest still compare", () => {
    const results = compareLearnerHome({ ...fanOut(EMPTY_CORE_PATCH), unavailable: new Set(CORE) }, equivalentHome());
    for (const tile of CORE) expect(outcomeOf(results, tile), tile).toEqual({ tile, outcome: "fanOutUnavailable" });
    expect(results.filter((r) => r.outcome === "mismatch")).toEqual([]);
    expect(outcomeOf(results, "examTrend").outcome).toBe("allowed");
    expect(outcomeOf(results, "programStart").outcome).toBe("match");
    // without the flag the same values are what inflated the counters before
    const unflagged = compareLearnerHome(fanOut(EMPTY_CORE_PATCH), equivalentHome());
    for (const tile of ["todayTasks", "atRiskTopics", "weekSummary", "disciplineScore"] as const) expect(outcomeOf(unflagged, tile).outcome, tile).toBe("mismatch");
  });

  it("a partial failure (one owner returned null) excuses only that tile", () => {
    const results = compareLearnerHome({ ...fanOut({ atRiskTopics: [] }), unavailable: new Set<LearnerHomeTileName>(["atRiskTopics"]) }, equivalentHome());
    expect(outcomeOf(results, "atRiskTopics").outcome).toBe("fanOutUnavailable");
    expect(outcomeOf(results, "todayTasks").outcome).toBe("match");
  });

  it("the read model's own gap still wins (unavailable / warming are not hidden by a fan-out failure)", () => {
    expect(compareLearnerHomeTile("todayTasks", [], null, true).outcome).toBe("unavailable");
    expect(compareLearnerHomeTile("examTrend", null, responseWithWarmingTile("examTrend"), true).outcome).toBe("warming");
  });

  it("is counted apart from mismatches and logged as its own event (tile name only, no value)", async () => {
    const logs: LearnerHomeCompareLogEvent[] = [];
    await runLearnerHomeComparison({
      fanOut: async () => ({ ...fanOut(EMPTY_CORE_PATCH), unavailable: new Set(CORE) }),
      readModel: async () => equivalentHome(),
      today: () => FIXTURE_TODAY,
      log: (e) => void logs.push(e),
    });
    const { tiles, runs } = getLearnerHomeCompareCounters();
    expect(runs.completed).toBe(1);
    for (const tile of CORE) expect(tiles[tile], tile).toMatchObject({ samples: 1, mismatches: 0, allowed: 0, fanOutUnavailable: 1 });
    expect(logs.filter((e) => e.event === "learner_home.compare.mismatch")).toEqual([]);
    const expectedTiles = LEARNER_HOME_TILE_NAMES.filter((t) => CORE.includes(t));
    expect(logs).toEqual(expectedTiles.map((tile) => ({ event: "learner_home.compare.fan_out_unavailable", tile })));
    for (const e of logs) {
      expect(Object.keys(e).every((k) => ALLOWED_LOG_KEYS.has(k))).toBe(true);
      expect(JSON.stringify(e)).not.toMatch(/\d/);
    }
  });
});

describe("counters", () => {
  it("count every compared load per tile by outcome", () => {
    recordLearnerHomeComparison(compareLearnerHome(fanOut(), equivalentHome()));
    recordLearnerHomeComparison(compareLearnerHome(fanOut(), learnerHomeResponse({ values: READ_MODEL_VALUES })));
    recordLearnerHomeComparison(compareLearnerHome(fanOut(), null));
    recordLearnerHomeComparison(compareLearnerHome(fanOut(), responseWithWarmingTile("examTrend", EQUIVALENT_READ_MODEL_VALUES)));
    const { tiles } = getLearnerHomeCompareCounters();
    expect(tiles.todayTasks).toEqual({ samples: 4, matches: 2, allowed: 0, mismatches: 1, warming: 0, unavailable: 1, fanOutUnavailable: 0 });
    expect(tiles.reviewQueueCount).toEqual({ samples: 4, matches: 0, allowed: 2, mismatches: 1, warming: 0, unavailable: 1, fanOutUnavailable: 0 });
    expect(tiles.examTrend).toEqual({ samples: 4, matches: 0, allowed: 1, mismatches: 1, warming: 1, unavailable: 1, fanOutUnavailable: 0 });
  });

  it("snapshots are copies and reset clears everything", () => {
    recordLearnerHomeComparison(compareLearnerHome(fanOut(), null));
    const snap = getLearnerHomeCompareCounters();
    snap.tiles.streak.samples = 99;
    expect(getLearnerHomeCompareCounters().tiles.streak.samples).toBe(1);
    resetLearnerHomeCompareCounters();
    expect(getLearnerHomeCompareCounters().tiles.streak).toEqual({ samples: 0, matches: 0, allowed: 0, mismatches: 0, warming: 0, unavailable: 0, fanOutUnavailable: 0 });
  });
});

describe("log events", () => {
  it("carry tile + field + class only, never a business value", () => {
    const events = learnerHomeCompareLogEvents(compareLearnerHome(fanOut(), learnerHomeResponse({ values: READ_MODEL_VALUES })));
    expect(events.length).toBeGreaterThan(9);
    for (const e of events) {
      expect(Object.keys(e).every((k) => ALLOWED_LOG_KEYS.has(k)), JSON.stringify(Object.keys(e))).toBe(true);
      const line = JSON.stringify(e);
      for (const value of FIXTURE_BUSINESS_STRINGS) expect(line.includes(value), `log leaks a business value`).toBe(false);
      expect(line).not.toMatch(/\d/); // no count, net, score, date or id digit
    }
    expect(events).toContainEqual({ event: "learner_home.compare.mismatch", tile: "todayTasks", field: "todayTasks[].id", class: "membership" });
    expect(events).toContainEqual({ event: "learner_home.compare.mismatch", tile: "activeInsight", field: "activeInsight.title", class: "value" });
  });

  it("an unavailable read model is one bare event; a clean comparison logs nothing", () => {
    expect(learnerHomeCompareLogEvents(compareLearnerHome(fanOut(), null))).toEqual([{ event: "learner_home.compare.unavailable" }]);
    expect(learnerHomeCompareLogEvents(compareLearnerHome(fanOut(), equivalentHome()))).toEqual([]);
  });

  it("an invalid flag is reported once per process by name, never with its value", () => {
    const log = vi.fn<(e: LearnerHomeCompareLogEvent) => void>();
    const flags = readLearnerHomeFlags({ LEARNER_HOME_COMPARE: "maybe-secret-typo", LEARNER_HOME_TILES: "streak,bogus-tile" });
    reportInvalidLearnerHomeFlags(flags, log);
    reportInvalidLearnerHomeFlags(flags, log);
    expect(log.mock.calls.map((c) => c[0])).toEqual([
      { event: "learner_home.flags.invalid", flag: "LEARNER_HOME_COMPARE" },
      { event: "learner_home.flags.invalid", flag: "LEARNER_HOME_TILES" },
    ]);
  });
});

describe("runner", () => {
  const logs: LearnerHomeCompareLogEvent[] = [];
  const log = (e: LearnerHomeCompareLogEvent) => void logs.push(e);
  afterEach(() => void logs.splice(0));

  it("classifies, counts and logs one load", async () => {
    await runLearnerHomeComparison({ fanOut: async () => fanOut(), readModel: async () => learnerHomeResponse(), today: () => FIXTURE_TODAY, log });
    const counters = getLearnerHomeCompareCounters();
    expect(counters.runs).toEqual({ started: 1, completed: 1, skippedDayBoundary: 0, failed: 0 });
    expect(counters.tiles.streak.mismatches).toBe(1);
    expect(logs.some((e) => e.event === "learner_home.compare.mismatch")).toBe(true);
  });

  it("skips a load whose read model was computed for another calendar day", async () => {
    await runLearnerHomeComparison({ fanOut: async () => fanOut(), readModel: async () => learnerHomeResponse({ today: "2026-11-10" }), today: () => FIXTURE_TODAY, log });
    const counters = getLearnerHomeCompareCounters();
    expect(counters.runs).toEqual({ started: 1, completed: 0, skippedDayBoundary: 1, failed: 0 });
    expect(counters.tiles.streak.samples).toBe(0);
    expect(logs).toEqual([{ event: "learner_home.compare.skipped", reason: "day_boundary" }]);
  });

  it("never throws: a failing fan-out is counted and logged as a bare event; a throwing read model is `unavailable`", async () => {
    await expect(
      runLearnerHomeComparison({
        fanOut: async () => {
          throw new Error(`fan-out failed for ${FAN_OUT_VALUES.todayTasks[0].title}`);
        },
        readModel: async () => learnerHomeResponse(),
        today: () => FIXTURE_TODAY,
        log,
      }),
    ).resolves.toBeUndefined();
    expect(getLearnerHomeCompareCounters().runs.failed).toBe(1);
    expect(logs).toEqual([{ event: "learner_home.compare.failed" }]);

    logs.splice(0);
    await runLearnerHomeComparison({
      fanOut: async () => fanOut(),
      readModel: async () => {
        throw new Error("boom");
      },
      today: () => FIXTURE_TODAY,
      log,
    });
    expect(getLearnerHomeCompareCounters().tiles.todayTasks.unavailable).toBe(1);
    expect(logs).toEqual([{ event: "learner_home.compare.unavailable" }]);
  });

  it("schedule returns synchronously without awaiting the comparison and hands the task to keep-alive", async () => {
    let release: (v: ReturnType<typeof learnerHomeResponse>) => void = () => undefined;
    const pending = new Promise<ReturnType<typeof learnerHomeResponse>>((resolve) => (release = resolve));
    const keepAlive = vi.fn<(task: Promise<void>) => void>();
    const task = scheduleLearnerHomeComparison({ fanOut: async () => fanOut(), readModel: () => pending, today: () => FIXTURE_TODAY, log }, { mode: { kind: "on" }, keepAlive });
    expect(task).toBeInstanceOf(Promise);
    expect(keepAlive).toHaveBeenCalledWith(task);
    expect(getLearnerHomeCompareCounters().runs).toEqual({ started: 1, completed: 0, skippedDayBoundary: 0, failed: 0 });
    release(equivalentHome());
    await task;
    expect(getLearnerHomeCompareCounters().runs.completed).toBe(1);
    expect(logs).toEqual([]);
  });

  it("schedule samples: an unsampled load starts nothing", () => {
    const readModel = vi.fn(async () => learnerHomeResponse());
    const keepAlive = vi.fn<(task: Promise<void>) => void>();
    const deps = { fanOut: async () => fanOut(), readModel, today: () => FIXTURE_TODAY, log };
    expect(scheduleLearnerHomeComparison(deps, { mode: { kind: "sample", percent: 10 }, random: () => 0.5, keepAlive })).toBeNull();
    expect(scheduleLearnerHomeComparison(deps, { mode: { kind: "off" }, keepAlive })).toBeNull();
    expect(readModel).not.toHaveBeenCalled();
    expect(keepAlive).not.toHaveBeenCalled();
    expect(getLearnerHomeCompareCounters().runs.started).toBe(0);
  });

  it("the default keep-alive tolerates running outside a Next request scope", async () => {
    const task = scheduleLearnerHomeComparison({ fanOut: async () => fanOut(), readModel: async () => equivalentHome(), today: () => FIXTURE_TODAY, log }, { mode: { kind: "on" } });
    await task;
    expect(getLearnerHomeCompareCounters().runs.completed).toBe(1);
  });
});
