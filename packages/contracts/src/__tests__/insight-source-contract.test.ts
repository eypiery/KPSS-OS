/**
 * @fileoverview W4-N — the Analytics insight PROJECTION SOURCE CONTRACT
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2; PLATFORM_ARCHITECTURE §C9/§C10/§R8–§R10):
 *
 *   - `insight.changed` v1              — the ordered, state-after projection-source event (one per changed insight:
 *                                         its complete live state, or a TOMBSTONE after it was removed — §6);
 *   - `analytics.getInsightSnapshot` v1 — the paginated user-scoped source snapshot (every insight, all statuses).
 *
 * Contract-level proofs only: registration, generation, the ACTUAL Ajv-compiled schema validators, the golden
 * language-neutral vectors, the hand-written runtime predicates parity-locked to those validators, the closed live /
 * tombstone field sets, limits and enums. The Analytics runtime behaviour (sequence allocation, write paths, degradation of stored
 * values, snapshot, relay fence) is proven in services/analytics-api; the read-api consumer in services/read-api.
 *
 * Every expected value below is written by hand from the spec (§2, §6) — never derived from a production mapper.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { createEnrichedEventEnvelope } from "../events.js";
import * as contracts from "../index.js";
import {
  INSIGHT_BODY_MAX_LENGTH,
  INSIGHT_BODY_MIN_LENGTH,
  INSIGHT_CHANGED_AGGREGATE_TYPE,
  INSIGHT_CHANGED_EVENT_TYPE,
  INSIGHT_CHANGED_PRODUCER,
  INSIGHT_CHANGED_V1_CONTRACT_MAJOR,
  INSIGHT_CHANGED_V1_EVENT_VERSION,
  INSIGHT_KEY_MAX_LENGTH,
  INSIGHT_SEVERITIES,
  INSIGHT_SNAPSHOT_FAILURE_CODES,
  INSIGHT_SNAPSHOT_MAX_LIMIT,
  INSIGHT_SNAPSHOT_MIN_LIMIT,
  INSIGHT_LIVE_STATE_FIELDS,
  INSIGHT_STATUSES,
  INSIGHT_TITLE_MAX_LENGTH,
  INSIGHT_TITLE_MIN_LENGTH,
  INSIGHT_TOMBSTONE_FIELDS,
  INSIGHT_TYPES,
  isInsightLiveState,
  isInsightSnapshotLimit,
  isInsightSnapshotRequest,
  isInsightSnapshotResponse,
  isInsightState,
  isInsightTombstone,
  isInsightUtcTimestamp,
  validateInsightChangedEvent,
} from "../insight-changed-events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const EVENT = "events/insight-changed.v1.json";
const EVENT_ID = "https://contracts.kpss-os.dev/schema/events/insight-changed.v1.json";
const QUERY = "queries/analytics.get-insight-snapshot.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/analytics.get-insight-snapshot.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/analytics.insight-changed.v1.golden.json");

const EVENT_UUID = "00000000-0000-4000-8000-0000000e9001";
const OTHER_USER = "00000000-0000-4000-8000-0000000e0009";
/** The shared backbone / outbox / gap-buffer envelope cap (W4-L D1 as amended in §6.1; spec §2: Analytics converges on it). */
const SHARED_ENVELOPE_CAP_BYTES = 262_144;

/** The declared live projection-state field set (spec §2, §6), written by hand. */
const STATE_FIELDS = ["userId", "insightId", "deleted", "type", "severity", "status", "title", "body", "subjectId", "topicId", "createdAt"];
/** The live-only fields (a tombstone carries none of them). */
const LIVE_ONLY_FIELDS = ["type", "severity", "status", "title", "body", "subjectId", "topicId", "createdAt"];
/** The tombstone field set (spec §6), written by hand. */
const TOMBSTONE_FIELDS = ["userId", "insightId", "deleted"];
/** The owner's CHECK domains (services/analytics-api `insights`), written by hand. */
const TYPES = [
  "zayif_konu",
  "dusus_trendi",
  "yukselis_trendi",
  "tekrar_birikimi",
  "davranissal",
  "sure_yonetimi",
  "agirlik_sapmasi",
  "devir_tikanmasi",
];
const SEVERITIES = ["bilgi", "uyari", "kritik"];
const STATUSES = ["aktif", "okundu", "cozuldu", "arsiv"];
/** Analytics columns / data that must NEVER appear on the wire. */
const FORBIDDEN_FIELDS = [
  "id",
  "user_id",
  "subject_id",
  "topic_id",
  "ruleKey",
  "rule_key",
  "dedupeKey",
  "dedupe_key",
  "updatedAt",
  "updated_at",
  "created_at",
  "preparationId",
  "preparation_id",
];

type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  enum?: string[];
  const?: string | boolean;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  maxItems?: number;
  pattern?: string;
  format?: string;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean;
  items?: SchemaNode;
  oneOf?: SchemaNode[];
  description?: string;
}
interface SchemaDoc {
  $id: string;
  description: string;
  "x-contract": Record<string, unknown>;
  $defs: Record<string, SchemaNode>;
}
interface Golden {
  contract: string;
  contractVersion: number;
  validInsights: Array<{ name: string; insight: Json }>;
  validTombstones: Array<{ name: string; tombstone: Json }>;
  rejectedInsights: Array<{ name: string; mutation: Json }>;
  rejectedStates: Array<{ name: string; state: Json }>;
  validSnapshotRequests: Json[];
  rejectedSnapshotRequests: Json[];
  rejectedSnapshotResponses: Json[];
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

let eventSchema: SchemaDoc;
let querySchema: SchemaDoc;
let golden: Golden;

beforeAll(async () => {
  eventSchema = await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, EVENT));
  querySchema = await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, QUERY));
  golden = await readJson<Golden>(GOLDEN);
});

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** A fresh copy of golden insight #0 with optional overrides. */
function insight(overrides: Json = {}): Json {
  return { ...clone(golden.validInsights[0].insight), ...overrides };
}

/** A fresh copy of golden tombstone #0 with optional overrides. */
function tombstone(overrides: Json = {}): Json {
  return { ...clone(golden.validTombstones[0].tombstone), ...overrides };
}

function withoutKey(o: Json, key: string): Json {
  const c = clone(o);
  delete c[key];
  return c;
}

/** A VALID insight.changed v1 event, built by the real strict enriched factory. */
function validEvent(overrides: Json = {}, payload: Json = insight()): Json {
  const envelope = createEnrichedEventEnvelope({
    eventId: EVENT_UUID,
    type: INSIGHT_CHANGED_EVENT_TYPE,
    version: INSIGHT_CHANGED_V1_EVENT_VERSION,
    occurredAt: "2026-11-11T09:00:00.000Z",
    traceId: "corr-w4n-insight-1",
    producer: INSIGHT_CHANGED_PRODUCER,
    payload,
    aggregateType: INSIGHT_CHANGED_AGGREGATE_TYPE,
    aggregateId: String(payload.userId),
    aggregateVersion: 1,
    correlationId: "corr-w4n-insight-1",
    causationId: null,
  });
  return { ...(envelope as unknown as Json), ...overrides };
}

async function validators() {
  const { def } = await resolveGraph();
  return {
    event: def(EVENT, "InsightChangedEvent"),
    state: def(EVENT, "InsightState"),
    live: def(EVENT, "InsightLiveState"),
    tombstone: def(EVENT, "InsightTombstone"),
    request: def(QUERY, "GetInsightSnapshotRequest"),
    response: def(QUERY, "GetInsightSnapshotResponse"),
    failure: def(QUERY, "GetInsightSnapshotFailureCode"),
  };
}

function rejectedInsights(): Array<[string, Json]> {
  return golden.rejectedInsights.map((r) => [r.name, insight(r.mutation)]);
}

// ---------------------------------------------------------------------------------------------------------
describe("W4-N insights — both contracts exist, are indexed, registered in codegen, versioned and generated", () => {
  it("both schemas are registered, reachable from index.json, covered by the registry and in MODULE_ORDER", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(EVENT_ID)).toBe(true);
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
    expect(MODULE_ORDER).toContain(EVENT);
    expect(MODULE_ORDER).toContain(QUERY);
    expect(MODULE_ORDER.indexOf(EVENT)).toBeLessThan(MODULE_ORDER.indexOf("commands/progress.submit-sr-review.v1.json"));
    expect(MODULE_ORDER.indexOf(QUERY)).toBeGreaterThan(MODULE_ORDER.indexOf("queries/progress.get-due-reviews-summary.v1.json"));
    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    for (const [key, id, def] of [
      ["insightChangedEvent", EVENT_ID, "InsightChangedEvent"],
      ["getInsightSnapshotRequest", QUERY_ID, "GetInsightSnapshotRequest"],
      ["getInsightSnapshotResponse", QUERY_ID, "GetInsightSnapshotResponse"],
      ["getInsightSnapshotFailureCode", QUERY_ID, "GetInsightSnapshotFailureCode"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${id}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("insight.changed is a v1 event on the ordered learner_insights aggregate, produced by kpss-analytics-api", () => {
    const x = eventSchema["x-contract"];
    expect(x).toMatchObject({
      kind: "event",
      name: "insight.changed",
      version: 1,
      eventType: "insight.changed",
      aggregateType: "learner_insights",
      producer: "kpss-analytics-api",
      compatibility: "tolerant-reader",
      envelopeMajor: 1,
    });
    expect(String(x.source)).toMatch(/services\/analytics-api\/src\/events\/materialize-insight-changed\.ts/);
    expect(String(x.source)).toMatch(/services\/analytics-api\/src\/events\/insight-stream\.ts/);
    for (const site of ["reconcileInsights", "markRead", "archive", "importBackup"]) expect(String(x.source), site).toContain(site);
    expect(String(x.source)).toMatch(/only rows whose state actually changed/);
    expect(String(x.source)).toMatch(/tombstones for exactly the rows its `DELETE … RETURNING` removed/);
    expect(INSIGHT_CHANGED_EVENT_TYPE).toBe("insight.changed");
    expect(INSIGHT_CHANGED_AGGREGATE_TYPE).toBe("learner_insights");
    expect(INSIGHT_CHANGED_PRODUCER).toBe("kpss-analytics-api");
    expect(INSIGHT_CHANGED_V1_CONTRACT_MAJOR).toBe(1);
    expect(INSIGHT_CHANGED_V1_EVENT_VERSION).toBe("1.0.0");

    const entries = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name === "insight.changed");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "event", version: 1, eventType: "insight.changed", envelopeMajor: 1, schemaId: EVENT_ID });
    expect(entries[0].defs).toEqual([
      "InsightChangedAggregateType",
      "InsightChangedEnvelopeVersion",
      "InsightChangedEvent",
      "InsightChangedEventType",
      "InsightLiveState",
      "InsightSeverity",
      "InsightState",
      "InsightStatus",
      "InsightTombstone",
      "InsightType",
    ]);
  });

  it("the manifest carries the snapshot query as a version-1 internal query", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "analytics.getInsightSnapshot");
    expect(entry).toMatchObject({ kind: "query", version: 1, schemaId: QUERY_ID });
    expect(entry?.defs).toEqual(["GetInsightSnapshotFailureCode", "GetInsightSnapshotRequest", "GetInsightSnapshotResponse"]);
    expect(String(entry?.transport)).toMatch(/^GET \/v1\/internal\/insights\/snapshot\?userId=&cursor=&limit=/);
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of ["InsightChangedEvent", "InsightState", "InsightLiveState", "InsightTombstone", "GetInsightSnapshotRequest", "GetInsightSnapshotResponse"]) {
      expect(ts, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(ts).toContain("export type InsightChangedEventType = 'insight.changed';");
    expect(ts).toContain("export type InsightChangedAggregateType = 'learner_insights';");
    expect(ts).toContain("export type GetInsightSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';");
    expect(ts).toContain("export type InsightSeverity = 'bilgi' | 'uyari' | 'kritik';");
    expect(ts).toContain("export type InsightStatus = 'aktif' | 'okundu' | 'cozuldu' | 'arsiv';");
    expect(ts).toContain("export type InsightState1 = InsightLiveState | InsightTombstone;");
    expect(ts).toMatch(/export interface InsightLiveState \{/);
    expect(ts).toMatch(/export interface InsightTombstone \{/);
    expect(ts).toContain("insights: InsightLiveState[];");

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    for (const cls of ["InsightState", "InsightLiveState", "InsightTombstone", "GetInsightSnapshotResponse"]) {
      expect(kt, cls).toMatch(new RegExp(`data class ${cls}\\(`));
    }
    for (const e of ["InsightType", "InsightSeverity", "InsightStatus"]) expect(kt, e).toMatch(new RegExp(`enum class ${e}\\(`));

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type InsightState struct/);
    expect(go).toMatch(/type InsightLiveState struct/);
    expect(go).toMatch(/type InsightTombstone struct/);
    expect(go).toMatch(/type GetInsightSnapshotResponse struct/);
    expect(go).toContain('= "devir_tikanmasi"');

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const cls of [
      "InsightChangedEvent",
      "InsightState",
      "InsightLiveState",
      "InsightTombstone",
      "InsightType",
      "InsightSeverity",
      "InsightStatus",
      "GetInsightSnapshotRequest",
      "GetInsightSnapshotResponse",
      "GetInsightSnapshotFailureCode",
    ]) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`(class|enum) ${cls}\\b`));
    }
  });

  it("the runtime surface is reachable through the @kpss/contracts barrel", () => {
    expect(contracts.INSIGHT_CHANGED_EVENT_TYPE).toBe("insight.changed");
    expect(contracts.validateInsightChangedEvent).toBe(validateInsightChangedEvent);
    expect(contracts.isInsightState).toBe(isInsightState);
    expect(contracts.isInsightLiveState).toBe(isInsightLiveState);
    expect(contracts.isInsightTombstone).toBe(isInsightTombstone);
    expect(contracts.isInsightSnapshotRequest).toBe(isInsightSnapshotRequest);
    expect(contracts.isInsightSnapshotResponse).toBe(isInsightSnapshotResponse);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N insights — insight.changed v1: the ACTUAL compiled schema validator", () => {
  it("accepts every golden live insight and every golden tombstone as the payload of an event", async () => {
    const v = await validators();
    expect(golden.contract).toMatch(/insight\.changed/);
    expect(golden.contractVersion).toBe(1);
    expect(golden.validInsights.length).toBeGreaterThanOrEqual(4);
    expect(golden.validTombstones.length).toBeGreaterThanOrEqual(2);
    for (const g of golden.validInsights) {
      expect(g.insight.deleted, g.name).toBe(false);
      expect(v.live(g.insight), g.name).toBe(true);
      expect(v.tombstone(g.insight), g.name).toBe(false);
      expect(v.state(g.insight), g.name).toBe(true);
      expect(v.event(validEvent({}, clone(g.insight))), g.name).toBe(true);
    }
    for (const g of golden.validTombstones) {
      expect(v.tombstone(g.tombstone), g.name).toBe(true);
      expect(v.live(g.tombstone), g.name).toBe(false);
      expect(v.state(g.tombstone), g.name).toBe(true);
      expect(v.event(validEvent({}, clone(g.tombstone))), g.name).toBe(true);
    }
  });

  it("the tombstone shape is expressed IN THE SCHEMA: the payload is oneOf a closed live state and a closed tombstone (exactly as assessment.exam.changed)", async () => {
    const v = await validators();
    const state = eventSchema.$defs.InsightState;
    expect(state.oneOf).toEqual([{ $ref: "#/$defs/InsightLiveState" }, { $ref: "#/$defs/InsightTombstone" }]);
    expect(state.required).toEqual(TOMBSTONE_FIELDS);
    expect(eventSchema.$defs.InsightLiveState.properties?.deleted).toMatchObject({ type: "boolean", const: false });
    expect(eventSchema.$defs.InsightTombstone.properties?.deleted).toMatchObject({ type: "boolean", const: true });
    expect(v.state(insight({ deleted: true }))).toBe(false);
    expect(v.state({ ...tombstone(), deleted: false })).toBe(false);
    expect(v.state(withoutKey(insight(), "deleted"))).toBe(false);
    for (const field of LIVE_ONLY_FIELDS) {
      expect(v.state(tombstone({ [field]: insight()[field] })), `tombstone + ${field}`).toBe(false);
    }
    for (const field of TOMBSTONE_FIELDS) expect(v.state(withoutKey(tombstone(), field)), `tombstone - ${field}`).toBe(false);
    for (const bad of ["true", 1, null]) expect(v.state(tombstone({ deleted: bad })), String(bad)).toBe(false);
    expect(eventSchema.description).toMatch(/TOMBSTONE \(`deleted: true` with only `userId`, `insightId` and `deleted`\)/);
    expect(eventSchema.description).not.toMatch(/There is NO tombstone/);
  });

  it("aggregateVersion is REQUIRED and an integer >= 1 (the learner insight stream sequence)", async () => {
    const v = await validators();
    expect(v.event(withoutKey(validEvent(), "aggregateVersion"))).toBe(false);
    for (const bad of [0, -1, 1.5, "1", null]) expect(v.event(validEvent({ aggregateVersion: bad })), String(bad)).toBe(false);
    for (const good of [1, 2, 41428, Number.MAX_SAFE_INTEGER]) expect(v.event(validEvent({ aggregateVersion: good })), String(good)).toBe(true);
  });

  it("aggregateId is a UUID; aggregateType is exactly learner_insights; aggregateId === payload.userId is NOT schema-expressible", async () => {
    const v = await validators();
    expect(v.event(validEvent({ aggregateId: "not-a-uuid" }))).toBe(false);
    expect(v.event(validEvent({ aggregateType: "learner_review_items" }))).toBe(false);
    expect(v.event(validEvent({ aggregateType: "insight" }))).toBe(false);
    expect(v.event(validEvent({ aggregateId: OTHER_USER }))).toBe(true);
    expect(validateInsightChangedEvent(validEvent({ aggregateId: OTHER_USER }))).toBe(true);
    expect(JSON.stringify(eventSchema)).toMatch(/It always equals `payload\.userId` \(a cross-field rule JSON Schema cannot express/);
  });

  it("the discriminants and the envelope major are exact (2.x is not v1)", async () => {
    const v = await validators();
    expect(v.event(validEvent({ type: "insight.created" }))).toBe(false);
    expect(v.event(validEvent({ type: "review.item.changed" }))).toBe(false);
    expect(v.event(validEvent({ version: "2.0.0" }))).toBe(false);
    expect(v.event(validEvent({ version: "1.7.3" }))).toBe(true);
    expect(eventSchema.$defs.InsightChangedEnvelopeVersion.pattern).toBe("^1\\.\\d+\\.\\d+$");
  });

  it("every field is REQUIRED (nullable keys too)", async () => {
    const v = await validators();
    for (const field of STATE_FIELDS) expect(v.event(validEvent({}, withoutKey(insight(), field))), `missing ${field}`).toBe(false);
  });

  it("REJECTS every golden rejected insight and every golden rejected payload state", async () => {
    const v = await validators();
    expect(golden.rejectedInsights.length).toBeGreaterThanOrEqual(20);
    expect(golden.rejectedStates.length).toBeGreaterThanOrEqual(10);
    for (const [name, e] of rejectedInsights()) {
      expect(v.state(e), name).toBe(false);
      expect(v.event(validEvent({}, e)), name).toBe(false);
    }
    for (const r of golden.rejectedStates) {
      expect(v.state(r.state), r.name).toBe(false);
      expect(v.event(validEvent({}, clone(r.state))), r.name).toBe(false);
    }
  });

  it("additionalProperties: live state and tombstone are CLOSED — every forbidden Analytics column is rejected", async () => {
    const v = await validators();
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(v.state(insight({ [forbidden]: "x" })), forbidden).toBe(false);
      expect(v.state(tombstone({ [forbidden]: "x" })), `tombstone.${forbidden}`).toBe(false);
    }
    expect(v.state(insight({ anything: 1 }))).toBe(false);
    expect(v.tombstone(tombstone({ anything: 1 }))).toBe(false);
    expect(v.event(validEvent({ someFutureEnvelopeField: "x" }))).toBe(true);
  });

  it("enforces the display-text and key bounds exactly at the boundaries (Unicode code points)", async () => {
    const v = await validators();
    const cases: Array<[string, Json, boolean]> = [
      ["title 1 char", insight({ title: "T" }), true],
      ["title 200 chars", insight({ title: "t".repeat(200) }), true],
      ["title 201 chars", insight({ title: "t".repeat(201) }), false],
      ["title 200 astral code points", insight({ title: "\u{1F600}".repeat(200) }), true],
      ["title 201 astral code points", insight({ title: "\u{1F600}".repeat(201) }), false],
      ["title 200 Turkish chars", insight({ title: "ı".repeat(200) }), true],
      ["title empty", insight({ title: "" }), false],
      ["title whitespace only", insight({ title: " " }), true],
      ["body 1 char", insight({ body: "b" }), true],
      ["body 2000 chars", insight({ body: "b".repeat(2000) }), true],
      ["body 2001 chars", insight({ body: "b".repeat(2001) }), false],
      ["body 2000 astral code points", insight({ body: "\u{1F600}".repeat(2000) }), true],
      ["body 2001 astral code points", insight({ body: "\u{1F600}".repeat(2001) }), false],
      ["body with newlines", insight({ body: "satır 1\nsatır 2" }), true],
      ["body empty", insight({ body: "" }), false],
      ["subjectId null", insight({ subjectId: null }), true],
      ["subjectId empty", insight({ subjectId: "" }), true],
      ["subjectId 128 chars", insight({ subjectId: "s".repeat(128) }), true],
      ["subjectId 129 chars", insight({ subjectId: "s".repeat(129) }), false],
      ["topicId 128 astral code points", insight({ topicId: "\u{1F600}".repeat(128) }), true],
      ["topicId 129 astral code points", insight({ topicId: "\u{1F600}".repeat(129) }), false],
      ["createdAt no fraction", insight({ createdAt: "2026-11-08T17:42:05Z" }), true],
      ["createdAt 6 fraction digits", insight({ createdAt: "2026-11-08T17:42:05.123456Z" }), true],
      ["createdAt 7 fraction digits", insight({ createdAt: "2026-11-08T17:42:05.1234567Z" }), false],
      ["createdAt offset", insight({ createdAt: "2026-11-08T17:42:05+00:00" }), false],
      ["createdAt leap second", insight({ createdAt: "2026-12-31T23:59:60Z" }), false],
      ["createdAt Feb 29 2026", insight({ createdAt: "2026-02-29T10:00:00Z" }), false],
      ["createdAt Feb 29 2028", insight({ createdAt: "2028-02-29T10:00:00Z" }), true],
    ];
    for (const [label, e, expected] of cases) expect(v.state(e), label).toBe(expected);
  });

  it("the enums are EXACTLY the owner's CHECK sets and equal the exported runtime constants", async () => {
    const v = await validators();
    expect(eventSchema.$defs.InsightType.enum).toEqual(TYPES);
    expect(eventSchema.$defs.InsightSeverity.enum).toEqual(SEVERITIES);
    expect(eventSchema.$defs.InsightStatus.enum).toEqual(STATUSES);
    expect([...INSIGHT_TYPES]).toEqual(TYPES);
    expect([...INSIGHT_SEVERITIES]).toEqual(SEVERITIES);
    expect([...INSIGHT_STATUSES]).toEqual(STATUSES);
    for (const type of TYPES) expect(v.state(insight({ type })), type).toBe(true);
    for (const severity of SEVERITIES) expect(v.state(insight({ severity })), severity).toBe(true);
    for (const status of STATUSES) expect(v.state(insight({ status })), status).toBe(true);
  });

  it("the field sets are EXACTLY the declared live state / tombstone, closed, with the spec bounds", () => {
    const state = eventSchema.$defs.InsightLiveState;
    expect(Object.keys(state.properties ?? {})).toEqual(STATE_FIELDS);
    expect(state.required).toEqual(STATE_FIELDS);
    expect(state.additionalProperties).toBe(false);
    expect([...INSIGHT_LIVE_STATE_FIELDS]).toEqual(STATE_FIELDS);
    const tomb = eventSchema.$defs.InsightTombstone;
    expect(Object.keys(tomb.properties ?? {})).toEqual(TOMBSTONE_FIELDS);
    expect(tomb.required).toEqual(TOMBSTONE_FIELDS);
    expect(tomb.additionalProperties).toBe(false);
    expect([...INSIGHT_TOMBSTONE_FIELDS]).toEqual(TOMBSTONE_FIELDS);
    // the flat union record lists both shapes (live-only fields optional), closed through its oneOf branches
    expect(Object.keys(eventSchema.$defs.InsightState.properties ?? {})).toEqual(STATE_FIELDS);
    expect(eventSchema.$defs.InsightState.additionalProperties).toBeUndefined();
    for (const forbidden of FORBIDDEN_FIELDS) expect(Object.keys(state.properties ?? {}), forbidden).not.toContain(forbidden);
    expect(state.properties?.title).toMatchObject({ type: "string", minLength: 1, maxLength: 200 });
    expect(state.properties?.body).toMatchObject({ type: "string", minLength: 1, maxLength: 2000 });
    expect(state.properties?.subjectId).toMatchObject({ type: ["string", "null"], maxLength: 128 });
    expect(state.properties?.topicId).toMatchObject({ type: ["string", "null"], maxLength: 128 });
    expect(state.properties?.createdAt).toMatchObject({ type: "string", format: "date-time" });
    expect([INSIGHT_TITLE_MIN_LENGTH, INSIGHT_TITLE_MAX_LENGTH]).toEqual([1, 200]);
    expect([INSIGHT_BODY_MIN_LENGTH, INSIGHT_BODY_MAX_LENGTH]).toEqual([1, 2000]);
    expect(INSIGHT_KEY_MAX_LENGTH).toBe(128);
    // the degradation rules (lesson a) are part of the contract text
    expect(state.properties?.title?.description).toMatch(/truncated to its first 200 on the wire and an empty one is replaced by a placeholder/);
    expect(state.properties?.body?.description).toMatch(/truncated to its first 2000 on the wire and an empty one is replaced by a placeholder/);
    expect(state.properties?.subjectId?.description).toMatch(/longer than 128 code points is carried as `null`/);
    expect(state.properties?.topicId?.description).toMatch(/longer than 128 code points is carried as `null`/);
  });

  it("the contract states it does NOT use the R9 gap exception (a missing sequence is a GAP)", () => {
    const description = eventSchema.description;
    expect(description).toMatch(/does NOT use the §R9 self-contained-replacement exception/);
    expect(description).toMatch(/N\+2/);
    expect(description).toMatch(/MUST treat N\+1 as MISSING \(a GAP\)/);
    expect(description).toMatch(/analytics\.getInsightSnapshot/);
  });

  it("a worst-case event (bounded texts in 4-byte code points / JSON-escaped control characters) fits the shared 262144-byte envelope cap", async () => {
    const v = await validators();
    for (const [title, body] of [
      ["\u{1F600}".repeat(200), "\u{1F600}".repeat(2000)],
      ["\u0001".repeat(200), "\u0000".repeat(2000)],
    ]) {
      const worst = insight({ title, body, subjectId: "\u0002".repeat(128), topicId: "\u{1F600}".repeat(128), createdAt: "2026-11-08T17:42:05.123456Z" });
      const event = validEvent({ traceparent: `00-${"a".repeat(32)}-${"b".repeat(16)}-01` }, worst);
      expect(v.event(event)).toBe(true);
      expect(validateInsightChangedEvent(event)).toBe(true);
      const bytes = Buffer.byteLength(JSON.stringify(event), "utf8");
      expect(bytes).toBeGreaterThan(8_000);
      expect(bytes).toBeLessThan(SHARED_ENVELOPE_CAP_BYTES / 10);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N insights — the hand-written predicates agree with the RESOLVED schemas (parity lock)", () => {
  function eventFixtures(): Json[] {
    const fixtures: Json[] = [
      ...golden.validInsights.map((g) => validEvent({}, clone(g.insight))),
      ...golden.validTombstones.map((g) => validEvent({}, clone(g.tombstone))),
      ...rejectedInsights().map(([, e]) => validEvent({}, e)),
      ...golden.rejectedStates.map((r) => validEvent({}, clone(r.state))),
      validEvent({ aggregateVersion: 7 }),
      withoutKey(validEvent(), "aggregateVersion"),
      validEvent({ aggregateVersion: 0 }),
      validEvent({ aggregateVersion: 2.5 }),
      validEvent({ aggregateType: "learner_review_items" }),
      validEvent({ aggregateId: "nope" }),
      validEvent({ aggregateId: OTHER_USER }),
      validEvent({ type: "review.item.changed" }),
      validEvent({ version: "2.0.0" }),
      validEvent({ version: "1.2.3" }),
      validEvent({ someFutureEnvelopeField: true }),
      validEvent({ payload: null }),
      validEvent({ payload: [] }),
      validEvent({ payload: "insight" }),
      validEvent({}, insight({ title: "\u{1F600}".repeat(200) })),
      validEvent({}, insight({ title: "\u{1F600}".repeat(201) })),
      validEvent({}, insight({ title: "t".repeat(200) })),
      validEvent({}, insight({ title: "t".repeat(201) })),
      validEvent({}, insight({ body: "\u{1F600}".repeat(2000) })),
      validEvent({}, insight({ body: "\u{1F600}".repeat(2001) })),
      validEvent({}, insight({ body: "ç".repeat(2000) })),
      validEvent({}, insight({ body: "ç".repeat(2001) })),
      validEvent({}, insight({ subjectId: "" })),
      validEvent({}, insight({ subjectId: "s".repeat(128) })),
      validEvent({}, insight({ subjectId: "s".repeat(129) })),
      validEvent({}, insight({ topicId: "\u{1F600}".repeat(128) })),
      validEvent({}, insight({ topicId: "\u{1F600}".repeat(129) })),
      validEvent({}, insight({ createdAt: "2026-11-08T17:42:05.123456Z" })),
      validEvent({}, insight({ createdAt: "2026-04-31T10:00:00Z" })),
      validEvent({}, insight({ createdAt: "2026-11-08T17:60:05Z" })),
      validEvent({}, tombstone({ deleted: false })),
      validEvent({}, tombstone({ status: "arsiv" })),
      validEvent({}, tombstone({ insightId: "nope" })),
      validEvent({}, insight({ deleted: true })),
      validEvent({}, withoutKey(insight(), "deleted")),
    ];
    for (const type of TYPES) fixtures.push(validEvent({}, insight({ type })));
    for (const severity of SEVERITIES) fixtures.push(validEvent({}, insight({ severity })));
    for (const status of STATUSES) fixtures.push(validEvent({}, insight({ status })));
    for (const field of STATE_FIELDS) fixtures.push(validEvent({}, withoutKey(insight(), field)));
    for (const field of TOMBSTONE_FIELDS) fixtures.push(validEvent({}, withoutKey(tombstone(), field)));
    for (const field of LIVE_ONLY_FIELDS) fixtures.push(validEvent({}, tombstone({ [field]: insight()[field] })));
    for (const forbidden of FORBIDDEN_FIELDS) {
      fixtures.push(validEvent({}, insight({ [forbidden]: "x" })));
      fixtures.push(validEvent({}, tombstone({ [forbidden]: "x" })));
    }
    return fixtures;
  }

  it("validateInsightChangedEvent agrees with the Ajv validator for every fixture", async () => {
    const v = await validators();
    const fixtures = eventFixtures();
    expect(fixtures.length).toBeGreaterThanOrEqual(100);
    let accepted = 0;
    for (const f of fixtures) {
      const expected = Boolean(v.event(f));
      if (expected) accepted += 1;
      expect(validateInsightChangedEvent(f), JSON.stringify(f).slice(0, 300)).toBe(expected);
    }
    expect(accepted).toBeGreaterThanOrEqual(27);
    expect(fixtures.length - accepted).toBeGreaterThanOrEqual(80);
    const base = validEvent();
    expect(validateInsightChangedEvent({ ...base, causationId: base.eventId })).toBe(false);
    expect(validateInsightChangedEvent(base)).toBe(true);
  });

  it("isInsightState / isInsightLiveState / isInsightTombstone agree with the Ajv validators", async () => {
    const v = await validators();
    const states: unknown[] = [
      ...golden.validInsights.map((g) => g.insight),
      ...golden.validTombstones.map((g) => g.tombstone),
      ...rejectedInsights().map(([, e]) => e),
      ...golden.rejectedStates.map((r) => r.state),
      null,
      [],
      "insight",
      true,
    ];
    for (const s of states) {
      const label = JSON.stringify(s)?.slice(0, 200);
      expect(isInsightState(s), label).toBe(Boolean(v.state(s)));
      expect(isInsightLiveState(s), label).toBe(Boolean(v.live(s)));
      expect(isInsightTombstone(s), label).toBe(Boolean(v.tombstone(s)));
    }
  });

  it("isInsightUtcTimestamp agrees with the schema's createdAt (pattern + format date-time)", async () => {
    const v = await validators();
    const stamps = [
      "2026-11-08T17:42:05Z",
      "2026-11-08T17:42:05.1Z",
      "2026-11-08T17:42:05.123456Z",
      "2026-11-08T17:42:05.1234567Z",
      "2026-11-08T17:42:05.Z",
      "2026-11-08T17:42:05+00:00",
      "2026-11-08t17:42:05z",
      "2026-11-08T24:00:00Z",
      "2026-11-08T23:60:00Z",
      "2026-12-31T23:59:60Z",
      "2026-02-29T00:00:00Z",
      "2028-02-29T00:00:00Z",
      "1900-02-29T00:00:00Z",
      "2026-13-01T00:00:00Z",
      "2026-00-10T00:00:00Z",
      "0001-01-01T00:00:00Z",
      "2026-11-08",
      "",
    ];
    for (const createdAt of stamps) {
      expect(isInsightUtcTimestamp(createdAt), createdAt).toBe(Boolean(v.state(insight({ createdAt }))));
    }
    expect(isInsightUtcTimestamp(1)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N insights — analytics.getInsightSnapshot v1: the ACTUAL compiled schema validators", () => {
  const USER = "00000000-0000-4000-8000-0000000e0001";
  const response = (o: Json = {}): Json => ({ userId: USER, streamSequence: 0, insights: [insight()], nextCursor: null, ...o });

  it("the request: userId is a REQUIRED strict UUID; cursor (1–512) and limit (1–100) are optional", async () => {
    const v = await validators();
    for (const r of golden.validSnapshotRequests) expect(v.request(r), JSON.stringify(r)).toBe(true);
    for (const r of golden.rejectedSnapshotRequests) expect(v.request(r), JSON.stringify(r)).toBe(false);
    expect(v.request({ userId: USER, cursor: "a".repeat(512) })).toBe(true);
    expect(v.request({ userId: USER, cursor: "a".repeat(513) })).toBe(false);
    const limit = querySchema.$defs.GetInsightSnapshotRequest.properties?.limit;
    expect(limit?.minimum).toBe(1);
    expect(limit?.maximum).toBe(100);
    expect([INSIGHT_SNAPSHOT_MIN_LIMIT, INSIGHT_SNAPSHOT_MAX_LIMIT]).toEqual([1, 100]);
    expect(isInsightSnapshotLimit(1)).toBe(true);
    expect(isInsightSnapshotLimit(100)).toBe(true);
    expect(isInsightSnapshotLimit(0)).toBe(false);
    expect(isInsightSnapshotLimit(101)).toBe(false);
  });

  it("the response: userId, streamSequence (>= 0), insights (<= 100, any status) and a nullable nextCursor are all required", async () => {
    const v = await validators();
    expect(v.response(response())).toBe(true);
    expect(v.response(response({ streamSequence: 41428, nextCursor: "opaque" }))).toBe(true);
    expect(v.response(response({ insights: [] }))).toBe(true);
    expect(v.response(response({ insights: golden.validInsights.map((g) => g.insight) }))).toBe(true);
    expect(v.response(response({ insights: STATUSES.map((status) => insight({ status })) }))).toBe(true);
    expect(v.response(response({ insights: Array.from({ length: 100 }, () => insight()) }))).toBe(true);
    expect(v.response(response({ insights: Array.from({ length: 101 }, () => insight()) }))).toBe(false);
    for (const r of golden.rejectedSnapshotResponses) expect(v.response(r), JSON.stringify(r)).toBe(false);
    for (const field of ["userId", "streamSequence", "insights", "nextCursor"]) {
      expect(v.response(withoutKey(response(), field)), `missing ${field}`).toBe(false);
    }
    expect(v.response(response({ insights: [insight({ ruleKey: "x" })] }))).toBe(false);
    // a snapshot carries LIVE insights only — a removed insight is absent, never a tombstone
    expect(v.response(response({ insights: [tombstone()] }))).toBe(false);
    expect(v.response(response({ insights: [insight(), tombstone()] }))).toBe(false);
    expect(v.response(response({ someFutureField: 1 }))).toBe(true);
  });

  it("a snapshot insight IS the live event payload type (one shared InsightLiveState def)", () => {
    const insights = querySchema.$defs.GetInsightSnapshotResponse.properties?.insights;
    expect(insights?.items?.$ref).toBe(`${EVENT_ID}#/$defs/InsightLiveState`);
    expect(insights?.maxItems).toBe(INSIGHT_SNAPSHOT_MAX_LIMIT);
  });

  it("SNAPSHOT_STALE and INVALID_CURSOR are typed query outcomes — and the neutral contract bakes in NO HTTP status", async () => {
    const v = await validators();
    expect(querySchema.$defs.GetInsightSnapshotFailureCode.enum).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
    expect([...INSIGHT_SNAPSHOT_FAILURE_CODES]).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
    expect(v.failure("SNAPSHOT_STALE")).toBe(true);
    expect(v.failure("INVALID_CURSOR")).toBe(true);
    expect(v.failure("NOT_FOUND")).toBe(false);
    const text = JSON.stringify(querySchema);
    expect(text).not.toMatch(/\b(40[0-9]|50[0-9])\b/);
    expect(text).not.toMatch(/HTTP\s+status\s+\d/i);
  });

  it("the request/response predicates agree with the Ajv validators", async () => {
    const v = await validators();
    const requests: unknown[] = [
      ...golden.validSnapshotRequests,
      ...golden.rejectedSnapshotRequests,
      { userId: USER, cursor: "a".repeat(513) },
      { userId: USER, cursor: "\u{1F600}".repeat(512) },
      { userId: USER, extra: true },
      null,
      [],
    ];
    for (const r of requests) expect(isInsightSnapshotRequest(r), JSON.stringify(r)).toBe(Boolean(v.request(r)));
    const responses: unknown[] = [
      response(),
      response({ insights: [] }),
      response({ nextCursor: "opaque" }),
      response({ insights: golden.validInsights.map((g) => g.insight) }),
      response({ insights: Array.from({ length: 101 }, () => insight()) }),
      response({ insights: [insight({ updatedAt: "x" })] }),
      response({ insights: [tombstone()] }),
      response({ insights: [insight(), tombstone()] }),
      response({ insights: "x" }),
      response({ nextCursor: undefined }),
      response({ userId: "x" }),
      response({ someFutureField: 1 }),
      ...golden.rejectedSnapshotResponses,
      null,
    ];
    for (const r of responses) expect(isInsightSnapshotResponse(r), JSON.stringify(r).slice(0, 200)).toBe(Boolean(v.response(r)));
  });

  it("the query is INTERNAL / system-caller only and bound to the internal route (never a browser or BFF route)", () => {
    const transport = String(querySchema["x-contract"].transport);
    expect(transport).toMatch(/^GET \/v1\/internal\/insights\/snapshot\?userId=&cursor=&limit=/);
    expect(transport).toMatch(/internal service-authenticated callers only/);
    expect(transport).toMatch(/caller `read-api` registered in ANALYTICS_SERVICE_AUTH_CALLERS_JSON/);
    expect(transport).toMatch(/never a browser, BFF or end-user route/);
    const description = querySchema.description;
    expect(description).toMatch(/INTERNAL \/ system-caller only/);
    expect(description).toMatch(/SNAPSHOT_STALE/);
    expect(description).toMatch(/W = 0/);
    expect(description).toMatch(/REPEATABLE READ/);
    expect(description).toMatch(/EVERY insight of the learner, whatever its status/);
    expect(description).toMatch(/`createdAt` descending, then `insightId` ascending/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N insights — scope fences", () => {
  it("neither schema declares a preparation id, a rule / dedupe key or an updated-at timestamp", () => {
    for (const doc of [eventSchema, querySchema]) {
      const names = Object.values(doc.$defs).flatMap((d) => [...Object.keys(d.properties ?? {}), ...(d.required ?? [])]);
      for (const forbidden of FORBIDDEN_FIELDS) expect(names, forbidden).not.toContain(forbidden);
      expect(names.some((n) => /prepar/i.test(n))).toBe(false);
    }
  });

  it("the golden vectors use only synthetic identifiers", async () => {
    const raw = await readFile(GOLDEN, "utf8");
    const uuids = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [];
    expect(uuids.length).toBeGreaterThan(5);
    for (const u of uuids) expect(u.startsWith("00000000-0000-4000-8000-0000000"), u).toBe(true);
  });
});
