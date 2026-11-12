/**
 * W3-N7 — the §M13.4 forwarding wiring, end to end inside the BFF: the REAL dashboard data module
 * (`src/app/(app)/dashboard-data.ts`) → the REAL scope binding (`src/lib/preparation/learner-home-scope.ts`) → the REAL
 * flag-gated selected-Preparation adapter, talking over HTTP to a local STAND-IN of the Spring Preparation owner route.
 * The read-api edge client and the user-scoped owner clients are mocked (as in the W4-P/Q dashboard tests); the read
 * model's `preparationId` is the fixture Preparation.
 *
 * Proven, with LEARNER_HOME_TILES unset (every tile routed to the read model, W4-S):
 *  - adapter flag OFF: no owner call at all; every tile comes from the read model (unchanged Wave 4 behaviour);
 *  - flag ON and the owner's selection IS the read model's Preparation: every tile from the read model; each owner call
 *    is an exactly-empty GET carrying the BFF workload identity and the session user's OWN bearer token, never a user id
 *    or a Preparation key;
 *  - flag ON and the owner selected ANOTHER Preparation / answered the typed NO_SELECTED_PREPARATION / failed (5xx, bare
 *    404, refused) / answered with another user's Preparation / is not configured: NO tile is served from the read model —
 *    the dashboard serves the authoritative user-scoped fallback (fail closed);
 *  - the user-scoped owner reads of the fallback never receive a Preparation key (the M19/M20 fence).
 *
 * Honest scope: the owner is a STAND-IN with fixed replies. The run against the real Spring route and the real read-api is
 * `W3-N6`. Synthetic identifiers and credentials only.
 */

import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { LEARNER_HOME_SOURCE_NAMES, LEARNER_HOME_TILE_NAMES, type LearnerHomeTileName } from "@kpss/contracts";
import {
  FAN_OUT_VALUES,
  FIXTURE_PREPARATION,
  FIXTURE_TODAY,
  FIXTURE_USER_ID,
  LISTED_FALLBACK_VALUES,
  READ_MODEL_VALUES,
  learnerHomeResponse,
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
  getAuthenticatedUser: async () => (owners.userId ? { id: owners.userId, email: "w3n7@kpss.test" } : null),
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
import { getLearnerHomeRoutingCounters, resetLearnerHomeRoutingCounters } from "@/lib/learner-home/routing";
import { resetLearnerHomeCompareCounters } from "@/lib/learner-home/compare";
import { resetReportedLearnerHomeFlags } from "@/lib/learner-home/compare-runner";
import { getLearnerHomeScopeCounters, resetLearnerHomeScopeCounters } from "@/lib/preparation/learner-home-scope";

const TOKEN = "synthetic-w3n7-user-access-token";
const CORE_SECRET = "synthetic-w3n7-core-to-spring-credential";
const OTHER_USER = "00000000-0000-4000-8000-0000000c7702";
const OTHER_PREPARATION = "00000000-0000-4000-8000-0000000d7702";

function preparationBody(id: string, userId = FIXTURE_USER_ID) {
  return {
    preparation: {
      id,
      userId,
      examVersionId: "00000000-0000-4000-8000-0000000e7701",
      curriculumVersionId: "00000000-0000-4000-8000-0000000e7702",
      origin: "migration_baseline",
      createdAt: "2026-10-01T09:00:00Z",
    },
  };
}

interface Seen {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

let server: Server;
let base: string;
const seen: Seen[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: preparationBody(FIXTURE_PREPARATION) };

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString()));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
      res.writeHead(reply.status, { "content-type": "application/json" });
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

/** Mock owner replies whose dashboard computation yields exactly FAN_OUT_VALUES (same as the W4-P/Q dashboard tests). */
function installFanOutOwners(): void {
  const [risk1, risk2] = FAN_OUT_VALUES.atRiskTopics;
  owners.getToday.mockResolvedValue({ programDay: { phase: "temel", tasks: FAN_OUT_VALUES.todayTasks.map((t) => ({ ...t })) } });
  owners.getRangeSummary.mockResolvedValue({ tasksTotal: 10, tasksCompleted: 5, tasksCarried: 1, questionsTarget: 100 });
  owners.getDailyActivity.mockResolvedValue([
    { date: "2026-11-10", totalQuestions: 40 },
    { date: "2026-11-11", totalQuestions: 500 },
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
  const entries: Array<readonly [LearnerHomeTileName, unknown]> = [];
  for (const name of LEARNER_HOME_TILE_NAMES) entries.push([name, await TILE_GETTERS[name]()] as const);
  return Object.fromEntries(entries) as DashboardTileValues;
}

const READ_MODEL_DASHBOARD: DashboardTileValues = {
  ...READ_MODEL_VALUES,
  atRiskTopics: READ_MODEL_VALUES.atRiskTopics.map((a) => ({ id: a.id, label: renderAtRiskLabel(a.topicId) })),
};

const ENV_KEYS = [
  "LEARNER_HOME_COMPARE",
  "LEARNER_HOME_TILES",
  "SELECTED_PREPARATION_ADAPTER",
  "SPRING_PLATFORM_BASE_URL",
  "SPRING_PLATFORM_CORE_SERVICE_SECRET",
] as const;
const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};
let warn: MockInstance<typeof console.warn>;

function adapterOn(): void {
  process.env.SELECTED_PREPARATION_ADAPTER = "on";
  process.env.SPRING_PLATFORM_BASE_URL = base;
  process.env.SPRING_PLATFORM_CORE_SERVICE_SECRET = CORE_SECRET;
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  // LEARNER_HOME_TILES unset = every tile routed to the read model (W4-S); compare stays off outside development.
  owners.userId = FIXTURE_USER_ID;
  owners.token = TOKEN;
  vi.clearAllMocks();
  installFanOutOwners();
  owners.getLearnerHome.mockResolvedValue(learnerHomeResponse());
  seen.length = 0;
  reply = { status: 200, body: preparationBody(FIXTURE_PREPARATION) };
  resetLearnerHomeCompareCounters();
  resetLearnerHomeRoutingCounters();
  resetLearnerHomeScopeCounters();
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

function readModelServed(): number {
  const counters = getLearnerHomeRoutingCounters();
  return LEARNER_HOME_TILE_NAMES.reduce((sum, name) => sum + counters[name].readModel, 0);
}

function expectNoPreparationKeyToLearnerOwners(): void {
  const learnerReads = [
    owners.getToday,
    owners.getRangeSummary,
    owners.getProgramOverview,
    owners.getDueReviews,
    owners.getDailyActivity,
    owners.listActiveInsights,
    owners.listExams,
    owners.getTodayComputedMetrics,
    owners.getLearnerHome,
  ];
  for (const fn of learnerReads) {
    for (const args of fn.mock.calls) {
      const text = JSON.stringify(args);
      expect(text).not.toContain(FIXTURE_PREPARATION);
      expect(text).not.toContain(OTHER_PREPARATION);
      expect(text).not.toMatch(/preparation/i);
    }
  }
}

describe("W3-N7 — adapter flag off: unchanged Wave 4 behaviour", () => {
  it("no owner call, every tile from the read model, scope outcome `unscoped`", async () => {
    expect(await allTiles()).toEqual(READ_MODEL_DASHBOARD);
    expect(seen).toEqual([]);
    expect(getLearnerHomeScopeCounters().unscoped).toBeGreaterThan(0);
    expect(getLearnerHomeScopeCounters().match).toBe(0);
  });
});

describe("W3-N7 — adapter flag on: the read model is bound to the owner's selected Preparation", () => {
  beforeEach(() => adapterOn());

  it("selection = the read model's Preparation: every tile from the read model, through a well-formed owner call", async () => {
    expect(await allTiles()).toEqual(READ_MODEL_DASHBOARD);
    const routing = getLearnerHomeRoutingCounters();
    for (const name of LEARNER_HOME_TILE_NAMES) {
      expect(routing[name].readModel, name).toBeGreaterThan(0);
      expect(routing[name].fallbackUnavailable + routing[name].fallbackWarming + routing[name].fallbackBehind, name).toBe(0);
    }
    const counters = getLearnerHomeScopeCounters();
    expect(counters.match).toBeGreaterThan(0);
    expect(counters.mismatch + counters.no_selection + counters.selection_unavailable + counters.unscoped).toBe(0);

    expect(seen.length).toBeGreaterThan(0);
    for (const call of seen) {
      expect(call.method).toBe("GET");
      expect(new URL(call.url, base).search).toBe(""); // exactly-empty request
      expect(call.body).toBe("");
      expect(call.headers["x-service-caller"]).toBe("core");
      expect(call.headers["x-service-auth"]).toBe(CORE_SECRET);
      expect(call.headers.authorization).toBe(`Bearer ${TOKEN}`);
      expect(call.url).not.toContain(FIXTURE_USER_ID);
    }
    expect(owners.getLearnerHome).toHaveBeenCalledWith(FIXTURE_USER_ID);
    expectNoPreparationKeyToLearnerOwners();
  });

  const failClosed: Array<[string, { status: number; body: unknown }, keyof ReturnType<typeof getLearnerHomeScopeCounters>]> = [
    ["the owner selected ANOTHER Preparation", { status: 200, body: preparationBody(OTHER_PREPARATION) }, "mismatch"],
    ["the owner's typed NO_SELECTED_PREPARATION", { status: 404, body: { code: "NO_SELECTED_PREPARATION", category: "NOT_FOUND", message: "none" } }, "no_selection"],
    ["a bare 404 (route not deployed)", { status: 404, body: { code: "NOT_FOUND", category: "NOT_FOUND" } }, "selection_unavailable"],
    ["a 503 from the owner", { status: 503, body: { code: "UNAVAILABLE", category: "UNAVAILABLE" } }, "selection_unavailable"],
    ["a refused credential (403)", { status: 403, body: { code: "FORBIDDEN", category: "FORBIDDEN" } }, "selection_unavailable"],
    ["another user's Preparation", { status: 200, body: preparationBody(FIXTURE_PREPARATION, OTHER_USER) }, "selection_unavailable"],
    ["a body that is not the contract's response", { status: 200, body: { preparationId: FIXTURE_PREPARATION } }, "selection_unavailable"],
  ];

  it.each(failClosed)("%s: no tile from the read model — the user-scoped fallback is served", async (_label, ownerReply, outcome) => {
    reply = ownerReply;
    expect(await allTiles()).toEqual(LISTED_FALLBACK_VALUES);
    expect(readModelServed()).toBe(0);
    const counters = getLearnerHomeRoutingCounters();
    for (const name of LEARNER_HOME_TILE_NAMES) expect(counters[name].fallbackUnavailable, name).toBeGreaterThan(0);
    expect(getLearnerHomeScopeCounters()[outcome]).toBeGreaterThan(0);
    expect(getLearnerHomeScopeCounters().match).toBe(0);
    expect(seen.length).toBeGreaterThan(0);
    expectNoPreparationKeyToLearnerOwners();
  });

  it("credential missing: no anonymous owner call, fallback served", async () => {
    delete process.env.SPRING_PLATFORM_CORE_SERVICE_SECRET;
    expect(await allTiles()).toEqual(LISTED_FALLBACK_VALUES);
    expect(seen).toEqual([]);
    expect(getLearnerHomeScopeCounters().selection_unavailable).toBeGreaterThan(0);
  });

  it("an unreachable owner: fallback served", async () => {
    process.env.SPRING_PLATFORM_BASE_URL = "http://127.0.0.1:1";
    expect(await allTiles()).toEqual(LISTED_FALLBACK_VALUES);
    expect(readModelServed()).toBe(0);
  });

  it("a session without a token: the adapter is `unauthenticated`, fallback served, no owner call", async () => {
    owners.token = "";
    // the user-scoped fallback owners are mocked and do not need the token here; the read model would still answer
    await allTiles();
    expect(seen).toEqual([]);
    expect(readModelServed()).toBe(0);
    expect(getLearnerHomeScopeCounters().unauthenticated).toBeGreaterThan(0);
  });

  it("the read model is not resolved yet (preparationId null): its warming tiles fall back, nothing is guessed", async () => {
    const home = learnerHomeResponse({ warmingSources: LEARNER_HOME_SOURCE_NAMES });
    owners.getLearnerHome.mockResolvedValue({ ...home, preparationId: null });
    expect(await allTiles()).toEqual(LISTED_FALLBACK_VALUES);
    expect(readModelServed()).toBe(0);
    expect(getLearnerHomeScopeCounters().unresolved).toBeGreaterThan(0);
  });
});
