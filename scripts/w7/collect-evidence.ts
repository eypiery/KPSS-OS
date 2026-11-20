/**
 * W7-G (WAVE7_EXECUTION_BRIEF §4 "W7-G", §2 T16 adapted from WAVE6 T16) — the ONE Wave 7 evidence run.
 *
 * Runs the T16 command list sequentially as one job on a clean tree and writes `evidence-index.json`, the only evidence
 * input of `scripts/w7/learning-readiness-gate.ts`. Surefire / failsafe XML, vitest JSON and K's parity reports carry no
 * commit, so the index is what binds every cited artifact to `evidenceCommit` and to a tree that was clean (nothing
 * outside `docs/**`) before AND after the run.
 *
 * Steps:
 *  1. refuses to start (exit 2) unless `git status --porcelain` lists nothing outside `docs/**`, `--live-pg-url` names a
 *     LOCAL PostgreSQL (the PG17 lane), neither `.env` nor `.env.local` defines ANY `W7_*` variable (vitest-setup loads
 *     both files, so a value there would leak into every vitest command, T17), and every cited test file exists;
 *  2. records `evidenceCommit = git rev-parse HEAD`;
 *  3. removes the regenerated outputs of a previous run (the evidence directory and every Spring module's
 *     `target/surefire-reports` / `target/failsafe-reports`; all git-ignored build output) so nothing stale is indexed;
 *  4. writes the governance snapshot (`governance/governance-state.json`): the `migrationState` of every
 *     `migrationGovernance` entry of `scripts/check-core-runtime-boundaries.ts` and the `targetProvisioned` of every
 *     `MIGRATION_CONTEXTS` entry of `src/lib/migration/contexts.ts`, both read by AST from `evidenceCommit` (never
 *     imported, never executed), so the gate can check "`learning` stays LEGACY_AUTHORITY, no TARGET_AUTHORITY" from
 *     the index alone;
 *  5. runs `node scripts/spring.mjs test` (9 modules, 10 reactor projects; surefire + failsafe incl. every `Learning*IT`,
 *     `Wave7*AppIT` and `MigrationHistoryImmutabilityTest`), then every cited vitest file on its own
 *     (`vitest run <file> --reporter=verbose --reporter=json --outputFile.json=<evidence>/vitest/<name>.json`; the
 *     verbose reporter is what puts test names and console output, e.g. the W7-X SKIPPED marker, into the log); each
 *     command's combined stdout + stderr goes to `<name>.log` and is indexed as its own `kind: "log"` entry;
 *     `W7_LIVE_PG_REQUIRED=1` and `W7_PROGRESS_LIVE_PG_URL` are set ONLY in the live-PG commands' child env and removed
 *     from every other child env; `W7_X_EVIDENCE_DIR` (= `<evidence>/w7x`) is set ONLY in the W7-X e2e child env —
 *     W7-X writes its own report (`w7x/x-report.json`, schema {@link W7X_REPORT_SCHEMA}) and K's parity JSON reports
 *     there; the index records the lane's host:port, never credentials;
 *  6. copies every module's `TEST-*.xml` into `<evidence>/spring/<module>/<surefire|failsafe>-reports/` and indexes
 *     every file W7-X wrote under `w7x/` (K reports by their `schema`, X's report by its name);
 *  7. re-checks `git status --porcelain` (still nothing outside `docs/**`: no test mutated a tracked file) and writes
 *     `evidence-index.json = {evidenceCommit, porcelainAtStart, porcelainAtEnd, entries: [{path, sha256, producerSlice,
 *     kind, tests, skipped, failures}]}` (plus the command list with exit codes).
 *
 * Exit: 0 = every command passed and the tree stayed clean; 1 = a command failed, a report is missing or the end porcelain
 * is dirty (the index is still written, so the gate FAILs on it); 2 = refused before anything ran.
 *
 * Usage (lead only, R3 tail, after W7-X, W7-N and W7-G committed all their code and W7-G's V019 pin row):
 *   npx tsx scripts/w7/collect-evidence.ts --live-pg-url postgresql://<user>:<pw>@127.0.0.1:54371/<db> [--evidence-dir <dir>]
 *   npx tsx scripts/w7/collect-evidence.ts --live-pg-url <url> --plan    # prints the command plan, runs nothing
 */

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isDocsPath, parseJUnitXml, parseVitestReport, porcelainLinePaths, porcelainOutsideDocs, sha256Hex, toPosix } from "../w6/collect-evidence";

export { isDocsPath, parseJUnitXml, parseVitestReport, porcelainLinePaths, porcelainOutsideDocs, sha256Hex, toPosix };

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** Git-ignored (`services/spring-platform/.gitignore` `**\/target/`); a repo-root `evidence/` folder is NOT ignored. */
export const EVIDENCE_DIR_REL = "services/spring-platform/platform-app/target/w7-evidence";
export const INDEX_FILE_NAME = "evidence-index.json";
export const INDEX_VERSION = 1;
export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

/** `services/spring-platform/pom.xml` `<modules>` (9 modules; 10 reactor projects with the parent). */
export const SPRING_MODULES = [
  "platform-foundation",
  "platform-account",
  "platform-curriculum",
  "platform-exam-catalog",
  "platform-preparation",
  "platform-knowledge-engine",
  "platform-question-bank",
  "platform-learning",
  "platform-app",
] as const;
export type SpringModule = (typeof SPRING_MODULES)[number];
export type SpringReport = "surefire" | "failsafe";

/** The two W7 live-PG lane variables (T17); set only in the live-PG commands' child env. */
export const LIVE_PG_REQUIRED_VAR = "W7_LIVE_PG_REQUIRED";
export const LIVE_PG_URL_VAR = "W7_PROGRESS_LIVE_PG_URL";
/** The W7-X evidence directory variable; set only in the W7-X e2e child env. */
export const X_EVIDENCE_DIR_VAR = "W7_X_EVIDENCE_DIR";
/** Every `W7_*` variable is removed from every child env unless this run sets it for that command. */
export const W7_VARIABLE_PATTERN = /^W7_/;

export const SPRING_COMMAND_NAME = "spring-test";
export const SPRING_LOG_PATH = "spring/spring-test.log";
export const GOVERNANCE_STATE_PATH = "governance/governance-state.json";
export const GOVERNANCE_STATE_SCHEMA = "kpss.w7-governance-state.v1";
/** Evidence-relative directory W7-X writes into (its report + K's parity JSON reports). */
export const X_EVIDENCE_SUBDIR = "w7x";
/** W7-X's own report, evidence-relative. */
export const X_REPORT_PATH = `${X_EVIDENCE_SUBDIR}/x-report.json`;
/** `LearningParityReport.SCHEMA` (platform-learning `parity/LearningParityReport.java`). */
export const PARITY_REPORT_SCHEMA = "kpss.learning-parity-report.v1";
export const BOUNDARY_SCRIPT_PATH = "scripts/check-core-runtime-boundaries.ts";
export const CONTEXTS_PATH = "src/lib/migration/contexts.ts";

// ---------------------------------------------------------------------------------------------------------------------
// The W7-X report contract (W7-X writes it; W7-G reads it from the index)
// ---------------------------------------------------------------------------------------------------------------------

export const W7X_REPORT_SCHEMA = "kpss.w7x-learning-shadow-e2e-report.v1";

/** The three historical-snapshot routes of §4 W7-X (capture A / B / C), by stable key. */
export const SNAPSHOT_ROUTES = ["preparation.baseline", "preparation.selected", "read-api.learner-home"] as const;
export type SnapshotRoute = (typeof SNAPSHOT_ROUTES)[number];
/** The two Spring Preparation routes (byte-identical to capture A for EVERY learner in capture C). */
export const PREPARATION_ROUTES: readonly SnapshotRoute[] = ["preparation.baseline", "preparation.selected"];
export const LEARNER_HOME_ROUTE: SnapshotRoute = "read-api.learner-home";

/** The K parity runs W7-X performs, by role (§4 W7-X). */
export const PARITY_RUN_ROLES = ["live-clean", "sequence-gap", "injected-drift", "blocked-no-seal", "blocked-not-ready", "fixture-a-clean"] as const;
export type ParityRunRole = (typeof PARITY_RUN_ROLES)[number];

/**
 * What W7-X writes to `<W7_X_EVIDENCE_DIR>/x-report.json`. Ids and digests only (no row value). Each capture is
 * `{ [userId]: { [route]: sha256 hex of the W7-B-normalised response body } }`; W7-G compares the digests itself (it never
 * trusts an "equal" boolean). `parityRuns` maps each role to the evidence-relative path of K's JSON report of that run
 * (e.g. `w7x/k-live-clean.json`), written by `LearningParityCli --out`.
 */
export interface W7XReport {
  schema: typeof W7X_REPORT_SCHEMA;
  seededLearners: { count: number; ids: string[] };
  activeSet: string[];
  controlSet: string[];
  backfill: { parked: number; skipped: number; quarantined: number; completedCheckpoints: number };
  historicalSnapshot: { captures: { A: Record<string, Record<string, string>>; B: Record<string, Record<string, string>>; C: Record<string, Record<string, string>> } };
  /** The N:1 untouched-fan-in-topic case of the fixture-(a) run, or null when the run had none (the gate then FAILs). */
  untouchedFanInCase: { userId: string; conceptId: string; topicKey: string } | null;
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
  /** A live-PG17 lane file (T17; any `describe.skipIf(!W7_LIVE_PG_REQUIRED)` block): gets the two lane variables in its child env, and only it. */
  readonly livePg?: boolean;
  /** The W7-X e2e: gets `W7_X_EVIDENCE_DIR` in its child env, and only it. */
  readonly xEvidence?: boolean;
}

const PA_TESTS = "services/progress-api/src/__tests__";
const CON_TESTS = "packages/contracts/src/__tests__";

/** The T16 vitest list: the targeted vitest files of every W7 slice, plus the W3-F fence. */
export const VITEST_EVIDENCE: readonly VitestEvidenceSpec[] = [
  // W3-F fence (unchanged in Wave 7; red = gate FAIL)
  { name: "selected-preparation-contract", file: `${CON_TESTS}/selected-preparation-contract.test.ts`, producerSlice: "W3-F" },
  // W7-C contracts
  { name: "topic-progress-changed-contract", file: `${CON_TESTS}/topic-progress-changed-contract.test.ts`, producerSlice: "W7-C" },
  { name: "wrong-answer-changed-contract", file: `${CON_TESTS}/wrong-answer-changed-contract.test.ts`, producerSlice: "W7-C" },
  { name: "sr-review-recorded-contract", file: `${CON_TESTS}/sr-review-recorded-contract.test.ts`, producerSlice: "W7-C" },
  { name: "study-session-state-changed-contract", file: `${CON_TESTS}/study-session-state-changed-contract.test.ts`, producerSlice: "W7-C" },
  { name: "sr-item-state-changed-contract", file: `${CON_TESTS}/sr-item-state-changed-contract.test.ts`, producerSlice: "W7-C" },
  { name: "learning-text-digest", file: `${CON_TESTS}/learning-text-digest.test.ts`, producerSlice: "W7-C" },
  { name: "learning-baseline-snapshot", file: `${CON_TESTS}/learning-baseline-snapshot.test.ts`, producerSlice: "W7-C" },
  // W7-B read path, baseline query, golden
  { name: "learning-legacy-values", file: `${PA_TESTS}/learning-legacy-values.test.ts`, producerSlice: "W7-B" },
  { name: "learning-baseline-route", file: `${PA_TESTS}/learning-baseline-route.test.ts`, producerSlice: "W7-B" },
  { name: "learning-baseline-ceiling", file: `${PA_TESTS}/learning-baseline-ceiling.test.ts`, producerSlice: "W7-B" },
  { name: "learning-baseline.live-pg", file: `${PA_TESTS}/learning-baseline.live-pg.test.ts`, producerSlice: "W7-B", livePg: true },
  { name: "w7-progress-read-golden", file: `${PA_TESTS}/w7-progress-read-golden.test.ts`, producerSlice: "W7-B", livePg: true },
  { name: "w7-learner-home-unaffected", file: "services/read-api/src/__tests__/w7-learner-home-unaffected.test.ts", producerSlice: "W7-B" },
  { name: "w7-learning-read-path-inventory", file: "src/test/w7-learning-read-path-inventory.test.ts", producerSlice: "W7-B" },
  { name: "learning-baseline-caller-ceiling", file: "packages/service-core/src/__tests__/learning-baseline-caller-ceiling.test.ts", producerSlice: "W7-B" },
  // W7-D1 / W7-D2 rules (TS mirrors and fixture parity)
  { name: "learning-glk-baseline", file: `${CON_TESTS}/learning-glk-baseline.test.ts`, producerSlice: "W7-D1" },
  { name: "learning-prep-concept-progress", file: `${CON_TESTS}/learning-prep-concept-progress.test.ts`, producerSlice: "W7-D1" },
  { name: "legacy-formula-fixture-parity", file: `${PA_TESTS}/legacy-formula-fixture-parity.test.ts`, producerSlice: "W7-D1" },
  { name: "learning-differential-corpus", file: `${PA_TESTS}/learning-differential-corpus.test.ts`, producerSlice: "W7-D1" },
  { name: "learning-sr-merge", file: `${CON_TESTS}/learning-sr-merge.test.ts`, producerSlice: "W7-D2" },
  // W7-P producer facts
  { name: "learning-fact-producer", file: `${PA_TESTS}/learning-fact-producer.test.ts`, producerSlice: "W7-P" },
  { name: "learning-fact-legacy-values", file: `${PA_TESTS}/learning-fact-legacy-values.test.ts`, producerSlice: "W7-P" },
  { name: "learning-write-path-scan", file: `${PA_TESTS}/learning-write-path-scan.test.ts`, producerSlice: "W7-P" },
  { name: "learning-fact-producer.live-pg", file: `${PA_TESTS}/learning-fact-producer.live-pg.test.ts`, producerSlice: "W7-P", livePg: true },
  // W7-T relay
  { name: "platform-outbox-relay", file: `${PA_TESTS}/platform-outbox-relay.test.ts`, producerSlice: "W7-T" },
  { name: "platform-relay-config", file: `${PA_TESTS}/platform-relay-config.test.ts`, producerSlice: "W7-T" },
  { name: "platform-outbox-relay.live-pg", file: `${PA_TESTS}/platform-outbox-relay.live-pg.test.ts`, producerSlice: "W7-T", livePg: true },
  // W7-K independent TS recomputation
  { name: "w7-learning-reconciliation-independent", file: "src/test/w7-learning-reconciliation-independent.test.ts", producerSlice: "W7-K" },
  // W7-N fence drill, census, worksheet
  { name: "w7-progress-fence", file: "src/test/w7-progress-fence.test.ts", producerSlice: "W7-N", livePg: true },
  { name: "w7-topic-reference-census", file: "src/test/w7-topic-reference-census.test.ts", producerSlice: "W7-N", livePg: true },
  { name: "w7-topic-concept-worksheet", file: "src/test/w7-topic-concept-worksheet.test.ts", producerSlice: "W7-N", livePg: true },
  // W7-X cross-runtime e2e (writes x-report.json + K's parity reports into W7_X_EVIDENCE_DIR)
  { name: "w7-learning-shadow-e2e", file: "src/test/w7-learning-shadow-e2e.test.ts", producerSlice: "W7-X", xEvidence: true },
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

/** Producer slice of the Spring test classes W7-G cites (everything else is the pre-existing Spring suite). */
export const SPRING_CLASS_PRODUCERS: Readonly<Record<string, string>> = {
  "dev.kpssos.platform.foundation.migration.MigrationHistoryImmutabilityTest": "W1 (immutability; V019 pin W7-G)",
  "dev.kpssos.platform.PreparationTransportFenceTest": "W3-F",
  "dev.kpssos.platform.learning.LearningSchemaIT": "W7-A",
  "dev.kpssos.platform.learning.LearningPrivilegeIT": "W7-A",
  "dev.kpssos.platform.learning.LearningArchTest": "W7-A",
  "dev.kpssos.platform.app.it.LearningDefaultBootIT": "W7-A",
  "dev.kpssos.platform.app.it.LearningAppIT": "W7-A",
  "dev.kpssos.platform.learning.domain.evidence.LiveEvidenceSetTest": "W7-D1",
  "dev.kpssos.platform.learning.domain.glk.GlkBaselineRuleGoldenTest": "W7-D1",
  "dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRuleGoldenTest": "W7-D1",
  "dev.kpssos.platform.learning.domain.sr.SrMergeGoldenTest": "W7-D2",
  "dev.kpssos.platform.learning.persistence.LearningStoresIT": "W7-E",
  "dev.kpssos.platform.learning.backfill.LearningBackfillIT": "W7-E",
  "dev.kpssos.platform.learning.backfill.LearningBackfillPrivilegeIT": "W7-E",
  "dev.kpssos.platform.learning.backfill.LearningRebaselineIT": "W7-E",
  "dev.kpssos.platform.learning.shadow.LearningShadowConsumerIT": "W7-F",
  "dev.kpssos.platform.learning.shadow.LearningShadowPrivilegeIT": "W7-F",
  "dev.kpssos.platform.learning.shadow.LearningShadowRebaseIT": "W7-F",
  "dev.kpssos.platform.learning.shadow.LearningShadowReplayParityIT": "W7-F",
  "dev.kpssos.platform.app.it.Wave7CompositionAppIT": "W7-H",
  "dev.kpssos.platform.app.it.Wave7DefaultBootIT": "W7-H",
  "dev.kpssos.platform.app.learning.EffectiveMappingSnapshotReaderIT": "W7-H",
  "dev.kpssos.platform.learning.parity.LearningParityReconcilerTest": "W7-K",
  "dev.kpssos.platform.learning.parity.LearningParityIndependentGoldenTest": "W7-K",
  "dev.kpssos.platform.app.learning.parity.LearningParityCliIT": "W7-K",
  "dev.kpssos.platform.app.learning.parity.LearningParityClasspathExportTest": "W7-K",
};

// ---------------------------------------------------------------------------------------------------------------------
// Index shape
// ---------------------------------------------------------------------------------------------------------------------

export type EvidenceKind = "vitest-json" | "log" | "surefire-xml" | "failsafe-xml" | "parity-report" | "x-report" | "governance" | "artifact";
export const EVIDENCE_KINDS: readonly EvidenceKind[] = ["vitest-json", "log", "surefire-xml", "failsafe-xml", "parity-report", "x-report", "governance", "artifact"];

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

/** The kind of a file W7-X wrote under `w7x/`: its report by name, K's reports by their `schema`, anything else an artifact. */
export function classifyXFile(rel: string, text: string): EvidenceKind {
  if (rel === X_REPORT_PATH) return "x-report";
  if (!rel.endsWith(".json")) return "artifact";
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    return json !== null && typeof json === "object" && json.schema === PARITY_REPORT_SCHEMA ? "parity-report" : "artifact";
  } catch {
    return "artifact";
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------------------------------

/** Names (never values) of the `W7_*` variables an env file defines. */
export function w7VariablesDefinedIn(envFileText: string): string[] {
  const found = new Set<string>();
  for (const raw of envFileText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw);
    if (m && W7_VARIABLE_PATTERN.test(m[1]!)) found.add(m[1]!);
  }
  return [...found].sort();
}

export class CollectEvidenceRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CollectEvidenceRefusedError";
  }
}

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (LOCAL_HOSTNAMES.has(host) || host.endsWith(".localhost")) return true;
  return /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host) && host.split(".").every((part) => Number(part) <= 255);
}

/** `host:port` of a LOCAL `postgres://` / `postgresql://` URL; refuses anything else. Never echoes the URL (it carries the password). */
export function livePgHostPort(url: string | undefined): string {
  const refuse = (reason: string): never => {
    throw new CollectEvidenceRefusedError(`--live-pg-url refused: ${reason} (only the LOCAL PG17 lane is allowed)`);
  };
  if (!url || !url.trim()) return refuse("it is missing");
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return refuse("it is not a URL");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") return refuse("it is not a postgres:// URL");
  if (!parsed.hostname || !isLocalHostname(parsed.hostname)) return refuse("it names a non-local host");
  if (parsed.searchParams.has("host") || parsed.searchParams.has("hostaddr")) return refuse("it overrides the host in its query");
  return `${parsed.hostname}:${parsed.port || "5432"}`;
}

// --- governance snapshot (AST only) ----------------------------------------------------------------------------------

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

function unwrap(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isAsExpression(current) || ts.isSatisfiesExpression(current) || ts.isParenthesizedExpression(current) || ts.isTypeAssertionExpression(current)) current = current.expression;
  return current;
}

function nameText(name: ts.PropertyName | undefined): string | null {
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

/** The object literal a top-level `const <name> = { … }` is initialised with, or a problem. */
function topLevelObject(text: string, fileName: string, variable: string): ts.ObjectLiteralExpression | string {
  const source = ts.createSourceFile(fileName, text.replace(/\r\n/g, "\n"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: ts.VariableDeclaration[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) if (ts.isIdentifier(decl.name) && decl.name.text === variable) found.push(decl);
  }
  if (found.length !== 1) return `${fileName}: expected exactly one top-level ${variable}, found ${found.length}`;
  const init = found[0]!.initializer ? unwrap(found[0]!.initializer) : undefined;
  if (!init || !ts.isObjectLiteralExpression(init)) return `${fileName}: ${variable} is not initialised with an object literal`;
  return init;
}

function entryField(entry: ts.ObjectLiteralElementLike, field: string): ts.Expression | null | "missing" {
  if (!ts.isPropertyAssignment(entry)) return null;
  const body = unwrap(entry.initializer);
  if (!ts.isObjectLiteralExpression(body)) return null;
  const props = body.properties.filter((p) => nameText(p.name) === field);
  if (props.length === 0) return "missing";
  if (props.length !== 1 || !ts.isPropertyAssignment(props[0]!)) return null;
  return unwrap(props[0]!.initializer);
}

/** Reads the governance state from the two source texts (AST only; nothing is imported or executed). */
export function extractGovernanceState(boundaryScriptText: string | null, contextsText: string | null, sourceCommit: string): GovernanceState {
  const state: GovernanceState = { schema: GOVERNANCE_STATE_SCHEMA, sourceCommit, migrationGovernance: {}, migrationContexts: {}, problems: [] };
  if (boundaryScriptText === null) state.problems.push(`${BOUNDARY_SCRIPT_PATH} is missing at ${sourceCommit}`);
  else {
    const gov = topLevelObject(boundaryScriptText, BOUNDARY_SCRIPT_PATH, "migrationGovernance");
    if (typeof gov === "string") state.problems.push(gov);
    else {
      for (const entry of gov.properties) {
        const key = nameText(entry.name);
        if (key === null) {
          state.problems.push(`${BOUNDARY_SCRIPT_PATH}: a migrationGovernance entry has a computed or spread name`);
          continue;
        }
        const value = entryField(entry, "migrationState");
        const literal = value !== null && value !== "missing" && (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) ? value.text : null;
        state.migrationGovernance[key] = { migrationState: literal };
      }
    }
  }
  if (contextsText === null) state.problems.push(`${CONTEXTS_PATH} is missing at ${sourceCommit}`);
  else {
    const ctx = topLevelObject(contextsText, CONTEXTS_PATH, "MIGRATION_CONTEXTS");
    if (typeof ctx === "string") state.problems.push(ctx);
    else {
      for (const entry of ctx.properties) {
        const key = nameText(entry.name);
        if (key === null) {
          state.problems.push(`${CONTEXTS_PATH}: a MIGRATION_CONTEXTS entry has a computed or spread name`);
          continue;
        }
        const value = entryField(entry, "targetProvisioned");
        const literal =
          value !== null && value !== "missing" && (value.kind === ts.SyntaxKind.TrueKeyword || value.kind === ts.SyntaxKind.FalseKeyword) ? value.kind === ts.SyntaxKind.TrueKeyword : null;
        state.migrationContexts[key] = { targetProvisioned: literal };
      }
    }
  }
  return state;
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

/** The base child env: the parent's env with every `W7_*` variable removed. */
export function baseChildEnv(parentEnv: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && !W7_VARIABLE_PATTERN.test(key)) env[key] = value;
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
    { name: SPRING_COMMAND_NAME, producerSlice: "W7 (spring suite)", args: ["scripts/spring.mjs", "test"], env: { ...base }, log: SPRING_LOG_PATH },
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
  /** Runs one command; its combined stdout + stderr goes to `absLogPath`; resolves its exit code. */
  run(command: PlannedCommand, absLogPath: string): Promise<number>;
  now(): string;
  log(message: string): void;
}

export interface CollectOptions {
  livePgUrl: string | undefined;
  parentEnv: Readonly<Record<string, string | undefined>>;
  vitest?: readonly VitestEvidenceSpec[];
  springModules?: readonly SpringModule[];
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

/** The evidence directory is deleted and recreated by the run, so it must sit inside a Spring module's git-ignored `target/`. */
export function assertEvidenceDirIsBuildOutput(repoRoot: string, evidenceDir: string): void {
  const rel = toPosix(path.relative(repoRoot, evidenceDir));
  if (!/^services\/spring-platform\/platform-[a-z-]+\/target\/[^/.][^/]*(\/[^/.][^/]*)*$/.test(rel)) {
    throw new CollectEvidenceRefusedError(`the evidence directory must be inside services/spring-platform/<module>/target/ (got ${rel || "."})`);
  }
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
    const defined = w7VariablesDefinedIn(fs.readFileSync(abs, "utf8"));
    if (defined.length > 0) throw new CollectEvidenceRefusedError(`${envFile} defines ${defined.join(", ")} (vitest-setup loads it); remove it before the evidence run`);
  }
  const specs = options.vitest ?? VITEST_EVIDENCE;
  const names = specs.map((s) => s.name);
  if (new Set(names).size !== names.length) throw new CollectEvidenceRefusedError("duplicate vitest evidence names");
  const missing = specs.filter((spec) => !fs.existsSync(path.join(repoRoot, spec.file))).map((spec) => spec.file);
  if (missing.length > 0) throw new CollectEvidenceRefusedError(`cited test files are missing: ${missing.join(", ")}`);
  if (!fs.existsSync(path.join(repoRoot, "scripts/spring.mjs"))) throw new CollectEvidenceRefusedError("scripts/spring.mjs is missing");
}

export async function collectEvidence(options: CollectOptions, deps: CollectDeps): Promise<{ exitCode: number; index: EvidenceIndex | null }> {
  const modules = options.springModules ?? SPRING_MODULES;
  const porcelainAtStart = deps.gitPorcelain();
  try {
    preflight(deps.repoRoot, options, porcelainAtStart, deps.evidenceDir);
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
  for (const sub of ["vitest", "spring", "governance", X_EVIDENCE_SUBDIR]) fs.mkdirSync(path.join(deps.evidenceDir, sub), { recursive: true });

  const commands: EvidenceCommandRecord[] = [];
  const entries: EvidenceEntry[] = [];
  let failed = false;

  // The governance snapshot, read by AST from evidenceCommit.
  const governance = extractGovernanceState(deps.gitShow(evidenceCommit, BOUNDARY_SCRIPT_PATH), deps.gitShow(evidenceCommit, CONTEXTS_PATH), evidenceCommit);
  if (governance.problems.length > 0) {
    failed = true;
    deps.log(`collect-evidence: governance snapshot problems: ${governance.problems.join("; ")}`);
  }
  fs.writeFileSync(path.join(deps.evidenceDir, GOVERNANCE_STATE_PATH), `${JSON.stringify(governance, null, 2)}\n`);
  entries.push(makeEntry(deps.evidenceDir, GOVERNANCE_STATE_PATH, "W7-G (governance snapshot)", "governance"));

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
            const rel = springXmlPath(springModule, report, fqcn);
            fs.mkdirSync(path.dirname(path.join(deps.evidenceDir, rel)), { recursive: true });
            fs.copyFileSync(path.join(dir, file), path.join(deps.evidenceDir, rel));
            entries.push(makeEntry(deps.evidenceDir, rel, SPRING_CLASS_PRODUCERS[fqcn] ?? "spring suite", `${report}-xml`));
          }
        }
      }
    }
  }

  // Files W7-X wrote into W7_X_EVIDENCE_DIR (its report + K's parity reports); anything else stray is indexed as an artifact.
  const known = new Set(entries.map((e) => e.path));
  for (const abs of walkFiles(deps.evidenceDir)) {
    const rel = toPosix(path.relative(deps.evidenceDir, abs));
    if (known.has(rel) || rel === INDEX_FILE_NAME || rel.startsWith("vitest/") || rel.startsWith("spring/")) continue;
    const kind = rel.startsWith(`${X_EVIDENCE_SUBDIR}/`) ? classifyXFile(rel, fs.readFileSync(abs, "utf8")) : "artifact";
    entries.push(makeEntry(deps.evidenceDir, rel, kind === "parity-report" ? "W7-K (via W7-X)" : "W7-X", kind));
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

export function gitPorcelainLines(repoRoot: string): string[] {
  const out = execFileSync("git", ["-c", "core.quotepath=off", "status", "--porcelain=v1", "--untracked-files=all"], { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.split(/\r?\n/).filter((line) => line.trim() !== "");
}

export function gitHeadCommit(repoRoot: string): string {
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim();
}

export function gitShowFile(repoRoot: string, rev: string, file: string): string | null {
  try {
    return execFileSync("git", ["show", `${rev}:${file}`], { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    return null;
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
    // env values are never printed (the live-PG URL carries a password); only the W7 variable names per command
    const printable = plan.map((c) => ({
      name: c.name,
      producerSlice: c.producerSlice,
      argv: ["node", ...c.args],
      log: c.log,
      report: c.report ?? null,
      w7Vars: Object.keys(c.env).filter((v) => W7_VARIABLE_PATTERN.test(v)).sort(),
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
      run: (command, absLog) => runNode(REPO_ROOT, command, absLog),
      now: () => new Date().toISOString(),
      log: (message) => process.stderr.write(`${message}\n`),
    },
  );
  return exitCode;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w7/collect-evidence.ts")) {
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
