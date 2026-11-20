/**
 * @fileoverview W10-C — the `readApi.getAiLearnerContext` v1 query contract (WAVE10_EXECUTION_BRIEF §4 "W10-C", D-W10-2,
 * D-W10-13, D-W10-15, D-W10-19).
 *
 *   (a) registration — manifest entry (query, v1, milestone W10-C, the internal transport naming the one caller), its
 *       MODULE_ORDER position right after the learner-home query, index.json;
 *   (b) golden vectors — valid requests / responses pass the Ajv-compiled RESOLVED schema AND the hand-written
 *       predicates; rejected ones fail both, except `orderOnly` vectors (schema-valid, failing only the source-order
 *       rule); the brief's named rejections (an extra property, `periodDays` != 14) are among them;
 *   (c) TS mirror parity — every closed object's field list and required list equal the schema, with a bite;
 *   (d) `x-field-source` — every property names its L4 source (a `$ref` property through its target), with a bite;
 *   (e) vocabularies — the task status / exam type sets equal the Wave 4 planner / assessment enums, the source and
 *       freshness sets equal the TS constants, `periodDays` is the const legacy label 14;
 *   (f) the transport constants and the stream-state → freshness mapping.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import {
  AI_LEARNER_CONTEXT_CALLER,
  AI_LEARNER_CONTEXT_DATA_FIELDS,
  AI_LEARNER_CONTEXT_EXAM_FIELDS,
  AI_LEARNER_CONTEXT_FRESHNESS_VALUES,
  AI_LEARNER_CONTEXT_MAX_EXAMS,
  AI_LEARNER_CONTEXT_QUERY_NAME,
  AI_LEARNER_CONTEXT_QUERY_VERSION,
  AI_LEARNER_CONTEXT_READY_REQUIRED_FIELDS,
  AI_LEARNER_CONTEXT_REQUEST_FIELDS,
  AI_LEARNER_CONTEXT_RESPONSE_FIELDS,
  AI_LEARNER_CONTEXT_ROUTE_PATH,
  AI_LEARNER_CONTEXT_SOURCE_FRESHNESS_FIELDS,
  AI_LEARNER_CONTEXT_SOURCE_NAMES,
  AI_LEARNER_CONTEXT_STATUSES,
  AI_LEARNER_CONTEXT_STUDY_SUMMARY_FIELDS,
  AI_LEARNER_CONTEXT_STUDY_SUMMARY_PERIOD_DAYS,
  AI_LEARNER_CONTEXT_TASK_FIELDS,
  AI_LEARNER_CONTEXT_TASKS_MAX,
  AI_LEARNER_CONTEXT_TODAY_ACTIVITY_FIELDS,
  AI_LEARNER_CONTEXT_TODAY_PROGRAM_FIELDS,
  aiLearnerContextFreshnessOf,
  hasAiLearnerContextSourceOrder,
  isGetAiLearnerContextRequest,
  isGetAiLearnerContextResponse,
  type GetAiLearnerContextResponse,
} from "../ai-learner-context.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const MODULE = "queries/read-api.get-ai-learner-context.v1.json";
const BASE = "https://contracts.kpss-os.dev/schema/";
type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  description?: string;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean;
  items?: SchemaNode;
  minItems?: number;
  maxItems?: number;
  "x-field-source"?: string;
}
interface SchemaDoc {
  "x-contract": Record<string, unknown>;
  $defs: Record<string, SchemaNode>;
}
interface Golden {
  contract: string;
  contractVersion: number;
  validRequests: Array<{ name: string; request: Json }>;
  rejectedRequests: Array<{ name: string; request: Json }>;
  validResponses: Array<{ name: string; response: Json }>;
  rejectedResponses: Array<{ name: string; orderOnly?: boolean; response: Json }>;
}
type Validate = ((v: unknown) => boolean) & { errors?: unknown };

/** Every closed object of the module and its TS field list. */
const CLOSED_OBJECTS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["GetAiLearnerContextRequest", AI_LEARNER_CONTEXT_REQUEST_FIELDS],
  ["GetAiLearnerContextResponse", AI_LEARNER_CONTEXT_RESPONSE_FIELDS],
  ["AiLearnerContextSourceFreshness", AI_LEARNER_CONTEXT_SOURCE_FRESHNESS_FIELDS],
  ["AiLearnerContextTodayActivity", AI_LEARNER_CONTEXT_TODAY_ACTIVITY_FIELDS],
  ["AiLearnerContextStudySummary", AI_LEARNER_CONTEXT_STUDY_SUMMARY_FIELDS],
  ["AiLearnerContextTodayProgram", AI_LEARNER_CONTEXT_TODAY_PROGRAM_FIELDS],
  ["AiLearnerContextTask", AI_LEARNER_CONTEXT_TASK_FIELDS],
  ["AiLearnerContextExam", AI_LEARNER_CONTEXT_EXAM_FIELDS],
];

let schema: SchemaDoc;
let golden: Golden;
let vReq: Validate;
let vRes: Validate;

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8")) as SchemaDoc;
  golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/read-api.get-ai-learner-context.v1.golden.json"), "utf8")) as Golden;
  const g = await resolveGraph();
  vReq = g.def(MODULE, "GetAiLearnerContextRequest") as Validate;
  vRes = g.def(MODULE, "GetAiLearnerContextResponse") as Validate;
});

/** Properties of a schema node that miss their `x-field-source` (directly, or through the `$ref` target def). */
function missingFieldSources(defs: Record<string, SchemaNode>): string[] {
  const missing: string[] = [];
  for (const [defName, def] of Object.entries(defs)) {
    for (const [prop, node] of Object.entries(def.properties ?? {})) {
      if (typeof node["x-field-source"] === "string" && node["x-field-source"].length > 0) continue;
      const m = node.$ref?.match(/^#\/\$defs\/([A-Za-z][A-Za-z0-9]*)$/);
      const target = m ? defs[m[1]!] : undefined;
      if (target && typeof target["x-field-source"] === "string" && target["x-field-source"].length > 0) continue;
      missing.push(`${defName}.${prop}`);
    }
  }
  return missing;
}

describe("W10-C readApi.getAiLearnerContext v1 — (a) registration", () => {
  it("is a v1 query in the manifest, right after the learner-home query in MODULE_ORDER, and reachable from index.json", async () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("query");
    expect(entry!.name).toBe(AI_LEARNER_CONTEXT_QUERY_NAME);
    expect(entry!.version).toBe(AI_LEARNER_CONTEXT_QUERY_VERSION);
    expect(entry!.milestone).toBe("W10-C");
    expect(entry!.transport).toContain(`GET ${AI_LEARNER_CONTEXT_ROUTE_PATH}?userId=`);
    expect(entry!.transport).toContain(`\`${AI_LEARNER_CONTEXT_CALLER}\` only`);
    expect(entry!.transport).toContain("READ_API_AI_LEARNER_CONTEXT_ENABLED");
    expect(MODULE_ORDER.indexOf(MODULE)).toBe(MODULE_ORDER.indexOf("queries/read-api.get-learner-home.v1.json") + 1);
    const index = JSON.parse(await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8")) as {
      properties: Record<string, { $ref: string }>;
      required: string[];
    };
    for (const def of ["GetAiLearnerContextRequest", "GetAiLearnerContextResponse", "AiLearnerContextSourceFreshness", "AiLearnerContextTask", "AiLearnerContextExam"]) {
      const key = def.charAt(0).toLowerCase() + def.slice(1);
      expect(index.properties[key]?.$ref, key).toBe(`${BASE}${MODULE}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });
});

describe("W10-C readApi.getAiLearnerContext v1 — (b) golden vectors: resolved schema and predicate agree", () => {
  it("the golden names the contract and version", () => {
    expect(golden.contract).toBe(AI_LEARNER_CONTEXT_QUERY_NAME);
    expect(golden.contractVersion).toBe(AI_LEARNER_CONTEXT_QUERY_VERSION);
  });

  it("every valid request passes both; every rejected request fails both", () => {
    expect(golden.validRequests.length).toBeGreaterThan(0);
    for (const v of golden.validRequests) {
      expect(vReq(v.request), v.name).toBe(true);
      expect(isGetAiLearnerContextRequest(v.request), v.name).toBe(true);
    }
    expect(golden.rejectedRequests.length).toBeGreaterThanOrEqual(3);
    for (const v of golden.rejectedRequests) {
      expect(vReq(v.request), v.name).toBe(false);
      expect(isGetAiLearnerContextRequest(v.request), v.name).toBe(false);
    }
  });

  it("every valid response passes both, covering ready (full and without the two optional fields) and both warming causes", () => {
    const names = golden.validResponses.map((v) => v.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "ready-full",
        "ready-without-the-optional-study-fields",
        "warming-preparation-unresolved",
        "warming-source-warming",
      ]),
    );
    for (const v of golden.validResponses) {
      expect(vRes(v.response), `${v.name}: ${JSON.stringify(vRes.errors)}`).toBe(true);
      expect(isGetAiLearnerContextResponse(v.response), v.name).toBe(true);
    }
  });

  it("every rejected response fails both (orderOnly: schema-valid, fails only the source-order rule)", () => {
    for (const v of golden.rejectedResponses) {
      if (v.orderOnly) {
        expect(vRes(v.response), v.name).toBe(true);
        expect(hasAiLearnerContextSourceOrder((v.response as unknown as GetAiLearnerContextResponse).sources), v.name).toBe(false);
      } else {
        expect(vRes(v.response), v.name).toBe(false);
      }
      expect(isGetAiLearnerContextResponse(v.response), v.name).toBe(false);
    }
    expect(golden.rejectedResponses.filter((v) => v.orderOnly).length).toBeGreaterThan(0);
  });

  it("the brief's named rejections are covered: an extra property and periodDays != 14 (and the ready / warming coupling)", () => {
    const names = golden.rejectedResponses.map((v) => v.name);
    for (const required of [
      "extra-top-level-property",
      "extra-study-summary-property",
      "period-days-not-14",
      "ready-without-preparation",
      "ready-with-warming-source",
      "ready-missing-today-program",
      "warming-with-data-field",
      "warming-resolved-and-no-warming-source",
    ]) {
      expect(names, required).toContain(required);
    }
  });

  it("BITE: every data field is refused while warming, and every ready-required field is refused when missing", () => {
    const warming = golden.validResponses.find((v) => v.name === "warming-preparation-unresolved")!.response;
    const ready = golden.validResponses.find((v) => v.name === "ready-full")!.response;
    for (const field of AI_LEARNER_CONTEXT_DATA_FIELDS) {
      const planted = { ...warming, [field]: ready[field] };
      expect(vRes(planted), field).toBe(false);
      expect(isGetAiLearnerContextResponse(planted), field).toBe(false);
    }
    for (const field of AI_LEARNER_CONTEXT_READY_REQUIRED_FIELDS) {
      const stripped = { ...ready };
      delete stripped[field];
      expect(vRes(stripped), field).toBe(false);
      expect(isGetAiLearnerContextResponse(stripped), field).toBe(false);
    }
  });
});

describe("W10-C readApi.getAiLearnerContext v1 — (c) TS mirror parity of the closed objects", () => {
  it("every object def is closed and its field list equals the TS field list, in schema order", () => {
    const objectDefs = Object.entries(schema.$defs).filter(([, d]) => d.type === "object").map(([n]) => n).sort();
    expect(objectDefs).toEqual(CLOSED_OBJECTS.map(([n]) => n).sort());
    for (const [name, fields] of CLOSED_OBJECTS) {
      const def = schema.$defs[name]!;
      expect(def.additionalProperties, name).toBe(false);
      expect(Object.keys(def.properties ?? {}), name).toEqual([...fields]);
    }
    expect(schema.$defs.GetAiLearnerContextResponse!.required).toEqual(["status", "preparationId", "projectionVersion", "today", "sources"]);
    for (const [name, fields] of CLOSED_OBJECTS.filter(([n]) => n !== "GetAiLearnerContextResponse")) {
      expect(schema.$defs[name]!.required, name).toEqual([...fields]);
    }
  });

  it("BITE: a field list drift (missing / extra / reordered) is detected", () => {
    const actual = Object.keys(schema.$defs.AiLearnerContextStudySummary!.properties ?? {});
    expect(actual).not.toEqual([...AI_LEARNER_CONTEXT_STUDY_SUMMARY_FIELDS, "successRatePercentage"]);
    expect(actual).not.toEqual(AI_LEARNER_CONTEXT_STUDY_SUMMARY_FIELDS.slice(1));
    expect(actual).not.toEqual([...AI_LEARNER_CONTEXT_STUDY_SUMMARY_FIELDS].reverse());
  });
});

describe("W10-C readApi.getAiLearnerContext v1 — (d) every property carries x-field-source", () => {
  it("every property of every def names its L4 source (a $ref property through its target def)", () => {
    expect(missingFieldSources(schema.$defs)).toEqual([]);
  });

  it("BITE: removing one x-field-source is reported", () => {
    const planted = JSON.parse(JSON.stringify(schema.$defs)) as Record<string, SchemaNode>;
    delete planted.AiLearnerContextTask!.properties!.title!["x-field-source"];
    delete planted.AiLearnerContextStudySummary!["x-field-source"];
    expect(missingFieldSources(planted)).toEqual(["GetAiLearnerContextResponse.studySummary", "AiLearnerContextTask.title"]);
  });

  it("the study fields name learner_home_study_sessions; the program, exams and review fields name their L4 tables", () => {
    const p = schema.$defs.GetAiLearnerContextResponse!.properties!;
    expect(schema.$defs.AiLearnerContextStudySummary!["x-field-source"]).toContain("learner_home_study_sessions");
    expect(schema.$defs.AiLearnerContextTodayActivity!["x-field-source"]).toContain("learner_home_study_sessions");
    expect(schema.$defs.AiLearnerContextTodayProgram!["x-field-source"]).toContain("learner_home_planner_days");
    expect(schema.$defs.AiLearnerContextTodayProgram!["x-field-source"]).toContain("learner_home_planner_tasks");
    expect(p.dueReviewsCount!["x-field-source"]).toContain("learner_home_review_items");
    expect(p.recentExams!["x-field-source"]).toContain("learner_home_exam_subject_results");
    expect(p.preparationId!["x-field-source"]).toContain("learner_home_preparations");
  });
});

describe("W10-C readApi.getAiLearnerContext v1 — (e) vocabularies and the legacy label", () => {
  it("the task status and exam type sets equal the Wave 4 planner / assessment enums", async () => {
    const planner = JSON.parse(await readFile(path.join(SCHEMA_ROOT, "events/planner-day-changed.v1.json"), "utf8")) as SchemaDoc;
    const exams = JSON.parse(await readFile(path.join(SCHEMA_ROOT, "events/assessment-exam-changed.v1.json"), "utf8")) as SchemaDoc;
    expect(schema.$defs.AiLearnerContextTask!.properties!.status!.enum).toEqual(planner.$defs.PlannerTaskStatus!.enum);
    expect(schema.$defs.AiLearnerContextExam!.properties!.examType!.enum).toEqual(exams.$defs.AssessmentExamType!.enum);
  });

  it("the status, source and freshness sets equal the TS constants; sources are exactly four", () => {
    expect(schema.$defs.GetAiLearnerContextResponse!.properties!.status!.enum).toEqual([...AI_LEARNER_CONTEXT_STATUSES]);
    expect(schema.$defs.AiLearnerContextSourceName!.enum).toEqual([...AI_LEARNER_CONTEXT_SOURCE_NAMES]);
    expect(schema.$defs.AiLearnerContextFreshness!.enum).toEqual([...AI_LEARNER_CONTEXT_FRESHNESS_VALUES]);
    const sources = schema.$defs.GetAiLearnerContextResponse!.properties!.sources!;
    expect([sources.minItems, sources.maxItems]).toEqual([4, 4]);
    expect(schema.$defs.GetAiLearnerContextResponse!.properties!.recentExams!.maxItems).toBe(AI_LEARNER_CONTEXT_MAX_EXAMS);
    expect(schema.$defs.AiLearnerContextTodayProgram!.properties!.tasks!.maxItems).toBe(AI_LEARNER_CONTEXT_TASKS_MAX);
  });

  it("periodDays is the const legacy label 14, described as a label over all-time sums (D-W10-19)", () => {
    const periodDays = schema.$defs.AiLearnerContextStudySummary!.properties!.periodDays!;
    expect(periodDays.const).toBe(AI_LEARNER_CONTEXT_STUDY_SUMMARY_PERIOD_DAYS);
    expect(periodDays.description).toMatch(/legacy label/i);
    expect(periodDays.description).toMatch(/AI_COACH_CONTEXT_DAYS/);
    expect(periodDays.description).toMatch(/all-time/);
    expect(schema.$defs.AiLearnerContextStudySummary!.description).toMatch(/ALL-TIME/);
  });

  it("the optional fields are exactly todayActivity and studySummary; no free text beyond task titles", () => {
    const res = schema.$defs.GetAiLearnerContextResponse!;
    const optional = Object.keys(res.properties!).filter((k) => !res.required!.includes(k));
    expect(optional).toEqual(["todayActivity", "studySummary", "dueReviewsCount", "todayProgram", "recentExams"]);
    // the three data fields beyond the two optional ones are required by the `ready` branch
    expect((res as unknown as { then: { required: string[] } }).then.required).toEqual([...AI_LEARNER_CONTEXT_READY_REQUIRED_FIELDS]);
    const freeText: string[] = [];
    for (const [defName, def] of Object.entries(schema.$defs)) {
      for (const [prop, node] of Object.entries(def.properties ?? {})) {
        const types = Array.isArray(node.type) ? node.type : [node.type];
        if (types.includes("string") && !node.enum && !(node as { pattern?: string }).pattern) freeText.push(`${defName}.${prop}`);
      }
    }
    expect(freeText).toEqual(["AiLearnerContextTask.title", "AiLearnerContextTask.subjectKey"]);
  });
});

describe("W10-C readApi.getAiLearnerContext v1 — (f) transport constants and freshness mapping", () => {
  it("the route path and the single caller follow the learner-home pattern", () => {
    expect(AI_LEARNER_CONTEXT_ROUTE_PATH).toBe("/v1/internal/ai-learner-context");
    expect(AI_LEARNER_CONTEXT_CALLER).toBe("ai-api");
  });

  it("maps every read-api stream state, and refuses an unknown one", () => {
    expect(aiLearnerContextFreshnessOf("LIVE")).toBe("fresh");
    expect(aiLearnerContextFreshnessOf("GAP")).toBe("stale");
    expect(aiLearnerContextFreshnessOf("QUARANTINED")).toBe("stale");
    expect(aiLearnerContextFreshnessOf("WARMING")).toBe("warming");
    expect(aiLearnerContextFreshnessOf("live")).toBeNull();
  });
});
