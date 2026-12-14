/**
 * @fileoverview W9-C — the `assessment.v1` shared contract: the Spring Assessment LEARNER views and the attempt request
 * bodies (WAVE9_EXECUTION_BRIEF §2 T6, T9, T10, D-W9-6, D-W9-7, D-W9-8, §4 "W9-C").
 *
 *   (a) registration — manifest entry (shared, v1, milestone W9-C), MODULE_ORDER, index.json, the enum vocabularies;
 *   (b) golden vectors of `LearnerAttemptView`, `LearnerResultView`, `HistoricalResultView`, `StartAttemptRequest` and
 *       `RecordAnswerRequest` — valid ones pass the Ajv-compiled resolved schema, the hand-written predicate AND the
 *       cross-element rule; rejected ones fail schema and predicate; `integrityOnly` vectors are schema-valid and fail
 *       only the cross-element rule;
 *   (c) the learner key ban (T10) holds at runtime on every valid vector, and the forbidden keys of the rejected vectors
 *       are found (the schema-level scan lives in `answer-key-leak.test.ts`);
 *   (d) no request body carries a user or Preparation selector (T9, D-W9-7);
 *   (e) TS mirror parity — every closed object's field list equals the schema (with a bite).
 *
 * Hermetic: no network, no DB.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import {
  ASSESSMENT_ATTEMPT_STATUSES,
  ASSESSMENT_RESULT_ORIGINS,
  ASSESSMENT_SECTION_MAPPING_STATUSES,
  HISTORICAL_RESULT_SECTION_FIELDS,
  HISTORICAL_RESULT_VIEW_FIELDS,
  LEARNER_ATTEMPT_QUESTION_FIELDS,
  LEARNER_ATTEMPT_RESPONSE_FIELDS,
  LEARNER_ATTEMPT_VIEW_FIELDS,
  LEARNER_RESULT_SECTION_FIELDS,
  LEARNER_RESULT_VIEW_FIELDS,
  RECORD_ANSWER_REQUEST_FIELDS,
  START_ATTEMPT_REQUEST_FIELDS,
  hasHistoricalResultViewIntegrity,
  hasLearnerAttemptViewIntegrity,
  hasLearnerResultViewIntegrity,
  hasStartAttemptRequestIntegrity,
  isHistoricalResultView,
  isLearnerAttemptView,
  isLearnerResultView,
  isRecordAnswerRequest,
  isStartAttemptRequest,
} from "../assessment-attempt.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import { findForbiddenLearnerKeys } from "../question-delivery.js";

const MODULE = "shared/assessment.v1.json";
type Json = Record<string, unknown>;
type Validate = ((v: unknown) => boolean) & { errors?: unknown };
interface SchemaNode {
  enum?: string[];
  properties?: Record<string, SchemaNode>;
  additionalProperties?: boolean;
}
interface ViewGolden {
  contract: string;
  def: string;
  validViews: Array<{ name: string; view: Json }>;
  rejectedViews: Array<{ name: string; view: Json }>;
  integrityOnly: Array<{ name: string; rule: string; view: Json }>;
}
interface AttemptGolden extends ViewGolden {
  validStartRequests: Array<{ name: string; request: Json }>;
  rejectedStartRequests: Array<{ name: string; request: Json }>;
  validRecordAnswerRequests: Array<{ name: string; request: Json }>;
  rejectedRecordAnswerRequests: Array<{ name: string; request: Json }>;
}

let schema: { $defs: Record<string, SchemaNode> };
let attempt: AttemptGolden;
let result: ViewGolden;
let historical: ViewGolden;
const v: Record<string, Validate> = {};

const read = async <T>(name: string): Promise<T> => JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance", name), "utf8")) as T;

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8"));
  attempt = await read<AttemptGolden>("assessment.learner-attempt-view.v1.golden.json");
  result = await read<ViewGolden>("assessment.learner-result-view.v1.golden.json");
  historical = await read<ViewGolden>("assessment.historical-result-view.v1.golden.json");
  const g = await resolveGraph();
  for (const def of ["LearnerAttemptView", "LearnerResultView", "HistoricalResultView", "StartAttemptRequest", "RecordAnswerRequest"]) v[def] = g.def(MODULE, def);
});

const CASES = () =>
  [
    ["LearnerAttemptView", attempt, isLearnerAttemptView, hasLearnerAttemptViewIntegrity],
    ["LearnerResultView", result, isLearnerResultView, hasLearnerResultViewIntegrity],
    ["HistoricalResultView", historical, isHistoricalResultView, hasHistoricalResultViewIntegrity],
  ] as const;

describe("W9-C assessment.v1 — (a) registration", () => {
  it("is a v1 shared contract in the manifest, registered in MODULE_ORDER and reachable from index.json", async () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("shared");
    expect(entry!.name).toBe("assessment.learnerViews");
    expect(entry!.version).toBe(1);
    expect(entry!.milestone).toBe("W9-C");
    expect(MODULE_ORDER).toContain(MODULE);
    const index = await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8");
    for (const def of ["LearnerAttemptView", "LearnerResultView", "HistoricalResultView", "StartAttemptRequest", "RecordAnswerRequest"]) {
      expect(index, def).toContain(`${MODULE}#/$defs/${def}`);
    }
    expect(schema.$defs.AssessmentAttemptStatus!.enum).toEqual([...ASSESSMENT_ATTEMPT_STATUSES]);
    expect(schema.$defs.AssessmentResultOrigin!.enum).toEqual([...ASSESSMENT_RESULT_ORIGINS]);
    expect(schema.$defs.AssessmentSectionMappingStatus!.enum).toEqual([...ASSESSMENT_SECTION_MAPPING_STATUSES]);
    for (const g of [attempt, result, historical]) expect(g.contract).toBe("assessment.learnerViews");
  });
});

describe("W9-C assessment.v1 — (b) golden vectors", () => {
  it("valid views pass schema, predicate and the cross-element rule", () => {
    for (const [def, g, isView, integrity] of CASES()) {
      expect(g.def).toBe(def);
      expect(g.validViews.length, def).toBeGreaterThanOrEqual(3);
      for (const c of g.validViews) {
        expect(v[def]!(c.view), `${def}/${c.name}: ${JSON.stringify(v[def]!.errors)}`).toBe(true);
        expect(isView(c.view), `${def}/${c.name}`).toBe(true);
        expect(integrity(c.view as never), `${def}/${c.name}`).toBe(true);
      }
    }
  });

  it("rejected views fail schema AND predicate", () => {
    for (const [def, g, isView] of CASES()) {
      expect(g.rejectedViews.length, def).toBeGreaterThanOrEqual(8);
      for (const c of g.rejectedViews) {
        expect(v[def]!(c.view), `${def}/${c.name}`).toBe(false);
        expect(isView(c.view), `${def}/${c.name}`).toBe(false);
      }
    }
  });

  it("integrityOnly views are schema-valid and fail ONLY the cross-element rule (bites)", () => {
    for (const [def, g, isView, integrity] of CASES()) {
      expect(g.integrityOnly.length, def).toBeGreaterThanOrEqual(3);
      for (const c of g.integrityOnly) {
        expect(v[def]!(c.view), `${def}/${c.name}: ${JSON.stringify(v[def]!.errors)}`).toBe(true);
        expect(isView(c.view), `${def}/${c.name}`).toBe(true);
        expect(integrity(c.view as never), `${def}/${c.name}`).toBe(false);
      }
    }
  });

  it("start and record-answer request bodies: valid pass, rejected fail (a duplicate id fails the uniqueness rule too)", () => {
    for (const c of attempt.validStartRequests) {
      expect(v.StartAttemptRequest!(c.request), c.name).toBe(true);
      expect(isStartAttemptRequest(c.request) && hasStartAttemptRequestIntegrity(c.request as never), c.name).toBe(true);
    }
    for (const c of attempt.rejectedStartRequests) {
      expect(v.StartAttemptRequest!(c.request), c.name).toBe(false);
      expect(isStartAttemptRequest(c.request) && hasStartAttemptRequestIntegrity(c.request as never), c.name).toBe(false);
    }
    for (const c of attempt.validRecordAnswerRequests) {
      expect(v.RecordAnswerRequest!(c.request), c.name).toBe(true);
      expect(isRecordAnswerRequest(c.request), c.name).toBe(true);
    }
    for (const c of attempt.rejectedRecordAnswerRequests) {
      expect(v.RecordAnswerRequest!(c.request), c.name).toBe(false);
      expect(isRecordAnswerRequest(c.request), c.name).toBe(false);
    }
  });
});

describe("W9-C assessment.v1 — (c) the learner key ban (T10, D-W9-8) at runtime", () => {
  it("no valid view or request carries a forbidden learner key at any depth", () => {
    for (const [def, g] of CASES()) for (const c of g.validViews) expect(findForbiddenLearnerKeys(c.view), `${def}/${c.name}`).toEqual([]);
    for (const c of [...attempt.validStartRequests, ...attempt.validRecordAnswerRequests]) expect(findForbiddenLearnerKeys(c.request), c.name).toEqual([]);
  });

  it("BITE: the smuggled keys of the rejected vectors are found by the scanner", () => {
    const byName = (g: ViewGolden, n: string) => g.rejectedViews.find((c) => c.name === n)!.view;
    expect(findForbiddenLearnerKeys(byName(attempt, "answers-key-instead-of-responses"))).toEqual(["$.answers"]);
    expect(findForbiddenLearnerKeys(byName(attempt, "correct-option-id-on-response"))).toEqual(["$.responses[0].correctOptionId"]);
    expect(findForbiddenLearnerKeys(byName(attempt, "scoring-policy-id-on-view"))).toEqual(["$.scoringPolicyId"]);
    expect(findForbiddenLearnerKeys(byName(result, "correct-count-key"))).toEqual(["$.sections[0].correctCount"]);
    expect(findForbiddenLearnerKeys(byName(historical, "scoring-policy-id"))).toEqual(["$.scoringPolicyId"]);
  });
});

describe("W9-C assessment.v1 — (d) the request bodies carry no user or Preparation selector (T9, D-W9-7)", () => {
  it("no property of the two request bodies names a user, learner or Preparation", () => {
    for (const def of ["StartAttemptRequest", "RecordAnswerRequest"]) {
      for (const f of Object.keys(schema.$defs[def]!.properties ?? {})) expect(`${def}.${f}`).not.toMatch(/user|learner|preparation/i);
    }
    expect(attempt.rejectedStartRequests.map((c) => c.name)).toEqual(expect.arrayContaining(["user-selector", "preparation-selector"]));
  });
});

describe("W9-C assessment.v1 — (e) TS mirror parity", () => {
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
    const pairs: Array<[readonly string[], string]> = [
      [LEARNER_ATTEMPT_QUESTION_FIELDS, "LearnerAttemptQuestion"],
      [LEARNER_ATTEMPT_RESPONSE_FIELDS, "LearnerAttemptResponse"],
      [LEARNER_ATTEMPT_VIEW_FIELDS, "LearnerAttemptView"],
      [LEARNER_RESULT_SECTION_FIELDS, "LearnerResultSection"],
      [LEARNER_RESULT_VIEW_FIELDS, "LearnerResultView"],
      [HISTORICAL_RESULT_SECTION_FIELDS, "HistoricalResultSection"],
      [HISTORICAL_RESULT_VIEW_FIELDS, "HistoricalResultView"],
      [START_ATTEMPT_REQUEST_FIELDS, "StartAttemptRequest"],
      [RECORD_ANSWER_REQUEST_FIELDS, "RecordAnswerRequest"],
    ];
    for (const [mirror, def] of pairs) expect(parity(mirror, def), def).toEqual([]);
    const closedDefs = Object.entries(schema.$defs).filter(([, d]) => d.properties).map(([n]) => n);
    expect(closedDefs.sort()).toEqual(pairs.map(([, d]) => d).sort());
  });

  it("BITE: a dropped and an invented field are both reported", () => {
    const issues = parity([...LEARNER_RESULT_SECTION_FIELDS.slice(1), "correctCount"], "LearnerResultSection");
    expect(issues).toContain("schema-only:subject");
    expect(issues).toContain("mirror-only:correctCount");
  });
});
