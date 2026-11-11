/**
 * @fileoverview W4-O — the BFF edge client for the Read API LearnerHome route.
 *
 * Against a local fake server (node:http) and, for the fetch options only, a fake fetch:
 *   - the request: GET /v1/internal/learner-home?userId=, Core service identity, lineage headers, no user auth;
 *   - lazy env (READ_API_BASE_URL / READ_API_SERVICE_SECRET) for the module singleton;
 *   - the response is accepted ONLY when it satisfies the @kpss/contracts predicate and is for the requested learner;
 *   - every failure (credential, input, network, timeout, status, body, contract) is `null`, never a throw.
 */

import { readFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  HEADER_REQUEST_ID,
  HEADER_TRACEPARENT,
  LEARNER_HOME_ROUTE_PATH,
  LEARNER_HOME_SOURCE_NAMES,
  composeLearnerHomeTiles,
  isLearnerHomeResponse,
  type LearnerHomeResponse,
  type LearnerHomeSourceFreshness,
  type LearnerHomeStreamState,
} from "@kpss/contracts";
import { SERVICE_AUTH_HEADER, SERVICE_CALLER_HEADER } from "@kpss/service-core";
import { ReadApiServiceClient, readApiServiceClient } from "../read-api-client";

const USER_ID = "3f2b8c1e-5d4a-4b6f-9e21-0a7c3d9b1e42";
const OTHER_USER_ID = "9a1d2c3b-4e5f-4a6b-8c7d-1e2f3a4b5c6d";
const PREPARATION = "7c6b5a49-3821-4f0e-9d8c-b7a6f5e4d3c2";
const SECRET = "synthetic-w4o-core-to-read-api-credential";
const TRACEPARENT_RE = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[0-9a-f]$/;

function sources(state: LearnerHomeStreamState = "LIVE"): LearnerHomeSourceFreshness[] {
  return LEARNER_HOME_SOURCE_NAMES.map((source, i) => ({ source, watermark: 10 + i, streamState: state }));
}

function readyResponse(userId = USER_ID): LearnerHomeResponse {
  const src = sources();
  return {
    userId,
    preparationId: PREPARATION,
    projectionVersion: 1,
    asOf: "2026-11-11T09:30:00.123456Z",
    today: "2026-11-11",
    sources: src,
    tiles: composeLearnerHomeTiles(src, true, {
      todayTasks: () => [
        { id: "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e", title: "Paragraf soru çözümü", type: "soru_cozumu", status: "bekliyor" },
      ],
      programStart: () => null,
      weekSummary: () => ({
        tasksCompleted: 9,
        tasksTotal: 12,
        tasksCarried: 2,
        questionsActual: 340,
        questionsTarget: 400,
        reviewsDone: 0,
        reviewsDue: 0,
      }),
      atRiskTopics: () => [{ id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", topicId: "tr-paragraf" }],
      reviewQueueCount: () => 4,
      examTrend: () => ({ latestNet: 71.25, previousNet: 68.5 }),
      activeInsight: () => null,
      disciplineScore: () => 82,
      streak: () => 5,
    }),
  };
}

function allWarmingResponse(): LearnerHomeResponse {
  const src = sources("WARMING");
  const never = (): never => {
    throw new Error("a warming tile must not be computed");
  };
  return {
    ...readyResponse(),
    preparationId: null,
    sources: src,
    tiles: composeLearnerHomeTiles(src, false, {
      todayTasks: never,
      programStart: never,
      weekSummary: never,
      atRiskTopics: never,
      reviewQueueCount: never,
      examTrend: never,
      activeInsight: never,
      disciplineScore: never,
      streak: never,
    }),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The fake Read API
// ---------------------------------------------------------------------------------------------------------------------

interface Reply {
  status?: number;
  body?: unknown;
  rawBody?: string;
  delayMs?: number;
}

interface Seen {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
}

let server: Server;
let baseUrl: string;
let reply: Reply = {};
let seen: Seen[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, headers: req.headers });
    const { status = 200, body, rawBody, delayMs = 0 } = reply;
    setTimeout(() => {
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.end(rawBody ?? JSON.stringify(body ?? {}));
    }, delayMs);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

beforeEach(() => {
  reply = { body: readyResponse() };
  seen = [];
});

function client(options: { timeoutMs?: number; serviceSecret?: string | undefined } = {}): ReadApiServiceClient {
  return new ReadApiServiceClient({ baseUrl, timeoutMs: options.timeoutMs ?? 1000, serviceSecret: "serviceSecret" in options ? options.serviceSecret : SECRET });
}

// ---------------------------------------------------------------------------------------------------------------------

describe("W4-O read-api client — the request", () => {
  it("GETs the learner-home route for exactly this learner with the Core service identity and lineage", async () => {
    const result = await client().getLearnerHome(USER_ID);
    expect(result).toEqual(readyResponse());

    expect(seen).toHaveLength(1);
    const [req] = seen;
    expect(req.method).toBe("GET");
    const url = new URL(req.url ?? "", baseUrl);
    expect(url.pathname).toBe(LEARNER_HOME_ROUTE_PATH);
    expect(url.pathname).toBe("/v1/internal/learner-home");
    expect([...url.searchParams.keys()]).toEqual(["userId"]);
    expect(url.searchParams.get("userId")).toBe(USER_ID);

    expect(req.headers[SERVICE_CALLER_HEADER]).toBe("core");
    expect(req.headers[SERVICE_AUTH_HEADER]).toBe(SECRET);

    const correlation = String(req.headers[HEADER_CORRELATION_ID] ?? "");
    const causation = String(req.headers[HEADER_CAUSATION_ID] ?? "");
    expect(correlation.length).toBeGreaterThan(0);
    expect(causation.length).toBeGreaterThan(0);
    expect(causation).not.toBe(correlation);
    expect(String(req.headers[HEADER_TRACEPARENT] ?? "")).toMatch(TRACEPARENT_RE);
    // the lineage helper owns x-request-id for this hop (same as every other edge client)
    expect(String(req.headers[HEADER_REQUEST_ID] ?? "").length).toBeGreaterThan(0);

    // service-to-service only: no user credential or cookie ever travels on this hop
    expect(Object.keys(req.headers)).not.toContain("authorization");
    expect(Object.keys(req.headers)).not.toContain("cookie");
  });

  it("strips one trailing slash from the base URL", async () => {
    const c = new ReadApiServiceClient({ baseUrl: `${baseUrl}/`, serviceSecret: SECRET });
    expect(await c.getLearnerHome(USER_ID)).not.toBeNull();
    expect(new URL(seen[0].url ?? "", baseUrl).pathname).toBe(LEARNER_HOME_ROUTE_PATH);
  });

  it("sends cache: no-store, a GET without a body, and an abort signal (fake fetch)", async () => {
    const fakeFetch = vi.fn(async () => new Response(JSON.stringify(readyResponse()), { status: 200 }));
    vi.stubGlobal("fetch", fakeFetch);
    try {
      expect(await new ReadApiServiceClient({ baseUrl: "http://read-api.test", serviceSecret: SECRET }).getLearnerHome(USER_ID)).toEqual(readyResponse());
      expect(fakeFetch).toHaveBeenCalledTimes(1);
      const [url, init] = fakeFetch.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe(`http://read-api.test${LEARNER_HOME_ROUTE_PATH}?userId=${USER_ID}`);
      expect(init.cache).toBe("no-store");
      expect(init.method).toBe("GET");
      expect(init.body).toBeUndefined();
      expect(init.signal).toBeInstanceOf(AbortSignal);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("W4-O read-api client — lazy env (module singleton)", () => {
  const saved = { base: process.env.READ_API_BASE_URL, secret: process.env.READ_API_SERVICE_SECRET };

  afterEach(() => {
    if (saved.base === undefined) delete process.env.READ_API_BASE_URL;
    else process.env.READ_API_BASE_URL = saved.base;
    if (saved.secret === undefined) delete process.env.READ_API_SERVICE_SECRET;
    else process.env.READ_API_SERVICE_SECRET = saved.secret;
  });

  it("reads READ_API_BASE_URL and READ_API_SERVICE_SECRET per call, not at import time", async () => {
    process.env.READ_API_BASE_URL = baseUrl;
    process.env.READ_API_SERVICE_SECRET = "synthetic-env-credential";
    expect(await readApiServiceClient.getLearnerHome(USER_ID)).toEqual(readyResponse());
    expect(seen[0].headers[SERVICE_AUTH_HEADER]).toBe("synthetic-env-credential");
    expect(seen[0].headers[SERVICE_CALLER_HEADER]).toBe("core");
  });

  it("an explicit constructor secret wins over the env", async () => {
    process.env.READ_API_SERVICE_SECRET = "synthetic-env-credential";
    expect(await client().getLearnerHome(USER_ID)).not.toBeNull();
    expect(seen[0].headers[SERVICE_AUTH_HEADER]).toBe(SECRET);
  });

  it("without any credential: null and NO request is sent", async () => {
    delete process.env.READ_API_SERVICE_SECRET;
    expect(await client({ serviceSecret: undefined }).getLearnerHome(USER_ID)).toBeNull();
    expect(await client({ serviceSecret: "" }).getLearnerHome(USER_ID)).toBeNull();
    expect(seen).toHaveLength(0);
  });
});

describe("W4-O read-api client — the response is accepted only when it satisfies the contract", () => {
  it("accepts an all-warming response (unresolved preparation) unchanged", async () => {
    reply = { body: allWarmingResponse() };
    const result = await client().getLearnerHome(USER_ID);
    expect(result).toEqual(allWarmingResponse());
    expect(Object.values(result?.tiles ?? {}).every((t) => t.status === "warming")).toBe(true);
  });

  it("tolerates unknown extra fields (tolerant reader) when the contract still holds", async () => {
    const body = { ...readyResponse(), futureField: { x: 1 } };
    expect(isLearnerHomeResponse(body)).toBe(true);
    reply = { body };
    expect(await client().getLearnerHome(USER_ID)).not.toBeNull();
  });

  it("accepts an upper-case user id and its upper-case echo", async () => {
    const upper = USER_ID.toUpperCase();
    reply = { body: readyResponse(upper) };
    expect(await client().getLearnerHome(upper)).not.toBeNull();
    expect(new URL(seen[0].url ?? "", baseUrl).searchParams.get("userId")).toBe(upper);
  });

  const invalidBodies: Array<[string, () => unknown]> = [
    ["an empty object", () => ({})],
    ["an array", () => [readyResponse()]],
    ["null", () => null],
    ["missing tiles", () => {
      const r: Partial<LearnerHomeResponse> = readyResponse();
      delete r.tiles;
      return r;
    }],
    ["missing one tile", () => {
      const r = readyResponse();
      const tiles: Partial<LearnerHomeResponse["tiles"]> = { ...r.tiles };
      delete tiles.streak;
      return { ...r, tiles };
    }],
    ["a warming tile carrying a value", () => {
      const r = readyResponse();
      return { ...r, tiles: { ...r.tiles, streak: { status: "warming", value: 5 } } };
    }],
    ["a ready tile with an out-of-domain value", () => {
      const r = readyResponse();
      return { ...r, tiles: { ...r.tiles, disciplineScore: { status: "ready", value: 101 } } };
    }],
    ["preparationId null with a ready tile", () => ({ ...readyResponse(), preparationId: null })],
    ["a WARMING source whose tile is ready", () => {
      const r = readyResponse();
      return { ...r, sources: r.sources.map((s) => (s.source === "assessment.exams" ? { ...s, streamState: "WARMING" } : s)) };
    }],
    ["sources out of order", () => {
      const r = readyResponse();
      return { ...r, sources: [...r.sources].reverse() };
    }],
    ["a missing source", () => {
      const r = readyResponse();
      return { ...r, sources: r.sources.slice(1) };
    }],
    ["projectionVersion 0", () => ({ ...readyResponse(), projectionVersion: 0 })],
    ["asOf without Z", () => ({ ...readyResponse(), asOf: "2026-11-11T09:30:00" })],
    ["an impossible today", () => ({ ...readyResponse(), today: "2026-02-30" })],
  ];

  for (const [label, make] of invalidBodies) {
    it(`rejects ${label} → null`, async () => {
      const body = make();
      expect(isLearnerHomeResponse(body), "fixture must really be contract-invalid").toBe(false);
      reply = { body };
      expect(await client().getLearnerHome(USER_ID)).toBeNull();
      expect(seen).toHaveLength(1);
    });
  }

  it("rejects a contract-valid response for a DIFFERENT learner → null", async () => {
    reply = { body: readyResponse(OTHER_USER_ID) };
    expect(isLearnerHomeResponse(readyResponse(OTHER_USER_ID))).toBe(true);
    expect(await client().getLearnerHome(USER_ID)).toBeNull();
  });
});

describe("W4-O read-api client — failure isolation: every failure is null, never a throw", () => {
  it("rejects an invalid user id without sending anything", async () => {
    for (const bad of ["", "not-a-uuid", `${USER_ID}&userId=${OTHER_USER_ID}`, `${USER_ID} `, "../../v1/admin"]) {
      expect(await client().getLearnerHome(bad), bad).toBeNull();
    }
    expect(seen).toHaveLength(0);
  });

  for (const status of [400, 401, 403, 404, 500, 503]) {
    it(`HTTP ${status} → null`, async () => {
      reply = { status, body: { error: { message: "nope" } } };
      expect(await client().getLearnerHome(USER_ID)).toBeNull();
      expect(seen).toHaveLength(1);
    });
  }

  it("a 200 whose body is not JSON → null", async () => {
    reply = { rawBody: "<html>gateway</html>" };
    expect(await client().getLearnerHome(USER_ID)).toBeNull();
  });

  it("a response slower than the timeout → null", async () => {
    reply = { body: readyResponse(), delayMs: 400 };
    const started = Date.now();
    expect(await client({ timeoutMs: 50 }).getLearnerHome(USER_ID)).toBeNull();
    expect(Date.now() - started).toBeLessThan(380);
  });

  it("an unreachable Read API → null", async () => {
    const offline = new ReadApiServiceClient({ baseUrl: "http://127.0.0.1:59998", timeoutMs: 300, serviceSecret: SECRET });
    expect(await offline.getLearnerHome(USER_ID)).toBeNull();
  });

  it("a fetch that throws synchronously-ish (fake fetch) → null", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    try {
      expect(await new ReadApiServiceClient({ baseUrl: "http://read-api.test", serviceSecret: SECRET }).getLearnerHome(USER_ID)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("W4-O read-api client — the source file keeps the edge-client boundary", () => {
  const text = readFileSync(path.resolve(__dirname, "../read-api-client.ts"), "utf8");

  it("is server-only, uses the Core caller identity helper and never the raw credential header", () => {
    expect(text).toMatch(/^import "server-only";$/m);
    expect(text).toContain("createCoreServiceAuthHeaders");
    expect(text).not.toMatch(/^["']use client["']/m);
    expect(text.toLowerCase()).not.toContain('"x-service-auth"');
    expect(text).not.toMatch(/NEXT_PUBLIC_/);
  });

  it("validates with the @kpss/contracts predicates and uses the contract route constant", () => {
    expect(text).toContain("isLearnerHomeResponse");
    expect(text).toContain("isLearnerHomeRequest");
    expect(text).toContain("LEARNER_HOME_ROUTE_PATH");
    expect(text).toContain('cache: "no-store"');
  });
});

describe("W4-R read-api client — the causal highwater", () => {
  it("without a highwater it sends no causal parameter and returns no causalCoverage (a stray server field is dropped)", async () => {
    reply = { body: { ...readyResponse(), causalCoverage: [{ source: "planner.days", highwater: 1, covered: true }] } };
    const result = await client().getLearnerHome(USER_ID, []);
    expect([...new URL(seen[0].url ?? "", baseUrl).searchParams.keys()]).toEqual(["userId"]);
    expect(result).toEqual(readyResponse());
    expect(result && Object.prototype.hasOwnProperty.call(result, "causalCoverage")).toBe(false);
  });

  it("sends the canonical wire form and returns the reported coverage, one entry per highwater source", async () => {
    const coverage = [
      { source: "planner.days", highwater: 11, covered: true },
      { source: "progress.review_items", highwater: 99, covered: false },
    ];
    reply = { body: { ...readyResponse(), causalCoverage: coverage } };
    const result = await client().getLearnerHome(USER_ID, [
      { stream: "progress.review_items", streamSequence: 99 },
      { stream: "planner.days", streamSequence: 11 },
    ]);
    const url = new URL(seen[0].url ?? "", baseUrl);
    expect([...url.searchParams.keys()]).toEqual(["userId", "causal"]);
    expect(url.searchParams.get("causal")).toBe("planner.days:11,progress.review_items:99");
    expect(result?.causalCoverage).toEqual(coverage);
    expect(result?.tiles).toEqual(readyResponse().tiles);
  });

  it("fails SAFE: a missing, malformed, duplicated or lower-highwater report marks that source NOT covered", async () => {
    const highwater = [
      { stream: "progress.study_sessions", streamSequence: 5 },
      { stream: "planner.days", streamSequence: 11 },
      { stream: "assessment.exams", streamSequence: 3 },
      { stream: "analytics.insights", streamSequence: 2 },
    ] as const;
    reply = {
      body: {
        ...readyResponse(),
        causalCoverage: [
          { source: "progress.study_sessions", highwater: 5, covered: "yes" }, // malformed
          { source: "planner.days", highwater: 11, covered: true }, // duplicated
          { source: "planner.days", highwater: 11, covered: true },
          { source: "assessment.exams", highwater: 2, covered: true }, // for a LOWER highwater
          // analytics.insights: missing
        ],
      },
    };
    const result = await client().getLearnerHome(USER_ID, highwater);
    expect(result?.causalCoverage).toEqual([
      { source: "progress.study_sessions", highwater: 5, covered: false },
      { source: "planner.days", highwater: 11, covered: false },
      { source: "assessment.exams", highwater: 3, covered: false },
      { source: "analytics.insights", highwater: 2, covered: false },
    ]);
    reply = { body: readyResponse() }; // an older read-api that ignores the parameter
    const old = await client().getLearnerHome(USER_ID, [{ stream: "planner.days", streamSequence: 1 }]);
    expect(old?.causalCoverage).toEqual([{ source: "planner.days", highwater: 1, covered: false }]);
  });

  it("a failing read with a highwater is still null, never a throw", async () => {
    reply = { status: 400, body: { success: false } };
    expect(await client().getLearnerHome(USER_ID, [{ stream: "planner.days", streamSequence: 1 }])).toBeNull();
  });
});
