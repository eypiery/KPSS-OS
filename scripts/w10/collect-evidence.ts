/**
 * W10-G (WAVE10_EXECUTION_BRIEF §4 "W10-G", §3.4a, §5) — the ONE Wave 10 evidence run.
 *
 * Runs once on the Wave 10 `evidenceCommit` (in the Wave 10 tail, after DEV_READY(9) = PASS and W10-H's governance-row
 * commit) and writes `evidence-index.json` in the WAVE6/7 T16 format, the only evidence input of
 * `scripts/w10/ai-boundary-gate.ts`. vitest JSON carries no commit, so the index is what binds every cited artifact to
 * `evidenceCommit` and to a tree that was clean (nothing outside `docs/**`) before AND after the run.
 *
 * Steps:
 *  1. refuses to start (exit 2) unless `git status --porcelain` lists nothing outside `docs/**`, `--live-pg-url` names a
 *     LOCAL PostgreSQL (the PG17 lane), neither `.env` nor `.env.local` defines ANY `W10_*` variable (vitest-setup loads
 *     both files, so a value there would leak into every vitest command), the evidence directory is git-ignored build
 *     output, and every cited test file / tool exists;
 *  2. records `evidenceCommit = git rev-parse HEAD`;
 *  3. removes the evidence directory of a previous run (git-ignored build output) so nothing stale is indexed;
 *  4. runs, sequentially, one command at a time:
 *       - `test:boundaries` (`tsx scripts/check-core-runtime-boundaries.ts`),
 *         `contracts:check` (`node contracts/codegen/generate.mjs --check`), and
 *         `curriculum:check` (`tsx scripts/generate-curriculum.ts --check`);
 *       - the FULL vitest suite (`vitest run --reporter=default --reporter=json`; recorded, gated on failures only);
 *       - every cited Wave 10 vitest file on its own (`--reporter=verbose --reporter=json`); W10-P's equivalence test
 *         (`src/test/w10-ai-learner-context-equivalence.test.ts`) gets `W10_LIVE_PG_REQUIRED=1` + `W10_LIVE_PG_URL` in
 *         ITS child env only; every other command has all `W10_*` variables stripped from its child env;
 *     every command's combined stdout + stderr goes to its own log, indexed as a `kind: "log"` entry; the index
 *     records the live-PG lane's host:port, never credentials;
 *  5. re-checks `git status --porcelain` (still nothing outside `docs/**`) and writes `evidence-index.json =
 *     {indexVersion, evidenceCommit, porcelainAtStart, porcelainAtEnd, startedAt, finishedAt, w10Files, commands,
 *     entries}` — `w10Files` is the cited Wave 10 file list the gate scopes its skip check to.
 *
 * Exit: 0 = every command passed and the tree stayed clean; 1 = a command failed, a report/log is missing or the end
 * porcelain is dirty (the index is still written, so the gate FAILs on it); 2 = refused before anything ran.
 *
 * Usage (lead only, Wave 10 tail, after DEV_READY(9) and W10-H governance commit):
 *   npx tsx scripts/w10/collect-evidence.ts --live-pg-url postgresql://<user>:<pw>@127.0.0.1:54371/postgres [--evidence-dir <dir>]
 *   npx tsx scripts/w10/collect-evidence.ts --live-pg-url <url> --plan    # prints the command plan, runs nothing
 */

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CollectEvidenceRefusedError, isDocsPath, livePgHostPort, porcelainLinePaths, porcelainOutsideDocs, sha256Hex, toPosix } from "../w6/collect-evidence";

export { CollectEvidenceRefusedError, isDocsPath, livePgHostPort, porcelainLinePaths, porcelainOutsideDocs, sha256Hex, toPosix };

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** Git-ignored (`services/spring-platform/.gitignore` `**\/target/`), the W6/W7/W8/W11 precedent. */
export const EVIDENCE_DIR_REL = "services/spring-platform/platform-app/target/w10-evidence";
export const INDEX_FILE_NAME = "evidence-index.json";
export const INDEX_VERSION = 1;
export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

/** The W10 live-PG lane variables (brief §3.4a); set ONLY in the live-PG command's child env. */
export const LIVE_PG_REQUIRED_VAR = "W10_LIVE_PG_REQUIRED";
export const LIVE_PG_URL_VAR = "W10_LIVE_PG_URL";
/** Every `W10_*` variable is removed from every child env unless this run sets it for that command. */
export const W10_VARIABLE_PATTERN = /^W10_/;

// ---------------------------------------------------------------------------------------------------------------------
// The cited evidence
// ---------------------------------------------------------------------------------------------------------------------

export interface VitestEvidenceSpec {
  /** Unique entry name; report `vitest/<name>.json`, log `vitest/<name>.log`. */
  readonly name: string;
  /** Repo-relative test file (one file per command, so each entry's counts belong to exactly one file). */
  readonly file: string;
  readonly producerSlice: string;
  /** W10-P's live-PG17 lane (`describe.skipIf(!W10_LIVE_PG_REQUIRED)`): gets the two lane variables in its child env, and only it. */
  readonly livePg?: boolean;
}

const AI = "services/ai-api/src/__tests__";
const RA = "services/read-api/src/__tests__";
const CON = "packages/contracts/src/__tests__";
const SC = "packages/service-core/src/__tests__";

/** The targeted vitest files of every Wave 10 slice plus the §5 governance arch test; the gate's skip scope. */
export const W10_VITEST_EVIDENCE: readonly VitestEvidenceSpec[] = [
  // W10-A1 orchestration port, owner context, parity
  { name: "context-builder", file: `${AI}/context-builder.test.ts`, producerSlice: "W10-A1" },
  { name: "istanbul-clock", file: `${AI}/istanbul-clock.test.ts`, producerSlice: "W10-A1" },
  { name: "orchestration-coach-service", file: `${AI}/orchestration-coach-service.test.ts`, producerSlice: "W10-A1" },
  { name: "w10-orchestration-parity", file: "src/test/w10-orchestration-parity.test.ts", producerSlice: "W10-A1" },
  // W10-D retrieval from published plane only
  { name: "retrieval-index", file: `${AI}/retrieval-index.test.ts`, producerSlice: "W10-D" },
  { name: "retrieval-boundary", file: `${AI}/retrieval-boundary.test.ts`, producerSlice: "W10-D" },
  { name: "retrieval-degrade", file: `${AI}/retrieval-degrade.test.ts`, producerSlice: "W10-D" },
  { name: "w10-retrieval-published-plane", file: "src/test/w10-retrieval-published-plane.test.ts", producerSlice: "W10-D" },
  // W10-E outage isolation regression
  { name: "w10-ai-import-fence", file: "src/test/w10-ai-import-fence.test.ts", producerSlice: "W10-E" },
  { name: "w10-ai-outage-isolation", file: "src/test/w10-ai-outage-isolation.test.ts", producerSlice: "W10-E" },
  // W10-C contracts
  { name: "ai-learner-context-contract", file: `${CON}/ai-learner-context-contract.test.ts`, producerSlice: "W10-C" },
  { name: "ai-tool-invocation-contract", file: `${CON}/ai-tool-invocation-contract.test.ts`, producerSlice: "W10-C" },
  { name: "ai-coach-orchestration-contract", file: `${CON}/ai-coach-orchestration-contract.test.ts`, producerSlice: "W10-C" },
  { name: "answer-key-leak", file: `${CON}/answer-key-leak.test.ts`, producerSlice: "W10-C" },
  { name: "neutral-contracts", file: `${CON}/neutral-contracts.test.ts`, producerSlice: "W10-C" },
  // W10-T tool gateway
  { name: "tool-gateway", file: `${AI}/tool-gateway.test.ts`, producerSlice: "W10-T" },
  { name: "tool-scope-guard", file: `${AI}/tool-scope-guard.test.ts`, producerSlice: "W10-T" },
  { name: "tool-operation-identity", file: `${AI}/tool-operation-identity.test.ts`, producerSlice: "W10-T" },
  { name: "tool-fence", file: `${AI}/tool-fence.test.ts`, producerSlice: "W10-T" },
  // W10-P read-api AI learner-context read model (equivalence runs with live-PG lane)
  { name: "ai-learner-context-read-model", file: `${RA}/ai-learner-context-read-model.test.ts`, producerSlice: "W10-P" },
  { name: "ai-learner-context-route", file: `${RA}/ai-learner-context-route.test.ts`, producerSlice: "W10-P" },
  { name: "read-api-scope-fence", file: `${RA}/scope-fence.test.ts`, producerSlice: "W10-P" },
  { name: "w10-ai-learner-context-equivalence", file: "src/test/w10-ai-learner-context-equivalence.test.ts", producerSlice: "W10-P", livePg: true },
  // W10-A2 coach route, /v1/chat re-host, projection source, ai-scope-fence + existing ai-api suites
  { name: "coach-route", file: `${AI}/coach-route.test.ts`, producerSlice: "W10-A2" },
  { name: "chat-route", file: `${AI}/chat-route.test.ts`, producerSlice: "W10-A2" },
  { name: "context-source-projection", file: `${AI}/context-source-projection.test.ts`, producerSlice: "W10-A2" },
  { name: "ai-scope-fence", file: `${AI}/ai-scope-fence.test.ts`, producerSlice: "W10-A2" },
  { name: "ai-service", file: `${AI}/ai-service.test.ts`, producerSlice: "W10-A2" },
  { name: "ai-safety-close", file: `${AI}/ai-safety-close.test.ts`, producerSlice: "W10-A2" },
  { name: "ai-api-endpoints", file: `${AI}/ai-api-endpoints.test.ts`, producerSlice: "W10-A2" },
  { name: "ai-red-metrics", file: `${AI}/ai-red-metrics.test.ts`, producerSlice: "W10-A2" },
  { name: "ai-persistence-endpoints", file: `${AI}/ai-persistence-endpoints.test.ts`, producerSlice: "W10-A2" },
  { name: "ai-persistence-core-delta", file: `${AI}/ai-persistence-core-delta.test.ts`, producerSlice: "W10-A2" },
  // W10-B Core forwarding behind a flag
  { name: "ai-coach-forwarding", file: "src/app/api/ai-coach/ask/__tests__/forwarding.test.ts", producerSlice: "W10-B" },
  { name: "ai-coach-route-auth", file: "src/app/api/ai-coach/ask/__tests__/route-auth.test.ts", producerSlice: "W10-B" },
  { name: "w10-coach-browser-contract-parity", file: "src/test/w10-coach-browser-contract-parity.test.ts", producerSlice: "W10-B" },
  { name: "edge-lineage-contract", file: "src/lib/api-edge/__tests__/edge-lineage-contract.test.ts", producerSlice: "W10-B" },
  // W10-H ai-api caller ceiling + existing ceiling suites cited in §4 W10-H
  { name: "ai-platform-caller-ceiling", file: `${SC}/ai-platform-caller-ceiling.test.ts`, producerSlice: "W10-H" },
  { name: "progress-ai-caller-ceiling", file: "services/progress-api/src/__tests__/ai-caller-ceiling.test.ts", producerSlice: "W10-H" },
  { name: "exams-ai-caller-ceiling", file: "services/exams-api/src/__tests__/ai-caller-ceiling.test.ts", producerSlice: "W10-H" },
  { name: "settings-ai-caller-ceiling", file: "services/settings-api/src/__tests__/ai-caller-ceiling.test.ts", producerSlice: "W10-H" },
  { name: "planner-ai-caller-ceiling", file: "services/planner-api/src/__tests__/ai-caller-ceiling.test.ts", producerSlice: "W10-H" },
  { name: "exams-projection-caller-ceiling", file: "services/exams-api/src/__tests__/projection-caller-ceiling.test.ts", producerSlice: "W10-H" },
  { name: "progress-snapshot-caller-authorization", file: "services/progress-api/src/__tests__/snapshot-caller-authorization.test.ts", producerSlice: "W10-H" },
  // W10-K projection-first profile
  { name: "w10-projection-first-profile", file: "src/test/w10-projection-first-profile.test.ts", producerSlice: "W10-K" },
  // W10-X cross-service local e2e
  { name: "w10-ai-boundary-e2e", file: "src/test/w10-ai-boundary-e2e.test.ts", producerSlice: "W10-X" },
  // W10-G gate itself
  { name: "w10-ai-boundary-gate", file: "src/test/w10-ai-boundary-gate.test.ts", producerSlice: "W10-G" },
  // §5 arch test §8 unchanged + M8 governance
  { name: "architecture-boundaries", file: "src/test/architecture-boundaries.test.ts", producerSlice: "W10-G (arch test)" },
];

export const TSX_CLI = "node_modules/tsx/dist/cli.mjs";
export const VITEST_CLI = "node_modules/vitest/vitest.mjs";
export const BOUNDARY_SCRIPT = "scripts/check-core-runtime-boundaries.ts";
export const CONTRACTS_GENERATOR = "contracts/codegen/generate.mjs";
export const CURRICULUM_GENERATOR = "scripts/generate-curriculum.ts";

export const BOUNDARIES_COMMAND = "test-boundaries";
export const CONTRACTS_COMMAND = "contracts-check";
export const CURRICULUM_COMMAND = "curriculum-check";
export const FULL_VITEST_COMMAND = "vitest-full";

export function vitestReportPath(name: string): string {
  return `vitest/${name}.json`;
}

export function vitestLogPath(name: string): string {
  return `vitest/${name}.log`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Index shape
// ---------------------------------------------------------------------------------------------------------------------

export type EvidenceKind = "vitest-json" | "log" | "artifact";
export const EVIDENCE_KINDS: readonly EvidenceKind[] = ["vitest-json", "log", "artifact"];

export type CommandKind = "boundaries" | "contracts-check" | "curriculum-check" | "vitest-full" | "vitest-targeted" | "vitest-live-pg";
export const COMMAND_KINDS: readonly CommandKind[] = ["boundaries", "contracts-check", "curriculum-check", "vitest-full", "vitest-targeted", "vitest-live-pg"];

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
  /** The live-PG lane command only: host:port of the URL, never credentials. */
  livePgHostPort?: string;
}

export interface EvidenceCommandRecord {
  name: string;
  kind: CommandKind;
  producerSlice: string;
  exitCode: number;
  log: string;
  /** vitest commands: evidence-relative JSON report path. */
  report?: string;
  /** targeted / live-PG commands: the repo-relative test file. */
  file?: string;
}

export interface W10FileRecord {
  name: string;
  file: string;
  producerSlice: string;
  livePg: boolean;
}

export interface EvidenceIndex {
  indexVersion: number;
  evidenceCommit: string;
  porcelainAtStart: string[];
  porcelainAtEnd: string[];
  startedAt: string;
  finishedAt: string;
  /** The targeted / live-PG W10 file list (the gate's skip scope). */
  w10Files: W10FileRecord[];
  commands: EvidenceCommandRecord[];
  entries: EvidenceEntry[];
}

export function w10FileRecords(specs: readonly VitestEvidenceSpec[] = W10_VITEST_EVIDENCE): W10FileRecord[] {
  return specs.map((s) => ({ name: s.name, file: s.file, producerSlice: s.producerSlice, livePg: s.livePg === true }));
}

// ---------------------------------------------------------------------------------------------------------------------
// vitest JSON (per-file view)
// ---------------------------------------------------------------------------------------------------------------------

export interface VitestFileSummary {
  /** `testResults[].name` as `/`-separated text (vitest writes absolute paths). */
  file: string;
  tests: number;
  passed: number;
  skipped: number;
  failed: number;
  /** The file's own status (`failed` for an import / collect error). */
  status: string;
}

export interface VitestRunSummary {
  numTotalTests: number;
  numPassedTests: number;
  numFailedTests: number;
  numPendingTests: number;
  numTodoTests: number;
  numFailedTestSuites: number;
  success: boolean;
  files: VitestFileSummary[];
}

const SKIP_STATUSES = new Set(["skipped", "pending", "todo", "disabled"]);

function count(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Error(`vitest JSON report: ${field} is not a non-negative integer`);
  return value;
}

/** Parses a vitest `--reporter=json` report; throws on anything that is not one. */
export function parseVitestRun(text: string): VitestRunSummary {
  const json = JSON.parse(text) as Record<string, unknown>;
  if (json === null || typeof json !== "object" || !Array.isArray(json.testResults)) throw new Error("not a vitest JSON report (no testResults)");
  const files: VitestFileSummary[] = [];
  for (const raw of json.testResults as unknown[]) {
    const r = (raw !== null && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const assertions = Array.isArray(r.assertionResults) ? (r.assertionResults as Array<Record<string, unknown>>) : [];
    let passed = 0;
    let skipped = 0;
    let failed = 0;
    for (const a of assertions) {
      const status = String(a?.status ?? "");
      if (status === "passed") passed += 1;
      else if (SKIP_STATUSES.has(status)) skipped += 1;
      else failed += 1;
    }
    files.push({ file: toPosix(String(r.name ?? "")), tests: assertions.length, passed, skipped, failed, status: String(r.status ?? "") });
  }
  return {
    numTotalTests: count(json.numTotalTests, "numTotalTests"),
    numPassedTests: count(json.numPassedTests ?? 0, "numPassedTests"),
    numFailedTests: count(json.numFailedTests, "numFailedTests"),
    numPendingTests: count(json.numPendingTests ?? 0, "numPendingTests"),
    numTodoTests: count(json.numTodoTests ?? 0, "numTodoTests"),
    numFailedTestSuites: count(json.numFailedTestSuites ?? 0, "numFailedTestSuites"),
    success: json.success === true,
    files,
  };
}

/** `{tests, skipped, failures}` of an evidence file from its own bytes (null for non-test kinds). Failed suites count as failures. */
export function countsFor(kind: EvidenceKind, text: string): { tests: number | null; skipped: number | null; failures: number | null } {
  if (kind !== "vitest-json") return { tests: null, skipped: null, failures: null };
  const s = parseVitestRun(text);
  return { tests: s.numTotalTests, skipped: s.numPendingTests + s.numTodoTests, failures: s.numFailedTests + s.numFailedTestSuites };
}

/** True iff a vitest `testResults[].name` (absolute) denotes the repo-relative `file`. */
export function reportNamesFile(reportFile: string, repoRelative: string): boolean {
  const a = toPosix(reportFile).toLowerCase();
  const b = toPosix(repoRelative).toLowerCase();
  return a === b || a.endsWith(`/${b}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------------------------------

/** Names (never values) of the `W10_*` variables an env file defines. */
export function w10VariablesDefinedIn(envFileText: string): string[] {
  const found = new Set<string>();
  for (const raw of envFileText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw);
    if (m && W10_VARIABLE_PATTERN.test(m[1]!)) found.add(m[1]!);
  }
  return [...found].sort();
}

// ---------------------------------------------------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------------------------------------------------

export interface PlannedCommand {
  name: string;
  kind: CommandKind;
  producerSlice: string;
  /** Arguments to `node` (process.execPath), repo-relative script first; no shell. */
  args: string[];
  /** Full child env. */
  env: Record<string, string>;
  /** Evidence-relative log path. */
  log: string;
  /** Evidence-relative vitest JSON report path (vitest commands). */
  report?: string;
  /** Repo-relative test file (targeted / live-PG commands). */
  file?: string;
  livePgHostPort?: string;
}

/** The base child env: the parent's env with every `W10_*` variable removed. */
export function baseChildEnv(parentEnv: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && !W10_VARIABLE_PATTERN.test(key)) env[key] = value;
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
    { name: BOUNDARIES_COMMAND, kind: "boundaries", producerSlice: "W10 (test:boundaries)", args: [TSX_CLI, BOUNDARY_SCRIPT], env: { ...base }, log: `commands/${BOUNDARIES_COMMAND}.log` },
    { name: CONTRACTS_COMMAND, kind: "contracts-check", producerSlice: "W10 (contracts:check)", args: [CONTRACTS_GENERATOR, "--check"], env: { ...base }, log: `commands/${CONTRACTS_COMMAND}.log` },
    { name: CURRICULUM_COMMAND, kind: "curriculum-check", producerSlice: "W10 (curriculum:check)", args: [TSX_CLI, CURRICULUM_GENERATOR, "--check"], env: { ...base }, log: `commands/${CURRICULUM_COMMAND}.log` },
    {
      name: FULL_VITEST_COMMAND,
      kind: "vitest-full",
      producerSlice: "W10 (full vitest)",
      args: [VITEST_CLI, "run", "--reporter=default", "--reporter=json", `--outputFile.json=${path.join(options.evidenceDir, vitestReportPath(FULL_VITEST_COMMAND))}`],
      env: { ...base },
      log: vitestLogPath(FULL_VITEST_COMMAND),
      report: vitestReportPath(FULL_VITEST_COMMAND),
    },
  ];
  for (const spec of options.vitest ?? W10_VITEST_EVIDENCE) {
    const report = vitestReportPath(spec.name);
    const env = { ...base };
    const lane = spec.livePg === true;
    if (lane) {
      env[LIVE_PG_REQUIRED_VAR] = "1";
      env[LIVE_PG_URL_VAR] = options.livePgUrl;
    }
    plan.push({
      name: spec.name,
      kind: lane ? "vitest-live-pg" : "vitest-targeted",
      producerSlice: spec.producerSlice,
      args: [VITEST_CLI, "run", spec.file, "--reporter=verbose", "--reporter=json", `--outputFile.json=${path.join(options.evidenceDir, report)}`],
      env,
      log: vitestLogPath(spec.name),
      report,
      file: spec.file,
      ...(lane ? { livePgHostPort: hostPort } : {}),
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
    const defined = w10VariablesDefinedIn(fs.readFileSync(abs, "utf8"));
    if (defined.length > 0) throw new CollectEvidenceRefusedError(`${envFile} defines ${defined.join(", ")} (vitest-setup loads it); remove it before the evidence run`);
  }
  const specs = options.vitest ?? W10_VITEST_EVIDENCE;
  const names = specs.map((s) => s.name);
  if (new Set(names).size !== names.length) throw new CollectEvidenceRefusedError("duplicate vitest evidence names");
  const files = specs.map((s) => s.file);
  if (new Set(files).size !== files.length) throw new CollectEvidenceRefusedError("a vitest evidence file is cited twice");
  const missing = [...files, TSX_CLI, VITEST_CLI, BOUNDARY_SCRIPT, CONTRACTS_GENERATOR, CURRICULUM_GENERATOR].filter(
    (file) => !fs.existsSync(path.join(repoRoot, file)),
  );
  if (missing.length > 0) throw new CollectEvidenceRefusedError(`cited files are missing: ${missing.join(", ")}`);
}

export async function collectEvidence(options: CollectOptions, deps: CollectDeps): Promise<{ exitCode: number; index: EvidenceIndex | null }> {
  const specs = options.vitest ?? W10_VITEST_EVIDENCE;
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

  fs.rmSync(deps.evidenceDir, { recursive: true, force: true });
  for (const sub of ["vitest", "commands"]) fs.mkdirSync(path.join(deps.evidenceDir, sub), { recursive: true });

  const commands: EvidenceCommandRecord[] = [];
  const entries: EvidenceEntry[] = [];
  let failed = false;

  const plan = buildEvidencePlan({ evidenceDir: deps.evidenceDir, livePgUrl: options.livePgUrl!, parentEnv: options.parentEnv, vitest: specs });
  for (const command of plan) {
    const absLog = path.join(deps.evidenceDir, command.log);
    fs.mkdirSync(path.dirname(absLog), { recursive: true });
    deps.log(`collect-evidence: running ${command.name}`);
    const exitCode = await deps.run(command, absLog);
    commands.push({
      name: command.name,
      kind: command.kind,
      producerSlice: command.producerSlice,
      exitCode,
      log: command.log,
      ...(command.report ? { report: command.report } : {}),
      ...(command.file ? { file: command.file } : {}),
    });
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
  }

  // Anything unexpected written into the evidence dir is indexed as an artifact.
  const known = new Set(entries.map((e) => e.path));
  for (const abs of walkFiles(deps.evidenceDir)) {
    const rel = toPosix(path.relative(deps.evidenceDir, abs));
    if (known.has(rel) || rel === INDEX_FILE_NAME) continue;
    if (rel.startsWith("vitest/") || rel.startsWith("commands/")) continue;
    entries.push(makeEntry(deps.evidenceDir, rel, "unknown", "artifact"));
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
    w10Files: w10FileRecords(specs),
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
  const out = execFileSync("git", ["-c", "core.quotepath=off", "status", "--porcelain=v1", "--untracked-files=all"], {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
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
    // env values are never printed (the live-PG URL carries a password); only the W10 variable names per command
    const printable = plan.map((c) => ({
      name: c.name,
      kind: c.kind,
      producerSlice: c.producerSlice,
      argv: ["node", ...c.args],
      log: c.log,
      report: c.report ?? null,
      w10Vars: Object.keys(c.env).filter((v) => W10_VARIABLE_PATTERN.test(v)).sort(),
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

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w10/collect-evidence.ts")) {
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
