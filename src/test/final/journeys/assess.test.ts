import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  findForbiddenLearnerKeys,
  hasHistoricalResultViewIntegrity,
  hasLearnerAttemptViewIntegrity,
  hasLearnerResultViewIntegrity,
  isHistoricalResultView,
  isLearnerAttemptView,
  isLearnerResultView,
  type AssessmentHistoricalResultView,
  type AssessmentLearnerAttemptView,
  type AssessmentLearnerResultView,
} from "@kpss/contracts";
import {
  REPO_ROOT,
  assertStackReachable,
  callSpringAsCore,
  createEphemeralStubLearner,
  deleteStubLearner,
  getFinalTopology,
  isFinalStackEnabled,
  openTopologyDbClients,
  recordJourneyProbeResult,
  scalarCount,
  type StackTopology,
  type TopologyDbClients,
} from "../support/stack-client";

const KPSS_V1_EXAM_VERSION_ID = "c82f749e-1497-3b9b-b450-a541160f4f3f";
const KPSS_V1_CURRICULUM_VERSION_ID = "eca4be84-ec50-3637-b097-af5146bcec10";
const KPSS_V1_EXAM_DEFINITION_ID = "d0c5d87e-5a8d-3b5c-96f3-2d3507630a8e";

function javaNameUuidFromString(input: string): string {
  const hash = createHash("md5").update(input, "utf8").digest();
  hash[6] = (hash[6]! & 0x0f) | 0x30;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function buildSyntheticPolicyFixture() {
  const provenance = "KPSS v1 official 4-wrong-cancels-1-right net rule (final-phase probe)";
  const canonicalJson = JSON.stringify({
    examVersionId: KPSS_V1_EXAM_VERSION_ID,
    netScale: 2,
    provenance,
    ruleKind: "NET_WRONG_PENALTY",
    wrongAnswersPerDeduction: 4,
  });
  const policyHash = sha256Hex(canonicalJson);
  const policyId = javaNameUuidFromString(`kpss-os:exam-catalog:v1:scoring-policy:${KPSS_V1_EXAM_VERSION_ID}:${policyHash}`);
  return { policyId, policyHash, provenance };
}

function buildSyntheticPinnedQuestion(index: number) {
  const questionId = javaNameUuidFromString(`kpss-os:final-assess-probe:question:${index}`);
  const questionVersionId = javaNameUuidFromString(`kpss-os:final-assess-probe:qv:${index}`);
  const optionIds = [0, 1, 2, 3, 4].map((optIdx) =>
    javaNameUuidFromString(`kpss-os:question-bank:v1:question-option:${questionVersionId}:${optIdx}`),
  );
  const baseSnapshot = {
    questionVersionId,
    questionId,
    publishSequence: 1,
    subject: "turkce",
    stem: `FP-J Assessment probe sorusu #${index}`,
    options: optionIds.map((id, i) => ({ id, text: `Secenek ${String.fromCharCode(65 + i)}` })),
    difficulty: "orta",
    conceptIds: [],
    rationaleReleasePolicy: "NEVER",
  };
  const contentHash = sha256Hex(JSON.stringify({ ...baseSnapshot, index }));
  const snapshot = {
    questionVersionId: baseSnapshot.questionVersionId,
    questionId: baseSnapshot.questionId,
    publishSequence: baseSnapshot.publishSequence,
    contentHash,
    subject: baseSnapshot.subject,
    stem: baseSnapshot.stem,
    options: baseSnapshot.options,
    difficulty: baseSnapshot.difficulty,
    conceptIds: baseSnapshot.conceptIds,
    rationaleReleasePolicy: baseSnapshot.rationaleReleasePolicy,
  };
  return {
    questionId,
    questionVersionId,
    contentHash,
    subject: "turkce",
    snapshot,
    correctOptionId: optionIds[0]!,
    wrongOptionId: optionIds[1]!,
  };
}

describe("FP-J [Assessment] static W9-P contract & learner safety invariants", () => {
  it("verifies learner key ban rejects answer-key fields and W9 grading fixtures exist", () => {
    const fixturesPath = path.join(REPO_ROOT, "services", "exams-api", "src", "__tests__", "fixtures", "w9-grading-fixtures.v1.json");
    expect(fs.existsSync(fixturesPath)).toBe(true);

    const syntheticView: AssessmentLearnerAttemptView = {
      attemptId: randomUUID().toLowerCase(),
      status: "STARTED",
      questions: [
        {
          position: 1,
          snapshot: buildSyntheticPinnedQuestion(1).snapshot as unknown as AssessmentLearnerAttemptView["questions"][number]["snapshot"],
        },
      ],
      responses: [],
    };
    expect(isLearnerAttemptView(syntheticView)).toBe(true);
    expect(hasLearnerAttemptViewIntegrity(syntheticView)).toBe(true);
    expect(findForbiddenLearnerKeys(syntheticView)).toEqual([]);

    const leaked = {
      ...syntheticView,
      questions: [
        {
          position: 1,
          snapshot: { ...syntheticView.questions[0]!.snapshot, correctOptionId: randomUUID() },
        },
      ],
    };
    expect(findForbiddenLearnerKeys(leaked).length).toBeGreaterThan(0);
  });
});

describe.skipIf(!isFinalStackEnabled())("FP-J [Assessment] W9-P live stack probe (start, answer, submit, grading)", () => {
  let topology: StackTopology;
  let dbs: TopologyDbClients;

  beforeAll(async () => {
    topology = getFinalTopology();
    await assertStackReachable(topology);
    dbs = openTopologyDbClients(topology);
  }, 60_000);

  afterAll(async () => {
    await dbs?.closeAll();
  });

  it("executes start -> recordAnswer -> get -> idempotent submit -> deterministic grading -> results without key leaks", async () => {
    const learner = await createEphemeralStubLearner(topology, "fpj-assess");
    const policy = buildSyntheticPolicyFixture();
    const prepId = javaNameUuidFromString(`kpss-os:preparation:v1:baseline:user:${learner.userId}:exam:kpss:curriculum:v1`);
    const questions = [buildSyntheticPinnedQuestion(1), buildSyntheticPinnedQuestion(2), buildSyntheticPinnedQuestion(3)];
    const nowIso = new Date().toISOString();

    try {
      // Ensure Exam Catalog version + section layout + scoring policy + pinned questions + baseline Preparation exist in spring-db.
      await dbs.spring`
        INSERT INTO exam_catalog.exam_definition (id, code, name)
        VALUES (${KPSS_V1_EXAM_DEFINITION_ID}::uuid, 'kpss', 'KPSS Genel Yetenek / Genel Kultur')
        ON CONFLICT (code) DO NOTHING
      `;
      const [defRow] = await dbs.spring<{ id: string }[]>`
        SELECT id::text AS id FROM exam_catalog.exam_definition WHERE code = 'kpss' LIMIT 1
      `;
      await dbs.spring`
        INSERT INTO exam_catalog.exam_version (id, exam_definition_id, published_at)
        VALUES (${KPSS_V1_EXAM_VERSION_ID}::uuid, ${defRow!.id}::uuid, ${nowIso}::timestamptz)
        ON CONFLICT (id) DO NOTHING
      `;
      const existingSections = await scalarCount(
        dbs.spring`SELECT count(*)::int AS n FROM exam_catalog.exam_version_section WHERE exam_version_id = ${KPSS_V1_EXAM_VERSION_ID}::uuid`,
      );
      if (existingSections === 0) {
        const subjectId = javaNameUuidFromString("kpss-os:curriculum:v1:subject:turkce");
        await dbs.spring`
          INSERT INTO exam_catalog.exam_version_section (exam_version_id, curriculum_subject_id, question_count, category_group, sort_order)
          VALUES (${KPSS_V1_EXAM_VERSION_ID}::uuid, ${subjectId}::uuid, 30, 'genel_yetenek', 1)
          ON CONFLICT DO NOTHING
        `;
      }
      await dbs.spring`
        INSERT INTO exam_catalog.exam_scoring_policy (id, exam_version_id, rule_kind, wrong_answers_per_deduction, net_scale, policy_hash, provenance)
        VALUES (${policy.policyId}::uuid, ${KPSS_V1_EXAM_VERSION_ID}::uuid, 'NET_WRONG_PENALTY', 4, 2, ${policy.policyHash}, ${policy.provenance})
        ON CONFLICT (exam_version_id) DO NOTHING
      `;

      for (const q of questions) {
        await dbs.spring`
          INSERT INTO assessment.pinned_question (question_version_id, question_id, publish_sequence, content_hash, subject, snapshot, pinned_at)
          VALUES (${q.questionVersionId}::uuid, ${q.questionId}::uuid, 1, ${q.contentHash}, ${q.subject}, ${dbs.spring.json(q.snapshot as never)}::jsonb, ${nowIso}::timestamptz)
          ON CONFLICT (question_version_id) DO NOTHING
        `;
        await dbs.spring`
          INSERT INTO assessment.grading_key (question_version_id, content_hash, correct_option_id, pinned_at)
          VALUES (${q.questionVersionId}::uuid, ${q.contentHash}, ${q.correctOptionId}::uuid, ${nowIso}::timestamptz)
          ON CONFLICT (question_version_id) DO NOTHING
        `;
      }

      await dbs.spring`
        INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)
        VALUES (${prepId}::uuid, ${learner.userId}::uuid, ${KPSS_V1_EXAM_VERSION_ID}::uuid, ${KPSS_V1_CURRICULUM_VERSION_ID}::uuid, 'migration_baseline', ${nowIso}::timestamptz, ${nowIso}::timestamptz, 'kpss-single-user-v1')
        ON CONFLICT (id) DO NOTHING
      `;
      await dbs.spring`
        INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, origin, migrated_from, migrated_at)
        VALUES (${learner.userId}::uuid, ${prepId}::uuid, 'migration_baseline', 'kpss-single-user-v1', ${nowIso}::timestamptz)
        ON CONFLICT (user_id) DO NOTHING
      `;

      const assertNoKeyLeak = (rawText: string, body: unknown, ctx: string) => {
        expect(findForbiddenLearnerKeys(body), `forbidden learner keys in ${ctx}`).toEqual([]);
        expect(rawText.includes("correct_option_id"), `correct_option_id leaked in ${ctx}`).toBe(false);
        expect(rawText.includes("correctOptionId"), `correctOptionId leaked in ${ctx}`).toBe(false);
      };

      // 1. Auth fence: missing JWT -> 401
      const noJwt = await callSpringAsCore(topology.apiUrls.spring, "POST", "/v1/internal/assessment/attempts", {
        body: { questionVersionIds: questions.map((q) => q.questionVersionId) },
      });
      expect(noJwt.status).toBe(401);

      // 2. Start attempt (CJ-ASSESS-START)
      const startStartedAt = Date.now();
      const startRes = await callSpringAsCore<AssessmentLearnerAttemptView>(
        topology.apiUrls.spring,
        "POST",
        "/v1/internal/assessment/attempts",
        {
          bearerJwt: learner.accessToken,
          body: { questionVersionIds: questions.map((q) => q.questionVersionId) },
        },
      );
      expect(startRes.status, `POST /attempts failed: ${startRes.text}`).toBe(201);
      assertNoKeyLeak(startRes.text, startRes.json, "POST /attempts");
      expect(isLearnerAttemptView(startRes.json)).toBe(true);
      expect(hasLearnerAttemptViewIntegrity(startRes.json)).toBe(true);
      expect(startRes.json.status).toBe("STARTED");
      const attemptId = startRes.json.attemptId;
      const startDurationMs = Date.now() - startStartedAt;

      // 3. Record answers: q0 = correct, q1 = wrong, q2 = blank
      const ans1 = await callSpringAsCore<AssessmentLearnerAttemptView>(
        topology.apiUrls.spring,
        "PUT",
        `/v1/internal/assessment/attempts/${attemptId}/answers/${questions[0]!.questionVersionId}`,
        {
          bearerJwt: learner.accessToken,
          body: { selectedOptionId: questions[0]!.correctOptionId },
        },
      );
      expect(ans1.status, ans1.text).toBe(200);
      assertNoKeyLeak(ans1.text, ans1.json, "PUT /answers[0]");
      expect(isLearnerAttemptView(ans1.json)).toBe(true);

      const ans2 = await callSpringAsCore<AssessmentLearnerAttemptView>(
        topology.apiUrls.spring,
        "PUT",
        `/v1/internal/assessment/attempts/${attemptId}/answers/${questions[1]!.questionVersionId}`,
        {
          bearerJwt: learner.accessToken,
          body: { selectedOptionId: questions[1]!.wrongOptionId },
        },
      );
      expect(ans2.status, ans2.text).toBe(200);
      assertNoKeyLeak(ans2.text, ans2.json, "PUT /answers[1]");

      const getRes = await callSpringAsCore<AssessmentLearnerAttemptView>(
        topology.apiUrls.spring,
        "GET",
        `/v1/internal/assessment/attempts/${attemptId}`,
        { bearerJwt: learner.accessToken },
      );
      expect(getRes.status).toBe(200);
      assertNoKeyLeak(getRes.text, getRes.json, "GET /attempts/{id}");
      expect(getRes.json.responses).toHaveLength(2);

      // 4. Submit + duplicate submit idempotency (CJ-ASSESS-SUBMIT, §O36 4-inv) & deterministic grading (CJ-ASSESS-GRADING)
      const submitStartedAt = Date.now();
      const submit1 = await callSpringAsCore<AssessmentLearnerResultView>(
        topology.apiUrls.spring,
        "POST",
        `/v1/internal/assessment/attempts/${attemptId}/submit`,
        { bearerJwt: learner.accessToken },
      );
      expect(submit1.status, submit1.text).toBe(200);
      assertNoKeyLeak(submit1.text, submit1.json, "POST /submit (1)");
      expect(isLearnerResultView(submit1.json)).toBe(true);
      expect(hasLearnerResultViewIntegrity(submit1.json)).toBe(true);

      const submit2 = await callSpringAsCore<AssessmentLearnerResultView>(
        topology.apiUrls.spring,
        "POST",
        `/v1/internal/assessment/attempts/${attemptId}/submit`,
        { bearerJwt: learner.accessToken },
      );
      expect(submit2.status, submit2.text).toBe(200);
      assertNoKeyLeak(submit2.text, submit2.json, "POST /submit (2)");
      expect(submit2.json).toEqual(submit1.json);

      // Verify exact KPSS penalty rule grading: 1 right, 1 wrong, 1 blank -> net = 1 - 1/4 = 0.75
      expect(submit1.json.sections).toEqual([
        {
          subject: "turkce",
          rightCount: 1,
          wrongCount: 1,
          blankCount: 1,
          net: 0.75,
        },
      ]);

      // Verify exactly 1 durable assessment_result and 1 platform_outbox row
      const resultCount = await scalarCount(
        dbs.spring`SELECT count(*)::int AS n FROM assessment.assessment_result WHERE attempt_id = ${attemptId}::uuid`,
      );
      const outboxCount = await scalarCount(
        dbs.spring`SELECT count(*)::int AS n FROM assessment.platform_outbox WHERE aggregate_id = ${attemptId}`,
      );
      expect(resultCount).toBe(1);
      expect(outboxCount).toBe(1);
      const submitDurationMs = Date.now() - submitStartedAt;

      // 5. Verify GET /v1/internal/assessment/results
      const resultsRes = await callSpringAsCore<{ results: AssessmentHistoricalResultView[] }>(
        topology.apiUrls.spring,
        "GET",
        "/v1/internal/assessment/results",
        { bearerJwt: learner.accessToken },
      );
      expect(resultsRes.status, resultsRes.text).toBe(200);
      assertNoKeyLeak(resultsRes.text, resultsRes.json, "GET /results");
      expect(Array.isArray(resultsRes.json.results)).toBe(true);
      expect(resultsRes.json.results.length).toBe(1);
      expect(isHistoricalResultView(resultsRes.json.results[0])).toBe(true);
      expect(hasHistoricalResultViewIntegrity(resultsRes.json.results[0]!)).toBe(true);

      const recordedAt = new Date().toISOString();
      recordJourneyProbeResult({
        journeyId: "CJ-ASSESS-START",
        canonicalM38Name: "start Assessment",
        status: "CURRENTLY_RUNNABLE",
        verificationMode: "api_integration",
        outcome: "PASS",
        durationMs: startDurationMs,
        recordedAt,
        metrics: { attemptId, questionCount: 3 },
      });
      recordJourneyProbeResult({
        journeyId: "CJ-ASSESS-SUBMIT",
        canonicalM38Name: "submit Assessment",
        status: "CURRENTLY_RUNNABLE",
        verificationMode: "api_integration",
        outcome: "PASS",
        durationMs: submitDurationMs,
        recordedAt,
        metrics: { attemptId, durableResultCount: resultCount, outboxCount, duplicateSubmitIdempotent: true },
      });
      recordJourneyProbeResult({
        journeyId: "CJ-ASSESS-GRADING",
        canonicalM38Name: "grading",
        status: "CURRENTLY_RUNNABLE",
        verificationMode: "api_integration",
        outcome: "PASS",
        durationMs: submitDurationMs,
        recordedAt,
        metrics: { attemptId, net: 0.75, sections: submit1.json.sections },
      });
    } finally {
      await deleteStubLearner(topology, learner.userId);
    }
  });
});
