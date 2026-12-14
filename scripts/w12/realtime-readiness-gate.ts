/**
 * W12-V (WAVE12_EXECUTION_BRIEF §4 "W12-V", §5 exit list) — the Wave 12 realtime readiness gate.
 *
 * Reads ONLY `evidence-index.json` (written by `scripts/w12/collect-evidence.ts`) and the sha256-verified files it
 * indexes, plus git (read-only) for the evidence identity check. Maps indexed evidence deterministically onto §5's
 * 15 exit rows (E1–E14, including E8a/E8b) with statuses `PASS | PARTIAL | BLOCKED_OWNER | NOT_APPLICABLE | FAIL`.
 *
 * Evidence identity ("stale"; WAVE11 L501 pattern, adapted to W12-O):
 *   Only `docs/**`, `*.md`, and these TWO AST-masked files may differ between `evidenceCommit` and HEAD / worktree:
 *     - `scripts/check-core-runtime-boundaries.ts`: ONLY `currentAuthority` and `notes` string values of
 *       `["realtime-game", "game-core"]` inside `migrationGovernance` replaced by `""`.
 *     - `src/test/architecture-boundaries.test.ts`: ONLY the unique closure-coupling `it(...)` matching
 *       `^keeps the Wave .* governance notes truthful` inside `describe("M8 migration governance state machine", ...)`.
 *
 * Usage:
 *   npx tsx scripts/w12/realtime-readiness-gate.ts [--index <evidence-index.json>] [--out <gate.json>] [--go-required]
 * Exit: 0 = PASS / PARTIAL / DEFERRED, 1 = FAIL, 2 = usage error.
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { maskArchitectureBoundariesTest, realGit, type GitPort, type MaskResult } from "../w6/serving-readiness-gate";
import {
  BOUNDARIES_COMMAND,
  COMMAND_KINDS,
  CONTRACTS_COMMAND,
  EVIDENCE_DIR_REL,
  EVIDENCE_KINDS,
  FULL_VITEST_COMMAND,
  GO_FMT_COMMAND,
  GO_MOD_VERIFY_COMMAND,
  GO_TEST_COMMAND,
  GO_VET_COMMAND,
  H_REPORT_PATH,
  INDEX_FILE_NAME,
  L_REPORT_PATH,
  REPO_ROOT,
  W12_VITEST_EVIDENCE,
  W12H_REPORT_SCHEMA,
  W12H_REQUIRED_TESTS,
  W12L_REPORT_SCHEMA,
  activeVitestSpecs,
  countsFor,
  isDocsPath,
  parseVitestRun,
  porcelainOutsideDocs,
  reportNamesFile,
  sha256Hex,
  toPosix,
  vitestLogPath,
  vitestReportPath,
  w12FileRecords,
  type EvidenceEntry,
  type GoToolchainEvidence,
  type GovernanceSnapshot,
  type OwnerDecisions,
  type VitestEvidenceSpec,
} from "./collect-evidence";
import { O36_ROW_11_FINALIZE_P95_MAX_MS } from "./load/report";

export { maskArchitectureBoundariesTest, realGit, type GitPort, type MaskResult };

export const GATE_ID = "w12-realtime-readiness";
export const GATE_VERSION = 1;
export const BOUNDARY_SCRIPT_PATH = "scripts/check-core-runtime-boundaries.ts";
export const ARCHITECTURE_TEST_PATH = "src/test/architecture-boundaries.test.ts";
export const MASKED_GOVERNANCE_ENTRIES = ["realtime-game", "game-core"] as const;
export const MASKED_GOVERNANCE_FIELDS = ["currentAuthority", "notes"] as const;
export const SKIPPED_LINE = /\[[A-Za-z0-9_.:-]+\] SKIPPED\b/;

export type ExitRowId =
  | "E1"
  | "E2"
  | "E3"
  | "E4"
  | "E5"
  | "E6"
  | "E7"
  | "E8a"
  | "E8b"
  | "E9"
  | "E10"
  | "E11"
  | "E12"
  | "E13"
  | "E14";

export const EXIT_ROW_IDS: readonly ExitRowId[] = [
  "E1",
  "E2",
  "E3",
  "E4",
  "E5",
  "E6",
  "E7",
  "E8a",
  "E8b",
  "E9",
  "E10",
  "E11",
  "E12",
  "E13",
  "E14",
];

export type ExitRowStatus = "PASS" | "PARTIAL" | "BLOCKED_OWNER" | "NOT_APPLICABLE" | "FAIL";
export type GateVerdict = "PASS" | "PARTIAL" | "DEFERRED" | "FAIL";

// ---------------------------------------------------------------------------------------------------------------------
// AST masks for W12-O's two registry files
// ---------------------------------------------------------------------------------------------------------------------

function parseSource(fileName: string, text: string): ts.SourceFile {
  return ts.createSourceFile(fileName, text.replace(/\r\n/g, "\n"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function printWithReplacements(source: ts.SourceFile, replacements: Map<ts.Node, ts.Node>): string {
  const result = ts.transform(source, [
    (context) => (root) => {
      const visit = (node: ts.Node): ts.Node => replacements.get(node) ?? ts.visitEachChild(node, visit, context);
      return ts.visitNode(root, visit) as ts.SourceFile;
    },
  ]);
  try {
    return ts.createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments: false }).printFile(result.transformed[0]!);
  } finally {
    result.dispose();
  }
}

function unwrapExpression(node: ts.Expression): ts.Expression {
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

function propertyNameText(name: ts.PropertyName): string | null {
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

function topLevelInitializer(source: ts.SourceFile, variable: string): ts.Expression | string {
  const found: ts.VariableDeclaration[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.name.text === variable) found.push(decl);
    }
  }
  if (found.length !== 1) return `expected exactly one top-level ${variable} declaration, found ${found.length}`;
  const init = found[0]!.initializer;
  if (!init) return `${variable} has no initializer`;
  return unwrapExpression(init);
}

/** `scripts/check-core-runtime-boundaries.ts` with `currentAuthority` / `notes` of `realtime-game` & `game-core` blanked. */
export function maskBoundaryScript(text: string): MaskResult {
  const source = parseSource(BOUNDARY_SCRIPT_PATH, text);
  const init = topLevelInitializer(source, "migrationGovernance");
  if (typeof init === "string") return { ok: false, reason: init };
  if (!ts.isObjectLiteralExpression(init)) {
    return { ok: false, reason: "migrationGovernance is not initialised with an object literal" };
  }
  const replacements = new Map<ts.Node, ts.Node>();
  for (const key of MASKED_GOVERNANCE_ENTRIES) {
    const sameName = init.properties.filter((p) => p.name !== undefined && propertyNameText(p.name) === key);
    const entries = sameName.filter((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p));
    if (entries.length !== 1 || sameName.length !== 1) {
      return { ok: false, reason: `expected exactly one "${key}" migrationGovernance entry, found ${sameName.length}` };
    }
    const body = unwrapExpression(entries[0]!.initializer);
    if (!ts.isObjectLiteralExpression(body)) {
      return { ok: false, reason: `the "${key}" entry is not an object literal` };
    }
    for (const prop of body.properties) {
      if (!prop.name) continue;
      const field = propertyNameText(prop.name);
      if (field === null || !(MASKED_GOVERNANCE_FIELDS as readonly string[]).includes(field)) continue;
      if (!ts.isPropertyAssignment(prop)) {
        return { ok: false, reason: `"${key}".${field} is not a plain property assignment` };
      }
      replacements.set(prop.initializer, ts.factory.createStringLiteral(""));
    }
  }
  return { ok: true, printed: printWithReplacements(source, replacements) };
}

export const REGISTRY_MASKS: Readonly<Record<string, (text: string) => MaskResult>> = {
  [BOUNDARY_SCRIPT_PATH]: maskBoundaryScript,
  [ARCHITECTURE_TEST_PATH]: maskArchitectureBoundariesTest,
};

export function checkPostEvidenceDiff(
  git: GitPort,
  evidenceCommit: string,
): { reasons: string[]; diff: string[]; head: string | null } {
  const reasons: string[] = [];
  const head = git.head();
  if (!head) return { reasons: ["git rev-parse HEAD failed"], diff: [], head };
  if (!git.commitExists(evidenceCommit)) {
    return { reasons: [`evidenceCommit ${evidenceCommit} is not a commit of this repository`], diff: [], head };
  }
  const committed = git.diffNames(evidenceCommit, "HEAD");
  const worktree = git.diffNames(evidenceCommit, null);
  if (committed === null || worktree === null) {
    return { reasons: [`git diff against ${evidenceCommit} failed`], diff: [], head };
  }
  const untracked = git.untracked();
  const diff = [...new Set([...committed, ...worktree, ...untracked].map(toPosix))].sort();
  const committedSet = new Set(committed.map(toPosix));
  const worktreeSet = new Set([...worktree, ...untracked].map(toPosix));

  for (const file of diff) {
    if (isDocsPath(file) || file.endsWith(".md")) continue;
    const mask = REGISTRY_MASKS[file];
    if (!mask) {
      reasons.push(`post-evidence change outside docs/**, *.md and W12-O registry rows: ${file}`);
      continue;
    }
    const baseText = git.show(evidenceCommit, file);
    if (baseText === null) {
      reasons.push(`${file} does not exist at evidenceCommit`);
      continue;
    }
    const base = mask(baseText);
    if (!base.ok) {
      reasons.push(`${file} at evidenceCommit: ${base.reason}`);
      continue;
    }
    const revisions: Array<[string, string | null]> = [];
    if (committedSet.has(file)) revisions.push(["HEAD", git.show("HEAD", file)]);
    if (worktreeSet.has(file)) revisions.push(["working tree", git.readWorktree(file)]);
    for (const [label, text] of revisions) {
      if (text === null) {
        reasons.push(`${file} is missing in ${label}`);
        continue;
      }
      const current = mask(text);
      if (!current.ok) reasons.push(`${file} in ${label}: ${current.reason}`);
      else if (current.printed !== base.printed) {
        reasons.push(`${file} changed outside the W12-O-owned rows (${label} vs evidenceCommit)`);
      }
    }
  }
  return { reasons, diff, head };
}

// ---------------------------------------------------------------------------------------------------------------------
// Evaluation types & helpers
// ---------------------------------------------------------------------------------------------------------------------

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSafeRelative(p: string): boolean {
  if (p === "" || p.includes("\\") || p.startsWith("/") || /^[A-Za-z]:/.test(p)) return false;
  return p.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

function isCount(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

interface LoadedEntry {
  entry: EvidenceEntry;
  text: string | null;
}

type Loaded = ReadonlyMap<string, LoadedEntry>;

export interface ToleratedSkip {
  file: string;
  skipped: number;
  w12File: boolean;
}

export interface SliceSummary {
  producerSlice: string;
  files: number;
  tests: number;
}

export interface ExitRowResult {
  id: ExitRowId;
  criterion: string;
  status: ExitRowStatus;
  owner: string | null;
  reason: string;
  evidence: string[];
  findings: string[];
}

export interface GateReport {
  gate: string;
  gateVersion: number;
  verdict: GateVerdict;
  devReady: GateVerdict;
  goRequired: boolean;
  indexPath: string;
  indexSha256: string | null;
  evidenceCommit: string | null;
  headCommit: string | null;
  identity: { current: boolean; reasons: string[] };
  postEvidenceDiff: string[];
  findings: string[];
  toleratedSkips: ToleratedSkip[];
  slices: SliceSummary[];
  ownerDecisions: OwnerDecisions | null;
  goToolchain: GoToolchainEvidence | null;
  rows: ExitRowResult[];
}

export interface GateOptions {
  indexPath: string;
  git: GitPort;
  goRequired?: boolean;
  vitest?: readonly VitestEvidenceSpec[];
}

function emptyReport(indexPath: string, goRequired: boolean, reason: string, indexSha256: string | null = null): GateReport {
  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict: "FAIL",
    devReady: "FAIL",
    goRequired,
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit: null,
    headCommit: null,
    identity: { current: false, reasons: [reason] },
    postEvidenceDiff: [],
    findings: [],
    toleratedSkips: [],
    slices: [],
    ownerDecisions: null,
    goToolchain: null,
    rows: EXIT_ROW_IDS.map((id) => ({
      id,
      criterion: id,
      status: "FAIL",
      owner: null,
      reason: `evidence not current: ${reason}`,
      evidence: [],
      findings: [],
    })),
  };
}

function commandRecords(index: Json): Map<string, Json> {
  const out = new Map<string, Json>();
  for (const raw of Array.isArray(index.commands) ? (index.commands as unknown[]) : []) {
    if (isObject(raw) && typeof raw.name === "string") out.set(raw.name, raw);
  }
  return out;
}

function checkW12FileList(index: Json, specs: readonly VitestEvidenceSpec[]): string[] {
  if (!Array.isArray(index.w12Files)) return ["the index has no w12Files list"];
  const key = (r: unknown): string =>
    isObject(r)
      ? JSON.stringify([r.name, r.file, r.producerSlice, r.livePg === true, r.hEvidence === true, r.lEvidence === true, r.goOnly === true])
      : "?";
  const listed = (index.w12Files as unknown[]).map(key);
  const required = w12FileRecords(specs).map(key);
  const findings: string[] = [];
  if (new Set(listed).size !== listed.length) findings.push("w12Files lists a file twice");
  for (const r of required) if (!listed.includes(r)) findings.push(`w12Files lacks ${r}`);
  for (const l of listed) if (!required.includes(l)) findings.push(`w12Files lists an unexpected entry ${l}`);
  return findings;
}

function checkCommand(name: string, commands: Map<string, Json>, loaded: Loaded, requireLog = true): string[] {
  const c = commands.get(name);
  if (!c) return [`evidence command ${name} is missing from the index`];
  const findings: string[] = [];
  if (c.exitCode !== 0) findings.push(`evidence command ${name} exited ${String(c.exitCode)}`);
  if (typeof c.kind !== "string" || !(COMMAND_KINDS as readonly string[]).includes(c.kind)) {
    findings.push(`evidence command ${name} has no valid kind`);
  }
  const log = typeof c.log === "string" ? c.log : null;
  const logEntry = log ? loaded.get(log) : undefined;
  if (requireLog && (!logEntry || logEntry.entry.kind !== "log")) {
    findings.push(`evidence command ${name} has no kind "log" entry`);
  }
  return findings;
}

function checkW12File(
  spec: VitestEvidenceSpec,
  commands: Map<string, Json>,
  loaded: Loaded,
): { findings: string[]; tests: number } {
  const findings = checkCommand(spec.name, commands, loaded);
  const c = commands.get(spec.name);
  if (c && c.file !== spec.file) {
    findings.push(`evidence command ${spec.name} ran ${JSON.stringify(c.file ?? null)}, expected ${spec.file}`);
  }
  const rel = vitestReportPath(spec.name);
  const item = loaded.get(rel);
  if (!item) return { findings: [...findings, `${rel}: not in evidence-index.json`], tests: 0 };
  if (item.entry.kind !== "vitest-json") {
    return { findings: [...findings, `${rel}: indexed as kind "${item.entry.kind}"`], tests: 0 };
  }
  if (item.text === null) return { findings, tests: 0 };
  let run: ReturnType<typeof parseVitestRun>;
  try {
    run = parseVitestRun(item.text);
  } catch (err) {
    return { findings: [...findings, `${rel}: ${err instanceof Error ? err.message : String(err)}`], tests: 0 };
  }
  const counts = countsFor("vitest-json", item.text);
  if (
    item.entry.tests !== counts.tests ||
    item.entry.skipped !== counts.skipped ||
    item.entry.failures !== counts.failures
  ) {
    findings.push(`${rel}: the index counts differ from the report's own counts`);
  }
  if ((counts.skipped ?? 0) > 0 || run.files.some((f) => f.skipped > 0)) {
    const skippedCount = Math.max(
      counts.skipped ?? 0,
      run.files.reduce((n, f) => n + f.skipped, 0),
    );
    findings.push(`${rel}: skipped = ${skippedCount} in W12 file ${spec.file}`);
  }
  if ((counts.failures ?? 0) > 0 || !run.success) {
    findings.push(`${rel}: failures = ${counts.failures} in W12 file ${spec.file}`);
  }
  if (run.numTotalTests === 0) {
    findings.push(`${rel}: zero tests ran for W12 file ${spec.file}`);
  }
  if (run.files.length !== 1 || !reportNamesFile(run.files[0]!.file, spec.file)) {
    findings.push(`${rel}: the report does not cover exactly ${spec.file}`);
  }
  if (spec.livePg) {
    if (typeof item.entry.livePgHostPort !== "string" || item.entry.livePgHostPort === "") {
      findings.push(`${rel}: a live-PG file without its lane host:port`);
    }
  }
  const logItem = loaded.get(vitestLogPath(spec.name));
  if (logItem?.text && SKIPPED_LINE.test(logItem.text)) {
    findings.push(`${vitestLogPath(spec.name)}: the captured log has a SKIPPED line (${SKIPPED_LINE.exec(logItem.text)![0]})`);
  }
  return { findings, tests: run.numTotalTests };
}

function checkFullRun(
  commands: Map<string, Json>,
  loaded: Loaded,
  specs: readonly VitestEvidenceSpec[],
): { findings: string[]; tolerated: ToleratedSkip[] } {
  const findings = checkCommand(FULL_VITEST_COMMAND, commands, loaded);
  const rel = vitestReportPath(FULL_VITEST_COMMAND);
  const item = loaded.get(rel);
  if (!item) return { findings: [...findings, `${rel}: not in evidence-index.json`], tolerated: [] };
  if (item.entry.kind !== "vitest-json") {
    return { findings: [...findings, `${rel}: indexed as kind "${item.entry.kind}"`], tolerated: [] };
  }
  if (item.text === null) return { findings, tolerated: [] };
  let run: ReturnType<typeof parseVitestRun>;
  try {
    run = parseVitestRun(item.text);
  } catch (err) {
    return { findings: [...findings, `${rel}: ${err instanceof Error ? err.message : String(err)}`], tolerated: [] };
  }
  if (run.numFailedTests > 0) findings.push(`${rel}: numFailedTests = ${run.numFailedTests} in the full run`);
  if (run.numFailedTestSuites > 0) findings.push(`${rel}: numFailedTestSuites = ${run.numFailedTestSuites} in the full run`);
  if (run.numTotalTests === 0) findings.push(`${rel}: the full run ran zero tests`);
  const tolerated = run.files
    .filter((f) => f.skipped > 0)
    .map((f) => ({ file: f.file, skipped: f.skipped, w12File: specs.some((s) => reportNamesFile(f.file, s.file)) }))
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { findings, tolerated };
}

function checkHReport(loaded: Loaded): string[] {
  const item = loaded.get(H_REPORT_PATH);
  if (!item) return [`${H_REPORT_PATH}: missing from evidence-index.json (W12-H report required)`];
  if (item.entry.kind !== "h-report") {
    return [`${H_REPORT_PATH}: indexed as kind "${item.entry.kind}", expected "h-report"`];
  }
  if (item.text === null) return [`${H_REPORT_PATH}: missing or sha256 mismatch`];
  let json: unknown;
  try {
    json = JSON.parse(item.text);
  } catch {
    return [`${H_REPORT_PATH}: not valid JSON`];
  }
  if (!isObject(json)) return [`${H_REPORT_PATH}: not a JSON object`];
  const findings: string[] = [];
  if (json.schema !== W12H_REPORT_SCHEMA) {
    findings.push(`${H_REPORT_PATH}: schema is ${JSON.stringify(json.schema ?? null)}, expected "${W12H_REPORT_SCHEMA}"`);
  }
  if (!Array.isArray(json.notRunTests) || json.notRunTests.length > 0) {
    findings.push(`${H_REPORT_PATH}: notRunTests must be an empty array`);
  }
  const testsObj = isObject(json.tests) ? json.tests : null;
  if (!testsObj) {
    findings.push(`${H_REPORT_PATH}: tests object is missing`);
    return findings;
  }
  for (const id of W12H_REQUIRED_TESTS) {
    const entry = isObject(testsObj[id]) ? (testsObj[id] as Json) : null;
    if (!entry) {
      findings.push(`${H_REPORT_PATH}: required W12-H test "${id}" is missing`);
    } else if (entry.status !== "PASS") {
      findings.push(`${H_REPORT_PATH}: W12-H test "${id}" status is ${JSON.stringify(entry.status ?? null)}, expected "PASS"`);
    }
  }
  return findings;
}

function checkLReport(loaded: Loaded): { findings: string[]; finalizeP95Ms: number | null } {
  const item = loaded.get(L_REPORT_PATH);
  if (!item) return { findings: [`${L_REPORT_PATH}: missing from evidence-index.json (W12-L report required)`], finalizeP95Ms: null };
  if (item.entry.kind !== "l-report") {
    return { findings: [`${L_REPORT_PATH}: indexed as kind "${item.entry.kind}", expected "l-report"`], finalizeP95Ms: null };
  }
  if (item.text === null) return { findings: [`${L_REPORT_PATH}: missing or sha256 mismatch`], finalizeP95Ms: null };
  let json: unknown;
  try {
    json = JSON.parse(item.text);
  } catch {
    return { findings: [`${L_REPORT_PATH}: not valid JSON`], finalizeP95Ms: null };
  }
  if (!isObject(json)) return { findings: [`${L_REPORT_PATH}: not a JSON object`], finalizeP95Ms: null };

  const findings: string[] = [];
  let maxFinalizeP95: number | null = null;

  const validateSingleLoadReport = (label: string, r: Json): void => {
    if (r.schemaVersion !== "w12-load-report.v1") {
      findings.push(`${L_REPORT_PATH} (${label}): unexpected schemaVersion ${JSON.stringify(r.schemaVersion ?? null)}`);
      return;
    }
    const counts = isObject(r.counts) ? r.counts : null;
    if (!counts || typeof counts.errors !== "number" || counts.errors > 0) {
      findings.push(`${L_REPORT_PATH} (${label}): load report has errors > 0`);
    }
    if (!counts || typeof counts.inFlightLost !== "number" || counts.inFlightLost > 0) {
      findings.push(`${L_REPORT_PATH} (${label}): load report has inFlightLost > 0`);
    }
    const latencies = isObject(r.latenciesMs) ? r.latenciesMs : null;
    const finalize = latencies && isObject(latencies.finalize) ? latencies.finalize : null;
    if (!finalize || typeof finalize.p95 !== "number") {
      findings.push(`${L_REPORT_PATH} (${label}): missing latenciesMs.finalize.p95`);
    } else {
      maxFinalizeP95 = maxFinalizeP95 === null ? finalize.p95 : Math.max(maxFinalizeP95, finalize.p95);
      if (finalize.p95 > O36_ROW_11_FINALIZE_P95_MAX_MS) {
        findings.push(
          `${L_REPORT_PATH} (${label}): finalize p95 (${finalize.p95} ms) exceeds §O36 row 11 (${O36_ROW_11_FINALIZE_P95_MAX_MS} ms)`,
        );
      }
    }
  };

  if (json.schema === W12L_REPORT_SCHEMA && isObject(json.scenarios)) {
    const entries = Object.entries(json.scenarios);
    if (entries.length === 0) findings.push(`${L_REPORT_PATH}: scenarios map is empty`);
    for (const [name, val] of entries) {
      if (isObject(val)) validateSingleLoadReport(name, val);
      else findings.push(`${L_REPORT_PATH}: scenario "${name}" is not an object`);
    }
  } else {
    validateSingleLoadReport("single", json);
  }

  return { findings, finalizeP95Ms: maxFinalizeP95 };
}

function checkGovernanceSnapshot(gov: GovernanceSnapshot | null): string[] {
  if (!gov) return ["governance snapshot is missing from evidence-index.json"];
  const findings: string[] = [];
  if (gov.targetAuthorityContexts.length > 0) {
    findings.push(`TARGET_AUTHORITY is forbidden in Wave 12 (found: ${gov.targetAuthorityContexts.join(", ")})`);
  }
  if (!gov["realtime-game"]) {
    findings.push('governance["realtime-game"] snapshot is missing');
  } else if (gov["realtime-game"].migrationState !== "LEGACY_AUTHORITY") {
    findings.push(
      `governance["realtime-game"].migrationState is ${JSON.stringify(gov["realtime-game"].migrationState)}, expected "LEGACY_AUTHORITY"`,
    );
  }
  if (!gov["game-core"]) {
    findings.push('governance["game-core"] snapshot is missing');
  } else if (gov["game-core"].migrationState !== "LEGACY_AUTHORITY") {
    findings.push(
      `governance["game-core"].migrationState is ${JSON.stringify(gov["game-core"].migrationState)}, expected "LEGACY_AUTHORITY"`,
    );
  }
  return findings;
}

function parseGoToolchain(raw: unknown): GoToolchainEvidence | null {
  if (!isObject(raw)) return null;
  if (raw.status !== "RAN" && raw.status !== "NOT_RUN") return null;
  return {
    status: raw.status,
    reason: typeof raw.reason === "string" ? raw.reason : null,
    goVersion: typeof raw.goVersion === "string" ? raw.goVersion : null,
    vetExitCode: typeof raw.vetExitCode === "number" ? raw.vetExitCode : null,
    testExitCode: typeof raw.testExitCode === "number" ? raw.testExitCode : null,
    fmtClean: typeof raw.fmtClean === "boolean" ? raw.fmtClean : null,
    modVerifyExitCode: typeof raw.modVerifyExitCode === "number" ? raw.modVerifyExitCode : null,
    raceRan: raw.raceRan === true,
    raceGapReason: typeof raw.raceGapReason === "string" ? raw.raceGapReason : null,
    parityPassed: typeof raw.parityPassed === "boolean" ? raw.parityPassed : null,
    forbiddenEnvPassed: typeof raw.forbiddenEnvPassed === "boolean" ? raw.forbiddenEnvPassed : null,
  };
}

function parseOwnerDecisions(raw: unknown): OwnerDecisions | null {
  if (!isObject(raw)) return null;
  const scope = raw.scope === "enabled" || raw.scope === "not_enabled" || raw.scope === "pending" ? raw.scope : "pending";
  const goApproved = raw.goApproved === "approved" || raw.goApproved === "rejected" || raw.goApproved === "pending" ? raw.goApproved : "pending";
  const goDepsApproved =
    raw.goDepsApproved === "approved" || raw.goDepsApproved === "rejected" || raw.goDepsApproved === "pending"
      ? raw.goDepsApproved
      : "pending";
  const cgoAvailable = raw.cgoAvailable === "available" || raw.cgoAvailable === "absent" ? raw.cgoAvailable : "absent";
  return { scope, goApproved, goDepsApproved, cgoAvailable };
}

// ---------------------------------------------------------------------------------------------------------------------
// Main gate evaluator
// ---------------------------------------------------------------------------------------------------------------------

export function evaluateRealtimeReadinessGate(options: GateOptions): GateReport {
  const goRequired = options.goRequired === true;
  const { indexPath, git } = options;

  if (!fs.existsSync(indexPath)) {
    return emptyReport(indexPath, goRequired, `${INDEX_FILE_NAME} is missing (${toPosix(indexPath)})`);
  }
  const indexBytes = fs.readFileSync(indexPath);
  const indexSha256 = sha256Hex(indexBytes);
  let index: Json;
  try {
    const parsed = JSON.parse(indexBytes.toString("utf8")) as unknown;
    if (!isObject(parsed)) throw new Error("not an object");
    index = parsed;
  } catch {
    return emptyReport(indexPath, goRequired, `${INDEX_FILE_NAME} is not a JSON object`, indexSha256);
  }

  const evidenceDir = path.dirname(indexPath);
  const reasons: string[] = [];

  const evidenceCommit =
    typeof index.evidenceCommit === "string" && /^[0-9a-f]{40}$/.test(index.evidenceCommit) ? index.evidenceCommit : null;
  if (!evidenceCommit) reasons.push("evidenceCommit is missing or not a full commit id");

  for (const field of ["porcelainAtStart", "porcelainAtEnd"] as const) {
    const lines = index[field];
    if (!Array.isArray(lines) || lines.some((l) => typeof l !== "string")) {
      reasons.push(`${field} is missing`);
    } else {
      const dirty = porcelainOutsideDocs(lines as string[]);
      if (dirty.length > 0) reasons.push(`${field} lists changes outside docs/**: ${dirty.join(" | ")}`);
    }
  }

  const loaded = new Map<string, LoadedEntry>();
  const rawEntries = Array.isArray(index.entries) ? (index.entries as unknown[]) : null;
  if (!rawEntries) reasons.push("entries are missing");
  for (const raw of rawEntries ?? []) {
    const e = isObject(raw) ? raw : {};
    const p = typeof e.path === "string" ? e.path : "";
    const shapeOk =
      isSafeRelative(p) &&
      isSha256(e.sha256) &&
      typeof e.producerSlice === "string" &&
      typeof e.kind === "string" &&
      (EVIDENCE_KINDS as readonly string[]).includes(e.kind) &&
      isCount(e.tests) &&
      isCount(e.skipped) &&
      isCount(e.failures);
    if (!shapeOk) {
      reasons.push(`malformed or unsafe index entry: ${JSON.stringify(p)}`);
      continue;
    }
    if (loaded.has(p)) {
      reasons.push(`duplicate index entry: ${p}`);
      continue;
    }
    const entry = e as unknown as EvidenceEntry;
    const abs = path.join(evidenceDir, ...p.split("/"));
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      reasons.push(`indexed evidence file is missing: ${p}`);
      loaded.set(p, { entry, text: null });
      continue;
    }
    const bytes = fs.readFileSync(abs);
    if (sha256Hex(bytes) !== entry.sha256) {
      reasons.push(`sha256 mismatch (evidence changed after the evidence run): ${p}`);
      loaded.set(p, { entry, text: null });
      continue;
    }
    loaded.set(p, { entry, text: bytes.toString("utf8") });
  }

  let headCommit: string | null = null;
  let postEvidenceDiff: string[] = [];
  if (evidenceCommit) {
    const diff = checkPostEvidenceDiff(git, evidenceCommit);
    reasons.push(...diff.reasons.map((r) => `stale: ${r}`));
    headCommit = diff.head;
    postEvidenceDiff = diff.diff;
  }
  const current = reasons.length === 0;

  const ownerDecisions = parseOwnerDecisions(index.ownerDecisions);
  const goToolchain = parseGoToolchain(index.goToolchain);
  const goRan = goToolchain?.status === "RAN";
  const isDeferred = ownerDecisions?.scope === "not_enabled";

  const expectedSpecs = options.vitest ?? activeVitestSpecs(W12_VITEST_EVIDENCE, goRan);
  const commands = commandRecords(index);
  const globalFindings: string[] = [];
  if (commands.size === 0) globalFindings.push("the evidence command list is missing");
  for (const c of commands.values()) {
    if (c.exitCode !== 0) globalFindings.push(`evidence command ${String(c.name)} exited ${String(c.exitCode)}`);
  }
  globalFindings.push(...checkW12FileList(index, expectedSpecs));
  const boundariesFindings = checkCommand(BOUNDARIES_COMMAND, commands, loaded);
  const contractsCheckFindings = checkCommand(CONTRACTS_COMMAND, commands, loaded);
  globalFindings.push(...boundariesFindings, ...contractsCheckFindings);

  const full = checkFullRun(commands, loaded, expectedSpecs);
  globalFindings.push(...full.findings);

  const perFileFindings = new Map<string, string[]>();
  const perSlice = new Map<string, SliceSummary>();
  for (const spec of expectedSpecs) {
    const res = checkW12File(spec, commands, loaded);
    perFileFindings.set(spec.name, res.findings);
    globalFindings.push(...res.findings);
    const s = perSlice.get(spec.producerSlice) ?? { producerSlice: spec.producerSlice, files: 0, tests: 0 };
    s.files += 1;
    s.tests += res.tests;
    perSlice.set(spec.producerSlice, s);
  }

  const hReportFindings = checkHReport(loaded);
  const lReport = checkLReport(loaded);
  const govSnapshot = isObject(index.governance) ? (index.governance as unknown as GovernanceSnapshot) : null;
  const govFindings = checkGovernanceSnapshot(govSnapshot);

  globalFindings.push(...hReportFindings, ...lReport.findings, ...govFindings);

  const goCmdFindings: string[] = [];
  if (!goToolchain) {
    goCmdFindings.push("goToolchain summary is missing from evidence-index.json");
  } else if (goRan) {
    for (const cmd of [GO_VET_COMMAND, GO_TEST_COMMAND, GO_FMT_COMMAND, GO_MOD_VERIFY_COMMAND]) {
      goCmdFindings.push(...checkCommand(cmd, commands, loaded));
    }
    if (goToolchain.vetExitCode !== 0) goCmdFindings.push(`go vet exited ${String(goToolchain.vetExitCode)}`);
    if (goToolchain.testExitCode !== 0) goCmdFindings.push(`go test exited ${String(goToolchain.testExitCode)}`);
    if (goToolchain.fmtClean !== true) goCmdFindings.push("gofmt -l . is not clean");
    if (goToolchain.modVerifyExitCode !== 0) goCmdFindings.push(`go mod verify exited ${String(goToolchain.modVerifyExitCode)}`);
    if (goToolchain.parityPassed !== true) goCmdFindings.push("Go parity suite did not pass");
    if (goToolchain.forbiddenEnvPassed !== true) goCmdFindings.push("Go forbidden_env test did not pass");
    if (!goToolchain.raceRan && (!goToolchain.raceGapReason || goToolchain.raceGapReason.trim() === "")) {
      goCmdFindings.push("go test -race did not run and no gap reason is recorded");
    }
  } else if (goRequired) {
    goCmdFindings.push(`W12_GO_REQUIRED=1 is set but Go toolchain status is NOT_RUN (${goToolchain.reason ?? "no reason"})`);
  }
  if (isDeferred && goRequired) {
    goCmdFindings.push("contradictory state: W12-HUM-SCOPE is not_enabled (deferred) while W12_GO_REQUIRED=1");
  }

  const vitestFindingsFor = (names: readonly string[]): string[] => {
    const out: string[] = [];
    for (const n of names) {
      const spec = expectedSpecs.find((s) => s.name === n);
      if (!spec) {
        out.push(`missing required vitest evidence spec: ${n}`);
      } else {
        out.push(...(perFileFindings.get(n) ?? []));
      }
    }
    return out;
  };

  const vitestEvidencePaths = (names: readonly string[]): string[] =>
    names.filter((n) => expectedSpecs.some((s) => s.name === n)).map((n) => vitestReportPath(n));

  const buildRow = (params: {
    id: ExitRowId;
    criterion: string;
    vitestNames: readonly string[];
    extraFindings?: string[];
    extraEvidence?: string[];
    goMode?: "go-free" | "partial-without-go" | "blocked-without-go";
    goSpecificFindings?: string[];
  }): ExitRowResult => {
    const f: string[] = [...vitestFindingsFor(params.vitestNames), ...(params.extraFindings ?? [])];
    const evidence = [...vitestEvidencePaths(params.vitestNames), ...(params.extraEvidence ?? [])];

    if (!current) {
      return {
        id: params.id,
        criterion: params.criterion,
        status: "FAIL",
        owner: null,
        reason: `evidence not current: ${reasons.join("; ")}`,
        evidence,
        findings: f,
      };
    }

    if (params.goMode === "go-free" || params.goMode === undefined) {
      return {
        id: params.id,
        criterion: params.criterion,
        status: f.length === 0 ? "PASS" : "FAIL",
        owner: null,
        reason: f.length === 0 ? "all Go-free evidence verified" : f.join("; "),
        evidence,
        findings: f,
      };
    }

    if (isDeferred) {
      if (goRequired) {
        return {
          id: params.id,
          criterion: params.criterion,
          status: "FAIL",
          owner: "W12-HUM-SCOPE",
          reason: "W12-HUM-SCOPE is not_enabled while W12_GO_REQUIRED=1",
          evidence,
          findings: [...f, ...goCmdFindings],
        };
      }
      if (f.length > 0) {
        return {
          id: params.id,
          criterion: params.criterion,
          status: "FAIL",
          owner: null,
          reason: f.join("; "),
          evidence,
          findings: f,
        };
      }
      return {
        id: params.id,
        criterion: params.criterion,
        status: params.goMode === "partial-without-go" ? "PARTIAL" : "NOT_APPLICABLE",
        owner: "W12-HUM-SCOPE",
        reason: "Realtime Game (Go) explicitly deferred with a documented contract (§M44)",
        evidence,
        findings: [],
      };
    }

    if (!goRan) {
      const owner = "W12-HUM-GO / W12-HUM-GO-DEPS";
      if (goRequired) {
        const allF = [...f, ...goCmdFindings];
        return {
          id: params.id,
          criterion: params.criterion,
          status: "FAIL",
          owner,
          reason: allF.join("; "),
          evidence,
          findings: allF,
        };
      }
      if (f.length > 0) {
        return {
          id: params.id,
          criterion: params.criterion,
          status: "FAIL",
          owner,
          reason: f.join("; "),
          evidence,
          findings: f,
        };
      }
      return {
        id: params.id,
        criterion: params.criterion,
        status: params.goMode === "partial-without-go" ? "PARTIAL" : "BLOCKED_OWNER",
        owner,
        reason:
          params.goMode === "partial-without-go"
            ? `Go-free TS/harness reference passed; Go half NOT_RUN (${goToolchain?.reason ?? "pending approval"})`
            : `Go half NOT_RUN (${goToolchain?.reason ?? "pending W12-HUM-GO / W12-HUM-GO-DEPS"})`,
        evidence,
        findings: [],
      };
    }

    // Go RAN
    const allF = [...f, ...(params.goSpecificFindings ?? []), ...goCmdFindings];
    return {
      id: params.id,
      criterion: params.criterion,
      status: allF.length === 0 ? "PASS" : "FAIL",
      owner: null,
      reason: allF.length === 0 ? "TS + Go evidence verified" : allF.join("; "),
      evidence,
      findings: allF,
    };
  };

  const rows: ExitRowResult[] = [
    buildRow({
      id: "E1",
      criterion: "Neutral realtime session protocol exists, union-free, regenerated to all targets (§M9.7 item 1)",
      vitestNames: ["realtime-game-protocol-contract", "game-reserve-realtime-session-contract", "neutral-contracts"],
      extraFindings: contractsCheckFindings,
      extraEvidence: [`commands/${CONTRACTS_COMMAND}.log`],
      goMode: "go-free",
    }),
    buildRow({
      id: "E2",
      criterion: "Authenticated handshake binds identity from verified sub; mismatch on resume terminates (§RT14, §SEC28.4)",
      vitestNames: ["w12-model-state-machine"],
      goMode: "partial-without-go",
      goSpecificFindings: goToolchain?.testExitCode === 0 ? [] : ["GA2 Go resume/auth test failed"],
      extraEvidence: goRan ? [`commands/${GO_TEST_COMMAND}.log`] : [],
    }),
    buildRow({
      id: "E3",
      criterion: "Duplicate FinalizeGameSession and duplicate reserve => exactly one durable effect, incl. two owners after rebind",
      vitestNames: [
        "game-reserve-idempotency",
        "game-reserve.live-pg",
        "w12-finalize-client-ref",
        "w12-reserve-client-ref",
        "w12-finalize-harness.live-pg",
        "w12-owner-race.live-pg",
      ],
      extraFindings: hReportFindings,
      extraEvidence: [H_REPORT_PATH],
      goMode: "go-free",
    }),
    buildRow({
      id: "E4",
      criterion: "One authoritative owner per session; user path cannot finalize a realtime session (§M26.3)",
      vitestNames: [
        "game-realtime-owner-guard",
        "game-finalize-internal-route",
        "game-finalize-domain",
        "game-finalize.live-pg",
      ],
      extraFindings: hReportFindings,
      extraEvidence: [H_REPORT_PATH],
      goMode: "go-free",
    }),
    buildRow({
      id: "E5",
      criterion: "State machine parity Go == TS model on every scenario (§M9.7 item 3)",
      vitestNames: ["w12-model-state-machine", "w12-model-scenarios-golden", "w12-model-generated-parity"],
      goMode: "blocked-without-go",
      goSpecificFindings: goToolchain?.parityPassed === true ? [] : ["Go parity runner failed or did not pass"],
      extraEvidence: goRan ? [`commands/${GO_TEST_COMMAND}.log`] : [],
    }),
    buildRow({
      id: "E6",
      criterion: "Checkpoint / rebind / safe-terminate; no durable effect after a safe-terminate (§RT22)",
      vitestNames: ["w12-model-state-machine", "w12-finalize-harness.live-pg"],
      extraFindings: hReportFindings,
      extraEvidence: [H_REPORT_PATH, ...(goRan ? [`commands/${GO_TEST_COMMAND}.log`] : [])],
      // Brief §5: DEV_READY(12) = PARTIAL expects E6 = PASS (model + harness) when Go is NOT_RUN; FAIL if Go ran and failed.
      goMode: goRan ? "blocked-without-go" : "go-free",
    }),
    buildRow({
      id: "E7",
      criterion: "Finalize retries are durable; pending_confirmation never reported as success (§RT23)",
      vitestNames: ["w12-finalize-client-ref", "w12-pending-confirmation.live-pg"],
      extraFindings: hReportFindings,
      extraEvidence: [
        H_REPORT_PATH,
        ...(goRan ? [vitestReportPath("w12-go-finalize-cross.live-pg"), `commands/${GO_TEST_COMMAND}.log`] : []),
      ],
      goMode: "partial-without-go",
      goSpecificFindings: goRan ? vitestFindingsFor(["w12-go-finalize-cross.live-pg"]) : [],
    }),
    buildRow({
      id: "E8a",
      criterion: "No DB credential, driver or Game Core DB name can enter Go tree (fence + bites) (§SEC28.2, §M43)",
      vitestNames: ["w12-realtime-go-fence"],
      goMode: "go-free",
    }),
    buildRow({
      id: "E8b",
      criterion: "Real Go tree holds none and refuses a DB env at startup",
      vitestNames: ["w12-realtime-go-fence"],
      goMode: "blocked-without-go",
      goSpecificFindings: goToolchain?.forbiddenEnvPassed === true ? [] : ["GA1 forbidden_env startup refusal failed"],
      extraEvidence: goRan ? [`commands/${GO_TEST_COMMAND}.log`] : [],
    }),
    buildRow({
      id: "E9",
      criterion: "Per-node caps, overload rejection, graceful drain, OTel/§O22 metrics locally (§M9.7 items 6-8)",
      vitestNames: ["w12-model-state-machine", "w12-load-driver"],
      extraFindings: lReport.findings,
      extraEvidence: [L_REPORT_PATH, ...(goRan ? [`commands/${GO_TEST_COMMAND}.log`] : [])],
      goMode: "blocked-without-go",
    }),
    buildRow({
      id: "E10",
      criterion: "Local load/soak run with recorded numbers; finalize p95 vs §O36 row 11 (<= 5 s) recorded",
      vitestNames: ["w12-load-driver"],
      extraFindings: lReport.findings,
      extraEvidence: [L_REPORT_PATH, ...(goRan ? [vitestReportPath("w12-go-load.live-pg")] : [])],
      goMode: "blocked-without-go",
      goSpecificFindings: goRan ? vitestFindingsFor(["w12-go-load.live-pg"]) : [],
    }),
    buildRow({
      id: "E11",
      criterion: "Real go vet / go test ran (D-W12-14); -race ran or its gap is named (D-W12-21)",
      vitestNames: ["neutral-contracts"],
      goMode: "blocked-without-go",
      extraEvidence: goRan ? [`commands/${GO_VET_COMMAND}.log`, `commands/${GO_TEST_COMMAND}.log`] : [],
    }),
    buildRow({
      id: "E12",
      criterion: "Everything new off by default; no TARGET_AUTHORITY; realtime-game stays LEGACY_AUTHORITY",
      vitestNames: [
        "game-reserve-flag-off",
        "game-reserve-route",
        "game-sessions-api",
        "game-finalize-route",
        "game-api",
        "game-db-postgres",
        "game-fail-closed-startup",
        "game-authority-ddl-parity",
        "w12-readiness-gate",
      ],
      extraFindings: [...boundariesFindings, ...govFindings],
      extraEvidence: [`commands/${BOUNDARIES_COMMAND}.log`],
      goMode: "go-free",
    }),
    buildRow({
      id: "E13",
      criterion: "Node never proxies game packets; no answer key in a client-visible message (§RT5, leak ban)",
      vitestNames: ["w12-no-game-proxy-fence", "answer-key-leak", "realtime-game-protocol-contract"],
      goMode: "go-free",
    }),
    {
      id: "E14",
      criterion: "Legacy live-game path retired (§M26.2 RET)",
      status: current ? "NOT_APPLICABLE" : "FAIL",
      owner: null,
      reason: current
        ? "No legacy live-game path exists (WAVE12_EXECUTION_BRIEF §1 C2)"
        : `evidence not current: ${reasons.join("; ")}`,
      evidence: [],
      findings: [],
    },
  ];

  const uniqueFindings = [...new Set([...globalFindings, ...goCmdFindings])];
  const anyRowFailed = rows.some((r) => r.status === "FAIL");
  const allActivePass =
    current &&
    uniqueFindings.length === 0 &&
    !anyRowFailed &&
    rows.filter((r) => r.id !== "E14").every((r) => r.status === "PASS");

  const partialGoFreeOk =
    current &&
    uniqueFindings.length === 0 &&
    !anyRowFailed &&
    !goRequired &&
    ["E1", "E3", "E4", "E6", "E8a", "E12", "E13"].every(
      (id) => rows.find((r) => r.id === id)?.status === "PASS",
    ) &&
    ["E2", "E7"].every((id) => {
      const st = rows.find((r) => r.id === id)?.status;
      return st === "PASS" || st === "PARTIAL";
    });

  let verdict: GateVerdict;
  if (!current || anyRowFailed || uniqueFindings.length > 0) {
    verdict = "FAIL";
  } else if (isDeferred && !goRequired) {
    verdict = "DEFERRED";
  } else if (allActivePass) {
    verdict = "PASS";
  } else if (!goRan && partialGoFreeOk) {
    verdict = "PARTIAL";
  } else {
    verdict = "FAIL";
  }

  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict,
    devReady: verdict,
    goRequired,
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit,
    headCommit,
    identity: { current, reasons },
    postEvidenceDiff,
    findings: uniqueFindings,
    toleratedSkips: full.tolerated,
    slices: [...perSlice.values()],
    ownerDecisions,
    goToolchain,
    rows,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------------------------------

function arg(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function main(argv: readonly string[]): number {
  for (const flag of ["--index", "--out"]) {
    if (argv.includes(flag) && !arg(argv, flag)) {
      process.stderr.write(`realtime-readiness-gate: ${flag} needs a value\n`);
      return 2;
    }
  }
  const goRequired = argv.includes("--go-required") || process.env.W12_GO_REQUIRED === "1";
  const indexPath = path.resolve(REPO_ROOT, arg(argv, "--index") ?? `${EVIDENCE_DIR_REL}/${INDEX_FILE_NAME}`);
  const report = evaluateRealtimeReadinessGate({
    indexPath,
    git: realGit(REPO_ROOT),
    goRequired,
  });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const out = arg(argv, "--out");
  if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
  process.stdout.write(json);
  return report.verdict === "FAIL" ? 1 : 0;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w12/realtime-readiness-gate.ts")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`realtime-readiness-gate: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
