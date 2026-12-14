/**
 * W9-X — Cross-Runtime Assessment E2E Proof (WAVE9_EXECUTION_BRIEF §4 "W9-X", §5 DEV_READY(9)):
 *
 *   Step 0: Seed Spring active `AccountStanding` + baseline `Preparation` via `BaselineMigrationService`
 *           for all eligible learners, and `pending_deletion` standing (no Preparation) for 1 deliberately
 *           ineligible learner (never direct `INSERT INTO preparation.preparation`).
 *   Step 1: Seed L's dataset (`w9-legacy-seed.v1.json`) through real `exams-api` (`PUT /v1/exams/import` +
 *           `DELETE /v1/exams/:id`, no `POST /v1/exams`) plus 1 eligible trend learner with non-tied `genel_deneme`
 *           history so live `/trend-inputs` parity is non-vacuously tested and CLEAN.
 *   Step 2: Run H backfill (`AssessmentBackfillRunner`) against the real B route (`GET /v1/internal/exams/historical-results-baseline`).
 *   Step 3: Run `run-parity --historical --trend --trend-url` -> CLEAN, `comparedUsers === eligible.length`,
 *           `skippedIneligibleUsers === 1`, `unaccountedUsers === 0`, and match live `/trend-inputs` as Core.
 *   Step 4: QB baseline import -> W6-R outbox relay -> W9-S pinning consumer (487/487 pinned, 0 pin incidents).
 *   Step 5: P routes (`POST /attempts`, `PUT /answers`, `GET /attempts`, `POST /submit`, `GET /results`)
 *           over all grading fixtures (`w9-grading-fixtures.v1.json`), validate `assessment.attempt.completed`
 *           outbox envelopes against W9-C contract, scan all learner responses with `findForbiddenLearnerKeys`
 *           + `correct_option_id` sentinel, verify ineligible learner returns 404 `PREPARATION_NOT_ESTABLISHED`.
 *   Step 7: Verify Assessment pools hold no `USAGE` or `SELECT` on schema `question_bank`.
 *   (Step 6 Question Bank outage + unpinned refusal runs in Java `Wave9AssessmentOutageIT`.)
 *
 * T17 fail-never-skip: missing classpath, driver class, Docker, or required `W9_EXAMS_LIVE_PG_URL` fails hard.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  findForbiddenLearnerKeys,
  hasAssessmentAttemptCompletedAggregateIdentity,
  hasAssessmentAttemptCompletedTallyIntegrity,
  hasHistoricalResultViewIntegrity,
  hasLearnerAttemptViewIntegrity,
  hasLearnerResultViewIntegrity,
  isHistoricalResultView,
  isLearnerAttemptView,
  isLearnerResultView,
  validateAssessmentAttemptCompletedV1Event,
  type AssessmentAttemptCompletedV1Event,
  type AssessmentHistoricalResultView,
  type AssessmentLearnerAttemptView,
  type AssessmentLearnerResultView,
} from "@kpss/contracts";
import { runAssessmentParity } from "../../scripts/assessment/run-parity";
import { AssessmentDriver, assessmentDriverPrerequisites } from "./__tests__/cross-runtime/w9-assessment-driver";
import {
  W9_GRADING_FIXTURES_PATH,
  createW9XExamsScratchDatabase,
  fetchTrendInputsAsCore,
  readLegacySeed,
  seedW9XExamsDataset,
  startW9XExamsHarness,
  type ExamsHarness,
  type ExamsLiveScratchDb,
} from "./__tests__/w9-assessment-e2e/exams-stack";

const W9X_REPORT_SCHEMA = "kpss.w9x-assessment-e2e-report.v1";
const RUN_KEY = "w9x-e2e-baseline-v1";
const PINNING_EXPECTED_COUNT = 487;
const TREND_USER_ID = "9a000000-0000-4000-8000-000000000005";

interface GradingFixtureAttempt {
  key: string;
  description: string;
  questionCount: number;
  items: Array<{ legacyItemId: string; selectedPosition: number | null }>;
  expected: {
    sections: Array<{
      subject: string;
      correct: number;
      wrong: number;
      blank: number;
      net: string;
    }>;
  };
}

interface GradingFixturesFile {
  attempts: GradingFixtureAttempt[];
}

interface ParityReportJson {
  verdict: string;
  checks: { historical: boolean; grading: boolean; trend: boolean };
  sourceUsers: number;
  comparedUsers: number;
  skippedIneligibleUsers: number;
  unaccountedUsers: number;
  driftedUsers: number;
  ambiguousUsers: number;
  globalFindings: unknown[];
  learners: Array<{
    userId: string;
    status: string;
    trendSubjects: Array<{
      subjectId: string;
      lastThreeNetsChronological: string[];
      latestExamId: string;
    }>;
    findings: unknown[];
  }>;
}

describe("W9-X cross-runtime Assessment proof", () => {
  let driver: AssessmentDriver | undefined;
  let examsDb: ExamsLiveScratchDb | undefined;
  let examsHarness: ExamsHarness | undefined;
  let platformJdbcUrl = "";
  let xEvidenceDir = "";
  let ownTempEvidenceDir = false;

  const seed = readLegacySeed();
  // L's u1 (`trend-and-tie`) is kept verbatim in exams-api as the 1 deliberately ineligible learner (`pending_deletion`).
  // Eligible learners present in exams_stream: L's u2, L's all-deleted u3, and the non-tied trend learner.
  const ineligibleLearners = [seed.users[0]!.userId];
  const eligibleLearners = [seed.users[1]!.userId, seed.users[2]!.userId, TREND_USER_ID];

  const remainingParts = new Set(["step2-backfill", "step3-parity", "step4-pinning", "step5-attempt-routes"]);
  const reportState = {
    backfill: { usersSeen: 0, imported: 0, skippedIneligible: 0, skippedNotEstablished: 0 },
    pinning: { expectedCount: PINNING_EXPECTED_COUNT, pinnedCount: 0 },
    attemptRoutes: {
      gradingFixturesChecked: 0,
      gradingFixturesMatched: 0,
      outboxValidated: 0,
      keyLeakScanFindings: 0,
      ineligibleStartStatus: 0,
    },
    trendParity: { matchedUsers: 0, mismatches: 0 },
    qbIsolationDenied: false,
  };

  beforeAll(async () => {
    const prereqs = assessmentDriverPrerequisites();
    if ("missing" in prereqs) {
      throw new Error(`[w9-assessment-e2e] Prerequisites missing (T17 fail-never-skip): ${prereqs.missing}`);
    }

    const configuredDir = process.env.W9_X_EVIDENCE_DIR?.trim();
    if (configuredDir) {
      xEvidenceDir = configuredDir;
      fs.mkdirSync(xEvidenceDir, { recursive: true });
    } else {
      xEvidenceDir = fs.mkdtempSync(path.join(os.tmpdir(), "w9x-evidence-"));
      ownTempEvidenceDir = true;
    }

    driver = await AssessmentDriver.start(prereqs);
    examsDb = await createW9XExamsScratchDatabase(driver.ready.adminUrl);

    const allTokenUsers = [...seed.users.map((u) => u.userId), TREND_USER_ID];
    examsHarness = await startW9XExamsHarness({
      sql: examsDb.sql,
      userIds: allTokenUsers,
      baselineCredential: driver.ready.baselineCredential,
      coreCredential: driver.ready.coreCredential,
    });

    const provisioned = await driver.send({
      cmd: "provision",
      eligible: eligibleLearners,
      ineligible: ineligibleLearners,
    });
    platformJdbcUrl = String(provisioned.platformJdbcUrl);

    await seedW9XExamsDataset(examsHarness, TREND_USER_ID);
  }, 300_000);

  afterAll(async () => {
    if (xEvidenceDir) {
      const report = {
        schema: W9X_REPORT_SCHEMA,
        learners: { eligible: eligibleLearners, ineligible: ineligibleLearners },
        backfill: reportState.backfill,
        pinning: reportState.pinning,
        attemptRoutes: reportState.attemptRoutes,
        trendParity: reportState.trendParity,
        qbIsolationDenied: reportState.qbIsolationDenied,
        parityRuns: { "live-clean": "w9x/r-live-clean.json" },
        skippedParts: [...remainingParts],
      };
      fs.writeFileSync(path.join(xEvidenceDir, "x-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf-8");
    }

    await examsHarness?.close().catch(() => undefined);
    await examsDb?.drop().catch(() => undefined);
    await driver?.stop().catch(() => undefined);

    if (ownTempEvidenceDir && xEvidenceDir) {
      fs.rmSync(xEvidenceDir, { recursive: true, force: true });
    }
  }, 180_000);

  it("backfills historical results from real exams-api and verifies clean historical + live trend parity", async () => {
    expect(driver).toBeDefined();
    expect(examsHarness).toBeDefined();

    // ---- Step 2: Historical backfill against real exams-api B route ----
    const startRes = await driver!.send({
      cmd: "startApp",
      baselineUrl: examsHarness!.base,
      runKey: RUN_KEY,
      pageSize: 2,
    });
    const summary = startRes.backfillSummary as
      | {
          usersSeen: number;
          imported: number;
          skippedIneligible: number;
          skippedNotEstablished: number;
        }
      | undefined;
    expect(summary).toBeDefined();
    reportState.backfill = {
      usersSeen: summary!.usersSeen,
      imported: summary!.imported,
      skippedIneligible: summary!.skippedIneligible,
      skippedNotEstablished: summary!.skippedNotEstablished,
    };

    expect(summary!.usersSeen).toBe(eligibleLearners.length + ineligibleLearners.length);
    expect(summary!.imported).toBe(eligibleLearners.length);
    expect(summary!.skippedIneligible).toBe(ineligibleLearners.length);
    expect(summary!.skippedNotEstablished).toBe(0);
    remainingParts.delete("step2-backfill");

    await driver!.send({ cmd: "stopApp" });

    // ---- Step 3: run-parity --historical --trend against live /trend-inputs ----
    const parityOutPath = path.join(xEvidenceDir, "r-live-clean.json");
    const parityRun = await runAssessmentParity(
      [
        "--historical",
        "--trend",
        "--baseline-url",
        examsHarness!.base,
        "--trend-url",
        examsHarness!.base,
        "--backfill-jdbc-url",
        platformJdbcUrl,
        "--backfill-user",
        driver!.ready.backfillRole,
        "--run-key",
        RUN_KEY,
        "--page-size",
        "2",
        "--out",
        parityOutPath,
      ],
      {
        ...process.env,
        KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL: driver!.ready.baselineCredential,
        KPSS_ASSESSMENT_PARITY_BACKFILL_PASSWORD: driver!.ready.rolePassword,
        KPSS_CORE_TO_EXAMS_CREDENTIAL: driver!.ready.coreCredential,
      },
    );

    expect(parityRun.code, `run-parity failed (${parityRun.stderr})`).toBe(0);
    const parityReport = JSON.parse(fs.readFileSync(parityOutPath, "utf-8")) as ParityReportJson;
    expect(parityReport.verdict).toBe("CLEAN");
    expect(parityReport.checks.historical).toBe(true);
    expect(parityReport.checks.trend).toBe(true);
    expect(parityReport.comparedUsers).toBe(eligibleLearners.length);
    expect(parityReport.skippedIneligibleUsers).toBe(ineligibleLearners.length);
    expect(parityReport.unaccountedUsers).toBe(0);
    expect(parityReport.driftedUsers).toBe(0);
    expect(parityReport.ambiguousUsers).toBe(0);
    expect(parityReport.globalFindings).toEqual([]);

    // Independently query live GET /v1/internal/exams/trend-inputs as Core and verify against Spring parity output.
    let matchedUsers = 0;
    let mismatches = 0;
    for (const userId of eligibleLearners) {
      const live = await fetchTrendInputsAsCore(examsHarness!, userId);
      const learnerRow = parityReport.learners.find((l) => l.userId === userId);
      expect(learnerRow?.status).toBe("CLEAN");

      if (userId === TREND_USER_ID) {
        expect(live.subjects.length).toBeGreaterThanOrEqual(5);
      }

      const liveBySubject = new Map(live.subjects.map((s) => [s.subjectId, s]));
      const springBySubject = new Map((learnerRow?.trendSubjects ?? []).map((s) => [s.subjectId, s]));
      if (liveBySubject.size !== springBySubject.size) {
        mismatches += 1;
        continue;
      }
      let userOk = true;
      for (const [subjectId, liveSubject] of liveBySubject) {
        const springSubject = springBySubject.get(subjectId);
        if (!springSubject || liveSubject.latestExamId !== springSubject.latestExamId) {
          userOk = false;
          break;
        }
        if (liveSubject.lastThreeNetsChronological.length !== springSubject.lastThreeNetsChronological.length) {
          userOk = false;
          break;
        }
        for (let i = 0; i < liveSubject.lastThreeNetsChronological.length; i++) {
          const a = liveSubject.lastThreeNetsChronological[i]!.toFixed(2);
          const b = Number(springSubject.lastThreeNetsChronological[i]!).toFixed(2);
          if (a !== b) {
            userOk = false;
            break;
          }
        }
      }
      if (userOk) matchedUsers += 1;
      else mismatches += 1;
    }

    reportState.trendParity = { matchedUsers, mismatches };
    expect(mismatches).toBe(0);
    expect(matchedUsers).toBe(eligibleLearners.length);
    remainingParts.delete("step3-parity");
  }, 300_000);

  it("pins 487 QB versions via relay, serves & grades all fixtures via P routes, emits valid outbox, enforces 404 & QB isolation", async () => {
    expect(driver).toBeDefined();

    // ---- Step 4: QB baseline import -> W6-R relay -> W9-S pinning + P HTTP routes ----
    await driver!.send({
      cmd: "startApp",
      qbImport: true,
      relay: true,
      pinning: true,
      attemptRoutes: true,
      resultsRoute: true,
      http: true,
    });

    const pinningStatus = await driver!.send({
      cmd: "waitForPinning",
      expectedCount: PINNING_EXPECTED_COUNT,
      timeoutMs: 90_000,
    });
    const pinnedCount = Number(pinningStatus.pinnedCount ?? 0);
    reportState.pinning = { expectedCount: PINNING_EXPECTED_COUNT, pinnedCount };
    expect(pinnedCount).toBe(PINNING_EXPECTED_COUNT);
    expect(Number(pinningStatus.gradingKeyCount)).toBe(PINNING_EXPECTED_COUNT);
    expect(Number(pinningStatus.pinIncidents)).toBe(0);
    remainingParts.delete("step4-pinning");

    // ---- Step 5: P routes over every grading fixture + key leak scan + outbox + ineligible 404 ----
    const fixtures = JSON.parse(fs.readFileSync(W9_GRADING_FIXTURES_PATH, "utf-8")) as GradingFixturesFile;
    expect(fixtures.attempts.length).toBeGreaterThanOrEqual(20);

    const legacyItemIds = [...new Set(fixtures.attempts.flatMap((a) => a.items.map((item) => item.legacyItemId)))];
    const lookupRes = await driver!.send({ cmd: "lookupLegacyVersions", legacyItemIds });
    const byLegacyId = lookupRes.byLegacyId as Record<string, string>;
    for (const id of legacyItemIds) {
      expect(byLegacyId[id], `missing legacy_item_map entry for ${id}`).toBeDefined();
    }

    const eligibleUser = eligibleLearners[0]!; // L's u2
    const ineligibleUser = ineligibleLearners[0]!; // L's u1 (pending_deletion, no baseline Preparation)
    const eligibleToken = String((await driver!.send({ cmd: "token", userId: eligibleUser })).token);
    const ineligibleToken = String((await driver!.send({ cmd: "token", userId: ineligibleUser })).token);

    const callPlatform = async (method: string, routePath: string, jwt: string, body?: unknown) => {
      const headers: Record<string, string> = {
        "x-service-caller": "core",
        "x-service-auth": driver!.ready.coreCredential,
        authorization: `Bearer ${jwt}`,
      };
      if (body !== undefined) {
        headers["content-type"] = "application/json";
      }
      const res = await fetch(`${driver!.ready.springBaseUrl}${routePath}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, text, body: text ? (JSON.parse(text) as unknown) : undefined };
    };

    const scanLearnerResponse = (rawText: string, parsed: unknown, context: string) => {
      const forbidden = findForbiddenLearnerKeys(parsed);
      const hasSentinel = rawText.includes("correct_option_id");
      reportState.attemptRoutes.keyLeakScanFindings += forbidden.length + (hasSentinel ? 1 : 0);
      expect(forbidden, `forbidden learner keys in ${context}`).toEqual([]);
      expect(hasSentinel, `correct_option_id sentinel in ${context}`).toBe(false);
    };

    const completedAttempts: Array<{ attemptId: string; fixture: GradingFixtureAttempt }> = [];

    for (const fixture of fixtures.attempts) {
      const questionVersionIds = fixture.items.map((item) => byLegacyId[item.legacyItemId]!);
      const startRes = await callPlatform("POST", "/v1/internal/assessment/attempts", eligibleToken, {
        questionVersionIds,
      });
      expect([200, 201], `start attempt failed for ${fixture.key}: ${startRes.text}`).toContain(startRes.status);
      scanLearnerResponse(startRes.text, startRes.body, `POST /attempts (${fixture.key})`);
      expect(isLearnerAttemptView(startRes.body)).toBe(true);
      const startedView = startRes.body as AssessmentLearnerAttemptView;
      expect(hasLearnerAttemptViewIntegrity(startedView)).toBe(true);

      const snapshotByQvId = new Map(startedView.questions.map((q) => [q.snapshot.questionVersionId, q.snapshot]));
      for (const item of fixture.items) {
        if (item.selectedPosition === null) continue;
        const qvId = byLegacyId[item.legacyItemId]!;
        const snapshot = snapshotByQvId.get(qvId);
        expect(snapshot, `missing snapshot for ${item.legacyItemId}`).toBeDefined();
        const option = snapshot!.options[item.selectedPosition];
        expect(option, `missing option at pos ${item.selectedPosition} for ${item.legacyItemId}`).toBeDefined();

        const putRes = await callPlatform(
          "PUT",
          `/v1/internal/assessment/attempts/${startedView.attemptId}/answers/${qvId}`,
          eligibleToken,
          { selectedOptionId: option!.id },
        );
        expect(putRes.status, `recordAnswer failed for ${fixture.key}: ${putRes.text}`).toBe(200);
        scanLearnerResponse(putRes.text, putRes.body, `PUT /answers (${fixture.key})`);
        expect(isLearnerAttemptView(putRes.body)).toBe(true);
        expect(hasLearnerAttemptViewIntegrity(putRes.body as AssessmentLearnerAttemptView)).toBe(true);
      }

      const getAttemptRes = await callPlatform(
        "GET",
        `/v1/internal/assessment/attempts/${startedView.attemptId}`,
        eligibleToken,
      );
      expect(getAttemptRes.status).toBe(200);
      scanLearnerResponse(getAttemptRes.text, getAttemptRes.body, `GET /attempts/${startedView.attemptId}`);
      expect(isLearnerAttemptView(getAttemptRes.body)).toBe(true);
      expect(hasLearnerAttemptViewIntegrity(getAttemptRes.body as AssessmentLearnerAttemptView)).toBe(true);

      const submitRes = await callPlatform(
        "POST",
        `/v1/internal/assessment/attempts/${startedView.attemptId}/submit`,
        eligibleToken,
      );
      expect(submitRes.status, `submit failed for ${fixture.key}: ${submitRes.text}`).toBe(200);
      scanLearnerResponse(submitRes.text, submitRes.body, `POST /submit (${fixture.key})`);
      expect(isLearnerResultView(submitRes.body)).toBe(true);
      const resultView = submitRes.body as AssessmentLearnerResultView;
      expect(hasLearnerResultViewIntegrity(resultView)).toBe(true);

      expect(resultView.sections.length).toBe(fixture.expected.sections.length);
      for (let i = 0; i < fixture.expected.sections.length; i++) {
        const exp = fixture.expected.sections[i]!;
        const act = resultView.sections[i]!;
        expect(act.subject).toBe(exp.subject);
        expect(act.rightCount).toBe(exp.correct);
        expect(act.wrongCount).toBe(exp.wrong);
        expect(act.blankCount).toBe(exp.blank);
        expect(act.net.toFixed(2)).toBe(exp.net);
      }

      reportState.attemptRoutes.gradingFixturesChecked += 1;
      reportState.attemptRoutes.gradingFixturesMatched += 1;
      completedAttempts.push({ attemptId: startedView.attemptId, fixture });
    }

    // Verify GET /v1/internal/assessment/results includes both baseline and newly graded Spring attempts.
    const resultsRes = await callPlatform("GET", "/v1/internal/assessment/results", eligibleToken);
    expect(resultsRes.status, `GET /results failed: ${resultsRes.text}`).toBe(200);
    scanLearnerResponse(resultsRes.text, resultsRes.body, "GET /results");
    const resultItems = Array.isArray(resultsRes.body)
      ? resultsRes.body
      : (resultsRes.body as { results?: unknown[] } | undefined)?.results;
    expect(Array.isArray(resultItems)).toBe(true);
    const typedResults = resultItems as AssessmentHistoricalResultView[];
    expect(typedResults.some((r) => r.origin === "MIGRATION_BASELINE")).toBe(true);
    expect(typedResults.filter((r) => r.origin === "SPRING_ATTEMPT").length).toBe(fixtures.attempts.length);
    for (const item of typedResults) {
      expect(isHistoricalResultView(item)).toBe(true);
      expect(hasHistoricalResultViewIntegrity(item)).toBe(true);
    }

    // Ineligible learner start must return 404 PREPARATION_NOT_ESTABLISHED.
    const sampleQvId = byLegacyId[fixtures.attempts[0]!.items[0]!.legacyItemId]!;
    const ineligibleStart = await callPlatform("POST", "/v1/internal/assessment/attempts", ineligibleToken, {
      questionVersionIds: [sampleQvId],
    });
    reportState.attemptRoutes.ineligibleStartStatus = ineligibleStart.status;
    expect(ineligibleStart.status).toBe(404);
    expect((ineligibleStart.body as { code?: string } | undefined)?.code).toBe("PREPARATION_NOT_ESTABLISHED");

    // Inspect assessment.platform_outbox envelopes + live Assessment pool Question Bank schema isolation.
    const inspected = await driver!.send({
      cmd: "inspectOutboxAndIsolation",
      attemptIds: completedAttempts.map((a) => a.attemptId),
    });
    const outboxRows = inspected.events as Array<{
      eventId: string;
      eventType: string;
      contractVersion: string;
      aggregateType: string;
      aggregateId: string;
      envelope: unknown;
      envelopeBytes: number;
    }>;
    expect(outboxRows.length).toBe(completedAttempts.length);

    const byAttemptId = new Map(completedAttempts.map((c) => [c.attemptId, c.fixture]));
    for (const row of outboxRows) {
      expect(row.envelopeBytes).toBeLessThanOrEqual(16_384);
      // OutboxStore persists optional non-nullable keys as explicit JSON null; PostgresEventBackbone omits them on wire relay.
      const wireEnvelope: Record<string, unknown> = { ...(row.envelope as Record<string, unknown>) };
      for (const k of ["aggregateVersion", "traceparent", "tracestate"] as const) {
        if (wireEnvelope[k] === null) delete wireEnvelope[k];
      }
      expect(validateAssessmentAttemptCompletedV1Event(wireEnvelope)).toBe(true);
      const event = wireEnvelope as unknown as AssessmentAttemptCompletedV1Event;
      expect(hasAssessmentAttemptCompletedAggregateIdentity(event)).toBe(true);
      expect(hasAssessmentAttemptCompletedTallyIntegrity(event.payload)).toBe(true);
      expect(event.payload.userId).toBe(eligibleUser);

      const expectedFixture = byAttemptId.get(event.payload.attemptId);
      expect(expectedFixture).toBeDefined();
      expect(event.payload.sections.length).toBe(expectedFixture!.expected.sections.length);
      for (let i = 0; i < expectedFixture!.expected.sections.length; i++) {
        const exp = expectedFixture!.expected.sections[i]!;
        const act = event.payload.sections[i]!;
        expect(act.subject).toBe(exp.subject);
        expect(act.correct).toBe(exp.correct);
        expect(act.wrong).toBe(exp.wrong);
        expect(act.blank).toBe(exp.blank);
        expect(act.net.toFixed(2)).toBe(exp.net);
      }
      reportState.attemptRoutes.outboxValidated += 1;
    }

    reportState.qbIsolationDenied = Boolean(inspected.qbIsolationDenied);
    expect(reportState.qbIsolationDenied).toBe(true);

    remainingParts.delete("step5-attempt-routes");
  }, 420_000);
});
