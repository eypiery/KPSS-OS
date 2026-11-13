/**
 * @fileoverview W5-L — the Question Bank authoring contracts (WAVE5_EXECUTION_BRIEF §4 "W5-L" / §1 C14 / C16 / decisions
 * T7 / T9; WAVE5_KE_QB_PLAN §2.4): five commands (create / revise / submit / review / publish) and the
 * `question_bank.question_version.published` v1 event with its content-hash input.
 *
 * Pinned here: the six modules are registered, indexed, in the manifest and generated into every target; every
 * vocabulary is EXACTLY the V017 CHECK list (read from the committed migration); the closed objects are exactly the
 * event payload, the exam mapping, the published body and its option; the event payload carries no answer-key / rubric
 * / rationale / text field; the runtime predicates agree with the compiled JSON Schema on every golden vector (accept)
 * and are at least as strict on every rejected one; the content hash = sha256 of the RFC 8785 canonical JSON of the
 * closed body (recomputed with the KE canonicalizer); and the version / option ids are the deterministic name-based
 * UUIDs (recomputed with `node:crypto`).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import { keCanonicalJson } from "../knowledge-engine-canonical-json.js";
import {
  QUESTION_BANK_COMMAND_FAILURE_CODES,
  QUESTION_BANK_COMMAND_ROLES,
  QUESTION_BANK_DIFFICULTIES,
  QUESTION_BANK_IDENTITY_NAMESPACE,
  QUESTION_BANK_QUESTION_ORIGINS,
  QUESTION_BANK_RATIONALE_RELEASE_POLICIES,
  QUESTION_BANK_REVIEW_OUTCOMES,
  QUESTION_BANK_STATUSES,
  QUESTION_BANK_SUBJECTS,
  QUESTION_BANK_TRANSITIONS,
  isQuestionBankCreateQuestionRequest,
  isQuestionBankCreateQuestionResponse,
  isQuestionBankDraft,
  isQuestionBankPublishQuestionRequest,
  isQuestionBankPublishQuestionResponse,
  isQuestionBankPublishedQuestionBody,
  isQuestionBankReviewQuestionRequest,
  isQuestionBankReviewQuestionResponse,
  isQuestionBankReviseQuestionRequest,
  isQuestionBankReviseQuestionResponse,
  isQuestionBankSubmitQuestionForReviewRequest,
  isQuestionBankSubmitQuestionForReviewResponse,
  questionBankContentHashInput,
  questionBankStatusAfterReview,
  validateQuestionBankQuestionVersionPublishedEvent,
} from "../question-bank-contracts.js";

const BASE = "https://contracts.kpss-os.dev/schema/";
const MODULES = {
  create: "commands/question-bank.create-question.v1.json",
  revise: "commands/question-bank.revise-question.v1.json",
  submit: "commands/question-bank.submit-question-for-review.v1.json",
  review: "commands/question-bank.review-question.v1.json",
  publish: "commands/question-bank.publish-question.v1.json",
  event: "events/question-bank-question-version-published.v1.json",
} as const;
type CommandKey = Exclude<keyof typeof MODULES, "event">;
const COMMANDS: Record<CommandKey, { name: string; request: string; response: string }> = {
  create: { name: "questionBank.createQuestion", request: "QuestionBankCreateQuestionRequest", response: "QuestionBankCreateQuestionResponse" },
  revise: { name: "questionBank.reviseQuestion", request: "QuestionBankReviseQuestionRequest", response: "QuestionBankReviseQuestionResponse" },
  submit: {
    name: "questionBank.submitQuestionForReview",
    request: "QuestionBankSubmitQuestionForReviewRequest",
    response: "QuestionBankSubmitQuestionForReviewResponse",
  },
  review: { name: "questionBank.reviewQuestion", request: "QuestionBankReviewQuestionRequest", response: "QuestionBankReviewQuestionResponse" },
  publish: { name: "questionBank.publishQuestion", request: "QuestionBankPublishQuestionRequest", response: "QuestionBankPublishQuestionResponse" },
};
const REQUEST_PREDICATES: Record<CommandKey, (v: unknown) => boolean> = {
  create: isQuestionBankCreateQuestionRequest,
  revise: isQuestionBankReviseQuestionRequest,
  submit: isQuestionBankSubmitQuestionForReviewRequest,
  review: isQuestionBankReviewQuestionRequest,
  publish: isQuestionBankPublishQuestionRequest,
};
const RESPONSE_PREDICATES: Record<CommandKey, (v: unknown) => boolean> = {
  create: isQuestionBankCreateQuestionResponse,
  revise: isQuestionBankReviseQuestionResponse,
  submit: isQuestionBankSubmitQuestionForReviewResponse,
  review: isQuestionBankReviewQuestionResponse,
  publish: isQuestionBankPublishQuestionResponse,
};
const V017 = path.join(REPO_ROOT, "services/spring-platform/platform-foundation/src/main/resources/db/migration/V017__provision_question_bank.sql");
/** The W5-M / brief C16 learner key ban, applied to the QB event (payload) and the published body. */
const FORBIDDEN_LEARNER_KEYS = /^(answerKey|answer_key|correct|correctIndex|correctOptionId|correctOptionPosition|rubric|rationale|unreleasedRationale|rationaleUnreleased|solution.*|grading.*|stem|text)$/;

const id = (rel: string) => `${BASE}${rel}`;
const golden = (name: string) => path.join(REPO_ROOT, "contracts/conformance", name);
type Validate = ((value: unknown) => boolean) & { errors?: unknown };
type SchemaDoc = { "x-contract": Record<string, unknown>; $defs: Record<string, Record<string, unknown>> };
const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T;

function nameUuid(name: string): string {
  const h = createHash("md5").update(Buffer.from(name, "utf8")).digest();
  h[6] = (h[6]! & 0x0f) | 0x30;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = h.toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const versionId = (q: string, s: number) => nameUuid(`${QUESTION_BANK_IDENTITY_NAMESPACE}:question-version:${q}:${s}`);
const optionId = (v: string, p: number) => nameUuid(`${QUESTION_BANK_IDENTITY_NAMESPACE}:question-option:${v}:${p}`);

function allKeys(node: unknown, acc: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => allKeys(n, acc));
  else if (node && typeof node === "object") {
    for (const [k, val] of Object.entries(node)) {
      acc.push(k);
      allKeys(val, acc);
    }
  }
  return acc;
}

/** The literal list of a V017 `CHECK (<column> IN (...))` constraint. */
function v017List(sql: string, constraint: string): string[] {
  const at = sql.indexOf(`CONSTRAINT ${constraint}`);
  if (at < 0) throw new Error(`V017 has no ${constraint}`);
  const m = sql.slice(at).match(/IN \(([^)]*)\)/);
  if (!m) throw new Error(`${constraint} has no IN list`);
  return [...m[1]!.matchAll(/'([^']*)'/g)].map((x) => x[1]!);
}

let docs: Record<keyof typeof MODULES, SchemaDoc>;
let v: Record<string, Validate>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let g: Record<"event" | "commands", any>;

beforeAll(async () => {
  const reg = await loadRegistry();
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  const get = (rel: string, def: string) => ajv.getSchema(`${id(rel)}#/$defs/${def}`) as Validate;
  v = {
    draft: get(MODULES.create, "QuestionBankDraft"),
    event: get(MODULES.event, "QuestionBankQuestionVersionPublishedEvent"),
    body: get(MODULES.event, "QuestionBankPublishedQuestionBody"),
  };
  for (const [k, c] of Object.entries(COMMANDS)) {
    v[`${k}.request`] = get(MODULES[k as CommandKey], c.request);
    v[`${k}.response`] = get(MODULES[k as CommandKey], c.response);
  }
  docs = Object.fromEntries(
    await Promise.all(Object.entries(MODULES).map(async ([k, rel]) => [k, await readJson<SchemaDoc>(path.join(SCHEMA_ROOT, rel))])),
  ) as typeof docs;
  g = {
    event: await readJson(golden("question-bank.question-version-published.v1.golden.json")),
    commands: await readJson(golden("question-bank.commands.v1.golden.json")),
  };
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-L — the six contracts exist, are indexed, generated and current", () => {
  it("every module is registered and covered by the registry", async () => {
    const reg = await loadRegistry();
    for (const rel of Object.values(MODULES)) expect(reg.byId.has(id(rel)), rel).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
  });

  it("index.json references every QB def the generators must emit", async () => {
    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    const expected: Array<[string, string, string]> = [
      ...Object.entries(COMMANDS).flatMap(([k, c]): Array<[string, string, string]> => [
        [c.request.charAt(0).toLowerCase() + c.request.slice(1), MODULES[k as CommandKey], c.request],
        [c.response.charAt(0).toLowerCase() + c.response.slice(1), MODULES[k as CommandKey], c.response],
      ]),
      ["questionBankDraft", MODULES.create, "QuestionBankDraft"],
      ["questionBankDraftOption", MODULES.create, "QuestionBankDraftOption"],
      ["questionBankExamMapping", MODULES.create, "QuestionBankExamMapping"],
      ["questionBankPublishedOption", MODULES.event, "QuestionBankPublishedOption"],
      ["questionBankSubject", MODULES.create, "QuestionBankSubject"],
      ["questionBankStatus", MODULES.create, "QuestionBankStatus"],
      ["questionBankDifficulty", MODULES.create, "QuestionBankDifficulty"],
      ["questionBankRationaleReleasePolicy", MODULES.create, "QuestionBankRationaleReleasePolicy"],
      ["questionBankCommandFailureCode", MODULES.create, "QuestionBankCommandFailureCode"],
      ["questionBankReviewOutcome", MODULES.review, "QuestionBankReviewOutcome"],
      ["questionBankQuestionVersionPublishedEvent", MODULES.event, "QuestionBankQuestionVersionPublishedEvent"],
      ["questionBankQuestionOrigin", MODULES.event, "QuestionBankQuestionOrigin"],
      ["questionBankPublishedQuestionBody", MODULES.event, "QuestionBankPublishedQuestionBody"],
    ];
    for (const [key, rel, def] of expected) {
      expect(index.properties[key]?.$ref, key).toBe(`${id(rel)}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("the manifest carries each module with its kind, name, version and metadata; every command transport is NOT BOUND", () => {
    const find = (name: string) => NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === name);
    for (const [k, c] of Object.entries(COMMANDS)) {
      expect(find(c.name), c.name).toMatchObject({ kind: "command", version: 1, schemaId: id(MODULES[k as CommandKey]), milestone: "W5-L" });
      expect(String(find(c.name)?.transport), c.name).toMatch(/^NOT BOUND/);
      expect(docs[k as CommandKey]["x-contract"].name).toBe(c.name);
    }
    expect(find("question_bank.question_version.published")).toMatchObject({
      kind: "event",
      version: 1,
      eventType: "question_bank.question_version.published",
      envelopeMajor: 1,
      schemaId: id(MODULES.event),
      milestone: "W5-L",
    });
    expect(docs.event["x-contract"]).toMatchObject({ producer: "platform-question-bank", aggregateType: "question_bank_question" });
    expect(docs.event.$defs.QuestionBankQuestionVersionPublishedEnvelopeVersion!.pattern).toBe(`^${docs.event["x-contract"].version}\\.\\d+\\.\\d+$`);
  });

  it("the generated targets are current (no drift, no orphan)", async () => {
    expect(await auditGenerated(await generateRelative())).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-L — vocabularies are exactly the committed V017 CHECK lists", () => {
  it("subject / status / origin / difficulty / release policy / review outcome / role", async () => {
    const sql = await readFile(V017, "utf8");
    const enumOf = (doc: SchemaDoc, def: string) => doc.$defs[def]!.enum as string[];
    expect(enumOf(docs.create, "QuestionBankSubject")).toEqual(v017List(sql, "chk_question_subject"));
    expect(enumOf(docs.create, "QuestionBankStatus")).toEqual(v017List(sql, "chk_question_status"));
    expect(enumOf(docs.event, "QuestionBankQuestionOrigin")).toEqual(v017List(sql, "chk_question_origin"));
    expect(enumOf(docs.create, "QuestionBankDifficulty")).toEqual(v017List(sql, "chk_question_version_difficulty"));
    expect(enumOf(docs.create, "QuestionBankRationaleReleasePolicy")).toEqual(v017List(sql, "chk_question_version_release_policy"));
    expect(enumOf(docs.review, "QuestionBankReviewOutcome")).toEqual(v017List(sql, "chk_question_review_outcome"));
    expect([...new Set(Object.values(QUESTION_BANK_COMMAND_ROLES))].every((r) => v017List(sql, "chk_question_bank_role_grant_role").includes(r))).toBe(true);
  });

  it("the runtime constants equal the schema enums in order (and the inline nullable difficulty lists restate them)", () => {
    expect(QUESTION_BANK_SUBJECTS).toEqual(docs.create.$defs.QuestionBankSubject!.enum);
    expect(QUESTION_BANK_STATUSES).toEqual(docs.create.$defs.QuestionBankStatus!.enum);
    expect(QUESTION_BANK_DIFFICULTIES).toEqual(docs.create.$defs.QuestionBankDifficulty!.enum);
    expect(QUESTION_BANK_RATIONALE_RELEASE_POLICIES).toEqual(docs.create.$defs.QuestionBankRationaleReleasePolicy!.enum);
    expect(QUESTION_BANK_COMMAND_FAILURE_CODES).toEqual(docs.create.$defs.QuestionBankCommandFailureCode!.enum);
    expect(QUESTION_BANK_REVIEW_OUTCOMES).toEqual(docs.review.$defs.QuestionBankReviewOutcome!.enum);
    expect(QUESTION_BANK_QUESTION_ORIGINS).toEqual(docs.event.$defs.QuestionBankQuestionOrigin!.enum);
    const nullableDifficulty = [...QUESTION_BANK_DIFFICULTIES, null];
    const draftProps = docs.create.$defs.QuestionBankDraft!.properties as Record<string, { enum?: unknown[] }>;
    const payloadProps = docs.event.$defs.QuestionBankQuestionVersionPublishedPayload!.properties as Record<string, { enum?: unknown[] }>;
    const bodyProps = docs.event.$defs.QuestionBankPublishedQuestionBody!.properties as Record<string, { enum?: unknown[] }>;
    for (const props of [draftProps, payloadProps, bodyProps]) expect(props.difficulty!.enum).toEqual(nullableDifficulty);
  });

  it("the lifecycle and the command roles are the golden ones; review outcomes map as the KE review service", () => {
    expect(g.event.lifecycle.transitions).toEqual(QUESTION_BANK_TRANSITIONS);
    expect(g.event.lifecycle.commandRoles).toEqual(QUESTION_BANK_COMMAND_ROLES);
    for (const t of QUESTION_BANK_TRANSITIONS) if ("outcome" in t) expect(questionBankStatusAfterReview(t.outcome)).toBe(t.to);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-L — closed objects and the learner-safe event", () => {
  it("exactly the event payload, the published body + option and the exam mapping are CLOSED; every command stays open", () => {
    const closed = (doc: SchemaDoc) => Object.entries(doc.$defs).filter(([, d]) => "additionalProperties" in d).map(([n, d]) => `${n}=${String(d.additionalProperties)}`);
    expect(closed(docs.event).sort()).toEqual(
      ["QuestionBankPublishedOption=false", "QuestionBankPublishedQuestionBody=false", "QuestionBankQuestionVersionPublishedPayload=false"].sort(),
    );
    expect(closed(docs.create)).toEqual(["QuestionBankExamMapping=false"]);
    for (const k of ["revise", "submit", "review", "publish"] as const) expect(closed(docs[k]), k).toEqual([]);
  });

  it("every payload / body field is required, and no field name is an answer-key, rubric, rationale-text or text field (C16)", () => {
    for (const def of ["QuestionBankQuestionVersionPublishedPayload", "QuestionBankPublishedQuestionBody"]) {
      const d = docs.event.$defs[def] as { properties: Record<string, unknown>; required: string[] };
      expect([...d.required].sort(), def).toEqual(Object.keys(d.properties).sort());
    }
    const payloadKeys = Object.keys((docs.event.$defs.QuestionBankQuestionVersionPublishedPayload as { properties: object }).properties);
    for (const k of payloadKeys) expect(k, `payload.${k}`).not.toMatch(FORBIDDEN_LEARNER_KEYS);
    const bodyKeys = Object.keys((docs.event.$defs.QuestionBankPublishedQuestionBody as { properties: object }).properties);
    for (const k of bodyKeys) expect(k, `body.${k}`).not.toMatch(/^(answerKey|correct.*|rubric|unreleasedRationale|solution.*|grading.*)$/);
  });

  it("no golden event, at any depth, carries a forbidden key or any secret value of its scenario", () => {
    for (const [i, vec] of g.event.vectors.entries()) {
      for (const k of allKeys(vec.event.payload)) expect(k, `${vec.name}.${k}`).not.toMatch(FORBIDDEN_LEARNER_KEYS);
      const text = JSON.stringify(vec.event);
      const scenario = g.event.scenarios[i];
      expect(text).not.toContain('"correctOptionId"');
      if (scenario.secret.unreleasedRationale) expect(text).not.toContain(scenario.secret.unreleasedRationale);
      if (scenario.input.draft.rationale) expect(text).not.toContain(scenario.input.draft.rationale);
      expect(text).not.toContain(scenario.input.draft.stem);
      expect(Buffer.byteLength(text, "utf8")).toBeLessThan(16_384 / 4);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-L — deterministic identity and the content hash", () => {
  it("every identity vector is the name-based UUID of its documented name", () => {
    for (const vec of g.event.identity) {
      expect(vec.name).toBe(`${QUESTION_BANK_IDENTITY_NAMESPACE}:question-version:${vec.questionId}:${vec.publishSequence}`);
      expect(vec.questionVersionId).toBe(versionId(vec.questionId, vec.publishSequence));
      expect(vec.optionIds).toEqual(Array.from({ length: 11 }, (_, i) => optionId(vec.questionVersionId, i)));
    }
  });

  it("every scenario body is valid; its canonical JSON is the KE RFC 8785 canonicalizer's and its hash is sha256(UTF-8)", () => {
    for (const s of g.event.scenarios) {
      expect(v.body(s.body), `${s.name}: ${JSON.stringify(v.body.errors)}`).toBe(true);
      expect(isQuestionBankPublishedQuestionBody(s.body), s.name).toBe(true);
      expect(keCanonicalJson(s.body), s.name).toBe(s.canonical);
      expect(questionBankContentHashInput(s.body), s.name).toBe(s.canonical);
      expect(sha256(s.canonical), s.name).toBe(s.contentHash);
      expect(s.payload.contentHash).toBe(s.contentHash);
    }
  });

  it("each scenario's body, payload and secret follow from its draft: ids derived, order canonical, T7 rationale split", () => {
    for (const s of g.event.scenarios) {
      const { questionId, publishSequence, origin, subject, publishedAt, draft } = s.input;
      expect(isQuestionBankDraft(draft), s.name).toBe(true);
      const vid = versionId(questionId, publishSequence);
      const options = draft.options.map((o: { text: string }, i: number) => ({ id: optionId(vid, i), text: o.text }));
      expect(s.body).toEqual({
        questionId,
        subject,
        stem: draft.stem,
        options,
        difficulty: draft.difficulty,
        conceptIds: [...draft.conceptIds].sort(),
        rationaleReleasePolicy: draft.rationaleReleasePolicy,
        releasedRationale: draft.rationaleReleasePolicy === "ALWAYS" ? draft.rationale : null,
      });
      expect(s.payload).toMatchObject({ questionVersionId: vid, questionId, publishSequence, origin, subject, optionIds: options.map((o: { id: string }) => o.id), publishedAt });
      expect(s.secret).toEqual({
        answerKey: { correctOptionId: options[draft.correctOptionPosition].id },
        rubric: draft.rubric,
        unreleasedRationale: draft.rationaleReleasePolicy === "ALWAYS" ? null : draft.rationale,
      });
    }
  });

  it("every rejected body is refused by the predicate (and by the hash input); JSON Schema accepts it exactly when `schemaValid`", () => {
    for (const r of g.event.bodyRejected) {
      expect(isQuestionBankPublishedQuestionBody(r.body), r.name).toBe(false);
      expect(() => questionBankContentHashInput(r.body), r.name).toThrow(TypeError);
      expect(v.body(r.body), r.name).toBe(r.schemaValid);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-L — the published event", () => {
  it("every golden event is valid for schema and predicate", () => {
    for (const vec of g.event.vectors) {
      expect(v.event(vec.event), `${vec.name}: ${JSON.stringify(v.event.errors)}`).toBe(true);
      expect(validateQuestionBankQuestionVersionPublishedEvent(vec.event), vec.name).toBe(true);
    }
  });

  it("every rejected event is refused by the predicate; JSON Schema accepts it exactly when `schemaValid`", () => {
    for (const r of g.event.rejected) {
      expect(validateQuestionBankQuestionVersionPublishedEvent(r.event), r.name).toBe(false);
      expect(v.event(r.event), r.name).toBe(r.schemaValid);
    }
    const m = g.event.identityMismatch.event;
    expect(v.event(m)).toBe(true);
    expect(validateQuestionBankQuestionVersionPublishedEvent(m)).toBe(true);
    expect(m.payload.questionVersionId).not.toBe(versionId(m.payload.questionId, m.payload.publishSequence));
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-L — the five commands", () => {
  it("every valid request / response is accepted by schema and predicate", () => {
    for (const k of Object.keys(COMMANDS) as CommandKey[]) {
      for (const vec of g.commands.requests[k].valid) {
        expect(v[`${k}.request`]!(vec.request), `${k}/${vec.name}`).toBe(true);
        expect(REQUEST_PREDICATES[k](vec.request), `${k}/${vec.name}`).toBe(true);
      }
      for (const res of g.commands.responses[k].valid) {
        expect(v[`${k}.response`]!(res), `${k} response`).toBe(true);
        expect(RESPONSE_PREDICATES[k](res), `${k} response`).toBe(true);
      }
    }
  });

  it("every rejected request / response is refused by the predicate; JSON Schema accepts it exactly when `schemaValid`", () => {
    for (const k of Object.keys(COMMANDS) as CommandKey[]) {
      for (const r of g.commands.requests[k].rejected) {
        expect(REQUEST_PREDICATES[k](r.request), `${k}/${r.name}`).toBe(false);
        expect(v[`${k}.request`]!(r.request), `${k}/${r.name}`).toBe(r.schemaValid);
      }
      for (const r of g.commands.responses[k].rejected) {
        expect(RESPONSE_PREDICATES[k](r.response), `${k}/${r.name}`).toBe(false);
        expect(v[`${k}.response`]!(r.response), `${k}/${r.name}`).toBe(r.schemaValid);
      }
    }
  });

  it("the draft is the authoring plane: it holds the answer key, and it is never referenced by the event module", async () => {
    expect(Object.keys((docs.create.$defs.QuestionBankDraft as { properties: object }).properties)).toEqual(
      expect.arrayContaining(["correctOptionPosition", "rubric", "rationale"]),
    );
    const eventText = await readFile(path.join(SCHEMA_ROOT, MODULES.event), "utf8");
    expect(eventText).not.toContain("#/$defs/QuestionBankDraft\"");
    expect(eventText).not.toContain("QuestionBankDraftOption");
  });
});
