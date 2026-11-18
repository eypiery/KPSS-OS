/**
 * @fileoverview W7-C — the `progress.getLearningBaseline` v1 query contract (WAVE7_EXECUTION_BRIEF §4 "W7-C", T6, T19,
 * T22, C21).
 *
 *   (a) registration — manifest entry (query, v1, milestone W7-C, the internal transport naming the one caller), its
 *       MODULE_ORDER position next to the other progress snapshot queries, index.json;
 *   (b) golden vectors — valid requests / responses pass the Ajv-compiled RESOLVED schema AND the hand-written predicate
 *       (and the page-order rule); rejected ones fail both; `orderOnly` vectors are schema-valid and fail only the
 *       page-order rule;
 *   (c) the raw-vs-digest boundary — the response carries RAW free text and `masteryComponentsText` (it is not an outbox
 *       envelope), the facts never do; `photo_path` is `hasPhoto` on both sides; no Preparation key anywhere;
 *   (d) TS mirror parity — every closed object's field list equals the schema, with a bite;
 *   (e) T22 alignment with the facts — every row column shared with a fact state has the SAME schema domain there.
 *   (f) lossless generated bindings — no IR-resolved position `$ref`s a multi-type def, so the baseline `tags` is an
 *       open JSON list in Java / Kotlin / Go (a nested or NULL tag element never fails a consumer's deserialization).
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
  LEARNING_BASELINE_CALLER_ID,
  LEARNING_BASELINE_LEARNER_FIELDS,
  LEARNING_BASELINE_PATH,
  LEARNING_BASELINE_REQUEST_FIELDS,
  LEARNING_BASELINE_RESPONSE_FIELDS,
  LEARNING_BASELINE_SR_ITEM_FIELDS,
  LEARNING_BASELINE_SR_REVIEW_FIELDS,
  LEARNING_BASELINE_STUDY_SESSION_FIELDS,
  LEARNING_BASELINE_TOPIC_PROGRESS_FIELDS,
  LEARNING_BASELINE_WATERMARK_FIELDS,
  LEARNING_BASELINE_WRONG_ANSWER_FIELDS,
  hasLearningBaselinePageOrder,
  isGetLearningBaselineRequest,
  isGetLearningBaselineResponse,
  type GetLearningBaselineResponse,
} from "../learning-baseline-snapshot.js";

const MODULE = "queries/progress.get-learning-baseline.v1.json";
type Json = Record<string, unknown>;
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  pattern?: string;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  format?: string;
  items?: SchemaNode;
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
  rejectedResponses: Array<{ name: string; orderOnly?: boolean; limit?: number; response: Json }>;
}
type Validate = ((v: unknown) => boolean) & { errors?: unknown };

let schema: SchemaDoc;
let golden: Golden;
let vReq: Validate;
let vRes: Validate;
const factDocs = new Map<string, SchemaDoc>();

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8")) as SchemaDoc;
  golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/progress.get-learning-baseline.v1.golden.json"), "utf8")) as Golden;
  const { def } = await resolveGraph();
  vReq = def(MODULE, "GetLearningBaselineRequest") as Validate;
  vRes = def(MODULE, "GetLearningBaselineResponse") as Validate;
  for (const f of ["topic-progress-changed", "wrong-answer-changed", "sr-review-recorded", "study-session-state-changed", "sr-item-state-changed"]) {
    factDocs.set(f, JSON.parse(await readFile(path.join(SCHEMA_ROOT, `events/${f}.v1.json`), "utf8")) as SchemaDoc);
  }
});

function fieldParity(mirror: readonly string[], node: SchemaNode | undefined): string[] {
  if (!node) return ["<missing $def>"];
  const declared = Object.keys(node.properties ?? {});
  const out: string[] = [];
  for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
  for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
  if (node.additionalProperties !== false) out.push("schema-object-open");
  return out;
}

/** Every object key at any depth of a JSON value. */
function allKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) for (const x of value) allKeys(x, out);
  else if (value && typeof value === "object") {
    for (const [k, x] of Object.entries(value as Json)) {
      out.push(k);
      allKeys(x, out);
    }
  }
  return out;
}

describe("W7-C progress.getLearningBaseline v1 — (a) registration", () => {
  it("is a v1 query of milestone W7-C, internal GET, caller platform-learning only", async () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("query");
    expect(entry!.name).toBe("progress.getLearningBaseline");
    expect(entry!.version).toBe(1);
    expect(entry!.milestone).toBe("W7-C");
    expect(entry!.transport).toContain(`GET ${LEARNING_BASELINE_PATH}?afterUserId=&limit=`);
    expect(entry!.transport).toContain(`\`${LEARNING_BASELINE_CALLER_ID}\` only`);
    expect(entry!.transport).toContain("LEARNING_BASELINE_ONLY_CALLER_IDS");
    expect(golden.contract).toBe("progress.getLearningBaseline");
    expect(golden.contractVersion).toBe(1);
  });

  it("sits next to the other progress snapshot queries (the W6-C queries stay last) and is reachable from index.json", async () => {
    expect(MODULE_ORDER.indexOf(MODULE)).toBe(MODULE_ORDER.indexOf("queries/progress.get-review-item-snapshot.v1.json") + 1);
    expect(MODULE_ORDER.slice(-2)).toEqual([
      "queries/knowledge-engine.get-content-version-delivery.v1.json",
      "queries/question-bank.get-learner-question-artifact.v1.json",
    ]);
    const index = await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8");
    expect(index).toContain(`${MODULE}#/$defs/GetLearningBaselineRequest`);
    expect(index).toContain(`${MODULE}#/$defs/GetLearningBaselineResponse`);
  });
});

describe("W7-C progress.getLearningBaseline v1 — (b) golden vectors and predicate parity", () => {
  it("valid requests pass the schema AND the predicate; rejected requests fail both", () => {
    for (const g of golden.validRequests) {
      expect(vReq(g.request), `${g.name}: ${JSON.stringify(vReq.errors)}`).toBe(true);
      expect(isGetLearningBaselineRequest(g.request), g.name).toBe(true);
    }
    expect(golden.rejectedRequests.length).toBeGreaterThanOrEqual(5);
    for (const g of golden.rejectedRequests) {
      expect(vReq(g.request), g.name).toBe(false);
      expect(isGetLearningBaselineRequest(g.request), g.name).toBe(false);
    }
  });

  it("valid responses pass the schema, the predicate AND the page-order rule", () => {
    for (const g of golden.validResponses) {
      expect(vRes(g.response), `${g.name}: ${JSON.stringify(vRes.errors)}`).toBe(true);
      expect(isGetLearningBaselineResponse(g.response), g.name).toBe(true);
      expect(hasLearningBaselinePageOrder(g.response as unknown as GetLearningBaselineResponse, g.limit), g.name).toBe(true);
    }
  });

  it("rejected responses fail the schema AND the predicate; orderOnly vectors fail only the page-order rule", () => {
    expect(golden.rejectedResponses.filter((g) => !g.orderOnly).length).toBeGreaterThanOrEqual(10);
    expect(golden.rejectedResponses.filter((g) => g.orderOnly).length).toBeGreaterThanOrEqual(3);
    for (const g of golden.rejectedResponses) {
      if (g.orderOnly) {
        expect(vRes(g.response), g.name).toBe(true);
        expect(isGetLearningBaselineResponse(g.response), g.name).toBe(true);
        expect(hasLearningBaselinePageOrder(g.response as unknown as GetLearningBaselineResponse, g.limit), g.name).toBe(false);
      } else {
        expect(vRes(g.response), g.name).toBe(false);
        expect(isGetLearningBaselineResponse(g.response), g.name).toBe(false);
      }
    }
  });

  it("the T22 degradation rows of the first valid page are returned exactly (empty / unknown codes, negative SMALLINTs, off-ladder step, tokens, nested / null tags)", () => {
    const page = golden.validResponses[0]!.response as unknown as GetLearningBaselineResponse;
    const l = page.learners[0]!;
    expect(l.srItems.some((i) => i.refType === "" && i.status === "" && i.lapseCount === -5 && i.currentStep === 2 && i.nextReviewDate === "UNREPRESENTABLE")).toBe(true);
    expect(l.studySessions.some((s) => s.date === "UNREPRESENTABLE" && s.createdAt === "UNREPRESENTABLE")).toBe(true);
    expect(l.wrongAnswers.some((w) => w.difficulty === "" && w.status === "bilinmeyen-durum" && w.tags.includes(null))).toBe(true);
    expect(l.wrongAnswers.some((w) => w.tags.some((t) => Array.isArray(t)))).toBe(true);
    expect(l.srReviews.some((r) => r.result === "cok-iyi" && r.stepAfter === -1)).toBe(true);
    expect(l.topicProgress.some((t) => t.masteryInputVersion === "9223372036854775807")).toBe(true);
    expect(page.learners[1]!.watermark).toEqual({ studySessionStream: 0, reviewItemStream: 0, learningFactStream: 0 });
  });
});

describe("W7-C progress.getLearningBaseline v1 — (c) the raw-vs-digest boundary and data minimisation", () => {
  it("the response carries RAW free text and the raw mastery_components::text; the facts carry only digests", () => {
    const wa = schema.$defs.LearningBaselineWrongAnswer!.properties!;
    expect(wa.correctReasoning!.type).toBe("string");
    expect(wa.source!.type).toEqual(["string", "null"]);
    expect(schema.$defs.LearningBaselineStudySession!.properties!.source!.type).toEqual(["string", "null"]);
    expect(schema.$defs.LearningBaselineTopicProgress!.properties!.masteryComponentsText!.type).toEqual(["string", "null"]);
    const shared = "https://contracts.kpss-os.dev/schema/shared/learning-legacy-values.v1.json#/$defs/";
    const fwa = factDocs.get("wrong-answer-changed")!.$defs.WrongAnswerFactState!.properties!;
    expect(fwa.correctReasoning!.$ref).toBe(`${shared}TextDigest`);
    expect(fwa.source!.$ref).toBe(`${shared}TextDigestOrNull`);
    expect(fwa.tags!.$ref).toBe(`${shared}TagsDigest`);
    expect(factDocs.get("study-session-state-changed")!.$defs.StudySessionFactState!.properties!.source!.$ref).toBe(`${shared}TextDigestOrNull`);
    expect(factDocs.get("topic-progress-changed")!.$defs.TopicProgressFactState!.properties!.masteryComponents!.$ref).toBe(`${shared}TextDigestOrNull`);
  });

  it("no schema object or golden key names a photo path or a Preparation key; hasPhoto is the only photo field", async () => {
    const keys = [...Object.values(schema.$defs).flatMap((d) => Object.keys(d.properties ?? {}))];
    expect(keys.filter((k) => /photo/i.test(k))).toEqual(["hasPhoto"]);
    expect(keys.filter((k) => /prepar/i.test(k))).toEqual([]);
    const raw = await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8");
    expect(raw).not.toMatch(/preparation[_-]?id/i);
    for (const g of golden.validResponses) expect(allKeys(g.response).filter((k) => /photoPath|photo_path|prepar/i.test(k)), g.name).toEqual([]);
  });
});

describe("W7-C progress.getLearningBaseline v1 — (d) TS mirror parity", () => {
  const pairs: Array<[string, readonly string[]]> = [
    ["GetLearningBaselineRequest", LEARNING_BASELINE_REQUEST_FIELDS],
    ["GetLearningBaselineResponse", LEARNING_BASELINE_RESPONSE_FIELDS],
    ["LearningBaselineLearner", LEARNING_BASELINE_LEARNER_FIELDS],
    ["LearningBaselineWatermark", LEARNING_BASELINE_WATERMARK_FIELDS],
    ["LearningBaselineStudySession", LEARNING_BASELINE_STUDY_SESSION_FIELDS],
    ["LearningBaselineWrongAnswer", LEARNING_BASELINE_WRONG_ANSWER_FIELDS],
    ["LearningBaselineSrItem", LEARNING_BASELINE_SR_ITEM_FIELDS],
    ["LearningBaselineSrReview", LEARNING_BASELINE_SR_REVIEW_FIELDS],
    ["LearningBaselineTopicProgress", LEARNING_BASELINE_TOPIC_PROGRESS_FIELDS],
  ];

  it("every closed object's field list equals the hand-written mirror", () => {
    for (const [def, fields] of pairs) expect(fieldParity(fields, schema.$defs[def]), def).toEqual([]);
    expect(schema.$defs.GetLearningBaselineRequest!.required).toEqual(["limit"]);
  });

  it("BITE: the parity check fails on a mutated copy", () => {
    const mutated = LEARNING_BASELINE_WRONG_ANSWER_FIELDS.map((f) => (f === "hasPhoto" ? "photoPath" : f));
    expect(fieldParity(mutated, schema.$defs.LearningBaselineWrongAnswer)).toEqual(["schema-only:hasPhoto", "mirror-only:photoPath"]);
  });
});

describe("W7-C progress.getLearningBaseline v1 — (e) the baseline rows and the fact states share one T22 projection", () => {
  /** A column's schema domain with its documentation stripped (the `$ref` target or the inline constraint set). */
  const domain = (n: SchemaNode | undefined): string => {
    if (!n) return "<absent>";
    const rest: Record<string, unknown> = { ...n };
    delete rest.description;
    return JSON.stringify(rest);
  };
  const rows: Array<[string, string, string, string[]]> = [
    ["LearningBaselineStudySession", "study-session-state-changed", "StudySessionFactState", ["date", "subjectId", "topicId", "taskId", "questionCount", "correct", "wrong", "blank", "durationMin", "createdAt"]],
    ["LearningBaselineWrongAnswer", "wrong-answer-changed", "WrongAnswerFactState", ["subjectId", "topicId", "difficulty", "mistakeReason", "status", "consecutiveCorrect", "examId", "hasPhoto", "createdAt", "updatedAt"]],
    ["LearningBaselineSrItem", "sr-item-state-changed", "SrItemFactState", ["refType", "topicId", "wrongAnswerId", "currentStep", "nextReviewDate", "status", "lapseCount", "createdAt", "updatedAt"]],
    ["LearningBaselineSrReview", "sr-review-recorded", "SrReviewFactReview", ["result", "stepBefore", "stepAfter", "reviewedAt"]],
    ["LearningBaselineTopicProgress", "topic-progress-changed", "TopicProgressFactState", ["isCompleted", "masteryScore", "masteryCalculatedAt", "createdAt", "updatedAt"]],
  ];

  it("every column a baseline row shares with its fact state has the identical schema domain", () => {
    for (const [rowDef, fact, stateDef, columns] of rows) {
      const row = schema.$defs[rowDef]!.properties!;
      const state = factDocs.get(fact)!.$defs[stateDef]!.properties!;
      for (const c of columns) expect(domain(row[c]), `${rowDef}.${c} vs ${stateDef}.${c}`).toBe(domain(state[c]));
    }
  });

  it("the only columns that differ are the digested ones (raw in the baseline, digest in the fact) and the row identity", () => {
    for (const [rowDef, fact, stateDef, columns] of rows) {
      const rowCols = Object.keys(schema.$defs[rowDef]!.properties!);
      const stateCols = Object.keys(factDocs.get(fact)!.$defs[stateDef]!.properties!);
      const rowOnly = rowCols.filter((c) => !columns.includes(c)).sort();
      const stateOnly = stateCols.filter((c) => !columns.includes(c)).sort();
      const expected: Record<string, [string[], string[]]> = {
        LearningBaselineStudySession: [["source", "studySessionId"], ["source"]],
        LearningBaselineWrongAnswer: [["correctReasoning", "source", "tags", "wrongAnswerId"], ["correctReasoning", "source", "tags"]],
        LearningBaselineSrItem: [["reviewItemId"], []],
        LearningBaselineSrReview: [["reviewItemId", "srReviewId"], []],
        LearningBaselineTopicProgress: [["masteryComponentsText", "masteryInputVersion", "progressId", "topicKey"], ["masteryComponents"]],
      };
      expect([rowOnly, stateOnly], rowDef).toEqual(expected[rowDef]);
    }
  });
});

describe("W7-C progress.getLearningBaseline v1 — (f) the generated Java / Kotlin / Go bindings are lossless (T22)", () => {
  // The neutral IR renders a multi-type def (`type: ["string","null","array"]`) as its FIRST non-null base type, so a
  // direct `$ref` to `LegacyTagsElement` from a field (or an array's `items`) would generate `List<String>` /
  // `List<String>` / `[]string`: a nested TEXT[] value (or, in Kotlin / Go, a NULL element) that passes Ajv would then
  // fail Jackson / kotlinx / encoding/json in a baseline consumer and fail the learner's page closed.
  const SHARED = "https://contracts.kpss-os.dev/schema/shared/learning-legacy-values.v1.json";
  let sharedDefs: Record<string, SchemaNode & { anyOf?: SchemaNode[] }>;
  beforeAll(async () => {
    sharedDefs = (JSON.parse(await readFile(path.join(SCHEMA_ROOT, "shared/learning-legacy-values.v1.json"), "utf8")) as SchemaDoc).$defs;
  });

  const baseTypes = (t: string | string[] | undefined): string[] => (Array.isArray(t) ? t : t === undefined ? [] : [t]).filter((x) => x !== "null");

  /** Every IR-resolved position (a property, or the `items` of an IR-resolved typed array) that `$ref`s a multi-type def. */
  function collapsedRefs(doc: SchemaDoc): string[] {
    const out: string[] = [];
    const visit = (node: (SchemaNode & { anyOf?: SchemaNode[] }) | undefined, where: string): void => {
      if (!node) return;
      if (node.$ref) {
        const [uri, frag] = node.$ref.split("#");
        const name = frag!.replace("/$defs/", "");
        const target = uri === SHARED ? sharedDefs[name] : uri === "" ? doc.$defs[name] : undefined;
        if (target && baseTypes(target.type).length > 1) out.push(`${where} -> ${name}`);
        return;
      }
      if (node.type === undefined) return; // untyped (anyOf / oneOf) node: the IR's open JSON slot, never collapsed
      if (baseTypes(node.type).includes("array")) visit(node.items, `${where}[]`);
    };
    for (const [defName, def] of Object.entries(doc.$defs)) {
      for (const [field, node] of Object.entries(def.properties ?? {})) visit(node, `${defName}.${field}`);
    }
    return out;
  }

  it("no W7-C schema position the IR resolves points at a multi-type def (the baseline AND the five facts)", () => {
    expect(collapsedRefs(schema)).toEqual([]);
    for (const [fact, doc] of factDocs) expect(collapsedRefs(doc), fact).toEqual([]);
  });

  it("BITE: the guard flags the direct `$ref` spelling of tags", () => {
    const mutated = structuredClone(schema);
    mutated.$defs.LearningBaselineWrongAnswer!.properties!.tags = {
      type: "array",
      items: { $ref: `${SHARED}#/$defs/LegacyTagsElement` },
    };
    expect(collapsedRefs(mutated)).toEqual(["LearningBaselineWrongAnswer.tags[] -> LegacyTagsElement"]);
  });

  it("the generated baseline wrong-answer `tags` is an open JSON list in every runtime; TS keeps the recursive element", async () => {
    const java = await readFile(path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated/LearningBaselineWrongAnswer.java"), "utf8");
    expect(java).toMatch(/private java\.util\.List<Object> tags;/);
    expect(java).not.toMatch(/List<String> tags/);

    const kotlin = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    const kClass = kotlin.slice(kotlin.indexOf("data class LearningBaselineWrongAnswer("));
    expect(kClass.slice(0, kClass.indexOf("\n)"))).toMatch(/val tags: List<Any\?>,/);

    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    const gStruct = go.slice(go.indexOf("type LearningBaselineWrongAnswer struct {"));
    expect(gStruct.slice(0, gStruct.indexOf("\n}"))).toMatch(/\tTags\s+\[\]interface\{\}\s+`json:"tags"`/);

    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    const tInterface = ts.slice(ts.indexOf("export interface LearningBaselineWrongAnswer {"));
    expect(tInterface.slice(0, tInterface.indexOf("\n}"))).toMatch(/tags: \(string \| null \| LegacyTagsElement\[\]\)\[\];/);
  });
});
