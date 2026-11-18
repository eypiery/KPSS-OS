/**
 * @fileoverview W4-A — the Progress study-session PROJECTION SOURCE CONTRACT
 * (MIGRATION_ROADMAP §M14 Step 1; PLATFORM_ARCHITECTURE §C9/§C10/§R8–§R10):
 *
 *   - `study.session.changed` v1  — the ordered, state-after projection-source event;
 *   - `progress.getStudySessionSnapshot` v1 — the paginated user-scoped source snapshot.
 *
 * Contract-level proofs only: registration, generation, the ACTUAL Ajv-compiled schema validators, the
 * hand-written runtime predicates parity-locked to those validators, the field-set / fence scans, and the
 * byte-integrity pins of the accepted published `study.session.completed` v1 / v2 schemas. The Progress
 * runtime behaviour (sequence allocation, write paths, snapshot, relay fence) is proven in
 * `services/progress-api/src/__tests__/study-session-source-contract.test.ts`.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { createEnrichedEventEnvelope } from "../events.js";
import {
  STUDY_SESSION_CHANGED_AGGREGATE_TYPE,
  STUDY_SESSION_CHANGED_EVENT_TYPE,
  STUDY_SESSION_CHANGED_V1_EVENT_VERSION,
  STUDY_SESSION_SNAPSHOT_FAILURE_CODES,
  isGetStudySessionSnapshotRequest,
  isGetStudySessionSnapshotResponse,
  isStudySessionChangedPayload,
  isStudySessionSnapshotItem,
  validateStudySessionChangedEvent,
} from "../study-session-changed-events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const EVENT = "events/study-session-changed.v1.json";
const EVENT_ID = "https://contracts.kpss-os.dev/schema/events/study-session-changed.v1.json";
const QUERY = "queries/progress.get-study-session-snapshot.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/progress.get-study-session-snapshot.v1.json";

const USER = "00000000-0000-4000-8000-0000000a0001";
const OTHER_USER = "00000000-0000-4000-8000-0000000a0002";
const SESSION = "00000000-0000-4000-8000-0000000a0003";
const EVENT_UUID = "00000000-0000-4000-8000-0000000a0004";

/** The declared projection-relevant state field set (event payload minus the event-only fields). */
const STATE_FIELDS = ["studySessionId", "date", "subjectId", "topicId", "questionCount", "correct", "wrong", "blank", "durationMin"];
const PAYLOAD_FIELDS = ["userId", "studySessionId", "deleted", "date", "subjectId", "topicId", "questionCount", "correct", "wrong", "blank", "durationMin"];

// sha256 of the ACCEPTED published schemas (LF-normalised). Published event contracts are immutable (§C12.1).
// v2: re-pinned by W7-C (WAVE7_EXECUTION_BRIEF §1 C20) after a description-only change of its `x-contract.source` text
// (the stale "outbox does NOT exist yet" claim -> the real M9.3 outbox path); no shape, `$defs` or payload byte changed.
const PINNED_PUBLISHED = {
  "events/study-session-completed.v1.json": "704a2f7c53ac129fa91ddba0f960d33000daf86be9090508206af9f017270e9b",
  "events/study-session-completed.v2.json": "ea2f7a3bfb8f48625077229ccc8066d7719d8b3a10d3da615f1b85bf104daa8c",
} as const;

type Json = Record<string, unknown>;
interface SchemaDoc {
  $id: string;
  "x-contract": Record<string, unknown>;
  $defs: Record<string, { properties?: Record<string, { $ref?: string; [k: string]: unknown }>; required?: string[]; enum?: string[]; [k: string]: unknown }>;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

/** The snapshot-item view of a payload: the same state fields without the event-only `userId` / `deleted`. */
function stateOnly(payload: Json): Json {
  const item: Json = { ...payload };
  delete item.userId;
  delete item.deleted;
  return item;
}

function statePayload(overrides: Json = {}): Json {
  return {
    userId: USER,
    studySessionId: SESSION,
    deleted: false,
    date: "2026-09-08",
    subjectId: "matematik",
    topicId: "temel-kavramlar",
    questionCount: 20,
    correct: 15,
    wrong: 3,
    blank: 2,
    durationMin: 40,
    ...overrides,
  };
}

/** A VALID study.session.changed v1 event, built by the real strict enriched factory. */
function validEvent(overrides: Json = {}, payloadOverrides: Json = {}): Json {
  const envelope = createEnrichedEventEnvelope({
    eventId: EVENT_UUID,
    type: STUDY_SESSION_CHANGED_EVENT_TYPE,
    version: STUDY_SESSION_CHANGED_V1_EVENT_VERSION,
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "corr-w4a-1",
    producer: "kpss-progress-api",
    payload: statePayload(payloadOverrides),
    aggregateType: STUDY_SESSION_CHANGED_AGGREGATE_TYPE,
    aggregateId: USER,
    aggregateVersion: 1,
    correlationId: "corr-w4a-1",
    causationId: null,
  });
  return { ...(envelope as unknown as Json), ...overrides };
}

let eventSchema: SchemaDoc;
let querySchema: SchemaDoc;

beforeAll(async () => {
  eventSchema = await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, EVENT));
  querySchema = await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, QUERY));
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — both contracts exist, are indexed, versioned and current", () => {
  it("both schemas are registered, reachable from index.json and covered by the registry", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(EVENT_ID)).toBe(true);
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();

    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    for (const [key, id, def] of [
      ["studySessionChangedEvent", EVENT_ID, "StudySessionChangedEvent"],
      ["getStudySessionSnapshotRequest", QUERY_ID, "GetStudySessionSnapshotRequest"],
      ["getStudySessionSnapshotResponse", QUERY_ID, "GetStudySessionSnapshotResponse"],
      ["getStudySessionSnapshotFailureCode", QUERY_ID, "GetStudySessionSnapshotFailureCode"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${id}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("study.session.changed is a NEW semantic event type at v1 — not a version of study.session.completed", () => {
    const x = eventSchema["x-contract"];
    expect(x.kind).toBe("event");
    expect(x.eventType).toBe("study.session.changed");
    expect(x.version).toBe(1);
    expect(x.envelopeMajor).toBe(1);
    expect(x.aggregateType).toBe("learner_study_sessions");
    expect(x.producer).toBe("kpss-progress-api");
    expect(x.eventType).not.toBe("study.session.completed");

    const changed = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name === "study.session.changed");
    expect(changed).toHaveLength(1);
    expect(changed[0].version).toBe(1);
    // …and `completed` still carries ITS two majors under its own unchanged type.
    const completed = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name === "study.session.completed");
    expect(completed.map((e) => e.version).sort()).toEqual([1, 2]);
  });

  it("the manifest carries the snapshot query as a version-1 query", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "progress.getStudySessionSnapshot");
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe("query");
    expect(entry?.version).toBe(1);
    expect(entry?.schemaId).toBe(QUERY_ID);
    expect(entry?.defs).toEqual([
      "GetStudySessionSnapshotFailureCode",
      "GetStudySessionSnapshotRequest",
      "GetStudySessionSnapshotResponse",
      "StudySessionSnapshotItem",
    ]);
  });

  it("every generated target is present, current, deterministic and orphan-free", async () => {
    const expected = await generateRelative();
    expect(await auditGenerated(expected)).toEqual([]);
    // deterministic: a second generation is byte-identical
    const again = await generateRelative();
    expect([...again.keys()].sort()).toEqual([...expected.keys()].sort());
    for (const [file, content] of expected) expect(again.get(file), file).toBe(content);
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of ["StudySessionChangedEvent", "StudySessionChangedPayload", "StudySessionSnapshotItem", "GetStudySessionSnapshotRequest", "GetStudySessionSnapshotResponse", "GetStudySessionSnapshotFailureCode"]) {
      expect(ts, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(ts).toContain("export type StudySessionChangedEventType = 'study.session.changed';");
    expect(ts).toContain("export type StudySessionChangedAggregateType = 'learner_study_sessions';");
    expect(ts).toContain("export type GetStudySessionSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';");

    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    expect(kt).toMatch(/data class StudySessionChangedPayload\(/);
    expect(kt).toMatch(/data class GetStudySessionSnapshotResponse\(/);
    expect(kt).toMatch(/enum class GetStudySessionSnapshotFailureCode\(/);

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type StudySessionChangedPayload struct/);
    expect(go).toMatch(/type GetStudySessionSnapshotResponse struct/);
    expect(go).toContain('= "SNAPSHOT_STALE"');
    expect(go).toContain('= "INVALID_CURSOR"');

    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const cls of ["StudySessionChangedEvent", "StudySessionChangedPayload", "StudySessionSnapshotItem", "GetStudySessionSnapshotRequest", "GetStudySessionSnapshotResponse", "GetStudySessionSnapshotFailureCode"]) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`(class|enum) ${cls}\\b`));
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — the accepted published study.session.completed v1 / v2 contracts are IMMUTABLE", () => {
  for (const [relpath, expectedHash] of Object.entries(PINNED_PUBLISHED)) {
    it(`${relpath} is byte-identical (LF-normalised sha256 pin)`, async () => {
      const raw = await readFile(path.join(SCHEMA_ROOT, relpath));
      const normalised = Buffer.from(raw.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
      expect(createHash("sha256").update(normalised).digest("hex")).toBe(expectedHash);
    });
  }

  it("the completed v2 envelope still carries NO aggregateVersion requirement and the old aggregate type", async () => {
    const v2 = await readJson<SchemaDoc & { $defs: Record<string, { allOf?: Array<{ required?: string[]; properties?: Record<string, unknown> }> }> }>(
      path.join(SCHEMA_ROOT, "events/study-session-completed.v2.json"),
    );
    const required = v2.$defs.StudySessionCompletedV2Event.allOf?.[1]?.required ?? [];
    expect(required).not.toContain("aggregateVersion");
    expect(v2["x-contract"].aggregateType).toBe("study_session");
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — study.session.changed v1: the ACTUAL compiled schema validator", () => {
  async function validator() {
    const { def } = await resolveGraph();
    return def(EVENT, "StudySessionChangedEvent");
  }

  it("accepts a state-after event (deleted=false) and a removal carrying the last state (deleted=true)", async () => {
    const validate = await validator();
    expect(validate(validEvent())).toBe(true);
    expect(validate(validEvent({}, { deleted: true }))).toBe(true);
    expect(validate(validEvent({}, { durationMin: null }))).toBe(true);
  });

  it("aggregateVersion is REQUIRED and an integer >= 1 (the learner stream sequence)", async () => {
    const validate = await validator();
    const noVersion = validEvent();
    delete noVersion.aggregateVersion;
    expect(validate(noVersion)).toBe(false);
    for (const bad of [0, -1, 1.5, "1", null]) expect(validate(validEvent({ aggregateVersion: bad })), String(bad)).toBe(false);
    for (const good of [1, 2, 41428, Number.MAX_SAFE_INTEGER]) expect(validate(validEvent({ aggregateVersion: good })), String(good)).toBe(true);
  });

  it("aggregateId is the learner's user id (a UUID); aggregateType is exactly learner_study_sessions", async () => {
    const validate = await validator();
    expect(validate(validEvent({ aggregateId: "not-a-uuid" }))).toBe(false);
    expect(validate(validEvent({ aggregateType: "study_session" }))).toBe(false);
    expect(validate(validEvent({ aggregateType: "learner" }))).toBe(false);
    expect(validate(validEvent({ aggregateId: OTHER_USER }))).toBe(true); // cross-field equality is fenced at the producer / relay, not expressible in JSON Schema
  });

  it("the discriminants and the envelope major are exact (it is NOT study.session.completed, and 2.x is not v1)", async () => {
    const validate = await validator();
    expect(validate(validEvent({ type: "study.session.completed" }))).toBe(false);
    expect(validate(validEvent({ type: "study.session.updated" }))).toBe(false);
    expect(validate(validEvent({ version: "2.0.0" }))).toBe(false);
    expect(validate(validEvent({ version: "1.7.3" }))).toBe(true);
  });

  it("every payload field is REQUIRED (durationMin is required-but-nullable)", async () => {
    const validate = await validator();
    for (const field of PAYLOAD_FIELDS) {
      const p = statePayload();
      delete p[field];
      expect(validate(validEvent({ payload: p })), `missing ${field}`).toBe(false);
    }
  });

  it("rejects out-of-domain payload values", async () => {
    const validate = await validator();
    const bad: Array<[string, Json]> = [
      ["deleted not boolean", { deleted: "false" }],
      ["date not a calendar date", { date: "2026-02-30" }],
      ["date wrong shape", { date: "09/08/2026" }],
      ["uppercase subject", { subjectId: "Matematik" }],
      ["uuid-shaped digit-leading subject", { subjectId: "1abc" }],
      ["empty topic", { topicId: "" }],
      ["null topic", { topicId: null }],
      ["negative questionCount", { questionCount: -1 }],
      ["questionCount above SMALLINT", { questionCount: 32768 }],
      ["float correct", { correct: 1.5 }],
      ["string wrong", { wrong: "3" }],
      ["negative duration", { durationMin: -5 }],
      ["duration above SMALLINT", { durationMin: 32768 }],
      ["bad user id", { userId: "x" }],
      ["bad session id", { studySessionId: "x" }],
    ];
    for (const [label, override] of bad) expect(validate(validEvent({}, override)), label).toBe(false);
  });

  it("the payload field set is EXACTLY the declared projection state — no task link, no free-text source, no preparation, no row", () => {
    const payload = eventSchema.$defs.StudySessionChangedPayload;
    expect(Object.keys(payload.properties ?? {}).sort()).toEqual([...PAYLOAD_FIELDS].sort());
    expect([...(payload.required ?? [])].sort()).toEqual([...PAYLOAD_FIELDS].sort());
    for (const forbidden of ["taskId", "task_id", "source", "createdAt", "created_at", "preparationId", "preparation_id", "id", "user_id"]) {
      expect(Object.keys(payload.properties ?? {}), forbidden).not.toContain(forbidden);
    }
  });

  it("the contract states it does NOT use the R9 gap exception (a missing sequence is a GAP)", () => {
    const description = String((eventSchema as unknown as { description: string }).description);
    expect(description).toMatch(/does NOT use the §R9 self-contained-replacement exception/);
    expect(description).toMatch(/N\+2/);
    expect(description).toMatch(/GAP/);
    expect(description).toMatch(/must not apply N\+2 across the gap|MUST treat N\+1 as MISSING/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — the hand-written predicates agree with the RESOLVED schemas (parity lock)", () => {
  it("validateStudySessionChangedEvent agrees with the Ajv validator for every fixture", async () => {
    const { def } = await resolveGraph();
    const schemaValidate = def(EVENT, "StudySessionChangedEvent");
    const noVersion = validEvent();
    delete noVersion.aggregateVersion;
    const noDuration = statePayload();
    delete noDuration.durationMin;
    const fixtures: Json[] = [
      validEvent(),
      validEvent({}, { deleted: true }),
      validEvent({}, { durationMin: null }),
      validEvent({ aggregateVersion: 7 }),
      noVersion,
      validEvent({ aggregateVersion: 0 }),
      validEvent({ aggregateVersion: 2.5 }),
      validEvent({ aggregateType: "study_session" }),
      validEvent({ aggregateId: "nope" }),
      validEvent({ type: "study.session.completed" }),
      validEvent({ version: "2.0.0" }),
      validEvent({ payload: noDuration }),
      validEvent({}, { date: "2026-02-29" }),
      validEvent({}, { date: "2028-02-29" }),
      validEvent({}, { subjectId: "Bad" }),
      validEvent({}, { questionCount: 40000 }),
      validEvent({}, { correct: -1 }),
      validEvent({}, { deleted: 1 }),
      validEvent({}, { durationMin: 1.5 }),
      validEvent({}, { userId: "x" }),
      validEvent({}, { taskId: "00000000-0000-4000-8000-0000000a00ff", source: "free text" }), // open schema tolerates unknown fields
    ];
    for (const f of fixtures) {
      expect(validateStudySessionChangedEvent(f), JSON.stringify(f)).toBe(Boolean(schemaValidate(f)));
    }
    // a self-caused event / correlation-equal causation is rejected by the strict enriched envelope rules
    const base = validEvent();
    expect(validateStudySessionChangedEvent({ ...base, causationId: base.eventId })).toBe(false);
    expect(validateStudySessionChangedEvent(base)).toBe(true);
  });

  it("isStudySessionChangedPayload / isStudySessionSnapshotItem match the declared state domain", () => {
    expect(isStudySessionChangedPayload(statePayload())).toBe(true);
    expect(isStudySessionChangedPayload(statePayload({ deleted: true }))).toBe(true);
    expect(isStudySessionChangedPayload(statePayload({ deleted: undefined }))).toBe(false);
    const item = stateOnly(statePayload());
    expect(isStudySessionSnapshotItem(item)).toBe(true);
    expect(isStudySessionSnapshotItem({ ...item, durationMin: null })).toBe(true);
    expect(isStudySessionSnapshotItem({ ...item, durationMin: undefined })).toBe(false);
    expect(isStudySessionSnapshotItem({ ...item, topicId: "UPPER" })).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — progress.getStudySessionSnapshot v1: the ACTUAL compiled schema validators", () => {
  async function validators() {
    const { def } = await resolveGraph();
    return {
      request: def(QUERY, "GetStudySessionSnapshotRequest"),
      response: def(QUERY, "GetStudySessionSnapshotResponse"),
      item: def(QUERY, "StudySessionSnapshotItem"),
      failure: def(QUERY, "GetStudySessionSnapshotFailureCode"),
    };
  }
  const ITEM = stateOnly(statePayload());
  const response = (o: Json = {}): Json => ({ userId: USER, streamSequence: 0, items: [ITEM], nextCursor: null, ...o });

  it("the request: userId is a REQUIRED strict UUID; cursor and limit are optional and bounded", async () => {
    const v = await validators();
    expect(v.request({ userId: USER })).toBe(true);
    expect(v.request({ userId: USER, cursor: "abc", limit: 200 })).toBe(true);
    expect(v.request({ userId: USER, limit: 1 })).toBe(true);
    expect(v.request({})).toBe(false);
    expect(v.request({ userId: "not-a-uuid" })).toBe(false);
    expect(v.request({ userId: USER, limit: 0 })).toBe(false);
    expect(v.request({ userId: USER, limit: 201 })).toBe(false);
    expect(v.request({ userId: USER, limit: 1.5 })).toBe(false);
    expect(v.request({ userId: USER, cursor: "" })).toBe(false);
    expect(v.request({ userId: USER, cursor: "a".repeat(513) })).toBe(false);
    expect(v.request({ userId: USER, cursor: "a".repeat(512) })).toBe(true);
  });

  it("the response: userId, streamSequence (>= 0), items and a nullable nextCursor are all required", async () => {
    const v = await validators();
    expect(v.response(response())).toBe(true);
    expect(v.response(response({ streamSequence: 41428, nextCursor: "opaque" }))).toBe(true);
    expect(v.response(response({ items: [] }))).toBe(true);
    for (const field of ["userId", "streamSequence", "items", "nextCursor"]) {
      const r = response();
      delete r[field];
      expect(v.response(r), `missing ${field}`).toBe(false);
    }
    expect(v.response(response({ streamSequence: -1 }))).toBe(false);
    expect(v.response(response({ streamSequence: 1.5 }))).toBe(false);
    expect(v.response(response({ items: [{ ...ITEM, topicId: "UPPER" }] }))).toBe(false);
    expect(v.response(response({ nextCursor: "" }))).toBe(false);
  });

  it("a snapshot item is the SAME state field set as the event payload (minus the event-only userId / deleted)", () => {
    const item = querySchema.$defs.StudySessionSnapshotItem;
    expect(Object.keys(item.properties ?? {}).sort()).toEqual([...STATE_FIELDS].sort());
    expect([...(item.required ?? [])].sort()).toEqual([...STATE_FIELDS].sort());
    const payloadFields = Object.keys(eventSchema.$defs.StudySessionChangedPayload.properties ?? {}).filter((f) => f !== "userId" && f !== "deleted");
    expect(payloadFields.sort()).toEqual([...STATE_FIELDS].sort());
    for (const forbidden of ["taskId", "source", "createdAt", "preparationId", "preparation_id"]) {
      expect(Object.keys(item.properties ?? {}), forbidden).not.toContain(forbidden);
    }
  });

  it("SNAPSHOT_STALE and INVALID_CURSOR are typed query outcomes — and the neutral contract bakes in NO HTTP status", async () => {
    const v = await validators();
    expect(querySchema.$defs.GetStudySessionSnapshotFailureCode.enum).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
    expect([...STUDY_SESSION_SNAPSHOT_FAILURE_CODES]).toEqual(["SNAPSHOT_STALE", "INVALID_CURSOR"]);
    expect(v.failure("SNAPSHOT_STALE")).toBe(true);
    expect(v.failure("INVALID_CURSOR")).toBe(true);
    expect(v.failure("NOT_FOUND")).toBe(false);
    const text = JSON.stringify(querySchema);
    expect(text).not.toMatch(/\b(40[0-9]|50[0-9])\b/);
    expect(text).not.toMatch(/HTTP\s+status\s+\d/i);
  });

  it("the request/response/item predicates agree with the Ajv validators", async () => {
    const v = await validators();
    const requests: unknown[] = [
      { userId: USER },
      { userId: USER, cursor: "x", limit: 50 },
      { userId: USER, limit: 0 },
      { userId: USER, limit: 201 },
      { userId: USER, cursor: "" },
      { userId: "x" },
      {},
      null,
    ];
    for (const r of requests) expect(isGetStudySessionSnapshotRequest(r), JSON.stringify(r)).toBe(Boolean(v.request(r)));
    const responses: unknown[] = [
      response(),
      response({ streamSequence: -1 }),
      response({ items: "x" }),
      response({ nextCursor: undefined }),
      response({ items: [{ ...ITEM, durationMin: undefined }] }),
      response({ userId: "x" }),
    ];
    for (const r of responses) expect(isGetStudySessionSnapshotResponse(r), JSON.stringify(r)).toBe(Boolean(v.response(r)));
  });

  it("the query is INTERNAL / system-caller only and bound to the internal route (never a browser or BFF route)", () => {
    const transport = String(querySchema["x-contract"].transport);
    expect(transport).toMatch(/^GET \/v1\/internal\/progress\/study-sessions\/snapshot/);
    expect(transport).toMatch(/internal service-authenticated callers only/);
    expect(transport).toMatch(/never a browser, BFF or end-user route/);
    const description = String((querySchema as unknown as { description: string }).description);
    expect(description).toMatch(/INTERNAL \/ system-caller only/);
    expect(description).toMatch(/SNAPSHOT_STALE/);
    expect(description).toMatch(/W = 0/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — scope fences (no Preparation attribution, no consumer, no BFF binding)", () => {
  it("neither schema mentions a preparation id or carries a task link / free-text source", async () => {
    for (const doc of [eventSchema, querySchema]) {
      const text = JSON.stringify(doc);
      expect(text).not.toMatch(/preparation[_-]?id/i);
      const propertyNames = [...text.matchAll(/"properties":\{([^}]*)\}/g)].map((m) => m[1]);
      for (const block of propertyNames) {
        expect(block).not.toMatch(/"(taskId|task_id|source|preparationId|preparation_id)":/);
      }
    }
  });

  it("the BFF has no call site for the snapshot (it is not a browser contract)", async () => {
    const dir = path.join(REPO_ROOT, "src/lib/api-edge");
    const files = (await readdir(dir)).filter((f) => f.endsWith(".ts"));
    for (const file of files) {
      const body = await readFile(path.join(dir, file), "utf8");
      expect(body, file).not.toMatch(/study-sessions\/snapshot|getStudySessionSnapshot|study\.session\.changed/);
    }
  });

  it("the envelope pins the contract major mechanically (1.x only) and the type is one literal", () => {
    const def = eventSchema.$defs.StudySessionChangedEnvelopeVersion as unknown as { pattern: string };
    expect(def.pattern).toBe("^1\\.\\d+\\.\\d+$");
    expect((eventSchema.$defs.StudySessionChangedEventType as unknown as { const: string }).const).toBe("study.session.changed");
    expect((eventSchema.$defs.StudySessionChangedAggregateType as unknown as { const: string }).const).toBe("learner_study_sessions");
  });
});
