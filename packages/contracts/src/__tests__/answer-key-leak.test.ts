/**
 * @fileoverview W5-M — the answer-key leak contract, TypeScript half (WAVE5_EXECUTION_BRIEF §4 "W5-M" / §1 C16 / §7 W2-6;
 * decisions T6 / T7 / D3; WAVE5_KE_QB_PLAN §2.4). MIGRATION_ROADMAP M15.4 exit item: "contract test proves no answer-key
 * leakage". The Spring half (same goldens) lives in `platform-question-bank` (`questionbank.derivation` /
 * `questionbank.delivery` tests) and `platform-knowledge-engine` (`knowledgeengine.projection` tests).
 *
 *   (a) SCHEMA — the learner schemas (`LearnerQuestionArtifact`, `AttemptServingQuestionSnapshot`,
 *       `KeAssessmentLearnerProjection`) and the QB published event payload are closed at every level and no property
 *       name, at any depth, is a forbidden learner key (the ban is scoped to exactly these, brief C16);
 *   (b) VALUE — synthetic sentinel canaries held only by the secret plane (rubric / unreleased rationale) are derived into
 *       all three artifacts and the event: they appear in the secure grading artifact and nowhere else; the correctness
 *       mapping is not encoded (the same draft with every correct position yields byte-identical learner artifacts,
 *       attempt snapshots, event payloads and content hashes, and option ids are the position ids) and the correct
 *       position is not constant (never moved to a fixed index);
 *   (c) STRUCTURE — the Spring ArchUnit rules that keep delivery off the secret plane are present, the only SQL reader of
 *       `question_version_secret` lives in `questionbank.derivation`, and no Node production source reads it;
 *   (d) KE — the learner projection of a KE `assessment` block strips `correct_answer`, `answer_rationale`, solution refs
 *       and every per-option marker and drops `misconception` edges (decision D3);
 *   (e) the public `content-api` routes are scanned in `services/content-api/src/__tests__/content-api.test.ts`.
 *
 * Hermetic: no network, no DB, synthetic identifiers and text only.
 */

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import { keCanonicalJson } from "../knowledge-engine-canonical-json.js";
import { isQuestionBankQuestionVersionPublishedPayload, QUESTION_BANK_IDENTITY_NAMESPACE } from "../question-bank-contracts.js";
import {
  KE_ASSESSMENT_LEARNER_EDGE_TYPES,
  QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY,
  deriveQuestionArtifacts,
  findForbiddenLearnerKeys,
  isAttemptServingQuestionSnapshot,
  isKeAssessmentLearnerProjection,
  isLearnerQuestionArtifact,
  isQuestionDeliveryVersionRow,
  isSecureGradingArtifact,
  projectKeAssessmentForLearner,
} from "../question-delivery.js";

const BASE = "https://contracts.kpss-os.dev/schema/";
const DELIVERY = "shared/question-delivery.v1.json";
const EVENT = "events/question-bank-question-version-published.v1.json";
const KE_SHARED = "shared/knowledge-engine.v1.json";
const QB_MAIN = "services/spring-platform/platform-question-bank/src/main/java/dev/kpssos/platform/questionbank";
const QB_ARCH_TEST = "services/spring-platform/platform-question-bank/src/test/java/dev/kpssos/platform/questionbank/QuestionBankArchTest.java";

type Validate = ((value: unknown) => boolean) & { errors?: unknown };
type SchemaNode = Record<string, unknown>;
type SchemaDoc = { $id: string; "x-contract": Record<string, unknown>; $defs: Record<string, SchemaNode> };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Golden = any;

const id = (rel: string) => `${BASE}${rel}`;
const readJson = async <T>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T;
const golden = (name: string) => readJson<Golden>(path.join(REPO_ROOT, "contracts/conformance", name));

function nameUuid(name: string): string {
  const h = createHash("md5").update(Buffer.from(name, "utf8")).digest();
  h[6] = (h[6]! & 0x0f) | 0x30;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = h.toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const optionId = (v: string, p: number) => nameUuid(`${QUESTION_BANK_IDENTITY_NAMESPACE}:question-option:${v}:${p}`);

/** The content-hash input (QuestionBankPublishedQuestionBody) of a learner-safe version row. */
function bodyOf(v: Golden) {
  return {
    questionId: v.questionId,
    subject: v.subject,
    stem: v.stem,
    options: v.options,
    difficulty: v.difficulty,
    conceptIds: v.conceptIds,
    rationaleReleasePolicy: v.rationaleReleasePolicy,
    releasedRationale: v.releasedRationale,
  };
}

let docs: Map<string, SchemaDoc>;
let v: Record<string, Validate>;
let artifacts: Golden;
let ke: Golden;
let qbEvent: Golden;

beforeAll(async () => {
  const reg = await loadRegistry();
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  docs = new Map(reg.modules.map((m) => [m.id as string, m.doc as SchemaDoc]));
  const get = (rel: string, def: string) => ajv.getSchema(`${id(rel)}#/$defs/${def}`) as Validate;
  v = {
    learner: get(DELIVERY, "LearnerQuestionArtifact"),
    snapshot: get(DELIVERY, "AttemptServingQuestionSnapshot"),
    grading: get(DELIVERY, "SecureGradingArtifact"),
    projection: get(DELIVERY, "KeAssessmentLearnerProjection"),
    payload: get(EVENT, "QuestionBankQuestionVersionPublishedPayload"),
    keBlock: get(KE_SHARED, "KePublishedBlockBody"),
  };
  artifacts = await golden("question-delivery.artifacts.v1.golden.json");
  ke = await golden("question-delivery.ke-assessment-projection.v1.golden.json");
  qbEvent = await golden("question-bank.question-version-published.v1.golden.json");
});

/** Resolves a `$ref` against the registered canonical modules (same-document or absolute). */
function resolveRef(ref: string, currentId: string): { node: SchemaNode; docId: string } {
  const hash = ref.indexOf("#");
  const docId = ref.startsWith("#") ? currentId : ref.slice(0, hash);
  const name = ref.slice(hash).replace(/^#\/\$defs\//, "");
  const doc = docs.get(docId);
  if (!doc || !doc.$defs[name]) throw new Error(`unresolvable $ref ${ref}`);
  return { node: doc.$defs[name]!, docId };
}

/**
 * Walks a schema node through every `$ref`, property, item and combinator. Returns every property name reached (with its
 * path) and every object node that is NOT closed. Open slots (an object with no `properties`, e.g. the grading rubric)
 * are reported as open too.
 */
function walkSchema(root: SchemaNode, rootId: string): { names: string[]; open: string[] } {
  const names: string[] = [];
  const open: string[] = [];
  const seen = new Set<SchemaNode>();
  const walk = (node: unknown, docId: string, where: string): void => {
    if (!node || typeof node !== "object" || Array.isArray(node)) return;
    const n = node as SchemaNode;
    if (seen.has(n)) return;
    seen.add(n);
    if (typeof n.$ref === "string") {
      const r = resolveRef(n.$ref, docId);
      walk(r.node, r.docId, `${where}->${n.$ref.replace(/^.*\$defs\//, "")}`);
    }
    const types = Array.isArray(n.type) ? n.type : [n.type];
    if (types.includes("object") || n.properties) {
      if (n.additionalProperties !== false) open.push(where);
    }
    if (n.properties && typeof n.properties === "object") {
      for (const [k, child] of Object.entries(n.properties as Record<string, unknown>)) {
        names.push(`${where}.${k}`);
        walk(child, docId, `${where}.${k}`);
      }
    }
    if (n.items) walk(n.items, docId, `${where}[]`);
    for (const comb of ["allOf", "anyOf", "oneOf"] as const) {
      if (Array.isArray(n[comb])) (n[comb] as unknown[]).forEach((c, i) => walk(c, docId, `${where}/${comb}${i}`));
    }
  };
  walk(root, rootId, "$");
  return { names, open };
}

/** SQL that READS the answer-key table (a FROM / JOIN on it). */
const SECRET_SQL_READ = /\b(FROM|JOIN)\s+(question_bank\.)?question_version_secret\b/i;

const leaf = (p: string) => p.slice(p.lastIndexOf(".") + 1);

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-M — the question-delivery contract exists, is indexed, generated and current", () => {
  it("the module is registered, covered, indexed and in the manifest as a shared W5-M contract", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(id(DELIVERY))).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();
    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    for (const def of [
      "LearnerQuestionArtifact",
      "AttemptServingQuestionSnapshot",
      "SecureGradingArtifact",
      "SecureGradingAnswerKey",
      "KeAssessmentLearnerProjection",
      "KeAssessmentLearnerOption",
      "KeAssessmentLearnerEdge",
      "KeAssessmentLearnerEdgeType",
    ]) {
      const key = def.charAt(0).toLowerCase() + def.slice(1);
      expect(index.properties[key]?.$ref, key).toBe(`${id(DELIVERY)}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
    expect(NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "questionBank.questionDelivery")).toMatchObject({
      kind: "shared",
      version: 1,
      schemaId: id(DELIVERY),
      milestone: "W5-M",
    });
  });

  it("the generated targets are current (no drift, no orphan)", async () => {
    expect(await auditGenerated(await generateRelative())).toEqual([]);
  });

  it("the KE learner edge allow-list is the schema enum and never contains `misconception`", () => {
    expect(KE_ASSESSMENT_LEARNER_EDGE_TYPES).toEqual(docs.get(id(DELIVERY))!.$defs.KeAssessmentLearnerEdgeType!.enum);
    expect(KE_ASSESSMENT_LEARNER_EDGE_TYPES).not.toContain("misconception");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-M (a) — schema-level key ban on the learner schemas and the QB event (scoped, brief C16)", () => {
  const LEARNER_ROOTS = ["LearnerQuestionArtifact", "AttemptServingQuestionSnapshot", "KeAssessmentLearnerProjection"] as const;

  it("every learner schema is closed at EVERY level and carries no forbidden key at any depth", () => {
    for (const def of LEARNER_ROOTS) {
      const { names, open } = walkSchema(docs.get(id(DELIVERY))!.$defs[def]!, id(DELIVERY));
      expect(open, `${def} open objects`).toEqual([]);
      expect(names.length, def).toBeGreaterThan(5);
      for (const n of names) expect(leaf(n), `${def}${n}`).not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    }
  });

  it("the QB published event payload is closed at every level and carries no forbidden key at any depth", () => {
    const { names, open } = walkSchema(docs.get(id(EVENT))!.$defs.QuestionBankQuestionVersionPublishedPayload!, id(EVENT));
    expect(open).toEqual([]);
    for (const n of names) expect(leaf(n), n).not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    // the envelope's payload slot is exactly that closed payload
    const env = docs.get(id(EVENT))!.$defs.QuestionBankQuestionVersionPublishedEvent as { allOf: Array<{ properties?: Record<string, { $ref?: string }> }> };
    expect(env.allOf[1]!.properties!.payload!.$ref).toBe("#/$defs/QuestionBankQuestionVersionPublishedPayload");
  });

  it("the ban BITES: the secure grading artifact (never public) trips it on its answer key, rubric and unreleased rationale", () => {
    const { names, open } = walkSchema(docs.get(id(DELIVERY))!.$defs.SecureGradingArtifact!, id(DELIVERY));
    const hits = names.map(leaf).filter((n) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(n));
    expect(hits.sort()).toEqual(["answerKey", "correctOptionId", "rubric", "unreleasedRationale"]);
    expect(open).toEqual(["$.rubric/oneOf0"]); // the rubric is the one open slot — secure plane only
    for (const k of ["correct", "correctIndex", "correct_answer", "isCorrect", "is_correct", "answer_rationale", "solutionRef", "gradingPolicy", "whyWrong", "why_wrong", "distractors", "misconception", "explanation", "rationaleUnreleased"]) {
      expect(k, k).toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    }
    for (const k of ["releasedRationale", "rationaleReleasePolicy", "stem", "options", "text", "id", "conceptIds", "optionIds", "measuredLo", "difficulty", "edges", "contentHash"]) {
      expect(k, k).not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    }
  });

  it("exactly the expected objects of the module are closed (and every learner one is)", () => {
    const closed = Object.entries(docs.get(id(DELIVERY))!.$defs)
      .filter(([, d]) => "additionalProperties" in d)
      .map(([n, d]) => `${n}=${String(d.additionalProperties)}`)
      .sort();
    expect(closed).toEqual(
      [
        "AttemptServingQuestionSnapshot=false",
        "KeAssessmentLearnerEdge=false",
        "KeAssessmentLearnerOption=false",
        "KeAssessmentLearnerProjection=false",
        "LearnerQuestionArtifact=false",
        "SecureGradingAnswerKey=false",
        "SecureGradingArtifact=false",
      ].sort(),
    );
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-M (b) — value-level canary across all three artifacts and the published event", () => {
  it("every scenario: rows are well-formed, the hash and the option ids follow from the row, every artifact validates", () => {
    expect(artifacts.scenarios.length).toBeGreaterThanOrEqual(4);
    for (const s of artifacts.scenarios) {
      expect(isQuestionDeliveryVersionRow(s.version), s.name).toBe(true);
      expect(sha256(keCanonicalJson(bodyOf(s.version))), `${s.name} content hash`).toBe(s.version.contentHash);
      s.version.options.forEach((o: { id: string }, i: number) => expect(o.id, `${s.name} option ${i}`).toBe(optionId(s.version.questionVersionId, i)));
      for (const [k, pred, val] of [
        ["learner", isLearnerQuestionArtifact, v.learner],
        ["attemptSnapshot", isAttemptServingQuestionSnapshot, v.snapshot],
        ["grading", isSecureGradingArtifact, v.grading],
      ] as const) {
        expect(val(s[k]), `${s.name}.${k}: ${JSON.stringify(val.errors)}`).toBe(true);
        expect(pred(s[k]), `${s.name}.${k}`).toBe(true);
      }
      expect(v.payload(s.eventPayload), `${s.name} event: ${JSON.stringify(v.payload.errors)}`).toBe(true);
      expect(isQuestionBankQuestionVersionPublishedPayload(s.eventPayload), `${s.name} event`).toBe(true);
    }
  });

  it("the TypeScript deriver reproduces every golden artifact, deriving learner content from the learner-safe row only", () => {
    for (const s of artifacts.scenarios) {
      const d = deriveQuestionArtifacts(s.version, s.secret);
      expect(d.learner, s.name).toEqual(s.learner);
      expect(d.attemptSnapshot, s.name).toEqual(s.attemptSnapshot);
      expect(d.grading, s.name).toEqual(s.grading);
      // a hostile secret row (extra secret members) changes nothing a learner sees
      const hostile = { ...s.secret, note: "QB-LEAK-CANARY-HOSTILE-SECRET", rubric: { leak: "QB-LEAK-CANARY-HOSTILE-RUBRIC" } };
      const h = deriveQuestionArtifacts(s.version, hostile);
      expect(h.learner).toEqual(s.learner);
      expect(h.attemptSnapshot).toEqual(s.attemptSnapshot);
      expect(JSON.stringify([h.learner, h.attemptSnapshot])).not.toContain("QB-LEAK-CANARY-HOSTILE");
    }
  });

  it("every secret sentinel reaches the secure grading artifact and NOTHING learner-facing (learner, snapshot, event)", () => {
    let sentinels = 0;
    for (const s of artifacts.scenarios) {
      expect(s.secretSentinels.length, s.name).toBeGreaterThan(0);
      const grading = JSON.stringify(s.grading);
      const learnerFacing = { learner: JSON.stringify(s.learner), attemptSnapshot: JSON.stringify(s.attemptSnapshot), event: JSON.stringify(s.eventPayload) };
      for (const sentinel of s.secretSentinels) {
        sentinels++;
        expect(grading, `${s.name} grading holds ${sentinel}`).toContain(sentinel);
        for (const [k, text] of Object.entries(learnerFacing)) expect(text, `${s.name}.${k}`).not.toContain(sentinel);
      }
      // the forbidden-key scan is clean on everything learner-facing and bites on the grading artifact
      expect(findForbiddenLearnerKeys(s.learner), s.name).toEqual([]);
      expect(findForbiddenLearnerKeys(s.attemptSnapshot), s.name).toEqual([]);
      expect(findForbiddenLearnerKeys(s.eventPayload), s.name).toEqual([]);
      expect(findForbiddenLearnerKeys(s.grading), s.name).toEqual(expect.arrayContaining(["$.answerKey", "$.answerKey.correctOptionId", "$.rubric", "$.unreleasedRationale"]));
      // a released (ALWAYS) rationale is learner content by design (T7); a post-answer one never is
      if (s.version.rationaleReleasePolicy === "ALWAYS") expect(s.learner.releasedRationale).toBe(s.input.draft.rationale);
      else {
        expect(s.learner.releasedRationale).toBeNull();
        if (s.input.draft.rationale) expect(JSON.stringify(s.learner)).not.toContain(s.input.draft.rationale);
      }
    }
    expect(sentinels).toBeGreaterThanOrEqual(5);
  });

  it("the correctness mapping is NOT encoded: every correct position yields identical learner content, snapshot, event and hash", () => {
    const p = artifacts.permutations;
    expect(p.length).toBe(artifacts.scenarios[0].input.draft.options.length);
    for (const x of p) {
      expect(x.learner, `position ${x.correctOptionPosition}`).toEqual(p[0].learner);
      expect(x.attemptSnapshot).toEqual(p[0].attemptSnapshot);
      expect(x.eventPayload).toEqual(p[0].eventPayload);
      expect(x.contentHash).toBe(p[0].contentHash);
      // the key moves with the authored position; option ids are the position ids, independent of correctness
      expect(x.correctOptionId).toBe(x.learner.options[x.correctOptionPosition].id);
      expect(x.correctOptionId).toBe(optionId(x.learner.questionVersionId, x.correctOptionPosition));
    }
    expect(new Set(p.map((x: Golden) => x.correctOptionId)).size).toBe(p.length);
    // and the derived TypeScript artifacts agree for every position
    const s0 = artifacts.scenarios[0];
    for (const x of p) {
      const d = deriveQuestionArtifacts(s0.version, { ...s0.secret, answerKey: { correctOptionId: x.correctOptionId } });
      expect(d.learner).toEqual(s0.learner);
      expect(d.attemptSnapshot).toEqual(s0.attemptSnapshot);
      expect(d.grading.answerKey.correctOptionId).toBe(x.correctOptionId);
    }
  });

  it("the correct position is NOT constant: options keep the authored order and the key sits at varying indices", () => {
    const positions = artifacts.scenarios.map((s: Golden) => s.learner.options.findIndex((o: { id: string }) => o.id === s.grading.answerKey.correctOptionId));
    expect(positions).toEqual(artifacts.scenarios.map((s: Golden) => s.input.draft.correctOptionPosition));
    expect(new Set(positions).size).toBeGreaterThanOrEqual(3);
    for (const s of artifacts.scenarios) expect(s.learner.options.map((o: { text: string }) => o.text)).toEqual(s.input.draft.options.map((o: { text: string }) => o.text));
  });

  it("the deriver FAILS CLOSED on an inconsistent pair (and the hash-only case is caught by recomputing the hash)", () => {
    expect(artifacts.rejected.length).toBeGreaterThanOrEqual(5);
    for (const r of artifacts.rejected) {
      if (r.hashOnly) expect(sha256(keCanonicalJson(bodyOf(r.version))), r.name).not.toBe(r.version.contentHash);
      else expect(() => deriveQuestionArtifacts(r.version, r.secret), r.name).toThrow(TypeError);
    }
  });

  it("the W5-L published-event goldens carry no forbidden learner key either", () => {
    for (const vec of qbEvent.vectors) expect(findForbiddenLearnerKeys(vec.event.payload), vec.name).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
async function walkFiles(dir: string, accept: (rel: string) => boolean, acc: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entries) {
    if (e.name === "node_modules" || e.name === "__tests__" || e.name === "target" || e.name === "dist" || e.name === ".next") continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) await walkFiles(abs, accept, acc);
    else if (accept(abs)) acc.push(abs);
  }
  return acc;
}

describe("W5-M (c) — structure: delivery never reaches the secret plane", () => {
  it("the Spring QuestionBankArchTest keeps the delivery ↛ secret rule and adds the derivation rules", async () => {
    const src = await readFile(path.join(REPO_ROOT, QB_ARCH_TEST), "utf8");
    expect(src).toContain("delivery_never_depends_on_the_secret_plane");
    expect(src).toContain('haveSimpleNameStartingWith("QuestionVersionSecret")');
    expect(src).toContain('"dev.kpssos.platform.questionbank.derivation.."');
    expect(src).toContain("only_derivation_reads_the_secret_plane");
    expect(src).toContain("delivery_never_depends_on_derivation");
  });

  it("the only SQL reader of question_version_secret in the Question Bank is under questionbank/derivation", async () => {
    const files = await walkFiles(path.join(REPO_ROOT, QB_MAIN), (f) => f.endsWith(".java"));
    expect(files.length).toBeGreaterThan(10);
    const readers: string[] = [];
    for (const f of files) {
      const text = await readFile(f, "utf8");
      if (SECRET_SQL_READ.test(text)) readers.push(path.relative(path.join(REPO_ROOT, QB_MAIN), f).split(path.sep).join("/"));
    }
    expect(readers.length).toBeGreaterThan(0);
    for (const r of readers) expect(r, r).toMatch(/^derivation\//);
  });

  it("no Node production source holds SQL that reads the answer-key table", async () => {
    const roots = ["src", "services", "packages"].map((r) => path.join(REPO_ROOT, r));
    const hits: string[] = [];
    for (const root of roots) {
      const files = await walkFiles(root, (f) => /\.(ts|tsx|mts|js|mjs)$/.test(f) && !/\.test\.[a-z]+$/.test(f) && !f.includes(`${path.sep}spring-platform${path.sep}`));
      for (const f of files) if (SECRET_SQL_READ.test(await readFile(f, "utf8"))) hits.push(path.relative(REPO_ROOT, f));
    }
    expect(hits).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W5-M (d) — the KE assessment learner projection (decision D3)", () => {
  it("every golden block projects to exactly its golden projection, which validates and holds no sentinel", () => {
    expect(ke.vectors.length).toBeGreaterThanOrEqual(3);
    for (const vec of ke.vectors) {
      expect(v.keBlock(vec.block), `${vec.name} input is a KePublishedBlockBody: ${JSON.stringify(v.keBlock.errors)}`).toBe(true);
      const projection = projectKeAssessmentForLearner(vec.block, vec.edges);
      expect(projection, vec.name).toEqual(vec.projection);
      expect(v.projection(projection), `${vec.name}: ${JSON.stringify(v.projection.errors)}`).toBe(true);
      expect(isKeAssessmentLearnerProjection(projection), vec.name).toBe(true);
      expect(findForbiddenLearnerKeys(projection), vec.name).toEqual([]);
      const text = JSON.stringify(projection);
      for (const sentinel of vec.sentinels) {
        expect(JSON.stringify(vec.block) + JSON.stringify(vec.edges), `${vec.name} input holds ${sentinel}`).toContain(sentinel);
        expect(text, `${vec.name} leaks ${sentinel}`).not.toContain(sentinel);
      }
      expect(projection.edges.some((e) => (e.edgeType as string) === "misconception")).toBe(false);
    }
  });

  it("the input block body really carries correct_answer / answer_rationale / solution refs / misconception edges", () => {
    const full = ke.vectors[0];
    expect(Object.keys(full.block.body)).toEqual(expect.arrayContaining(["correct_answer", "answer_rationale", "solution_ref", "options"]));
    expect(full.edges.some((e: { edgeType: string }) => e.edgeType === "misconception")).toBe(true);
  });

  it("every rejected block is refused", () => {
    expect(ke.rejected.length).toBeGreaterThanOrEqual(10);
    for (const r of ke.rejected) expect(() => projectKeAssessmentForLearner(r.block, r.edges), r.name).toThrow(TypeError);
  });

  it("the projection predicate refuses a smuggled answer, an unsorted edge list and a misconception edge", () => {
    const ok = ke.vectors[0].projection;
    expect(isKeAssessmentLearnerProjection(ok)).toBe(true);
    expect(isKeAssessmentLearnerProjection({ ...ok, correct_answer: "x" })).toBe(false);
    expect(isKeAssessmentLearnerProjection({ ...ok, options: [{ text: "a", is_correct: true }] })).toBe(false);
    expect(isKeAssessmentLearnerProjection({ ...ok, edges: [...ok.edges].reverse() })).toBe(false);
    expect(isKeAssessmentLearnerProjection({ ...ok, edges: [{ edgeType: "misconception", toId: ok.blockId }] })).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// W6-C (WAVE6_EXECUTION_BRIEF §4 "W6-C"): the answer-key ban (C16 scoping) EXTENDS to the Wave 6 delivery schemas —
// `DeliveryTopicArtifact`, `DeliveryCatalogArtifact`, knowledge-engine-delivery.v1, `KeContentVersionDeliveryArtifact`
// (= the KE delivery query response) and `LearnerQuestionDeliveryArtifact` (= the QB learner-artifact query response).
// `DeliverySecureGamePoolArtifact` is EXEMPT (server-only) and must trip the ban (bite).
describe("W6-C — the Wave 6 delivery learner schemas are closed and carry no forbidden key", () => {
  const CD = "shared/content-delivery.v1.json";
  const KE_D = "shared/knowledge-engine-delivery.v1.json";
  const KE_Q = "queries/knowledge-engine.get-content-version-delivery.v1.json";
  const QB_Q = "queries/question-bank.get-learner-question-artifact.v1.json";
  const ROOTS: Array<[string, string]> = [
    [CD, "DeliveryCatalogArtifact"],
    [CD, "DeliveryTopicArtifact"],
    [CD, "KeContentVersionDeliveryArtifact"],
    [CD, "LearnerQuestionDeliveryArtifact"],
    [KE_D, "KeDeliveryBody"],
    [KE_D, "KeDeliveryBlockBody"],
    [KE_D, "KeDeliveryPageBody"],
    [KE_Q, "KeGetContentVersionDeliveryResponse"],
    [QB_Q, "QuestionBankGetLearnerQuestionArtifactResponse"],
  ];

  it("every learner delivery schema is closed at every level (the artifact wrappers delegate to closed responses) and bans every forbidden key", () => {
    for (const [rel, name] of ROOTS) {
      const root = docs.get(id(rel))!.$defs[name]!;
      const { names, open } = walkSchema(root, id(rel));
      // the two `allOf` artifact wrappers carry no own `additionalProperties`; their single branch is the closed response
      const wrapper = Array.isArray(root.allOf);
      expect(open, `${name} open objects`).toEqual(wrapper ? ["$"] : []);
      expect(names.length, name).toBeGreaterThan(1);
      for (const n of names) expect(leaf(n), `${name}${n}`).not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    }
  });

  it("the ban BITES on the server-only secure game pool (EXEMPT, marked x-visibility: server-only)", () => {
    const pool = docs.get(id(CD))!.$defs.DeliverySecureGamePoolArtifact!;
    expect(pool["x-visibility"]).toBe("server-only");
    const { names, open } = walkSchema(pool, id(CD));
    expect(open).toEqual([]);
    expect(names.map(leaf).filter((n) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(n)).sort()).toEqual(["correct", "distractors", "explanation"]);
  });

  it("the KE and QB delivery goldens and the public content-delivery artifacts carry no forbidden key at runtime", async () => {
    const keGolden = await golden("knowledge-engine.get-content-version-delivery.v1.golden.json");
    const qbGolden = await golden("question-bank.get-learner-question-artifact.v1.golden.json");
    const cdGolden = await golden("content-delivery.artifacts.v1.golden.json");
    for (const vec of keGolden.vectors) expect(findForbiddenLearnerKeys(vec.response), vec.name).toEqual([]);
    for (const vec of qbGolden.vectors) expect(findForbiddenLearnerKeys(vec.response), vec.name).toEqual([]);
    for (const a of cdGolden.artifacts) {
      if (a.artifactKind === "secure_game_pool") expect(findForbiddenLearnerKeys(a.body).length, a.name).toBeGreaterThan(0);
      else expect(findForbiddenLearnerKeys(a.body), a.name).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// W11-C (WAVE11_EXECUTION_BRIEF §4 "W11-C", test 2): the three Wave 11 schemas and their goldens carry NO answer key.
// The ban here is the brief's exact one — `correctIndex`, `correctAnswer`, `explanation` — scoped to the Game Core
// command (whose evidence carries the learner's CHOICE only; correctness is recomputed by the owner from its stored
// items), the `game.session.completed` payload and the `notification.created` payload. (`correctCount` is a server
// summary count, not an answer key, so the broader learner-key regex of question delivery does not apply here.)
describe("W11-C — the Wave 11 schemas and goldens carry no answer key (correctIndex / correctAnswer / explanation)", () => {
  const W11C_ANSWER_KEY = /^(correctIndex|correctAnswer|correct_answer|correct_index|explanation)$/i;
  const W11C_ANSWER_KEY_TEXT = /correctIndex|correctAnswer|correct_answer|correct_index|explanation/i;
  const CMD = "commands/game-core.finalize-session.v1.json";
  const GAME_EVENT = "events/game-session-completed.v1.json";
  const NOTIF_EVENT = "events/notification-created.v1.json";
  const W11C_GOLDENS = [
    "game-core.finalize-session.v1.golden.json",
    "game-core.session-completed.v1.golden.json",
    "game-core.session-completed.v1.max-size.golden.json",
    "notifications.notification-created.v1.golden.json",
    "notifications.notification-created.v1.max-size.golden.json",
  ];

  /** Every object key at any depth of a JSON value. */
  function allKeys(value: unknown, out: string[] = []): string[] {
    if (Array.isArray(value)) for (const x of value) allKeys(x, out);
    else if (value && typeof value === "object") {
      for (const [k, x] of Object.entries(value as Record<string, unknown>)) {
        out.push(k);
        allKeys(x, out);
      }
    }
    return out;
  }

  it("no property name reachable from the command and event payload roots is an answer key; every root is closed", () => {
    const roots: Array<[string, string]> = [
      [CMD, "GameCoreFinalizeSessionRequest"],
      [CMD, "GameCoreFinalizeSessionResponse"],
      [CMD, "GameCoreFinalizeSessionFailure"],
      [GAME_EVENT, "GameSessionCompletedPayload"],
      [NOTIF_EVENT, "NotificationCreatedPayload"],
    ];
    for (const [rel, name] of roots) {
      const { names, open } = walkSchema(docs.get(id(rel))!.$defs[name]!, id(rel));
      expect(names.length, name).toBeGreaterThan(2);
      for (const n of names) expect(leaf(n), `${name}${n}`).not.toMatch(W11C_ANSWER_KEY);
      // the only open object is the notification params MAP (string values, identifier keys, <= 8 entries)
      expect(open, name).toEqual(name === "NotificationCreatedPayload" ? ["$.params->NotificationParams"] : []);
    }
  });

  it("the three schema files and the five goldens never contain an answer-key token, as a key or as text", async () => {
    for (const rel of [CMD, GAME_EVENT, NOTIF_EVENT]) {
      const raw = await readFile(path.join(SCHEMA_ROOT, rel), "utf8");
      expect(raw, rel).not.toMatch(W11C_ANSWER_KEY_TEXT);
    }
    for (const name of W11C_GOLDENS) {
      const raw = await readFile(path.join(REPO_ROOT, "contracts/conformance", name), "utf8");
      expect(raw, name).not.toMatch(W11C_ANSWER_KEY_TEXT);
      expect(allKeys(JSON.parse(raw)).filter((k) => W11C_ANSWER_KEY.test(k)), name).toEqual([]);
    }
  });

  it("BITE: the key scan trips on an evidence answer that smuggles the answer key", async () => {
    const g = await golden("game-core.finalize-session.v1.golden.json");
    const smuggled = JSON.parse(JSON.stringify(g.validRequests[0].request));
    smuggled.evidence.answers[0].correctIndex = 2;
    expect(allKeys(smuggled).filter((k) => W11C_ANSWER_KEY.test(k))).toEqual(["correctIndex"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe("W10-C — the Wave 10 AI contracts carry no answer key (AI learner context + tool invocation, §AI17)", () => {
  const LC = "queries/read-api.get-ai-learner-context.v1.json";
  const TI = "shared/ai-tool-invocation.v1.json";
  // The ONE exempt name: `studySummary.correct` is an all-time INTEGER COUNT (legacy Σ `correct`), never an answer key.
  const LC_EXEMPT_SCHEMA_PATHS = ["$.studySummary->AiLearnerContextStudySummary.correct"];
  const LC_EXEMPT_VALUE_PATHS = ["$.studySummary.correct"];

  it("no property name reachable from the request, response and invocation roots is a forbidden learner key (one exact integer-count exemption); every object is closed", () => {
    const roots: Array<[string, string, string[]]> = [
      [LC, "GetAiLearnerContextRequest", []],
      [LC, "GetAiLearnerContextResponse", LC_EXEMPT_SCHEMA_PATHS],
      [TI, "AiToolInvocation", []],
    ];
    for (const [rel, name, exempt] of roots) {
      const { names, open } = walkSchema(docs.get(id(rel))!.$defs[name]!, id(rel));
      expect(names.length, name).toBeGreaterThan(0);
      expect(names.filter((n) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(leaf(n))), name).toEqual(exempt);
      expect(open, name).toEqual([]);
    }
    const correct = docs.get(id(LC))!.$defs.AiLearnerContextStudySummary!.properties as Record<string, SchemaNode>;
    expect(correct.correct!.type).toBe("integer");
    expect(correct.correct!.minimum).toBe(0);
    // the invocation's only open slot is `args` (a JSON object whose shape is the owner Command's): it declares no property
    const args = (docs.get(id(TI))!.$defs.AiToolInvocation!.properties as Record<string, SchemaNode>).args!;
    expect(args.properties).toBeUndefined();
  });

  it("the valid golden vectors carry no forbidden learner key at runtime (beyond the integer count)", async () => {
    const lc = await golden("read-api.get-ai-learner-context.v1.golden.json");
    for (const vec of lc.validResponses) {
      const hits = findForbiddenLearnerKeys(vec.response);
      expect(hits.filter((h: string) => !LC_EXEMPT_VALUE_PATHS.includes(h)), vec.name).toEqual([]);
      if (hits.length) expect(Number.isSafeInteger(vec.response.studySummary.correct), vec.name).toBe(true);
    }
    for (const vec of lc.validRequests) expect(findForbiddenLearnerKeys(vec.request), vec.name).toEqual([]);
    const ti = await golden("ai-tool-invocation.v1.golden.json");
    for (const vec of ti.valid) expect(findForbiddenLearnerKeys(vec.invocation), vec.name).toEqual([]);
  });

  it("BITE: a smuggled answer key in a task is found at runtime and the closed schema refuses it; a planted schema property trips the static scan", async () => {
    const lc = await golden("read-api.get-ai-learner-context.v1.golden.json");
    const smuggled = lc.rejectedResponses.find((v: { name: string }) => v.name === "task-answer-key-property");
    expect(findForbiddenLearnerKeys(smuggled.response)).toContain("$.todayProgram.tasks[0].correctAnswer");
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    for (const doc of docs.values()) ajv.addSchema(doc);
    const validate = ajv.getSchema(`${id(LC)}#/$defs/GetAiLearnerContextResponse`)!;
    expect(validate(smuggled.response)).toBe(false);

    const planted = JSON.parse(JSON.stringify(docs.get(id(LC)))) as SchemaDoc;
    (planted.$defs.AiLearnerContextTask!.properties as Record<string, SchemaNode>).answerKey = { type: "string" };
    const original = docs.get(id(LC))!;
    docs.set(id(LC), planted);
    try {
      const { names } = walkSchema(planted.$defs.GetAiLearnerContextResponse!, id(LC));
      expect(names.filter((n) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(leaf(n)))).toContain(
        "$.todayProgram->AiLearnerContextTodayProgram.tasks[]->AiLearnerContextTask.answerKey",
      );
    } finally {
      docs.set(id(LC), original);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// W9-C (WAVE9_EXECUTION_BRIEF §2 T10, D-W9-8, §4 "W9-C"): the three Assessment LEARNER views obey the existing scoped
// key ban VERBATIM — closed at every level (the pinned AttemptServingQuestionSnapshot included), no forbidden learner key
// at any depth, even after submit. The server-only records (the `assessment.attempt.completed` payload and the
// historical results baseline query) are outside the scoped ban; they still never carry the key, a selected option, a
// rubric or a rationale.
describe("W9-C — the Assessment learner views obey the scoped learner key ban verbatim (T10, D-W9-8)", () => {
  const ASM = "shared/assessment.v1.json";
  const ATTEMPT_EVENT = "events/assessment-attempt-completed.v1.json";
  const BASELINE = "queries/assessment.get-historical-results-baseline.v1.json";
  const LEARNER_VIEWS = ["LearnerAttemptView", "LearnerResultView", "HistoricalResultView"] as const;

  it("every learner view is closed at every level and carries no forbidden learner key at any depth", () => {
    for (const def of LEARNER_VIEWS) {
      const { names, open } = walkSchema(docs.get(id(ASM))!.$defs[def]!, id(ASM));
      expect(open, `${def} open objects`).toEqual([]);
      expect(names.length, def).toBeGreaterThan(4);
      for (const n of names) expect(leaf(n), `${def}${n}`).not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    }
    // the attempt view reaches the pinned snapshot (the same closed learner-safe question the delivery ban already covers)
    expect(walkSchema(docs.get(id(ASM))!.$defs.LearnerAttemptView!, id(ASM)).names.some((n) => n.includes("->AttemptServingQuestionSnapshot"))).toBe(true);
  });

  it("the valid golden views carry no forbidden learner key at runtime", async () => {
    for (const name of ["assessment.learner-attempt-view.v1.golden.json", "assessment.learner-result-view.v1.golden.json", "assessment.historical-result-view.v1.golden.json"]) {
      const g = await golden(name);
      expect(g.validViews.length, name).toBeGreaterThan(0);
      for (const vec of g.validViews) expect(findForbiddenLearnerKeys(vec.view), `${name}/${vec.name}`).toEqual([]);
    }
  });

  it("BITE: schema copies of the views with `correctOptionId` and with `scoringPolicyId` both trip the ban", () => {
    const original = docs.get(id(ASM))!;
    for (const [def, planted] of [
      ["LearnerAttemptResponse", "correctOptionId"],
      ["LearnerResultView", "scoringPolicyId"],
      ["HistoricalResultSection", "correctOptionId"],
      ["HistoricalResultView", "scoringPolicyId"],
    ] as const) {
      const copy = JSON.parse(JSON.stringify(original)) as SchemaDoc;
      (copy.$defs[def]!.properties as Record<string, SchemaNode>)[planted] = { type: "string" };
      docs.set(id(ASM), copy);
      try {
        const hits = LEARNER_VIEWS.flatMap((root) => walkSchema(copy.$defs[root]!, id(ASM)).names.filter((n) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(leaf(n))));
        expect(hits.length, `${def}.${planted}`).toBeGreaterThan(0);
        expect(hits.every((h) => leaf(h) === planted), `${def}.${planted}`).toBe(true);
      } finally {
        docs.set(id(ASM), original);
      }
    }
    // and an `answers` key (the reason the selections are named `responses`) trips it too
    expect("answers").toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    expect("responses").not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
  });

  it("the server-only event payload and baseline page never carry the key, a selected option, a rubric or a rationale", () => {
    const SECRET = /^(correctOption.*|answerKey|selectedOption.*|rubric.*|.*rationale.*|contentHash|conceptIds)$/i;
    const roots: Array<[string, string, string[]]> = [
      // the only scoped-ban hits are the server-only integer COUNTS (`correct`) and the event's policy pin
      // (`scoringPolicyId`, the brief's payload member), never an answer key
      [ATTEMPT_EVENT, "AssessmentAttemptCompletedPayload", ["$.scoringPolicyId", "$.sections[]->AssessmentAttemptCompletedSection.correct"]],
      [BASELINE, "GetHistoricalResultsBaselineResponse", ["$.users[]->HistoricalBaselineUser.exams[]->HistoricalBaselineExam.subjects[]->HistoricalBaselineSubjectResult.correct", "$.users[]->HistoricalBaselineUser.exams[]->HistoricalBaselineExam.topics[]->HistoricalBaselineTopicResult.correctCount"]],
    ];
    for (const [rel, name, countHits] of roots) {
      const { names, open } = walkSchema(docs.get(id(rel))!.$defs[name]!, id(rel));
      expect(open, name).toEqual([]);
      expect(names.filter((n) => SECRET.test(leaf(n))), name).toEqual([]);
      expect(names.filter((n) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(leaf(n))).sort(), name).toEqual([...countHits].sort());
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// W12-C (WAVE12_EXECUTION_BRIEF §4 "W12-C", test 3): client-visible Realtime Game protocol messages obey the learner
// key ban verbatim and are closed at every level. `RealtimeGameCheckpoint` and `GameCoreReserveRealtimeSessionItem`
// carry `x-visibility: server-only`, are EXEMPT, and the ban bites on them.
describe("W12-C — Realtime Game protocol messages obey the learner key ban; server-only schemas bite", () => {
  const RT_PROTO = "shared/realtime-game-protocol.v1.json";
  const RT_RESERVE = "commands/game-core.reserve-realtime-session.v1.json";
  const CLIENT_VISIBLE_MESSAGES = [
    "RealtimeGameWelcomeMessage",
    "RealtimeGameQuestionMessage",
    "RealtimeGameAnswerResultMessage",
    "RealtimeGameFinalizeStatusMessage",
    "RealtimeGameTerminatedMessage",
    "RealtimeGameErrorMessage",
    "RealtimeGamePongMessage",
  ] as const;

  it("every client-visible message is closed at every level and has no forbidden learner key", () => {
    for (const def of CLIENT_VISIBLE_MESSAGES) {
      const node = docs.get(id(RT_PROTO))!.$defs[def]!;
      expect(node["x-visibility"], def).toBeUndefined();
      const { names, open } = walkSchema(node, id(RT_PROTO));
      expect(open, `${def} open objects`).toEqual([]);
      for (const n of names) expect(leaf(n), `${def}${n}`).not.toMatch(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY);
    }
    expect(Object.keys(docs.get(id(RT_PROTO))!.$defs.RealtimeGameAnswerResultMessage!.properties as object)).toEqual([
      "type",
      "itemId",
      "verdict",
      "points",
      "comboAfter",
      "advisory",
    ]);
  });

  it("BITE: RealtimeGameCheckpoint and GameCoreReserveRealtimeSessionItem are x-visibility: server-only and trip the ban", () => {
    const cp = docs.get(id(RT_PROTO))!.$defs.RealtimeGameCheckpoint!;
    expect(cp["x-visibility"]).toBe("server-only");
    const cpWalk = walkSchema(cp, id(RT_PROTO));
    expect(cpWalk.open).toEqual([]);
    expect(cpWalk.names.map(leaf).filter((k) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(k))).toEqual(
      expect.arrayContaining(["correctIndex", "answers"]),
    );

    const resItem = docs.get(id(RT_RESERVE))!.$defs.GameCoreReserveRealtimeSessionItem!;
    expect(resItem["x-visibility"]).toBe("server-only");
    const resWalk = walkSchema(resItem, id(RT_RESERVE));
    expect(resWalk.open).toEqual([]);
    expect(resWalk.names.map(leaf).filter((k) => QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(k))).toEqual([
      "correctIndex",
    ]);
  });
});
