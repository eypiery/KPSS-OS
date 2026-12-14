/**
 * W12-V (WAVE12_EXECUTION_BRIEF §4 "W12-V", §5 exit list) — the Wave 12 evidence collector.
 *
 * Runs sequentially on a clean tree (nothing outside `docs/**`) and writes `evidence-index.json`, the sole evidence
 * input of `scripts/w12/realtime-readiness-gate.ts`.
 *
 * Handles both Go-free (`DEV_READY(12) = PARTIAL` / `DEFERRED`) and Go-approved (`W12_GO_REQUIRED=1`) runs:
 *   - When Go is NOT approved (`goApproved !== true`), Go-only tests (`goOnly: true`) and `go vet`/`go test` are NOT
 *     executed and `goToolchain` is recorded explicitly as `{ status: "NOT_RUN", ... }`.
 *   - When Go IS approved (`goApproved === true` or `--go-required`), `go vet ./...`, `go test ./...`, `gofmt -l .`,
 *     `go mod verify`, `W12_GO_REQUIRED=1` on `neutral-contracts.test.ts`, and `go-cross` live-PG tests execute.
 *   - `W12_LIVE_PG_REQUIRED=1` and `W12_LIVE_PG_URL` are injected ONLY into `livePg: true` commands' child env.
 *   - All `W12_*` variables are stripped from `baseChildEnv`, and `.env`/`.env.local` are refused if they define any `W12_*`.
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import {
  CollectEvidenceRefusedError,
  isDocsPath,
  livePgHostPort,
  porcelainLinePaths,
  porcelainOutsideDocs,
  sha256Hex,
  toPosix,
} from "../w6/collect-evidence";
import type { LoadScenarioName } from "./load/scenarios";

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
export const EVIDENCE_DIR_REL = "services/spring-platform/platform-app/target/w12-evidence";
export const INDEX_FILE_NAME = "evidence-index.json";
export const INDEX_VERSION = 1;
export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

export const LIVE_PG_REQUIRED_VAR = "W12_LIVE_PG_REQUIRED";
export const LIVE_PG_URL_VAR = "W12_LIVE_PG_URL";
export const GO_REQUIRED_VAR = "W12_GO_REQUIRED";
export const H_EVIDENCE_DIR_VAR = "W12_H_EVIDENCE_DIR";
export const L_EVIDENCE_DIR_VAR = "W12_L_EVIDENCE_DIR";
export const W12_VARIABLE_PATTERN = /^W12_/;

export const H_EVIDENCE_SUBDIR = "w12h";
export const H_REPORT_FILE = "w12-harness-report.json";
export const H_REPORT_PATH = `${H_EVIDENCE_SUBDIR}/${H_REPORT_FILE}`;
export const W12H_REPORT_SCHEMA = "kpss.w12h-harness-report.v1" as const;

export const L_EVIDENCE_SUBDIR = "w12l";
export const L_REPORT_FILE = "w12-load-report.json";
export const L_REPORT_PATH = `${L_EVIDENCE_SUBDIR}/${L_REPORT_FILE}`;
export const W12L_REPORT_SCHEMA = "kpss.w12l-load-suite.v1" as const;

export const W12H_REQUIRED_TESTS = [
  "finalize-50-retries",
  "finalize-16-concurrent",
  "two-owners-rebind-conflict",
  "pending-confirmation",
  "late-finalize-committed",
  "server-score-parity",
  "safe-terminated-no-finalize",
  "lost-reserve-response-idempotent",
] as const;
export type W12HTestId = (typeof W12H_REQUIRED_TESTS)[number];

export interface W12HTestResult {
  status: "PASS" | "FAIL" | "NOT_RUN";
  counts?: Record<string, number>;
  failure?: string;
}

export interface W12HReport {
  schema: typeof W12H_REPORT_SCHEMA;
  generatedAt: string;
  postgresServerVersion?: string;
  tests: Record<string, W12HTestResult>;
  notRunTests: string[];
}

export interface W12LLoadSuiteReport {
  schema: typeof W12L_REPORT_SCHEMA;
  generatedAt: string;
  transportKind: "websocket" | "in-memory";
  scenarios: Partial<Record<LoadScenarioName, Record<string, unknown>>>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Cited Wave 12 evidence
// ---------------------------------------------------------------------------------------------------------------------

export interface VitestEvidenceSpec {
  readonly name: string;
  readonly file: string;
  readonly producerSlice: string;
  readonly livePg?: boolean;
  readonly hEvidence?: boolean;
  readonly lEvidence?: boolean;
  readonly goOnly?: boolean;
  readonly requiresGoWhenApproved?: boolean;
}

const CON = "packages/contracts/src/__tests__";
const GA = "services/game-api/src/__tests__";
const T12 = "src/test/w12-realtime";

export const W12_VITEST_EVIDENCE: readonly VitestEvidenceSpec[] = [
  // W12-C contracts
  { name: "realtime-game-protocol-contract", file: `${CON}/realtime-game-protocol.test.ts`, producerSlice: "W12-C" },
  { name: "game-reserve-realtime-session-contract", file: `${CON}/game-reserve-realtime-session.test.ts`, producerSlice: "W12-C" },
  { name: "answer-key-leak", file: `${CON}/answer-key-leak.test.ts`, producerSlice: "W12-C" },
  { name: "neutral-contracts", file: `${CON}/neutral-contracts.test.ts`, producerSlice: "W12-C", requiresGoWhenApproved: true },

  // W12-S TS reference model & scenario golden
  { name: "w12-model-state-machine", file: `${T12}/model/__tests__/state-machine.test.ts`, producerSlice: "W12-S" },
  { name: "w12-model-scenarios-golden", file: `${T12}/model/__tests__/scenarios-golden.test.ts`, producerSlice: "W12-S" },
  { name: "w12-model-generated-parity", file: `${T12}/model/__tests__/generated-parity.test.ts`, producerSlice: "W12-S" },

  // W12-G game-api reserve command + single-owner guard + regressions
  { name: "game-reserve-route", file: `${GA}/reserve-route.test.ts`, producerSlice: "W12-G" },
  { name: "game-realtime-owner-guard", file: `${GA}/realtime-owner-guard.test.ts`, producerSlice: "W12-G" },
  { name: "game-reserve-flag-off", file: `${GA}/reserve-flag-off.test.ts`, producerSlice: "W12-G" },
  { name: "game-authority-ddl-parity", file: `${GA}/authority-ddl-parity.test.ts`, producerSlice: "W12-G" },
  { name: "game-reserve-idempotency", file: `${GA}/reserve-idempotency.test.ts`, producerSlice: "W12-G" },
  { name: "game-reserve.live-pg", file: `${GA}/reserve.live-pg.test.ts`, producerSlice: "W12-G", livePg: true },
  { name: "game-finalize-internal-route", file: `${GA}/finalize-internal-route.test.ts`, producerSlice: "W12-G" },
  { name: "game-finalize-domain", file: `${GA}/finalize-domain.test.ts`, producerSlice: "W12-G" },
  { name: "game-finalize.live-pg", file: `${GA}/finalize.live-pg.test.ts`, producerSlice: "W12-G", livePg: true },
  { name: "game-sessions-api", file: `${GA}/sessions-api.test.ts`, producerSlice: "W12-G (regression)" },
  { name: "game-finalize-route", file: `${GA}/finalize-route.test.ts`, producerSlice: "W12-G (regression)" },
  { name: "game-api", file: `${GA}/game-api.test.ts`, producerSlice: "W12-G (regression)" },
  { name: "game-db-postgres", file: `${GA}/game-db-postgres.test.ts`, producerSlice: "W12-G (regression)" },
  { name: "game-fail-closed-startup", file: `${GA}/fail-closed-startup.test.ts`, producerSlice: "W12-G (regression)" },

  // W12-H TS reserve/finalize harness
  { name: "w12-finalize-client-ref", file: `${T12}/harness/__tests__/finalize-client-ref.test.ts`, producerSlice: "W12-H" },
  { name: "w12-reserve-client-ref", file: `${T12}/harness/__tests__/reserve-client-ref.test.ts`, producerSlice: "W12-H" },
  { name: "w12-finalize-harness.live-pg", file: `${T12}/harness/__tests__/finalize-harness.live-pg.test.ts`, producerSlice: "W12-H", livePg: true, hEvidence: true },
  { name: "w12-owner-race.live-pg", file: `${T12}/harness/__tests__/owner-race.live-pg.test.ts`, producerSlice: "W12-H", livePg: true, hEvidence: true },
  { name: "w12-pending-confirmation.live-pg", file: `${T12}/harness/__tests__/pending-confirmation.live-pg.test.ts`, producerSlice: "W12-H", livePg: true, hEvidence: true },

  // W12-F fences
  { name: "w12-realtime-go-fence", file: "src/test/w12-realtime-go-fence.test.ts", producerSlice: "W12-F" },
  { name: "w12-no-game-proxy-fence", file: "src/test/w12-no-game-proxy-fence.test.ts", producerSlice: "W12-F" },

  // W12-L load/soak driver self-test
  { name: "w12-load-driver", file: `${T12}/load/__tests__/load-driver.test.ts`, producerSlice: "W12-L", lEvidence: true },

  // W12-V itself
  { name: "w12-readiness-gate", file: "src/test/w12-readiness-gate.test.ts", producerSlice: "W12-V" },

  // W12-GC Go cross-language live-PG (only when Go is approved)
  { name: "w12-go-finalize-cross.live-pg", file: `${T12}/go-cross/__tests__/go-finalize-cross.live-pg.test.ts`, producerSlice: "W12-GC", livePg: true, goOnly: true },
  { name: "w12-go-load.live-pg", file: `${T12}/go-cross/__tests__/go-load.live-pg.test.ts`, producerSlice: "W12-GC", livePg: true, goOnly: true, lEvidence: true },
];

export const TSX_CLI = "node_modules/tsx/dist/cli.mjs";
export const VITEST_CLI = "node_modules/vitest/vitest.mjs";
export const BOUNDARY_SCRIPT = "scripts/check-core-runtime-boundaries.ts";
export const CONTRACTS_GENERATOR = "contracts/codegen/generate.mjs";
export const GO_MODULE_DIR = "services/realtime-game";

export const BOUNDARIES_COMMAND = "test-boundaries";
export const CONTRACTS_COMMAND = "contracts-check";
export const FULL_VITEST_COMMAND = "vitest-full";
export const GO_VET_COMMAND = "go-vet";
export const GO_TEST_COMMAND = "go-test";
export const GO_FMT_COMMAND = "go-fmt";
export const GO_MOD_VERIFY_COMMAND = "go-mod-verify";

export function vitestReportPath(name: string): string {
  return `vitest/${name}.json`;
}

export function vitestLogPath(name: string): string {
  return `vitest/${name}.log`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Index & governance types
// ---------------------------------------------------------------------------------------------------------------------

export type EvidenceKind = "vitest-json" | "log" | "h-report" | "l-report" | "artifact";
export const EVIDENCE_KINDS: readonly EvidenceKind[] = ["vitest-json", "log", "h-report", "l-report", "artifact"];

export type CommandKind =
  | "boundaries"
  | "contracts-check"
  | "vitest-full"
  | "vitest-targeted"
  | "vitest-live-pg"
  | "go-vet"
  | "go-test"
  | "go-fmt"
  | "go-mod-verify";

export const COMMAND_KINDS: readonly CommandKind[] = [
  "boundaries",
  "contracts-check",
  "vitest-full",
  "vitest-targeted",
  "vitest-live-pg",
  "go-vet",
  "go-test",
  "go-fmt",
  "go-mod-verify",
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
  log: string;
  report?: string;
  file?: string;
}

export interface W12FileRecord {
  name: string;
  file: string;
  producerSlice: string;
  livePg: boolean;
  hEvidence: boolean;
  lEvidence: boolean;
  goOnly: boolean;
}

export interface OwnerDecisions {
  scope: "enabled" | "not_enabled" | "pending";
  goApproved: "approved" | "rejected" | "pending";
  goDepsApproved: "approved" | "rejected" | "pending";
  cgoAvailable: "available" | "absent";
}

export interface GoToolchainEvidence {
  status: "RAN" | "NOT_RUN";
  reason: string | null;
  goVersion: string | null;
  vetExitCode: number | null;
  testExitCode: number | null;
  fmtClean: boolean | null;
  modVerifyExitCode: number | null;
  raceRan: boolean;
  raceGapReason: string | null;
  parityPassed: boolean | null;
  forbiddenEnvPassed: boolean | null;
}

export interface GovernanceEntrySnapshot {
  migrationState: string;
  targetRuntime: string;
  currentAuthority: string;
  notes: string;
}

export interface GovernanceSnapshot {
  "realtime-game": GovernanceEntrySnapshot | null;
  "game-core": GovernanceEntrySnapshot | null;
  targetAuthorityContexts: string[];
}

export interface EvidenceIndex {
  indexVersion: number;
  evidenceCommit: string;
  porcelainAtStart: string[];
  porcelainAtEnd: string[];
  startedAt: string;
  finishedAt: string;
  ownerDecisions: OwnerDecisions;
  goToolchain: GoToolchainEvidence;
  governance: GovernanceSnapshot;
  w12Files: W12FileRecord[];
  commands: EvidenceCommandRecord[];
  entries: EvidenceEntry[];
}

export function activeVitestSpecs(
  specs: readonly VitestEvidenceSpec[] = W12_VITEST_EVIDENCE,
  goApproved = false,
): readonly VitestEvidenceSpec[] {
  return goApproved ? specs : specs.filter((s) => !s.goOnly);
}

export function w12FileRecords(
  specs: readonly VitestEvidenceSpec[] = W12_VITEST_EVIDENCE,
): W12FileRecord[] {
  return specs.map((s) => ({
    name: s.name,
    file: s.file,
    producerSlice: s.producerSlice,
    livePg: s.livePg === true,
    hEvidence: s.hEvidence === true,
    lEvidence: s.lEvidence === true,
    goOnly: s.goOnly === true,
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// vitest JSON parsing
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
// Pure helpers: env isolation, governance extraction, owner decisions
// ---------------------------------------------------------------------------------------------------------------------

export function w12VariablesDefinedIn(envFileText: string): string[] {
  const found = new Set<string>();
  for (const raw of envFileText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw);
    if (m && W12_VARIABLE_PATTERN.test(m[1]!)) found.add(m[1]!);
  }
  return [...found].sort();
}

export function baseChildEnv(parentEnv: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && !W12_VARIABLE_PATTERN.test(key)) env[key] = value;
  }
  return env;
}

function unwrapExpr(node: ts.Expression): ts.Expression {
  let current = node;
  while (
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isParenthesizedExpression(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function propName(name: ts.PropertyName): string | null {
  if (
    ts.isIdentifier(name) ||
    ts.isStringLiteral(name) ||
    ts.isNoSubstitutionTemplateLiteral(name) ||
    ts.isNumericLiteral(name)
  ) {
    return name.text;
  }
  return null;
}

function stringExprValue(node: ts.Expression): string | null {
  const u = unwrapExpr(node);
  if (ts.isStringLiteral(u) || ts.isNoSubstitutionTemplateLiteral(u)) return u.text;
  if (ts.isBinaryExpression(u) && u.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = stringExprValue(u.left);
    const right = stringExprValue(u.right);
    return left !== null && right !== null ? left + right : null;
  }
  return null;
}

/** Extracts `realtime-game` and `game-core` entries plus any `TARGET_AUTHORITY` keys from `check-core-runtime-boundaries.ts`. */
export function extractGovernanceSnapshot(boundarySourceText: string): GovernanceSnapshot {
  const sf = ts.createSourceFile(BOUNDARY_SCRIPT, boundarySourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let govObj: ts.ObjectLiteralExpression | null = null;
  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.name.text === "migrationGovernance" && decl.initializer) {
        const init = unwrapExpr(decl.initializer);
        if (ts.isObjectLiteralExpression(init)) govObj = init;
      }
    }
  }
  if (!govObj) {
    return { "realtime-game": null, "game-core": null, targetAuthorityContexts: [] };
  }

  const readEntry = (obj: ts.ObjectLiteralExpression): GovernanceEntrySnapshot | null => {
    const fields = new Map<string, string>();
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop) || !prop.name) continue;
      const k = propName(prop.name);
      if (!k) continue;
      const val = stringExprValue(prop.initializer);
      if (val !== null) fields.set(k, val);
    }
    if (!fields.has("migrationState")) return null;
    return {
      migrationState: fields.get("migrationState") ?? "",
      targetRuntime: fields.get("targetRuntime") ?? "",
      currentAuthority: fields.get("currentAuthority") ?? "",
      notes: fields.get("notes") ?? "",
    };
  };

  let realtimeGame: GovernanceEntrySnapshot | null = null;
  let gameCore: GovernanceEntrySnapshot | null = null;
  const targetAuthorityContexts: string[] = [];

  for (const prop of govObj.properties) {
    if (!ts.isPropertyAssignment(prop) || !prop.name) continue;
    const key = propName(prop.name);
    if (!key) continue;
    const body = unwrapExpr(prop.initializer);
    if (!ts.isObjectLiteralExpression(body)) continue;
    const snap = readEntry(body);
    if (!snap) continue;
    if (snap.migrationState === "TARGET_AUTHORITY") targetAuthorityContexts.push(key);
    if (key === "realtime-game") realtimeGame = snap;
    if (key === "game-core") gameCore = snap;
  }

  return { "realtime-game": realtimeGame, "game-core": gameCore, targetAuthorityContexts };
}

/** Parses Owner decision overrides from `WAVE12_EXECUTION_BRIEF.md` §7 (defaults to pending). */
export function parseOwnerDecisionsFromBrief(briefText: string | null): OwnerDecisions {
  const base: OwnerDecisions = {
    scope: "pending",
    goApproved: "pending",
    goDepsApproved: "pending",
    cgoAvailable: "absent",
  };
  if (!briefText) return base;
  const sec7Idx = briefText.indexOf("## 7.");
  const section = sec7Idx >= 0 ? briefText.slice(sec7Idx) : briefText;
  if (/W12-HUM-SCOPE\s*[:=]\s*(?:not[_ ]enabled|deferred)/i.test(section)) {
    base.scope = "not_enabled";
  } else if (/W12-HUM-SCOPE\s*[:=]\s*enabled/i.test(section)) {
    base.scope = "enabled";
  }
  if (/W12-HUM-GO\s*[:=]\s*approved/i.test(section)) {
    base.goApproved = "approved";
  } else if (/W12-HUM-GO\s*[:=]\s*rejected/i.test(section)) {
    base.goApproved = "rejected";
  }
  if (/W12-HUM-GO-DEPS\s*[:=]\s*approved/i.test(section)) {
    base.goDepsApproved = "approved";
  } else if (/W12-HUM-GO-DEPS\s*[:=]\s*rejected/i.test(section)) {
    base.goDepsApproved = "rejected";
  }
  if (/W12-HUM-CGO\s*[:=]\s*available/i.test(section)) {
    base.cgoAvailable = "available";
  }
  return base;
}

// ---------------------------------------------------------------------------------------------------------------------
// Command plan
// ---------------------------------------------------------------------------------------------------------------------

export interface PlannedCommand {
  name: string;
  kind: CommandKind;
  producerSlice: string;
  executable: "node" | "go" | "gofmt";
  cwdRelative?: string;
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
  goApproved?: boolean;
  cgoAvailable?: boolean;
  vitest?: readonly VitestEvidenceSpec[];
}): PlannedCommand[] {
  const goApproved = options.goApproved === true;
  const cgoAvailable = options.cgoAvailable === true;
  const hostPort = livePgHostPort(options.livePgUrl);
  const base = baseChildEnv(options.parentEnv);

  const plan: PlannedCommand[] = [
    {
      name: BOUNDARIES_COMMAND,
      kind: "boundaries",
      producerSlice: "W12 (test:boundaries)",
      executable: "node",
      args: [TSX_CLI, BOUNDARY_SCRIPT],
      env: { ...base },
      log: `commands/${BOUNDARIES_COMMAND}.log`,
    },
    {
      name: CONTRACTS_COMMAND,
      kind: "contracts-check",
      producerSlice: "W12 (contracts:check)",
      executable: "node",
      args: [CONTRACTS_GENERATOR, "--check"],
      env: { ...base },
      log: `commands/${CONTRACTS_COMMAND}.log`,
    },
    {
      name: FULL_VITEST_COMMAND,
      kind: "vitest-full",
      producerSlice: "W12 (full vitest)",
      executable: "node",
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
  ];

  const specs = options.vitest ?? activeVitestSpecs(W12_VITEST_EVIDENCE, goApproved);
  for (const spec of specs) {
    const report = vitestReportPath(spec.name);
    const env = { ...base };
    if (spec.livePg) {
      env[LIVE_PG_REQUIRED_VAR] = "1";
      env[LIVE_PG_URL_VAR] = options.livePgUrl;
    }
    if (spec.hEvidence) {
      env[H_EVIDENCE_DIR_VAR] = path.join(options.evidenceDir, H_EVIDENCE_SUBDIR);
    }
    if (spec.lEvidence) {
      env[L_EVIDENCE_DIR_VAR] = path.join(options.evidenceDir, L_EVIDENCE_SUBDIR);
    }
    if (spec.requiresGoWhenApproved && goApproved) {
      env[GO_REQUIRED_VAR] = "1";
    }
    plan.push({
      name: spec.name,
      kind: spec.livePg ? "vitest-live-pg" : "vitest-targeted",
      producerSlice: spec.producerSlice,
      executable: "node",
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
      ...(spec.livePg ? { livePgHostPort: hostPort } : {}),
    });
  }

  if (goApproved) {
    plan.push(
      {
        name: GO_VET_COMMAND,
        kind: "go-vet",
        producerSlice: "W12-GA1/GB/GC",
        executable: "go",
        cwdRelative: GO_MODULE_DIR,
        args: ["vet", "./..."],
        env: { ...base },
        log: `commands/${GO_VET_COMMAND}.log`,
      },
      {
        name: GO_TEST_COMMAND,
        kind: "go-test",
        producerSlice: "W12-GA1/GA2/GB/GC",
        executable: "go",
        cwdRelative: GO_MODULE_DIR,
        args: cgoAvailable ? ["test", "-race", "./..."] : ["test", "./..."],
        env: { ...base },
        log: `commands/${GO_TEST_COMMAND}.log`,
      },
      {
        name: GO_FMT_COMMAND,
        kind: "go-fmt",
        producerSlice: "W12-GA1/GA2/GB/GC",
        executable: "gofmt",
        cwdRelative: GO_MODULE_DIR,
        args: ["-l", "."],
        env: { ...base },
        log: `commands/${GO_FMT_COMMAND}.log`,
      },
      {
        name: GO_MOD_VERIFY_COMMAND,
        kind: "go-mod-verify",
        producerSlice: "W12-GA1",
        executable: "go",
        cwdRelative: GO_MODULE_DIR,
        args: ["mod", "verify"],
        env: { ...base },
        log: `commands/${GO_MOD_VERIFY_COMMAND}.log`,
      },
    );
  }

  return plan;
}

// ---------------------------------------------------------------------------------------------------------------------
// Collection runner
// ---------------------------------------------------------------------------------------------------------------------

export interface CollectDeps {
  repoRoot: string;
  evidenceDir: string;
  gitHead(): string;
  gitPorcelain(): string[];
  run(command: PlannedCommand, absLogPath: string): Promise<number>;
  now(): string;
  log(message: string): void;
  goVersion?(): string | null;
}

export interface CollectOptions {
  livePgUrl: string | undefined;
  parentEnv: Readonly<Record<string, string | undefined>>;
  goApproved?: boolean;
  ownerDecisions?: OwnerDecisions;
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

export function assertEvidenceDirIsBuildOutput(repoRoot: string, evidenceDir: string): void {
  const rel = toPosix(path.relative(repoRoot, evidenceDir));
  if (!/^services\/spring-platform\/platform-[a-z-]+\/target\/[^/.][^/]*(\/[^/.][^/]*)*$/.test(rel)) {
    throw new CollectEvidenceRefusedError(
      `the evidence directory must be inside services/spring-platform/<module>/target/ (got ${rel || "."})`,
    );
  }
}

export function preflight(
  repoRoot: string,
  options: CollectOptions,
  porcelain: readonly string[],
  evidenceDir?: string,
): void {
  if (evidenceDir !== undefined) assertEvidenceDirIsBuildOutput(repoRoot, evidenceDir);
  const dirty = porcelainOutsideDocs(porcelain);
  if (dirty.length > 0) {
    throw new CollectEvidenceRefusedError(`git status --porcelain lists changes outside docs/**: ${dirty.join(" | ")}`);
  }
  livePgHostPort(options.livePgUrl);
  for (const envFile of [".env", ".env.local"]) {
    const abs = path.join(repoRoot, envFile);
    if (!fs.existsSync(abs)) continue;
    const defined = w12VariablesDefinedIn(fs.readFileSync(abs, "utf8"));
    if (defined.length > 0) {
      throw new CollectEvidenceRefusedError(
        `${envFile} defines ${defined.join(", ")} (vitest-setup loads it); remove it before the evidence run`,
      );
    }
  }
  const goApproved = options.goApproved === true;
  const specs = options.vitest ?? activeVitestSpecs(W12_VITEST_EVIDENCE, goApproved);
  const names = specs.map((s) => s.name);
  if (new Set(names).size !== names.length) throw new CollectEvidenceRefusedError("duplicate vitest evidence names");
  const files = specs.map((s) => s.file);
  if (new Set(files).size !== files.length) throw new CollectEvidenceRefusedError("a vitest evidence file is cited twice");

  const requiredFiles = [
    ...files,
    TSX_CLI,
    VITEST_CLI,
    BOUNDARY_SCRIPT,
    CONTRACTS_GENERATOR,
    ...(goApproved ? [`${GO_MODULE_DIR}/go.mod`] : []),
  ];
  const missing = requiredFiles.filter((file) => !fs.existsSync(path.join(repoRoot, file)));
  if (missing.length > 0) {
    throw new CollectEvidenceRefusedError(`cited files are missing: ${missing.join(", ")}`);
  }
}

export async function collectEvidence(
  options: CollectOptions,
  deps: CollectDeps,
): Promise<{ exitCode: number; index: EvidenceIndex | null }> {
  const goApproved = options.goApproved === true;
  const specs = options.vitest ?? activeVitestSpecs(W12_VITEST_EVIDENCE, goApproved);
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

  const briefPath = path.join(deps.repoRoot, "docs/architecture/WAVE12_EXECUTION_BRIEF.md");
  const ownerDecisions =
    options.ownerDecisions ??
    parseOwnerDecisionsFromBrief(fs.existsSync(briefPath) ? fs.readFileSync(briefPath, "utf8") : null);
  if (goApproved) {
    ownerDecisions.goApproved = "approved";
    if (ownerDecisions.goDepsApproved === "pending") ownerDecisions.goDepsApproved = "approved";
    if (ownerDecisions.scope === "pending") ownerDecisions.scope = "enabled";
  }

  const boundaryAbs = path.join(deps.repoRoot, BOUNDARY_SCRIPT);
  const governance = fs.existsSync(boundaryAbs)
    ? extractGovernanceSnapshot(fs.readFileSync(boundaryAbs, "utf8"))
    : { "realtime-game": null, "game-core": null, targetAuthorityContexts: [] };

  const startedAt = deps.now();
  fs.rmSync(deps.evidenceDir, { recursive: true, force: true });
  for (const sub of ["vitest", "commands", H_EVIDENCE_SUBDIR, L_EVIDENCE_SUBDIR]) {
    fs.mkdirSync(path.join(deps.evidenceDir, sub), { recursive: true });
  }

  const commands: EvidenceCommandRecord[] = [];
  const entries: EvidenceEntry[] = [];
  let failed = false;

  const plan = buildEvidencePlan({
    evidenceDir: deps.evidenceDir,
    livePgUrl: options.livePgUrl!,
    parentEnv: options.parentEnv,
    goApproved,
    cgoAvailable: ownerDecisions.cgoAvailable === "available",
    vitest: specs,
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

  // Index H & L reports + any stray artifacts
  const known = new Set(entries.map((e) => e.path));
  for (const abs of walkFiles(deps.evidenceDir)) {
    const rel = toPosix(path.relative(deps.evidenceDir, abs));
    if (known.has(rel) || rel === INDEX_FILE_NAME) continue;
    if (rel.startsWith("vitest/") || rel.startsWith("commands/")) continue;
    const kind: EvidenceKind =
      rel === H_REPORT_PATH ? "h-report" : rel === L_REPORT_PATH ? "l-report" : "artifact";
    const slice = rel.startsWith(`${H_EVIDENCE_SUBDIR}/`)
      ? "W12-H"
      : rel.startsWith(`${L_EVIDENCE_SUBDIR}/`)
        ? "W12-L"
        : "unknown";
    entries.push(makeEntry(deps.evidenceDir, rel, slice, kind));
  }

  const requiresHReport = specs.some((s) => s.hEvidence);
  if (requiresHReport && !entries.some((e) => e.path === H_REPORT_PATH)) {
    failed = true;
    deps.log(`collect-evidence: W12-H wrote no ${H_REPORT_PATH}`);
  }
  const requiresLReport = specs.some((s) => s.lEvidence);
  if (requiresLReport && !entries.some((e) => e.path === L_REPORT_PATH)) {
    failed = true;
    deps.log(`collect-evidence: W12-L wrote no ${L_REPORT_PATH}`);
  }

  let goToolchain: GoToolchainEvidence;
  if (!goApproved) {
    goToolchain = {
      status: "NOT_RUN",
      reason:
        ownerDecisions.scope === "not_enabled"
          ? "W12-HUM-SCOPE is not enabled (explicitly deferred under §M44)"
          : "W12-HUM-GO / W12-HUM-GO-DEPS not yet approved",
      goVersion: null,
      vetExitCode: null,
      testExitCode: null,
      fmtClean: null,
      modVerifyExitCode: null,
      raceRan: false,
      raceGapReason: "Go slices NOT_RUN; C compiler absent on windows/amd64 (D-W12-21, W12-HUM-CGO)",
      parityPassed: null,
      forbiddenEnvPassed: null,
    };
  } else {
    const cmdExit = (name: string) => commands.find((c) => c.name === name)?.exitCode ?? null;
    const fmtLogPath = path.join(deps.evidenceDir, `commands/${GO_FMT_COMMAND}.log`);
    const fmtClean =
      cmdExit(GO_FMT_COMMAND) === 0 &&
      fs.existsSync(fmtLogPath) &&
      fs.readFileSync(fmtLogPath, "utf8").trim() === "";
    const testLogPath = path.join(deps.evidenceDir, `commands/${GO_TEST_COMMAND}.log`);
    const testLogText = fs.existsSync(testLogPath) ? fs.readFileSync(testLogPath, "utf8") : "";
    const vetExitCode = cmdExit(GO_VET_COMMAND);
    const testExitCode = cmdExit(GO_TEST_COMMAND);
    const modVerifyExitCode = cmdExit(GO_MOD_VERIFY_COMMAND);
    const raceRan = ownerDecisions.cgoAvailable === "available" && testExitCode === 0;
    goToolchain = {
      status: "RAN",
      reason: null,
      goVersion: deps.goVersion?.() ?? null,
      vetExitCode,
      testExitCode,
      fmtClean,
      modVerifyExitCode,
      raceRan,
      raceGapReason: raceRan ? null : "go test ran without -race (no C compiler on windows/amd64; W12-EXT-HOSTED-CI)",
      parityPassed: testExitCode === 0 && !/FAIL\s+.*parity/i.test(testLogText),
      forbiddenEnvPassed: testExitCode === 0 && !/FAIL\s+.*forbidden_env/i.test(testLogText),
    };
  }

  const porcelainAtEnd = deps.gitPorcelain();
  if (porcelainOutsideDocs(porcelainAtEnd).length > 0) {
    failed = true;
    deps.log(
      `collect-evidence: tree is dirty outside docs/** after the run: ${porcelainOutsideDocs(porcelainAtEnd).join(" | ")}`,
    );
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const index: EvidenceIndex = {
    indexVersion: INDEX_VERSION,
    evidenceCommit,
    porcelainAtStart: [...porcelainAtStart],
    porcelainAtEnd,
    startedAt,
    finishedAt: deps.now(),
    ownerDecisions,
    goToolchain,
    governance,
    w12Files: w12FileRecords(specs),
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
// Real CLI dependencies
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

function detectGoVersion(): string | null {
  try {
    return execFileSync("go", ["version"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

function runCommand(repoRoot: string, command: PlannedCommand, absLogPath: string): Promise<number> {
  return new Promise((resolve) => {
    const out = fs.createWriteStream(absLogPath);
    const exe = command.executable === "node" ? process.execPath : command.executable;
    const cwd = command.cwdRelative ? path.join(repoRoot, command.cwdRelative) : repoRoot;
    const child = spawn(exe, command.args, {
      cwd,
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
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

async function main(argv: readonly string[]): Promise<number> {
  const livePgUrl = arg(argv, "--live-pg-url");
  const goApproved = argv.includes("--go-required") || process.env.W12_GO_REQUIRED === "1";
  const evidenceDir = path.resolve(REPO_ROOT, arg(argv, "--evidence-dir") ?? EVIDENCE_DIR_REL);
  if (argv.includes("--plan")) {
    const plan = buildEvidencePlan({
      evidenceDir,
      livePgUrl: livePgUrl ?? "",
      parentEnv: process.env,
      goApproved,
    });
    const printable = plan.map((c) => ({
      name: c.name,
      kind: c.kind,
      producerSlice: c.producerSlice,
      executable: c.executable,
      argv: [c.executable, ...c.args],
      log: c.log,
      report: c.report ?? null,
      w12Vars: Object.keys(c.env).filter((v) => W12_VARIABLE_PATTERN.test(v)).sort(),
      livePgHostPort: c.livePgHostPort ?? null,
    }));
    process.stdout.write(`${JSON.stringify({ evidenceDir: toPosix(evidenceDir), commands: printable }, null, 2)}\n`);
    return EXIT_OK;
  }
  const { exitCode } = await collectEvidence(
    { livePgUrl, parentEnv: process.env, goApproved },
    {
      repoRoot: REPO_ROOT,
      evidenceDir,
      gitHead: () => gitHeadCommit(REPO_ROOT),
      gitPorcelain: () => gitPorcelainLines(REPO_ROOT),
      run: (command, absLog) => runCommand(REPO_ROOT, command, absLog),
      now: () => new Date().toISOString(),
      log: (message) => process.stderr.write(`${message}\n`),
      goVersion: detectGoVersion,
    },
  );
  return exitCode;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w12/collect-evidence.ts")) {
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
