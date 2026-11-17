/**
 * @fileoverview W6-C — the two owner-fetch publication read contracts (WAVE6_EXECUTION_BRIEF §4 "W6-C" / "W6-S" / "W6-T";
 * §1 C3 / C6 / C7 / C24; §2 T3 / T5 / T9; D-W6-13): knowledgeEngine.getContentVersionDelivery v1 (+ the
 * knowledge-engine-delivery.v1 body vocabulary) and questionBank.getLearnerQuestionArtifact v1, with the runtime
 * predicates of `src/publication-read-contracts.ts`, held to
 * `contracts/conformance/{knowledge-engine.get-content-version-delivery,question-bank.get-learner-question-artifact}.v1.golden.json`.
 *
 *   KE — every golden response validates (Ajv) and its predicate agrees; `contentHash` = sha256(JCS(published body));
 *        `deliveryHash` = sha256(JCS(deliveryBody)); concept / fact_node are verbatim, a verbatim block keeps its body,
 *        the assessment is exactly `projectKeAssessmentForLearner(block, [])` with `edges: []` (C7) and no secret
 *        sentinel survives; a page's `resolvedBlocks` = `deliveryBody.blocks`; every rejected request / response fails.
 *   QB — every golden response validates and its predicate agrees; the rebuilt QuestionBankPublishedQuestionBody hashes
 *        to `contentHash` (C24); the artifact is exactly the W5-M learner artifact; no secret sentinel; rejections fail.
 *   Both — the learner key ban finds nothing; failure codes, caller and route paths are pinned to the schema text.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { beforeAll, describe, expect, it } from "vitest";

import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import { keCanonicalJson } from "../knowledge-engine-canonical-json.js";
import {
  KE_CONTENT_VERSION_DELIVERY_FAILURE_CODES,
  KE_CONTENT_VERSION_DELIVERY_PROJECTION_VERSION,
  KE_CONTENT_VERSION_DELIVERY_ROUTE_PROPERTY,
  PUBLICATION_READ_CALLER,
  QUESTION_BANK_LEARNER_ARTIFACT_FAILURE_CODES,
  QUESTION_BANK_LEARNER_ARTIFACT_ROUTE_PROPERTY,
  isKeDeliveryBlockBody,
  isKeDeliveryPageBody,
  isKeGetContentVersionDeliveryRequest,
  isKeGetContentVersionDeliveryResponse,
  isQuestionBankGetLearnerQuestionArtifactRequest,
  isQuestionBankGetLearnerQuestionArtifactResponse,
  keContentVersionDeliveryPath,
  keDeliveryHashInput,
  questionBankLearnerArtifactPath,
  rebuildQuestionBankPublishedQuestionBody,
} from "../publication-read-contracts.js";
import { isQuestionBankPublishedQuestionBody } from "../question-bank-contracts.js";
import { findForbiddenLearnerKeys, isKeAssessmentLearnerProjection, projectKeAssessmentForLearner } from "../question-delivery.js";

const BASE = "https://contracts.kpss-os.dev/schema/";
const KE_Q = "queries/knowledge-engine.get-content-version-delivery.v1.json";
const QB_Q = "queries/question-bank.get-learner-question-artifact.v1.json";
const KE_D = "shared/knowledge-engine-delivery.v1.json";

type Validate = ((value: unknown) => boolean) & { errors?: unknown };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Golden = any;
type SchemaDoc = { $id: string; "x-contract": Record<string, unknown>; $defs: Record<string, Record<string, unknown>> };

const id = (rel: string) => `${BASE}${rel}`;
const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const jcsSha = (v: unknown) => sha256(keCanonicalJson(v));
const golden = async (name: string): Promise<Golden> => JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance", name), "utf8"));

let ajv: InstanceType<typeof Ajv2020>;
let docs: Map<string, SchemaDoc>;
let ke: Golden;
let qb: Golden;
let w5m: Golden;
const def = (rel: string, name: string) => ajv.getSchema(`${id(rel)}#/$defs/${name}`) as Validate;

beforeAll(async () => {
  const reg = await loadRegistry();
  ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  docs = new Map(reg.modules.map((m) => [m.id as string, m.doc as SchemaDoc]));
  ke = await golden("knowledge-engine.get-content-version-delivery.v1.golden.json");
  qb = await golden("question-bank.get-learner-question-artifact.v1.golden.json");
  w5m = await golden("question-delivery.artifacts.v1.golden.json");
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W6-C — knowledgeEngine.getContentVersionDelivery v1", () => {
  it("every golden response validates against the schema and the predicate, and every request is valid", () => {
    const res = def(KE_Q, "KeGetContentVersionDeliveryResponse");
    const req = def(KE_Q, "KeGetContentVersionDeliveryRequest");
    expect(ke.vectors.map((v: Golden) => v.response.artifactKind).sort()).toEqual(["block", "block", "concept", "fact_node", "page"]);
    for (const v of ke.vectors) {
      expect(res(v.response), `${v.name}: ${JSON.stringify(res.errors)}`).toBe(true);
      expect(isKeGetContentVersionDeliveryResponse(v.response), v.name).toBe(true);
      expect(req(v.request), v.name).toBe(true);
      expect(isKeGetContentVersionDeliveryRequest(v.request), v.name).toBe(true);
      expect(v.request.contentVersionId).toBe(v.response.contentVersionId);
      // the artifact wrapper of content-delivery.v1 accepts exactly the same object
      expect(def("shared/content-delivery.v1.json", "KeContentVersionDeliveryArtifact")(v.response), v.name).toBe(true);
    }
  });

  it("contentHash = sha256(JCS(published body)) and deliveryHash = sha256(JCS(deliveryBody))", () => {
    for (const v of ke.vectors) {
      expect(v.response.contentHash, v.name).toBe(jcsSha(v.publishedBody));
      expect(v.response.deliveryHash, v.name).toBe(sha256(keDeliveryHashInput(v.response.deliveryBody)));
      expect(v.response.artifactId, v.name).toBe(v.publishedBody.artifactId);
      expect(v.response.artifactKind, v.name).toBe(v.publishedBody.kind);
      expect(v.response.deliveryProjectionVersion).toBe(KE_CONTENT_VERSION_DELIVERY_PROJECTION_VERSION);
    }
  });

  it("T9 per kind: concept / fact_node verbatim, a verbatim block keeps its body, the page is its resolved block list", () => {
    const by = (name: string) => ke.vectors.find((v: Golden) => v.name === name);
    for (const name of ["concept-verbatim", "fact-node-verbatim"]) expect(by(name).response.deliveryBody, name).toEqual(by(name).publishedBody);
    const block = by("block-definition-verbatim-body");
    expect(block.response.deliveryBody).toEqual({ type: block.publishedBody.type, body: block.publishedBody.body });
    expect(isKeDeliveryBlockBody(block.response.deliveryBody)).toBe(true);
    const page = by("page-resolved-blocks");
    expect(isKeDeliveryPageBody(page.response.deliveryBody)).toBe(true);
    expect(page.response.resolvedBlocks).toEqual(page.response.deliveryBody.blocks);
    expect(page.response.deliveryBody.blocks.map((b: Golden) => [b.blockId, b.blockVersion, b.resolutionMode])).toEqual(
      page.publishedBody.blocks.map((b: Golden) => [b.blockId, b.blockVersion, b.resolutionMode]),
    );
    expect(page.response.deliveryBody.blocks.map((b: Golden) => b.position)).toEqual([0, 1]);
    for (const v of ke.vectors) if (v.response.artifactKind !== "page") expect(v.response.resolvedBlocks, v.name).toEqual([]);
  });

  it("the assessment block delivers exactly the learner projection with NO edges (C7) and no secret survives", () => {
    const a = ke.vectors.find((v: Golden) => v.name === "block-assessment-learner-projection-no-edges");
    const body = a.response.deliveryBody;
    expect(body.type).toBe("assessment");
    expect(body.body).toEqual(projectKeAssessmentForLearner(a.publishedBody, []));
    expect(body.body.edges).toEqual([]);
    expect(isKeAssessmentLearnerProjection(body.body)).toBe(true);
    expect(def("shared/question-delivery.v1.json", "KeAssessmentLearnerProjection")(body.body)).toBe(true);
    // the published body really holds the secrets (the vector bites) …
    const published = JSON.stringify(a.publishedBody);
    expect((ke.secretSentinels as string[]).every((s) => published.includes(s))).toBe(true);
    expect(findForbiddenLearnerKeys(a.publishedBody).length).toBeGreaterThan(0);
    // … and no response carries any of them
    for (const v of ke.vectors) {
      const text = JSON.stringify(v.response);
      for (const s of ke.secretSentinels) expect(text.includes(s), `${v.name} ${s}`).toBe(false);
      expect(findForbiddenLearnerKeys(v.response), v.name).toEqual([]);
    }
  });

  it("every rejected request and response fails the schema and the predicate", () => {
    const res = def(KE_Q, "KeGetContentVersionDeliveryResponse");
    const req = def(KE_Q, "KeGetContentVersionDeliveryRequest");
    expect(ke.rejectedResponses.length).toBeGreaterThanOrEqual(10);
    for (const r of ke.rejectedResponses) {
      expect(res(r.response), r.name).toBe(false);
      expect(isKeGetContentVersionDeliveryResponse(r.response), r.name).toBe(false);
    }
    for (const r of ke.rejectedRequests) {
      expect(req(r.request), r.name).toBe(false);
      expect(isKeGetContentVersionDeliveryRequest(r.request), r.name).toBe(false);
    }
  });

  it("predicate-only rules: a page whose resolvedBlocks differ from its body, or a block with resolvedBlocks, is refused", () => {
    const page = structuredClone(ke.vectors.find((v: Golden) => v.name === "page-resolved-blocks").response);
    const swapped = { ...page, resolvedBlocks: [...page.resolvedBlocks].reverse() };
    expect(isKeGetContentVersionDeliveryResponse(swapped)).toBe(false);
    const block = structuredClone(ke.vectors.find((v: Golden) => v.name === "block-definition-verbatim-body").response);
    expect(isKeGetContentVersionDeliveryResponse({ ...block, resolvedBlocks: page.resolvedBlocks })).toBe(false);
    const concept = structuredClone(ke.vectors.find((v: Golden) => v.name === "concept-verbatim").response);
    expect(isKeGetContentVersionDeliveryResponse({ ...concept, artifactKind: "fact_node" })).toBe(false);
  });

  it("failure codes, projection version, caller, property and path are the schema's", () => {
    const doc = docs.get(id(KE_Q))!;
    expect(KE_CONTENT_VERSION_DELIVERY_FAILURE_CODES).toEqual(doc.$defs.KeContentVersionDeliveryFailureCode!.enum);
    for (const f of ke.failures) expect(KE_CONTENT_VERSION_DELIVERY_FAILURE_CODES, f.name).toContain(f.failure.code);
    expect(KE_CONTENT_VERSION_DELIVERY_PROJECTION_VERSION).toBe(docs.get(id(KE_D))!.$defs.KeDeliveryProjectionVersion!.const);
    const transport = String(doc["x-contract"].transport);
    const cv = ke.vectors[0].response.contentVersionId;
    expect(transport).toContain(keContentVersionDeliveryPath(cv).replace(cv, "{contentVersionId}"));
    expect(transport).toContain(`\`${PUBLICATION_READ_CALLER}\``);
    expect(transport).toContain(KE_CONTENT_VERSION_DELIVERY_ROUTE_PROPERTY);
    expect(() => keContentVersionDeliveryPath("0000000A-0000-4000-8000-0000006000AB")).toThrow(TypeError);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W6-C — questionBank.getLearnerQuestionArtifact v1", () => {
  it("every golden response validates against the schema and the predicate, and every request is valid", () => {
    const res = def(QB_Q, "QuestionBankGetLearnerQuestionArtifactResponse");
    const req = def(QB_Q, "QuestionBankGetLearnerQuestionArtifactRequest");
    expect(qb.vectors.length).toBe(w5m.scenarios.length);
    for (const v of qb.vectors) {
      expect(res(v.response), `${v.name}: ${JSON.stringify(res.errors)}`).toBe(true);
      expect(isQuestionBankGetLearnerQuestionArtifactResponse(v.response), v.name).toBe(true);
      expect(req(v.request), v.name).toBe(true);
      expect(isQuestionBankGetLearnerQuestionArtifactRequest(v.request), v.name).toBe(true);
      expect(def("shared/content-delivery.v1.json", "LearnerQuestionDeliveryArtifact")(v.response), v.name).toBe(true);
    }
  });

  it("C24: the rebuilt QuestionBankPublishedQuestionBody hashes to contentHash (and a mutation does not)", () => {
    for (const v of qb.vectors) {
      const body = rebuildQuestionBankPublishedQuestionBody(v.response);
      expect(isQuestionBankPublishedQuestionBody(body), v.name).toBe(true);
      expect(def("events/question-bank-question-version-published.v1.json", "QuestionBankPublishedQuestionBody")(body), v.name).toBe(true);
      expect(jcsSha(body), v.name).toBe(v.response.contentHash);
      expect(jcsSha({ ...body, stem: `${body.stem} ` }), v.name).not.toBe(v.response.contentHash);
    }
  });

  it("the artifact is exactly the W5-M learner artifact of the same version; no secret reaches the response", () => {
    for (const v of qb.vectors) {
      const scenario = w5m.scenarios.find((s: Golden) => s.name === v.name);
      expect(v.response.artifact, v.name).toEqual(scenario.learner);
      expect([v.response.questionId, v.response.publishSequence, v.response.rationaleReleasePolicy, v.response.contentHash]).toEqual([
        scenario.version.questionId,
        scenario.version.publishSequence,
        scenario.version.rationaleReleasePolicy,
        scenario.version.contentHash,
      ]);
      expect(findForbiddenLearnerKeys(v.response), v.name).toEqual([]);
      const text = JSON.stringify(v.response);
      for (const s of v.secretSentinels) expect(text.includes(s), `${v.name} ${s}`).toBe(false);
    }
  });

  it("every rejected request and response fails the schema and the predicate", () => {
    const res = def(QB_Q, "QuestionBankGetLearnerQuestionArtifactResponse");
    const req = def(QB_Q, "QuestionBankGetLearnerQuestionArtifactRequest");
    for (const r of qb.rejectedResponses) {
      expect(res(r.response), r.name).toBe(false);
      expect(isQuestionBankGetLearnerQuestionArtifactResponse(r.response), r.name).toBe(false);
    }
    for (const r of qb.rejectedRequests) {
      expect(req(r.request), r.name).toBe(false);
      expect(isQuestionBankGetLearnerQuestionArtifactRequest(r.request), r.name).toBe(false);
    }
  });

  it("predicate-only rules: version-id echo and T7 released rationale", () => {
    const good = structuredClone(qb.vectors.find((v: Golden) => v.response.rationaleReleasePolicy === "ALWAYS").response);
    expect(isQuestionBankGetLearnerQuestionArtifactResponse({ ...good, questionVersionId: good.questionId })).toBe(false);
    expect(good.artifact.releasedRationale).not.toBeNull();
    expect(isQuestionBankGetLearnerQuestionArtifactResponse({ ...good, rationaleReleasePolicy: "NEVER" })).toBe(false);
  });

  it("failure codes, caller, property and path are the schema's", () => {
    const doc = docs.get(id(QB_Q))!;
    expect(QUESTION_BANK_LEARNER_ARTIFACT_FAILURE_CODES).toEqual(doc.$defs.QuestionBankLearnerQuestionArtifactFailureCode!.enum);
    for (const f of qb.failures) expect(QUESTION_BANK_LEARNER_ARTIFACT_FAILURE_CODES, f.name).toContain(f.failure.code);
    const transport = String(doc["x-contract"].transport);
    const qv = qb.vectors[0].response.questionVersionId;
    expect(transport).toContain(questionBankLearnerArtifactPath(qv).replace(qv, "{questionVersionId}"));
    expect(transport).toContain(`\`${PUBLICATION_READ_CALLER}\``);
    expect(transport).toContain(QUESTION_BANK_LEARNER_ARTIFACT_ROUTE_PROPERTY);
    expect(() => questionBankLearnerArtifactPath("not-a-uuid")).toThrow(TypeError);
  });
});
