/**
 * W8-G (WAVE8_EXECUTION_BRIEF §5 "W8-G", T14–T16 as WAVE6/7) — the ONE Wave 8 evidence run.
 *
 * Runs the Wave 8 command list sequentially as one job on a clean tree and writes `evidence-index.json`, the only evidence
 * input of `scripts/w8/planner-readiness-gate.ts`. Surefire / failsafe XML, vitest JSON and K's parity reports carry no
 * commit, so the index is what binds every cited artifact to `evidenceCommit` and to a tree that was clean (nothing
 * outside `docs/**`) before AND after the run.
 *
 * Steps:
 *  1. refuses to start (exit 2) unless `git status --porcelain` lists nothing outside `docs/**`, `--live-pg-url` names a
 *     LOCAL PostgreSQL (the PG17 lane), neither `.env` nor `.env.local` defines ANY `W8_*` variable (vitest-setup loads
 *     both files, so a value there would leak into every vitest command, T17), every cited test file exists and the
 *     evidence directory is git-ignored build output;
 *  2. records `evidenceCommit = git rev-parse HEAD`;
 *  3. removes the regenerated outputs of a previous run (the evidence directory and every Spring module's
 *     `target/surefire-reports` / `target/failsafe-reports`; all git-ignored build output) so nothing stale is indexed;
 *  4. writes three snapshots, all read from `evidenceCommit` by `git show` (nothing imported, nothing executed):
 *       - `governance/governance-state.json`: the `migrationState` of every `migrationGovernance` entry of
 *         `scripts/check-core-runtime-boundaries.ts` and the `targetProvisioned` of every `MIGRATION_CONTEXTS` entry of
 *         `src/lib/migration/contexts.ts` (AST), so the gate can check "`planner` stays LEGACY_AUTHORITY, no
 *         TARGET_AUTHORITY" from the index alone;
 *       - `governance/w8l-integrity.json`: every W8-L file at W8-L's commit and at `evidenceCommit` (sha256 of the bytes)
 *         and whether W8-L's commit is an ancestor of `evidenceCommit` ("L's files changed since L's commit" → FAIL);
 *       - `governance/v020-pin.json`: the LF-normalised sha256 of `V020__provision_planner.sql` and the V020 row of
 *         `MigrationHistoryImmutabilityTest` (both at `evidenceCommit`), so "V020 pinned before the EV" is provable;
 *  5. runs `node scripts/spring.mjs test` (the parent pom's modules — 10 in Wave 8, a later wave's registered module is
 *     collected too; surefire + failsafe incl. every `Planner*IT`,
 *     `Wave8*IT` and `MigrationHistoryImmutabilityTest`), the W8-Q `--check`, then every cited vitest file on its own
 *     (`vitest run <file> --reporter=verbose --reporter=json --outputFile.json=<evidence>/vitest/<name>.json`); each
 *     command's combined stdout + stderr goes to `<name>.log` and is indexed as its own `kind: "log"` entry;
 *     `W8_LIVE_PG_REQUIRED=1` and `W8_PLANNER_LIVE_PG_URL` are set ONLY in the live-PG commands' child env and removed
 *     from every other child env; `W8_X_EVIDENCE_DIR` (= `<evidence>/w8x`) is set ONLY in the W8-X e2e child env —
 *     W8-X writes its own report (`w8x/x-report.json`, schema {@link W8X_REPORT_SCHEMA}) and K's parity JSON reports
 *     there; the index records the lane's host:port, never credentials;
 *  6. copies every module's `TEST-*.xml` into `<evidence>/spring/<module>/<surefire|failsafe>-reports/` and indexes
 *     every file W8-X wrote under `w8x/` (K reports by their `report` id, X's report by its name);
 *  7. re-checks `git status --porcelain` (still nothing outside `docs/**`: no test mutated a tracked file) and writes
 *     `evidence-index.json = {evidenceCommit, porcelainAtStart, porcelainAtEnd, entries: [{path, sha256, producerSlice,
 *     kind, tests, skipped, failures}]}` (plus the command list with exit codes).
 *
 * Exit: 0 = every command passed, every snapshot is clean and the tree stayed clean; 1 = a command failed, a report or
 * snapshot is missing / has problems or the end porcelain is dirty (the index is still written, so the gate FAILs on it);
 * 2 = refused before anything ran.
 *
 * Usage (lead only, R2 tail, after T/H/F/K/N/X and W8-G committed all code and W8-G's V020 pin row):
 *   npx tsx scripts/w8/collect-evidence.ts --live-pg-url postgresql://<user>:<pw>@127.0.0.1:54371/<db> [--evidence-dir <dir>]
 *   npx tsx scripts/w8/collect-evidence.ts --live-pg-url <url> --plan    # prints the command plan, runs nothing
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
export const EVIDENCE_DIR_REL = "services/spring-platform/platform-app/target/w8-evidence";
export const INDEX_FILE_NAME = "evidence-index.json";
export const INDEX_VERSION = 1;
export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

/** `services/spring-platform/pom.xml` `<modules>` (10 modules; 11 reactor projects with the parent). */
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
 * still collected, never silently dropped), which must contain every Wave 8 module of {@link SPRING_MODULES} in order.
 */
export function resolveSpringModules(pomText: string | null): string[] {
  if (pomText === null) throw new CollectEvidenceRefusedError(`${SPRING_PARENT_POM_PATH} is missing`);
  const modules = springModulesFromPom(pomText);
  const positions = SPRING_MODULES.map((m) => modules.indexOf(m));
  const missing = SPRING_MODULES.filter((_m, i) => positions[i]! < 0);
  if (missing.length > 0) throw new CollectEvidenceRefusedError(`${SPRING_PARENT_POM_PATH} lacks the Wave 8 module(s) ${missing.join(", ")}`);
  if (positions.some((p, i) => i > 0 && p < positions[i - 1]!)) throw new CollectEvidenceRefusedError(`${SPRING_PARENT_POM_PATH} lists the Wave 8 modules out of order`);
  return modules;
}

/** The two W8 live-PG lane variables (T17, `PL/__tests__/support/w8-live-pg-lane.ts`); set only in the live-PG commands' child env. */
export const LIVE_PG_REQUIRED_VAR = "W8_LIVE_PG_REQUIRED";
export const LIVE_PG_URL_VAR = "W8_PLANNER_LIVE_PG_URL";
/** The W8-X evidence directory variable; set only in the W8-X e2e child env. */
export const X_EVIDENCE_DIR_VAR = "W8_X_EVIDENCE_DIR";
/** Every `W8_*` variable is removed from every child env unless this run sets it for that command. */
export const W8_VARIABLE_PATTERN = /^W8_/;

export const SPRING_COMMAND_NAME = "spring-test";
export const SPRING_LOG_PATH = "spring/spring-test.log";
/** The W8-Q generator's `--check` (D-W8-4): byte-identical regeneration of the canonical program and the corpus. */
export const Q_CHECK_COMMAND_NAME = "planner-differential-corpus-check";
export const Q_CHECK_LOG_PATH = "commands/planner-differential-corpus-check.log";
export const Q_GENERATOR_PATH = "services/spring-platform/scripts/generate-planner-differential-corpus.mjs";
/** What the generator prints on a clean `--check` (its `runCli`). */
export const Q_CHECK_OK_LINE = "planner-differential-corpus is up to date";
export const TSX_CLI_PATH = "node_modules/tsx/dist/cli.mjs";

export const GOVERNANCE_STATE_PATH = "governance/governance-state.json";
export const GOVERNANCE_STATE_SCHEMA = "kpss.w8-governance-state.v1";
export const L_INTEGRITY_PATH = "governance/w8l-integrity.json";
export const L_INTEGRITY_SCHEMA = "kpss.w8l-integrity.v1";
export const V020_PIN_PATH = "governance/v020-pin.json";
export const V020_PIN_SCHEMA = "kpss.w8-v020-pin.v1";
export const BOUNDARY_SCRIPT_PATH = "scripts/check-core-runtime-boundaries.ts";
export const CONTEXTS_PATH = "src/lib/migration/contexts.ts";

/** W8-L's commit (`test(planner-api): W8-L legacy planner golden captured from unmodified planner-api`). */
export const W8L_COMMIT = "81dbbdfa8b7cafca2d45207e7e80095a147a8929";
/** Every file W8-L owns (WAVE8 §3.5); none may change after W8-L's commit (§5 W8-G, §3.4a "L's golden re-runs unmodified"). */
export const W8L_FILES = [
  "services/planner-api/src/__tests__/w8-planner-legacy-golden.test.ts",
  "services/planner-api/src/__tests__/support/legacy-planner-capture.ts",
  "services/planner-api/src/__tests__/fixtures/w8-planner-legacy-golden.json",
  "src/test/w8-planner-call-inventory.test.ts",
] as const;

export const V020_FILE_NAME = "V020__provision_planner.sql";
export const V020_PATH = `services/spring-platform/platform-foundation/src/main/resources/db/migration/${V020_FILE_NAME}`;
export const IMMUTABILITY_TEST_PATH = "services/spring-platform/platform-foundation/src/test/java/dev/kpssos/platform/foundation/migration/MigrationHistoryImmutabilityTest.java";

/** Evidence-relative directory W8-X writes into (its report + K's parity JSON reports). */
export const X_EVIDENCE_SUBDIR = "w8x";
/** W8-X's own report, evidence-relative. */
export const X_REPORT_PATH = `${X_EVIDENCE_SUBDIR}/x-report.json`;

// ---------------------------------------------------------------------------------------------------------------------
// The K parity report contract (W8-K's `PlannerParityCli --out` JSON; W8-G reads it from the index)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The id W8-K's artifact carries in its `report` field: `PlannerParityReport.header()` writes
 * `report: "planner.parity.v1"` (platform-planner `parity/PlannerParityReport.java`), and `PlannerParityCli --out` writes
 * `PlannerParityReport.toJson()`. W8-G reads K's output as K writes it (D-W8G-9); it never defines a second contract.
 */
export const PARITY_REPORT_ID = "planner.parity.v1";
/** WAVE8 §4 W8-K verdicts (`PlannerParityReport.Verdict`). */
export const PARITY_VERDICTS = ["CLEAN", "DRIFT", "NOT_COMPARED", "NO_COMPARABLE_LEARNERS"] as const;
/** WAVE8 §4 W8-K checks 1–5, by K's `PlannerParityReport.Check` names (check 2, the T11 ledger, is `LEDGER`). */
export const PARITY_CHECKS = ["ACTIVE_STATE", "LEDGER", "SEALED_HISTORY", "PROGRAM_OUTPUT", "DECISION_REPLAY"] as const;
export type ParityCheck = (typeof PARITY_CHECKS)[number];
/** Every `PlannerParityReport.Check` in K's order: the position and shadow-health gates, then checks 1–5. */
export const K_FINDING_CHECKS = ["POSITION", "SHADOW", ...PARITY_CHECKS] as const;
/** Every `PlannerParityReport.NotComparedReason` in K's order; `notComparedByReason` lists each one (0 when none). */
export const NOT_COMPARED_REASONS = ["LAGGING", "NO_BASELINE", "ELIGIBILITY_NOT_ESTABLISHED", "INELIGIBLE", "INTEGRITY_VIOLATION", "BACKFILL_IN_PROGRESS", "NOT_BACKFILLED"] as const;
/** `PlannerParityReport.ProgramClass` (check 4's per-learner informational class, never drift). */
export const PROGRAM_CLASSES = ["MATCHES_CANONICAL", "APPENDED", "CARRIED", "IMPORTED_OR_OTHER"] as const;

/** One K finding: a check, a code and the row / link / date it names (keys and digests only). */
export interface PlannerParityFindingJson {
  check: (typeof K_FINDING_CHECKS)[number];
  code: string;
  ref: string;
}

/**
 * What W8-K's CLI writes with `--out` (`PlannerParityReport.toJson()`, canonical JSON with sorted keys). Ids, counts and
 * check names only (no row value). The full artifact holds every learner (`learners.length = legacyLearners`); only the
 * recorded `planner_parity_report` summary is capped.
 *  - `notCompared`: the count; `notComparedByReason`: every reason with its count.
 *  - `driftByCheck`: drifted learners per check (every check present), plus 1 per check that has a global finding.
 *  - `informational`: never drift (T11 `restDayResets`, T11 legacy ledger anomalies, T7 post-seal rows, K4 classes).
 *  - `learners[].status`: `CLEAN` / `DRIFT` / `NOT_COMPARED`; `notComparedReason` set iff NOT_COMPARED; DRIFT iff a
 *    finding; `ledger` / `sealed` / `replay` / `program` present iff the learner was compared.
 */
export interface PlannerParityReportJson {
  report: typeof PARITY_REPORT_ID;
  verdict: (typeof PARITY_VERDICTS)[number];
  consumer: string;
  runKey: string;
  asOf: string;
  legacyLearners: number;
  compared: number;
  notCompared: number;
  notComparedByReason: Record<(typeof NOT_COMPARED_REASONS)[number], number>;
  driftedLearners: number;
  driftByCheck: Record<(typeof K_FINDING_CHECKS)[number], number>;
  globalFindings: PlannerParityFindingJson[];
  program: { corpusSha256: string; cases: number; mismatches: number };
  informational: { restDayResets: number; legacyLedgerAnomalies: number; postSealChanges: number; carryReplayed: number; reconcileReplayed: number; program: Record<string, number> };
  learners: Array<{
    userId: string;
    status: "CLEAN" | "DRIFT" | "NOT_COMPARED";
    notComparedReason: (typeof NOT_COMPARED_REASONS)[number] | null;
    appliedPosition: number | null;
    pagePosition: number;
    incidents: number;
    findings: PlannerParityFindingJson[];
    ledger: Record<string, unknown> | null;
    sealed: Record<string, unknown> | null;
    replay: Record<string, unknown> | null;
    program: (typeof PROGRAM_CLASSES)[number] | null;
  }>;
}

// ---------------------------------------------------------------------------------------------------------------------
// The W8-X report contract (W8-X writes it; W8-G reads it from the index)
// ---------------------------------------------------------------------------------------------------------------------

export const W8X_REPORT_SCHEMA = "kpss.w8x-planner-shadow-e2e-report.v1";

/** The K parity runs W8-X performs, by role (§4 W8-X): the CLEAN run and the superuser-corrupted mirror row bite. */
export const PARITY_RUN_ROLES = ["live-clean", "corrupted-mirror"] as const;
export type ParityRunRole = (typeof PARITY_RUN_ROLES)[number];

/**
 * What W8-X writes to `<W8_X_EVIDENCE_DIR>/x-report.json`. Ids, counts and digests only (no row value).
 *  - `learners`: the seeded learners by kind (§4 W8-X: 3 attributed, 1 `NoBaseline`, 1 `INELIGIBLE`).
 *  - `backfill`: H's runner summary at the mid-point (completed checkpoints and rejections by reason).
 *  - `learnerHome`: `{ [userId]: sha256 }` of read-api learner-home with the platform relay on, and of the control run
 *    without it (byte-identical required; W8-G compares the digests itself, never an "equal" boolean).
 *  - `relayDisabled`: the relay-disabled run: platform deliveries written, and `{ [userId]: sha256 }` of the legacy
 *    outputs (planner GET bodies) with and without the relay (identical required).
 *  - `classified`: what X seeded that must classify, never drift: post-seal changes, import ledger anomalies, and the
 *    rest-day step's `REST_DAY` links counted in each ledger.
 *  - `parityRuns`: each role → the evidence-relative path of K's JSON report of that run (e.g. `w8x/k-live-clean.json`).
 */
export interface W8XReport {
  schema: typeof W8X_REPORT_SCHEMA;
  learners: { attributed: string[]; noBaseline: string[]; ineligible: string[] };
  backfill: { completedCheckpoints: number; rejected: Record<"NO_BASELINE" | "ELIGIBILITY_NOT_ESTABLISHED" | "INELIGIBLE" | "INTEGRITY_VIOLATION", number> };
  learnerHome: { withRelay: Record<string, string>; controlWithoutRelay: Record<string, string> };
  relayDisabled: { platformDeliveries: number; legacyOutputs: { withRelay: Record<string, string>; withoutRelay: Record<string, string> } };
  classified: { postSealChanges: number; ledgerAnomalies: number; restDayLinks: { legacy: number; spring: number } };
  parityRuns: Record<ParityRunRole, string>;
  /** Every part of the e2e that did not run; must be empty (T17: no skip is evidence). */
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
  /** A live-PG17 lane file (T17; any `describe.skipIf(!W8_LIVE_PG_REQUIRED)` block): gets the two lane variables in its child env, and only it. */
  readonly livePg?: boolean;
  /** The W8-X e2e: gets `W8_X_EVIDENCE_DIR` in its child env, and only it. */
  readonly xEvidence?: boolean;
}

const PL_TESTS = "services/planner-api/src/__tests__";
const CON_TESTS = "packages/contracts/src/__tests__";

/** The Wave 8 vitest list: the targeted vitest files of every W8 slice, L and Q, the isolation-edited planner suites and the W3-F fence. */
export const VITEST_EVIDENCE: readonly VitestEvidenceSpec[] = [
  // W3-F fence (its only Wave 8 edit is W8-C's allow-list entries; red = gate FAIL)
  { name: "selected-preparation-contract", file: `${CON_TESTS}/selected-preparation-contract.test.ts`, producerSlice: "W3-F" },
  // W8-L legacy characterization golden (unmodified since W8-L's commit)
  { name: "w8-planner-legacy-golden", file: `${PL_TESTS}/w8-planner-legacy-golden.test.ts`, producerSlice: "W8-L" },
  { name: "w8-planner-call-inventory", file: "src/test/w8-planner-call-inventory.test.ts", producerSlice: "W8-L" },
  // W8-Q differential corpus + canonical program resource
  { name: "planner-differential-corpus", file: `${PL_TESTS}/planner-differential-corpus.test.ts`, producerSlice: "W8-Q" },
  // W8-C contracts
  { name: "planner-program-day-state-changed-contract", file: `${CON_TESTS}/planner-program-day-state-changed-contract.test.ts`, producerSlice: "W8-C" },
  { name: "planner-task-state-changed-contract", file: `${CON_TESTS}/planner-task-state-changed-contract.test.ts`, producerSlice: "W8-C" },
  { name: "planner-row-digest", file: `${CON_TESTS}/planner-row-digest.test.ts`, producerSlice: "W8-C" },
  { name: "planner-baseline-snapshot", file: `${CON_TESTS}/planner-baseline-snapshot.test.ts`, producerSlice: "W8-C" },
  // W8-B baseline route, ceiling, legacy-values projection, the two table-list edits
  { name: "planner-legacy-values", file: `${PL_TESTS}/planner-legacy-values.test.ts`, producerSlice: "W8-B", livePg: true },
  { name: "planner-baseline-route", file: `${PL_TESTS}/planner-baseline-route.test.ts`, producerSlice: "W8-B" },
  { name: "planner-baseline-ceiling", file: `${PL_TESTS}/planner-baseline-ceiling.test.ts`, producerSlice: "W8-B" },
  { name: "planner-baseline.live-pg", file: `${PL_TESTS}/planner-baseline.live-pg.test.ts`, producerSlice: "W8-B", livePg: true },
  { name: "w8-learner-home-unaffected", file: "services/read-api/src/__tests__/w8-learner-home-unaffected.test.ts", producerSlice: "W8-B" },
  { name: "planner-baseline-caller-ceiling", file: "packages/service-core/src/__tests__/planner-baseline-caller-ceiling.test.ts", producerSlice: "W8-B" },
  { name: "planner-day-source-producer", file: `${PL_TESTS}/planner-day-source-producer.test.ts`, producerSlice: "W8-B/W8-P (isolation edits)" },
  { name: "planner-cutover", file: "src/test/planner-cutover.test.ts", producerSlice: "W8-B (table-list edit)" },
  // W8-P producer facts
  { name: "planner-fact-producer", file: `${PL_TESTS}/planner-fact-producer.test.ts`, producerSlice: "W8-P" },
  { name: "planner-fact-legacy-values", file: `${PL_TESTS}/planner-fact-legacy-values.test.ts`, producerSlice: "W8-P", livePg: true },
  { name: "planner-fact-write-path-scan", file: `${PL_TESTS}/planner-fact-write-path-scan.test.ts`, producerSlice: "W8-P" },
  { name: "planner-fact-producer.live-pg", file: `${PL_TESTS}/planner-fact-producer.live-pg.test.ts`, producerSlice: "W8-P", livePg: true },
  // W8-T platform relay (off by default) + the relay suite it must keep green
  { name: "platform-outbox-relay", file: `${PL_TESTS}/platform-outbox-relay.test.ts`, producerSlice: "W8-T" },
  { name: "platform-relay-config", file: `${PL_TESTS}/platform-relay-config.test.ts`, producerSlice: "W8-T" },
  { name: "platform-outbox-relay.live-pg", file: `${PL_TESTS}/platform-outbox-relay.live-pg.test.ts`, producerSlice: "W8-T", livePg: true },
  { name: "planner-day-source-relay", file: `${PL_TESTS}/planner-day-source-relay.test.ts`, producerSlice: "W8-P/W8-T (isolation edits)" },
  // W8-K independent TS recomputation of checks 1–3
  { name: "w8-planner-reconciliation-independent", file: "src/test/w8-planner-reconciliation-independent.test.ts", producerSlice: "W8-K" },
  // W8-N writer fence drill + carry-ledger census (PG17)
  { name: "w8-planner-fence", file: "src/test/w8-planner-fence.test.ts", producerSlice: "W8-N", livePg: true },
  { name: "w8-carry-ledger-census", file: "src/test/w8-carry-ledger-census.test.ts", producerSlice: "W8-N", livePg: true },
  // W8-X cross-runtime e2e (real planner-api on PG17; writes x-report.json + K's parity reports into W8_X_EVIDENCE_DIR)
  { name: "w8-planner-shadow-e2e", file: "src/test/w8-planner-shadow-e2e.test.ts", producerSlice: "W8-X", livePg: true, xEvidence: true },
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

/** Producer slice of the Spring test classes W8-G cites (everything else is the pre-existing Spring suite). */
export const SPRING_CLASS_PRODUCERS: Readonly<Record<string, string>> = {
  "dev.kpssos.platform.foundation.migration.MigrationHistoryImmutabilityTest": "W1 (immutability; V020 pin W8-G)",
  "dev.kpssos.platform.PreparationTransportFenceTest": "W3-F",
  "dev.kpssos.platform.SpringFoundationBoundaryTest": "W1 (planner rules W8-A)",
  "dev.kpssos.platform.PlannerCompositionSeamBiteTest": "W8-A",
  "dev.kpssos.platform.planner.PlannerSchemaIT": "W8-A",
  "dev.kpssos.platform.planner.PlannerPrivilegeIT": "W8-A",
  "dev.kpssos.platform.planner.PlannerArchTest": "W8-A",
  "dev.kpssos.platform.app.it.PlannerDefaultBootIT": "W8-A",
  "dev.kpssos.platform.app.it.PlannerAppIT": "W8-A",
  "dev.kpssos.platform.planner.domain.legacy.LegacyCorpusTest": "W8-D",
  "dev.kpssos.platform.planner.domain.legacy.LegacyGoldenReplayTest": "W8-D",
  "dev.kpssos.platform.planner.domain.ledger.CarryLedgerTest": "W8-D",
  "dev.kpssos.platform.planner.domain.program.ProgramSliceV1Test": "W8-D",
  "dev.kpssos.platform.planner.domain.digest.PlannerRowDigestGoldenTest": "W8-D",
  "dev.kpssos.platform.planner.domain.digest.BaselineRowStatesGoldenTest": "W8-D",
  "dev.kpssos.platform.planner.persistence.PlannerStoresIT": "W8-E",
  "dev.kpssos.platform.planner.backfill.PlannerBackfillIT": "W8-E",
  "dev.kpssos.platform.planner.backfill.PlannerBackfillIntegrityTest": "W8-E",
  "dev.kpssos.platform.app.it.Wave8CompositionAppIT": "W8-H",
  "dev.kpssos.platform.app.it.Wave8DefaultBootIT": "W8-H",
  "dev.kpssos.platform.app.planner.parity.PlannerParityCliIT": "W8-K",
};

/** Producer slice by package prefix (classes whose exact names their R2 slice fixes). */
export const SPRING_PACKAGE_PRODUCERS: ReadonlyArray<readonly [string, string]> = [
  ["dev.kpssos.platform.planner.shadow.", "W8-F"],
  ["dev.kpssos.platform.planner.application.", "W8-F"],
  ["dev.kpssos.platform.planner.parity.", "W8-K"],
  ["dev.kpssos.platform.app.planner.parity.", "W8-K"],
  ["dev.kpssos.platform.app.planner.", "W8-H"],
  ["dev.kpssos.platform.planner.domain.", "W8-D"],
  ["dev.kpssos.platform.planner.persistence.", "W8-E"],
  ["dev.kpssos.platform.planner.backfill.", "W8-E"],
  ["dev.kpssos.platform.planner.", "W8-A"],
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

/** The kind of a file W8-X wrote under `w8x/`: its report by name, K's reports by their `report` id, anything else an artifact. */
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

/** Names (never values) of the `W8_*` variables an env file defines. */
export function w8VariablesDefinedIn(envFileText: string): string[] {
  const found = new Set<string>();
  for (const raw of envFileText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw);
    if (m && W8_VARIABLE_PATTERN.test(m[1]!)) found.add(m[1]!);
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
export function extractW8GovernanceState(boundaryScriptText: string | null, contextsText: string | null, sourceCommit: string): GovernanceState {
  const state = extractGovernanceState(boundaryScriptText, contextsText, sourceCommit);
  return { schema: GOVERNANCE_STATE_SCHEMA, sourceCommit, migrationGovernance: state.migrationGovernance, migrationContexts: state.migrationContexts, problems: state.problems };
}

// --- W8-L integrity snapshot ----------------------------------------------------------------------------------------------

export interface LIntegrityState {
  schema: typeof L_INTEGRITY_SCHEMA;
  lCommit: string;
  evidenceCommit: string;
  /** True iff W8-L's commit is an ancestor of (or equal to) `evidenceCommit`. */
  lCommitIsAncestor: boolean;
  files: Array<{ path: string; atLCommitSha256: string | null; atEvidenceSha256: string | null; unchanged: boolean }>;
  problems: string[];
}

export function extractLIntegrity(
  show: (rev: string, file: string) => string | null,
  isAncestor: (ancestor: string, descendant: string) => boolean,
  evidenceCommit: string,
  lCommit: string = W8L_COMMIT,
  files: readonly string[] = W8L_FILES,
): LIntegrityState {
  const problems: string[] = [];
  const ancestor = isAncestor(lCommit, evidenceCommit);
  if (!ancestor) problems.push(`W8-L's commit ${lCommit} is not an ancestor of evidenceCommit ${evidenceCommit}`);
  const out: LIntegrityState["files"] = [];
  for (const file of files) {
    const atL = show(lCommit, file);
    const atE = show(evidenceCommit, file);
    const atLSha = atL === null ? null : sha256Hex(atL);
    const atESha = atE === null ? null : sha256Hex(atE);
    if (atL === null) problems.push(`${file} does not exist at W8-L's commit ${lCommit}`);
    if (atE === null) problems.push(`${file} does not exist at evidenceCommit`);
    const unchanged = atLSha !== null && atLSha === atESha;
    if (atLSha !== null && atESha !== null && !unchanged) problems.push(`${file} changed after W8-L's commit`);
    out.push({ path: file, atLCommitSha256: atLSha, atEvidenceSha256: atESha, unchanged });
  }
  return { schema: L_INTEGRITY_SCHEMA, lCommit, evidenceCommit, lCommitIsAncestor: ancestor, files: out, problems };
}

// --- V020 pin snapshot ----------------------------------------------------------------------------------------------------

export interface V020PinState {
  schema: typeof V020_PIN_SCHEMA;
  sourceCommit: string;
  migration: typeof V020_FILE_NAME;
  /** sha256 of the LF-normalised V020 at `sourceCommit` (null when the file is missing). */
  migrationSha256: string | null;
  /** The hex of the `PINNED.put("V020__provision_planner.sql", "<hex>")` row at `sourceCommit` (null when absent). */
  pinnedSha256: string | null;
  /** True iff both exist and are equal. */
  pinned: boolean;
  problems: string[];
}

const V020_PIN_ROW = /PINNED\.put\(\s*"V020__provision_planner\.sql"\s*,\s*"([0-9a-f]{64})"\s*\)/g;

export function extractV020Pin(migrationText: string | null, immutabilityTestText: string | null, sourceCommit: string): V020PinState {
  const problems: string[] = [];
  const migrationSha256 = migrationText === null ? null : sha256Hex(lfNormalise(migrationText));
  if (migrationText === null) problems.push(`${V020_FILE_NAME} does not exist at ${sourceCommit}`);
  let pinnedSha256: string | null = null;
  if (immutabilityTestText === null) problems.push(`MigrationHistoryImmutabilityTest.java does not exist at ${sourceCommit}`);
  else {
    const rows = [...immutabilityTestText.matchAll(V020_PIN_ROW)];
    if (rows.length === 0) problems.push(`MigrationHistoryImmutabilityTest has no V020 pin row at ${sourceCommit} (the pin is committed before the EV)`);
    else if (rows.length > 1) problems.push(`MigrationHistoryImmutabilityTest has ${rows.length} V020 pin rows`);
    else pinnedSha256 = rows[0]![1]!;
  }
  const pinned = migrationSha256 !== null && pinnedSha256 !== null && migrationSha256 === pinnedSha256;
  if (migrationSha256 !== null && pinnedSha256 !== null && !pinned) problems.push(`the V020 pin (${pinnedSha256}) is not the LF-normalised sha256 of V020 (${migrationSha256})`);
  return { schema: V020_PIN_SCHEMA, sourceCommit, migration: V020_FILE_NAME, migrationSha256, pinnedSha256, pinned, problems };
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

/** The base child env: the parent's env with every `W8_*` variable removed. */
export function baseChildEnv(parentEnv: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && !W8_VARIABLE_PATTERN.test(key)) env[key] = value;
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
    { name: SPRING_COMMAND_NAME, producerSlice: "W8 (spring suite)", args: ["scripts/spring.mjs", "test"], env: { ...base }, log: SPRING_LOG_PATH },
    { name: Q_CHECK_COMMAND_NAME, producerSlice: "W8-Q", args: [TSX_CLI_PATH, Q_GENERATOR_PATH, "--check"], env: { ...base }, log: Q_CHECK_LOG_PATH },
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
    const defined = w8VariablesDefinedIn(fs.readFileSync(abs, "utf8"));
    if (defined.length > 0) throw new CollectEvidenceRefusedError(`${envFile} defines ${defined.join(", ")} (vitest-setup loads it); remove it before the evidence run`);
  }
  const specs = options.vitest ?? VITEST_EVIDENCE;
  const names = specs.map((s) => s.name);
  if (new Set(names).size !== names.length) throw new CollectEvidenceRefusedError("duplicate vitest evidence names");
  const missing = specs.filter((spec) => !fs.existsSync(path.join(repoRoot, spec.file))).map((spec) => spec.file);
  if (missing.length > 0) throw new CollectEvidenceRefusedError(`cited test files are missing: ${missing.join(", ")}`);
  for (const required of ["scripts/spring.mjs", Q_GENERATOR_PATH, TSX_CLI_PATH]) {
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
    [GOVERNANCE_STATE_PATH, "governance", "W8-G (governance snapshot)", extractW8GovernanceState(deps.gitShow(evidenceCommit, BOUNDARY_SCRIPT_PATH), deps.gitShow(evidenceCommit, CONTEXTS_PATH), evidenceCommit)],
    [L_INTEGRITY_PATH, "l-integrity", "W8-G (W8-L integrity snapshot)", extractLIntegrity(deps.gitShow, deps.gitIsAncestor, evidenceCommit)],
    [V020_PIN_PATH, "migration-pin", "W8-G (V020 pin snapshot)", extractV020Pin(deps.gitShow(evidenceCommit, V020_PATH), deps.gitShow(evidenceCommit, IMMUTABILITY_TEST_PATH), evidenceCommit)],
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

  // Files W8-X wrote into W8_X_EVIDENCE_DIR (its report + K's parity reports); anything else stray is indexed as an artifact.
  const known = new Set(entries.map((e) => e.path));
  for (const abs of walkFiles(deps.evidenceDir)) {
    const rel = toPosix(path.relative(deps.evidenceDir, abs));
    if (known.has(rel) || rel === INDEX_FILE_NAME || rel.startsWith("vitest/") || rel.startsWith("spring/") || rel.startsWith("commands/")) continue;
    const kind = rel.startsWith(`${X_EVIDENCE_SUBDIR}/`) ? classifyXFile(rel, fs.readFileSync(abs, "utf8")) : "artifact";
    entries.push(makeEntry(deps.evidenceDir, rel, kind === "parity-report" ? "W8-K (via W8-X)" : "W8-X", kind));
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
    // env values are never printed (the live-PG URL carries a password); only the W8 variable names per command
    const printable = plan.map((c) => ({
      name: c.name,
      producerSlice: c.producerSlice,
      argv: ["node", ...c.args],
      log: c.log,
      report: c.report ?? null,
      w8Vars: Object.keys(c.env).filter((v) => W8_VARIABLE_PATTERN.test(v)).sort(),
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

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w8/collect-evidence.ts")) {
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
