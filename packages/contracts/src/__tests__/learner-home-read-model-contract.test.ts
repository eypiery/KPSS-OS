/**
 * @fileoverview W4-O — the LearnerHome READ MODEL contract (`readApi.getLearnerHome` v1;
 * docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O"; PLATFORM_ARCHITECTURE §R5–§R7).
 *
 * Contract-level proofs only: registration, generation, the ACTUAL Ajv-compiled schema validators, the hand-written
 * predicates parity-locked to them (with the documented predicate-only rules), the tile / source mapping and the
 * composition helper read-api uses. The read route itself and the read model's L4 composition are proven in
 * services/read-api.
 *
 * Every expected value below is written by hand from the spec — never derived from a production mapper.
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { assertRegistryCoverage, loadRegistry, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import * as contracts from "../index.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import {
  LEARNER_HOME_CALLER,
  LEARNER_HOME_QUERY_NAME,
  LEARNER_HOME_QUERY_VERSION,
  LEARNER_HOME_ROUTE_PATH,
  LEARNER_HOME_SOURCE_NAMES,
  LEARNER_HOME_STREAM_STATES,
  LEARNER_HOME_TILE_NAMES,
  LEARNER_HOME_TILE_SOURCES,
  LEARNER_HOME_TILE_STATUSES,
  LEARNER_HOME_WARMING_TILE,
  composeLearnerHomeTiles,
  isLearnerHomeRequest,
  isLearnerHomeResponse,
  isLearnerHomeTile,
  isLearnerHomeTileWarming,
  learnerHomeReadyTile,
  type LearnerHomeSourceFreshness,
  type LearnerHomeTileComputers,
  type LearnerHomeTileName,
} from "../learner-home-read-model.js";

const QUERY = "queries/read-api.get-learner-home.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/read-api.get-learner-home.v1.json";

const USER = "00000000-0000-4000-8000-0000000f0001";
const PREP = "00000000-0000-4000-8000-0000000f0002";
const TASK = "00000000-0000-4000-8000-0000000f0003";
const ITEM = "00000000-0000-4000-8000-0000000f0004";
const INSIGHT = "00000000-0000-4000-8000-0000000f0005";

/** Hand-written from the spec: the read-api source names and the tile → source mapping. */
const SOURCES = ["progress.study_sessions", "planner.days", "assessment.exams", "progress.review_items", "analytics.insights"];
const TILES = ["todayTasks", "programStart", "weekSummary", "atRiskTopics", "reviewQueueCount", "examTrend", "activeInsight", "disciplineScore", "streak"];
const TILE_SOURCES: Record<string, string[]> = {
  todayTasks: ["planner.days"],
  programStart: ["planner.days"],
  weekSummary: ["planner.days", "progress.study_sessions"],
  atRiskTopics: ["progress.review_items"],
  reviewQueueCount: ["progress.review_items"],
  examTrend: ["assessment.exams"],
  activeInsight: ["analytics.insights"],
  disciplineScore: ["planner.days", "progress.study_sessions"],
  streak: ["planner.days", "progress.study_sessions"],
};

type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  enum?: string[];
  const?: string;
  description?: string;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean;
  oneOf?: SchemaNode[];
  not?: SchemaNode;
  minItems?: number;
  maxItems?: number;
}
interface SchemaDoc {
  $id: string;
  description: string;
  "x-contract": Record<string, unknown>;
  $defs: Record<string, SchemaNode>;
}

let schema: SchemaDoc;

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, QUERY), "utf8")) as SchemaDoc;
});

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function liveSources(): Json[] {
  return SOURCES.map((source, i) => ({ source, watermark: i + 3, streamState: "LIVE" }));
}

/** A complete, every-tile-ready response written by hand. */
function readyResponse(): Json {
  return {
    userId: USER,
    preparationId: PREP,
    projectionVersion: 1,
    asOf: "2026-11-11T09:30:00.123Z",
    today: "2026-11-11",
    sources: liveSources(),
    tiles: {
      todayTasks: { status: "ready", value: [{ id: TASK, title: "Paragraf — 40 soru", type: "soru_cozumu", status: "bekliyor" }] },
      programStart: { status: "ready", value: null },
      weekSummary: {
        status: "ready",
        value: { tasksCompleted: 9, tasksTotal: 12, tasksCarried: 2, questionsActual: 310, questionsTarget: 400, reviewsDone: 0, reviewsDue: 0 },
      },
      atRiskTopics: { status: "ready", value: [{ id: ITEM, topicId: "turkce-paragraf" }] },
      reviewQueueCount: { status: "ready", value: 4 },
      examTrend: { status: "ready", value: { latestNet: 61.25, previousNet: 58 } },
      activeInsight: { status: "ready", value: { id: INSIGHT, title: "Tekrar birikiyor", body: "Bu hafta 12 tekrar bekliyor.", severity: "uyari" } },
      disciplineScore: { status: "ready", value: 72 },
      streak: { status: "ready", value: 5 },
    },
  };
}

function withTile(name: string, tile: Json, base: Json = readyResponse()): Json {
  const r = clone(base);
  (r.tiles as Json)[name] = tile;
  return r;
}

function withoutKey(o: Json, key: string): Json {
  const c = clone(o);
  delete c[key];
  return c;
}

async function validators() {
  const { def } = await resolveGraph();
  return {
    request: def(QUERY, "GetLearnerHomeRequest"),
    response: def(QUERY, "GetLearnerHomeResponse"),
  };
}

// ---------------------------------------------------------------------------------------------------------
describe("W4-O LearnerHome — the contract exists, is indexed, registered in codegen, versioned and generated", () => {
  it("the schema is registered, reachable from index.json, covered by the registry and in MODULE_ORDER", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
    expect(MODULE_ORDER).toContain(QUERY);
    expect(MODULE_ORDER.indexOf(QUERY)).toBeGreaterThan(MODULE_ORDER.indexOf("events/planner-day-changed.v1.json"));
    expect(MODULE_ORDER.indexOf(QUERY)).toBeGreaterThan(MODULE_ORDER.indexOf("events/insight-changed.v1.json"));
    const index = JSON.parse(await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8")) as {
      properties: Record<string, { $ref: string }>;
      required: string[];
    };
    for (const [key, def] of [
      ["getLearnerHomeRequest", "GetLearnerHomeRequest"],
      ["getLearnerHomeResponse", "GetLearnerHomeResponse"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${QUERY_ID}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("the manifest carries readApi.getLearnerHome as a version-1 internal query for caller core", () => {
    const entries = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name === "readApi.getLearnerHome");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "query", version: 1, schemaId: QUERY_ID, compatibility: "tolerant-reader" });
    expect(String(entries[0].transport)).toMatch(/^GET \/v1\/internal\/learner-home\?userId= /);
    expect(String(entries[0].transport)).toContain("caller `core`");
    expect(String(entries[0].transport)).toMatch(/never a browser or end-user route/);
    expect(LEARNER_HOME_QUERY_NAME).toBe("readApi.getLearnerHome");
    expect(LEARNER_HOME_QUERY_VERSION).toBe(1);
    expect(LEARNER_HOME_ROUTE_PATH).toBe("/v1/internal/learner-home");
    expect(LEARNER_HOME_CALLER).toBe("core");
    expect(entries[0].defs).toEqual(
      [
        "GetLearnerHomeRequest",
        "GetLearnerHomeResponse",
        "LearnerHomeActiveInsight",
        "LearnerHomeActiveInsightTile",
        "LearnerHomeAtRiskTopic",
        "LearnerHomeAtRiskTopicsTile",
        "LearnerHomeDisciplineScoreTile",
        "LearnerHomeExamTrend",
        "LearnerHomeExamTrendTile",
        "LearnerHomeProgramStart",
        "LearnerHomeProgramStartTile",
        "LearnerHomeReadyTile",
        "LearnerHomeReviewQueueCountTile",
        "LearnerHomeSourceFreshness",
        "LearnerHomeSourceName",
        "LearnerHomeStreakTile",
        "LearnerHomeStreamState",
        "LearnerHomeTask",
        "LearnerHomeTileStatus",
        "LearnerHomeTiles",
        "LearnerHomeTodayTasksTile",
        "LearnerHomeWarmingTile",
        "LearnerHomeWeekSummary",
        "LearnerHomeWeekSummaryTile",
      ].sort(),
    );
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    expect(ts).toMatch(/export interface GetLearnerHomeRequest \{/);
    expect(ts).toMatch(/export interface GetLearnerHomeResponse \{/);
    expect(ts).toMatch(/export interface LearnerHomeTiles \{/);
    expect(ts).toContain("export type LearnerHomeTileStatus = 'ready' | 'warming';");
    expect(ts).toContain("export type LearnerHomeStreamState = 'WARMING' | 'LIVE' | 'GAP' | 'QUARANTINED';");
    expect(ts).toMatch(/export type LearnerHomeStreakTile = \(LearnerHomeReadyTile \| LearnerHomeWarmingTile\) & \{/);

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    for (const cls of ["GetLearnerHomeRequest", "GetLearnerHomeResponse", "LearnerHomeTiles", "LearnerHomeSourceFreshness", "LearnerHomeWeekSummary"]) {
      expect(kt, cls).toMatch(new RegExp(`data class ${cls}\\(`));
    }
    for (const e of ["LearnerHomeSourceName", "LearnerHomeStreamState", "LearnerHomeTileStatus"]) expect(kt, e).toMatch(new RegExp(`enum class ${e}\\(`));

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type GetLearnerHomeResponse struct/);
    expect(go).toMatch(/type LearnerHomeTiles struct/);
    expect(go).toContain('= "analytics.insights"');

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const cls of ["GetLearnerHomeRequest", "GetLearnerHomeResponse", "LearnerHomeTiles", "LearnerHomeSourceName", "LearnerHomeStreamState", "LearnerHomeTileStatus"]) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`(class|enum) ${cls}\\b`));
    }
  });

  it("the runtime surface is reachable through the @kpss/contracts barrel", () => {
    expect(contracts.isLearnerHomeRequest).toBe(isLearnerHomeRequest);
    expect(contracts.isLearnerHomeResponse).toBe(isLearnerHomeResponse);
    expect(contracts.composeLearnerHomeTiles).toBe(composeLearnerHomeTiles);
    expect(contracts.LEARNER_HOME_TILE_SOURCES).toBe(LEARNER_HOME_TILE_SOURCES);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-O LearnerHome — the schema says what the spec says", () => {
  it("the enums are exactly the read-api source names, the checkpoint stream states and ready | warming — and equal the runtime constants", () => {
    expect(schema.$defs.LearnerHomeSourceName.enum).toEqual(SOURCES);
    expect([...LEARNER_HOME_SOURCE_NAMES]).toEqual(SOURCES);
    expect(schema.$defs.LearnerHomeStreamState.enum).toEqual(["WARMING", "LIVE", "GAP", "QUARANTINED"]);
    expect([...LEARNER_HOME_STREAM_STATES]).toEqual(["WARMING", "LIVE", "GAP", "QUARANTINED"]);
    expect(schema.$defs.LearnerHomeTileStatus.enum).toEqual(["ready", "warming"]);
    expect([...LEARNER_HOME_TILE_STATUSES]).toEqual(["ready", "warming"]);
  });

  it("the source names are the ones read-api actually binds (services/read-api/src/projection/*-source.ts)", async () => {
    const dir = path.join(REPO_ROOT, "services/read-api/src/projection");
    const files = [
      "study-session-source.ts",
      "planner-days-source.ts",
      "assessment-exams-source.ts",
      "progress-review-items-source.ts",
      "analytics-insights-source.ts",
    ];
    const bound: string[] = [];
    for (const f of files) {
      const text = await readFile(path.join(dir, f), "utf8");
      const m = /_SOURCE_NAME = "([^"]+)"/.exec(text);
      expect(m, f).not.toBeNull();
      bound.push(m![1]);
    }
    expect(bound).toEqual(SOURCES);
  });

  it("the stream states are exactly the read-api checkpoint states (services/read-api/src/projection/model.ts)", async () => {
    const text = await readFile(path.join(REPO_ROOT, "services/read-api/src/projection/model.ts"), "utf8");
    expect(text).toContain('export const STREAM_STATES = ["WARMING", "LIVE", "GAP", "QUARANTINED"] as const;');
  });

  it("the tiles are exactly the spec's nine; each declares its sources and the runtime map agrees", () => {
    const tiles = schema.$defs.LearnerHomeTiles;
    expect(Object.keys(tiles.properties ?? {})).toEqual(TILES);
    expect(tiles.required).toEqual(TILES);
    expect([...LEARNER_HOME_TILE_NAMES]).toEqual(TILES);
    for (const name of TILES) {
      const ref = tiles.properties![name].$ref!;
      const def = schema.$defs[ref.replace("#/$defs/", "")];
      const declared = /Sources: ([a-z_.]+(?:, [a-z_.]+)*)\.$/.exec(def.description ?? "");
      expect(declared, name).not.toBeNull();
      expect(declared![1].split(", "), name).toEqual(TILE_SOURCES[name]);
      expect([...LEARNER_HOME_TILE_SOURCES[name as LearnerHomeTileName]], name).toEqual(TILE_SOURCES[name]);
    }
  });

  it("every tile is a flat { status, value } whose oneOf is exactly the shared ready / warming branches", () => {
    for (const name of TILES) {
      const ref = schema.$defs.LearnerHomeTiles.properties![name].$ref!;
      const def = schema.$defs[ref.replace("#/$defs/", "")];
      expect(Object.keys(def.properties ?? {}), name).toEqual(["status", "value"]);
      expect(def.required, name).toEqual(["status"]);
      expect(def.oneOf, name).toEqual([{ $ref: "#/$defs/LearnerHomeReadyTile" }, { $ref: "#/$defs/LearnerHomeWarmingTile" }]);
    }
    expect(schema.$defs.LearnerHomeReadyTile.required).toEqual(["status", "value"]);
    expect(schema.$defs.LearnerHomeReadyTile.properties?.status.const).toBe("ready");
    expect(schema.$defs.LearnerHomeWarmingTile.required).toEqual(["status"]);
    expect(schema.$defs.LearnerHomeWarmingTile.properties?.status.const).toBe("warming");
    expect(schema.$defs.LearnerHomeWarmingTile.not).toEqual({ required: ["value"] });
  });

  it("the response carries the §R7 freshness metadata and the §R5.2 Preparation; the request carries no Preparation selector", () => {
    expect(schema.$defs.GetLearnerHomeResponse.required).toEqual(["userId", "preparationId", "projectionVersion", "asOf", "today", "sources", "tiles"]);
    expect(schema.$defs.LearnerHomeSourceFreshness.required).toEqual(["source", "watermark", "streamState"]);
    expect(schema.$defs.GetLearnerHomeResponse.properties?.sources.minItems).toBe(5);
    expect(schema.$defs.GetLearnerHomeResponse.properties?.sources.maxItems).toBe(5);
    expect(Object.keys(schema.$defs.GetLearnerHomeRequest.properties ?? {})).toEqual(["userId"]);
    expect(schema.$defs.GetLearnerHomeRequest.required).toEqual(["userId"]);
  });

  it("the at-risk item carries the topic key, never a display label; no object in the contract is closed (tolerant reader)", () => {
    expect(Object.keys(schema.$defs.LearnerHomeAtRiskTopic.properties ?? {})).toEqual(["id", "topicId"]);
    for (const [name, def] of Object.entries(schema.$defs)) expect(def.additionalProperties, name).toBeUndefined();
  });

  it("the contract is internal-only, names the shared formula module and the double-count fix", () => {
    expect(schema.description).toMatch(/INTERNAL \/ service-caller only/);
    expect(schema.description).toContain("packages/contracts/src/learner-home-metrics.ts");
    expect(schema.description).toMatch(/counts every due item ONCE/);
    expect(schema.description).toMatch(/NOT a browser endpoint/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-O LearnerHome — the ACTUAL compiled schema validators", () => {
  it("accept a complete ready response, an all-warming response and a mixed one", async () => {
    const v = await validators();
    expect(v.response(readyResponse()), JSON.stringify(v.response.errors)).toBe(true);
    const warming = clone(readyResponse());
    warming.preparationId = null;
    for (const name of TILES) (warming.tiles as Json)[name] = { status: "warming" };
    warming.sources = SOURCES.map((source) => ({ source, watermark: 0, streamState: "WARMING" }));
    expect(v.response(warming), JSON.stringify(v.response.errors)).toBe(true);
    expect(v.response(withTile("examTrend", { status: "warming" }))).toBe(true);
  });

  it("a ready tile requires its value; a warming tile must carry none; the status is closed", async () => {
    const v = await validators();
    expect(v.response(withTile("streak", { status: "ready" }))).toBe(false);
    expect(v.response(withTile("streak", { status: "warming", value: 5 }))).toBe(false);
    expect(v.response(withTile("programStart", { status: "warming", value: null }))).toBe(false);
    expect(v.response(withTile("streak", { status: "stale", value: 5 }))).toBe(false);
    expect(v.response(withTile("streak", { value: 5 }))).toBe(false);
  });

  it("tile values are typed: nullable where the dashboard has null, bounded where the sources are", async () => {
    const v = await validators();
    expect(v.response(withTile("reviewQueueCount", { status: "ready", value: null }))).toBe(false);
    expect(v.response(withTile("streak", { status: "ready", value: null }))).toBe(false);
    expect(v.response(withTile("disciplineScore", { status: "ready", value: null }))).toBe(true);
    expect(v.response(withTile("disciplineScore", { status: "ready", value: 101 }))).toBe(false);
    expect(v.response(withTile("weekSummary", { status: "ready", value: null }))).toBe(true);
    expect(v.response(withTile("activeInsight", { status: "ready", value: null }))).toBe(true);
    expect(v.response(withTile("examTrend", { status: "ready", value: null }))).toBe(true);
    expect(v.response(withTile("todayTasks", { status: "ready", value: null }))).toBe(false);
    expect(v.response(withTile("atRiskTopics", { status: "ready", value: [] }))).toBe(true);
    const four = Array.from({ length: 4 }, () => ({ id: ITEM, topicId: null }));
    expect(v.response(withTile("atRiskTopics", { status: "ready", value: four }))).toBe(false);
    expect(v.response(withTile("programStart", { status: "ready", value: { startsInDays: 0, startDate: "2026-11-11" } }))).toBe(false);
  });

  it("the request: userId is a REQUIRED strict UUID", async () => {
    const v = await validators();
    expect(v.request({ userId: USER })).toBe(true);
    expect(v.request({})).toBe(false);
    expect(v.request({ userId: "nope" })).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-O LearnerHome — the hand-written predicates agree with the RESOLVED schema (parity lock)", () => {
  /** Fixtures on which the predicate and Ajv MUST agree (no predicate-only rule involved). */
  function agreeingResponseFixtures(): Json[] {
    const base = readyResponse();
    const fixtures: Json[] = [
      base,
      { ...clone(base), someFutureField: true },
      { ...clone(base), projectionVersion: 0 },
      { ...clone(base), projectionVersion: 2.5 },
      { ...clone(base), projectionVersion: 7 },
      { ...clone(base), userId: "nope" },
      { ...clone(base), preparationId: "nope" },
      { ...clone(base), asOf: "2026-11-11T09:30:00Z" },
      { ...clone(base), asOf: "2026-11-11T09:30:00.1234567Z" },
      { ...clone(base), asOf: "2026-11-11T09:30:00+03:00" },
      { ...clone(base), asOf: "2026-02-30T09:30:00Z" },
      { ...clone(base), today: "2026-02-29" },
      { ...clone(base), today: "2028-02-29" },
      { ...clone(base), today: "2026-11-11T00:00:00Z" },
      { ...clone(base), sources: liveSources().slice(0, 4) },
      { ...clone(base), sources: [...liveSources(), liveSources()[0]] },
      { ...clone(base), sources: liveSources().map((s, i) => (i === 2 ? { ...s, watermark: -1 } : s)) },
      { ...clone(base), sources: liveSources().map((s, i) => (i === 2 ? { ...s, streamState: "PAUSED" } : s)) },
      { ...clone(base), sources: liveSources().map((s, i) => (i === 2 ? { ...s, source: "social.feed" } : s)) },
      { ...clone(base), sources: liveSources().map((s, i) => (i === 3 ? { ...s, streamState: "GAP" } : i === 4 ? { ...s, streamState: "QUARANTINED" } : s)) },
      { ...clone(base), sources: liveSources().map((s, i) => (i === 0 ? { ...s, note: "x" } : s)) },
      withTile("todayTasks", { status: "ready", value: [] }),
      withTile("todayTasks", { status: "ready", value: [{ id: TASK, title: "t".repeat(200), type: "tekrar", status: "tamamlandi" }] }),
      withTile("todayTasks", { status: "ready", value: [{ id: TASK, title: "t".repeat(201), type: "tekrar", status: "tamamlandi" }] }),
      withTile("todayTasks", { status: "ready", value: [{ id: TASK, title: "\u{1F600}".repeat(200), type: "tekrar", status: "tamamlandi" }] }),
      withTile("todayTasks", { status: "ready", value: [{ id: TASK, title: "", type: "tekrar", status: "tamamlandi" }] }),
      withTile("todayTasks", { status: "ready", value: [{ id: TASK, title: "x", type: "okuma", status: "bekliyor" }] }),
      withTile("todayTasks", { status: "ready", value: [{ id: TASK, title: "x", type: "tekrar", status: "acik" }] }),
      withTile("todayTasks", { status: "ready", value: Array.from({ length: 100 }, () => ({ id: TASK, title: "x", type: "tekrar", status: "bekliyor" })) }),
      withTile("todayTasks", { status: "ready", value: Array.from({ length: 101 }, () => ({ id: TASK, title: "x", type: "tekrar", status: "bekliyor" })) }),
      withTile("programStart", { status: "ready", value: { startsInDays: 3, startDate: "2026-11-14" } }),
      withTile("programStart", { status: "ready", value: { startsInDays: 0, startDate: "2026-11-11" } }),
      withTile("programStart", { status: "ready", value: { startsInDays: 3, startDate: "2026-13-01" } }),
      withTile("weekSummary", { status: "ready", value: null }),
      withTile("weekSummary", { status: "ready", value: { tasksCompleted: 1, tasksTotal: 2, tasksCarried: 0, questionsActual: 0, questionsTarget: 0, reviewsDone: 0 } }),
      withTile("weekSummary", { status: "ready", value: { tasksCompleted: -1, tasksTotal: 2, tasksCarried: 0, questionsActual: 0, questionsTarget: 0, reviewsDone: 0, reviewsDue: 0 } }),
      withTile("atRiskTopics", { status: "ready", value: [{ id: ITEM, topicId: null }] }),
      withTile("atRiskTopics", { status: "ready", value: [{ id: ITEM, topicId: "" }] }),
      withTile("atRiskTopics", { status: "ready", value: [{ id: ITEM, topicId: "k".repeat(128) }] }),
      withTile("atRiskTopics", { status: "ready", value: [{ id: ITEM, topicId: "k".repeat(129) }] }),
      withTile("atRiskTopics", { status: "ready", value: [{ id: ITEM }] }),
      withTile("atRiskTopics", { status: "ready", value: [{ id: ITEM, topicId: null, label: "Türkçe · Paragraf" }] }),
      withTile("atRiskTopics", { status: "ready", value: Array.from({ length: 3 }, () => ({ id: ITEM, topicId: null })) }),
      withTile("atRiskTopics", { status: "ready", value: Array.from({ length: 4 }, () => ({ id: ITEM, topicId: null })) }),
      withTile("reviewQueueCount", { status: "ready", value: 0 }),
      withTile("reviewQueueCount", { status: "ready", value: -1 }),
      withTile("reviewQueueCount", { status: "ready", value: 1.5 }),
      withTile("reviewQueueCount", { status: "ready", value: "4" }),
      withTile("examTrend", { status: "ready", value: { latestNet: -3.75, previousNet: null } }),
      withTile("examTrend", { status: "ready", value: { latestNet: 12 } }),
      withTile("examTrend", { status: "ready", value: { latestNet: "12", previousNet: null } }),
      withTile("activeInsight", { status: "ready", value: null }),
      withTile("activeInsight", { status: "ready", value: { id: INSIGHT, title: "t", body: "b".repeat(2000), severity: "kritik" } }),
      withTile("activeInsight", { status: "ready", value: { id: INSIGHT, title: "t", body: "b".repeat(2001), severity: "kritik" } }),
      withTile("activeInsight", { status: "ready", value: { id: INSIGHT, title: "t".repeat(201), body: "b", severity: "kritik" } }),
      withTile("activeInsight", { status: "ready", value: { id: INSIGHT, title: "t", body: "b", severity: "acil" } }),
      withTile("disciplineScore", { status: "ready", value: null }),
      withTile("disciplineScore", { status: "ready", value: 0 }),
      withTile("disciplineScore", { status: "ready", value: 100 }),
      withTile("disciplineScore", { status: "ready", value: 101 }),
      withTile("disciplineScore", { status: "ready", value: 50.5 }),
      withTile("streak", { status: "ready", value: 0 }),
      withTile("streak", { status: "ready", value: null }),
      withTile("streak", { status: "ready" }),
      withTile("streak", { status: "warming", value: 3 }),
      withTile("streak", { status: "warming" }),
      withTile("streak", { status: "warming", note: "x" }),
      withTile("streak", { status: "ready", value: 3, note: "x" }),
      withTile("streak", { status: "STALE" }),
      withTile("streak", null as unknown as Json),
    ];
    for (const key of ["userId", "preparationId", "projectionVersion", "asOf", "today", "sources", "tiles"]) fixtures.push(withoutKey(base, key));
    for (const name of TILES) {
      const r = clone(base);
      delete (r.tiles as Json)[name];
      fixtures.push(r);
      fixtures.push(withTile(name, { status: "warming" }));
    }
    return fixtures;
  }

  it("isLearnerHomeResponse agrees with the Ajv validator on every fixture without a predicate-only rule", async () => {
    const v = await validators();
    const fixtures = agreeingResponseFixtures();
    expect(fixtures.length).toBeGreaterThan(80);
    let accepted = 0;
    for (const [i, f] of fixtures.entries()) {
      const ajv = v.response(f) === true;
      if (ajv) accepted++;
      expect(isLearnerHomeResponse(f), `fixture #${i}: ${JSON.stringify(f).slice(0, 300)}`).toBe(ajv);
    }
    // The fixture set really exercises both outcomes.
    expect(accepted).toBeGreaterThan(20);
    expect(fixtures.length - accepted).toBeGreaterThan(20);
  });

  it("isLearnerHomeTile agrees per tile", async () => {
    const v = await validators();
    for (const name of TILES) {
      for (const tile of [{ status: "warming" }, { status: "warming", value: null }, { status: "ready" }, { status: "x" }]) {
        const r = withTile(name, tile);
        expect(isLearnerHomeTile(name as LearnerHomeTileName, tile), `${name} ${JSON.stringify(tile)}`).toBe(v.response(r) === true);
      }
    }
  });

  it("predicate-only rules (documented): Ajv accepts these, the predicate rejects them", async () => {
    const v = await validators();
    const outOfOrder = { ...readyResponse(), sources: [...liveSources()].reverse() };
    const duplicated = { ...readyResponse(), sources: liveSources().map((s, i) => (i === 4 ? { ...s, source: "planner.days" } : s)) };
    const unresolvedButReady = { ...readyResponse(), preparationId: null };
    const warmingSourceButReady = { ...readyResponse(), sources: liveSources().map((s) => (s.source === "assessment.exams" ? { ...s, streamState: "WARMING" } : s)) };
    for (const [name, f] of Object.entries({ outOfOrder, duplicated, unresolvedButReady, warmingSourceButReady })) {
      expect(v.response(f), name).toBe(true);
      expect(isLearnerHomeResponse(f), name).toBe(false);
    }
    // …and the same responses become valid for the predicate once the rule is honoured.
    const fixedWarming = withTile("examTrend", { status: "warming" }, warmingSourceButReady as Json);
    expect(isLearnerHomeResponse(fixedWarming)).toBe(true);
  });

  it("isLearnerHomeRequest agrees with the Ajv validator", async () => {
    const v = await validators();
    for (const f of [{ userId: USER }, { userId: USER, extra: 1 }, {}, { userId: "nope" }, { userId: 7 }, null, [], "x"]) {
      expect(isLearnerHomeRequest(f), JSON.stringify(f)).toBe(v.request(f) === true);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-O LearnerHome — composition (§R5.1: a WARMING source marks its tiles warming, never a guess)", () => {
  function sources(overrides: Partial<Record<string, string>> = {}): LearnerHomeSourceFreshness[] {
    return LEARNER_HOME_SOURCE_NAMES.map((source, i) => ({
      source,
      watermark: i,
      streamState: (overrides[source] ?? "LIVE") as LearnerHomeSourceFreshness["streamState"],
    }));
  }

  function computers(calls: string[]): LearnerHomeTileComputers {
    const track = <T>(name: string, v: T) => () => {
      calls.push(name);
      return v;
    };
    return {
      todayTasks: track("todayTasks", []),
      programStart: track("programStart", null),
      weekSummary: track("weekSummary", null),
      atRiskTopics: track("atRiskTopics", []),
      reviewQueueCount: track("reviewQueueCount", 0),
      examTrend: track("examTrend", null),
      activeInsight: track("activeInsight", null),
      disciplineScore: track("disciplineScore", null),
      streak: track("streak", 0),
    };
  }

  function respond(srcs: LearnerHomeSourceFreshness[], preparationId: string | null, calls: string[]) {
    return {
      userId: USER,
      preparationId,
      projectionVersion: 1,
      asOf: "2026-11-11T09:30:00Z",
      today: "2026-11-11",
      sources: srcs,
      tiles: composeLearnerHomeTiles(srcs, preparationId !== null, computers(calls)),
    };
  }

  it("all LIVE → every tile ready, every computer called once; the response is valid", () => {
    const calls: string[] = [];
    const r = respond(sources(), PREP, calls);
    expect(calls.sort()).toEqual([...TILES].sort());
    for (const name of TILES) expect(r.tiles[name as LearnerHomeTileName].status, name).toBe("ready");
    expect(isLearnerHomeResponse(r)).toBe(true);
  });

  it("a WARMING source warms exactly its tiles and their computers are never called", () => {
    for (const source of SOURCES) {
      const calls: string[] = [];
      const r = respond(sources({ [source]: "WARMING" }), PREP, calls);
      const expectedWarm = TILES.filter((t) => TILE_SOURCES[t].includes(source));
      expect(expectedWarm.length, source).toBeGreaterThan(0);
      for (const name of TILES) {
        const tile = r.tiles[name as LearnerHomeTileName];
        if (expectedWarm.includes(name)) {
          expect(tile, `${source} → ${name}`).toEqual({ status: "warming" });
          expect(calls, `${source} → ${name}`).not.toContain(name);
        } else {
          expect(tile.status, `${source} → ${name}`).toBe("ready");
        }
      }
      expect(isLearnerHomeResponse(r), source).toBe(true);
    }
  });

  it("GAP / QUARANTINED serve the last applied state (ready); an absent source warms its tiles", () => {
    const calls: string[] = [];
    const gap = respond(sources({ "planner.days": "GAP", "analytics.insights": "QUARANTINED" }), PREP, calls);
    for (const name of TILES) expect(gap.tiles[name as LearnerHomeTileName].status, name).toBe("ready");
    const partial = sources().filter((s) => s.source !== "assessment.exams");
    expect(isLearnerHomeTileWarming("examTrend", partial, true)).toBe(true);
    expect(isLearnerHomeTileWarming("streak", partial, true)).toBe(false);
  });

  it("an unresolved Preparation warms every tile and calls no computer", () => {
    const calls: string[] = [];
    const r = respond(sources(), null, calls);
    expect(calls).toEqual([]);
    for (const name of TILES) expect(r.tiles[name as LearnerHomeTileName], name).toEqual({ status: "warming" });
    expect(isLearnerHomeResponse(r)).toBe(true);
  });

  it("the warming singleton carries no value and cannot be mutated; a ready tile carries its value", () => {
    expect(LEARNER_HOME_WARMING_TILE).toEqual({ status: "warming" });
    expect(Object.isFrozen(LEARNER_HOME_WARMING_TILE)).toBe(true);
    expect(learnerHomeReadyTile(null)).toEqual({ status: "ready", value: null });
    expect(JSON.parse(JSON.stringify(learnerHomeReadyTile(undefined)))).toEqual({ status: "ready" }); // an undefined value is a bug the predicate catches
    expect(isLearnerHomeTile("programStart", JSON.parse(JSON.stringify(learnerHomeReadyTile(undefined))))).toBe(false);
  });
});
