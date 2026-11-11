/**
 * @fileoverview W4-M — the Assessment (practice exams) PROJECTION SOURCE CONTRACT
 * (docs/architecture/W4M_ASSESSMENT_SOURCE.md §2; PLATFORM_ARCHITECTURE §C9/§C10/§R8–§R10):
 *
 *   - `assessment.exam.changed` v1   — the ordered, state-after projection-source event (one per changed exam; a
 *                                      tombstone after a delete);
 *   - `assessment.getExamSnapshot` v1 — the paginated user-scoped source snapshot (by exam, live exams only).
 *
 * Contract-level proofs only: registration, generation, the ACTUAL Ajv-compiled schema validators, the golden
 * language-neutral vectors, the hand-written runtime predicates parity-locked to those validators (with the three
 * documented producer guarantees the predicates add), the closed live / tombstone / subject-result field sets, limits
 * and enums. The Exams runtime behaviour (sequence allocation, write paths, snapshot, relay fence) is proven in
 * services/exams-api; the read-api consumer in services/read-api.
 *
 * Every expected value below is written by hand from the spec (§2.1: the owner's column widths) — never derived from a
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
  ASSESSMENT_COUNT_MAX,
  ASSESSMENT_COUNT_MIN,
  ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
  ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
  ASSESSMENT_EXAM_CHANGED_PRODUCER,
  ASSESSMENT_EXAM_CHANGED_V1_CONTRACT_MAJOR,
  ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION,
  ASSESSMENT_EXAM_LIVE_STATE_FIELDS,
  ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS,
  ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES,
  ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT,
  ASSESSMENT_EXAM_SNAPSHOT_MIN_LIMIT,
  ASSESSMENT_EXAM_SUBJECT_RESULT_FIELDS,
  ASSESSMENT_EXAM_TOMBSTONE_FIELDS,
  ASSESSMENT_EXAM_TYPES,
  ASSESSMENT_NET_FRACTION_DIGITS,
  ASSESSMENT_NET_MAX,
  ASSESSMENT_NET_MIN,
  ASSESSMENT_SUBJECT_ID_MAX_LENGTH,
  ASSESSMENT_SUBJECT_ID_MIN_LENGTH,
  ASSESSMENT_TOTAL_QUESTIONS_MAX,
  ASSESSMENT_TOTAL_QUESTIONS_MIN,
  compareAssessmentSubjectIds,
  isAssessmentExamLiveState,
  isAssessmentExamSnapshotLimit,
  isAssessmentExamSnapshotRequest,
  isAssessmentExamSnapshotResponse,
  isAssessmentExamState,
  isAssessmentExamSubjectResult,
  isAssessmentExamSubjectResults,
  isAssessmentExamTombstone,
  isAssessmentNet,
  isAssessmentUtcTimestamp,
  validateAssessmentExamChangedEvent,
} from "../assessment-exam-changed-events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const EVENT = "events/assessment-exam-changed.v1.json";
const EVENT_ID = "https://contracts.kpss-os.dev/schema/events/assessment-exam-changed.v1.json";
const QUERY = "queries/assessment.get-exam-snapshot.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/assessment.get-exam-snapshot.v1.json";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/assessment.exam-changed.v1.golden.json");

const EVENT_UUID = "00000000-0000-4000-8000-0000000c9001";
const OTHER_USER = "00000000-0000-4000-8000-0000000c0009";
/** The shared backbone / outbox / gap-buffer envelope cap (W4-L D1 as amended in §6.1). */
const SHARED_ENVELOPE_CAP_BYTES = 262_144;

/** The declared projection-state field sets (spec §2.1), written by hand. */
const LIVE_FIELDS = ["userId", "examId", "deleted", "date", "createdAt", "type", "totalQuestions", "subjectResults"];
const TOMBSTONE_FIELDS = ["userId", "examId", "deleted"];
const SUBJECT_RESULT_FIELDS = ["subjectId", "correct", "wrong", "blank", "net"];
/** Exams columns that must NEVER appear on the wire (free text, duration, timestamps other than createdAt, topics, preparation). */
const FORBIDDEN_FIELDS = [
  "name",
  "publisher",
  "note",
  "durationMin",
  "duration_min",
  "updatedAt",
  "updated_at",
  "created_at",
  "topicResults",
  "topic_results",
  "id",
  "exam_id",
  "user_id",
  "subject_id",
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
  multipleOf?: number;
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
  validExams: Array<{ name: string; exam: Json }>;
  validTombstones: Array<{ name: string; tombstone: Json }>;
  rejectedExams: Array<{ name: string; mutation?: Json; subjectResultMutation?: Json }>;
  rejectedStates: Array<{ name: string; state: Json }>;
  validNets: number[];
  rejectedNets: number[];
  producerGuaranteeViolations: Array<{ name: string; subjectResults: Json[] }>;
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

/** A fresh copy of golden exam #0 with optional overrides on the exam and/or its first subject result. */
function exam(overrides: Json = {}, subjectResultOverrides: Json | null = null): Json {
  const e = clone(golden.validExams[0].exam);
  Object.assign(e, overrides);
  if (subjectResultOverrides) {
    const results = e.subjectResults as Json[];
    results[0] = { ...results[0], ...subjectResultOverrides };
  }
  return e;
}

function tombstone(overrides: Json = {}): Json {
  return { ...clone(golden.validTombstones[0].tombstone), ...overrides };
}

function subjectResult(overrides: Json = {}): Json {
  return { ...clone((golden.validExams[0].exam.subjectResults as Json[])[0]), ...overrides };
}

/** `n` valid subject results in strictly ascending code point order (`s000`, `s001`, …). */
function orderedResults(n: number, subjectId: (i: number) => string = (i) => `s${String(i).padStart(3, "0")}`): Json[] {
  return Array.from({ length: n }, (_, i) => subjectResult({ subjectId: subjectId(i) }));
}

function withoutKey(o: Json, key: string): Json {
  const c = clone(o);
  delete c[key];
  return c;
}

/** A VALID assessment.exam.changed v1 event, built by the real strict enriched factory. */
function validEvent(overrides: Json = {}, payload: Json = exam()): Json {
  const envelope = createEnrichedEventEnvelope({
    eventId: EVENT_UUID,
    type: ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
    version: ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION,
    occurredAt: "2026-11-11T09:00:00.000Z",
    traceId: "corr-w4m-1",
    producer: ASSESSMENT_EXAM_CHANGED_PRODUCER,
    payload,
    aggregateType: ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
    aggregateId: String(payload.userId),
    aggregateVersion: 1,
    correlationId: "corr-w4m-1",
    causationId: null,
  });
  return { ...(envelope as unknown as Json), ...overrides };
}

async function validators() {
  const { def } = await resolveGraph();
  return {
    event: def(EVENT, "AssessmentExamChangedEvent"),
    state: def(EVENT, "AssessmentExamState"),
    live: def(EVENT, "AssessmentExamLiveState"),
    tombstone: def(EVENT, "AssessmentExamTombstone"),
    subjectResult: def(EVENT, "AssessmentExamSubjectResult"),
    request: def(QUERY, "GetAssessmentExamSnapshotRequest"),
    response: def(QUERY, "GetAssessmentExamSnapshotResponse"),
    failure: def(QUERY, "GetAssessmentExamSnapshotFailureCode"),
  };
}

/** Every golden rejected live exam, materialized. */
function rejectedExams(): Array<[string, Json]> {
  return golden.rejectedExams.map((r) => [r.name, exam(r.mutation ?? {}, r.subjectResultMutation ?? null)]);
}

/** Every golden payload that is a valid live state or tombstone. */
function validStates(): Json[] {
  return [...golden.validExams.map((g) => clone(g.exam)), ...golden.validTombstones.map((g) => clone(g.tombstone))];
}

/** Every cent value of NUMERIC(5,2), as the producer reads it (`Number(<numeric text>)`). */
function everyCentValue(): number[] {
  const out: number[] = [];
  for (let cents = -99999; cents <= 99999; cents += 1) {
    const sign = cents < 0 ? "-" : "";
    const abs = Math.abs(cents);
    out.push(Number(`${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
describe("W4-M — both contracts exist, are indexed, registered in codegen, versioned and generated", () => {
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
      ["assessmentExamChangedEvent", EVENT_ID, "AssessmentExamChangedEvent"],
      ["getAssessmentExamSnapshotRequest", QUERY_ID, "GetAssessmentExamSnapshotRequest"],
      ["getAssessmentExamSnapshotResponse", QUERY_ID, "GetAssessmentExamSnapshotResponse"],
      ["getAssessmentExamSnapshotFailureCode", QUERY_ID, "GetAssessmentExamSnapshotFailureCode"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${id}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("assessment.exam.changed is a v1 event on the ordered learner_exams aggregate, produced by kpss-exams-api", () => {
    const x = eventSchema["x-contract"];
    expect(x).toMatchObject({
      kind: "event",
      name: "assessment.exam.changed",
      version: 1,
      eventType: "assessment.exam.changed",
      aggregateType: "learner_exams",
      producer: "kpss-exams-api",
      compatibility: "tolerant-reader",
      envelopeMajor: 1,
    });
    expect(String(x.source)).toMatch(/services\/exams-api\/src\/events\/materialize-exam-changed\.ts/);
    expect(String(x.source)).toMatch(/services\/exams-api\/src\/events\/exams-stream\.ts/);
    for (const path_ of ["createExam", "updateExam", "deleteExam", "importBackup"]) expect(String(x.source), path_).toContain(path_);
    expect(ASSESSMENT_EXAM_CHANGED_EVENT_TYPE).toBe("assessment.exam.changed");
    expect(ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE).toBe("learner_exams");
    expect(ASSESSMENT_EXAM_CHANGED_PRODUCER).toBe("kpss-exams-api");
    expect(ASSESSMENT_EXAM_CHANGED_V1_CONTRACT_MAJOR).toBe(1);
    expect(ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION).toBe("1.0.0");

    const entries = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name === "assessment.exam.changed");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "event", version: 1, eventType: "assessment.exam.changed", envelopeMajor: 1, schemaId: EVENT_ID });
    expect(entries[0].defs).toEqual([
      "AssessmentExamChangedAggregateType",
      "AssessmentExamChangedEnvelopeVersion",
      "AssessmentExamChangedEvent",
      "AssessmentExamChangedEventType",
      "AssessmentExamLiveState",
      "AssessmentExamState",
      "AssessmentExamSubjectResult",
      "AssessmentExamTombstone",
      "AssessmentExamType",
    ]);
  });

  it("the manifest carries the snapshot query as a version-1 internal query", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "assessment.getExamSnapshot");
    expect(entry).toMatchObject({ kind: "query", version: 1, schemaId: QUERY_ID });
    expect(entry?.defs).toEqual(["GetAssessmentExamSnapshotFailureCode", "GetAssessmentExamSnapshotRequest", "GetAssessmentExamSnapshotResponse"]);
    expect(String(entry?.transport)).toMatch(/^GET \/v1\/internal\/exams\/snapshot\?userId=&cursor=&limit=/);
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of [
      "AssessmentExamChangedEvent",
      "AssessmentExamState",
      "AssessmentExamLiveState",
      "AssessmentExamTombstone",
      "AssessmentExamSubjectResult",
      "GetAssessmentExamSnapshotRequest",
      "GetAssessmentExamSnapshotResponse",
    ]) {
      expect(ts, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(ts).toContain("export type AssessmentExamChangedEventType = 'assessment.exam.changed';");
    expect(ts).toContain("export type AssessmentExamChangedAggregateType = 'learner_exams';");
    expect(ts).toContain("export type GetAssessmentExamSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';");
    expect(ts).toContain("export type AssessmentExamType = 'genel_deneme' | 'gy_brans' | 'gk_brans' | 'konu_denemesi';");
    // the oneOf renders as a discriminated union in TypeScript
    expect(ts).toContain("export type AssessmentExamState1 = AssessmentExamLiveState | AssessmentExamTombstone;");
    expect(ts).toMatch(/deleted: false;/);
    expect(ts).toMatch(/deleted: true;/);

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    for (const cls of ["AssessmentExamState", "AssessmentExamLiveState", "AssessmentExamTombstone", "AssessmentExamSubjectResult", "GetAssessmentExamSnapshotResponse"]) {
      expect(kt, cls).toMatch(new RegExp(`data class ${cls}\\(`));
    }
    expect(kt).toMatch(/enum class AssessmentExamType\(/);

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type AssessmentExamState struct/);
    expect(go).toMatch(/type AssessmentExamLiveState struct/);
    expect(go).toMatch(/type AssessmentExamTombstone struct/);
    expect(go).toMatch(/type GetAssessmentExamSnapshotResponse struct/);
    expect(go).toContain('= "konu_denemesi"');
    // the flat payload record makes every live-only field optional; the net score is a float
    expect(go).toMatch(/Date\s+\*string\s+`json:"date,omitempty"`/);
    expect(go).toMatch(/Net\s+float64\s+`json:"net"`/);

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const cls of [
      "AssessmentExamChangedEvent",
      "AssessmentExamState",
      "AssessmentExamLiveState",
      "AssessmentExamTombstone",
      "AssessmentExamSubjectResult",
      "AssessmentExamType",
      "GetAssessmentExamSnapshotRequest",
      "GetAssessmentExamSnapshotResponse",
      "GetAssessmentExamSnapshotFailureCode",
    ]) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`(class|enum) ${cls}\\b`));
    }
  });

  it("the runtime surface is reachable through the @kpss/contracts barrel", () => {
    expect(contracts.ASSESSMENT_EXAM_CHANGED_EVENT_TYPE).toBe("assessment.exam.changed");
    expect(contracts.validateAssessmentExamChangedEvent).toBe(validateAssessmentExamChangedEvent);
    expect(contracts.isAssessmentExamState).toBe(isAssessmentExamState);
    expect(contracts.isAssessmentExamLiveState).toBe(isAssessmentExamLiveState);
    expect(contracts.isAssessmentExamTombstone).toBe(isAssessmentExamTombstone);
    expect(contracts.isAssessmentExamSnapshotRequest).toBe(isAssessmentExamSnapshotRequest);
    expect(contracts.isAssessmentExamSnapshotResponse).toBe(isAssessmentExamSnapshotResponse);
    expect(contracts.compareAssessmentSubjectIds).toBe(compareAssessmentSubjectIds);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-M — assessment.exam.changed v1: the ACTUAL compiled schema validator", () => {
  it("accepts every golden live exam and every golden tombstone as the payload of an event", async () => {
    const v = await validators();
    expect(golden.contract).toMatch(/assessment\.exam\.changed/);
    expect(golden.validExams.length).toBeGreaterThanOrEqual(3);
    expect(golden.validTombstones.length).toBeGreaterThanOrEqual(1);
    for (const g of golden.validExams) {
      expect(v.live(g.exam), g.name).toBe(true);
      expect(v.tombstone(g.exam), g.name).toBe(false);
      expect(v.state(g.exam), g.name).toBe(true);
      expect(v.event(validEvent({}, clone(g.exam))), g.name).toBe(true);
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
    const state = eventSchema.$defs.AssessmentExamState;
    expect(state.oneOf).toEqual([{ $ref: "#/$defs/AssessmentExamLiveState" }, { $ref: "#/$defs/AssessmentExamTombstone" }]);
    expect(state.required).toEqual(["userId", "examId", "deleted"]);
    expect(eventSchema.$defs.AssessmentExamLiveState.properties?.deleted).toMatchObject({ type: "boolean", const: false });
    expect(eventSchema.$defs.AssessmentExamTombstone.properties?.deleted).toMatchObject({ type: "boolean", const: true });
    // deleted:true carries ONLY the identity; deleted:false carries EVERYTHING
    expect(v.state(tombstone({ date: "2026-11-08" }))).toBe(false);
    expect(v.state(tombstone({ subjectResults: [] }))).toBe(false);
    expect(v.state(exam({ deleted: true }))).toBe(false);
    expect(v.state({ ...tombstone(), deleted: false })).toBe(false);
    for (const field of LIVE_FIELDS.filter((f) => !TOMBSTONE_FIELDS.includes(f))) {
      expect(v.state(tombstone({ [field]: exam()[field] })), `tombstone + ${field}`).toBe(false);
    }
    for (const field of TOMBSTONE_FIELDS) expect(v.state(withoutKey(tombstone(), field)), `tombstone - ${field}`).toBe(false);
  });

  it("aggregateVersion is REQUIRED and an integer >= 1 (the learner exams stream sequence)", async () => {
    const v = await validators();
    expect(v.event(withoutKey(validEvent(), "aggregateVersion"))).toBe(false);
    for (const bad of [0, -1, 1.5, "1", null]) expect(v.event(validEvent({ aggregateVersion: bad })), String(bad)).toBe(false);
    for (const good of [1, 2, 41428, Number.MAX_SAFE_INTEGER]) expect(v.event(validEvent({ aggregateVersion: good })), String(good)).toBe(true);
  });

  it("aggregateId is a UUID; aggregateType is exactly learner_exams; aggregateId === payload.userId is NOT schema-expressible", async () => {
    const v = await validators();
    expect(v.event(validEvent({ aggregateId: "not-a-uuid" }))).toBe(false);
    expect(v.event(validEvent({ aggregateType: "learner_planner_days" }))).toBe(false);
    expect(v.event(validEvent({ aggregateType: "exam" }))).toBe(false);
    expect(v.event(validEvent({ aggregateId: OTHER_USER }))).toBe(true);
    expect(validateAssessmentExamChangedEvent(validEvent({ aggregateId: OTHER_USER }))).toBe(true);
    expect(JSON.stringify(eventSchema)).toMatch(/It always equals `payload\.userId` \(a cross-field rule JSON Schema cannot express/);
  });

  it("the discriminants and the envelope major are exact (2.x is not v1)", async () => {
    const v = await validators();
    expect(v.event(validEvent({ type: "assessment.exam.deleted" }))).toBe(false);
    expect(v.event(validEvent({ type: "planner.day.changed" }))).toBe(false);
    expect(v.event(validEvent({ version: "2.0.0" }))).toBe(false);
    expect(v.event(validEvent({ version: "1.7.3" }))).toBe(true);
    expect(eventSchema.$defs.AssessmentExamChangedEnvelopeVersion.pattern).toBe("^1\\.\\d+\\.\\d+$");
  });

  it("every live field and every subject-result field is REQUIRED", async () => {
    const v = await validators();
    for (const field of LIVE_FIELDS) expect(v.event(validEvent({}, withoutKey(exam(), field))), `missing exam.${field}`).toBe(false);
    for (const field of SUBJECT_RESULT_FIELDS) {
      const e = exam();
      (e.subjectResults as Json[])[0] = withoutKey((e.subjectResults as Json[])[0], field);
      expect(v.event(validEvent({}, e)), `missing subjectResult.${field}`).toBe(false);
    }
  });

  it("REJECTS every golden rejected exam and every golden rejected payload state", async () => {
    const v = await validators();
    for (const [name, e] of rejectedExams()) {
      expect(v.state(e), name).toBe(false);
      expect(v.event(validEvent({}, e)), name).toBe(false);
    }
    for (const r of golden.rejectedStates) {
      expect(v.state(r.state), r.name).toBe(false);
      expect(v.event(validEvent({}, clone(r.state))), r.name).toBe(false);
    }
  });

  it("additionalProperties: live state, tombstone and subject result are CLOSED — every forbidden exams column is rejected", async () => {
    const v = await validators();
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(v.state(exam({ [forbidden]: "x" })), `exam.${forbidden}`).toBe(false);
      expect(v.state(tombstone({ [forbidden]: "x" })), `tombstone.${forbidden}`).toBe(false);
      expect(v.state(exam({}, { [forbidden]: "x" })), `subjectResult.${forbidden}`).toBe(false);
    }
    expect(v.state(exam({ anything: 1 }))).toBe(false);
    expect(v.tombstone(tombstone({ anything: 1 }))).toBe(false);
    expect(v.subjectResult(subjectResult({ anything: 1 }))).toBe(false);
    // …while the ENVELOPE stays open (tolerant reader)
    expect(v.event(validEvent({ someFutureEnvelopeField: "x" }))).toBe(true);
  });

  it("enforces the owner-column limits exactly at the boundaries", async () => {
    const v = await validators();
    const cases: Array<[string, Json, boolean]> = [
      ["totalQuestions 1", exam({ totalQuestions: 1 }), true],
      ["totalQuestions 32767", exam({ totalQuestions: 32767 }), true],
      ["totalQuestions 0", exam({ totalQuestions: 0 }), false],
      ["totalQuestions 32768", exam({ totalQuestions: 32768 }), false],
      ["totalQuestions -1", exam({ totalQuestions: -1 }), false],
      ["0 subject results", exam({ subjectResults: [] }), true],
      ["64 subject results", exam({ subjectResults: orderedResults(64) }), true],
      ["65 subject results", exam({ subjectResults: orderedResults(65) }), false],
      ["subjectId 1 char", exam({}, { subjectId: "a" }), true],
      ["subjectId 128 chars", exam({}, { subjectId: "a".repeat(128) }), true],
      ["subjectId 129 chars", exam({}, { subjectId: "a".repeat(129) }), false],
      ["subjectId 128 astral code points", exam({}, { subjectId: "\u{1F600}".repeat(128) }), true],
      ["subjectId 129 astral code points", exam({}, { subjectId: "\u{1F600}".repeat(129) }), false],
      ["subjectId 128 Turkish chars", exam({}, { subjectId: "ğ".repeat(128) }), true],
      ["subjectId empty", exam({}, { subjectId: "" }), false],
      ["correct 0", exam({}, { correct: 0 }), true],
      ["correct 32767", exam({}, { correct: 32767 }), true],
      ["correct 32768", exam({}, { correct: 32768 }), false],
      ["wrong -1", exam({}, { wrong: -1 }), false],
      ["blank 32767", exam({}, { blank: 32767 }), true],
      ["blank 2.5", exam({}, { blank: 2.5 }), false],
      ["net -999.99", exam({}, { net: -999.99 }), true],
      ["net 999.99", exam({}, { net: 999.99 }), true],
      ["net 1000", exam({}, { net: 1000 }), false],
      ["net -1000", exam({}, { net: -1000 }), false],
      ["net 0.29", exam({}, { net: 0.29 }), true],
      ["net 13.125", exam({}, { net: 13.125 }), false],
      ["net integer", exam({}, { net: 13 }), true],
      ["leap day 2028", exam({ date: "2028-02-29" }), true],
      ["no leap day 2026", exam({ date: "2026-02-29" }), false],
      ["createdAt no fraction", exam({ createdAt: "2026-11-08T17:42:05Z" }), true],
      ["createdAt 1 fraction digit", exam({ createdAt: "2026-11-08T17:42:05.1Z" }), true],
      ["createdAt 6 fraction digits", exam({ createdAt: "2026-11-08T17:42:05.123456Z" }), true],
      ["createdAt 7 fraction digits", exam({ createdAt: "2026-11-08T17:42:05.1234567Z" }), false],
      ["createdAt offset", exam({ createdAt: "2026-11-08T17:42:05+00:00" }), false],
      ["createdAt space separator", exam({ createdAt: "2026-11-08 17:42:05Z" }), false],
      ["createdAt 23:59:59", exam({ createdAt: "2026-12-31T23:59:59.999999Z" }), true],
      ["createdAt leap second", exam({ createdAt: "2026-12-31T23:59:60Z" }), false],
      ["createdAt Feb 29 2026", exam({ createdAt: "2026-02-29T10:00:00Z" }), false],
      ["createdAt Feb 29 2028", exam({ createdAt: "2028-02-29T10:00:00Z" }), true],
    ];
    for (const [label, e, expected] of cases) expect(v.state(e), label).toBe(expected);
    expect(eventSchema.$defs.AssessmentExamLiveState.properties?.subjectResults?.maxItems).toBe(ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS);
  });

  it("enums are EXACTLY the Exams ExamTypeDto set and equal the exported runtime constants", async () => {
    const v = await validators();
    expect(eventSchema.$defs.AssessmentExamType.enum).toEqual(["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"]);
    expect([...ASSESSMENT_EXAM_TYPES]).toEqual(["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"]);
    for (const type of ASSESSMENT_EXAM_TYPES) expect(v.state(exam({ type })), type).toBe(true);
    for (const bad of ["GENEL_DENEME", "", "deneme", null]) expect(v.state(exam({ type: bad })), String(bad)).toBe(false);
  });

  it("the field sets are EXACTLY the declared projection state, closed, with the owner-column limits", () => {
    const state = eventSchema.$defs.AssessmentExamState;
    const live = eventSchema.$defs.AssessmentExamLiveState;
    const tomb = eventSchema.$defs.AssessmentExamTombstone;
    const sr = eventSchema.$defs.AssessmentExamSubjectResult;
    expect(Object.keys(live.properties ?? {})).toEqual(LIVE_FIELDS);
    expect(live.required).toEqual(LIVE_FIELDS);
    expect(live.additionalProperties).toBe(false);
    expect(Object.keys(tomb.properties ?? {})).toEqual(TOMBSTONE_FIELDS);
    expect(tomb.required).toEqual(TOMBSTONE_FIELDS);
    expect(tomb.additionalProperties).toBe(false);
    expect(Object.keys(sr.properties ?? {})).toEqual(SUBJECT_RESULT_FIELDS);
    expect(sr.required).toEqual(SUBJECT_RESULT_FIELDS);
    expect(sr.additionalProperties).toBe(false);
    // the flat payload record (for the language targets) declares exactly the live fields; its closure is the oneOf
    expect(Object.keys(state.properties ?? {})).toEqual(LIVE_FIELDS);
    expect(state.additionalProperties).toBeUndefined();
    // the flat record's field schemas equal the live state's, except that `deleted` is open there (the oneOf decides)
    for (const field of LIVE_FIELDS.filter((f) => f !== "deleted")) {
      const strip = (n: SchemaNode | undefined): Json => {
        const c = clone((n ?? {}) as Json);
        delete c.description;
        return c;
      };
      expect(strip(state.properties?.[field]), field).toEqual(strip(live.properties?.[field]));
    }
    expect([...ASSESSMENT_EXAM_LIVE_STATE_FIELDS]).toEqual(LIVE_FIELDS);
    expect([...ASSESSMENT_EXAM_TOMBSTONE_FIELDS]).toEqual(TOMBSTONE_FIELDS);
    expect([...ASSESSMENT_EXAM_SUBJECT_RESULT_FIELDS]).toEqual(SUBJECT_RESULT_FIELDS);
    for (const forbidden of FORBIDDEN_FIELDS) {
      for (const d of [state, live, tomb, sr]) expect(Object.keys(d.properties ?? {}), forbidden).not.toContain(forbidden);
    }
    // spec §2.1 / §4.1: the owner's column widths
    expect(sr.properties?.subjectId).toMatchObject({ type: "string", minLength: 1, maxLength: 128 });
    for (const count of ["correct", "wrong", "blank"]) expect(sr.properties?.[count], count).toMatchObject({ type: "integer", minimum: 0, maximum: 32767 });
    expect(sr.properties?.net).toMatchObject({ type: "number", minimum: -999.99, maximum: 999.99, multipleOf: 0.01 });
    expect(live.properties?.totalQuestions).toMatchObject({ type: "integer", minimum: 1, maximum: 32767 });
    expect(live.properties?.createdAt).toMatchObject({ type: "string", format: "date-time" });
    expect([ASSESSMENT_SUBJECT_ID_MIN_LENGTH, ASSESSMENT_SUBJECT_ID_MAX_LENGTH]).toEqual([1, 128]);
    expect([ASSESSMENT_COUNT_MIN, ASSESSMENT_COUNT_MAX]).toEqual([0, 32767]);
    expect([ASSESSMENT_TOTAL_QUESTIONS_MIN, ASSESSMENT_TOTAL_QUESTIONS_MAX]).toEqual([1, 32767]);
    expect([ASSESSMENT_NET_MIN, ASSESSMENT_NET_MAX, ASSESSMENT_NET_FRACTION_DIGITS]).toEqual([-999.99, 999.99, 2]);
    expect(ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS).toBe(64);
    // no free-text string field anywhere: the only strings are ids, a date, a timestamp, an enum and the bounded subjectId
    const stringFields = Object.entries(live.properties ?? {}).filter(([, n]) => n.type === "string").map(([k]) => k);
    expect(stringFields).toEqual(["createdAt"]);
  });

  it("the contract states it does NOT use the R9 gap exception (a missing sequence is a GAP)", () => {
    const description = eventSchema.description;
    expect(description).toMatch(/does NOT use the §R9 self-contained-replacement exception/);
    expect(description).toMatch(/N\+2/);
    expect(description).toMatch(/MUST treat N\+1 as MISSING \(a GAP\)/);
    expect(description).toMatch(/assessment\.getExamSnapshot/);
    expect(description).toMatch(/TOMBSTONE/);
  });

  it("a worst-case event (64 subject results, 128 four-byte code points each) fits the shared 262144-byte envelope cap", async () => {
    const v = await validators();
    const worst = exam({
      totalQuestions: 32767,
      subjectResults: Array.from({ length: 64 }, (_, i) =>
        subjectResult({
          subjectId: String.fromCodePoint(0x10000 + i) + "\u{1F600}".repeat(127),
          correct: 32767,
          wrong: 32767,
          blank: 32767,
          net: -999.99,
        }),
      ),
      createdAt: "2026-11-08T17:42:05.123456Z",
    });
    const event = validEvent({ traceparent: `00-${"a".repeat(32)}-${"b".repeat(16)}-01` }, worst);
    expect(v.event(event)).toBe(true);
    expect(validateAssessmentExamChangedEvent(event)).toBe(true);
    const bytes = Buffer.byteLength(JSON.stringify(event), "utf8");
    expect(bytes).toBeGreaterThan(30_000); // it really is the multi-byte worst case
    expect(bytes).toBeLessThan(SHARED_ENVELOPE_CAP_BYTES / 4);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-M — net: a JSON number with at most two decimals within NUMERIC(5,2)", () => {
  it("every golden valid net is accepted and every golden rejected net refused — by Ajv AND by the predicate", async () => {
    const v = await validators();
    for (const net of golden.validNets) {
      expect(v.subjectResult(subjectResult({ net })), String(net)).toBe(true);
      expect(isAssessmentNet(net), String(net)).toBe(true);
    }
    for (const net of golden.rejectedNets) {
      expect(v.subjectResult(subjectResult({ net })), String(net)).toBe(false);
      expect(isAssessmentNet(net), String(net)).toBe(false);
    }
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, "1.00", null, undefined]) {
      expect(isAssessmentNet(bad), String(bad)).toBe(false);
    }
  });

  it("EVERY cent value of NUMERIC(5,2) (-999.99..999.99, as the producer reads the numeric text) is accepted by both", async () => {
    const v = await validators();
    const values = everyCentValue();
    expect(values).toHaveLength(199_999);
    let ajvRejected = 0;
    let predicateRejected = 0;
    for (const net of values) {
      if (!v.subjectResult({ subjectId: "s", correct: 0, wrong: 0, blank: 0, net })) ajvRejected += 1;
      if (!isAssessmentNet(net)) predicateRejected += 1;
    }
    expect(ajvRejected).toBe(0);
    expect(predicateRejected).toBe(0);
  });

  it("a third decimal is refused by both at every magnitude", async () => {
    const v = await validators();
    for (const net of [0.001, 0.009, 1.001, 12.345, 99.999, 500.005, 999.981, -0.001, -12.345, -999.989]) {
      expect(v.subjectResult(subjectResult({ net })), String(net)).toBe(false);
      expect(isAssessmentNet(net), String(net)).toBe(false);
    }
  });

  it("DOCUMENTED DIFFERENCE: Ajv checks multipleOf 0.01 with a float tolerance; the predicate is exact (0.1 + 0.2 is not a two-decimal number)", async () => {
    const v = await validators();
    const sum = 0.1 + 0.2;
    expect(JSON.stringify(sum)).toBe("0.30000000000000004"); // what would go on the wire
    expect(v.subjectResult(subjectResult({ net: sum }))).toBe(true); // tolerance-based schema check
    expect(isAssessmentNet(sum)).toBe(false); // exact rule
    expect(isAssessmentNet(Number("0.30"))).toBe(true);
    expect(JSON.stringify(eventSchema.$defs.AssessmentExamSubjectResult.properties?.net?.description)).toMatch(/necessarily checked with a tolerance/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-M — subjectResults: ordered by subjectId (code point order) and unique — producer guarantees the predicates check", () => {
  it("compareAssessmentSubjectIds is Unicode CODE POINT order (PostgreSQL COLLATE \"C\"), not UTF-16 code-unit order", () => {
    expect(compareAssessmentSubjectIds("a", "b")).toBeLessThan(0);
    expect(compareAssessmentSubjectIds("b", "a")).toBeGreaterThan(0);
    expect(compareAssessmentSubjectIds("a", "a")).toBe(0);
    expect(compareAssessmentSubjectIds("a", "ab")).toBeLessThan(0);
    expect(compareAssessmentSubjectIds("ab", "a")).toBeGreaterThan(0);
    expect(compareAssessmentSubjectIds("", "a")).toBeLessThan(0);
    expect(compareAssessmentSubjectIds("Z", "a")).toBeLessThan(0); // upper case sorts first (byte order, no locale)
    expect(compareAssessmentSubjectIds("turkce", "ğ")).toBeLessThan(0);
    // U+FF5E (BMP, high) vs U+1F600 (astral): code point order puts U+FF5E first; UTF-16 `<` would not
    const bmpHigh = "～";
    const astral = "\u{1F600}";
    expect(compareAssessmentSubjectIds(bmpHigh, astral)).toBeLessThan(0);
    expect(astral < bmpHigh).toBe(true); // the UTF-16 comparison the producer must NOT use
    // the UTF-8 byte order agrees with code point order
    expect(Buffer.compare(Buffer.from(bmpHigh, "utf8"), Buffer.from(astral, "utf8"))).toBeLessThan(0);
  });

  it("every golden producer-guarantee violation is ACCEPTED by the JSON Schema and REJECTED by the predicates", async () => {
    const v = await validators();
    expect(golden.producerGuaranteeViolations.length).toBeGreaterThanOrEqual(3);
    for (const g of golden.producerGuaranteeViolations) {
      const e = exam({ subjectResults: clone(g.subjectResults) });
      expect(v.state(e), g.name).toBe(true); // JSON Schema cannot express order / uniqueness by a member key
      expect(isAssessmentExamSubjectResults(g.subjectResults), g.name).toBe(false);
      expect(isAssessmentExamLiveState(e), g.name).toBe(false);
      expect(isAssessmentExamState(e), g.name).toBe(false);
      expect(validateAssessmentExamChangedEvent(validEvent({}, e)), g.name).toBe(false);
      expect(isAssessmentExamSnapshotResponse({ userId: e.userId, streamSequence: 1, exams: [e], nextCursor: null }), g.name).toBe(false);
    }
  });

  it("strictly ascending lists are accepted (including astral ids ordered by code point)", () => {
    expect(isAssessmentExamSubjectResults([])).toBe(true);
    expect(isAssessmentExamSubjectResults(orderedResults(64))).toBe(true);
    expect(isAssessmentExamSubjectResults(orderedResults(65))).toBe(false);
    const ids = ["Tarih", "a", "matematik", "turkce", "ğ", "～", "\u{1F600}"];
    expect([...ids].sort(compareAssessmentSubjectIds)).toEqual(ids);
    expect(isAssessmentExamSubjectResults(ids.map((subjectId) => subjectResult({ subjectId })))).toBe(true);
    expect(isAssessmentExamSubjectResults([...ids].reverse().map((subjectId) => subjectResult({ subjectId })))).toBe(false);
    // the UTF-16 sort order (astral before U+FF5E) is NOT the wire order
    expect(isAssessmentExamSubjectResults(["\u{1F600}", "～"].map((subjectId) => subjectResult({ subjectId })))).toBe(false);
    for (const g of golden.validExams) expect(isAssessmentExamSubjectResults(g.exam.subjectResults), g.name).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-M — the hand-written predicates agree with the RESOLVED schemas (parity lock)", () => {
  /** Fixtures whose subject results honour the producer guarantees — on them predicate and schema must agree exactly. */
  function eventFixtures(): Json[] {
    const fixtures: Json[] = [
      ...validStates().map((s) => validEvent({}, s)),
      ...rejectedExams().map(([, e]) => validEvent({}, e)),
      ...golden.rejectedStates.map((r) => validEvent({}, clone(r.state))),
      validEvent({ aggregateVersion: 7 }),
      withoutKey(validEvent(), "aggregateVersion"),
      validEvent({ aggregateVersion: 0 }),
      validEvent({ aggregateVersion: 2.5 }),
      validEvent({ aggregateType: "learner_planner_days" }),
      validEvent({ aggregateId: "nope" }),
      validEvent({ aggregateId: OTHER_USER }),
      validEvent({ type: "planner.day.changed" }),
      validEvent({ version: "2.0.0" }),
      validEvent({ version: "1.2.3" }),
      validEvent({ someFutureEnvelopeField: true }),
      validEvent({ payload: null }),
      validEvent({ payload: [] }),
      validEvent({ payload: "deleted" }),
      validEvent({}, exam({ subjectResults: orderedResults(64) })),
      validEvent({}, exam({ subjectResults: orderedResults(65) })),
      // single-result lists keep the producer order guarantee while exercising the subjectId bounds
      validEvent({}, exam({ subjectResults: [subjectResult({ subjectId: "\u{1F600}".repeat(128) })] })),
      validEvent({}, exam({ subjectResults: [subjectResult({ subjectId: "\u{1F600}".repeat(129) })] })),
      validEvent({}, exam({}, { subjectId: "a".repeat(128) })),
      validEvent({}, exam({}, { subjectId: "a".repeat(129) })),
      validEvent({}, exam({}, { net: 999.99 })),
      validEvent({}, exam({}, { net: 999.995 })),
      validEvent({}, exam({}, { net: -0.01 })),
      validEvent({}, exam({}, { correct: 32768 })),
      validEvent({}, exam({ totalQuestions: 32767 })),
      validEvent({}, exam({ date: "2026-02-29" })),
      validEvent({}, exam({ createdAt: "2026-11-08T17:42:05.123456Z" })),
      validEvent({}, exam({ createdAt: "2026-11-08T17:42:05.1234567Z" })),
      validEvent({}, exam({ createdAt: "2026-04-31T10:00:00Z" })),
      validEvent({}, exam({ createdAt: "2026-11-08T17:60:05Z" })),
      validEvent({}, exam({ subjectResults: [subjectResult(), "not-a-result"] })),
      validEvent({}, tombstone({ deleted: false })),
      validEvent({}, tombstone({ totalQuestions: 1 })),
    ];
    for (const field of LIVE_FIELDS) fixtures.push(validEvent({}, withoutKey(exam(), field)));
    for (const field of TOMBSTONE_FIELDS) fixtures.push(validEvent({}, withoutKey(tombstone(), field)));
    for (const field of SUBJECT_RESULT_FIELDS) {
      const e = exam();
      (e.subjectResults as Json[])[0] = withoutKey((e.subjectResults as Json[])[0], field);
      fixtures.push(validEvent({}, e));
    }
    for (const forbidden of FORBIDDEN_FIELDS) {
      fixtures.push(validEvent({}, exam({ [forbidden]: "x" })));
      fixtures.push(validEvent({}, tombstone({ [forbidden]: "x" })));
      fixtures.push(validEvent({}, exam({}, { [forbidden]: "x" })));
    }
    for (const net of [...golden.validNets, ...golden.rejectedNets]) fixtures.push(validEvent({}, exam({}, { net })));
    return fixtures;
  }

  it("validateAssessmentExamChangedEvent agrees with the Ajv validator for every fixture", async () => {
    const v = await validators();
    const fixtures = eventFixtures();
    expect(fixtures.length).toBeGreaterThan(150);
    let accepted = 0;
    for (const f of fixtures) {
      const expected = Boolean(v.event(f));
      if (expected) accepted += 1;
      expect(validateAssessmentExamChangedEvent(f), JSON.stringify(f).slice(0, 300)).toBe(expected);
    }
    expect(accepted).toBeGreaterThan(25);
    expect(fixtures.length - accepted).toBeGreaterThan(100);
    const base = validEvent();
    expect(validateAssessmentExamChangedEvent({ ...base, causationId: base.eventId })).toBe(false);
    expect(validateAssessmentExamChangedEvent(base)).toBe(true);
  });

  it("isAssessmentExamState / LiveState / Tombstone / SubjectResult agree with the Ajv validators", async () => {
    const v = await validators();
    const states: unknown[] = [
      ...validStates(),
      ...rejectedExams().map(([, e]) => e),
      ...golden.rejectedStates.map((r) => r.state),
      null,
      [],
      "exam",
      true,
      exam({ subjectResults: {} }),
    ];
    for (const s of states) {
      const label = JSON.stringify(s)?.slice(0, 200);
      expect(isAssessmentExamState(s), label).toBe(Boolean(v.state(s)));
      expect(isAssessmentExamLiveState(s), label).toBe(Boolean(v.live(s)));
      expect(isAssessmentExamTombstone(s), label).toBe(Boolean(v.tombstone(s)));
    }
    const results: unknown[] = [
      subjectResult(),
      subjectResult({ subjectId: "" }),
      subjectResult({ subjectId: "a".repeat(128) }),
      subjectResult({ net: 0.29 }),
      subjectResult({ net: 0.291 }),
      subjectResult({ correct: -1 }),
      subjectResult({ examId: "x" }),
      withoutKey(subjectResult(), "net"),
      withoutKey(subjectResult(), "blank"),
      null,
      [],
    ];
    for (const r of results) expect(isAssessmentExamSubjectResult(r), JSON.stringify(r)).toBe(Boolean(v.subjectResult(r)));
  });

  it("isAssessmentUtcTimestamp agrees with the schema's createdAt (pattern + format date-time)", async () => {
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
      "2026-13-01T00:00:00Z",
      "2026-00-10T00:00:00Z",
      "0001-01-01T00:00:00Z",
      "2026-11-08",
      "",
    ];
    for (const createdAt of stamps) {
      expect(isAssessmentUtcTimestamp(createdAt), createdAt).toBe(Boolean(v.live(exam({ createdAt }))));
    }
    expect(isAssessmentUtcTimestamp(1)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-M — assessment.getExamSnapshot v1: the ACTUAL compiled schema validators", () => {
  const USER = "00000000-0000-4000-8000-0000000c0001";
  const response = (o: Json = {}): Json => ({ userId: USER, streamSequence: 0, exams: [exam()], nextCursor: null, ...o });

  it("the request: userId is a REQUIRED strict UUID; cursor (1–512) and limit (1–100) are optional", async () => {
    const v = await validators();
    for (const r of golden.validSnapshotRequests) expect(v.request(r), JSON.stringify(r)).toBe(true);
    for (const r of golden.rejectedSnapshotRequests) expect(v.request(r), JSON.stringify(r)).toBe(false);
    expect(v.request({ userId: USER, cursor: "a".repeat(512) })).toBe(true);
    expect(v.request({ userId: USER, cursor: "a".repeat(513) })).toBe(false);
    const limit = querySchema.$defs.GetAssessmentExamSnapshotRequest.properties?.limit;
    expect(limit?.minimum).toBe(1);
    expect(limit?.maximum).toBe(100);
    expect([ASSESSMENT_EXAM_SNAPSHOT_MIN_LIMIT, ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT]).toEqual([1, 100]);
    expect(isAssessmentExamSnapshotLimit(1)).toBe(true);
    expect(isAssessmentExamSnapshotLimit(50)).toBe(true); // the read-api fetcher's page size (spec §4.1)
    expect(isAssessmentExamSnapshotLimit(100)).toBe(true);
    expect(isAssessmentExamSnapshotLimit(0)).toBe(false);
    expect(isAssessmentExamSnapshotLimit(101)).toBe(false);
  });

  it("the response: userId, streamSequence (>= 0), exams (<= 100 LIVE exams) and a nullable nextCursor are all required", async () => {
    const v = await validators();
    expect(v.response(response())).toBe(true);
    expect(v.response(response({ streamSequence: 41428, nextCursor: "opaque" }))).toBe(true);
    expect(v.response(response({ exams: [] }))).toBe(true);
    expect(v.response(response({ exams: golden.validExams.map((g) => g.exam) }))).toBe(true);
    expect(v.response(response({ exams: Array.from({ length: 100 }, () => exam()) }))).toBe(true);
    expect(v.response(response({ exams: Array.from({ length: 101 }, () => exam()) }))).toBe(false);
    for (const r of golden.rejectedSnapshotResponses) expect(v.response(r), JSON.stringify(r)).toBe(false);
    for (const field of ["userId", "streamSequence", "exams", "nextCursor"]) {
      expect(v.response(withoutKey(response(), field)), `missing ${field}`).toBe(false);
    }
    // a snapshot never carries a tombstone, nor a closed-object violation
    for (const g of golden.validTombstones) expect(v.response(response({ exams: [g.tombstone] })), g.name).toBe(false);
    expect(v.response(response({ exams: [exam({ name: "x" })] }))).toBe(false);
    // the response object itself stays open (tolerant reader)
    expect(v.response(response({ someFutureField: 1 }))).toBe(true);
  });

  it("a snapshot exam IS the live event payload type (one shared AssessmentExamLiveState def)", () => {
    const exams = querySchema.$defs.GetAssessmentExamSnapshotResponse.properties?.exams;
    expect(exams?.items?.$ref).toBe(`${EVENT_ID}#/$defs/AssessmentExamLiveState`);
    expect(exams?.maxItems).toBe(ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT);
  });

  it("SNAPSHOT_STALE and INVALID_CURSOR are typed query outcomes — and the neutral contract bakes in NO HTTP status", async () => {
    const v = await validators();
    expect(querySchema.$defs.GetAssessmentExamSnapshotFailureCode.enum).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
    expect([...ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES]).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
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
    for (const r of requests) expect(isAssessmentExamSnapshotRequest(r), JSON.stringify(r)).toBe(Boolean(v.request(r)));
    const responses: unknown[] = [
      response(),
      response({ exams: [] }),
      response({ nextCursor: "opaque" }),
      response({ exams: golden.validExams.map((g) => g.exam) }),
      response({ exams: Array.from({ length: 101 }, () => exam()) }),
      response({ exams: [exam({ updatedAt: "x" })] }),
      response({ exams: [tombstone()] }),
      response({ exams: "x" }),
      response({ nextCursor: undefined }),
      response({ userId: "x" }),
      response({ someFutureField: 1 }),
      ...golden.rejectedSnapshotResponses,
      null,
    ];
    for (const r of responses) expect(isAssessmentExamSnapshotResponse(r), JSON.stringify(r).slice(0, 200)).toBe(Boolean(v.response(r)));
  });

  it("the query is INTERNAL / system-caller only and bound to the internal route (never a browser or BFF route)", () => {
    const transport = String(querySchema["x-contract"].transport);
    expect(transport).toMatch(/^GET \/v1\/internal\/exams\/snapshot\?userId=&cursor=&limit=/);
    expect(transport).toMatch(/internal service-authenticated callers only/);
    expect(transport).toMatch(/caller `read-api` registered in EXAMS_SERVICE_AUTH_CALLERS_JSON/);
    expect(transport).toMatch(/never a browser, BFF or end-user route/);
    const description = querySchema.description;
    expect(description).toMatch(/INTERNAL \/ system-caller only/);
    expect(description).toMatch(/SNAPSHOT_STALE/);
    expect(description).toMatch(/W = 0/);
    expect(description).toMatch(/REPEATABLE READ/);
    expect(description).toMatch(/an exam is never split across pages/);
    expect(description).toMatch(/`date` descending, then `createdAt` descending, then `examId` ascending/);
    expect(description).toMatch(/live exams only: a deleted exam is simply absent \(no tombstones\)/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-M — scope fences", () => {
  it("neither schema declares a preparation id, a free-text field, a duration or an updated-at timestamp", () => {
    for (const doc of [eventSchema, querySchema]) {
      const names = Object.values(doc.$defs).flatMap((d) => [...Object.keys(d.properties ?? {}), ...(d.required ?? [])]);
      for (const forbidden of FORBIDDEN_FIELDS) expect(names, forbidden).not.toContain(forbidden);
      expect(names.some((n) => /prepar/i.test(n))).toBe(false);
      expect(names.some((n) => /topic/i.test(n))).toBe(false);
    }
  });

  it("the golden vectors use only synthetic identifiers", async () => {
    const raw = await readFile(GOLDEN, "utf8");
    const uuids = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [];
    expect(uuids.length).toBeGreaterThan(5);
    for (const u of uuids) expect(u.startsWith("00000000-0000-4000-8000-0000000"), u).toBe(true);
  });
});
