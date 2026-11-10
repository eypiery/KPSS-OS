/**
 * @fileoverview W4-L — the Planner PROJECTION SOURCE CONTRACT (docs/architecture/W4L_PLANNER_SOURCE.md §2;
 * PLATFORM_ARCHITECTURE §C9/§C10/§R8–§R10):
 *
 *   - `planner.day.changed` v1   — the ordered, state-after projection-source event (one per changed program day);
 *   - `planner.getDaySnapshot` v1 — the paginated user-scoped source snapshot (by day).
 *
 * Contract-level proofs only: registration, generation, the ACTUAL Ajv-compiled schema validators, the golden
 * language-neutral vectors, the hand-written runtime predicates parity-locked to those validators, the closed
 * day / task field sets, limits and enums. The Planner runtime behaviour (sequence allocation, write paths, snapshot,
 * relay fence) is proven in services/planner-api; the read-api consumer in services/read-api.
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
  PLANNER_DAY_CHANGED_AGGREGATE_TYPE,
  PLANNER_DAY_CHANGED_EVENT_TYPE,
  PLANNER_DAY_CHANGED_PRODUCER,
  PLANNER_DAY_CHANGED_V1_CONTRACT_MAJOR,
  PLANNER_DAY_CHANGED_V1_EVENT_VERSION,
  PLANNER_DAY_MAX_TASKS,
  PLANNER_DAY_PHASES,
  PLANNER_DAY_SNAPSHOT_FAILURE_CODES,
  PLANNER_DAY_SNAPSHOT_MAX_LIMIT,
  PLANNER_DAY_SNAPSHOT_MIN_LIMIT,
  PLANNER_DAY_STATE_FIELDS,
  PLANNER_TASK_CATALOG_KEY_MAX_LENGTH,
  PLANNER_TASK_STATE_FIELDS,
  PLANNER_TASK_STATUSES,
  PLANNER_TASK_TITLE_MAX_LENGTH,
  PLANNER_TASK_TITLE_MIN_LENGTH,
  PLANNER_TASK_TYPES,
  isPlannerDaySnapshotLimit,
  isPlannerDaySnapshotRequest,
  isPlannerDaySnapshotResponse,
  isPlannerDayState,
  isPlannerTaskState,
  validatePlannerDayChangedEvent,
} from "../planner-day-changed-events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const EVENT = "events/planner-day-changed.v1.json";
const EVENT_ID = "https://contracts.kpss-os.dev/schema/events/planner-day-changed.v1.json";
const QUERY = "queries/planner.get-day-snapshot.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/planner.get-day-snapshot.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/planner.day-changed.v1.golden.json");

const EVENT_UUID = "00000000-0000-4000-8000-0000000b9001";
const OTHER_USER = "00000000-0000-4000-8000-0000000b0009";

/** The declared projection-state field sets (spec §2.1). */
const DAY_FIELDS = ["userId", "programDayId", "date", "dayNumber", "phase", "isBuffer", "isRestDay", "isExamDay", "closed", "tasks"];
const TASK_FIELDS = ["taskId", "type", "status", "title", "subjectKey", "topicKey", "targetQuestions", "carried", "sortOrder"];
/** Planner columns that must NEVER appear on the wire (free text beyond title, timestamps, carry chain, preparation). */
const FORBIDDEN_FIELDS = [
  "note",
  "editNote",
  "edit_note",
  "editedAt",
  "edited_at",
  "closedAt",
  "closed_at",
  "cancelNote",
  "cancel_note",
  "completedAt",
  "completed_at",
  "createdAt",
  "created_at",
  "updatedAt",
  "updated_at",
  "carriedFromTaskId",
  "carried_from_task_id",
  "carryCount",
  "carry_count",
  "preparationId",
  "preparation_id",
];

type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  enum?: string[];
  const?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  maxItems?: number;
  pattern?: string;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean;
  items?: SchemaNode;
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
  validDays: Array<{ name: string; day: Json }>;
  rejectedDays: Array<{ name: string; mutation?: Json; taskMutation?: Json }>;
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

/** A fresh copy of golden day #0 with optional overrides on the day and/or its first task. */
function day(overrides: Json = {}, taskOverrides: Json | null = null): Json {
  const d = clone(golden.validDays[0].day);
  Object.assign(d, overrides);
  if (taskOverrides) {
    const tasks = d.tasks as Json[];
    tasks[0] = { ...tasks[0], ...taskOverrides };
  }
  return d;
}

function task(overrides: Json = {}): Json {
  return { ...clone((golden.validDays[0].day.tasks as Json[])[0]), ...overrides };
}

function withoutKey(o: Json, key: string): Json {
  const c = clone(o);
  delete c[key];
  return c;
}

/** A VALID planner.day.changed v1 event, built by the real strict enriched factory. */
function validEvent(overrides: Json = {}, payload: Json = day()): Json {
  const envelope = createEnrichedEventEnvelope({
    eventId: EVENT_UUID,
    type: PLANNER_DAY_CHANGED_EVENT_TYPE,
    version: PLANNER_DAY_CHANGED_V1_EVENT_VERSION,
    occurredAt: "2026-11-11T09:00:00.000Z",
    traceId: "corr-w4l-1",
    producer: PLANNER_DAY_CHANGED_PRODUCER,
    payload,
    aggregateType: PLANNER_DAY_CHANGED_AGGREGATE_TYPE,
    aggregateId: String(payload.userId),
    aggregateVersion: 1,
    correlationId: "corr-w4l-1",
    causationId: null,
  });
  return { ...(envelope as unknown as Json), ...overrides };
}

async function validators() {
  const { def } = await resolveGraph();
  return {
    event: def(EVENT, "PlannerDayChangedEvent"),
    day: def(EVENT, "PlannerDayState"),
    task: def(EVENT, "PlannerTaskState"),
    request: def(QUERY, "GetPlannerDaySnapshotRequest"),
    response: def(QUERY, "GetPlannerDaySnapshotResponse"),
    failure: def(QUERY, "GetPlannerDaySnapshotFailureCode"),
  };
}

/** Every golden rejected day, materialized. */
function rejectedDays(): Array<[string, Json]> {
  return golden.rejectedDays.map((r) => [r.name, day(r.mutation ?? {}, r.taskMutation ?? null)]);
}

// ---------------------------------------------------------------------------------------------------------
describe("W4-L — both contracts exist, are indexed, registered in codegen, versioned and generated", () => {
  it("both schemas are registered, reachable from index.json, covered by the registry and in MODULE_ORDER", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(EVENT_ID)).toBe(true);
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
    expect(MODULE_ORDER).toContain(EVENT);
    expect(MODULE_ORDER).toContain(QUERY);
    // shared → events → commands → queries ordering is preserved
    expect(MODULE_ORDER.indexOf(EVENT)).toBeLessThan(MODULE_ORDER.indexOf("commands/progress.submit-sr-review.v1.json"));
    expect(MODULE_ORDER.indexOf(QUERY)).toBeGreaterThan(MODULE_ORDER.indexOf("queries/progress.get-due-reviews-summary.v1.json"));

    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    for (const [key, id, def] of [
      ["plannerDayChangedEvent", EVENT_ID, "PlannerDayChangedEvent"],
      ["getPlannerDaySnapshotRequest", QUERY_ID, "GetPlannerDaySnapshotRequest"],
      ["getPlannerDaySnapshotResponse", QUERY_ID, "GetPlannerDaySnapshotResponse"],
      ["getPlannerDaySnapshotFailureCode", QUERY_ID, "GetPlannerDaySnapshotFailureCode"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${id}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("planner.day.changed is a v1 event on the ordered learner_planner_days aggregate, produced by kpss-planner-api", () => {
    const x = eventSchema["x-contract"];
    expect(x).toMatchObject({
      kind: "event",
      name: "planner.day.changed",
      version: 1,
      eventType: "planner.day.changed",
      aggregateType: "learner_planner_days",
      producer: "kpss-planner-api",
      compatibility: "tolerant-reader",
      envelopeMajor: 1,
    });
    expect(String(x.source)).toMatch(/services\/planner-api\/src\/events\/materialize-planner-day-changed\.ts/);
    for (const path_ of ["setTaskStatus", "declareRestDay", "ensureProvisioned", "carryOverPendingTasks", "sealDay", "reconcileTasks", "appendTask", "importProgram"]) {
      expect(String(x.source), path_).toContain(path_);
    }
    expect(PLANNER_DAY_CHANGED_EVENT_TYPE).toBe(x.eventType);
    expect(PLANNER_DAY_CHANGED_AGGREGATE_TYPE).toBe(x.aggregateType);
    expect(PLANNER_DAY_CHANGED_PRODUCER).toBe(x.producer);
    expect(PLANNER_DAY_CHANGED_V1_CONTRACT_MAJOR).toBe(x.version);
    expect(PLANNER_DAY_CHANGED_V1_EVENT_VERSION).toBe("1.0.0");

    const entries = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name === "planner.day.changed");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "event", version: 1, eventType: "planner.day.changed", envelopeMajor: 1, schemaId: EVENT_ID });
    expect(entries[0].defs).toEqual([
      "PlannerDayChangedAggregateType",
      "PlannerDayChangedEnvelopeVersion",
      "PlannerDayChangedEvent",
      "PlannerDayChangedEventType",
      "PlannerDayState",
      "PlannerPhase",
      "PlannerTaskState",
      "PlannerTaskStatus",
      "PlannerTaskType",
    ]);
  });

  it("the manifest carries the snapshot query as a version-1 internal query", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "planner.getDaySnapshot");
    expect(entry).toMatchObject({ kind: "query", version: 1, schemaId: QUERY_ID });
    expect(entry?.defs).toEqual(["GetPlannerDaySnapshotFailureCode", "GetPlannerDaySnapshotRequest", "GetPlannerDaySnapshotResponse"]);
    expect(String(entry?.transport)).toMatch(/^GET \/v1\/internal\/planner\/days\/snapshot/);
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of ["PlannerDayChangedEvent", "PlannerDayState", "PlannerTaskState", "GetPlannerDaySnapshotRequest", "GetPlannerDaySnapshotResponse"]) {
      expect(ts, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(ts).toContain("export type PlannerDayChangedEventType = 'planner.day.changed';");
    expect(ts).toContain("export type PlannerDayChangedAggregateType = 'learner_planner_days';");
    expect(ts).toContain("export type GetPlannerDaySnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';");
    expect(ts).toContain("export type PlannerPhase = 'temel' | 'gelisim' | 'deneme' | 'taper' | 'sinav';");
    expect(ts).toContain("export type PlannerTaskStatus = 'bekliyor' | 'tamamlandi' | 'devredildi' | 'iptal';");

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    expect(kt).toMatch(/data class PlannerDayState\(/);
    expect(kt).toMatch(/data class PlannerTaskState\(/);
    expect(kt).toMatch(/data class GetPlannerDaySnapshotResponse\(/);
    expect(kt).toMatch(/enum class PlannerTaskType\(/);

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type PlannerDayState struct/);
    expect(go).toMatch(/type PlannerTaskState struct/);
    expect(go).toMatch(/type GetPlannerDaySnapshotResponse struct/);
    expect(go).toContain('= "deneme_analizi"');

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const cls of ["PlannerDayChangedEvent", "PlannerDayState", "PlannerTaskState", "PlannerPhase", "PlannerTaskType", "PlannerTaskStatus", "GetPlannerDaySnapshotRequest", "GetPlannerDaySnapshotResponse", "GetPlannerDaySnapshotFailureCode"]) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`(class|enum) ${cls}\\b`));
    }
  });

  it("the runtime surface is reachable through the @kpss/contracts barrel", () => {
    expect(contracts.PLANNER_DAY_CHANGED_EVENT_TYPE).toBe("planner.day.changed");
    expect(contracts.validatePlannerDayChangedEvent).toBe(validatePlannerDayChangedEvent);
    expect(contracts.isPlannerDayState).toBe(isPlannerDayState);
    expect(contracts.isPlannerDaySnapshotRequest).toBe(isPlannerDaySnapshotRequest);
    expect(contracts.isPlannerDaySnapshotResponse).toBe(isPlannerDaySnapshotResponse);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-L — planner.day.changed v1: the ACTUAL compiled schema validator", () => {
  it("accepts every golden valid day as the payload of an event", async () => {
    const v = await validators();
    expect(golden.contract).toMatch(/planner\.day\.changed/);
    expect(golden.validDays.length).toBeGreaterThanOrEqual(3);
    for (const g of golden.validDays) {
      expect(v.day(g.day), g.name).toBe(true);
      expect(v.event(validEvent({}, clone(g.day))), g.name).toBe(true);
    }
  });

  it("aggregateVersion is REQUIRED and an integer >= 1 (the learner planner stream sequence)", async () => {
    const v = await validators();
    expect(v.event(withoutKey(validEvent(), "aggregateVersion"))).toBe(false);
    for (const bad of [0, -1, 1.5, "1", null]) expect(v.event(validEvent({ aggregateVersion: bad })), String(bad)).toBe(false);
    for (const good of [1, 2, 41428, Number.MAX_SAFE_INTEGER]) expect(v.event(validEvent({ aggregateVersion: good })), String(good)).toBe(true);
  });

  it("aggregateId is a UUID; aggregateType is exactly learner_planner_days; aggregateId === payload.userId is NOT schema-expressible", async () => {
    const v = await validators();
    expect(v.event(validEvent({ aggregateId: "not-a-uuid" }))).toBe(false);
    expect(v.event(validEvent({ aggregateType: "learner_study_sessions" }))).toBe(false);
    expect(v.event(validEvent({ aggregateType: "program_day" }))).toBe(false);
    // the cross-field equality is fenced by the producer materializer / relay, exactly as for study.session.changed
    expect(v.event(validEvent({ aggregateId: OTHER_USER }))).toBe(true);
    expect(validatePlannerDayChangedEvent(validEvent({ aggregateId: OTHER_USER }))).toBe(true);
    expect(JSON.stringify(eventSchema)).toMatch(/It always equals `payload\.userId` \(a cross-field rule JSON Schema cannot express/);
  });

  it("the discriminants and the envelope major are exact (2.x is not v1)", async () => {
    const v = await validators();
    expect(v.event(validEvent({ type: "planner.task.changed" }))).toBe(false);
    expect(v.event(validEvent({ type: "study.session.changed" }))).toBe(false);
    expect(v.event(validEvent({ version: "2.0.0" }))).toBe(false);
    expect(v.event(validEvent({ version: "1.7.3" }))).toBe(true);
    const ver = eventSchema.$defs.PlannerDayChangedEnvelopeVersion;
    expect(ver.pattern).toBe(`^${String(eventSchema["x-contract"].version)}\\.\\d+\\.\\d+$`);
  });

  it("every day field and every task field is REQUIRED (nullable fields are required-but-nullable)", async () => {
    const v = await validators();
    for (const field of DAY_FIELDS) expect(v.event(validEvent({}, withoutKey(day(), field))), `missing day.${field}`).toBe(false);
    for (const field of TASK_FIELDS) {
      const d = day();
      (d.tasks as Json[])[0] = withoutKey((d.tasks as Json[])[0], field);
      expect(v.event(validEvent({}, d)), `missing task.${field}`).toBe(false);
    }
  });

  it("REJECTS every golden rejected day (closed objects, enums, bounds)", async () => {
    const v = await validators();
    for (const [name, d] of rejectedDays()) {
      expect(v.day(d), name).toBe(false);
      expect(v.event(validEvent({}, d)), name).toBe(false);
    }
  });

  it("additionalProperties: the day and task objects are CLOSED — every forbidden planner column is rejected, not ignored", async () => {
    const v = await validators();
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(v.day(day({ [forbidden]: "x" })), `day.${forbidden}`).toBe(false);
      expect(v.day(day({}, { [forbidden]: "x" })), `task.${forbidden}`).toBe(false);
    }
    // an arbitrary unknown key is rejected too — the guarantee is closure, not a banned-name list
    expect(v.day(day({ anything: 1 }))).toBe(false);
    expect(v.task(task({ anything: 1 }))).toBe(false);
    // …while the ENVELOPE stays open (tolerant reader)
    expect(v.event(validEvent({ someFutureEnvelopeField: "x" }))).toBe(true);
  });

  it("enforces the DDL-mirrored limits exactly at the boundaries", async () => {
    const v = await validators();
    const cases: Array<[string, Json, boolean]> = [
      ["dayNumber 1", day({ dayNumber: 1 }), true],
      ["dayNumber 82", day({ dayNumber: 82 }), true],
      ["dayNumber 0", day({ dayNumber: 0 }), false],
      ["dayNumber 83", day({ dayNumber: 83 }), false],
      ["dayNumber 1.5", day({ dayNumber: 1.5 }), false],
      ["0 tasks", day({ tasks: [] }), true],
      ["100 tasks", day({ tasks: Array.from({ length: 100 }, () => task()) }), true],
      ["101 tasks", day({ tasks: Array.from({ length: 101 }, () => task()) }), false],
      ["title 1 char", day({}, { title: "a" }), true],
      ["title 200 chars", day({}, { title: "a".repeat(200) }), true],
      ["title 201 chars", day({}, { title: "a".repeat(201) }), false],
      ["title 500 chars (the pre-D1 bound)", day({}, { title: "a".repeat(500) }), false],
      ["title 200 astral code points", day({}, { title: "\u{1F600}".repeat(200) }), true],
      ["title 201 astral code points", day({}, { title: "\u{1F600}".repeat(201) }), false],
      ["title 200 Turkish chars", day({}, { title: "ğ".repeat(200) }), true],
      ["title 201 Turkish chars", day({}, { title: "ğ".repeat(201) }), false],
      ["title empty", day({}, { title: "" }), false],
      ["title null", day({}, { title: null }), false],
      ["subjectKey 65 (over the interim D1 bound, valid since D5)", day({}, { subjectKey: "a".repeat(65) }), true],
      ["subjectKey 128", day({}, { subjectKey: "a".repeat(128) }), true],
      ["subjectKey 129", day({}, { subjectKey: "a".repeat(129) }), false],
      ["topicKey 128", day({}, { topicKey: "a".repeat(128) }), true],
      ["topicKey 129", day({}, { topicKey: "a".repeat(129) }), false],
      ["topicKey 128 astral code points", day({}, { topicKey: "\u{1F600}".repeat(128) }), true],
      ["topicKey 129 astral code points", day({}, { topicKey: "\u{1F600}".repeat(129) }), false],
      ["subjectKey number", day({}, { subjectKey: 1 }), false],
      ["targetQuestions 0", day({}, { targetQuestions: 0 }), true],
      ["targetQuestions 32767", day({}, { targetQuestions: 32767 }), true],
      ["targetQuestions 32768", day({}, { targetQuestions: 32768 }), false],
      ["targetQuestions -1", day({}, { targetQuestions: -1 }), false],
      ["targetQuestions 2.5", day({}, { targetQuestions: 2.5 }), false],
      ["sortOrder -32768", day({}, { sortOrder: -32768 }), true],
      ["sortOrder 32767", day({}, { sortOrder: 32767 }), true],
      ["sortOrder -32769", day({}, { sortOrder: -32769 }), false],
      ["sortOrder 32768", day({}, { sortOrder: 32768 }), false],
      ["carried string", day({}, { carried: "true" }), false],
      ["leap day 2028", day({ date: "2028-02-29" }), true],
      ["no leap day 2026", day({ date: "2026-02-29" }), false],
      ["date wrong shape", day({ date: "11/11/2026" }), false],
      ["bad programDayId", day({ programDayId: "x" }), false],
      ["bad userId", day({ userId: "x" }), false],
      ["bad taskId", day({}, { taskId: "x" }), false],
      ["isBuffer null", day({ isBuffer: null }), false],
    ];
    for (const [label, d, expected] of cases) expect(v.day(d), label).toBe(expected);
    expect(eventSchema.$defs.PlannerDayState.properties?.tasks?.maxItems).toBe(PLANNER_DAY_MAX_TASKS);
  });

  it("enums are EXACTLY the planner DDL CHECK sets and equal the exported runtime constants", async () => {
    const v = await validators();
    expect(eventSchema.$defs.PlannerPhase.enum).toEqual([...PLANNER_DAY_PHASES]);
    expect(eventSchema.$defs.PlannerTaskType.enum).toEqual([...PLANNER_TASK_TYPES]);
    expect(eventSchema.$defs.PlannerTaskStatus.enum).toEqual([...PLANNER_TASK_STATUSES]);
    expect([...PLANNER_DAY_PHASES]).toEqual(["temel", "gelisim", "deneme", "taper", "sinav"]);
    expect([...PLANNER_TASK_TYPES]).toEqual(["konu_calisma", "soru_cozumu", "tekrar", "deneme", "deneme_analizi", "yanlis_analizi"]);
    expect([...PLANNER_TASK_STATUSES]).toEqual(["bekliyor", "tamamlandi", "devredildi", "iptal"]);
    for (const phase of PLANNER_DAY_PHASES) expect(v.day(day({ phase })), phase).toBe(true);
    for (const type of PLANNER_TASK_TYPES) expect(v.day(day({}, { type })), type).toBe(true);
    for (const status of PLANNER_TASK_STATUSES) expect(v.day(day({}, { status })), status).toBe(true);
    for (const bad of ["TEMEL", "", "final"]) expect(v.day(day({ phase: bad })), bad).toBe(false);
  });

  it("the day / task field sets are EXACTLY the declared projection state, all required, and closed", () => {
    const d = eventSchema.$defs.PlannerDayState;
    const t = eventSchema.$defs.PlannerTaskState;
    expect(Object.keys(d.properties ?? {})).toEqual(DAY_FIELDS);
    expect(d.required).toEqual(DAY_FIELDS);
    expect(d.additionalProperties).toBe(false);
    expect(Object.keys(t.properties ?? {})).toEqual(TASK_FIELDS);
    expect(t.required).toEqual(TASK_FIELDS);
    expect(t.additionalProperties).toBe(false);
    expect([...PLANNER_DAY_STATE_FIELDS]).toEqual(DAY_FIELDS);
    expect([...PLANNER_TASK_STATE_FIELDS]).toEqual(TASK_FIELDS);
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(Object.keys(d.properties ?? {}), forbidden).not.toContain(forbidden);
      expect(Object.keys(t.properties ?? {}), forbidden).not.toContain(forbidden);
    }
    // title is the ONLY free-text string field (the keys are bounded identifiers)
    // W4-L D1 / D5: title 1..200, keys <= 128 — equal to the exported runtime constants the Planner entry points use
    expect(t.properties?.title).toMatchObject({ type: "string", minLength: 1, maxLength: 200 });
    expect(t.properties?.subjectKey).toMatchObject({ type: ["string", "null"], maxLength: 128 });
    expect(t.properties?.topicKey).toMatchObject({ type: ["string", "null"], maxLength: 128 });
    expect([PLANNER_TASK_TITLE_MIN_LENGTH, PLANNER_TASK_TITLE_MAX_LENGTH, PLANNER_TASK_CATALOG_KEY_MAX_LENGTH]).toEqual([1, 200, 128]);
  });

  it("the contract states it does NOT use the R9 gap exception (a missing sequence is a GAP)", () => {
    const description = eventSchema.description;
    expect(description).toMatch(/does NOT use the §R9 self-contained-replacement exception/);
    expect(description).toMatch(/N\+2/);
    expect(description).toMatch(/MUST treat N\+1 as MISSING \(a GAP\)/);
    expect(description).toMatch(/planner\.getDaySnapshot/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-L — the hand-written predicates agree with the RESOLVED schemas (parity lock)", () => {
  function eventFixtures(): Json[] {
    const fixtures: Json[] = [
      ...golden.validDays.map((g) => validEvent({}, clone(g.day))),
      ...rejectedDays().map(([, d]) => validEvent({}, d)),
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
      validEvent({}, day({ tasks: Array.from({ length: 101 }, () => task()) })),
      validEvent({}, day({ tasks: Array.from({ length: 100 }, () => task()) })),
      validEvent({}, day({}, { title: "\u{1F600}".repeat(200) })),
      validEvent({}, day({}, { title: "\u{1F600}".repeat(201) })),
      validEvent({}, day({}, { title: "a".repeat(201) })),
      validEvent({}, day({}, { title: "a".repeat(500) })),
      validEvent({}, day({}, { subjectKey: "a".repeat(65) })),
      validEvent({}, day({}, { subjectKey: "a".repeat(129) })),
      validEvent({}, day({}, { topicKey: "\u{1F600}".repeat(128) })),
      validEvent({}, day({}, { topicKey: "\u{1F600}".repeat(129) })),
      validEvent({}, day({}, { targetQuestions: null })),
      validEvent({}, day({}, { sortOrder: -32769 })),
      validEvent({}, day({ dayNumber: 82 })),
      validEvent({}, day({ date: "2026-02-29" })),
      validEvent({}, day({ tasks: [task(), "not-a-task"] })),
    ];
    for (const field of DAY_FIELDS) fixtures.push(validEvent({}, withoutKey(day(), field)));
    for (const field of TASK_FIELDS) {
      const d = day();
      (d.tasks as Json[])[0] = withoutKey((d.tasks as Json[])[0], field);
      fixtures.push(validEvent({}, d));
    }
    for (const forbidden of FORBIDDEN_FIELDS) {
      fixtures.push(validEvent({}, day({ [forbidden]: "x" })));
      fixtures.push(validEvent({}, day({}, { [forbidden]: "x" })));
    }
    return fixtures;
  }

  it("validatePlannerDayChangedEvent agrees with the Ajv validator for every fixture", async () => {
    const v = await validators();
    const fixtures = eventFixtures();
    expect(fixtures.length).toBeGreaterThan(90);
    let accepted = 0;
    for (const f of fixtures) {
      const expected = Boolean(v.event(f));
      if (expected) accepted += 1;
      expect(validatePlannerDayChangedEvent(f), JSON.stringify(f).slice(0, 300)).toBe(expected);
    }
    // the fixture set exercises both outcomes
    expect(accepted).toBeGreaterThan(5);
    expect(fixtures.length - accepted).toBeGreaterThan(50);
    // a self-caused event / correlation-equal causation is rejected by the strict enriched envelope rules
    const base = validEvent();
    expect(validatePlannerDayChangedEvent({ ...base, causationId: base.eventId })).toBe(false);
    expect(validatePlannerDayChangedEvent(base)).toBe(true);
  });

  it("isPlannerDayState / isPlannerTaskState agree with the Ajv day / task validators", async () => {
    const v = await validators();
    const days: unknown[] = [
      ...golden.validDays.map((g) => g.day),
      ...rejectedDays().map(([, d]) => d),
      null,
      [],
      "day",
      day({ tasks: {} }),
    ];
    for (const d of days) expect(isPlannerDayState(d), JSON.stringify(d).slice(0, 200)).toBe(Boolean(v.day(d)));
    const tasks: unknown[] = [
      task(),
      task({ subjectKey: null, topicKey: null, targetQuestions: null }),
      task({ title: "" }),
      task({ cancelNote: "x" }),
      task({ type: "okuma" }),
      task({ status: "silindi" }),
      withoutKey(task(), "targetQuestions"),
      withoutKey(task(), "carried"),
      null,
      [],
    ];
    for (const t of tasks) expect(isPlannerTaskState(t), JSON.stringify(t)).toBe(Boolean(v.task(t)));
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-L — planner.getDaySnapshot v1: the ACTUAL compiled schema validators", () => {
  const USER = "00000000-0000-4000-8000-0000000b0001";
  const response = (o: Json = {}): Json => ({ userId: USER, streamSequence: 0, days: [day()], nextCursor: null, ...o });

  it("the request: userId is a REQUIRED strict UUID; cursor (1–512) and limit (1–100) are optional", async () => {
    const v = await validators();
    for (const r of golden.validSnapshotRequests) expect(v.request(r), JSON.stringify(r)).toBe(true);
    for (const r of golden.rejectedSnapshotRequests) expect(v.request(r), JSON.stringify(r)).toBe(false);
    expect(v.request({ userId: USER, cursor: "a".repeat(512) })).toBe(true);
    expect(v.request({ userId: USER, cursor: "a".repeat(513) })).toBe(false);
    const limit = querySchema.$defs.GetPlannerDaySnapshotRequest.properties?.limit;
    expect(limit?.minimum).toBe(PLANNER_DAY_SNAPSHOT_MIN_LIMIT);
    expect(limit?.maximum).toBe(PLANNER_DAY_SNAPSHOT_MAX_LIMIT);
    expect([PLANNER_DAY_SNAPSHOT_MIN_LIMIT, PLANNER_DAY_SNAPSHOT_MAX_LIMIT]).toEqual([1, 100]);
    expect(isPlannerDaySnapshotLimit(1)).toBe(true);
    expect(isPlannerDaySnapshotLimit(100)).toBe(true);
    expect(isPlannerDaySnapshotLimit(0)).toBe(false);
    expect(isPlannerDaySnapshotLimit(101)).toBe(false);
  });

  it("the response: userId, streamSequence (>= 0), days (<= 100 closed days) and a nullable nextCursor are all required", async () => {
    const v = await validators();
    expect(v.response(response())).toBe(true);
    expect(v.response(response({ streamSequence: 41428, nextCursor: "opaque" }))).toBe(true);
    expect(v.response(response({ days: [] }))).toBe(true);
    expect(v.response(response({ days: golden.validDays.map((g) => g.day) }))).toBe(true);
    expect(v.response(response({ days: Array.from({ length: 100 }, () => day()) }))).toBe(true);
    expect(v.response(response({ days: Array.from({ length: 101 }, () => day()) }))).toBe(false);
    for (const r of golden.rejectedSnapshotResponses) expect(v.response(r), JSON.stringify(r)).toBe(false);
    for (const field of ["userId", "streamSequence", "days", "nextCursor"]) {
      expect(v.response(withoutKey(response(), field)), `missing ${field}`).toBe(false);
    }
    expect(v.response(response({ days: [day({ note: "x" })] }))).toBe(false);
    // the response object itself stays open (tolerant reader)
    expect(v.response(response({ someFutureField: 1 }))).toBe(true);
  });

  it("a snapshot day IS the event payload type (one shared PlannerDayState def)", () => {
    const days = querySchema.$defs.GetPlannerDaySnapshotResponse.properties?.days;
    expect(days?.items?.$ref).toBe(`${EVENT_ID}#/$defs/PlannerDayState`);
    expect(days?.maxItems).toBe(PLANNER_DAY_SNAPSHOT_MAX_LIMIT);
    expect(eventSchema.$defs.PlannerDayChangedEvent).toBeDefined();
  });

  it("SNAPSHOT_STALE and INVALID_CURSOR are typed query outcomes — and the neutral contract bakes in NO HTTP status", async () => {
    const v = await validators();
    expect(querySchema.$defs.GetPlannerDaySnapshotFailureCode.enum).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
    expect([...PLANNER_DAY_SNAPSHOT_FAILURE_CODES]).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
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
    for (const r of requests) expect(isPlannerDaySnapshotRequest(r), JSON.stringify(r)).toBe(Boolean(v.request(r)));
    const responses: unknown[] = [
      response(),
      response({ days: [] }),
      response({ nextCursor: "opaque" }),
      response({ days: Array.from({ length: 101 }, () => day()) }),
      response({ days: [day({ closedAt: "x" })] }),
      response({ days: "x" }),
      response({ nextCursor: undefined }),
      response({ userId: "x" }),
      response({ someFutureField: 1 }),
      ...golden.rejectedSnapshotResponses,
      null,
    ];
    for (const r of responses) expect(isPlannerDaySnapshotResponse(r), JSON.stringify(r).slice(0, 200)).toBe(Boolean(v.response(r)));
  });

  it("the query is INTERNAL / system-caller only and bound to the internal route (never a browser or BFF route)", () => {
    const transport = String(querySchema["x-contract"].transport);
    expect(transport).toMatch(/^GET \/v1\/internal\/planner\/days\/snapshot\?userId=&cursor=&limit=/);
    expect(transport).toMatch(/internal service-authenticated callers only/);
    expect(transport).toMatch(/PLANNER_SERVICE_AUTH_CALLERS_JSON/);
    expect(transport).toMatch(/never a browser, BFF or end-user route/);
    const description = querySchema.description;
    expect(description).toMatch(/INTERNAL \/ system-caller only/);
    expect(description).toMatch(/SNAPSHOT_STALE/);
    expect(description).toMatch(/W = 0/);
    expect(description).toMatch(/REPEATABLE READ/);
    expect(description).toMatch(/a day is never split across pages/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-L — scope fences", () => {
  it("neither schema declares a preparation id, a free-text note or a timestamp field", () => {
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
