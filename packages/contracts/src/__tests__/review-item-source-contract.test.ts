/**
 * @fileoverview W4-N — the Progress review-item PROJECTION SOURCE CONTRACT
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1; PLATFORM_ARCHITECTURE §C9/§C10/§R8–§R10):
 *
 *   - `review.item.changed` v1            — the ordered, state-after projection-source event (one per changed SR item;
 *                                           a tombstone when the item disappears);
 *   - `progress.getReviewItemSnapshot` v1 — the paginated user-scoped source snapshot (live items only).
 *
 * Contract-level proofs only: registration, generation, the ACTUAL Ajv-compiled schema validators, the golden
 * language-neutral vectors, the hand-written runtime predicates parity-locked to those validators, the closed live /
 * tombstone field sets, limits and enums. The Progress runtime behaviour (sequence allocation, write paths, cascade
 * tombstones, snapshot, relay fence) is proven in services/progress-api; the read-api consumer in services/read-api.
 *
 * Every expected value below is written by hand from the spec (§1: the owner's column widths) — never derived from a
 * production mapper.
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
  REVIEW_ITEM_CHANGED_AGGREGATE_TYPE,
  REVIEW_ITEM_CHANGED_EVENT_TYPE,
  REVIEW_ITEM_CHANGED_PRODUCER,
  REVIEW_ITEM_CHANGED_V1_CONTRACT_MAJOR,
  REVIEW_ITEM_CHANGED_V1_EVENT_VERSION,
  REVIEW_ITEM_KNOWN_REF_TYPES,
  REVIEW_ITEM_KNOWN_STATUSES,
  REVIEW_ITEM_LAPSE_COUNT_MAX,
  REVIEW_ITEM_LAPSE_COUNT_MIN,
  REVIEW_ITEM_LIVE_STATE_FIELDS,
  REVIEW_ITEM_SNAPSHOT_FAILURE_CODES,
  REVIEW_ITEM_SNAPSHOT_MAX_LIMIT,
  REVIEW_ITEM_SNAPSHOT_MIN_LIMIT,
  REVIEW_ITEM_STEPS,
  REVIEW_ITEM_TEXT_MAX_LENGTH,
  REVIEW_ITEM_TEXT_MIN_LENGTH,
  REVIEW_ITEM_TOMBSTONE_FIELDS,
  REVIEW_ITEM_TOPIC_ID_MAX_LENGTH,
  isReviewItemIsoDate,
  isReviewItemLiveState,
  isReviewItemSnapshotLimit,
  isReviewItemSnapshotRequest,
  isReviewItemSnapshotResponse,
  isReviewItemState,
  isReviewItemStep,
  isReviewItemTombstone,
  validateReviewItemChangedEvent,
} from "../review-item-changed-events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const EVENT = "events/review-item-changed.v1.json";
const EVENT_ID = "https://contracts.kpss-os.dev/schema/events/review-item-changed.v1.json";
const QUERY = "queries/progress.get-review-item-snapshot.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/progress.get-review-item-snapshot.v1.json";
const SR_ITEM_ID = "https://contracts.kpss-os.dev/schema/shared/sr-item.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/progress.review-item-changed.v1.golden.json");

const EVENT_UUID = "00000000-0000-4000-8000-0000000d9001";
const OTHER_USER = "00000000-0000-4000-8000-0000000d0009";
/** Progress's own outbox envelope cap (spec §1: "Progress's own outbox cap (8 KiB) is ample"). */
const PROGRESS_OUTBOX_CAP_BYTES = 8 * 1024;

/** The declared projection-state field sets (spec §1), written by hand. */
const LIVE_FIELDS = [
  "userId",
  "reviewItemId",
  "deleted",
  "refType",
  "topicId",
  "wrongAnswerId",
  "currentStep",
  "nextReviewDate",
  "status",
  "lapseCount",
];
const TOMBSTONE_FIELDS = ["userId", "reviewItemId", "deleted"];
/** Progress columns / derived data that must NEVER appear on the wire. */
const FORBIDDEN_FIELDS = [
  "id",
  "user_id",
  "ref_type",
  "topic_id",
  "wrong_answer_id",
  "current_step",
  "next_review_date",
  "lapse_count",
  "createdAt",
  "created_at",
  "updatedAt",
  "updated_at",
  "reviews",
  "srReviews",
  "lastReviewedAt",
  "result",
  "stepBefore",
  "stepAfter",
  "questionText",
  "subjectId",
  "preparationId",
  "preparation_id",
];

type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  enum?: Array<string | number>;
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
  validItems: Array<{ name: string; item: Json }>;
  validTombstones: Array<{ name: string; tombstone: Json }>;
  rejectedItems: Array<{ name: string; mutation: Json }>;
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

/** A fresh copy of golden item #0 with optional overrides. */
function item(overrides: Json = {}): Json {
  return { ...clone(golden.validItems[0].item), ...overrides };
}

function tombstone(overrides: Json = {}): Json {
  return { ...clone(golden.validTombstones[0].tombstone), ...overrides };
}

function withoutKey(o: Json, key: string): Json {
  const c = clone(o);
  delete c[key];
  return c;
}

/** A VALID review.item.changed v1 event, built by the real strict enriched factory. */
function validEvent(overrides: Json = {}, payload: Json = item()): Json {
  const envelope = createEnrichedEventEnvelope({
    eventId: EVENT_UUID,
    type: REVIEW_ITEM_CHANGED_EVENT_TYPE,
    version: REVIEW_ITEM_CHANGED_V1_EVENT_VERSION,
    occurredAt: "2026-11-11T09:00:00.000Z",
    traceId: "corr-w4n-review-1",
    producer: REVIEW_ITEM_CHANGED_PRODUCER,
    payload,
    aggregateType: REVIEW_ITEM_CHANGED_AGGREGATE_TYPE,
    aggregateId: String(payload.userId),
    aggregateVersion: 1,
    correlationId: "corr-w4n-review-1",
    causationId: null,
  });
  return { ...(envelope as unknown as Json), ...overrides };
}

async function validators() {
  const { def } = await resolveGraph();
  return {
    event: def(EVENT, "ReviewItemChangedEvent"),
    state: def(EVENT, "ReviewItemState"),
    live: def(EVENT, "ReviewItemLiveState"),
    tombstone: def(EVENT, "ReviewItemTombstone"),
    request: def(QUERY, "GetReviewItemSnapshotRequest"),
    response: def(QUERY, "GetReviewItemSnapshotResponse"),
    failure: def(QUERY, "GetReviewItemSnapshotFailureCode"),
  };
}

function rejectedItems(): Array<[string, Json]> {
  return golden.rejectedItems.map((r) => [r.name, item(r.mutation)]);
}

function validStates(): Json[] {
  return [...golden.validItems.map((g) => clone(g.item)), ...golden.validTombstones.map((g) => clone(g.tombstone))];
}

// ---------------------------------------------------------------------------------------------------------
describe("W4-N review items — both contracts exist, are indexed, registered in codegen, versioned and generated", () => {
  it("both schemas are registered, reachable from index.json, covered by the registry and in MODULE_ORDER", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(EVENT_ID)).toBe(true);
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
    expect(MODULE_ORDER).toContain(EVENT);
    expect(MODULE_ORDER).toContain(QUERY);
    expect(MODULE_ORDER.indexOf(EVENT)).toBeGreaterThan(MODULE_ORDER.indexOf("shared/sr-item.v1.json"));
    expect(MODULE_ORDER.indexOf(EVENT)).toBeLessThan(MODULE_ORDER.indexOf("commands/progress.submit-sr-review.v1.json"));
    expect(MODULE_ORDER.indexOf(QUERY)).toBeGreaterThan(MODULE_ORDER.indexOf("queries/progress.get-due-reviews-summary.v1.json"));
    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    for (const [key, id, def] of [
      ["reviewItemChangedEvent", EVENT_ID, "ReviewItemChangedEvent"],
      ["getReviewItemSnapshotRequest", QUERY_ID, "GetReviewItemSnapshotRequest"],
      ["getReviewItemSnapshotResponse", QUERY_ID, "GetReviewItemSnapshotResponse"],
      ["getReviewItemSnapshotFailureCode", QUERY_ID, "GetReviewItemSnapshotFailureCode"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${id}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("review.item.changed is a v1 event on the ordered learner_review_items aggregate, produced by kpss-progress-api", () => {
    const x = eventSchema["x-contract"];
    expect(x).toMatchObject({
      kind: "event",
      name: "review.item.changed",
      version: 1,
      eventType: "review.item.changed",
      aggregateType: "learner_review_items",
      producer: "kpss-progress-api",
      compatibility: "tolerant-reader",
      envelopeMajor: 1,
    });
    expect(String(x.source)).toMatch(/services\/progress-api\/src\/events\/materialize-review-item-changed\.ts/);
    expect(String(x.source)).toMatch(/services\/progress-api\/src\/events\/review-item-stream\.ts/);
    for (const site of ["createSrItem", "setTopicCompleted", "createWrongAnswer", "recordReview", "deleteWrongAnswer", "importBackup"]) {
      expect(String(x.source), site).toContain(site);
    }
    expect(String(x.source)).toMatch(/ON DELETE CASCADE/);
    expect(REVIEW_ITEM_CHANGED_EVENT_TYPE).toBe("review.item.changed");
    expect(REVIEW_ITEM_CHANGED_AGGREGATE_TYPE).toBe("learner_review_items");
    expect(REVIEW_ITEM_CHANGED_PRODUCER).toBe("kpss-progress-api");
    expect(REVIEW_ITEM_CHANGED_V1_CONTRACT_MAJOR).toBe(1);
    expect(REVIEW_ITEM_CHANGED_V1_EVENT_VERSION).toBe("1.0.0");

    const entries = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name === "review.item.changed");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "event", version: 1, eventType: "review.item.changed", envelopeMajor: 1, schemaId: EVENT_ID });
    expect(entries[0].defs).toEqual([
      "ReviewItemChangedAggregateType",
      "ReviewItemChangedEnvelopeVersion",
      "ReviewItemChangedEvent",
      "ReviewItemChangedEventType",
      "ReviewItemLiveState",
      "ReviewItemState",
      "ReviewItemTombstone",
    ]);
  });

  it("the manifest carries the snapshot query as a version-1 internal query", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "progress.getReviewItemSnapshot");
    expect(entry).toMatchObject({ kind: "query", version: 1, schemaId: QUERY_ID });
    expect(entry?.defs).toEqual(["GetReviewItemSnapshotFailureCode", "GetReviewItemSnapshotRequest", "GetReviewItemSnapshotResponse"]);
    expect(String(entry?.transport)).toMatch(/^GET \/v1\/internal\/progress\/review-items\/snapshot\?userId=&cursor=&limit=/);
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of [
      "ReviewItemChangedEvent",
      "ReviewItemState",
      "ReviewItemLiveState",
      "ReviewItemTombstone",
      "GetReviewItemSnapshotRequest",
      "GetReviewItemSnapshotResponse",
    ]) {
      expect(ts, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(ts).toContain("export type ReviewItemChangedEventType = 'review.item.changed';");
    expect(ts).toContain("export type ReviewItemChangedAggregateType = 'learner_review_items';");
    expect(ts).toContain("export type GetReviewItemSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';");
    expect(ts).toContain("export type ReviewItemState1 = ReviewItemLiveState | ReviewItemTombstone;");
    // currentStep reuses the ONE shared SrStep type (no SrStep1 alias)
    expect(ts).toMatch(/currentStep: SrStep;/);
    expect(ts).not.toMatch(/\bSrStep1\b/);

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    for (const cls of ["ReviewItemState", "ReviewItemLiveState", "ReviewItemTombstone", "GetReviewItemSnapshotResponse"]) {
      expect(kt, cls).toMatch(new RegExp(`data class ${cls}\\(`));
    }

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type ReviewItemState struct/);
    expect(go).toMatch(/type ReviewItemLiveState struct/);
    expect(go).toMatch(/type ReviewItemTombstone struct/);
    expect(go).toMatch(/type GetReviewItemSnapshotResponse struct/);
    expect(go).toMatch(/NextReviewDate\s+\*string\s+`json:"nextReviewDate,omitempty"`/);

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const cls of [
      "ReviewItemChangedEvent",
      "ReviewItemState",
      "ReviewItemLiveState",
      "ReviewItemTombstone",
      "GetReviewItemSnapshotRequest",
      "GetReviewItemSnapshotResponse",
      "GetReviewItemSnapshotFailureCode",
    ]) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`(class|enum) ${cls}\\b`));
    }
  });

  it("the runtime surface is reachable through the @kpss/contracts barrel", () => {
    expect(contracts.REVIEW_ITEM_CHANGED_EVENT_TYPE).toBe("review.item.changed");
    expect(contracts.validateReviewItemChangedEvent).toBe(validateReviewItemChangedEvent);
    expect(contracts.isReviewItemState).toBe(isReviewItemState);
    expect(contracts.isReviewItemLiveState).toBe(isReviewItemLiveState);
    expect(contracts.isReviewItemTombstone).toBe(isReviewItemTombstone);
    expect(contracts.isReviewItemSnapshotRequest).toBe(isReviewItemSnapshotRequest);
    expect(contracts.isReviewItemSnapshotResponse).toBe(isReviewItemSnapshotResponse);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N review items — review.item.changed v1: the ACTUAL compiled schema validator", () => {
  it("accepts every golden live item and every golden tombstone as the payload of an event", async () => {
    const v = await validators();
    expect(golden.contract).toMatch(/review\.item\.changed/);
    expect(golden.contractVersion).toBe(1);
    expect(golden.validItems.length).toBeGreaterThanOrEqual(5);
    expect(golden.validTombstones.length).toBeGreaterThanOrEqual(2);
    for (const g of golden.validItems) {
      expect(v.live(g.item), g.name).toBe(true);
      expect(v.tombstone(g.item), g.name).toBe(false);
      expect(v.state(g.item), g.name).toBe(true);
      expect(v.event(validEvent({}, clone(g.item))), g.name).toBe(true);
    }
    for (const g of golden.validTombstones) {
      expect(v.tombstone(g.tombstone), g.name).toBe(true);
      expect(v.live(g.tombstone), g.name).toBe(false);
      expect(v.state(g.tombstone), g.name).toBe(true);
      expect(v.event(validEvent({}, clone(g.tombstone))), g.name).toBe(true);
    }
  });

  it("the tombstone shape is expressed IN THE SCHEMA: the payload is oneOf a closed live state and a closed tombstone", async () => {
    const v = await validators();
    const state = eventSchema.$defs.ReviewItemState;
    expect(state.oneOf).toEqual([{ $ref: "#/$defs/ReviewItemLiveState" }, { $ref: "#/$defs/ReviewItemTombstone" }]);
    expect(state.required).toEqual(["userId", "reviewItemId", "deleted"]);
    expect(eventSchema.$defs.ReviewItemLiveState.properties?.deleted).toMatchObject({ type: "boolean", const: false });
    expect(eventSchema.$defs.ReviewItemTombstone.properties?.deleted).toMatchObject({ type: "boolean", const: true });
    expect(v.state(item({ deleted: true }))).toBe(false);
    expect(v.state({ ...tombstone(), deleted: false })).toBe(false);
    for (const field of LIVE_FIELDS.filter((f) => !TOMBSTONE_FIELDS.includes(f))) {
      expect(v.state(tombstone({ [field]: item()[field] })), `tombstone + ${field}`).toBe(false);
    }
    for (const field of TOMBSTONE_FIELDS) expect(v.state(withoutKey(tombstone(), field)), `tombstone - ${field}`).toBe(false);
  });

  it("aggregateVersion is REQUIRED and an integer >= 1 (the learner review-item stream sequence)", async () => {
    const v = await validators();
    expect(v.event(withoutKey(validEvent(), "aggregateVersion"))).toBe(false);
    for (const bad of [0, -1, 1.5, "1", null]) expect(v.event(validEvent({ aggregateVersion: bad })), String(bad)).toBe(false);
    for (const good of [1, 2, 41428, Number.MAX_SAFE_INTEGER]) expect(v.event(validEvent({ aggregateVersion: good })), String(good)).toBe(true);
  });

  it("aggregateId is a UUID; aggregateType is exactly learner_review_items (NOT the study-session stream); aggregateId === payload.userId is NOT schema-expressible", async () => {
    const v = await validators();
    expect(v.event(validEvent({ aggregateId: "not-a-uuid" }))).toBe(false);
    expect(v.event(validEvent({ aggregateType: "learner_study_sessions" }))).toBe(false);
    expect(v.event(validEvent({ aggregateType: "sr_item" }))).toBe(false);
    expect(v.event(validEvent({ aggregateId: OTHER_USER }))).toBe(true);
    expect(validateReviewItemChangedEvent(validEvent({ aggregateId: OTHER_USER }))).toBe(true);
    expect(JSON.stringify(eventSchema)).toMatch(/It always equals `payload\.userId` \(a cross-field rule JSON Schema cannot express/);
  });

  it("the discriminants and the envelope major are exact (2.x is not v1)", async () => {
    const v = await validators();
    expect(v.event(validEvent({ type: "review.item.deleted" }))).toBe(false);
    expect(v.event(validEvent({ type: "study.session.changed" }))).toBe(false);
    expect(v.event(validEvent({ version: "2.0.0" }))).toBe(false);
    expect(v.event(validEvent({ version: "1.7.3" }))).toBe(true);
    expect(eventSchema.$defs.ReviewItemChangedEnvelopeVersion.pattern).toBe("^1\\.\\d+\\.\\d+$");
  });

  it("every live field is REQUIRED (nullable ones too)", async () => {
    const v = await validators();
    for (const field of LIVE_FIELDS) expect(v.event(validEvent({}, withoutKey(item(), field))), `missing ${field}`).toBe(false);
  });

  it("REJECTS every golden rejected item and every golden rejected payload state", async () => {
    const v = await validators();
    expect(golden.rejectedItems.length).toBeGreaterThanOrEqual(25);
    for (const [name, e] of rejectedItems()) {
      expect(v.state(e), name).toBe(false);
      expect(v.event(validEvent({}, e)), name).toBe(false);
    }
    for (const r of golden.rejectedStates) {
      expect(v.state(r.state), r.name).toBe(false);
      expect(v.event(validEvent({}, clone(r.state))), r.name).toBe(false);
    }
  });

  it("additionalProperties: live state and tombstone are CLOSED — every forbidden Progress column is rejected", async () => {
    const v = await validators();
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(v.state(item({ [forbidden]: "x" })), `item.${forbidden}`).toBe(false);
      expect(v.state(tombstone({ [forbidden]: "x" })), `tombstone.${forbidden}`).toBe(false);
    }
    expect(v.live(item({ anything: 1 }))).toBe(false);
    expect(v.tombstone(tombstone({ anything: 1 }))).toBe(false);
    // …while the ENVELOPE stays open (tolerant reader)
    expect(v.event(validEvent({ someFutureEnvelopeField: "x" }))).toBe(true);
  });

  it("enforces the owner-column limits exactly at the boundaries", async () => {
    const v = await validators();
    const cases: Array<[string, Json, boolean]> = [
      ["refType 1 char", item({ refType: "k" }), true],
      ["refType 24 chars", item({ refType: "r".repeat(24) }), true],
      ["refType 25 chars", item({ refType: "r".repeat(25) }), false],
      ["refType 24 astral code points", item({ refType: "\u{1F600}".repeat(24) }), true],
      ["refType 25 astral code points", item({ refType: "\u{1F600}".repeat(25) }), false],
      ["refType 24 Turkish chars", item({ refType: "ş".repeat(24) }), true],
      ["refType empty", item({ refType: "" }), false],
      ["refType unknown value", item({ refType: "deneme" }), true],
      ["status 24 chars", item({ status: "s".repeat(24) }), true],
      ["status 25 chars", item({ status: "s".repeat(25) }), false],
      ["status empty", item({ status: "" }), false],
      ["status unknown value", item({ status: "arsiv" }), true],
      ["topicId null", item({ topicId: null }), true],
      ["topicId empty", item({ topicId: "" }), true],
      ["topicId 128 chars", item({ topicId: "t".repeat(128) }), true],
      ["topicId 129 chars", item({ topicId: "t".repeat(129) }), false],
      ["topicId 128 astral code points", item({ topicId: "\u{1F600}".repeat(128) }), true],
      ["topicId 129 astral code points", item({ topicId: "\u{1F600}".repeat(129) }), false],
      ["wrongAnswerId null", item({ wrongAnswerId: null }), true],
      ["wrongAnswerId uuid", item({ wrongAnswerId: "00000000-0000-4000-8000-0000000d2009" }), true],
      ["wrongAnswerId upper-case uuid", item({ wrongAnswerId: "00000000-0000-4000-8000-0000000D2009" }), true],
      ["wrongAnswerId braces", item({ wrongAnswerId: "{00000000-0000-4000-8000-0000000d2009}" }), false],
      ["lapseCount 0", item({ lapseCount: 0 }), true],
      ["lapseCount 32767", item({ lapseCount: 32767 }), true],
      ["lapseCount -1", item({ lapseCount: -1 }), false],
      ["lapseCount 32768", item({ lapseCount: 32768 }), false],
      ["leap day 2028", item({ nextReviewDate: "2028-02-29" }), true],
      ["no leap day 2026", item({ nextReviewDate: "2026-02-29" }), false],
      ["year 0001", item({ nextReviewDate: "0001-01-01" }), true],
      ["year 9999", item({ nextReviewDate: "9999-12-31" }), true],
      ["five-digit year", item({ nextReviewDate: "10000-01-01" }), false],
      ["month 13", item({ nextReviewDate: "2026-13-01" }), false],
    ];
    for (const [label, e, expected] of cases) expect(v.state(e), label).toBe(expected);
  });

  it("currentStep IS the shared SrStep (1, 3, 7, 14, 30) and equals the exported runtime constant", async () => {
    const v = await validators();
    const live = eventSchema.$defs.ReviewItemLiveState;
    expect(live.properties?.currentStep).toEqual({ $ref: `${SR_ITEM_ID}#/$defs/SrStep` });
    expect(eventSchema.$defs.ReviewItemState.properties?.currentStep).toEqual({ $ref: `${SR_ITEM_ID}#/$defs/SrStep` });
    expect([...REVIEW_ITEM_STEPS]).toEqual([1, 3, 7, 14, 30]);
    for (const step of [1, 3, 7, 14, 30]) {
      expect(v.state(item({ currentStep: step })), String(step)).toBe(true);
      expect(isReviewItemStep(step), String(step)).toBe(true);
    }
    for (const bad of [0, 2, 4, 15, 31, 60, -1, 1.5, "7", null]) {
      expect(v.state(item({ currentStep: bad })), String(bad)).toBe(false);
      expect(isReviewItemStep(bad), String(bad)).toBe(false);
    }
  });

  it("refType and status are bounded owner strings, NOT closed enums (every stored value is representable — lesson a)", () => {
    const live = eventSchema.$defs.ReviewItemLiveState;
    expect(live.properties?.refType).toMatchObject({ type: "string", minLength: 1, maxLength: 24 });
    expect(live.properties?.status).toMatchObject({ type: "string", minLength: 1, maxLength: 24 });
    expect(live.properties?.refType?.enum).toBeUndefined();
    expect(live.properties?.status?.enum).toBeUndefined();
    expect([...REVIEW_ITEM_KNOWN_REF_TYPES]).toEqual(["konu", "yanlis"]);
    expect([...REVIEW_ITEM_KNOWN_STATUSES]).toEqual(["aktif", "kalici", "donduruldu"]);
    for (const refType of REVIEW_ITEM_KNOWN_REF_TYPES) expect(isReviewItemLiveState(item({ refType })), refType).toBe(true);
    for (const status of REVIEW_ITEM_KNOWN_STATUSES) expect(isReviewItemLiveState(item({ status })), status).toBe(true);
  });

  it("the field sets are EXACTLY the declared projection state, closed, with the owner-column limits", () => {
    const state = eventSchema.$defs.ReviewItemState;
    const live = eventSchema.$defs.ReviewItemLiveState;
    const tomb = eventSchema.$defs.ReviewItemTombstone;
    expect(Object.keys(live.properties ?? {})).toEqual(LIVE_FIELDS);
    expect(live.required).toEqual(LIVE_FIELDS);
    expect(live.additionalProperties).toBe(false);
    expect(Object.keys(tomb.properties ?? {})).toEqual(TOMBSTONE_FIELDS);
    expect(tomb.required).toEqual(TOMBSTONE_FIELDS);
    expect(tomb.additionalProperties).toBe(false);
    expect(Object.keys(state.properties ?? {})).toEqual(LIVE_FIELDS);
    expect(state.additionalProperties).toBeUndefined();
    for (const field of LIVE_FIELDS.filter((f) => f !== "deleted")) {
      const strip = (n: SchemaNode | undefined): Json => {
        const c = clone((n ?? {}) as Json);
        delete c.description;
        return c;
      };
      expect(strip(state.properties?.[field]), field).toEqual(strip(live.properties?.[field]));
    }
    expect([...REVIEW_ITEM_LIVE_STATE_FIELDS]).toEqual(LIVE_FIELDS);
    expect([...REVIEW_ITEM_TOMBSTONE_FIELDS]).toEqual(TOMBSTONE_FIELDS);
    for (const forbidden of FORBIDDEN_FIELDS) {
      for (const d of [state, live, tomb]) expect(Object.keys(d.properties ?? {}), forbidden).not.toContain(forbidden);
    }
    expect(live.properties?.topicId).toMatchObject({ type: ["string", "null"], maxLength: 128 });
    expect(live.properties?.topicId?.minLength).toBeUndefined();
    expect(live.properties?.wrongAnswerId).toMatchObject({ type: ["string", "null"], format: "uuid" });
    expect(live.properties?.lapseCount).toMatchObject({ type: "integer", minimum: 0, maximum: 32767 });
    expect([REVIEW_ITEM_TEXT_MIN_LENGTH, REVIEW_ITEM_TEXT_MAX_LENGTH]).toEqual([1, 24]);
    expect(REVIEW_ITEM_TOPIC_ID_MAX_LENGTH).toBe(128);
    expect([REVIEW_ITEM_LAPSE_COUNT_MIN, REVIEW_ITEM_LAPSE_COUNT_MAX]).toEqual([0, 32767]);
  });

  it("the contract states it does NOT use the R9 gap exception, and its own stream is separate from the study-session stream", () => {
    const description = eventSchema.description;
    expect(description).toMatch(/does NOT use the §R9 self-contained-replacement exception/);
    expect(description).toMatch(/N\+2/);
    expect(description).toMatch(/MUST treat N\+1 as MISSING \(a GAP\)/);
    expect(description).toMatch(/progress\.getReviewItemSnapshot/);
    expect(description).toMatch(/TOMBSTONE/);
    expect(description).toMatch(/ON DELETE CASCADE/);
    expect(description).toMatch(/review_item_stream\.last_sequence`, separate from the study-session stream/);
  });

  it("a worst-case event (every string at its bound in 4-byte code points, JSON-escaped control characters) fits Progress's 8 KiB outbox cap", async () => {
    const v = await validators();
    const worst = item({
      refType: "\u{1F600}".repeat(24),
      status: "\u0001".repeat(24),
      topicId: "\u0000".repeat(128),
      wrongAnswerId: "00000000-0000-4000-8000-0000000d2009",
      currentStep: 30,
      lapseCount: 32767,
    });
    const event = validEvent({ traceparent: `00-${"a".repeat(32)}-${"b".repeat(16)}-01` }, worst);
    expect(v.event(event)).toBe(true);
    expect(validateReviewItemChangedEvent(event)).toBe(true);
    const bytes = Buffer.byteLength(JSON.stringify(event), "utf8");
    expect(bytes).toBeGreaterThan(1_000);
    expect(bytes).toBeLessThan(PROGRESS_OUTBOX_CAP_BYTES / 2);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N review items — the hand-written predicates agree with the RESOLVED schemas (parity lock)", () => {
  function eventFixtures(): Json[] {
    const fixtures: Json[] = [
      ...validStates().map((s) => validEvent({}, s)),
      ...rejectedItems().map(([, e]) => validEvent({}, e)),
      ...golden.rejectedStates.map((r) => validEvent({}, clone(r.state))),
      validEvent({ aggregateVersion: 7 }),
      withoutKey(validEvent(), "aggregateVersion"),
      validEvent({ aggregateVersion: 0 }),
      validEvent({ aggregateVersion: 2.5 }),
      validEvent({ aggregateType: "learner_study_sessions" }),
      validEvent({ aggregateId: "nope" }),
      validEvent({ aggregateId: OTHER_USER }),
      validEvent({ type: "study.session.changed" }),
      validEvent({ version: "2.0.0" }),
      validEvent({ version: "1.2.3" }),
      validEvent({ someFutureEnvelopeField: true }),
      validEvent({ payload: null }),
      validEvent({ payload: [] }),
      validEvent({ payload: "deleted" }),
      validEvent({}, item({ refType: "\u{1F600}".repeat(24) })),
      validEvent({}, item({ refType: "\u{1F600}".repeat(25) })),
      validEvent({}, item({ status: "ğ".repeat(24) })),
      validEvent({}, item({ status: "ğ".repeat(25) })),
      validEvent({}, item({ topicId: "\u{1F600}".repeat(128) })),
      validEvent({}, item({ topicId: "\u{1F600}".repeat(129) })),
      validEvent({}, item({ topicId: "" })),
      validEvent({}, item({ wrongAnswerId: "00000000-0000-4000-8000-0000000D2009" })),
      validEvent({}, item({ wrongAnswerId: "00000000000040008000000000002009" })),
      validEvent({}, item({ nextReviewDate: "2026-04-31" })),
      validEvent({}, item({ nextReviewDate: "2028-02-29" })),
      validEvent({}, item({ nextReviewDate: "1900-02-29" })),
      validEvent({}, item({ nextReviewDate: "2000-02-29" })),
      validEvent({}, item({ currentStep: 14 })),
      validEvent({}, item({ currentStep: 13 })),
      validEvent({}, item({ lapseCount: 32767 })),
      validEvent({}, tombstone({ deleted: false })),
      validEvent({}, tombstone({ lapseCount: 1 })),
    ];
    for (const field of LIVE_FIELDS) fixtures.push(validEvent({}, withoutKey(item(), field)));
    for (const field of TOMBSTONE_FIELDS) fixtures.push(validEvent({}, withoutKey(tombstone(), field)));
    for (const forbidden of FORBIDDEN_FIELDS) {
      fixtures.push(validEvent({}, item({ [forbidden]: "x" })));
      fixtures.push(validEvent({}, tombstone({ [forbidden]: "x" })));
    }
    return fixtures;
  }

  it("validateReviewItemChangedEvent agrees with the Ajv validator for every fixture", async () => {
    const v = await validators();
    const fixtures = eventFixtures();
    expect(fixtures.length).toBeGreaterThan(120);
    let accepted = 0;
    for (const f of fixtures) {
      const expected = Boolean(v.event(f));
      if (expected) accepted += 1;
      expect(validateReviewItemChangedEvent(f), JSON.stringify(f).slice(0, 300)).toBe(expected);
    }
    expect(accepted).toBeGreaterThanOrEqual(20);
    expect(fixtures.length - accepted).toBeGreaterThan(80);
    const base = validEvent();
    expect(validateReviewItemChangedEvent({ ...base, causationId: base.eventId })).toBe(false);
    expect(validateReviewItemChangedEvent(base)).toBe(true);
  });

  it("isReviewItemState / LiveState / Tombstone agree with the Ajv validators", async () => {
    const v = await validators();
    const states: unknown[] = [
      ...validStates(),
      ...rejectedItems().map(([, e]) => e),
      ...golden.rejectedStates.map((r) => r.state),
      null,
      [],
      "item",
      true,
      item({ currentStep: [1] }),
    ];
    for (const s of states) {
      const label = JSON.stringify(s)?.slice(0, 200);
      expect(isReviewItemState(s), label).toBe(Boolean(v.state(s)));
      expect(isReviewItemLiveState(s), label).toBe(Boolean(v.live(s)));
      expect(isReviewItemTombstone(s), label).toBe(Boolean(v.tombstone(s)));
    }
  });

  it("isReviewItemIsoDate agrees with the schema's nextReviewDate (IsoDate pattern + format date)", async () => {
    const v = await validators();
    const dates = [
      "2026-11-12",
      "2028-02-29",
      "2026-02-29",
      "1900-02-29",
      "2000-02-29",
      "2026-04-31",
      "2026-00-10",
      "2026-13-01",
      "2026-11-00",
      "0000-01-01",
      "0001-01-01",
      "9999-12-31",
      "10000-01-01",
      "2026-1-1",
      "2026-11-12T00:00:00Z",
      "",
    ];
    for (const nextReviewDate of dates) {
      expect(isReviewItemIsoDate(nextReviewDate), nextReviewDate).toBe(Boolean(v.live(item({ nextReviewDate }))));
    }
    expect(isReviewItemIsoDate(20261112)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N review items — progress.getReviewItemSnapshot v1: the ACTUAL compiled schema validators", () => {
  const USER = "00000000-0000-4000-8000-0000000d0001";
  const response = (o: Json = {}): Json => ({ userId: USER, streamSequence: 0, reviewItems: [item()], nextCursor: null, ...o });

  it("the request: userId is a REQUIRED strict UUID; cursor (1–512) and limit (1–200) are optional", async () => {
    const v = await validators();
    for (const r of golden.validSnapshotRequests) expect(v.request(r), JSON.stringify(r)).toBe(true);
    for (const r of golden.rejectedSnapshotRequests) expect(v.request(r), JSON.stringify(r)).toBe(false);
    expect(v.request({ userId: USER, cursor: "a".repeat(512) })).toBe(true);
    expect(v.request({ userId: USER, cursor: "a".repeat(513) })).toBe(false);
    const limit = querySchema.$defs.GetReviewItemSnapshotRequest.properties?.limit;
    expect(limit?.minimum).toBe(1);
    expect(limit?.maximum).toBe(200);
    expect([REVIEW_ITEM_SNAPSHOT_MIN_LIMIT, REVIEW_ITEM_SNAPSHOT_MAX_LIMIT]).toEqual([1, 200]);
    expect(isReviewItemSnapshotLimit(1)).toBe(true);
    expect(isReviewItemSnapshotLimit(200)).toBe(true);
    expect(isReviewItemSnapshotLimit(0)).toBe(false);
    expect(isReviewItemSnapshotLimit(201)).toBe(false);
  });

  it("the response: userId, streamSequence (>= 0), reviewItems (<= 200 LIVE items) and a nullable nextCursor are all required", async () => {
    const v = await validators();
    expect(v.response(response())).toBe(true);
    expect(v.response(response({ streamSequence: 41428, nextCursor: "opaque" }))).toBe(true);
    expect(v.response(response({ reviewItems: [] }))).toBe(true);
    expect(v.response(response({ reviewItems: golden.validItems.map((g) => g.item) }))).toBe(true);
    expect(v.response(response({ reviewItems: Array.from({ length: 200 }, () => item()) }))).toBe(true);
    expect(v.response(response({ reviewItems: Array.from({ length: 201 }, () => item()) }))).toBe(false);
    for (const r of golden.rejectedSnapshotResponses) expect(v.response(r), JSON.stringify(r)).toBe(false);
    for (const field of ["userId", "streamSequence", "reviewItems", "nextCursor"]) {
      expect(v.response(withoutKey(response(), field)), `missing ${field}`).toBe(false);
    }
    for (const g of golden.validTombstones) expect(v.response(response({ reviewItems: [g.tombstone] })), g.name).toBe(false);
    expect(v.response(response({ reviewItems: [item({ createdAt: "x" })] }))).toBe(false);
    expect(v.response(response({ someFutureField: 1 }))).toBe(true);
  });

  it("a snapshot item IS the live event payload type (one shared ReviewItemLiveState def)", () => {
    const items = querySchema.$defs.GetReviewItemSnapshotResponse.properties?.reviewItems;
    expect(items?.items?.$ref).toBe(`${EVENT_ID}#/$defs/ReviewItemLiveState`);
    expect(items?.maxItems).toBe(REVIEW_ITEM_SNAPSHOT_MAX_LIMIT);
  });

  it("SNAPSHOT_STALE and INVALID_CURSOR are typed query outcomes — and the neutral contract bakes in NO HTTP status", async () => {
    const v = await validators();
    expect(querySchema.$defs.GetReviewItemSnapshotFailureCode.enum).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
    expect([...REVIEW_ITEM_SNAPSHOT_FAILURE_CODES]).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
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
      { userId: USER, cursor: 5 },
      { userId: USER, extra: true },
      null,
      [],
    ];
    for (const r of requests) expect(isReviewItemSnapshotRequest(r), JSON.stringify(r)).toBe(Boolean(v.request(r)));
    const responses: unknown[] = [
      response(),
      response({ reviewItems: [] }),
      response({ nextCursor: "opaque" }),
      response({ reviewItems: golden.validItems.map((g) => g.item) }),
      response({ reviewItems: Array.from({ length: 201 }, () => item()) }),
      response({ reviewItems: [item({ updatedAt: "x" })] }),
      response({ reviewItems: [tombstone()] }),
      response({ reviewItems: "x" }),
      response({ nextCursor: undefined }),
      response({ userId: "x" }),
      response({ someFutureField: 1 }),
      ...golden.rejectedSnapshotResponses,
      null,
    ];
    for (const r of responses) expect(isReviewItemSnapshotResponse(r), JSON.stringify(r).slice(0, 200)).toBe(Boolean(v.response(r)));
  });

  it("the query is INTERNAL / system-caller only and bound to the internal route (never a browser or BFF route)", () => {
    const transport = String(querySchema["x-contract"].transport);
    expect(transport).toMatch(/^GET \/v1\/internal\/progress\/review-items\/snapshot\?userId=&cursor=&limit=/);
    expect(transport).toMatch(/internal service-authenticated callers only/);
    expect(transport).toMatch(/caller `read-api` registered in PROGRESS_SERVICE_AUTH_CALLERS_JSON/);
    expect(transport).toMatch(/never a browser, BFF or end-user route/);
    const description = querySchema.description;
    expect(description).toMatch(/INTERNAL \/ system-caller only/);
    expect(description).toMatch(/SNAPSHOT_STALE/);
    expect(description).toMatch(/W = 0/);
    expect(description).toMatch(/REPEATABLE READ/);
    expect(description).toMatch(/`nextReviewDate` ascending, then `reviewItemId` ascending/);
    expect(description).toMatch(/live items only: a removed item is simply absent \(no tombstones\)/);
    expect(description).toMatch(/`review_item_stream\.last_sequence`, the review-item stream — not the study-session stream/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N review items — scope fences", () => {
  it("neither schema declares a preparation id, a timestamp or review history", () => {
    for (const doc of [eventSchema, querySchema]) {
      const names = Object.values(doc.$defs).flatMap((d) => [...Object.keys(d.properties ?? {}), ...(d.required ?? [])]);
      for (const forbidden of FORBIDDEN_FIELDS) expect(names, forbidden).not.toContain(forbidden);
      expect(names.some((n) => /prepar/i.test(n))).toBe(false);
      expect(names.some((n) => /At$/.test(n))).toBe(false);
    }
  });

  it("the golden vectors use only synthetic identifiers", async () => {
    const raw = await readFile(GOLDEN, "utf8");
    const uuids = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [];
    expect(uuids.length).toBeGreaterThan(5);
    for (const u of uuids) expect(u.startsWith("00000000-0000-4000-8000-0000000"), u).toBe(true);
  });
});
