/**
 * W9-G (WAVE9_EXECUTION_BRIEF §5 "W9-G", T11 / WAVE6 T16 / WAVE7 T16) — the ONE Wave 9 evidence run.
 *
 * Runs the Wave 9 command list sequentially as one job on a clean tree and writes `evidence-index.json`, the only evidence
 * input of `scripts/w9/assessment-readiness-gate.ts`. Surefire / failsafe XML, vitest JSON and R's parity reports carry no
 * commit, so the index is what binds every cited artifact to `evidenceCommit` and to a tree that was clean (nothing
 * outside `docs/**`) before AND after the run.
 *
 * Steps:
 *  1. refuses to start (exit 2) unless `git status --porcelain` lists nothing outside `docs/**`, `--live-pg-url` names a
 *     LOCAL PostgreSQL (the PG17 lane), neither `.env` nor `.env.local` defines ANY `W9_*` variable (vitest-setup loads
 *     both files, so a value there would leak into every vitest command), every cited test file exists and the
 *     evidence directory is git-ignored build output;
 *  2. records `evidenceCommit = git rev-parse HEAD`;
 *  3. removes the regenerated outputs of a previous run (the evidence directory and every Spring module's
 *     `target/surefire-reports` / `target/failsafe-reports`; all git-ignored build output) so nothing stale is indexed;
 *  4. writes three snapshots, all read from `evidenceCommit` by `git show` (nothing imported, nothing executed):
 *       - `governance/governance-state.json`: the `migrationState` of every `migrationGovernance` entry of
 *         `scripts/check-core-runtime-boundaries.ts` and the `targetProvisioned` of every `MIGRATION_CONTEXTS` entry of
 *         `src/lib/migration/contexts.ts` (AST), so the gate can check "`assessment` and `exam-catalog` stay
 *         LEGACY_AUTHORITY, no TARGET_AUTHORITY" from the index alone;
 *       - `governance/w9l-integrity.json`: every W9-L file at W9-L's commit (`9b5eb1df`) and at `evidenceCommit` (sha256
 *         of the bytes) and whether W9-L's commit is an ancestor of `evidenceCommit` ("L's files changed since L's
 *         commit" → FAIL);
 *       - `governance/v021-v022-pin.json`: the LF-normalised sha256 of `V021__provision_assessment.sql` and
 *         `V022__exam_catalog_scoring_policy.sql` and both pin rows of `MigrationHistoryImmutabilityTest` (all at
 *         `evidenceCommit`), so "V021 and V022 pinned before the EV" is provable;
 *  5. runs `node scripts/spring.mjs test` (the parent pom's modules — 11 modules / 12 reactor projects in Wave 9;
 *     surefire + failsafe incl. every `Assessment*IT`, `Wave9*IT`, `ExamScoringPolicyIT`, `PinnedReadUnderQbOutageIT`,
 *     `AttemptServiceIT`, `HistoricalBackfillIT`, `AssessmentParityCliIT` and `MigrationHistoryImmutabilityTest`),
 *     `npx tsx scripts/assessment/generate-w9-fixtures.ts --check`, then every cited vitest file on its own
 *     (`vitest run <file> --reporter=verbose --reporter=json --outputFile.json=<evidence>/vitest/<name>.json`); each
 *     command's combined stdout + stderr goes to `<name>.log` and is indexed as its own `kind: "log"` entry;
 *     `W9_LIVE_PG_REQUIRED=1` and `W9_EXAMS_LIVE_PG_URL` are set ONLY in the live-PG commands' child env and removed
 *     from every other child env; `W9_X_EVIDENCE_DIR` (= `<evidence>/w9x`) is set ONLY in the W9-X e2e child env —
 *     W9-X writes its own report (`w9x/x-report.json`, schema {@link W9X_REPORT_SCHEMA}) and R's parity JSON reports
 *     there; the index records the lane's host:port, never credentials;
 *  6. copies every module's `TEST-*.xml` into `<evidence>/spring/<module>/<surefire|failsafe>-reports/` and indexes
 *     every file W9-X wrote under `w9x/` (R reports by their `report` id, X's report by its name);
 *  7. re-checks `git status --porcelain` (still nothing outside `docs/**`: no test mutated a tracked file) and writes
 *     `evidence-index.json = {evidenceCommit, porcelainAtStart, porcelainAtEnd, entries: [{path, sha256, producerSlice,
 *     kind, tests, skipped, failures}]}` (plus the command list with exit codes).
 *
 * Exit: 0 = every command passed, every snapshot is clean and the tree stayed clean; 1 = a command failed, a report or
 * snapshot is missing / has problems or the end porcelain is dirty (the index is still written, so the gate FAILs on it);
 * 2 = refused before anything ran.
 *
 * Usage (lead only, R3 tail, after N, R, P, X and W9-G committed all code and W9-G's V021/V022 pin rows):
 *   npx tsx scripts/w9/collect-evidence.ts --live-pg-url postgresql://<user>:<pw>@127.0.0.1:54371/<db> [--evidence-dir <dir>]
 *   npx tsx scripts/w9/collect-evidence.ts --live-pg-url <url> --plan    # prints the command plan, runs nothing
 */

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDocsPath, parseJUnitXml, parseVitestReport, porcelainLinePaths, porcelainOutsideDocs, sha256Hex, toPosix } from "../w6/collect-evidence";
import {
  CollectEvidenceRefusedError,
  assertEvidenceDirIsBuildOutput,
  extractGovernanceState,
  gitHeadCommit,
  gitPorcelainLines,
  gitShowFile,
  livePgHostPort,
} from "../w7/collect-evidence";

export { CollectEvidenceRefusedError, assertEvidenceDirIsBuildOutput, isDocsPath, livePgHostPort, parseJUnitXml, parseVitestReport, porcelainLinePaths, porcelainOutsideDocs, sha256Hex, toPosix };

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** Git-ignored (`services/spring-platform/.gitignore` `**\/target/`); a repo-root `evidence/` folder is NOT ignored. */
export const EVIDENCE_DIR_REL = "services/spring-platform/platform-app/target/w9-evidence";
export const INDEX_FILE_NAME = "evidence-index.json";
export const INDEX_VERSION = 1;
export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

/** `services/spring-platform/pom.xml` `<modules>` (11 modules; 12 reactor projects with the parent). */
export const SPRING_MODULES = [
  "platform-foundation",
  "platform-account",
  "platform-curriculum",
  "platform-exam-catalog",
  "platform-preparation",
  "platform-knowledge-engine",
  "platform-question-bank",
  "platform-learning",
  "platform-planner",
  "platform-assessment",
  "platform-app",
] as const;
export type SpringModule = (typeof SPRING_MODULES)[number];
export type SpringReport = "surefire" | "failsafe";
export const SPRING_PARENT_POM_PATH = "services/spring-platform/pom.xml";

/** The parent pom's `<module>` entries, in order. */
export function springModulesFromPom(pomText: string): string[] {
  return [...pomText.matchAll(/<module>\s*([^<\s]+)\s*<\/module>/g)].map((m) => m[1]!);
}

/**
 * The modules whose reports the run copies: the parent pom's list at run time (so a module registered by a later wave is
 * still collected, never silently dropped), which must contain every Wave 9 module of {@link SPRING_MODULES} in order.
 */
export function resolveSpringModules(pomText: string | null): string[] {
  if (pomText === null) throw new CollectEvidenceRefusedError(`${SPRING_PARENT_POM_PATH} is missing`);
  const modules = springModulesFromPom(pomText);
  const positions = SPRING_MODULES.map((m) => modules.indexOf(m));
  const missing = SPRING_MODULES.filter((_m, i) => positions[i]! < 0);
  if (missing.length > 0) throw new CollectEvidenceRefusedError(`${SPRING_PARENT_POM_PATH} lacks the Wave 9 module(s) ${missing.join(", ")}`);
  if (positions.some((p, i) => i > 0 && p < positions[i - 1]!)) throw new CollectEvidenceRefusedError(`${SPRING_PARENT_POM_PATH} lists the Wave 9 modules out of order`);
  return modules;
}

/** The two W9 live-PG lane variables (T11, `EX/__tests__/support/w9-live-pg-lane.ts`); set only in the live-PG commands' child env. */
export const LIVE_PG_REQUIRED_VAR = "W9_LIVE_PG_REQUIRED";
export const LIVE_PG_URL_VAR = "W9_EXAMS_LIVE_PG_URL";
/** The W9-X evidence directory variable; set only in the W9-X e2e child env. */
export const X_EVIDENCE_DIR_VAR = "W9_X_EVIDENCE_DIR";
/** Every `W9_*` variable is removed from every child env unless this run sets it for that command. */
export const W9_VARIABLE_PATTERN = /^W9_/;

export const SPRING_COMMAND_NAME = "spring-test";
export const SPRING_LOG_PATH = "spring/spring-test.log";
/** The W9-L generator's `--check`: byte-identical regeneration of golden, record hashes, net and grading fixtures. */
export const L_FIXTURES_CHECK_COMMAND_NAME = "w9-fixtures-check";
export const L_FIXTURES_CHECK_LOG_PATH = "commands/w9-fixtures-check.log";
export const L_FIXTURES_GENERATOR_PATH = "scripts/assessment/generate-w9-fixtures.ts";
/** What `generate-w9-fixtures.ts --check` prints when clean. */
export const L_FIXTURES_CHECK_OK_LINE = "[generate-w9-fixtures] no drift (golden, hashes, net, grading)";
export const TSX_CLI_PATH = "node_modules/tsx/dist/cli.mjs";

export const GOVERNANCE_STATE_PATH = "governance/governance-state.json";
export const GOVERNANCE_STATE_SCHEMA = "kpss.w9-governance-state.v1";
export const L_INTEGRITY_PATH = "governance/w9l-integrity.json";
export const L_INTEGRITY_SCHEMA = "kpss.w9l-integrity.v1";
export const V021_V022_PIN_PATH = "governance/v021-v022-pin.json";
export const V021_V022_PIN_SCHEMA = "kpss.w9-v021-v022-pin.v1";
export const BOUNDARY_SCRIPT_PATH = "scripts/check-core-runtime-boundaries.ts";
export const CONTEXTS_PATH = "src/lib/migration/contexts.ts";

/** W9-L's commit (`test(exams-api): W9-L legacy exams golden and seed capture`). */
export const W9L_COMMIT = "9b5eb1dffa8646dc308f51a819b272baa109378f";
/** Every file W9-L owns (WAVE9 §3.5); none may change after W9-L's commit. */
export const W9L_FILES = [
  "scripts/assessment/generate-w9-fixtures.ts",
  "services/exams-api/src/__tests__/fixtures/W9_FIXTURES_README.md",
  "services/exams-api/src/__tests__/fixtures/w9-grading-fixtures.v1.json",
  "services/exams-api/src/__tests__/fixtures/w9-historical-record-hashes.v1.json",
  "services/exams-api/src/__tests__/fixtures/w9-legacy-output-golden.json",
  "services/exams-api/src/__tests__/fixtures/w9-legacy-seed.v1.json",
  "services/exams-api/src/__tests__/fixtures/w9-net-fixtures.v1.json",
  "services/exams-api/src/__tests__/support/w9-legacy-capture.ts",
  "services/exams-api/src/__tests__/w9-legacy-output-golden.test.ts",
  "src/test/w9-net-formula-copies.test.ts",
] as const;

export const V021_FILE_NAME = "V021__provision_assessment.sql";
export const V022_FILE_NAME = "V022__exam_catalog_scoring_policy.sql";
export const V021_PATH = `services/spring-platform/platform-foundation/src/main/resources/db/migration/${V021_FILE_NAME}`;
export const V022_PATH = `services/spring-platform/platform-foundation/src/main/resources/db/migration/${V022_FILE_NAME}`;
export const IMMUTABILITY_TEST_PATH = "services/spring-platform/platform-foundation/src/test/java/dev/kpssos/platform/foundation/migration/MigrationHistoryImmutabilityTest.java";

/** Evidence-relative directory W9-X writes into (its report + R's parity JSON reports). */
export const X_EVIDENCE_SUBDIR = "w9x";
/** W9-X's own report, evidence-relative. */
export const X_REPORT_PATH = `${X_EVIDENCE_SUBDIR}/x-report.json`;

// ---------------------------------------------------------------------------------------------------------------------
// The R parity report contract (W9-R's `AssessmentParityCli --out` JSON; W9-G reads it from the index)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The id W9-R's artifact carries in its `report` field: `AssessmentParityReport.REPORT_TYPE` writes
 * `report: "assessment.parity.v1"` (`platform-assessment/parity/AssessmentParityReport.java`), and
 * `AssessmentParityCli --out` writes `AssessmentParityReport.toJson()`.
 */
export const PARITY_REPORT_ID = "assessment.parity.v1";
/** WAVE9 §4 W9-R verdicts (`AssessmentParityReport.Verdict`). */
export const PARITY_VERDICTS = ["CLEAN", "DRIFT", "AMBIGUOUS", "SKIPPED_INELIGIBLE", "NO_COMPARABLE_LEARNERS"] as const;
/** `AssessmentParityReport.LearnerStatus`. */
export const PARITY_LEARNER_STATUSES = ["CLEAN", "DRIFT", "AMBIGUOUS", "SKIPPED_INELIGIBLE", "NOT_BACKFILLED"] as const;
/** `AssessmentParityReport.Check`. */
export const PARITY_CHECKS = [
  "ACCOUNTING",
  "HISTORICAL_WATERMARK",
  "HISTORICAL_PROVENANCE",
  "HISTORICAL_COUNT",
  "HISTORICAL_HASH",
  "TREND",
  "GRADING",
] as const;
export type ParityCheck = (typeof PARITY_CHECKS)[number];

/** One R finding: a check, a code and the row / record / exam it names (keys and digests only). */
export interface AssessmentParityFindingJson {
  check: ParityCheck;
  code: string;
  ref: string;
}

/** What W9-R's CLI writes with `--out` (`AssessmentParityReport.toJson()`, canonical JSON). */
export interface AssessmentParityReportJson {
  report: typeof PARITY_REPORT_ID;
  verdict: (typeof PARITY_VERDICTS)[number];
  runKey: string;
  checks: { historical: boolean; grading: boolean; trend: boolean };
  sourceUsers: number;
  comparedUsers: number;
  skippedIneligibleUsers: number;
  skippedExams: number;
  unaccountedUsers: number;
  driftedUsers: number;
  ambiguousUsers: number;
  globalFindings: AssessmentParityFindingJson[];
  grading: {
    checked: number;
    passed: number;
    mismatches: number;
    findings: AssessmentParityFindingJson[];
  } | null;
  learners: Array<{
    userId: string;
    status: (typeof PARITY_LEARNER_STATUSES)[number];
    legacyWatermark: number;
    storedWatermark: number | null;
    legacyExamCount: number;
    springExamCount: number;
    legacyTypeCounts: Record<string, number>;
    springTypeCounts: Record<string, number>;
    recordHashesMatched: number;
    trendSubjects: Array<{ subjectId: string; lastThreeNetsChronological: string[]; latestExamId: string }>;
    ambiguousSubjectIds: string[];
    findings: AssessmentParityFindingJson[];
  }>;
}

// ---------------------------------------------------------------------------------------------------------------------
// The W9-X report contract (W9-X writes it; W9-G reads it from the index)
// ---------------------------------------------------------------------------------------------------------------------

export const W9X_REPORT_SCHEMA = "kpss.w9x-assessment-e2e-report.v1";

/** The R parity runs W9-X performs, by role (§4 W9-X step 3). */
export const PARITY_RUN_ROLES = ["live-clean"] as const;
export type ParityRunRole = (typeof PARITY_RUN_ROLES)[number];

/**
 * What W9-X writes to `<W9_X_EVIDENCE_DIR>/x-report.json`. Ids, counts and digests only (no row value or key).
 *  - `learners`: the seeded learners (`eligible` with AccountStanding + baseline Preparation, `ineligible` >= 1).
 *  - `backfill`: H's runner summary (usersSeen, imported, skippedIneligible + skippedNotEstablished).
 *  - `pinning`: S's pinning run (487/487 pinned through the backbone-reader pool).
 *  - `attemptRoutes`: P's routes over every grading fixture + outbox validation + leak scan + ineligible 404.
 *  - `trendParity`: step 3 live `/trend-inputs` comparison against Spring `TrendInputProjection`.
 *  - `qbIsolationDenied`: step 7 assessment pools denied on schema `question_bank`.
 *  - `parityRuns`: each role -> the evidence-relative path of R's JSON report (e.g. `w9x/r-live-clean.json`).
 *  - `skippedParts`: every part of the e2e that did not run; must be empty (no skip is evidence).
 */
export interface W9XReport {
  schema: typeof W9X_REPORT_SCHEMA;
  learners: { eligible: string[]; ineligible: string[] };
  backfill: { usersSeen: number; imported: number; skippedIneligible: number; skippedNotEstablished: number };
  pinning: { expectedCount: number; pinnedCount: number };
  attemptRoutes: {
    gradingFixturesChecked: number;
    gradingFixturesMatched: number;
    outboxValidated: number;
    keyLeakScanFindings: number;
    ineligibleStartStatus: number;
  };
  trendParity: { matchedUsers: number; mismatches: number };
  qbIsolationDenied: boolean;
  parityRuns: Record<ParityRunRole, string>;
  /** Every part of the e2e that did not run; must be empty (T11: no skip is evidence). */
  skippedParts: string[];
}

// ---------------------------------------------------------------------------------------------------------------------
// The cited evidence
// ---------------------------------------------------------------------------------------------------------------------

export interface VitestEvidenceSpec {
  /** Unique entry name; report `vitest/<name>.json`, log `vitest/<name>.log`. */
  readonly name: string;
  /** Repo-relative test file (one file per command, so each entry's counts belong to exactly one file). */
  readonly file: string;
  readonly producerSlice: string;
  /** A live-PG17 lane file (T11; any `describe.skipIf(!W9_LIVE_PG_REQUIRED)` block): gets the two lane variables in its child env, and only it. */
  readonly livePg?: boolean;
  /** The W9-X e2e: gets `W9_X_EVIDENCE_DIR` in its child env, and only it. */
  readonly xEvidence?: boolean;
}

const EX_TESTS = "services/exams-api/src/__tests__";
const CON_TESTS = "packages/contracts/src/__tests__";

/** The Wave 9 vitest list: the targeted vitest files of every W9 slice, L, W3-F, W5-M leak and read-api scope-fence. */
export const VITEST_EVIDENCE: readonly VitestEvidenceSpec[] = [
  // W3-F fence (unchanged while assessment is LEGACY_AUTHORITY; red = gate FAIL)
  { name: "selected-preparation-contract", file: `${CON_TESTS}/selected-preparation-contract.test.ts`, producerSlice: "W3-F" },
  // W5-M / W9-C answer-key leak contract (extended to the three learner views)
  { name: "answer-key-leak", file: `${CON_TESTS}/answer-key-leak.test.ts`, producerSlice: "W5-M/W9-C" },
  // W9-A scope-fence V021 / V022 rows
  { name: "read-api-scope-fence", file: "services/read-api/src/__tests__/scope-fence.test.ts", producerSlice: "W9-A (V021/V022 rows)" },
  // W9-L legacy characterization golden and net formula copies (unmodified since W9-L's commit)
  { name: "w9-legacy-output-golden", file: `${EX_TESTS}/w9-legacy-output-golden.test.ts`, producerSlice: "W9-L" },
  { name: "w9-net-formula-copies", file: "src/test/w9-net-formula-copies.test.ts", producerSlice: "W9-L" },
  // W9-C contracts
  { name: "assessment-attempt", file: `${CON_TESTS}/assessment-attempt.test.ts`, producerSlice: "W9-C" },
  { name: "assessment-attempt-completed-events", file: `${CON_TESTS}/assessment-attempt-completed-events.test.ts`, producerSlice: "W9-C" },
  { name: "assessment-historical-baseline", file: `${CON_TESTS}/assessment-historical-baseline.test.ts`, producerSlice: "W9-C" },
  { name: "exam-scoring-policy", file: `${CON_TESTS}/exam-scoring-policy.test.ts`, producerSlice: "W9-C" },
  // W9-B baseline route, ceiling, live-PG lane
  { name: "historical-results-baseline-route", file: `${EX_TESTS}/historical-results-baseline-route.test.ts`, producerSlice: "W9-B" },
  { name: "historical-results-baseline-ceiling", file: `${EX_TESTS}/historical-results-baseline-ceiling.test.ts`, producerSlice: "W9-B" },
  { name: "historical-results-baseline.live-pg", file: `${EX_TESTS}/historical-results-baseline.live-pg.test.ts`, producerSlice: "W9-B", livePg: true },
  { name: "assessment-baseline-caller-ceiling", file: "packages/service-core/src/__tests__/assessment-baseline-caller-ceiling.test.ts", producerSlice: "W9-B" },
  // W9-R independent TS recomputation
  { name: "w9-assessment-reconciliation-independent", file: "src/test/w9-assessment-reconciliation-independent.test.ts", producerSlice: "W9-R" },
  // W9-N writer fence drill + historical census (PG17)
  { name: "w9-exams-fence", file: "src/test/w9-exams-fence.test.ts", producerSlice: "W9-N", livePg: true },
  { name: "w9-exams-census", file: "src/test/w9-exams-census.test.ts", producerSlice: "W9-N", livePg: true },
  // W9-X cross-runtime e2e (real exams-api on PG17; writes x-report.json + R's parity reports into W9_X_EVIDENCE_DIR)
  { name: "w9-assessment-e2e", file: "src/test/w9-assessment-e2e.test.ts", producerSlice: "W9-X", livePg: true, xEvidence: true },
];

export function vitestReportPath(name: string): string {
  return `vitest/${name}.json`;
}

export function vitestLogPath(name: string): string {
  return `vitest/${name}.log`;
}

export function springXmlPath(module: SpringModule, report: SpringReport, fqcn: string): string {
  return `spring/${module}/${report}-reports/TEST-${fqcn}.xml`;
}

/** Producer slice of the Spring test classes W9-G cites (everything else is the pre-existing Spring suite). */
export const SPRING_CLASS_PRODUCERS: Readonly<Record<string, string>> = {
  "dev.kpssos.platform.foundation.migration.MigrationHistoryImmutabilityTest": "W1 (immutability; V021/V022 pins W9-G)",
  "dev.kpssos.platform.PreparationTransportFenceTest": "W3-F",
  "dev.kpssos.platform.PreparationTransportStructureTest": "W3-F (W9-P controller rows)",
  "dev.kpssos.platform.SpringFoundationBoundaryTest": "W1 (assessment rules W9-A)",
  "dev.kpssos.platform.AssessmentCompositionSeamBiteTest": "W9-A",
  "dev.kpssos.platform.assessment.AssessmentSchemaIT": "W9-A",
  "dev.kpssos.platform.assessment.AssessmentPrivilegeIT": "W9-A",
  "dev.kpssos.platform.assessment.AssessmentArchTest": "W9-A",
  "dev.kpssos.platform.app.it.AssessmentDefaultBootIT": "W9-A",
  "dev.kpssos.platform.app.it.AssessmentAppIT": "W9-A",
  "dev.kpssos.platform.examcatalog.ExamCatalogSchemaIT": "W3-C (V022 table W9-K)",
  "dev.kpssos.platform.examcatalog.ExamCatalogPrivilegeIT": "W3-C (V022 grants W9-K)",
  "dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyIT": "W9-K",
  "dev.kpssos.platform.app.assessment.snapshot.AssessmentPinningIT": "W9-S",
  "dev.kpssos.platform.app.assessment.snapshot.BackboneReaderPoolIT": "W9-S",
  "dev.kpssos.platform.app.assessment.snapshot.PinningConfigurationTest": "W9-S",
  "dev.kpssos.platform.app.assessment.snapshot.PinningArchTest": "W9-S",
  "dev.kpssos.platform.app.assessment.snapshot.PinnedReadUnderQbOutageIT": "W9-S",
  "dev.kpssos.platform.app.assessment.snapshot.fixture.PinnedBaselineFixtureTest": "W9-E",
  "dev.kpssos.platform.assessment.application.AttemptServiceIT": "W9-E",
  "dev.kpssos.platform.app.it.Wave9AttemptEngineAppIT": "W9-E",
  "dev.kpssos.platform.assessment.backfill.HistoricalBackfillIT": "W9-H",
  "dev.kpssos.platform.app.it.Wave9BackfillAppIT": "W9-H",
  "dev.kpssos.platform.assessment.domain.scoring.ScoringRuleV1Test": "W9-D",
  "dev.kpssos.platform.assessment.domain.grading.GraderTest": "W9-D",
  "dev.kpssos.platform.assessment.domain.history.HistoricalResultCanonicalTest": "W9-D",
  "dev.kpssos.platform.assessment.domain.trend.TrendRuleV1Test": "W9-D",
  "dev.kpssos.platform.assessment.trend.TrendInputProjectionTest": "W9-R",
  "dev.kpssos.platform.assessment.parity.AssessmentParityReconcilerTest": "W9-R",
  "dev.kpssos.platform.assessment.parity.AssessmentParityIndependentGoldenTest": "W9-R",
  "dev.kpssos.platform.app.assessment.parity.AssessmentParityCliIT": "W9-R",
  "dev.kpssos.platform.app.it.Wave9AssessmentRoutesAppIT": "W9-P",
  "dev.kpssos.platform.app.it.Wave9AssessmentOutageIT": "W9-X",
};

/** Producer slice by package prefix. */
export const SPRING_PACKAGE_PRODUCERS: ReadonlyArray<readonly [string, string]> = [
  ["dev.kpssos.platform.assessment.domain.", "W9-D"],
  ["dev.kpssos.platform.examcatalog.scoring.", "W9-K"],
  ["dev.kpssos.platform.app.examcatalog.", "W9-K"],
  ["dev.kpssos.platform.assessment.pinning.", "W9-S"],
  ["dev.kpssos.platform.app.assessment.snapshot.fixture.", "W9-E"],
  ["dev.kpssos.platform.app.assessment.snapshot.", "W9-S"],
  ["dev.kpssos.platform.assessment.persistence.", "W9-E"],
  ["dev.kpssos.platform.assessment.application.", "W9-E"],
  ["dev.kpssos.platform.assessment.backfill.", "W9-H"],
  ["dev.kpssos.platform.app.assessment.backfill.", "W9-H"],
  ["dev.kpssos.platform.assessment.trend.", "W9-R"],
  ["dev.kpssos.platform.assessment.parity.", "W9-R"],
  ["dev.kpssos.platform.app.assessment.parity.", "W9-R"],
  ["dev.kpssos.platform.app.assessment.transport.", "W9-P"],
  ["dev.kpssos.platform.app.assessment.", "W9-A/E"],
  ["dev.kpssos.platform.assessment.", "W9-A"],
];

export function springProducerOf(fqcn: string): string {
  const exact = SPRING_CLASS_PRODUCERS[fqcn];
  if (exact) return exact;
  for (const [prefix, slice] of SPRING_PACKAGE_PRODUCERS) if (fqcn.startsWith(prefix)) return slice;
  return "spring suite";
}

// ---------------------------------------------------------------------------------------------------------------------
// Index shape
// ---------------------------------------------------------------------------------------------------------------------

export type EvidenceKind = "vitest-json" | "log" | "surefire-xml" | "failsafe-xml" | "parity-report" | "x-report" | "governance" | "l-integrity" | "migration-pin" | "artifact";
export const EVIDENCE_KINDS: readonly EvidenceKind[] = ["vitest-json", "log", "surefire-xml", "failsafe-xml", "parity-report", "x-report", "governance", "l-integrity", "migration-pin", "artifact"];

export interface EvidenceEntry {
  /** Relative to the index's directory, `/`-separated, never absolute, never `..`. */
  path: string;
  sha256: string;
  producerSlice: string;
  kind: EvidenceKind;
  tests: number | null;
  skipped: number | null;
  failures: number | null;
  /** The command that produced the entry (vitest-json / log entries). */
  command?: string;
  /** Exit code of that command (vitest-json / log entries). */
  exitCode?: number;
  /** The live-PG lanes only: host:port of the URL, never credentials. */
  livePgHostPort?: string;
}

export interface EvidenceCommandRecord {
  name: string;
  producerSlice: string;
  exitCode: number;
  log: string;
}

export interface EvidenceIndex {
  indexVersion: number;
  evidenceCommit: string;
  porcelainAtStart: string[];
  porcelainAtEnd: string[];
  startedAt: string;
  finishedAt: string;
  commands: EvidenceCommandRecord[];
  entries: EvidenceEntry[];
}

/** Recomputes `{tests, skipped, failures}` of an evidence file from its own bytes (null for non-test kinds). */
export function countsFor(kind: EvidenceKind, text: string): { tests: number | null; skipped: number | null; failures: number | null } {
  if (kind === "vitest-json") {
    const s = parseVitestReport(text);
    return { tests: s.tests, skipped: s.skipped, failures: s.failures };
  }
  if (kind === "surefire-xml" || kind === "failsafe-xml") {
    const s = parseJUnitXml(text);
    return { tests: s.tests, skipped: s.skipped, failures: s.failures };
  }
  return { tests: null, skipped: null, failures: null };
}

/** The kind of a file W9-X wrote under `w9x/`: its report by name, R's reports by their `report` id, anything else an artifact. */
export function classifyXFile(rel: string, text: string): EvidenceKind {
  if (rel === X_REPORT_PATH) return "x-report";
  if (!rel.endsWith(".json")) return "artifact";
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    return json !== null && typeof json === "object" && json.report === PARITY_REPORT_ID ? "parity-report" : "artifact";
  } catch {
    return "artifact";
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------------------------------

/** Names (never values) of the `W9_*` variables an env file defines. */
export function w9VariablesDefinedIn(envFileText: string): string[] {
  const found = new Set<string>();
  for (const raw of envFileText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw);
    if (m && W9_VARIABLE_PATTERN.test(m[1]!)) found.add(m[1]!);
  }
  return [...found].sort();
}

/** `MigrationHistoryImmutabilityTest` line endings rule: `\r\n` and lone `\r` become `\n` before hashing. */
export function lfNormalise(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

// --- governance snapshot (AST only, via the Wave 7 extractor) ----------------------------------------------------------

export interface GovernanceState {
  schema: typeof GOVERNANCE_STATE_SCHEMA;
  sourceCommit: string;
  /** `migrationGovernance[key].migrationState`; null when it is not a string literal (the gate fails closed on it). */
  migrationGovernance: Record<string, { migrationState: string | null }>;
  /** `MIGRATION_CONTEXTS[key].targetProvisioned`; null when it is not a boolean literal (the gate fails closed on it). */
  migrationContexts: Record<string, { targetProvisioned: boolean | null }>;
  /** Why a file could not be read (the gate fails on any problem). */
  problems: string[];
}

/** Reads the governance state from the two source texts (AST only; nothing is imported or executed). */
export function extractW9GovernanceState(boundaryScriptText: string | null, contextsText: string | null, sourceCommit: string): GovernanceState {
  const state = extractGovernanceState(boundaryScriptText, contextsText, sourceCommit);
  return { schema: GOVERNANCE_STATE_SCHEMA, sourceCommit, migrationGovernance: state.migrationGovernance, migrationContexts: state.migrationContexts, problems: state.problems };
}

// --- W9-L integrity snapshot ----------------------------------------------------------------------------------------------

export interface LIntegrityState {
  schema: typeof L_INTEGRITY_SCHEMA;
  lCommit: string;
  evidenceCommit: string;
  /** True iff W9-L's commit is an ancestor of (or equal to) `evidenceCommit`. */
  lCommitIsAncestor: boolean;
  files: Array<{ path: string; atLCommitSha256: string | null; atEvidenceSha256: string | null; unchanged: boolean }>;
  problems: string[];
}

export function extractLIntegrity(
  show: (rev: string, file: string) => string | null,
  isAncestor: (ancestor: string, descendant: string) => boolean,
  evidenceCommit: string,
  lCommit: string = W9L_COMMIT,
  files: readonly string[] = W9L_FILES,
): LIntegrityState {
  const problems: string[] = [];
  const ancestor = isAncestor(lCommit, evidenceCommit);
  if (!ancestor) problems.push(`W9-L's commit ${lCommit} is not an ancestor of evidenceCommit ${evidenceCommit}`);
  const out: LIntegrityState["files"] = [];
  for (const file of files) {
    const atL = show(lCommit, file);
    const atE = show(evidenceCommit, file);
    const atLSha = atL === null ? null : sha256Hex(atL);
    const atESha = atE === null ? null : sha256Hex(atE);
    if (atL === null) problems.push(`${file} does not exist at W9-L's commit ${lCommit}`);
    if (atE === null) problems.push(`${file} does not exist at evidenceCommit`);
    const unchanged = atLSha !== null && atLSha === atESha;
    if (atLSha !== null && atESha !== null && !unchanged) problems.push(`${file} changed after W9-L's commit`);
    out.push({ path: file, atLCommitSha256: atLSha, atEvidenceSha256: atESha, unchanged });
  }
  return { schema: L_INTEGRITY_SCHEMA, lCommit, evidenceCommit, lCommitIsAncestor: ancestor, files: out, problems };
}

// --- V021 + V022 pin snapshot ---------------------------------------------------------------------------------------------

export interface SingleMigrationPinState {
  migration: string;
  migrationSha256: string | null;
  pinnedSha256: string | null;
  pinned: boolean;
}

export interface V021V022PinState {
  schema: typeof V021_V022_PIN_SCHEMA;
  sourceCommit: string;
  v021: SingleMigrationPinState;
  v022: SingleMigrationPinState;
  pinned: boolean;
  problems: string[];
}

function extractOnePin(
  fileName: string,
  migrationText: string | null,
  immutabilityTestText: string | null,
  sourceCommit: string,
  problems: string[],
): SingleMigrationPinState {
  const migrationSha256 = migrationText === null ? null : sha256Hex(lfNormalise(migrationText));
  if (migrationText === null) problems.push(`${fileName} does not exist at ${sourceCommit}`);
  let pinnedSha256: string | null = null;
  if (immutabilityTestText !== null) {
    const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rowRe = new RegExp(String.raw`PINNED\.put\(\s*"${escaped}"\s*,\s*"([0-9a-f]{64})"\s*\)`, "g");
    const rows = [...immutabilityTestText.matchAll(rowRe)];
    if (rows.length === 0) problems.push(`MigrationHistoryImmutabilityTest has no ${fileName} pin row at ${sourceCommit} (the pin is committed before the EV)`);
    else if (rows.length > 1) problems.push(`MigrationHistoryImmutabilityTest has ${rows.length} ${fileName} pin rows`);
    else pinnedSha256 = rows[0]![1]!;
  }
  const pinned = migrationSha256 !== null && pinnedSha256 !== null && migrationSha256 === pinnedSha256;
  if (migrationSha256 !== null && pinnedSha256 !== null && !pinned) {
    problems.push(`the ${fileName} pin (${pinnedSha256}) is not the LF-normalised sha256 of ${fileName} (${migrationSha256})`);
  }
  return { migration: fileName, migrationSha256, pinnedSha256, pinned };
}

export function extractV021V022Pins(
  v021Text: string | null,
  v022Text: string | null,
  immutabilityTestText: string | null,
  sourceCommit: string,
): V021V022PinState {
  const problems: string[] = [];
  if (immutabilityTestText === null) problems.push(`MigrationHistoryImmutabilityTest.java does not exist at ${sourceCommit}`);
  const v021 = extractOnePin(V021_FILE_NAME, v021Text, immutabilityTestText, sourceCommit, problems);
  const v022 = extractOnePin(V022_FILE_NAME, v022Text, immutabilityTestText, sourceCommit, problems);
  return {
    schema: V021_V022_PIN_SCHEMA,
    sourceCommit,
    v021,
    v022,
    pinned: v021.pinned && v022.pinned,
    problems,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------------------------------------------------

export interface PlannedCommand {
  name: string;
  producerSlice: string;
  /** Arguments to `node` (process.execPath), repo-relative script first; no shell. */
  args: string[];
  /** Full child env. */
  env: Record<string, string>;
  /** Evidence-relative log path. */
  log: string;
  /** Evidence-relative vitest JSON report path (vitest commands). */
  report?: string;
  livePgHostPort?: string;
}

/** The base child env: the parent's env with every `W9_*` variable removed. */
export function baseChildEnv(parentEnv: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && !W9_VARIABLE_PATTERN.test(key)) env[key] = value;
  }
  return env;
}

export function buildEvidencePlan(options: {
  evidenceDir: string;
  livePgUrl: string;
  parentEnv: Readonly<Record<string, string | undefined>>;
  vitest?: readonly VitestEvidenceSpec[];
}): PlannedCommand[] {
  const hostPort = livePgHostPort(options.livePgUrl);
  const base = baseChildEnv(options.parentEnv);
  const plan: PlannedCommand[] = [
    { name: SPRING_COMMAND_NAME, producerSlice: "W9 (spring suite)", args: ["scripts/spring.mjs", "test"], env: { ...base }, log: SPRING_LOG_PATH },
    { name: L_FIXTURES_CHECK_COMMAND_NAME, producerSlice: "W9-L", args: [TSX_CLI_PATH, L_FIXTURES_GENERATOR_PATH, "--check"], env: { ...base }, log: L_FIXTURES_CHECK_LOG_PATH },
  ];
  for (const spec of options.vitest ?? VITEST_EVIDENCE) {
    const report = vitestReportPath(spec.name);
    const env = { ...base };
    if (spec.livePg) {
      env[LIVE_PG_REQUIRED_VAR] = "1";
      env[LIVE_PG_URL_VAR] = options.livePgUrl;
    }
    if (spec.xEvidence) env[X_EVIDENCE_DIR_VAR] = path.join(options.evidenceDir, X_EVIDENCE_SUBDIR);
    plan.push({
      name: spec.name,
      producerSlice: spec.producerSlice,
      args: ["node_modules/vitest/vitest.mjs", "run", spec.file, "--reporter=verbose", "--reporter=json", `--outputFile.json=${path.join(options.evidenceDir, report)}`],
      env,
      log: vitestLogPath(spec.name),
      report,
      ...(spec.livePg ? { livePgHostPort: hostPort } : {}),
    });
  }
  return plan;
}

// ---------------------------------------------------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------------------------------------------------

export interface CollectDeps {
  repoRoot: string;
  /** Absolute evidence directory. */
  evidenceDir: string;
  gitHead(): string;
  gitPorcelain(): string[];
  /** File content at a revision, or null when it does not exist there. */
  gitShow(rev: string, file: string): string | null;
  /** True iff `ancestor` is an ancestor of (or equal to) `descendant`. */
  gitIsAncestor(ancestor: string, descendant: string): boolean;
  /** Runs one command; its combined stdout + stderr goes to `absLogPath`; resolves its exit code. */
  run(command: PlannedCommand, absLogPath: string): Promise<number>;
  now(): string;
  log(message: string): void;
}

export interface CollectOptions {
  livePgUrl: string | undefined;
  parentEnv: Readonly<Record<string, string | undefined>>;
  vitest?: readonly VitestEvidenceSpec[];
  /** Default: {@link resolveSpringModules} over the working tree's parent pom. */
  springModules?: readonly string[];
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(abs));
    else if (ent.isFile()) out.push(abs);
  }
  return out;
}

function makeEntry(evidenceDir: string, rel: string, producerSlice: string, kind: EvidenceKind, extra: Partial<EvidenceEntry> = {}): EvidenceEntry {
  const bytes = fs.readFileSync(path.join(evidenceDir, rel));
  let counts: { tests: number | null; skipped: number | null; failures: number | null };
  try {
    counts = countsFor(kind, bytes.toString("utf8"));
  } catch {
    // an unparsable report is still indexed (the gate re-parses and FAILs it); its counts are unknown
    counts = { tests: null, skipped: null, failures: null };
  }
  return { path: rel, sha256: sha256Hex(bytes), producerSlice, kind, ...counts, ...extra };
}

/** Preflight refusals (nothing has run yet). */
export function preflight(repoRoot: string, options: CollectOptions, porcelain: readonly string[], evidenceDir?: string): void {
  if (evidenceDir !== undefined) assertEvidenceDirIsBuildOutput(repoRoot, evidenceDir);
  const dirty = porcelainOutsideDocs(porcelain);
  if (dirty.length > 0) throw new CollectEvidenceRefusedError(`git status --porcelain lists changes outside docs/**: ${dirty.join(" | ")}`);
  livePgHostPort(options.livePgUrl);
  for (const envFile of [".env", ".env.local"]) {
    const abs = path.join(repoRoot, envFile);
    if (!fs.existsSync(abs)) continue;
    const defined = w9VariablesDefinedIn(fs.readFileSync(abs, "utf8"));
    if (defined.length > 0) throw new CollectEvidenceRefusedError(`${envFile} defines ${defined.join(", ")} (vitest-setup loads it); remove it before the evidence run`);
  }
  const specs = options.vitest ?? VITEST_EVIDENCE;
  const names = specs.map((s) => s.name);
  if (new Set(names).size !== names.length) throw new CollectEvidenceRefusedError("duplicate vitest evidence names");
  const missing = specs.filter((spec) => !fs.existsSync(path.join(repoRoot, spec.file))).map((spec) => spec.file);
  if (missing.length > 0) throw new CollectEvidenceRefusedError(`cited test files are missing: ${missing.join(", ")}`);
  for (const required of ["scripts/spring.mjs", L_FIXTURES_GENERATOR_PATH, TSX_CLI_PATH]) {
    if (!fs.existsSync(path.join(repoRoot, required))) throw new CollectEvidenceRefusedError(`${required} is missing`);
  }
}

export async function collectEvidence(options: CollectOptions, deps: CollectDeps): Promise<{ exitCode: number; index: EvidenceIndex | null }> {
  const porcelainAtStart = deps.gitPorcelain();
  let modules: readonly string[];
  try {
    preflight(deps.repoRoot, options, porcelainAtStart, deps.evidenceDir);
    const pomAbs = path.join(deps.repoRoot, SPRING_PARENT_POM_PATH);
    modules = options.springModules ?? resolveSpringModules(fs.existsSync(pomAbs) ? fs.readFileSync(pomAbs, "utf8") : null);
  } catch (err) {
    if (err instanceof CollectEvidenceRefusedError) {
      deps.log(`collect-evidence: REFUSED: ${err.message}`);
      return { exitCode: EXIT_REFUSED, index: null };
    }
    throw err;
  }
  const evidenceCommit = deps.gitHead();
  if (!/^[0-9a-f]{40}$/.test(evidenceCommit)) {
    deps.log("collect-evidence: REFUSED: git rev-parse HEAD did not return a commit id");
    return { exitCode: EXIT_REFUSED, index: null };
  }
  const startedAt = deps.now();

  // Regenerated outputs of a previous run are removed, so nothing stale can be indexed (all under **/target/).
  const springRoot = path.join(deps.repoRoot, "services/spring-platform");
  for (const springModule of modules) {
    for (const report of ["surefire-reports", "failsafe-reports"]) fs.rmSync(path.join(springRoot, springModule, "target", report), { recursive: true, force: true });
  }
  fs.rmSync(deps.evidenceDir, { recursive: true, force: true });
  for (const sub of ["vitest", "spring", "governance", "commands", X_EVIDENCE_SUBDIR]) fs.mkdirSync(path.join(deps.evidenceDir, sub), { recursive: true });

  const commands: EvidenceCommandRecord[] = [];
  const entries: EvidenceEntry[] = [];
  let failed = false;

  // The three snapshots, read from evidenceCommit.
  const snapshots: Array<[string, EvidenceKind, string, { problems: string[] }]> = [
    [GOVERNANCE_STATE_PATH, "governance", "W9-G (governance snapshot)", extractW9GovernanceState(deps.gitShow(evidenceCommit, BOUNDARY_SCRIPT_PATH), deps.gitShow(evidenceCommit, CONTEXTS_PATH), evidenceCommit)],
    [L_INTEGRITY_PATH, "l-integrity", "W9-G (W9-L integrity snapshot)", extractLIntegrity(deps.gitShow, deps.gitIsAncestor, evidenceCommit)],
    [
      V021_V022_PIN_PATH,
      "migration-pin",
      "W9-G (V021/V022 pin snapshot)",
      extractV021V022Pins(deps.gitShow(evidenceCommit, V021_PATH), deps.gitShow(evidenceCommit, V022_PATH), deps.gitShow(evidenceCommit, IMMUTABILITY_TEST_PATH), evidenceCommit),
    ],
  ];
  for (const [rel, kind, producer, state] of snapshots) {
    if (state.problems.length > 0) {
      failed = true;
      deps.log(`collect-evidence: ${rel} problems: ${state.problems.join("; ")}`);
    }
    fs.writeFileSync(path.join(deps.evidenceDir, rel), `${JSON.stringify(state, null, 2)}\n`);
    entries.push(makeEntry(deps.evidenceDir, rel, producer, kind));
  }

  const plan = buildEvidencePlan({ evidenceDir: deps.evidenceDir, livePgUrl: options.livePgUrl!, parentEnv: options.parentEnv, vitest: options.vitest });
  for (const command of plan) {
    const absLog = path.join(deps.evidenceDir, command.log);
    fs.mkdirSync(path.dirname(absLog), { recursive: true });
    deps.log(`collect-evidence: running ${command.name}`);
    const exitCode = await deps.run(command, absLog);
    commands.push({ name: command.name, producerSlice: command.producerSlice, exitCode, log: command.log });
    if (exitCode !== 0) {
      failed = true;
      deps.log(`collect-evidence: ${command.name} exited ${exitCode}`);
    }
    const extra: Partial<EvidenceEntry> = { command: command.name, exitCode, ...(command.livePgHostPort ? { livePgHostPort: command.livePgHostPort } : {}) };
    if (fs.existsSync(absLog)) entries.push(makeEntry(deps.evidenceDir, command.log, command.producerSlice, "log", extra));
    else {
      failed = true;
      deps.log(`collect-evidence: ${command.name} wrote no log`);
    }
    if (command.report) {
      if (fs.existsSync(path.join(deps.evidenceDir, command.report))) entries.push(makeEntry(deps.evidenceDir, command.report, command.producerSlice, "vitest-json", extra));
      else {
        failed = true;
        deps.log(`collect-evidence: ${command.name} wrote no report`);
      }
    }
    if (command.name === SPRING_COMMAND_NAME) {
      for (const springModule of modules) {
        for (const report of ["surefire", "failsafe"] as const) {
          const dir = path.join(springRoot, springModule, "target", `${report}-reports`);
          if (!fs.existsSync(dir)) continue;
          for (const file of fs.readdirSync(dir).filter((f) => /^TEST-.+\.xml$/.test(f)).sort()) {
            const fqcn = file.slice("TEST-".length, -".xml".length);
            const rel = springXmlPath(springModule as SpringModule, report, fqcn);
            fs.mkdirSync(path.dirname(path.join(deps.evidenceDir, rel)), { recursive: true });
            fs.copyFileSync(path.join(dir, file), path.join(deps.evidenceDir, rel));
            entries.push(makeEntry(deps.evidenceDir, rel, springProducerOf(fqcn), `${report}-xml`));
          }
        }
      }
    }
  }

  // Files W9-X wrote into W9_X_EVIDENCE_DIR (its report + R's parity reports); anything else stray is indexed as an artifact.
  const known = new Set(entries.map((e) => e.path));
  for (const abs of walkFiles(deps.evidenceDir)) {
    const rel = toPosix(path.relative(deps.evidenceDir, abs));
    if (known.has(rel) || rel === INDEX_FILE_NAME || rel.startsWith("vitest/") || rel.startsWith("spring/") || rel.startsWith("commands/")) continue;
    const kind = rel.startsWith(`${X_EVIDENCE_SUBDIR}/`) ? classifyXFile(rel, fs.readFileSync(abs, "utf8")) : "artifact";
    entries.push(makeEntry(deps.evidenceDir, rel, kind === "parity-report" ? "W9-R (via W9-X)" : "W9-X", kind));
  }

  const porcelainAtEnd = deps.gitPorcelain();
  if (porcelainOutsideDocs(porcelainAtEnd).length > 0) {
    failed = true;
    deps.log(`collect-evidence: the tree is dirty outside docs/** after the run: ${porcelainOutsideDocs(porcelainAtEnd).join(" | ")}`);
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const index: EvidenceIndex = {
    indexVersion: INDEX_VERSION,
    evidenceCommit,
    porcelainAtStart: [...porcelainAtStart],
    porcelainAtEnd,
    startedAt,
    finishedAt: deps.now(),
    commands,
    entries,
  };
  fs.writeFileSync(path.join(deps.evidenceDir, INDEX_FILE_NAME), `${JSON.stringify(index, null, 2)}\n`);
  deps.log(`collect-evidence: wrote ${path.join(deps.evidenceDir, INDEX_FILE_NAME)} (${entries.length} entries, evidenceCommit ${evidenceCommit})`);
  return { exitCode: failed ? EXIT_FAILED : EXIT_OK, index };
}

// ---------------------------------------------------------------------------------------------------------------------
// Real dependencies + CLI
// ---------------------------------------------------------------------------------------------------------------------

export function gitIsAncestorCommit(repoRoot: string, ancestor: string, descendant: string): boolean {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", ancestor, descendant], { cwd: repoRoot, stdio: ["ignore", "ignore", "ignore"] });
    return true;
  } catch {
    return false;
  }
}

function runNode(repoRoot: string, command: PlannedCommand, absLogPath: string): Promise<number> {
  return new Promise((resolve) => {
    const out = fs.createWriteStream(absLogPath);
    const child = spawn(process.execPath, command.args, { cwd: repoRoot, env: command.env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    child.on("error", (err) => {
      out.end(`\ncollect-evidence: failed to start: ${err.message}\n`, () => resolve(127));
    });
    child.on("close", (code, signal) => {
      out.end(() => resolve(code ?? (signal ? 128 : 1)));
    });
  });
}

function arg(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

async function main(argv: readonly string[]): Promise<number> {
  const livePgUrl = arg(argv, "--live-pg-url");
  const evidenceDir = path.resolve(REPO_ROOT, arg(argv, "--evidence-dir") ?? EVIDENCE_DIR_REL);
  if (argv.includes("--plan")) {
    const plan = buildEvidencePlan({ evidenceDir, livePgUrl: livePgUrl ?? "", parentEnv: process.env });
    // env values are never printed (the live-PG URL carries a password); only the W9 variable names per command
    const printable = plan.map((c) => ({
      name: c.name,
      producerSlice: c.producerSlice,
      argv: ["node", ...c.args],
      log: c.log,
      report: c.report ?? null,
      w9Vars: Object.keys(c.env).filter((v) => W9_VARIABLE_PATTERN.test(v)).sort(),
      livePgHostPort: c.livePgHostPort ?? null,
    }));
    process.stdout.write(`${JSON.stringify({ evidenceDir: toPosix(evidenceDir), commands: printable }, null, 2)}\n`);
    return EXIT_OK;
  }
  const { exitCode } = await collectEvidence(
    { livePgUrl, parentEnv: process.env },
    {
      repoRoot: REPO_ROOT,
      evidenceDir,
      gitHead: () => gitHeadCommit(REPO_ROOT),
      gitPorcelain: () => gitPorcelainLines(REPO_ROOT),
      gitShow: (rev, file) => gitShowFile(REPO_ROOT, rev, file),
      gitIsAncestor: (ancestor, descendant) => gitIsAncestorCommit(REPO_ROOT, ancestor, descendant),
      run: (command, absLog) => runNode(REPO_ROOT, command, absLog),
      now: () => new Date().toISOString(),
      log: (message) => process.stderr.write(`${message}\n`),
    },
  );
  return exitCode;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w9/collect-evidence.ts")) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      process.stderr.write(`collect-evidence: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = err instanceof CollectEvidenceRefusedError ? EXIT_REFUSED : EXIT_FAILED;
    },
  );
}
