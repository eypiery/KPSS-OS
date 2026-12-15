import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEV_READY_EXIT_IDS,
  DEV_READY_EXIT_SPECS,
  EXIT_FAILED,
  EXIT_OK,
  FinalCollectEvidenceRefusedError,
  FP_J3_SPEC_FILES,
  M37_CANONICAL_LAYERS,
  M44_CANONICAL_ITEMS,
  O36_CANONICAL_ROWS,
  buildFinalEvidenceIndex,
  computeRerunPlan,
  porcelainOutsideDocs,
  renderEvidenceIndexMarkdown,
  resolveApiIntegrationJourneyEvidence,
  sha256Hex,
  verifyEvidenceIndex,
  verifyJ3SpecCoverage,
} from "../../../../scripts/final/collect-evidence";
import { evaluateVerdictGate } from "../../../../scripts/final/index";
import {
  CRITICAL_JOURNEYS,
  getRunnableJourneys,
} from "../../migration/e2e/journey-registry";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const COMMIT_A = "aaaa1111bbbb2222cccc3333dddd4444eeee5555";
const COMMIT_B = "ffff66660000777711118888222299993333aaaa";

function makePassingVitestJson(testName = "synthetic pass"): string {
  return JSON.stringify({
    numTotalTests: 1,
    numPassedTests: 1,
    numFailedTests: 0,
    numPendingTests: 0,
    numTodoTests: 0,
    numFailedTestSuites: 0,
    success: true,
    testResults: [
      {
        name: "synthetic.test.ts",
        status: "passed",
        assertionResults: [{ title: testName, status: "passed" }],
      },
    ],
  });
}

function makeSkippedVitestJson(): string {
  return JSON.stringify({
    numTotalTests: 1,
    numPassedTests: 0,
    numFailedTests: 0,
    numPendingTests: 1,
    numTodoTests: 0,
    numFailedTestSuites: 0,
    success: true,
    testResults: [
      {
        name: "synthetic.test.ts",
        status: "passed",
        assertionResults: [{ title: "skipped test", status: "pending" }],
      },
    ],
  });
}

function makeFrozenRealAuthPlaywrightJson(journeyIds: readonly string[]): string {
  return JSON.stringify({
    suites: [
      {
        title: "frozen-real-auth",
        specs: journeyIds.map((id) => ({
          title: `[${id}] real auth journey`,
          ok: true,
          tests: [
            {
              status: "expected",
              annotations: [{ type: "authEnvironment", description: "REAL_SUPABASE_TEST" }],
              results: [{ status: "passed" }],
            },
          ],
        })),
      },
    ],
  });
}

function makeStubJ3PlaywrightJson(journeyIds: readonly string[]): string {
  const blocked = new Set(["CJ-AUTH-LOGIN", "CJ-ACCOUNT-DELETION"]);
  return JSON.stringify({
    suites: [
      {
        title: "fp-j3-stub",
        specs: journeyIds.map((id) => {
          const isBlocked = blocked.has(id);
          return {
            title: `[${id}] (mirrors e2e/spec.ts: "test")`,
            ok: true,
            tests: [
              {
                status: isBlocked ? "skipped" : "expected",
                annotations: [
                  { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
                  { type: "stubDisposition", description: isBlocked ? "BLOCKED" : "PARTIAL_LOCAL" },
                ],
                results: [{ status: isBlocked ? "skipped" : "passed" }],
              },
            ],
          };
        }),
      },
    ],
  });
}

function buildSyntheticFiles(options?: {
  omitPaths?: string[];
  skippedPath?: string;
}): Record<string, string | Uint8Array> {
  const files: Record<string, string | Uint8Array> = {};
  const vitestOk = makePassingVitestJson();
  const reportOk = JSON.stringify({ ok: true, label: "INDICATIVE_LOCAL" });

  const allReportPaths = new Set<string>();
  for (const l of M37_CANONICAL_LAYERS) {
    if (l.defaultReportPath) allReportPaths.add(l.defaultReportPath);
  }
  for (const o of O36_CANONICAL_ROWS) {
    if (o.defaultReportPath) allReportPaths.add(o.defaultReportPath);
  }
  for (const e of DEV_READY_EXIT_SPECS) {
    if (e.defaultReportPath) allReportPaths.add(e.defaultReportPath);
  }

  for (const p of allReportPaths) {
    if (p.endsWith("vitest-full.json") || p.includes("fp-x-") || p.includes("fp-sec-") || p.includes("env-manifest") || p.includes("collect-evidence")) {
      files[p] = vitestOk;
    } else {
      files[p] = reportOk;
    }
  }

  const runnable = getRunnableJourneys();
  const browserRunnableIds = runnable
    .filter((j) => j.verificationMode === "e2e_browser")
    .map((j) => j.id);
  const apiRunnable = runnable.filter((j) => j.verificationMode === "api_integration");

  files["playwright-report/results.json"] = makeFrozenRealAuthPlaywrightJson(browserRunnableIds);
  files["playwright-report/final/results.json"] = makeStubJ3PlaywrightJson(browserRunnableIds);
  if (apiRunnable.length > 0) {
    files["test-results/final/journeys-j.json"] = JSON.stringify({
      schemaVersion: "kpss.final.journeys-j.v1",
      updatedAt: "2026-12-08T00:00:00.000Z",
      journeys: Object.fromEntries(
        apiRunnable.map((j) => [
          j.id,
          {
            journeyId: j.id,
            canonicalM38Name: j.canonicalM38Name,
            status: "CURRENTLY_RUNNABLE",
            verificationMode: "api_integration",
            outcome: "PASS",
            durationMs: 120,
            recordedAt: "2026-12-08T00:00:00.000Z",
          },
        ]),
      ),
    });
  }
  files["playwright-report/final/screens/w1440/home.png"] = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
  files[".final-stack/logs/core-next.log"] = "core-next ready\n";

  if (options?.skippedPath) {
    files[options.skippedPath] = makeSkippedVitestJson();
  }
  for (const omit of options?.omitPaths ?? []) {
    delete files[omit];
  }
  return files;
}

describe("FP-EV: Final Phase evidence collector and verifier", () => {
  it("achieves DEV_READY(F) = PASS_LOCAL with full set equality when OA-1 is satisfied and all reports/sha256 match", () => {
    const filesByPath = buildSyntheticFiles();
    const index = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: ["?? docs/architecture/FINAL_PHASE_EVIDENCE_INDEX.md"],
      porcelainAtEnd: [" M docs/architecture/FINAL_PHASE_EVIDENCE_INDEX.md"],
      oa1Open: false,
      generatedAt: "2026-12-08T00:00:00.000Z",
      filesByPath,
      screenshotPaths: ["playwright-report/final/screens/w1440/home.png"],
      logPaths: [".final-stack/logs/core-next.log"],
    });

    expect(index.devReadyStatus).toBe("PASS_LOCAL");
    expect(index.m37Matrix).toHaveLength(15);
    expect(index.m44Matrix).toHaveLength(M44_CANONICAL_ITEMS.length);

    const m37Rows = index.rows.filter((r) => r.category === "m37_layer");
    const m38Rows = index.rows.filter((r) => r.category === "m38_journey");
    const o36Rows = index.rows.filter((r) => r.category === "o36_row");
    const exitRows = index.rows.filter((r) => r.category === "exit_item");

    expect(m37Rows.map((r) => r.id)).toEqual(M37_CANONICAL_LAYERS.map((l) => l.id));
    expect(m38Rows.map((r) => r.refId)).toEqual(CRITICAL_JOURNEYS.map((j) => j.id));
    expect(o36Rows.map((r) => r.refId)).toEqual(O36_CANONICAL_ROWS.map((o) => o.id));
    expect(exitRows.map((r) => r.refId)).toEqual([...DEV_READY_EXIT_IDS]);

    // Screenshot and log sha256 indexed accurately
    const screenArt = index.artifacts.find((a) => a.path === "playwright-report/final/screens/w1440/home.png");
    expect(screenArt?.exists).toBe(true);
    expect(screenArt?.sha256).toBe(sha256Hex(filesByPath["playwright-report/final/screens/w1440/home.png"]!));

    const verification = verifyEvidenceIndex(index, {
      filesByPath,
      changedFilesBetweenRowAndFinalHead: () => [],
    });
    expect(verification.errors).toEqual([]);
    expect(verification.ok).toBe(true);

    const md = renderEvidenceIndexMarkdown(index);
    expect(md).toContain(COMMIT_A);
    expect(md).toContain("PASS_LOCAL");
    expect(md).toContain("M37-01");
    expect(md).toContain("CJ-AUTH-LOGIN");
    expect(md).toContain("O36");
    expect(md).toContain("M44-01");
  });

  it("enforces E3 = BLOCKED and DEV_READY(F) = PARTIAL_LOCAL when OA-1 is open under LOCAL_IDENTITY_STUB", () => {
    const filesByPath = buildSyntheticFiles({ omitPaths: ["playwright-report/results.json"] });
    const index = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: [],
      porcelainAtEnd: [],
      oa1Open: true,
      generatedAt: "2026-12-08T00:00:00.000Z",
      filesByPath,
    });

    expect(index.devReadyStatus).toBe("PARTIAL_LOCAL");
    expect(index.devReadySummary).toContain("OA-1");

    const e3 = index.rows.find((r) => r.category === "exit_item" && r.refId === "E3");
    expect(e3?.verdict).toBe("BLOCKED");

    const loginJourney = index.rows.find((r) => r.refId === "CJ-AUTH-LOGIN");
    const deletionJourney = index.rows.find((r) => r.refId === "CJ-ACCOUNT-DELETION");
    const studyJourney = index.rows.find((r) => r.refId === "CJ-LEARN-STUDY-SESSION");

    expect(loginJourney?.authEnvironment).toBe("LOCAL_IDENTITY_STUB");
    expect(loginJourney?.verdict).toBe("BLOCKED");
    expect(deletionJourney?.verdict).toBe("BLOCKED");
    expect(studyJourney?.authEnvironment).toBe("LOCAL_IDENTITY_STUB");
    expect(studyJourney?.verdict).toBe("PARTIAL_LOCAL");

    // No stub-mode row may ever claim PASS_LOCAL
    const stubRows = index.rows.filter((r) => r.authEnvironment === "LOCAL_IDENTITY_STUB");
    expect(stubRows.some((r) => r.verdict === "PASS_LOCAL")).toBe(false);

    const verification = verifyEvidenceIndex(index, {
      filesByPath,
      changedFilesBetweenRowAndFinalHead: () => [],
    });
    expect(verification.errors).toEqual([]);
    expect(verification.ok).toBe(true);

    // Negative check: forging PASS_LOCAL on a LOCAL_IDENTITY_STUB row must fail verification
    const forgedIndex = {
      ...index,
      devReadyStatus: "PASS_LOCAL" as const,
      rows: index.rows.map((r) =>
        r.refId === "CJ-LEARN-STUDY-SESSION" ? { ...r, verdict: "PASS_LOCAL" as const } : r,
      ),
    };
    const forgedResult = verifyEvidenceIndex(forgedIndex, { filesByPath });
    expect(forgedResult.ok).toBe(false);
    expect(forgedResult.errors.some((e) => e.includes("D-FP-1 Rule 3"))).toBe(true);
    expect(forgedResult.errors.some((e) => e.includes("DEV_READY(F) cannot be PASS_LOCAL"))).toBe(true);
  });

  it("maps missing or skipped reports to NOT_EXECUTED and fails verification on sha256 mismatch or stale commits", () => {
    const missingFiles = buildSyntheticFiles({ omitPaths: ["test-results/final/dr-drill.json"] });
    const missingIndex = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: [],
      porcelainAtEnd: [],
      oa1Open: false,
      filesByPath: missingFiles,
    });

    const e5Missing = missingIndex.rows.find((r) => r.refId === "E5");
    expect(e5Missing?.verdict).toBe("NOT_EXECUTED");
    expect(missingIndex.devReadyStatus).toBe("BLOCKED");

    // Skipped Vitest test -> NOT_EXECUTED, never PASS_LOCAL
    const skippedFiles = buildSyntheticFiles({ skippedPath: "test-results/final/fp-x-composed.json" });
    const skippedIndex = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: [],
      porcelainAtEnd: [],
      oa1Open: false,
      filesByPath: skippedFiles,
    });
    const e4Skipped = skippedIndex.rows.find((r) => r.refId === "E4");
    expect(e4Skipped?.verdict).toBe("NOT_EXECUTED");
    expect(skippedIndex.devReadyStatus).not.toBe("PASS_LOCAL");

    // Tampered sha256 & mismatched mirrorHead & stale rowCommit
    const validFiles = buildSyntheticFiles();
    const validIndex = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: [],
      porcelainAtEnd: [],
      oa1Open: false,
      filesByPath: validFiles,
    });

    const tamperedIndex = {
      ...validIndex,
      mirrorHead: COMMIT_B,
      rows: validIndex.rows.map((r) =>
        r.refId === "E5" ? { ...r, sha256: "0".repeat(64) } : r,
      ),
    };
    const tamperedVerification = verifyEvidenceIndex(tamperedIndex, {
      filesByPath: validFiles,
      changedFilesBetweenRowAndFinalHead: () => ["scripts/final/dr-drill.ts"],
    });
    expect(tamperedVerification.ok).toBe(false);
    expect(tamperedVerification.errors.some((e) => e.includes("does not match mirrorHead"))).toBe(true);
    expect(tamperedVerification.errors.some((e) => e.includes("sha256 mismatch"))).toBe(true);
    expect(tamperedVerification.errors.some((e) => e.includes("is stale"))).toBe(true);
  });

  it("refuses porcelain dirty outside docs/** while allowing docs/** changes", () => {
    expect(porcelainOutsideDocs([" M docs/architecture/FINAL_PHASE_EVIDENCE_INDEX.md"])).toEqual([]);
    expect(porcelainOutsideDocs([" M src/app/(app)/page.tsx"])).toEqual([" M src/app/(app)/page.tsx"]);

    const filesByPath = buildSyntheticFiles();
    expect(() =>
      buildFinalEvidenceIndex({
        evidenceCommit: COMMIT_A,
        mirrorHead: COMMIT_A,
        porcelainAtStart: [" M src/app/(app)/page.tsx"],
        porcelainAtEnd: [],
        oa1Open: true,
        filesByPath,
      }),
    ).toThrow(FinalCollectEvidenceRefusedError);
  });

  it("computes minimal re-run rows on FP-QA fix commits and full re-run on shared registry changes", () => {
    const filesByPath = buildSyntheticFiles();
    const baseIndex = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: [],
      porcelainAtEnd: [],
      oa1Open: true,
      filesByPath,
    });

    const presentationFixPlan = computeRerunPlan({
      evidenceCommit: COMMIT_A,
      fixCommit: COMMIT_B,
      changedFiles: ["src/app/(app)/gunluk/gunluk-client.tsx"],
      rows: baseIndex.rows,
    });
    expect(presentationFixPlan.fullRerunRequired).toBe(false);
    expect(presentationFixPlan.rowsToRerun).toContain("E8");
    expect(presentationFixPlan.rowsToRerun).toContain("E9");
    expect(presentationFixPlan.rowsToRerun).not.toContain("E5");
    const updatedE8 = presentationFixPlan.updatedRows.find((r) => r.id === "E8");
    const untouchedE5 = presentationFixPlan.updatedRows.find((r) => r.id === "E5");
    expect(updatedE8?.rowCommit).toBe(COMMIT_B);
    expect(untouchedE5?.rowCommit).toBe(COMMIT_A);

    const registryFixPlan = computeRerunPlan({
      evidenceCommit: COMMIT_A,
      fixCommit: COMMIT_B,
      changedFiles: ["package.json"],
      rows: baseIndex.rows,
    });
    expect(registryFixPlan.fullRerunRequired).toBe(true);
    expect(registryFixPlan.rowsToRerun).toHaveLength(baseIndex.rows.length);
  });

  it("complies with D-FP-17 (no DATABASE_URL identifiers/strings) and verifies all 14 FP-J3 runnable journey specs", () => {
    const collectorSrc = fs.readFileSync(
      path.join(REPO_ROOT, "scripts/final/collect-evidence.ts"),
      "utf8",
    );
    const indexSrc = fs.readFileSync(
      path.join(REPO_ROOT, "scripts/final/index.ts"),
      "utf8",
    );
    expect(collectorSrc).not.toMatch(/DATABASE_URL/);
    expect(collectorSrc).not.toMatch(/x-service-auth|x-user-id|service_role/i);
    expect(indexSrc).not.toMatch(/DATABASE_URL/);
    expect(indexSrc).not.toMatch(/x-service-auth|x-user-id|service_role/i);

    const j3Coverage = verifyJ3SpecCoverage(REPO_ROOT);
    expect(j3Coverage.missingSpecFiles).toEqual([]);
    expect(j3Coverage.missingMarkers).toEqual([]);
    expect(j3Coverage.runnableCount).toBe(14);
    expect(j3Coverage.coveredIds).toHaveLength(14);
    expect(Object.keys(FP_J3_SPEC_FILES)).toHaveLength(14);
    expect(j3Coverage.ok).toBe(true);
  });

  it("parses real Final Phase lane schemas (DR, visual, a11y, perf, vitals/composed fallbacks) and enforces index.ts verdict gate", () => {
    const baseFiles = buildSyntheticFiles({
      omitPaths: ["test-results/final/vitals-w1440.json", "test-results/final/fp-x-composed.json"],
    });
    baseFiles["test-results/final/vitals.json"] = JSON.stringify({
      label: "INDICATIVE_LOCAL",
      sampleCount: 64,
      samples: [{ routeId: "home", viewport: "w1440", lcpMs: 900, inpMs: 25, cls: 0.01 }],
    });
    baseFiles["test-results/final/fp-x-composed-e2e.json"] = JSON.stringify({
      schemaVersion: "kpss.final.fp-x.composed-e2e.v1",
      lagSamples: [],
    });
    baseFiles["test-results/final/a11y-w1440.json"] = JSON.stringify({
      project: "w1440",
      routeCount: 1,
      undeterminedContrastTotal: 3,
      results: [
        {
          headings: { ok: true },
          accessibleNames: { ok: true },
          focus: { ok: true },
          touchTargets: { ok: true },
          reducedMotion: { ok: true },
          contrast: { ok: true },
          axe: { status: "not_run_oa2_open", violationCount: 0 },
        },
      ],
    });
    baseFiles["test-results/final/perf-budget.json"] = JSON.stringify({
      label: "INDICATIVE_LOCAL",
      status: "PARTIAL",
      budgets: [],
      o36Rows: [
        {
          rowId: "2",
          evaluations: [{ budgetId: "o36-2-core-ttfb", status: "INSUFFICIENT_SAMPLE" }],
        },
      ],
    });

    const partialIndex = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: [],
      porcelainAtEnd: [],
      oa1Open: true,
      filesByPath: baseFiles,
    });
    const partialVerify = verifyEvidenceIndex(partialIndex, { filesByPath: baseFiles });
    expect(partialVerify.ok).toBe(true);

    const e9 = partialIndex.rows.find((r) => r.refId === "E9");
    expect(e9?.verdict).toBe("PASS_LOCAL");
    expect(e9?.reason).toContain("UNDETERMINED contrast count=3");

    const o36Row2 = partialIndex.rows.find((r) => r.id === "O36:#2");
    expect(o36Row2?.verdict).toBe("PARTIAL_LOCAL");
    expect(o36Row2?.reason).toContain("INSUFFICIENT_SAMPLE");

    const partialGate = evaluateVerdictGate(partialIndex, partialVerify);
    expect(partialGate.gateVerdict).toBe("PARTIAL");
    expect(partialGate.exitCode).toBe(EXIT_OK);
    expect(evaluateVerdictGate(partialIndex, partialVerify, { requireDevReadyPass: true }).exitCode).toBe(EXIT_FAILED);

    // DR failure + visual horizontal overflow -> BLOCKED
    const failingFiles = {
      ...baseFiles,
      "test-results/final/dr-drill.json": JSON.stringify({
        status: "FAIL",
        totalDatabases: 14,
        passedDatabases: 13,
        failedDatabases: 1,
      }),
      "test-results/final/visual-w1440.json": JSON.stringify({
        project: "w1440",
        routeCount: 1,
        captures: [{ routeId: "home", hasHorizontalOverflow: true }],
      }),
    };
    const failingIndex = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: [],
      porcelainAtEnd: [],
      oa1Open: false,
      filesByPath: failingFiles,
    });
    expect(failingIndex.rows.find((r) => r.refId === "E5")?.verdict).toBe("BLOCKED");
    expect(failingIndex.rows.find((r) => r.refId === "E8")?.verdict).toBe("BLOCKED");

    const failingVerify = verifyEvidenceIndex(failingIndex, { filesByPath: failingFiles });
    const failingGate = evaluateVerdictGate(failingIndex, failingVerify);
    expect(failingGate.gateVerdict).toBe("BLOCKED");
    expect(failingGate.exitCode).toBe(EXIT_FAILED);
  });

  it("routes api_integration journeys via Vitest JSON and journeys-j.json with fail-closed skip/stub rules", () => {
    const assessEntry = "src/test/final/journeys/assess.test.ts";

    // 1. Vitest JSON pass under REAL_SUPABASE_TEST (oa1Open=false) vs LOCAL_IDENTITY_STUB (oa1Open=true)
    const assessVitestPass = JSON.stringify({
      success: true,
      testResults: [
        {
          name: `C:/Projects/KPSS-OS/${assessEntry}`,
          status: "passed",
          assertionResults: [
            { title: "static W9-P contract check", status: "passed" },
            { title: "live stack probe", status: "passed" },
          ],
        },
      ],
    });
    const realAuthRec = resolveApiIntegrationJourneyEvidence({
      journeyId: "CJ-ASSESS-START",
      executableTestEntry: assessEntry,
      filesByPath: { "test-results/final/journeys-assess.json": assessVitestPass },
      oa1Open: false,
    });
    expect(realAuthRec?.outcome).toBe("passed");
    expect(realAuthRec?.authEnvironment).toBe("REAL_SUPABASE_TEST");
    expect(realAuthRec?.reportPath).toBe("test-results/final/journeys-assess.json");

    const stubRec = resolveApiIntegrationJourneyEvidence({
      journeyId: "CJ-ASSESS-START",
      executableTestEntry: assessEntry,
      filesByPath: { "test-results/final/journeys-assess.json": assessVitestPass },
      oa1Open: true,
    });
    expect(stubRec?.outcome).toBe("passed");
    expect(stubRec?.authEnvironment).toBe("LOCAL_IDENTITY_STUB");

    // 2. Unrelated Vitest JSON must not match api_integration journeys
    const unrelatedRec = resolveApiIntegrationJourneyEvidence({
      journeyId: "CJ-ASSESS-START",
      executableTestEntry: assessEntry,
      filesByPath: { "test-results/final/vitest-full.json": makePassingVitestJson() },
      oa1Open: false,
    });
    expect(unrelatedRec).toBeNull();

    // 3. Skipped Vitest assertion overrides a stale PASS in journeys-j.json (worst-outcome wins)
    const assessVitestSkipped = JSON.stringify({
      success: true,
      testResults: [
        {
          name: `/repo/${assessEntry}`,
          status: "passed",
          assertionResults: [
            { title: "static W9-P contract check", status: "passed" },
            { title: "live stack probe", status: "pending" },
          ],
        },
      ],
    });
    const journeysJPass = JSON.stringify({
      schemaVersion: "kpss.final.journeys-j.v1",
      journeys: {
        "CJ-ASSESS-SUBMIT": { outcome: "PASS" },
      },
    });
    const mergedSkipRec = resolveApiIntegrationJourneyEvidence({
      journeyId: "CJ-ASSESS-SUBMIT",
      executableTestEntry: assessEntry,
      filesByPath: {
        "test-results/final/journeys-assess.json": assessVitestSkipped,
        "test-results/final/journeys-j.json": journeysJPass,
      },
      oa1Open: false,
    });
    expect(mergedSkipRec?.outcome).toBe("skipped");
    expect(mergedSkipRec?.skippedCount).toBeGreaterThan(0);

    // 4. journeys-j.json FAIL -> failed
    const journeysJFail = JSON.stringify({
      schemaVersion: "kpss.final.journeys-j.v1",
      journeys: {
        "CJ-ASSESS-GRADING": { outcome: "FAIL" },
      },
    });
    const failedRec = resolveApiIntegrationJourneyEvidence({
      journeyId: "CJ-ASSESS-GRADING",
      executableTestEntry: assessEntry,
      filesByPath: { "test-results/final/journeys-j.json": journeysJFail },
      oa1Open: true,
    });
    expect(failedRec?.outcome).toBe("failed");
    expect(failedRec?.authEnvironment).toBe("LOCAL_IDENTITY_STUB");

    // 5. Post-FP-JR index check: when api_integration journeys exist in registry, omitting journeys-j.json forces NOT_EXECUTED
    const apiRunnable = getRunnableJourneys().filter((j) => j.verificationMode === "api_integration");
    if (apiRunnable.length > 0) {
      const missingApiFiles = buildSyntheticFiles({ omitPaths: ["test-results/final/journeys-j.json"] });
      const missingApiIndex = buildFinalEvidenceIndex({
        evidenceCommit: COMMIT_A,
        mirrorHead: COMMIT_A,
        porcelainAtStart: [],
        porcelainAtEnd: [],
        oa1Open: false,
        filesByPath: missingApiFiles,
      });
      for (const j of apiRunnable) {
        expect(missingApiIndex.rows.find((r) => r.refId === j.id)?.verdict).toBe("NOT_EXECUTED");
      }
      expect(missingApiIndex.rows.find((r) => r.refId === "E3")?.verdict).toBe("NOT_EXECUTED");
      expect(missingApiIndex.devReadyStatus).toBe("BLOCKED");
    }
  });

  it("references existing FP-X test files on disk and preserves fp-jx-cross-runtime.json / fp-x-composed-e2e.json fallbacks", () => {
    const m3708 = M37_CANONICAL_LAYERS.find((l) => l.id === "M37-08");
    const e4 = DEV_READY_EXIT_SPECS.find((e) => e.id === "E4");

    expect(m3708?.defaultCommand).toBe("npx vitest run src/test/final/fp-jx-cross-runtime.test.ts");
    expect(m3708?.inputPaths).toContain("src/test/final/fp-jx-cross-runtime.test.ts");
    expect(m3708?.defaultCommand).not.toContain("failure-injection.test.ts");

    expect(e4?.defaultCommand).toBe(
      "npx vitest run src/test/final/composed-stack-e2e.test.ts src/test/final/fp-jx-cross-runtime.test.ts",
    );
    expect(e4?.inputPaths).toEqual([
      "src/test/final/composed-stack-e2e.test.ts",
      "src/test/final/fp-jx-cross-runtime.test.ts",
    ]);

    expect(fs.existsSync(path.join(REPO_ROOT, "src/test/final/composed-stack-e2e.test.ts"))).toBe(true);
    expect(fs.existsSync(path.join(REPO_ROOT, "src/test/final/fp-jx-cross-runtime.test.ts"))).toBe(true);

    // E2, E7, E8, E9, E12 command targets match package.json scripts and files on disk
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    const e2 = DEV_READY_EXIT_SPECS.find((e) => e.id === "E2");
    const e7 = DEV_READY_EXIT_SPECS.find((e) => e.id === "E7");
    const e8 = DEV_READY_EXIT_SPECS.find((e) => e.id === "E8");
    const e9 = DEV_READY_EXIT_SPECS.find((e) => e.id === "E9");
    const e12 = DEV_READY_EXIT_SPECS.find((e) => e.id === "E12");

    expect(e2?.defaultCommand).toContain("scripts/final/collect-evidence.ts");
    expect(fs.existsSync(path.join(REPO_ROOT, "scripts/final/collect-evidence.ts"))).toBe(true);
    expect(e7?.defaultCommand).toContain("scripts/final/perf-budget.ts");
    expect(fs.existsSync(path.join(REPO_ROOT, "scripts/final/perf-budget.ts"))).toBe(true);
    expect(e8?.defaultCommand).toContain("playwright.final.config.ts");
    expect(e9?.defaultCommand).toContain("playwright.final.config.ts");
    expect(e9?.defaultCommand).toContain("e2e/final/a11y/a11y.spec.ts");
    expect(fs.existsSync(path.join(REPO_ROOT, "playwright.final.config.ts"))).toBe(true);
    expect(fs.existsSync(path.join(REPO_ROOT, "e2e/final/a11y/a11y.spec.ts"))).toBe(true);

    for (const scriptName of ["test", "typecheck", "lint", "contracts:check", "spring:test", "build"]) {
      expect(pkg.scripts[scriptName]).toBeTruthy();
      expect(e12?.defaultCommand).toContain(scriptName);
    }

    // Fallback report compatibility: fp-x-failure-injection.json -> fp-jx-cross-runtime.json
    const fallbackFiles = buildSyntheticFiles({
      omitPaths: ["test-results/final/fp-x-failure-injection.json", "test-results/final/fp-x-composed.json"],
    });
    fallbackFiles["test-results/final/fp-jx-cross-runtime.json"] = JSON.stringify({
      schemaVersion: "kpss.final.fp-jx.cross-runtime.v1",
      ok: true,
      scenarios: [],
    });
    fallbackFiles["test-results/final/fp-x-composed-e2e.json"] = JSON.stringify({
      schemaVersion: "kpss.final.fp-x.composed-e2e.v1",
      lagSamples: [],
    });

    const fallbackIndex = buildFinalEvidenceIndex({
      evidenceCommit: COMMIT_A,
      mirrorHead: COMMIT_A,
      porcelainAtStart: [],
      porcelainAtEnd: [],
      oa1Open: true,
      filesByPath: fallbackFiles,
    });
    const m3708Row = fallbackIndex.rows.find((r) => r.id === "M37-08");
    const e4Row = fallbackIndex.rows.find((r) => r.id === "E4");
    expect(m3708Row?.reportPath).toBe("test-results/final/fp-jx-cross-runtime.json");
    expect(m3708Row?.verdict).toBe("PARTIAL_LOCAL");
    expect(e4Row?.reportPath).toBe("test-results/final/fp-x-composed-e2e.json");
    expect(e4Row?.verdict).toBe("PASS_LOCAL");
  });
});
