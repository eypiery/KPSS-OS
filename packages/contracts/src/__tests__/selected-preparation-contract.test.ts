/**
 * @fileoverview W3-F — `preparation.getSelectedPreparation` (MIGRATION_ROADMAP §M13.4): the neutral
 * contract for "authenticated user → selected Preparation", and its cross-runtime conformance. Its transport
 * is BOUND to exactly one internal GET of the Spring owner (owner decision W3-OWN-4, decided 2026-11-11 by
 * delegated owner authority) — the tests below pin that binding and that nothing wider exists. The golden vectors are the SAME language-neutral file the Java suite
 * reads (`contracts/conformance/preparation.get-selected-preparation.v1.golden.json`), so
 * Java representation = generated neutral contract = TypeScript interpretation.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";

import { loadRegistry, assertRegistryCoverage, SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { auditGenerated, generateRelative, REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { createNotFoundError } from "../errors.js";
import { generated } from "../index.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const QUERY = "queries/preparation.get-selected-preparation.v1.json";
const QUERY_ID = "https://contracts.kpss-os.dev/schema/queries/preparation.get-selected-preparation.v1.json";
const PREPARATION_REF = "https://contracts.kpss-os.dev/schema/shared/preparation.v1.json#/$defs/Preparation";
const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/preparation.get-selected-preparation.v1.golden.json");
const SYNTHETIC_UUID_PREFIX = "00000000-0000-4000-8000-0000000";

interface Vector {
  name: string;
  request: Record<string, unknown>;
  domain?: Record<string, string>;
  response?: { preparation: Record<string, string> };
  failure?: { category: string; code: string };
}
interface Golden {
  contract: string;
  contractVersion: number;
  vectors: Vector[];
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

/**
 * THE STRUCTURAL REQUEST-SHAPE GUARD (schema drift). The selected-Preparation request must carry NO
 * client-controlled identity: the subject is the authenticated principal, never an input. Returns every way the given
 * request schema violates that — empty means it is safe. Deliberately strict: the request may declare NO property at
 * all AND must be explicitly CLOSED (`additionalProperties: false`), because an open empty object would accept any key.
 *
 * This guard inspects a schema document; it is a SUPPLEMENT, not the proof. The proof that nothing can be smuggled in is
 * the tests that run the ACTUAL compiled validator and the actual TypeScript compiler against hostile input.
 */
const IDENTITY_LIKE =
  /^(user[_-]?id|owner[_-]?id|subject([_-]?id)?|principal([_-]?id)?|sub|account[_-]?id|learner[_-]?id|jwt|token|access[_-]?token|authori[sz]ation|x-user-id)$/i;

function requestShapeViolations(request: { properties?: Record<string, unknown>; required?: string[]; additionalProperties?: unknown }): string[] {
  const violations: string[] = [];
  if (request.additionalProperties !== false) violations.push("request is not closed (additionalProperties must be false)");
  for (const name of Object.keys(request.properties ?? {})) {
    violations.push(IDENTITY_LIKE.test(name) ? `client-controlled identity field '${name}'` : `unexpected request field '${name}'`);
  }
  for (const name of request.required ?? []) violations.push(`required request field '${name}'`);
  return violations;
}

let schema: {
  $id: string;
  "x-contract": Record<string, unknown>;
  $defs: Record<string, { properties?: Record<string, { $ref?: string }>; required?: string[]; enum?: string[]; additionalProperties?: boolean }>;
};
let golden: Golden;

beforeAll(async () => {
  schema = await readJson(path.join(SCHEMA_ROOT, QUERY));
  golden = await readJson<Golden>(GOLDEN);
});

// ---------------------------------------------------------------------------------------------------------
describe("W3-F — the contract exists, is indexed and is current", () => {
  it("the schema is registered, reachable from index.json and covered by the registry", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.has(QUERY_ID)).toBe(true);
    expect(() => assertRegistryCoverage(reg)).not.toThrow();

    const index = await readJson<{ properties: Record<string, { $ref: string }>; required: string[] }>(path.join(SCHEMA_ROOT, "index.json"));
    for (const [key, def] of [
      ["getSelectedPreparationRequest", "GetSelectedPreparationRequest"],
      ["getSelectedPreparationResponse", "GetSelectedPreparationResponse"],
      ["getSelectedPreparationFailureCode", "GetSelectedPreparationFailureCode"],
    ] as const) {
      expect(index.properties[key]?.$ref, key).toBe(`${QUERY_ID}#/$defs/${def}`);
      expect(index.required, key).toContain(key);
    }
  });

  it("the manifest carries the contract as a version-1 query", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "preparation.getSelectedPreparation");
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe("query");
    expect(entry?.version).toBe(1);
    expect(entry?.schemaId).toBe(QUERY_ID);
    expect(entry?.defs).toEqual(["GetSelectedPreparationFailureCode", "GetSelectedPreparationRequest", "GetSelectedPreparationResponse"]);
  });

  it("every generated target is present, current and orphan-free (generated output matches the schema)", async () => {
    const expected = await generateRelative();
    expect(await auditGenerated(expected)).toEqual([]);
  });

  it("the new types are generated into every neutral target (TS / Java / Kotlin / Go)", async () => {
    const ts = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const name of ["GetSelectedPreparationRequest", "GetSelectedPreparationResponse", "GetSelectedPreparationFailureCode"]) {
      expect(ts, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    const kt = await readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    expect(kt).toMatch(/^class GetSelectedPreparationRequest$/m); // fieldless → a plain class (a zero-parameter data class is invalid Kotlin)
    expect(kt).not.toMatch(/data class GetSelectedPreparationRequest\(/);
    expect(kt).toMatch(/data class GetSelectedPreparationResponse\(/);
    expect(kt).toMatch(/enum class GetSelectedPreparationFailureCode\(/);
    const go = await readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toMatch(/type GetSelectedPreparationRequest struct \{\s*\}/);
    expect(go).toMatch(/type GetSelectedPreparationResponse struct/);
    expect(go).toMatch(/GetSelectedPreparationFailureCodeNOSELECTEDPREPARATION\s+GetSelectedPreparationFailureCode = "NO_SELECTED_PREPARATION"/);
    const javaDir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    for (const cls of ["GetSelectedPreparationRequest", "GetSelectedPreparationResponse", "GetSelectedPreparationFailureCode"]) {
      expect(await readFile(path.join(javaDir, `${cls}.java`), "utf8"), cls).toMatch(new RegExp(`(class|enum) ${cls}\\b`));
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W3-F — the request is an EXACT-EMPTY request: no client-controlled input of any kind", () => {
  const SYNTHETIC_ID = "00000000-0000-4000-8000-0000000e0001";

  // ---- (1) the ACTUAL compiled schema validator — the one repository conformance tooling uses (Ajv 2020) ----------
  describe("the actual compiled schema validator", () => {
    async function validator() {
      const { def } = await resolveGraph();
      return def(QUERY, "GetSelectedPreparationRequest");
    }

    it("accepts the empty object", async () => {
      expect((await validator())({})).toBe(true);
    });

    it.each([
      ["userId", SYNTHETIC_ID],
      ["user_id", SYNTHETIC_ID],
      ["ownerId", SYNTHETIC_ID],
      ["principalId", SYNTHETIC_ID],
      ["subject", SYNTHETIC_ID],
      ["sub", SYNTHETIC_ID],
      ["token", "synthetic"],
      ["authorization", "Bearer synthetic"],
      ["x-user-id", SYNTHETIC_ID],
    ])("REJECTS a request carrying the named identity field '%s'", async (key, value) => {
      expect((await validator())({ [key]: value })).toBe(false);
    });

    it("REJECTS an ARBITRARY key — the guarantee is an exact-empty request, not a banned-name list", async () => {
      const validate = await validator();
      for (const key of ["randomFutureSelector", "anything", "preparationId", "selector", "", "user"]) {
        expect(validate({ [key]: "x" }), `key '${key}'`).toBe(false);
      }
    });

    it("REJECTS the empty object as soon as ANY property sits beside it, however many", async () => {
      expect((await validator())({ a: 1, b: 2, c: null })).toBe(false);
    });

    it("REJECTS every non-object payload", async () => {
      const validate = await validator();
      for (const payload of [null, [], "x", 0, true]) expect(validate(payload), JSON.stringify(payload)).toBe(false);
    });
  });

  // ---- (2) the ACTUAL TypeScript compiler, against the generated request type --------------------------------------
  describe("the actual TypeScript compiler", () => {
    const FIXTURE = path.join(REPO_ROOT, "packages/contracts/src/__w3f_request_typing_fixture__.ts").split(path.sep).join("/");
    const norm = (file: string) => file.split(path.sep).join("/");

    /** Type-checks a VIRTUAL module placed next to the generated types, with strict settings; returns its diagnostics. */
    function check(source: string): Array<{ line: number; code: number; message: string }> {
      const options: ts.CompilerOptions = {
        strict: true,
        noEmit: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        skipLibCheck: true,
        types: [],
      };
      const host = ts.createCompilerHost(options);
      const getSourceFile = host.getSourceFile.bind(host);
      const fileExists = host.fileExists.bind(host);
      const readFileOnHost = host.readFile.bind(host);
      host.getSourceFile = (fileName, languageVersionOrOptions, ...rest) =>
        norm(fileName) === FIXTURE ? ts.createSourceFile(fileName, source, languageVersionOrOptions) : getSourceFile(fileName, languageVersionOrOptions, ...rest);
      host.fileExists = (fileName) => norm(fileName) === FIXTURE || fileExists(fileName);
      host.readFile = (fileName) => (norm(fileName) === FIXTURE ? source : readFileOnHost(fileName));
      const program = ts.createProgram([FIXTURE], options, host);
      return ts
        .getPreEmitDiagnostics(program)
        .filter((d) => d.file && norm(d.file.fileName) === FIXTURE)
        .map((d) => ({
          line: d.file!.getLineAndCharacterOfPosition(d.start ?? 0).line + 1,
          code: d.code,
          message: ts.flattenDiagnosticMessageText(d.messageText, " "),
        }));
    }

    const SOURCE = [
      'import type { GetSelectedPreparationRequest } from "./generated/contracts";', // line 1
      "export const ok: GetSelectedPreparationRequest = {};", // line 2
      'export const badUserId: GetSelectedPreparationRequest = { userId: "attacker" };', // line 3
      'export const badAnything: GetSelectedPreparationRequest = { anything: "x" };', // line 4
      'const hostile = { user_id: "attacker" };', // line 5
      "export const badNonFresh: GetSelectedPreparationRequest = hostile;", // line 6
    ].join("\n");

    it("`{}` type-checks as GetSelectedPreparationRequest, and the generated module really resolves", () => {
      const diagnostics = check(SOURCE);
      expect(diagnostics.filter((d) => d.line === 1 || d.line === 2), JSON.stringify(diagnostics)).toEqual([]);
    }, 60_000);

    it("`{ userId: 'attacker' }` does NOT type-check as GetSelectedPreparationRequest", () => {
      expect(check(SOURCE).filter((d) => d.line === 3).map((d) => d.code)).toEqual([2322]);
    }, 60_000);

    it("`{ anything: 'x' }` does NOT type-check — an arbitrary property is rejected, not only identity-named ones", () => {
      expect(check(SOURCE).filter((d) => d.line === 4).map((d) => d.code)).toEqual([2322]);
    }, 60_000);

    it("an already-built (non-fresh) object carrying an extra property does NOT type-check either", () => {
      expect(check(SOURCE).filter((d) => d.line === 6).map((d) => d.code)).toEqual([2322]);
    }, 60_000);

    it("controls: the harness reports real errors, and the OLD permissive empty interface would have accepted the hostile object", () => {
      expect(check('export const control: number = "x";').map((d) => d.code)).toEqual([2322]); // not vacuous
      expect(check('interface Open {}\nexport const a: Open = { userId: "attacker" };')).toEqual([]); // the F-01 defect
    }, 60_000);

    it("the generated module declares the request as the exact-empty alias — and ONLY that one request", async () => {
      const tsSource = await readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
      expect(tsSource).toMatch(/export type GetSelectedPreparationRequest = Record<string, never>;/);
      expect(tsSource.match(/= Record<string, never>;/g)).toHaveLength(1);
      expect(tsSource).toMatch(/export interface GetPreparationRequest \{/); // an ordinary request stays an open interface
    });
  });

  // ---- (3) structural supplements (schema drift) — NOT the proof ------------------------------------------------
  it("the request schema is CLOSED, declares no property and no requirement", () => {
    const request = schema.$defs.GetSelectedPreparationRequest;
    expect(requestShapeViolations(request)).toEqual([]);
    expect(request.additionalProperties).toBe(false);
    expect(Object.keys(request.properties ?? {})).toEqual([]);
    expect(request.required ?? []).toEqual([]);
  });

  it("the closure is the ONLY explicit `additionalProperties` in the whole neutral schema tree besides the exact-approved W4-L / W4-M / W4-N closed projection-state objects, the W5-C closed KE bodies / ContentVersion payload and the W5-L closed Question Bank event payload / content-hash body / exam mapping — every other contract stays open (tolerant reader)", async () => {
    const reg = await loadRegistry();
    const explicit: string[] = [];
    const walk = (node: unknown, where: string): void => {
      if (node === null || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach((child, i) => walk(child, `${where}[${i}]`));
        return;
      }
      const obj = node as Record<string, unknown>;
      if ("additionalProperties" in obj) explicit.push(`${where}=${JSON.stringify(obj.additionalProperties)}`);
      for (const [key, child] of Object.entries(obj)) walk(child, `${where}/${key}`);
    };
    for (const m of reg.modules) walk(m.doc, m.relpath);
    // W4-L (docs/architecture/W4L_PLANNER_SOURCE.md §2.1, contracts/VERSIONING.md "closed projection state"): exactly
    // the planner day + task objects of `planner.day.changed` v1 are closed as well — by exact module + def, nothing wider.
    expect(explicit.sort()).toEqual(
      [
        "events/planner-day-changed.v1.json/$defs/PlannerDayState=false",
        "events/planner-day-changed.v1.json/$defs/PlannerTaskState=false",
        // W4-M (docs/architecture/W4M_ASSESSMENT_SOURCE.md §2.1): the exams live state, tombstone and subject result
        "events/assessment-exam-changed.v1.json/$defs/AssessmentExamLiveState=false",
        "events/assessment-exam-changed.v1.json/$defs/AssessmentExamTombstone=false",
        "events/assessment-exam-changed.v1.json/$defs/AssessmentExamSubjectResult=false",
        // W4-N (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1/§2/§6): the review-item and insight live states / tombstones
        "events/review-item-changed.v1.json/$defs/ReviewItemLiveState=false",
        "events/review-item-changed.v1.json/$defs/ReviewItemTombstone=false",
        "events/insight-changed.v1.json/$defs/InsightLiveState=false",
        "events/insight-changed.v1.json/$defs/InsightTombstone=false",
        // W5-C (WAVE5_EXECUTION_BRIEF §4 "W5-C", contracts/VERSIONING.md "closed content-hashed bodies"): the four published
        // KE artifact bodies and their composition rows (an extra key would change the content_hash), plus the
        // identity-only ContentVersion payload (no body can ride along, brief C12)
        "shared/knowledge-engine.v1.json/$defs/KePublishedConceptBody=false",
        "shared/knowledge-engine.v1.json/$defs/KePublishedFactNodeBody=false",
        "shared/knowledge-engine.v1.json/$defs/KePublishedBlockBody=false",
        "shared/knowledge-engine.v1.json/$defs/KePublishedPageBody=false",
        "shared/knowledge-engine.v1.json/$defs/KePublishedBlockFactRef=false",
        "shared/knowledge-engine.v1.json/$defs/KePublishedPageBlock=false",
        "events/knowledge-engine-content-version-published.v1.json/$defs/KeContentVersionPublishedPayload=false",
        // W5-L (WAVE5_EXECUTION_BRIEF §4 "W5-L" / §1 C16, contracts/VERSIONING.md "closed Question Bank event"): the published
        // event payload (identity + learner-safe fields: no answer key, rubric, rationale or text can ride along), the
        // closed content-hash input and its option (an extra key would change the content_hash), and the exam mapping
        // (a field of that closed payload)
        "events/question-bank-question-version-published.v1.json/$defs/QuestionBankQuestionVersionPublishedPayload=false",
        "events/question-bank-question-version-published.v1.json/$defs/QuestionBankPublishedQuestionBody=false",
        "events/question-bank-question-version-published.v1.json/$defs/QuestionBankPublishedOption=false",
        "commands/question-bank.create-question.v1.json/$defs/QuestionBankExamMapping=false",
        // W5-M (WAVE5_EXECUTION_BRIEF §4 "W5-M" / §1 C16, contracts/VERSIONING.md "closed question-delivery artifacts"): the two
        // learner-facing artifacts and the KE assessment learner projection are closed at EVERY level (no answer key,
        // correctness marker, rubric or unreleased rationale can ride along); the secure grading artifact and its answer key
        // are closed too (only the rubric slot is open, secure plane only)
        "shared/question-delivery.v1.json/$defs/LearnerQuestionArtifact=false",
        "shared/question-delivery.v1.json/$defs/AttemptServingQuestionSnapshot=false",
        "shared/question-delivery.v1.json/$defs/SecureGradingArtifact=false",
        "shared/question-delivery.v1.json/$defs/SecureGradingAnswerKey=false",
        "shared/question-delivery.v1.json/$defs/KeAssessmentLearnerProjection=false",
        "shared/question-delivery.v1.json/$defs/KeAssessmentLearnerOption=false",
        "shared/question-delivery.v1.json/$defs/KeAssessmentLearnerEdge=false",
        `${QUERY}/$defs/GetSelectedPreparationRequest=false`,
        // W6-C (WAVE6_EXECUTION_BRIEF §4 "W6-C", contracts/VERSIONING.md "closed content-delivery store"): the content-api
        // generation store (manifest, entry, sources, cursor, pointer, artifact bodies — an extra key changes a content
        // address; the cursor map is open only to the two subscribed event types), the ke-delivery-v1 bodies and the two
        // owner-fetch requests / responses
        "shared/knowledge-engine-delivery.v1.json/$defs/KeDeliveryBody=false",
        "shared/knowledge-engine-delivery.v1.json/$defs/KeDeliveryBlockBody=false",
        "shared/knowledge-engine-delivery.v1.json/$defs/KeDeliveryPageBody=false",
        "shared/knowledge-engine-delivery.v1.json/$defs/KeDeliveryResolvedBlock=false",
        "shared/content-delivery.v1.json/$defs/DeliveryManifest=false",
        "shared/content-delivery.v1.json/$defs/DeliveryManifestSources=false",
        'shared/content-delivery.v1.json/$defs/DeliveryBackboneCursors={"$ref":"#/$defs/DeliveryBackboneCursor"}',
        "shared/content-delivery.v1.json/$defs/DeliveryBackboneCursor=false",
        "shared/content-delivery.v1.json/$defs/DeliveryManifestEntry=false",
        "shared/content-delivery.v1.json/$defs/DeliveryPointer=false",
        "shared/content-delivery.v1.json/$defs/DeliveryContentVersion=false",
        "shared/content-delivery.v1.json/$defs/DeliveryCatalogArtifact=false",
        "shared/content-delivery.v1.json/$defs/DeliveryCatalogSubject=false",
        "shared/content-delivery.v1.json/$defs/DeliveryCatalogTopic=false",
        "shared/content-delivery.v1.json/$defs/DeliveryTopicArtifact=false",
        "shared/content-delivery.v1.json/$defs/DeliveryTopicSection=false",
        "shared/content-delivery.v1.json/$defs/DeliverySecureGamePoolArtifact=false",
        "shared/content-delivery.v1.json/$defs/DeliveryGamePoolItem=false",
        "shared/content-delivery.v1.json/$defs/DeliveryGamePoolExplanation=false",
        "queries/knowledge-engine.get-content-version-delivery.v1.json/$defs/KeGetContentVersionDeliveryRequest=false",
        "queries/knowledge-engine.get-content-version-delivery.v1.json/$defs/KeGetContentVersionDeliveryResponse=false",
        "queries/question-bank.get-learner-question-artifact.v1.json/$defs/QuestionBankGetLearnerQuestionArtifactRequest=false",
        "queries/question-bank.get-learner-question-artifact.v1.json/$defs/QuestionBankGetLearnerQuestionArtifactResponse=false",
        // W11-C (WAVE11_EXECUTION_BRIEF §4 "W11-C", contracts/VERSIONING.md "closed Wave 11 command and event payloads"):
        // every object of the FinalizeGameSession command (no client score, correctness or answer key can ride along) and
        // the two closed event payloads; the notification params map is open only to bounded string values
        "commands/game-core.finalize-session.v1.json/$defs/GameCoreFinalizeSessionRequest=false",
        "commands/game-core.finalize-session.v1.json/$defs/GameCoreFinalizeEvidence=false",
        "commands/game-core.finalize-session.v1.json/$defs/GameCoreFinalizeEvidenceAnswer=false",
        "commands/game-core.finalize-session.v1.json/$defs/GameCoreFinalizeSessionResponse=false",
        "commands/game-core.finalize-session.v1.json/$defs/GameCoreFinalizeScope=false",
        "commands/game-core.finalize-session.v1.json/$defs/GameCoreFinalizeResult=false",
        "commands/game-core.finalize-session.v1.json/$defs/GameCoreFinalizeSessionFailure=false",
        "events/game-session-completed.v1.json/$defs/GameSessionCompletedPayload=false",
        'events/notification-created.v1.json/$defs/NotificationParams={"type":"string","maxLength":128}',
        "events/notification-created.v1.json/$defs/NotificationCreatedPayload=false",
        // W7-C (WAVE7_EXECUTION_BRIEF §4 "W7-C", contracts/VERSIONING.md "closed Wave 7 Learning facts and baseline"): the
        // T19 digests, the five Learning fact payloads and their row states (no raw free text, raw mastery JSON or extra
        // column can ride the outbox: the 8 192-byte domain_outbox CHECK must never roll back a legacy write), and every
        // object of the combined baseline page (closed rows, no Preparation key)
        "shared/learning-legacy-values.v1.json/$defs/TextDigest=false",
        "shared/learning-legacy-values.v1.json/$defs/TextDigestOrNull=false",
        "shared/learning-legacy-values.v1.json/$defs/TagsDigest=false",
        "events/topic-progress-changed.v1.json/$defs/TopicProgressChangedPayload=false",
        "events/topic-progress-changed.v1.json/$defs/TopicProgressFactState=false",
        "events/wrong-answer-changed.v1.json/$defs/WrongAnswerChangedPayload=false",
        "events/wrong-answer-changed.v1.json/$defs/WrongAnswerFactState=false",
        "events/sr-review-recorded.v1.json/$defs/SrReviewRecordedPayload=false",
        "events/sr-review-recorded.v1.json/$defs/SrReviewFactReview=false",
        "events/study-session-state-changed.v1.json/$defs/StudySessionStateChangedPayload=false",
        "events/study-session-state-changed.v1.json/$defs/StudySessionFactState=false",
        "events/sr-item-state-changed.v1.json/$defs/SrItemStateChangedPayload=false",
        "events/sr-item-state-changed.v1.json/$defs/SrItemFactState=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/GetLearningBaselineRequest=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/GetLearningBaselineResponse=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/LearningBaselineLearner=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/LearningBaselineWatermark=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/LearningBaselineStudySession=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/LearningBaselineWrongAnswer=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/LearningBaselineSrItem=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/LearningBaselineSrReview=false",
        "queries/progress.get-learning-baseline.v1.json/$defs/LearningBaselineTopicProgress=false",
        // W8-C (WAVE8_EXECUTION_BRIEF §3.5 "W8-C" row, §4 "W8-C", contracts/VERSIONING.md "closed Wave 8 Planner facts and baseline"): the two Planner fact payloads and their recorded inputs (free text only as digests, no Preparation key) and every object of the combined Planner baseline page
        "events/planner-program-day-state-changed.v1.json/$defs/PlannerProgramDayStateChangedPayload=false",
        "events/planner-task-state-changed.v1.json/$defs/PlannerTaskStateChangedPayload=false",
        "events/planner-task-state-changed.v1.json/$defs/PlannerTaskCarryInput=false",
        "events/planner-task-state-changed.v1.json/$defs/PlannerTaskReconcileInput=false",
        "queries/planner.get-planner-baseline.v1.json/$defs/GetPlannerBaselineRequest=false",
        "queries/planner.get-planner-baseline.v1.json/$defs/GetPlannerBaselineResponse=false",
        "queries/planner.get-planner-baseline.v1.json/$defs/PlannerBaselineLearner=false",
        "queries/planner.get-planner-baseline.v1.json/$defs/PlannerBaselineProgramDay=false",
        "queries/planner.get-planner-baseline.v1.json/$defs/PlannerBaselineTask=false",
        // W10-C (WAVE10_EXECUTION_BRIEF §3.5 "W10-C" row, §4 "W10-C", contracts/VERSIONING.md "closed Wave 10 AI contracts"): every object of the AI learner-context read model (no free text beyond task titles, no answer-key field, no Preparation key in the request) and the tool invocation document (only its `args` slot stays open; scope is server-derived, §AI19)
        "queries/read-api.get-ai-learner-context.v1.json/$defs/GetAiLearnerContextRequest=false",
        "queries/read-api.get-ai-learner-context.v1.json/$defs/GetAiLearnerContextResponse=false",
        "queries/read-api.get-ai-learner-context.v1.json/$defs/AiLearnerContextSourceFreshness=false",
        "queries/read-api.get-ai-learner-context.v1.json/$defs/AiLearnerContextTodayActivity=false",
        "queries/read-api.get-ai-learner-context.v1.json/$defs/AiLearnerContextStudySummary=false",
        "queries/read-api.get-ai-learner-context.v1.json/$defs/AiLearnerContextTodayProgram=false",
        "queries/read-api.get-ai-learner-context.v1.json/$defs/AiLearnerContextTask=false",
        "queries/read-api.get-ai-learner-context.v1.json/$defs/AiLearnerContextExam=false",
        "shared/ai-tool-invocation.v1.json/$defs/AiToolInvocation=false",
        "shared/ai-tool-invocation.v1.json/$defs/AiToolInvocationScope=false",
        "shared/ai-tool-invocation.v1.json/$defs/AiToolInvocationConfirmation=false",
        // W9-C (WAVE9_EXECUTION_BRIEF §3.5 "W9-C" row, §4 "W9-C", contracts/VERSIONING.md "closed Wave 9 Assessment contracts"): the Exam Catalog scoring policy (an extra key would change its policyHash), every Assessment learner view and attempt request body (closed at every level under the verbatim learner key ban, no user / Preparation selector), the bounded attempt-completed payload (per question only {questionVersionId, outcome}) and every object of the historical results baseline page (exactly the T7 members, no Preparation key)
        "shared/exam-scoring-policy.v1.json/$defs/ExamScoringPolicy=false",
        "shared/assessment.v1.json/$defs/LearnerAttemptQuestion=false",
        "shared/assessment.v1.json/$defs/LearnerAttemptResponse=false",
        "shared/assessment.v1.json/$defs/LearnerAttemptView=false",
        "shared/assessment.v1.json/$defs/LearnerResultSection=false",
        "shared/assessment.v1.json/$defs/LearnerResultView=false",
        "shared/assessment.v1.json/$defs/HistoricalResultSection=false",
        "shared/assessment.v1.json/$defs/HistoricalResultView=false",
        "shared/assessment.v1.json/$defs/StartAttemptRequest=false",
        "shared/assessment.v1.json/$defs/RecordAnswerRequest=false",
        "events/assessment-attempt-completed.v1.json/$defs/AssessmentAttemptCompletedSection=false",
        "events/assessment-attempt-completed.v1.json/$defs/AssessmentAttemptCompletedQuestion=false",
        "events/assessment-attempt-completed.v1.json/$defs/AssessmentAttemptCompletedPayload=false",
        "queries/assessment.get-historical-results-baseline.v1.json/$defs/GetHistoricalResultsBaselineRequest=false",
        "queries/assessment.get-historical-results-baseline.v1.json/$defs/GetHistoricalResultsBaselineResponse=false",
        "queries/assessment.get-historical-results-baseline.v1.json/$defs/HistoricalBaselineUser=false",
        "queries/assessment.get-historical-results-baseline.v1.json/$defs/HistoricalBaselineExam=false",
        "queries/assessment.get-historical-results-baseline.v1.json/$defs/HistoricalBaselineSubjectResult=false",
        "queries/assessment.get-historical-results-baseline.v1.json/$defs/HistoricalBaselineTopicResult=false",
        // W12-C (WAVE12_EXECUTION_BRIEF §3.5 "W12-C", contracts/VERSIONING.md "closed Wave 12 realtime protocol & reserve command"): every closed protocol message, Class-C checkpoint and reserve-realtime-session object
        "commands/game-core.reserve-realtime-session.v1.json/$defs/GameCoreReserveRealtimeSessionAnswerKey=false",
        "commands/game-core.reserve-realtime-session.v1.json/$defs/GameCoreReserveRealtimeSessionFailure=false",
        "commands/game-core.reserve-realtime-session.v1.json/$defs/GameCoreReserveRealtimeSessionItem=false",
        "commands/game-core.reserve-realtime-session.v1.json/$defs/GameCoreReserveRealtimeSessionRequest=false",
        "commands/game-core.reserve-realtime-session.v1.json/$defs/GameCoreReserveRealtimeSessionResponse=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameAnswerMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameAnswerResultMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameCheckpoint=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameErrorMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameFinalizeStatusMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameHelloMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameHelloStart=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameLeaveMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGamePingMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGamePongMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameQuestionItem=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameQuestionMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameResumeMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameServerItem=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameTerminatedMessage=false",
        "shared/realtime-game-protocol.v1.json/$defs/RealtimeGameWelcomeMessage=false",
      ].sort(),
    );
  });

  it("the structural guard BITES: identity drift, extra fields, required fields and a MISSING closure are all reported", () => {
    for (const drift of ["userId", "user_id", "ownerId", "subject", "principalId", "sub", "accountId", "token", "authorization", "x-user-id"]) {
      const violations = requestShapeViolations({ additionalProperties: false, properties: { [drift]: { type: "string" } }, required: [drift] });
      expect(violations.some((v) => v.includes(`client-controlled identity field '${drift}'`)), drift).toBe(true);
      expect(violations.some((v) => v.includes(`required request field '${drift}'`)), drift).toBe(true);
    }
    // an innocent-looking extra field is refused: this contract's request has NO fields
    expect(requestShapeViolations({ additionalProperties: false, properties: { preparationId: {} } })).toEqual(["unexpected request field 'preparationId'"]);
    // THE F-01 DEFECT ITSELF: an empty but OPEN object accepts any key — it must be reported
    expect(requestShapeViolations({ properties: {}, required: [] })).toEqual(["request is not closed (additionalProperties must be false)"]);
    expect(requestShapeViolations({ additionalProperties: true, properties: {} })).toEqual(["request is not closed (additionalProperties must be false)"]);
  });

  it("the generated TypeScript request type accepts `{}`", () => {
    const req: generated.GetSelectedPreparationRequest = {};
    expect(Object.keys(req)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W3-F — the response is the one accepted Preparation representation", () => {
  it("exposes exactly `preparation`, by reference to the shared Preparation — no second DTO", () => {
    const response = schema.$defs.GetSelectedPreparationResponse;
    expect(Object.keys(response.properties ?? {})).toEqual(["preparation"]);
    expect(response.properties?.preparation.$ref).toBe(PREPARATION_REF);
    expect(response.required).toEqual(["preparation"]);
  });

  it("the shared Preparation carries the six accepted fields and no speculative one", async () => {
    const shared = await readJson<{ $defs: { Preparation: { properties: Record<string, unknown>; required: string[] } } }>(
      path.join(SCHEMA_ROOT, "shared/preparation.v1.json"),
    );
    expect(Object.keys(shared.$defs.Preparation.properties).sort()).toEqual(["createdAt", "curriculumVersionId", "examVersionId", "id", "origin", "userId"]);
  });

  it("the response requires examVersionId, curriculumVersionId, origin and createdAt (a missing one is invalid)", async () => {
    const { def } = await resolveGraph();
    const validate = def(QUERY, "GetSelectedPreparationResponse");
    const good = golden.vectors[0].response!;
    expect(validate(good)).toBe(true);
    for (const field of ["id", "userId", "examVersionId", "curriculumVersionId", "origin", "createdAt"]) {
      const withoutField: Record<string, string> = { ...good.preparation };
      delete withoutField[field];
      expect(validate({ preparation: withoutField }), `without ${field}`).toBe(false);
    }
    expect(validate({})).toBe(false); // never an empty success
    expect(validate({ preparation: null })).toBe(false);
  });

  it("the typed failure is exactly one code", () => {
    expect(schema.$defs.GetSelectedPreparationFailureCode.enum).toEqual(["NO_SELECTED_PREPARATION"]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W3-F — golden vectors: TypeScript interprets exactly what Java produced", () => {
  const preparationVectors = () => golden.vectors.filter((v) => v.response);

  it("the vector file is for this contract and uses only obviously synthetic identifiers", async () => {
    expect(golden.contract).toBe("preparation.getSelectedPreparation");
    expect(golden.contractVersion).toBe(1);
    const text = await readFile(GOLDEN, "utf8");
    const uuids = text.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g) ?? [];
    expect(uuids.length).toBeGreaterThan(0);
    for (const u of uuids) expect(u.toLowerCase().startsWith(SYNTHETIC_UUID_PREFIX), u).toBe(true);
    expect(golden.vectors.map((v) => v.name)).toEqual(["selected-user-created", "selected-migration-baseline-distinct", "no-selected-preparation"]);
  });

  it("every request vector is the empty object", () => {
    for (const v of golden.vectors) expect(v.request, v.name).toEqual({});
  });

  it("each Preparation response vector validates against the neutral schema", async () => {
    const { def } = await resolveGraph();
    const validate = def(QUERY, "GetSelectedPreparationResponse");
    for (const v of preparationVectors()) expect(validate(v.response), v.name).toBe(true);
  });

  it("the generated TypeScript type reconstructs every vector exactly — no field lost, none invented", () => {
    for (const v of preparationVectors()) {
      const p = v.response!.preparation;
      // typed construction: adding/removing a contract field breaks `npm run typecheck` here
      const typed: generated.GetSelectedPreparationResponse = {
        preparation: {
          id: p.id,
          userId: p.userId,
          examVersionId: p.examVersionId,
          curriculumVersionId: p.curriculumVersionId,
          origin: p.origin as generated.PreparationOrigin,
          createdAt: p.createdAt,
        },
      };
      expect(JSON.parse(JSON.stringify(typed)), v.name).toEqual(v.response);
    }
  });

  it("the vector's response is the domain Preparation, field for field (examVersionId / curriculumVersionId / origin / createdAt preserved)", () => {
    for (const v of preparationVectors()) {
      for (const field of ["id", "userId", "examVersionId", "curriculumVersionId", "origin", "createdAt"]) {
        expect(v.response!.preparation[field], `${v.name}.${field}`).toBe(v.domain![field]);
      }
    }
  });

  it("the two Preparation vectors differ in every field, so no value is hard-coded", () => {
    const [a, b] = preparationVectors().map((v) => v.response!.preparation);
    for (const field of ["id", "userId", "examVersionId", "curriculumVersionId", "origin", "createdAt"]) {
      expect(a[field], field).not.toBe(b[field]);
    }
  });

  it("migration provenance never appears in the neutral response", () => {
    for (const v of preparationVectors()) expect(JSON.stringify(v.response)).not.toMatch(/migrated|kpss-single-user/);
  });

  it("the typed failure vector is the contract's failure code under the NOT_FOUND category of the canonical taxonomy", () => {
    const failure = golden.vectors.find((v) => v.name === "no-selected-preparation")!.failure!;
    const code: generated.GetSelectedPreparationFailureCode = failure.code as generated.GetSelectedPreparationFailureCode;
    expect(code).toBe("NO_SELECTED_PREPARATION");
    expect(schema.$defs.GetSelectedPreparationFailureCode.enum).toEqual([failure.code]);
    // the Node error taxonomy names the same category (code only — no transport status is asserted)
    expect(createNotFoundError("x").code).toBe(failure.category);
    expect(failure.category).toBe("NOT_FOUND");
    expect(golden.vectors.find((v) => v.name === "no-selected-preparation")!.response).toBeUndefined(); // a failure is never a success body
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W3-F / W3-OWN-4 / W3-N7 — the transport is bound to exactly the one internal GET and the BFF has exactly one consumer (dashboard-data.ts via learner-home-scope.ts)", () => {
  it("the contract binds exactly the one internal GET (BFF workload + delegated user, exact-empty) and defines no separate route, method or status key", () => {
    const xc = schema["x-contract"];
    const transport = String(xc.transport);
    expect(transport).toMatch(/^GET \/v1\/internal\/preparation\/selected — internal only/);
    expect(transport).toContain("caller `core`");
    expect(transport).toContain("delegated end user");
    expect(transport).toContain("exact-empty");
    expect(transport).toContain("NO_SELECTED_PREPARATION -> NOT_FOUND");
    expect(transport).toContain("W3-OWN-4");
    expect(transport).not.toMatch(/\b(POST|PUT|PATCH|DELETE)\b/);
    expect(transport).not.toMatch(/userId=|x-user-id/i); // never a client-controlled identity
    expect(xc.kind).toBe("query");
    expect(xc.name).toBe("preparation.getSelectedPreparation");
    for (const forbidden of ["route", "path", "url", "endpoint", "method", "status", "statusCode", "baseUrl", "rpc", "grpc"]) {
      expect(Object.keys(xc), forbidden).not.toContain(forbidden);
    }
    const manifestEntry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.name === "preparation.getSelectedPreparation");
    expect(String(manifestEntry?.transport)).toBe(transport);
  });

  async function walk(dir: string, into: string[] = []): Promise<string[]> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === "__tests__" || entry.name === "target") continue;
        await walk(full, into);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
        into.push(full);
      }
    }
    return into;
  }

  const BFF_DIRS = ["src/actions", "src/app", "src/lib/api-edge", "src/application", "src/features"] as const;
  const ADAPTER_MODULE = "src/lib/preparation/selected-preparation.ts";
  const SCOPE_MODULE = "src/lib/preparation/learner-home-scope.ts";
  const APPROVED_BFF_CONSUMER = "src/app/(app)/dashboard-data.ts";

  const toRepoPath = (abs: string) => path.relative(REPO_ROOT, abs).split(path.sep).join("/");

  /** Resolves one import specifier of `fromRepoPath` to a repo-relative src/ file, or null (package / non-src target). */
  function resolveSrcImport(fromRepoPath: string, specifier: string, exists: (repoPath: string) => boolean): string | null {
    let base: string;
    if (specifier.startsWith("@/")) base = `src/${specifier.slice(2)}`;
    else if (specifier.startsWith("./") || specifier.startsWith("../")) base = path.posix.join(path.posix.dirname(fromRepoPath), specifier);
    else return null;
    if (!base.startsWith("src/")) return null;
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
      if (/\.(ts|tsx)$/.test(candidate) && exists(candidate)) return candidate;
    }
    return null;
  }

  /** Static, re-export, `require` and dynamic `import()` edges of every src/ module, read lazily from disk. */
  function createImportGraph(srcFiles: ReadonlySet<string>) {
    const cache = new Map<string, Promise<string[]>>();
    const exists = (repoPath: string) => srcFiles.has(repoPath);
    const edges = (repoPath: string): Promise<string[]> => {
      let pending = cache.get(repoPath);
      if (!pending) {
        pending = readFile(path.join(REPO_ROOT, repoPath), "utf8").then((source) =>
          ts
            .preProcessFile(source, true, true)
            .importedFiles.map((ref) => resolveSrcImport(repoPath, ref.fileName, exists))
            .filter((target): target is string => target !== null),
        );
        cache.set(repoPath, pending);
      }
      return pending;
    };
    /** Every src/ module reachable from `start`, never expanding through the modules in `stopAt`. */
    const reachable = async (start: string, stopAt: ReadonlySet<string>): Promise<Set<string>> => {
      const seen = new Set<string>();
      const queue = [start];
      while (queue.length > 0) {
        const current = queue.pop()!;
        for (const next of await edges(current)) {
          if (seen.has(next)) continue;
          seen.add(next);
          if (!stopAt.has(next)) queue.push(next);
        }
      }
      return seen;
    };
    return { edges, reachable };
  }

  async function allSrcModules(): Promise<Set<string>> {
    const files = new Set<string>();
    async function visit(dir: string) {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "node_modules") await visit(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          files.add(toRepoPath(full));
        }
      }
    }
    await visit(path.join(REPO_ROOT, "src"));
    return files;
  }

  it("no BFF file (actions / app / api-edge / application / features) names the selected-Preparation contract", async () => {
    const offenders: string[] = [];
    for (const dir of BFF_DIRS) {
      for (const file of await walk(path.join(REPO_ROOT, dir))) {
        if (/getSelectedPreparation|GetSelectedPreparation|get-selected-preparation|selectedPreparation/i.test(await readFile(file, "utf8"))) {
          offenders.push(toRepoPath(file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("W3-N7 — the ONLY BFF path to the selected-Preparation adapter is dashboard-data.ts → learner-home-scope.ts (import graph, not names)", async () => {
    // W3-N7 (WAVE3_CLOSURE.md) deliberately gives the BFF page layer exactly one consumer of this contract: the dashboard's
    // LearnerHome read (`src/app/(app)/dashboard-data.ts`), through the scope binding (`learner-home-scope.ts`), which is
    // the only importer of the adapter. Imports are followed transitively (static, re-export, require, dynamic import),
    // so a renamed helper or an intermediate module cannot hide a second consumer.
    const srcFiles = await allSrcModules();
    for (const required of [ADAPTER_MODULE, SCOPE_MODULE, APPROVED_BFF_CONSUMER]) expect(srcFiles.has(required), required).toBe(true);
    const graph = createImportGraph(srcFiles);
    const contractModules = new Set([ADAPTER_MODULE, SCOPE_MODULE]);

    // (1) the scope binding imports the adapter directly; the approved consumer imports the scope binding, never the adapter
    expect(await graph.edges(SCOPE_MODULE)).toContain(ADAPTER_MODULE);
    const consumerEdges = await graph.edges(APPROVED_BFF_CONSUMER);
    expect(consumerEdges).toContain(SCOPE_MODULE);
    expect(consumerEdges).not.toContain(ADAPTER_MODULE);
    // ...and reaches the adapter ONLY through the scope binding
    expect([...(await graph.reachable(APPROVED_BFF_CONSUMER, new Set([SCOPE_MODULE])))].filter((m) => m === ADAPTER_MODULE)).toEqual([]);

    // (2) no other BFF file reaches either module except by going through the approved consumer
    const offenders: string[] = [];
    for (const dir of BFF_DIRS) {
      for (const file of await walk(path.join(REPO_ROOT, dir))) {
        const repoPath = toRepoPath(file);
        if (repoPath === APPROVED_BFF_CONSUMER) continue;
        const reached = await graph.reachable(repoPath, new Set([APPROVED_BFF_CONSUMER]));
        for (const target of contractModules) if (reached.has(target)) offenders.push(`${repoPath} -> ${target}`);
      }
    }
    expect(offenders).toEqual([]);

    // (3) outside the BFF, no production module other than the scope binding imports the adapter, and no production
    //     module other than the approved consumer imports the scope binding (tests / test drivers excluded)
    const directImporters = new Map<string, string[]>([[ADAPTER_MODULE, []], [SCOPE_MODULE, []]]);
    for (const file of srcFiles) {
      if (/(^|\/)(__tests__|test)\//.test(file) || /\.test\.(ts|tsx)$/.test(file)) continue;
      for (const target of await graph.edges(file)) directImporters.get(target)?.push(file);
    }
    expect(directImporters.get(ADAPTER_MODULE)).toEqual([SCOPE_MODULE]);
    expect(directImporters.get(SCOPE_MODULE)).toEqual([APPROVED_BFF_CONSUMER]);
  });

  it("the ONLY Node→Spring preparation client is the flag-gated W3-N2 selected-Preparation adapter (src/lib/preparation)", async () => {
    // W3-N2 (MIGRATION_ROADMAP §M13.4) adds exactly one Node reader of this contract, in src/lib/preparation; its only BFF
    // consumer is the W3-N7 dashboard read pinned above. Nothing else in src/lib may configure a Spring / Preparation client.
    const APPROVED = "src/lib/preparation/selected-preparation.ts";
    const apiEdge = await readdir(path.join(REPO_ROOT, "src/lib/api-edge"));
    expect(apiEdge.filter((f) => /prepar|spring/i.test(f))).toEqual([]);
    const configuring: string[] = [];
    for (const file of await walk(path.join(REPO_ROOT, "src/lib"))) {
      if (/SPRING_(API|PLATFORM|BASE)[A-Z_]*URL|PREPARATION_(API|SERVICE)[A-Z_]*/.test(await readFile(file, "utf8"))) {
        configuring.push(path.relative(REPO_ROOT, file).split(path.sep).join("/"));
      }
    }
    expect(configuring).toEqual([APPROVED]);
    const adapter = await readFile(path.join(REPO_ROOT, APPROVED), "utf8");
    expect(adapter).toContain('"SELECTED_PREPARATION_ADAPTER"'); // behind a flag
    expect(adapter).not.toMatch(/userId=|\?userId|x-user-id/i); // no client-controlled identity is ever sent
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W3-F — the M19/M20 fence: no learner-state schema or service knows about preparation_id", () => {
  // KEY-like usage only (preparation_id / preparationId / preparation-id). The bare English word is deliberately NOT
  // matched: progress-api mentions "Preparation" in comments about FUTURE workflows — that is not a learner key.
  const PREPARATION_KEY = /preparation[_-]?id/i;

  async function scan(dirs: string[], pattern: RegExp): Promise<string[]> {
    const hits: string[] = [];
    async function visit(dir: string) {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "__tests__" || entry.name === "target") continue;
          await visit(full);
        } else if (/\.(ts|tsx|sql|mjs|json)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
          if (pattern.test(await readFile(full, "utf8"))) hits.push(path.relative(REPO_ROOT, full));
        }
      }
    }
    for (const d of dirs) await visit(path.join(REPO_ROOT, d));
    return hits;
  }

  it("no Node DB schema or migration mentions a preparation key", async () => {
    expect(await scan(["src/db"], PREPARATION_KEY)).toEqual([]);
  });

  it("no learner service (progress / planner / exams / analytics / settings) accepts or stores a preparation key", async () => {
    const services = ["progress-api", "planner-api", "exams-api", "analytics-api", "settings-api"].map((s) => `services/${s}/src`);
    expect(await scan(services, PREPARATION_KEY)).toEqual([]);
  });
});
