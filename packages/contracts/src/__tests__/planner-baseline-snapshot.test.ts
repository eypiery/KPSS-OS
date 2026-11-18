/**
 * @fileoverview W8-C — the `planner.getPlannerBaseline` v1 query contract (WAVE8_EXECUTION_BRIEF §2 T6, T19, T22, §4 "W8-C").
 *
 *   (a) registration — manifest entry (query, v1, milestone W8-C, the internal transport naming the one caller), its
 *       MODULE_ORDER position next to the other planner snapshot query, index.json;
 *   (b) golden vectors — valid requests / responses pass the Ajv-compiled RESOLVED schema AND the hand-written predicate,
 *       the page-order rule and the row-integrity rule; rejected ones fail both; `orderOnly` / `integrityOnly` vectors
 *       are schema-valid and fail only their rule; every `integrityOnly` vector breaks exactly ONE row-integrity clause
 *       (named in `integrityClause`, re-derived independently here) and together they cover every schema-reachable
 *       clause, so a consumer that skips any single clause accepts at least one vector;
 *   (c) the raw-vs-digest boundary — the response carries RAW free text plus its digest (it is not an outbox envelope),
 *       the facts carry only the digest; no Preparation key anywhere; `limit` 1..10;
 *   (d) TS mirror parity — every closed object's field list equals the schema, with a bite;
 *   (e) alignment with the facts — every row column shared with a fact has the SAME schema domain there, and a baseline
 *       row and a fact of the same legacy row carry the same row state and `rowSha256` (snapshot@W == replay(1..W)).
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
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import {
  PLANNER_BASELINE_CALLER_ID,
  PLANNER_BASELINE_LEARNER_FIELDS,
  PLANNER_BASELINE_MAX_LIMIT,
  PLANNER_BASELINE_PATH,
  PLANNER_BASELINE_PROGRAM_DAY_FIELDS,
  PLANNER_BASELINE_REQUEST_FIELDS,
  PLANNER_BASELINE_RESPONSE_FIELDS,
  PLANNER_BASELINE_TASK_FIELDS,
  hasPlannerBaselinePageOrder,
  hasPlannerBaselineRowIntegrity,
  isGetPlannerBaselineRequest,
  isGetPlannerBaselineResponse,
  plannerBaselineProgramDayRowState,
  plannerBaselineTaskRowState,
  type GetPlannerBaselineResponse,
} from "../planner-baseline-snapshot.js";
import {
  computePlannerProgramDayRowSha256,
  computePlannerTaskRowSha256,
  plannerProgramDayRowStateOf,
  plannerTaskRowStateOf,
} from "../planner-row-digest.js";
import { computeTextDigest, computeTextDigestOrNull, learningCodePointLength, type TextDigest } from "../learning-text-digest.js";

const MODULE = "queries/planner.get-planner-baseline.v1.json";
type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  pattern?: string;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean;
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
  validResponses: Array<{ name: string; limit: number; response: Json }>;
  rejectedResponses: Array<{ name: string; orderOnly?: boolean; integrityOnly?: boolean; integrityClause?: string; limit?: number; response: Json }>;
}
type Validate = ((v: unknown) => boolean) & { errors?: unknown };

let schema: SchemaDoc;
let golden: Golden;
let vReq: Validate;
let vRes: Validate;
const facts: Record<string, Json> = {};

const pageRulesHold = (page: GetPlannerBaselineResponse, limit: number): boolean =>
  hasPlannerBaselinePageOrder(page, limit) && page.learners.every(hasPlannerBaselineRowIntegrity);

/** The row-integrity clauses, each re-derived independently of `hasPlannerBaselineRowIntegrity` (T6, T19). */
const SCHEMA_REACHABLE_CLAUSES = [
  "day.noteDigest",
  "day.editNoteDigest",
  "day.rowSha256",
  "task.titleDigest",
  "task.cancelNoteDigest",
  "task.topicKeyForm",
  "task.rowSha256",
] as const;
const sameDigest = (a: TextDigest | null, b: TextDigest | null): boolean =>
  a === null || b === null ? a === b : a.sha256 === b.sha256 && a.length === b.length;
function brokenClauses(learner: GetPlannerBaselineResponse["learners"][number]): string[] {
  const out = new Set<string>();
  for (const d of learner.days) {
    if (!sameDigest(d.noteDigest, computeTextDigestOrNull(d.note))) out.add("day.noteDigest");
    if (!sameDigest(d.editNoteDigest, computeTextDigestOrNull(d.editNote))) out.add("day.editNoteDigest");
    if (d.rowSha256 !== computePlannerProgramDayRowSha256(plannerBaselineProgramDayRowState(learner.userId, d))) out.add("day.rowSha256");
  }
  for (const t of learner.tasks) {
    if (!sameDigest(t.titleDigest, computeTextDigest(t.title))) out.add("task.titleDigest");
    if (!sameDigest(t.cancelNoteDigest, computeTextDigestOrNull(t.cancelNote))) out.add("task.cancelNoteDigest");
    if (t.topicKey !== null && (t.topicKeyOversize !== null || learningCodePointLength(t.topicKey) > 128)) out.add("task.topicKeyForm");
    if (t.rowSha256 !== computePlannerTaskRowSha256(plannerBaselineTaskRowState(learner.userId, t))) out.add("task.rowSha256");
  }
  return [...out];
}

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8")) as SchemaDoc;
  golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/planner.get-planner-baseline.v1.golden.json"), "utf8")) as Golden;
  const g = await resolveGraph();
  vReq = g.def(MODULE, "GetPlannerBaselineRequest") as Validate;
  vRes = g.def(MODULE, "GetPlannerBaselineResponse") as Validate;
  for (const stem of ["planner.program-day-state-changed.v1", "planner.task-state-changed.v1"]) {
    facts[stem] = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance", `${stem}.golden.json`), "utf8")) as Json;
  }
});

describe("W8-C planner.getPlannerBaseline v1 — (a) registration", () => {
  it("is a v1 query in the manifest, next to the planner day snapshot in MODULE_ORDER, and reachable from index.json", async () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("query");
    expect(entry!.name).toBe("planner.getPlannerBaseline");
    expect(entry!.version).toBe(1);
    expect(entry!.milestone).toBe("W8-C");
    expect(entry!.transport).toContain(`GET ${PLANNER_BASELINE_PATH}`);
    expect(entry!.transport).toContain(`\`${PLANNER_BASELINE_CALLER_ID}\` only`);
    expect(entry!.transport).toContain("PLANNER_BASELINE_ONLY_CALLER_IDS");
    expect(MODULE_ORDER.indexOf(MODULE)).toBe(MODULE_ORDER.indexOf("queries/planner.get-day-snapshot.v1.json") + 1);
    const index = await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8");
    expect(index).toContain(`${MODULE}#/$defs/GetPlannerBaselineRequest`);
    expect(index).toContain(`${MODULE}#/$defs/GetPlannerBaselineResponse`);
    expect(golden.contract).toBe("planner.getPlannerBaseline");
    expect(golden.contractVersion).toBe(1);
  });
});

describe("W8-C planner.getPlannerBaseline v1 — (b) golden vectors", () => {
  it("valid requests pass the schema and the predicate; rejected ones fail both", () => {
    for (const g of golden.validRequests) {
      expect(vReq(g.request), `${g.name}: ${JSON.stringify(vReq.errors)}`).toBe(true);
      expect(isGetPlannerBaselineRequest(g.request), g.name).toBe(true);
    }
    expect(golden.rejectedRequests.map((g) => g.name)).toEqual(expect.arrayContaining(["limit-zero", "limit-11", "preparation-key", "client-selected-learner"]));
    for (const g of golden.rejectedRequests) {
      expect(vReq(g.request), g.name).toBe(false);
      expect(isGetPlannerBaselineRequest(g.request), g.name).toBe(false);
    }
  });

  it("valid responses pass the schema, the predicate, the page-order rule and the row-integrity rule", () => {
    expect(golden.validResponses.length).toBeGreaterThanOrEqual(3);
    for (const g of golden.validResponses) {
      expect(vRes(g.response), `${g.name}: ${JSON.stringify(vRes.errors)}`).toBe(true);
      expect(isGetPlannerBaselineResponse(g.response), g.name).toBe(true);
      expect(pageRulesHold(g.response as unknown as GetPlannerBaselineResponse, g.limit), g.name).toBe(true);
    }
  });

  it("rejected responses fail schema AND predicate; orderOnly / integrityOnly vectors fail ONLY their rule (bites)", () => {
    const kinds = { schema: 0, order: 0, integrity: 0 };
    for (const g of golden.rejectedResponses) {
      if (g.orderOnly || g.integrityOnly) {
        expect(vRes(g.response), g.name).toBe(true);
        expect(isGetPlannerBaselineResponse(g.response), g.name).toBe(true);
        const page = g.response as unknown as GetPlannerBaselineResponse;
        if (g.orderOnly) {
          kinds.order++;
          expect(hasPlannerBaselinePageOrder(page, g.limit), g.name).toBe(false);
          expect(page.learners.every(hasPlannerBaselineRowIntegrity), g.name).toBe(true);
        } else {
          kinds.integrity++;
          expect(hasPlannerBaselinePageOrder(page, g.limit), g.name).toBe(true);
          expect(page.learners.every(hasPlannerBaselineRowIntegrity), g.name).toBe(false);
        }
      } else {
        kinds.schema++;
        expect(vRes(g.response), g.name).toBe(false);
        expect(isGetPlannerBaselineResponse(g.response), g.name).toBe(false);
      }
    }
    expect(kinds.schema).toBeGreaterThan(10);
    expect(kinds.order).toBeGreaterThanOrEqual(3);
    expect(kinds.integrity).toBeGreaterThanOrEqual(SCHEMA_REACHABLE_CLAUSES.length);
  });

  it("every integrityOnly vector breaks exactly its ONE named clause, and the vectors cover every schema-reachable clause", () => {
    const covered = new Set<string>();
    for (const g of golden.rejectedResponses.filter((v) => v.integrityOnly)) {
      expect(SCHEMA_REACHABLE_CLAUSES as readonly string[], g.name).toContain(g.integrityClause);
      const page = g.response as unknown as GetPlannerBaselineResponse;
      expect(page.learners.flatMap(brokenClauses), g.name).toEqual([g.integrityClause]);
      covered.add(g.integrityClause!);
    }
    expect([...covered].sort()).toEqual([...SCHEMA_REACHABLE_CLAUSES].sort());
    // the valid pages break no clause (the evaluator itself is not vacuous: see the vectors above)
    for (const g of golden.validResponses) {
      expect((g.response as unknown as GetPlannerBaselineResponse).learners.flatMap(brokenClauses), g.name).toEqual([]);
    }
  });

  it("BITE (schema-unreachable): an inline topic key over 128 code points fails the row-integrity rule even with a matching rowSha256", () => {
    // JSON Schema `maxLength` already rejects it on the wire; the helper still refuses it for a producer-side object.
    const learner = structuredClone((golden.validResponses[0]!.response as unknown as GetPlannerBaselineResponse).learners[0]!);
    const task = learner.tasks.find((t) => t.topicKey !== null && t.topicKeyOversize === null)!;
    task.topicKey = "ğ".repeat(129);
    task.rowSha256 = computePlannerTaskRowSha256(plannerBaselineTaskRowState(learner.userId, task));
    expect(brokenClauses(learner)).toEqual(["task.topicKeyForm"]);
    expect(hasPlannerBaselineRowIntegrity(learner)).toBe(false);
    task.topicKey = "ğ".repeat(128);
    task.rowSha256 = computePlannerTaskRowSha256(plannerBaselineTaskRowState(learner.userId, task));
    expect(hasPlannerBaselineRowIntegrity(learner)).toBe(true);
  });
});

describe("W8-C planner.getPlannerBaseline v1 — (c) the raw-vs-digest boundary and the request ceiling", () => {
  it("baseline rows carry raw free text next to its digest; the facts carry only the digest under the column name", () => {
    const day = schema.$defs.PlannerBaselineProgramDay!.properties!;
    const task = schema.$defs.PlannerBaselineTask!.properties!;
    for (const [props, raw, dig] of [
      [day, "note", "noteDigest"],
      [day, "editNote", "editNoteDigest"],
      [task, "title", "titleDigest"],
      [task, "cancelNote", "cancelNoteDigest"],
    ] as const) {
      expect(props[raw]!.type, raw).toEqual(raw === "title" ? "string" : ["string", "null"]);
      expect(props[dig]!.$ref, dig).toMatch(/learning-legacy-values\.v1\.json#\/\$defs\/TextDigest(OrNull)?$/);
    }
    // the inline topic key keeps its fact form (<= 128 code points), never the raw oversize text
    expect(task.topicKey!.maxLength).toBe(128);
  });

  it("no object of the query names a Preparation key, and the page size is bounded 1..10", () => {
    for (const [name, def] of Object.entries(schema.$defs)) {
      for (const f of Object.keys(def.properties ?? {})) expect(`${name}.${f}`).not.toMatch(/preparation/i);
    }
    const limit = schema.$defs.GetPlannerBaselineRequest!.properties!.limit!;
    expect([limit.minimum, limit.maximum]).toEqual([1, PLANNER_BASELINE_MAX_LIMIT]);
    expect(isGetPlannerBaselineRequest({ limit: 10 })).toBe(true);
    expect(isGetPlannerBaselineRequest({ limit: 11 })).toBe(false);
  });
});

describe("W8-C planner.getPlannerBaseline v1 — (d) TS mirror parity", () => {
  const parity = (mirror: readonly string[], def: string): string[] => {
    const node = schema.$defs[def]!;
    const declared = Object.keys(node.properties ?? {});
    const out: string[] = [];
    for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
    for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
    if (node.additionalProperties !== false) out.push("schema-object-open");
    return out;
  };

  it("every closed object's field list equals the schema", () => {
    expect(parity(PLANNER_BASELINE_REQUEST_FIELDS, "GetPlannerBaselineRequest")).toEqual([]);
    expect(parity(PLANNER_BASELINE_RESPONSE_FIELDS, "GetPlannerBaselineResponse")).toEqual([]);
    expect(parity(PLANNER_BASELINE_LEARNER_FIELDS, "PlannerBaselineLearner")).toEqual([]);
    expect(parity(PLANNER_BASELINE_PROGRAM_DAY_FIELDS, "PlannerBaselineProgramDay")).toEqual([]);
    expect(parity(PLANNER_BASELINE_TASK_FIELDS, "PlannerBaselineTask")).toEqual([]);
  });

  it("BITE: a dropped and an invented field are both reported", () => {
    const issues = parity([...PLANNER_BASELINE_TASK_FIELDS.slice(1), "topicKeyRaw"], "PlannerBaselineTask");
    expect(issues).toContain("schema-only:taskId");
    expect(issues).toContain("mirror-only:topicKeyRaw");
  });
});

describe("W8-C planner.getPlannerBaseline v1 — (e) alignment with the facts (snapshot@W == replay(1..W) row by row)", () => {
  it("every column a baseline row shares with a fact payload has the identical schema domain", async () => {
    const dayFact = (JSON.parse(await readFile(path.join(SCHEMA_ROOT, "events/planner-program-day-state-changed.v1.json"), "utf8")) as SchemaDoc).$defs
      .PlannerProgramDayStateChangedPayload!.properties!;
    const taskFact = (JSON.parse(await readFile(path.join(SCHEMA_ROOT, "events/planner-task-state-changed.v1.json"), "utf8")) as SchemaDoc).$defs
      .PlannerTaskStateChangedPayload!.properties!;
    const strip = (n: SchemaNode) => JSON.stringify({ ...n, description: undefined });
    const raw = new Set(["note", "editNote", "title", "cancelNote"]);
    let shared = 0;
    for (const [rowDef, factProps] of [
      ["PlannerBaselineProgramDay", dayFact],
      ["PlannerBaselineTask", taskFact],
    ] as const) {
      for (const [f, node] of Object.entries(schema.$defs[rowDef]!.properties!)) {
        if (raw.has(f) || !(f in factProps)) continue;
        shared++;
        expect(strip(node), `${rowDef}.${f}`).toBe(strip(factProps[f]!));
      }
    }
    expect(shared).toBeGreaterThan(25);
  });

  it("a baseline row and the fact of the same legacy row carry the same row state and the same rowSha256", () => {
    const page = golden.validResponses[0]!.response as unknown as GetPlannerBaselineResponse;
    const learner = page.learners[0]!;
    const dayFacts = (facts["planner.program-day-state-changed.v1"]!.vectors as Array<{ envelope: Json }>).map((v) => v.envelope.payload as Json);
    const taskFacts = (facts["planner.task-state-changed.v1"]!.vectors as Array<{ envelope: Json }>).map((v) => v.envelope.payload as Json);
    let matched = 0;
    for (const d of learner.days) {
      const fact = dayFacts.find((p) => p.programDayId === d.programDayId);
      if (!fact) continue;
      matched++;
      expect(plannerBaselineProgramDayRowState(learner.userId, d), d.programDayId).toEqual(plannerProgramDayRowStateOf(fact as never));
      expect(d.rowSha256, d.programDayId).toBe(fact.rowSha256);
    }
    for (const t of learner.tasks) {
      const fact = taskFacts.find((p) => p.taskId === t.taskId && p.status === t.status);
      if (!fact) continue;
      matched++;
      expect(plannerBaselineTaskRowState(learner.userId, t), t.taskId).toEqual(plannerTaskRowStateOf(fact as never));
      expect(t.rowSha256, t.taskId).toBe(fact.rowSha256);
    }
    expect(matched).toBeGreaterThanOrEqual(10);
  });
});
