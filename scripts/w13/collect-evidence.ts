/**
 * W13-CG (`WAVE13_EXECUTION_BRIEF.md` §4 "W13-CG", §5 exit list) — the Wave 13 evidence collector.
 *
 * Runs once on the Wave 13 `evidenceCommit` with `porcelainAtStart` and `porcelainAtEnd` clean outside `docs/**`
 * and writes `evidence-index.json`, the only evidence input of `scripts/w13/retirement-readiness-gate.ts`.
 *
 * Runs sequentially:
 *  - `test:boundaries` (`tsx scripts/check-core-runtime-boundaries.ts`), unless `--shared-run <path>` supplies it;
 *  - full vitest (`vitest run --reporter=json`) with `W13_LIVE_PG_URL` and `W13_LIVE_PG_REQUIRED` unset, unless
 *    `--shared-run <path>` supplies it (gated on `numFailedTests = 0`);
 *  - every W13 targeted non-live vitest file (`--reporter=verbose --reporter=json`);
 *  - each W13 live-PG17 file alone under `W13_LIVE_PG_REQUIRED=1` + `W13_LIVE_PG_URL`;
 *  - `auth-census.ts --json --baseline scripts/w13/auth-census.baseline.json`;
 *  - `retirement-readiness-gate.ts --report`.
 *
 * On Path B (`--shared-run <path>`), the combined EV12+EV13 job's full-vitest and boundaries artifacts are
 * sha256-indexed into the evidence directory instead of re-running them.
 *
 * Usage:
 *   npx tsx scripts/w13/collect-evidence.ts --live-pg-url postgresql://<user>:<pw>@127.0.0.1:54371/postgres [--evidence-dir <dir>] [--shared-run <path>] [--plan]
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CollectEvidenceRefusedError,
  isDocsPath,
  livePgHostPort,
  porcelainLinePaths,
  porcelainOutsideDocs,
  sha256Hex,
  toPosix,
} from "../w6/collect-evidence";

export {
  CollectEvidenceRefusedError,
  isDocsPath,
  livePgHostPort,
  porcelainLinePaths,
  porcelainOutsideDocs,
  sha256Hex,
  toPosix,
};

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** Git-ignored (`services/spring-platform/.gitignore` `**\/target/`). */
export const EVIDENCE_DIR_REL = "services/spring-platform/platform-app/target/w13-evidence";
export const INDEX_FILE_NAME = "evidence-index.json";
export const INDEX_VERSION = 1;
export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

export const LIVE_PG_REQUIRED_VAR = "W13_LIVE_PG_REQUIRED";
export const LIVE_PG_URL_VAR = "W13_LIVE_PG_URL";
/** Every `W13_*` variable is stripped from child envs unless a command explicitly requires it. */
export const W13_VARIABLE_PATTERN = /^W13_/;

export interface VitestEvidenceSpec {
  readonly name: string;
  readonly file: string;
  readonly producerSlice: string;
  readonly livePg?: boolean;
}

/**
 * Every W13 test file (§3.3 "G's collector names" & §3.5 ownership table).
 * All paths lie under vitest include roots and never end in `.integration.test.ts` (§3.4a).
 */
export const W13_VITEST_EVIDENCE: readonly VitestEvidenceSpec[] = [
  // W13-C1
  { name: "w13-auth-census-tooling", file: "src/test/w13-auth-census-tooling.test.ts", producerSlice: "W13-C1" },
  { name: "w13-legacy-import-edges", file: "src/test/w13-legacy-import-edges.test.ts", producerSlice: "W13-C1" },
  // W13-CG
  { name: "w13-auth-census", file: "src/test/w13-auth-census.test.ts", producerSlice: "W13-CG" },
  { name: "w13-retirement-readiness-gate", file: "src/test/w13-retirement-readiness-gate.test.ts", producerSlice: "W13-CG" },
  { name: "w13-retirement-invariants", file: "src/test/w13-retirement-invariants.test.ts", producerSlice: "W13-CG" },
  // W13-DK
  { name: "w13-dry-run-tools", file: "src/test/w13-dry-run-tools.test.ts", producerSlice: "W13-DK" },
  { name: "w13-dry-run-tools.live-pg", file: "src/test/w13-dry-run-tools.live-pg.test.ts", producerSlice: "W13-DK", livePg: true },
  { name: "w13-ke-fact-jsonb-probe.live-pg", file: "src/test/w13-ke-fact-jsonb-probe.live-pg.test.ts", producerSlice: "W13-DK", livePg: true },
  // W13-J1 / J2 / J3
  { name: "w13-analytics-jsonb-shape.live-pg", file: "services/analytics-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts", producerSlice: "W13-J1", livePg: true },
  { name: "w13-planner-jsonb-shape.live-pg", file: "services/planner-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts", producerSlice: "W13-J2", livePg: true },
  { name: "w13-exams-jsonb-shape.live-pg", file: "services/exams-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts", producerSlice: "W13-J3", livePg: true },
  // W13-RA
  { name: "w13-db-connection-audit", file: "src/test/w13-db-connection-audit.test.ts", producerSlice: "W13-RA" },
  { name: "w13-start-script-paths", file: "src/test/w13-start-script-paths.test.ts", producerSlice: "W13-RA" },
  { name: "w13-ke-e2e-required-mode", file: "src/test/w13-ke-e2e-required-mode.test.ts", producerSlice: "W13-RA" },
];

export const TSX_CLI = "node_modules/tsx/dist/cli.mjs";
export const VITEST_CLI = "node_modules/vitest/vitest.mjs";
export const BOUNDARY_SCRIPT = "scripts/check-core-runtime-boundaries.ts";
export const AUTH_CENSUS_SCRIPT = "scripts/w13/auth-census.ts";
export const AUTH_CENSUS_BASELINE_REL = "scripts/w13/auth-census.baseline.json";
export const GATE_SCRIPT = "scripts/w13/retirement-readiness-gate.ts";

export const BOUNDARIES_COMMAND = "test-boundaries";
export const FULL_VITEST_COMMAND = "vitest-full";
export const CENSUS_COMMAND = "w13-auth-census-cli";
export const GATE_REPORT_COMMAND = "w13-readiness-gate-report";

export function vitestReportPath(name: string): string {
  return `vitest/${name}.json`;
}

export function vitestLogPath(name: string): string {
  return `vitest/${name}.log`;
}

export function commandLogPath(name: string): string {
  return `commands/${name}.log`;
}

export type PathMode = "A" | "B";

export type EvidenceKind = "vitest-json" | "boundaries-json" | "log" | "artifact";
export const EVIDENCE_KINDS: readonly EvidenceKind[] = ["vitest-json", "boundaries-json", "log", "artifact"];

export type CommandKind =
  | "boundaries"
  | "vitest-full"
  | "vitest-targeted"
  | "vitest-live-pg"
  | "auth-census"
  | "gate-report";
export const COMMAND_KINDS: readonly CommandKind[] = [
  "boundaries",
  "vitest-full",
  "vitest-targeted",
  "vitest-live-pg",
  "auth-census",
  "gate-report",
];

export interface EvidenceEntry {
  path: string;
  sha256: string;
  producerSlice: string;
  kind: EvidenceKind;
  tests: number | null;
  skipped: number | null;
  failures: number | null;
  command?: string;
  exitCode?: number;
  livePgHostPort?: string;
}

export interface EvidenceCommandRecord {
  name: string;
  kind: CommandKind;
  producerSlice: string;
  exitCode: number;
  log?: string;
  report?: string;
  file?: string;
  shared?: boolean;
}

export interface W13FileRecord {
  name: string;
  file: string;
  producerSlice: string;
  livePg: boolean;
}

export interface SharedRunMetadata {
  source: string;
  fullVitestReport: string;
  boundariesArtifact: string;
}

export interface EvidenceIndex {
  indexVersion: number;
  evidenceCommit: string;
  pathMode: PathMode;
  sharedRun: SharedRunMetadata | null;
  porcelainAtStart: string[];
  porcelainAtEnd: string[];
  startedAt: string;
  finishedAt: string;
  w13Files: W13FileRecord[];
  commands: EvidenceCommandRecord[];
  entries: EvidenceEntry[];
}

export function w13FileRecords(specs: readonly VitestEvidenceSpec[] = W13_VITEST_EVIDENCE): W13FileRecord[] {
  return specs.map((s) => ({
    name: s.name,
    file: s.file,
    producerSlice: s.producerSlice,
    livePg: s.livePg === true,
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Vitest JSON parsing
// ---------------------------------------------------------------------------------------------------------------------

export interface VitestFileSummary {
  file: string;
  tests: number;
  passed: number;
  skipped: number;
  failed: number;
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
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`vitest JSON report: ${field} is not a non-negative integer`);
  }
  return value;
}

export function parseVitestRun(text: string): VitestRunSummary {
  const json = JSON.parse(text) as Record<string, unknown>;
  if (json === null || typeof json !== "object" || !Array.isArray(json.testResults)) {
    throw new Error("not a vitest JSON report (no testResults)");
  }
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
    files.push({
      file: toPosix(String(r.name ?? "")),
      tests: assertions.length,
      passed,
      skipped,
      failed,
      status: String(r.status ?? ""),
    });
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

export function countsFor(
  kind: EvidenceKind,
  text: string,
): { tests: number | null; skipped: number | null; failures: number | null } {
  if (kind !== "vitest-json") return { tests: null, skipped: null, failures: null };
  const s = parseVitestRun(text);
  return {
    tests: s.numTotalTests,
    skipped: s.numPendingTests + s.numTodoTests,
    failures: s.numFailedTests + s.numFailedTestSuites,
  };
}

export function reportNamesFile(reportFile: string, repoRelative: string): boolean {
  const a = toPosix(reportFile).toLowerCase();
  const b = toPosix(repoRelative).toLowerCase();
  return a === b || a.endsWith(`/${b}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Pure helpers & shared-run resolution
// ---------------------------------------------------------------------------------------------------------------------

export function w13VariablesDefinedIn(envFileText: string): string[] {
  const found = new Set<string>();
  for (const raw of envFileText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw);
    if (m && W13_VARIABLE_PATTERN.test(m[1]!)) found.add(m[1]!);
  }
  return [...found].sort();
}

export function baseChildEnv(parentEnv: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && !W13_VARIABLE_PATTERN.test(key)) env[key] = value;
  }
  return env;
}

export interface ResolvedSharedRun {
  readonly source: string;
  readonly fullVitestAbsPath: string;
  readonly boundariesAbsPath: string;
  readonly boundariesKind: "boundaries-json" | "log";
  readonly boundariesTargetRel: string;
}

function firstExisting(candidates: readonly string[]): string | null {
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

/**
 * Resolves `--shared-run <path>` (Path B combined EV12+EV13 run) into the full-vitest JSON
 * and boundaries JSON/log files to index without re-running them.
 */
export function resolveSharedRunArtifacts(sharedRunPath: string): ResolvedSharedRun {
  const resolved = path.resolve(sharedRunPath);
  if (!fs.existsSync(resolved)) {
    throw new CollectEvidenceRefusedError(`--shared-run path does not exist: ${sharedRunPath}`);
  }

  const stat = fs.statSync(resolved);
  if (stat.isDirectory()) {
    const fullVitestAbsPath = firstExisting([
      path.join(resolved, "vitest", "vitest-full.json"),
      path.join(resolved, "vitest-full.json"),
    ]);
    const boundariesJson = firstExisting([
      path.join(resolved, "commands", "test-boundaries.json"),
      path.join(resolved, "boundaries.json"),
      path.join(resolved, "test-boundaries.json"),
    ]);
    const boundariesLog = firstExisting([
      path.join(resolved, "commands", "test-boundaries.log"),
      path.join(resolved, "test-boundaries.log"),
    ]);
    if (!fullVitestAbsPath) {
      throw new CollectEvidenceRefusedError(`--shared-run directory lacks vitest-full.json: ${sharedRunPath}`);
    }
    if (boundariesJson) {
      return {
        source: toPosix(sharedRunPath),
        fullVitestAbsPath,
        boundariesAbsPath: boundariesJson,
        boundariesKind: "boundaries-json",
        boundariesTargetRel: "commands/test-boundaries.json",
      };
    }
    if (boundariesLog) {
      return {
        source: toPosix(sharedRunPath),
        fullVitestAbsPath,
        boundariesAbsPath: boundariesLog,
        boundariesKind: "log",
        boundariesTargetRel: commandLogPath(BOUNDARIES_COMMAND),
      };
    }
    throw new CollectEvidenceRefusedError(`--shared-run directory lacks boundaries JSON/log: ${sharedRunPath}`);
  }

  // Manifest JSON file
  let manifest: Record<string, unknown>;
  try {
    const parsed = JSON.parse(fs.readFileSync(resolved, "utf-8")) as unknown;
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    manifest = parsed as Record<string, unknown>;
  } catch (err) {
    throw new CollectEvidenceRefusedError(
      `--shared-run manifest is not valid JSON (${err instanceof Error ? err.message : String(err)})`,
    );
  }

  const baseDir = path.dirname(resolved);
  const pickPath = (value: unknown): string | null =>
    typeof value === "string" && value.trim() !== "" ? path.resolve(baseDir, value) : null;

  const fullVitestAbsPath =
    pickPath(manifest.fullVitestJson) ??
    pickPath(manifest.fullVitest) ??
    firstExisting([path.join(baseDir, "vitest/vitest-full.json"), path.join(baseDir, "vitest-full.json")]);
  const boundariesJson =
    pickPath(manifest.boundariesJson) ??
    pickPath(manifest.boundaries) ??
    firstExisting([path.join(baseDir, "commands/test-boundaries.json"), path.join(baseDir, "boundaries.json")]);
  const boundariesLog =
    pickPath(manifest.boundariesLog) ??
    firstExisting([path.join(baseDir, "commands/test-boundaries.log")]);

  if (!fullVitestAbsPath || !fs.existsSync(fullVitestAbsPath)) {
    throw new CollectEvidenceRefusedError(`--shared-run manifest missing readable fullVitestJson: ${sharedRunPath}`);
  }
  if (boundariesJson && fs.existsSync(boundariesJson)) {
    return {
      source: toPosix(sharedRunPath),
      fullVitestAbsPath,
      boundariesAbsPath: boundariesJson,
      boundariesKind: "boundaries-json",
      boundariesTargetRel: "commands/test-boundaries.json",
    };
  }
  if (boundariesLog && fs.existsSync(boundariesLog)) {
    return {
      source: toPosix(sharedRunPath),
      fullVitestAbsPath,
      boundariesAbsPath: boundariesLog,
      boundariesKind: "log",
      boundariesTargetRel: commandLogPath(BOUNDARIES_COMMAND),
    };
  }
  throw new CollectEvidenceRefusedError(`--shared-run manifest missing readable boundaries artifact: ${sharedRunPath}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------------------------------------------------

export interface PlannedCommand {
  name: string;
  kind: CommandKind;
  producerSlice: string;
  args: string[];
  env: Record<string, string>;
  log: string;
  report?: string;
  file?: string;
  livePgHostPort?: string;
}

export function buildEvidencePlan(options: {
  evidenceDir: string;
  livePgUrl: string;
  parentEnv: Readonly<Record<string, string | undefined>>;
  vitest?: readonly VitestEvidenceSpec[];
  hasSharedRun?: boolean;
}): PlannedCommand[] {
  const hostPort = livePgHostPort(options.livePgUrl);
  const base = baseChildEnv(options.parentEnv);
  const plan: PlannedCommand[] = [];

  if (!options.hasSharedRun) {
    plan.push(
      {
        name: BOUNDARIES_COMMAND,
        kind: "boundaries",
        producerSlice: "W13 (test:boundaries)",
        args: [TSX_CLI, BOUNDARY_SCRIPT],
        env: { ...base },
        log: commandLogPath(BOUNDARIES_COMMAND),
      },
      {
        name: FULL_VITEST_COMMAND,
        kind: "vitest-full",
        producerSlice: "W13 (full vitest)",
        args: [
          VITEST_CLI,
          "run",
          "--reporter=default",
          "--reporter=json",
          `--outputFile.json=${path.join(options.evidenceDir, vitestReportPath(FULL_VITEST_COMMAND))}`,
        ],
        env: { ...base },
        log: vitestLogPath(FULL_VITEST_COMMAND),
        report: vitestReportPath(FULL_VITEST_COMMAND),
      },
    );
  }

  for (const spec of options.vitest ?? W13_VITEST_EVIDENCE) {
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
      args: [
        VITEST_CLI,
        "run",
        spec.file,
        "--reporter=verbose",
        "--reporter=json",
        `--outputFile.json=${path.join(options.evidenceDir, report)}`,
      ],
      env,
      log: vitestLogPath(spec.name),
      report,
      file: spec.file,
      ...(lane ? { livePgHostPort: hostPort } : {}),
    });
  }

  plan.push(
    {
      name: CENSUS_COMMAND,
      kind: "auth-census",
      producerSlice: "W13-CG",
      args: [TSX_CLI, AUTH_CENSUS_SCRIPT, "--json", "--baseline", AUTH_CENSUS_BASELINE_REL],
      env: { ...base },
      log: commandLogPath(CENSUS_COMMAND),
    },
    {
      name: GATE_REPORT_COMMAND,
      kind: "gate-report",
      producerSlice: "W13-CG",
      args: [TSX_CLI, GATE_SCRIPT, "--report"],
      env: { ...base },
      log: commandLogPath(GATE_REPORT_COMMAND),
    },
  );

  return plan;
}

// ---------------------------------------------------------------------------------------------------------------------
// Collection & preflight
// ---------------------------------------------------------------------------------------------------------------------

export interface CollectDeps {
  repoRoot: string;
  evidenceDir: string;
  gitHead(): string;
  gitPorcelain(): string[];
  run(command: PlannedCommand, absLogPath: string): Promise<number>;
  now(): string;
  log(message: string): void;
}

export interface CollectOptions {
  livePgUrl: string | undefined;
  parentEnv: Readonly<Record<string, string | undefined>>;
  vitest?: readonly VitestEvidenceSpec[];
  sharedRunPath?: string;
}

export function assertEvidenceDirIsBuildOutput(repoRoot: string, evidenceDir: string): void {
  const rel = toPosix(path.relative(repoRoot, evidenceDir));
  if (!/^services\/spring-platform\/platform-[a-z-]+\/target\/[^/.][^/]*(\/[^/.][^/]*)*$/.test(rel)) {
    throw new CollectEvidenceRefusedError(
      `the evidence directory must be inside services/spring-platform/<module>/target/ (got ${rel || "."})`,
    );
  }
}

function makeEntry(
  evidenceDir: string,
  rel: string,
  producerSlice: string,
  kind: EvidenceKind,
  extra: Partial<EvidenceEntry> = {},
): EvidenceEntry {
  const bytes = fs.readFileSync(path.join(evidenceDir, rel));
  let counts: { tests: number | null; skipped: number | null; failures: number | null };
  try {
    counts = countsFor(kind, bytes.toString("utf8"));
  } catch {
    counts = { tests: null, skipped: null, failures: null };
  }
  return { path: rel, sha256: sha256Hex(bytes), producerSlice, kind, ...counts, ...extra };
}

export function preflight(
  repoRoot: string,
  options: CollectOptions,
  porcelain: readonly string[],
  evidenceDir?: string,
): ResolvedSharedRun | null {
  if (evidenceDir !== undefined) assertEvidenceDirIsBuildOutput(repoRoot, evidenceDir);
  const dirty = porcelainOutsideDocs(porcelain);
  if (dirty.length > 0) {
    throw new CollectEvidenceRefusedError(`git status --porcelain lists changes outside docs/**: ${dirty.join(" | ")}`);
  }
  livePgHostPort(options.livePgUrl);
  for (const envFile of [".env", ".env.local"]) {
    const abs = path.join(repoRoot, envFile);
    if (!fs.existsSync(abs)) continue;
    const defined = w13VariablesDefinedIn(fs.readFileSync(abs, "utf8"));
    if (defined.length > 0) {
      throw new CollectEvidenceRefusedError(
        `${envFile} defines ${defined.join(", ")} (vitest-setup loads it); remove it before the evidence run`,
      );
    }
  }
  const specs = options.vitest ?? W13_VITEST_EVIDENCE;
  const names = specs.map((s) => s.name);
  if (new Set(names).size !== names.length) throw new CollectEvidenceRefusedError("duplicate vitest evidence names");
  const files = specs.map((s) => s.file);
  if (new Set(files).size !== files.length) throw new CollectEvidenceRefusedError("a vitest evidence file is cited twice");

  const requiredFiles = [
    ...files,
    TSX_CLI,
    VITEST_CLI,
    BOUNDARY_SCRIPT,
    AUTH_CENSUS_SCRIPT,
    AUTH_CENSUS_BASELINE_REL,
    GATE_SCRIPT,
  ];
  const missing = requiredFiles.filter((file) => !fs.existsSync(path.join(repoRoot, file)));
  if (missing.length > 0) {
    throw new CollectEvidenceRefusedError(`cited files are missing: ${missing.join(", ")}`);
  }

  return options.sharedRunPath ? resolveSharedRunArtifacts(options.sharedRunPath) : null;
}

export async function collectEvidence(
  options: CollectOptions,
  deps: CollectDeps,
): Promise<{ exitCode: number; index: EvidenceIndex | null }> {
  const specs = options.vitest ?? W13_VITEST_EVIDENCE;
  const porcelainAtStart = deps.gitPorcelain();
  let resolvedSharedRun: ResolvedSharedRun | null;
  try {
    resolvedSharedRun = preflight(deps.repoRoot, options, porcelainAtStart, deps.evidenceDir);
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
  for (const sub of ["vitest", "commands"]) {
    fs.mkdirSync(path.join(deps.evidenceDir, sub), { recursive: true });
  }

  const commands: EvidenceCommandRecord[] = [];
  const entries: EvidenceEntry[] = [];
  let failed = false;
  let sharedRunMeta: SharedRunMetadata | null = null;

  if (resolvedSharedRun) {
    const fullTargetRel = vitestReportPath(FULL_VITEST_COMMAND);
    fs.copyFileSync(resolvedSharedRun.fullVitestAbsPath, path.join(deps.evidenceDir, fullTargetRel));
    fs.copyFileSync(resolvedSharedRun.boundariesAbsPath, path.join(deps.evidenceDir, resolvedSharedRun.boundariesTargetRel));

    let boundariesExit = 0;
    if (resolvedSharedRun.boundariesKind === "boundaries-json") {
      try {
        const parsed = JSON.parse(
          fs.readFileSync(path.join(deps.evidenceDir, resolvedSharedRun.boundariesTargetRel), "utf-8"),
        ) as Record<string, unknown>;
        if (parsed.ok === false || (typeof parsed.exitCode === "number" && parsed.exitCode !== 0)) {
          boundariesExit = typeof parsed.exitCode === "number" ? parsed.exitCode : 1;
          failed = true;
        }
      } catch {
        boundariesExit = 1;
        failed = true;
      }
    }

    commands.push({
      name: BOUNDARIES_COMMAND,
      kind: "boundaries",
      producerSlice: "EV12+EV13 shared",
      exitCode: boundariesExit,
      ...(resolvedSharedRun.boundariesKind === "log"
        ? { log: resolvedSharedRun.boundariesTargetRel }
        : { report: resolvedSharedRun.boundariesTargetRel }),
      shared: true,
    });
    entries.push(
      makeEntry(
        deps.evidenceDir,
        resolvedSharedRun.boundariesTargetRel,
        "EV12+EV13 shared",
        resolvedSharedRun.boundariesKind,
        { command: BOUNDARIES_COMMAND, exitCode: boundariesExit },
      ),
    );

    const fullEntry = makeEntry(deps.evidenceDir, fullTargetRel, "EV12+EV13 shared", "vitest-json", {
      command: FULL_VITEST_COMMAND,
      exitCode: 0,
    });
    const fullExit = fullEntry.failures && fullEntry.failures > 0 ? 1 : 0;
    if (fullExit !== 0) failed = true;
    fullEntry.exitCode = fullExit;
    commands.push({
      name: FULL_VITEST_COMMAND,
      kind: "vitest-full",
      producerSlice: "EV12+EV13 shared",
      exitCode: fullExit,
      report: fullTargetRel,
      shared: true,
    });
    entries.push(fullEntry);

    sharedRunMeta = {
      source: resolvedSharedRun.source,
      fullVitestReport: fullTargetRel,
      boundariesArtifact: resolvedSharedRun.boundariesTargetRel,
    };
  }

  const plan = buildEvidencePlan({
    evidenceDir: deps.evidenceDir,
    livePgUrl: options.livePgUrl!,
    parentEnv: options.parentEnv,
    vitest: specs,
    hasSharedRun: resolvedSharedRun !== null,
  });

  for (const command of plan) {
    deps.log(`collect-evidence: running ${command.name}`);
    const absLog = path.join(deps.evidenceDir, command.log);
    fs.mkdirSync(path.dirname(absLog), { recursive: true });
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

    const extra: Partial<EvidenceEntry> = {
      command: command.name,
      exitCode,
      ...(command.livePgHostPort ? { livePgHostPort: command.livePgHostPort } : {}),
    };

    if (fs.existsSync(absLog)) {
      entries.push(makeEntry(deps.evidenceDir, command.log, command.producerSlice, "log", extra));
    } else {
      failed = true;
      deps.log(`collect-evidence: ${command.name} wrote no log`);
    }

    if (command.report) {
      const absReport = path.join(deps.evidenceDir, command.report);
      if (fs.existsSync(absReport)) {
        entries.push(makeEntry(deps.evidenceDir, command.report, command.producerSlice, "vitest-json", extra));
      } else {
        failed = true;
        deps.log(`collect-evidence: ${command.name} wrote no report`);
      }
    }
  }

  const porcelainAtEnd = deps.gitPorcelain();
  if (porcelainOutsideDocs(porcelainAtEnd).length > 0) {
    failed = true;
    deps.log(
      `collect-evidence: the tree is dirty outside docs/** after the run: ${porcelainOutsideDocs(porcelainAtEnd).join(" | ")}`,
    );
  }

  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const index: EvidenceIndex = {
    indexVersion: INDEX_VERSION,
    evidenceCommit,
    pathMode: resolvedSharedRun ? "B" : "A",
    sharedRun: sharedRunMeta,
    porcelainAtStart: [...porcelainAtStart],
    porcelainAtEnd,
    startedAt,
    finishedAt: deps.now(),
    w13Files: w13FileRecords(specs),
    commands,
    entries,
  };

  fs.writeFileSync(path.join(deps.evidenceDir, INDEX_FILE_NAME), `${JSON.stringify(index, null, 2)}\n`);
  deps.log(
    `collect-evidence: wrote ${path.join(deps.evidenceDir, INDEX_FILE_NAME)} (${entries.length} entries, evidenceCommit ${evidenceCommit})`,
  );

  return { exitCode: failed ? EXIT_FAILED : EXIT_OK, index };
}

// ---------------------------------------------------------------------------------------------------------------------
// Real dependencies + CLI
// ---------------------------------------------------------------------------------------------------------------------

export function gitPorcelainLines(repoRoot: string): string[] {
  const out = execFileSync(
    "git",
    ["-c", "core.quotepath=off", "status", "--porcelain=v1", "--untracked-files=all"],
    { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return out.split(/\r?\n/).filter((line) => line.trim() !== "");
}

export function gitHeadCommit(repoRoot: string): string {
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim();
}

function runNode(repoRoot: string, command: PlannedCommand, absLogPath: string): Promise<number> {
  return new Promise((resolve) => {
    const out = fs.createWriteStream(absLogPath);
    const child = spawn(process.execPath, command.args, {
      cwd: repoRoot,
      env: command.env as NodeJS.ProcessEnv,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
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
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === name && i + 1 < argv.length) return argv[i + 1];
    if (argv[i]!.startsWith(`${name}=`)) return argv[i]!.slice(name.length + 1);
  }
  return undefined;
}

async function main(argv: readonly string[]): Promise<number> {
  const livePgUrl = arg(argv, "--live-pg-url") ?? process.env.W13_LIVE_PG_URL;
  const evidenceDir = path.resolve(REPO_ROOT, arg(argv, "--evidence-dir") ?? EVIDENCE_DIR_REL);
  const sharedRunPath = arg(argv, "--shared-run");

  if (argv.includes("--plan")) {
    const plan = buildEvidencePlan({
      evidenceDir,
      livePgUrl: livePgUrl ?? "postgresql://postgres:postgres@127.0.0.1:54371/postgres",
      parentEnv: process.env,
      hasSharedRun: Boolean(sharedRunPath),
    });
    const printable = plan.map((c) => ({
      name: c.name,
      kind: c.kind,
      producerSlice: c.producerSlice,
      argv: ["node", ...c.args],
      log: c.log,
      report: c.report ?? null,
      w13Vars: Object.keys(c.env).filter((v) => W13_VARIABLE_PATTERN.test(v)).sort(),
      livePgHostPort: c.livePgHostPort ?? null,
    }));
    process.stdout.write(
      `${JSON.stringify({ evidenceDir: toPosix(evidenceDir), sharedRunPath: sharedRunPath ?? null, commands: printable }, null, 2)}\n`,
    );
    return EXIT_OK;
  }

  const { exitCode } = await collectEvidence(
    { livePgUrl, parentEnv: process.env, sharedRunPath },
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

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w13/collect-evidence.ts")) {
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
