/**
 * W6-G (WAVE6_EXECUTION_BRIEF §4 "W6-G", §2 T16) — the ONE Wave 6 evidence run.
 *
 * Runs the T16 command list sequentially as one job on a clean tree and writes `evidence-index.json`, the only input of
 * `scripts/w6/serving-readiness-gate.ts`. Surefire / failsafe XML and vitest JSON carry no commit, so the index is what
 * binds every cited artifact to `evidenceCommit` and to a tree that was clean (nothing outside `docs/**`) before AND
 * after the run.
 *
 * Steps:
 *  1. refuses to start (exit 2) unless `git status --porcelain` lists nothing outside `docs/**`, `--live-pg-url` names a
 *     LOCAL PostgreSQL (the PG17 lane), neither `.env` nor `.env.local` defines a W6 live-PG lane variable (vitest-setup
 *     loads both files, so a value there would leak into every vitest command), and every cited test file exists;
 *  2. records `evidenceCommit = git rev-parse HEAD`;
 *  3. removes the regenerated outputs of a previous run (the evidence directory and every Spring module's
 *     `target/surefire-reports` / `target/failsafe-reports`; all git-ignored build output) so nothing stale can be indexed;
 *  4. runs `node scripts/spring.mjs test` (all 8 modules, surefire + failsafe), then every cited vitest file on its own
 *     (`vitest run <file> --reporter=verbose --reporter=json --outputFile.json=<evidence>/vitest/<name>.json`; the
 *     verbose reporter is what puts test names and test console output, e.g. the W5-I SKIPPED marker, into the log —
 *     the json reporter alone writes only "JSON report written to …"); each command's combined
 *     stdout + stderr goes to `<name>.log` next to its report and is indexed as its own `kind: "log"` entry;
 *     `W6_LIVE_PG_REQUIRED=1` and `W6_CONTENT_DELIVERY_LIVE_PG_URL` are set ONLY in the live-PG command's child env and
 *     removed from every other child env; the index records the lane's host:port, never credentials;
 *  5. copies every module's `TEST-*.xml` into `<evidence>/spring/<module>/<surefire|failsafe>-reports/`, indexes the
 *     files X's IT wrote into the evidence directory (`delivery-parity.json`, capture JSON);
 *  6. re-checks `git status --porcelain` (still nothing outside `docs/**`: no test mutated a tracked file) and writes
 *     `evidence-index.json = {evidenceCommit, porcelainAtStart, porcelainAtEnd, entries: [{path, sha256, producerSlice,
 *     kind, tests, skipped, failures}]}` (plus the command list with exit codes).
 *
 * Exit: 0 = every command passed and the tree stayed clean; 1 = a command failed, a report is missing or the end porcelain
 * is dirty (the index is still written, so the gate FAILs on it); 2 = refused before anything ran.
 *
 * Usage (lead only, R3 tail, after P, X and G committed all their code):
 *   npx tsx scripts/w6/collect-evidence.ts --live-pg-url postgresql://<user>:<pw>@127.0.0.1:54371/<db> [--evidence-dir <dir>]
 *   npx tsx scripts/w6/collect-evidence.ts --live-pg-url <url> --plan    # prints the command plan, runs nothing
 */

import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** Git-ignored (`services/spring-platform/.gitignore` `**\/target/`); a repo-root `evidence/` folder is NOT ignored. */
export const EVIDENCE_DIR_REL = "services/spring-platform/platform-app/target/w6-evidence";
export const INDEX_FILE_NAME = "evidence-index.json";
export const INDEX_VERSION = 1;
export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

/** `services/spring-platform/pom.xml` `<modules>` (8 modules; 9 reactor projects with the parent). */
export const SPRING_MODULES = [
  "platform-foundation",
  "platform-account",
  "platform-curriculum",
  "platform-exam-catalog",
  "platform-preparation",
  "platform-knowledge-engine",
  "platform-question-bank",
  "platform-app",
] as const;
export type SpringModule = (typeof SPRING_MODULES)[number];
export type SpringReport = "surefire" | "failsafe";

/** The two W6 live-PG lane variables (W6-M's live lane); never defined in `.env` / `.env.local` during the run. */
export const LIVE_PG_REQUIRED_VAR = "W6_LIVE_PG_REQUIRED";
export const LIVE_PG_URL_VAR = "W6_CONTENT_DELIVERY_LIVE_PG_URL";
export const LIVE_PG_LANE_VARS = [LIVE_PG_REQUIRED_VAR, LIVE_PG_URL_VAR] as const;

export const SPRING_COMMAND_NAME = "spring-test";
export const SPRING_LOG_PATH = "spring/spring-test.log";
/** Written by X's driver `parity` step (`--out SP/platform-app/target/w6-evidence/delivery-parity.json`, §4 W6-X). */
export const DELIVERY_PARITY_PATH = "delivery-parity.json";

export interface VitestEvidenceSpec {
  /** Unique entry name; report `vitest/<name>.json`, log `vitest/<name>.log`. */
  readonly name: string;
  /** Repo-relative test file (one file per command, so each entry's counts belong to exactly one file). */
  readonly file: string;
  readonly producerSlice: string;
  /** The W6-M live-PG17 lane: gets the two lane variables in its child env, and only it. */
  readonly livePg?: boolean;
}

const CA_TESTS = "services/content-api/src/__tests__";

/** The T16 vitest list (W6-A, C, K mirror, D, E, F, M incl. the live-PG lane, P, Q, X0 and the W5-I e2e). */
export const VITEST_EVIDENCE: readonly VitestEvidenceSpec[] = [
  { name: "w6-legacy-output-golden", file: `${CA_TESTS}/w6-legacy-output-golden.test.ts`, producerSlice: "W6-A" },
  { name: "generation-library", file: `${CA_TESTS}/generation-library.test.ts`, producerSlice: "W6-A" },
  { name: "generation-writer", file: `${CA_TESTS}/generation-writer.test.ts`, producerSlice: "W6-A" },
  { name: "content-delivery-contracts", file: "packages/contracts/src/__tests__/content-delivery-contracts.test.ts", producerSlice: "W6-C" },
  { name: "publication-read-contracts", file: "packages/contracts/src/__tests__/publication-read-contracts.test.ts", producerSlice: "W6-C" },
  { name: "knowledge-engine-delivery", file: "packages/contracts/src/__tests__/knowledge-engine-delivery.test.ts", producerSlice: "W6-K" },
  { name: "legacy-parity", file: `${CA_TESTS}/legacy-parity.test.ts`, producerSlice: "W6-D" },
  { name: "no-study-content-data-import", file: `${CA_TESTS}/no-study-content-data-import.test.ts`, producerSlice: "W6-D" },
  { name: "store-serving", file: `${CA_TESTS}/store-serving.test.ts`, producerSlice: "W6-D" },
  { name: "g0-schema-conformance", file: `${CA_TESTS}/g0-schema-conformance.test.ts`, producerSlice: "W6-D" },
  { name: "content-api", file: `${CA_TESTS}/content-api.test.ts`, producerSlice: "W6-D" },
  { name: "content-drift", file: "packages/study-content/src/__tests__/content-drift.test.ts", producerSlice: "W6-D" },
  { name: "generation-rollback", file: `${CA_TESTS}/generation-rollback.test.ts`, producerSlice: "W6-E" },
  { name: "delivery-outage", file: `${CA_TESTS}/delivery-outage.test.ts`, producerSlice: "W6-E" },
  { name: "content-api-no-db-fence", file: `${CA_TESTS}/content-api-no-db-fence.test.ts`, producerSlice: "W6-E" },
  { name: "generation-cli", file: `${CA_TESTS}/generation-cli.test.ts`, producerSlice: "W6-E" },
  { name: "delivery-routes", file: `${CA_TESTS}/delivery-routes.test.ts`, producerSlice: "W6-F" },
  { name: "delivery-cache-headers", file: `${CA_TESTS}/delivery-cache-headers.test.ts`, producerSlice: "W6-F" },
  { name: "delivery-leak-scan", file: `${CA_TESTS}/delivery-leak-scan.test.ts`, producerSlice: "W6-F" },
  { name: "content-red-metrics", file: `${CA_TESTS}/content-red-metrics.test.ts`, producerSlice: "W6-F" },
  { name: "platform-backbone-reader", file: `${CA_TESTS}/platform-backbone-reader.test.ts`, producerSlice: "W6-M" },
  { name: "delivery-ready", file: `${CA_TESTS}/delivery-ready.test.ts`, producerSlice: "W6-M" },
  { name: "delivery-materializer", file: `${CA_TESTS}/delivery-materializer.test.ts`, producerSlice: "W6-M" },
  { name: "platform-backbone-reader.live-pg", file: `${CA_TESTS}/platform-backbone-reader.live-pg.test.ts`, producerSlice: "W6-M", livePg: true },
  { name: "delivery-parity", file: `${CA_TESTS}/delivery-parity.test.ts`, producerSlice: "W6-P" },
  { name: "w6-qb-publication-parity-revision", file: "src/test/w6-qb-publication-parity-revision.test.ts", producerSlice: "W6-Q" },
  { name: "w6-content-delivery-driver", file: "src/test/w6-content-delivery-driver.test.ts", producerSlice: "W6-X0" },
  { name: "w5-ke-shadow-e2e", file: "src/test/w5-ke-shadow-e2e.test.ts", producerSlice: "W5-I" },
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

/** Producer slice of the Spring test classes W6-G cites (everything else is the pre-existing Spring suite). */
export const SPRING_CLASS_PRODUCERS: Readonly<Record<string, string>> = {
  "dev.kpssos.platform.knowledgeengine.KnowledgeEnginePrivilegeIT": "W5 (immutability)",
  "dev.kpssos.platform.questionbank.QuestionBankPrivilegeIT": "W5 (immutability)",
  "dev.kpssos.platform.foundation.migration.MigrationHistoryImmutabilityTest": "W1 (immutability)",
  "dev.kpssos.platform.knowledgeengine.delivery.DeliveryProjectionTest": "W6-K",
  "dev.kpssos.platform.knowledgeengine.delivery.DeliveryLeakContractTest": "W6-K",
  "dev.kpssos.platform.knowledgeengine.delivery.PageBlockResolverTest": "W6-K",
  "dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryIT": "W6-S",
  "dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT": "W6-S",
  "dev.kpssos.platform.app.it.QuestionBankLearnerArtifactRouteAppIT": "W6-T",
  "dev.kpssos.platform.questionbank.publication.QuestionBankPublicationParityIT": "W6-Q",
  "dev.kpssos.platform.questionbank.derivation.SecureArtifactCrossRuntimeIT": "W6-Q",
  "dev.kpssos.platform.questionbank.derivation.SecurePlaneOutageIT": "W6-Q",
  "dev.kpssos.platform.app.it.PublicationRelayAppIT": "W6-R",
  "dev.kpssos.platform.app.it.WaveSixPipelineHarnessIT": "W6-X1",
  "dev.kpssos.platform.app.it.WaveSixAuthoringOutageIT": "W6-X",
};

// ---------------------------------------------------------------------------------------------------------------------
// Index shape
// ---------------------------------------------------------------------------------------------------------------------

export type EvidenceKind = "vitest-json" | "log" | "surefire-xml" | "failsafe-xml" | "delivery-parity" | "artifact";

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
  /** The live-PG lane only: host:port of the URL, never credentials. */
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

// ---------------------------------------------------------------------------------------------------------------------
// Pure helpers (shared with the gate)
// ---------------------------------------------------------------------------------------------------------------------

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

export function isDocsPath(p: string): boolean {
  return toPosix(p).startsWith("docs/");
}

function unquoteGitPath(p: string): string {
  const t = p.trim();
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
}

/** Every path a `git status --porcelain=v1` line names (both sides of a rename / copy). */
export function porcelainLinePaths(line: string): string[] {
  const body = line.length > 3 ? line.slice(3) : "";
  if (body === "") return [line];
  return body.split(" -> ").map(unquoteGitPath);
}

/** The porcelain lines that touch anything outside `docs/**` (an empty list = clean for W6 evidence purposes). */
export function porcelainOutsideDocs(lines: readonly string[]): string[] {
  return lines.filter((line) => line.trim() !== "" && porcelainLinePaths(line).some((p) => !isDocsPath(p)));
}

/** Names (never values) of the W6 live-PG lane variables an env file defines. */
export function laneVariablesDefinedIn(envFileText: string): string[] {
  const found = new Set<string>();
  for (const raw of envFileText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw);
    if (m && (LIVE_PG_LANE_VARS as readonly string[]).includes(m[1]!)) found.add(m[1]!);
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

/**
 * `host:port` of a LOCAL `postgres://` / `postgresql://` URL; refuses anything else. Never echoes the URL (it carries the
 * password).
 */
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

// --- vitest JSON ------------------------------------------------------------------------------------------------------

export interface VitestAssertion {
  title: string;
  fullName: string;
  status: string;
}

export interface VitestReportSummary {
  tests: number;
  skipped: number;
  failures: number;
  numPendingTests: number;
  numTodoTests: number;
  numFailedTestSuites: number;
  success: boolean;
  files: string[];
  assertions: VitestAssertion[];
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : Number.NaN;
}

/** Parses a vitest `--reporter=json` report; throws on anything that is not one. */
export function parseVitestReport(text: string): VitestReportSummary {
  const json = JSON.parse(text) as Record<string, unknown>;
  if (json === null || typeof json !== "object" || !Array.isArray(json.testResults)) throw new Error("not a vitest JSON report (no testResults)");
  const total = num(json.numTotalTests);
  const pending = num(json.numPendingTests);
  const todo = num(json.numTodoTests ?? 0);
  const failed = num(json.numFailedTests);
  const failedSuites = num(json.numFailedTestSuites ?? 0);
  if ([total, pending, todo, failed, failedSuites].some(Number.isNaN)) throw new Error("vitest JSON report lacks its numeric counters");
  const files: string[] = [];
  const assertions: VitestAssertion[] = [];
  for (const result of json.testResults as Array<Record<string, unknown>>) {
    files.push(toPosix(String(result?.name ?? "")));
    for (const a of (Array.isArray(result?.assertionResults) ? result.assertionResults : []) as Array<Record<string, unknown>>) {
      assertions.push({ title: String(a?.title ?? ""), fullName: String(a?.fullName ?? ""), status: String(a?.status ?? "") });
    }
  }
  return {
    tests: total,
    skipped: pending + todo,
    failures: failed + failedSuites,
    numPendingTests: pending,
    numTodoTests: todo,
    numFailedTestSuites: failedSuites,
    success: json.success === true,
    files,
    assertions,
  };
}

// --- surefire / failsafe JUnit XML ------------------------------------------------------------------------------------

export type JUnitOutcome = "passed" | "failed" | "skipped" | "flaky";

export interface JUnitCase {
  name: string;
  classname: string;
  outcome: JUnitOutcome;
}

export interface JUnitSummary {
  suiteName: string;
  tests: number;
  skipped: number;
  failures: number;
  cases: JUnitCase[];
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

function xmlAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of raw.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*"([^"]*)"/g)) attrs[m[1]!] = decodeXml(m[2]!);
  return attrs;
}

/**
 * Parses one surefire / failsafe `TEST-*.xml` (a single `<testsuite>`). CDATA and comments are removed first, so captured
 * output can never fake a `<testcase>`. A case with `<failure>`, `<error>`, `<rerunFailure>` or `<rerunError>` failed; one
 * with only `<flakyFailure>` / `<flakyError>` is `flaky` (the gate does not accept it as passed); `<skipped>` is skipped.
 */
export function parseJUnitXml(text: string): JUnitSummary {
  const clean = text.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const suite = /<testsuite\b([^>]*)>/.exec(clean);
  if (!suite) throw new Error("not a JUnit XML report (no <testsuite>)");
  const attrs = xmlAttributes(suite[1]!);
  const tests = Number(attrs.tests);
  const skipped = Number(attrs.skipped ?? 0);
  const failures = Number(attrs.failures ?? 0) + Number(attrs.errors ?? 0);
  if ([tests, skipped, failures].some((n) => !Number.isInteger(n) || n < 0)) throw new Error("JUnit XML <testsuite> lacks valid counters");
  const cases: JUnitCase[] = [];
  for (const m of clean.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const caseAttrs = xmlAttributes(m[1]!);
    const body = m[2] ?? "";
    let outcome: JUnitOutcome = "passed";
    if (/<(failure|error|rerunFailure|rerunError)\b/.test(body)) outcome = "failed";
    else if (/<(flakyFailure|flakyError)\b/.test(body)) outcome = "flaky";
    else if (/<skipped\b/.test(body)) outcome = "skipped";
    cases.push({ name: caseAttrs.name ?? "", classname: caseAttrs.classname ?? "", outcome });
  }
  return { suiteName: attrs.name ?? "", tests, skipped, failures, cases };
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

/** The base child env: the parent's env with both W6 lane variables removed. */
export function baseChildEnv(parentEnv: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && !(LIVE_PG_LANE_VARS as readonly string[]).includes(key)) env[key] = value;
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
    { name: SPRING_COMMAND_NAME, producerSlice: "W6 (spring suite)", args: ["scripts/spring.mjs", "test"], env: { ...base }, log: SPRING_LOG_PATH },
  ];
  for (const spec of options.vitest ?? VITEST_EVIDENCE) {
    const report = vitestReportPath(spec.name);
    const env = { ...base };
    if (spec.livePg) {
      env[LIVE_PG_REQUIRED_VAR] = "1";
      env[LIVE_PG_URL_VAR] = options.livePgUrl;
    }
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

/**
 * The evidence directory is deleted and recreated by the run, so it must sit inside a Spring module's git-ignored
 * `target/` folder (never the repo, never a tracked path).
 */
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
  if (dirty.length > 0) {
    throw new CollectEvidenceRefusedError(`git status --porcelain lists changes outside docs/**: ${dirty.join(" | ")}`);
  }
  livePgHostPort(options.livePgUrl);
  for (const envFile of [".env", ".env.local"]) {
    const abs = path.join(repoRoot, envFile);
    if (!fs.existsSync(abs)) continue;
    const defined = laneVariablesDefinedIn(fs.readFileSync(abs, "utf8"));
    if (defined.length > 0) throw new CollectEvidenceRefusedError(`${envFile} defines ${defined.join(", ")} (vitest-setup loads it); remove it before the evidence run`);
  }
  const missing = (options.vitest ?? VITEST_EVIDENCE).filter((spec) => !fs.existsSync(path.join(repoRoot, spec.file))).map((spec) => spec.file);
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
  fs.mkdirSync(path.join(deps.evidenceDir, "vitest"), { recursive: true });
  fs.mkdirSync(path.join(deps.evidenceDir, "spring"), { recursive: true });

  const plan = buildEvidencePlan({ evidenceDir: deps.evidenceDir, livePgUrl: options.livePgUrl!, parentEnv: options.parentEnv, vitest: options.vitest });
  const commands: EvidenceCommandRecord[] = [];
  const entries: EvidenceEntry[] = [];
  let failed = false;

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
    else failed = true;
    if (command.report) {
      if (fs.existsSync(path.join(deps.evidenceDir, command.report))) entries.push(makeEntry(deps.evidenceDir, command.report, command.producerSlice, "vitest-json", extra));
      else {
        failed = true;
        deps.log(`collect-evidence: ${command.name} wrote no report`);
      }
    }
    if (command.name === SPRING_COMMAND_NAME) {
      // copy every module's surefire / failsafe class report next to the rest of the evidence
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

  // Files X's IT wrote into the evidence directory during the Spring run (delivery-parity.json, capture A/B JSON).
  const known = new Set(entries.map((e) => e.path));
  for (const abs of walkFiles(deps.evidenceDir)) {
    const rel = toPosix(path.relative(deps.evidenceDir, abs));
    if (known.has(rel) || rel === INDEX_FILE_NAME || rel.startsWith("vitest/") || rel.startsWith("spring/")) continue;
    entries.push(makeEntry(deps.evidenceDir, rel, rel === DELIVERY_PARITY_PATH ? "W6-P" : "W6-X", rel === DELIVERY_PARITY_PATH ? "delivery-parity" : "artifact"));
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
    // env values are never printed (the live-PG URL carries a password); only the lane variable names per command
    const printable = plan.map((c) => ({
      name: c.name,
      producerSlice: c.producerSlice,
      argv: ["node", ...c.args],
      log: c.log,
      report: c.report ?? null,
      laneVars: LIVE_PG_LANE_VARS.filter((v) => v in c.env),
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
      run: (command, absLog) => runNode(REPO_ROOT, command, absLog),
      now: () => new Date().toISOString(),
      log: (message) => process.stderr.write(`${message}\n`),
    },
  );
  return exitCode;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w6/collect-evidence.ts")) {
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
