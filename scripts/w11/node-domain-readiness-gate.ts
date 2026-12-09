/**
 * W11-V (WAVE11_EXECUTION_BRIEF §4 "W11-V", §5 exit list) — the Wave 11 Node domain readiness gate.
 *
 * Reads ONLY `evidence-index.json` (written by `scripts/w11/collect-evidence.ts`, the single Wave 11 evidence run) and the
 * files it lists — every listed file's sha256 is re-verified, a file that is not in the index is never read — plus git
 * (read-only) for the evidence identity check. It emits one gate JSON and FAILs on:
 *   - `skipped > 0` in a W11 targeted or live-PG file (skips in other waves' files inside the full run, e.g. live-PG
 *     describes without their env or existing `skipIf` files such as `w5-ke-shadow-e2e`, are tolerated and listed; a W11
 *     file's skips inside the full run are tolerated too, because its own targeted run is the binding one);
 *   - `numFailedTests > 0` (or a failed suite) in the full run;
 *   - a stale commit (evidence identity below);
 *   - a missing W11-X journey, a journey whose status is not PASS, any J-count mismatch (missing, different or extra
 *     count against W11-X's `W11X_EXPECTED_COUNTS`), or a non-empty `notRunJourneys`;
 *   - porcelain outside `docs/**` at the start or the end of the evidence run;
 *   - any evidence command that exited non-zero or wrote no log / report, a W11 file list that differs from
 *     {@link W11_VITEST_EVIDENCE}, a W11 targeted report with zero tests or naming another file, or a SKIPPED marker line in
 *     a W11 command's log.
 *
 * Evidence identity ("stale"; WAVE7 W7-G rule, masks adapted to W11-O): the evidence is current iff
 *  (1) the index's `porcelainAtStart` and `porcelainAtEnd` list nothing outside `docs/**`;
 *  (2) every indexed file's sha256 matches;
 *  (3) the post-evidence diff (`git diff --name-only <evidenceCommit> HEAD`, plus uncommitted and untracked working-tree
 *      changes, the W7-G precedent) lists only `docs/**`, `*.md` and these four files, each accepted only when its
 *      AST-masked print (TypeScript compiler API, both revisions via `git show <rev>:<path>`) is byte-identical:
 *        - `scripts/check-core-runtime-boundaries.ts`: the string values of `currentAuthority` and `notes` of the six W11
 *          `migrationGovernance` entries (`social`, `notifications`, `game-core`, `preferences`, `external-integrations`,
 *          `content-delivery`; only those entries) replaced by `""`;
 *        - `src/test/architecture-boundaries.test.ts`: the closure-coupling `it(...)` call replaced by an empty statement
 *          (the unique direct `it` of `describe("M8 migration governance state machine", …)` whose title matches
 *          `^keeps the Wave .* governance notes truthful`; zero or several matches → stale);
 *        - `src/lib/migration/contexts.ts`: printed with `removeComments: true`;
 *        - `src/test/migration/e2e/journey-registry.ts`: the `blockerReason` value of the `CJ-NOTIFICATION-DELIVERY` entry
 *          replaced by `""`.
 *
 * Usage:
 *   npx tsx scripts/w11/node-domain-readiness-gate.ts [--index <evidence-index.json>] [--out <gate.json>]
 * Exit: 0 = PASS, 1 = FAIL, 2 = usage error. The gate JSON always goes to stdout (and to `--out` when given).
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { maskArchitectureBoundariesTest, maskContexts, realGit, type GitPort, type MaskResult } from "../w6/serving-readiness-gate";
import {
  BOUNDARIES_COMMAND,
  COMMAND_KINDS,
  CONTRACTS_COMMAND,
  EVIDENCE_DIR_REL,
  EVIDENCE_KINDS,
  FULL_VITEST_COMMAND,
  INDEX_FILE_NAME,
  MIGRATE_CONTEXTS,
  REPO_ROOT,
  W11_VITEST_EVIDENCE,
  W11X_EXPECTED_COUNTS,
  W11X_JOURNEYS,
  W11X_REPORT_SCHEMA,
  X_REPORT_PATH,
  countsFor,
  isDocsPath,
  migrateCommandName,
  parseVitestRun,
  porcelainOutsideDocs,
  reportNamesFile,
  sha256Hex,
  toPosix,
  vitestLogPath,
  vitestReportPath,
  w11FileRecords,
  type EvidenceEntry,
  type VitestEvidenceSpec,
  type W11XJourney,
} from "./collect-evidence";

export { maskArchitectureBoundariesTest, maskContexts, realGit, type GitPort, type MaskResult };

export const GATE_ID = "w11-node-domain-readiness";
export const GATE_VERSION = 1;
export const BOUNDARY_SCRIPT_PATH = "scripts/check-core-runtime-boundaries.ts";
export const ARCHITECTURE_TEST_PATH = "src/test/architecture-boundaries.test.ts";
export const CONTEXTS_PATH = "src/lib/migration/contexts.ts";
export const JOURNEY_REGISTRY_PATH = "src/test/migration/e2e/journey-registry.ts";
export const MASKED_GOVERNANCE_ENTRIES = ["social", "notifications", "game-core", "preferences", "external-integrations", "content-delivery"] as const;
export const MASKED_GOVERNANCE_FIELDS = ["currentAuthority", "notes"] as const;
export const JOURNEY_REGISTRY_ARRAY = "CRITICAL_JOURNEYS";
export const MASKED_JOURNEY_ID = "CJ-NOTIFICATION-DELIVERY";
export const MASKED_JOURNEY_FIELD = "blockerReason";
/** A skip-guard marker (`[name] SKIPPED`), the W7-G log rule. */
export const SKIPPED_LINE = /\[[A-Za-z0-9_.:-]+\] SKIPPED\b/;

// ---------------------------------------------------------------------------------------------------------------------
// AST masks for W11-O's four registry files (two are shared with W6-G / W7-G)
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
  while (ts.isAsExpression(current) || ts.isSatisfiesExpression(current) || ts.isParenthesizedExpression(current) || ts.isTypeAssertionExpression(current)) {
    current = current.expression;
  }
  return current;
}

function propertyNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

function topLevelInitializer(source: ts.SourceFile, variable: string): ts.Expression | string {
  const found: ts.VariableDeclaration[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) if (ts.isIdentifier(decl.name) && decl.name.text === variable) found.push(decl);
  }
  if (found.length !== 1) return `expected exactly one top-level ${variable} declaration, found ${found.length}`;
  const init = found[0]!.initializer;
  if (!init) return `${variable} has no initializer`;
  return unwrapExpression(init);
}

/** `scripts/check-core-runtime-boundaries.ts` with `currentAuthority` / `notes` of the six W11 entries (only) blanked. */
export function maskBoundaryScript(text: string): MaskResult {
  const source = parseSource(BOUNDARY_SCRIPT_PATH, text);
  const init = topLevelInitializer(source, "migrationGovernance");
  if (typeof init === "string") return { ok: false, reason: init };
  if (!ts.isObjectLiteralExpression(init)) return { ok: false, reason: "migrationGovernance is not initialised with an object literal" };
  const replacements = new Map<ts.Node, ts.Node>();
  for (const key of MASKED_GOVERNANCE_ENTRIES) {
    const sameName = init.properties.filter((p) => p.name !== undefined && propertyNameText(p.name) === key);
    const entries = sameName.filter((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p));
    if (entries.length !== 1 || sameName.length !== 1) return { ok: false, reason: `expected exactly one "${key}" migrationGovernance entry, found ${sameName.length}` };
    const body = unwrapExpression(entries[0]!.initializer);
    if (!ts.isObjectLiteralExpression(body)) return { ok: false, reason: `the "${key}" entry is not an object literal` };
    for (const prop of body.properties) {
      if (!prop.name) continue;
      const field = propertyNameText(prop.name);
      if (field === null || !(MASKED_GOVERNANCE_FIELDS as readonly string[]).includes(field)) continue;
      if (!ts.isPropertyAssignment(prop)) return { ok: false, reason: `"${key}".${field} is not a plain property assignment` };
      replacements.set(prop.initializer, ts.factory.createStringLiteral(""));
    }
  }
  return { ok: true, printed: printWithReplacements(source, replacements) };
}

/** `src/test/migration/e2e/journey-registry.ts` with the `blockerReason` of `CJ-NOTIFICATION-DELIVERY` (only) blanked. */
export function maskJourneyRegistry(text: string): MaskResult {
  const source = parseSource(JOURNEY_REGISTRY_PATH, text);
  let init = topLevelInitializer(source, JOURNEY_REGISTRY_ARRAY);
  if (typeof init === "string") return { ok: false, reason: init };
  // `Object.freeze([...])` (the registry's form) or a bare array literal
  if (ts.isCallExpression(init)) {
    const callee = init.expression;
    const isFreeze = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "Object" && callee.name.text === "freeze";
    if (!isFreeze || init.arguments.length !== 1) return { ok: false, reason: `${JOURNEY_REGISTRY_ARRAY} is neither an array literal nor Object.freeze([...])` };
    init = unwrapExpression(init.arguments[0]!);
  }
  if (!ts.isArrayLiteralExpression(init)) return { ok: false, reason: `${JOURNEY_REGISTRY_ARRAY} is not an array literal` };
  const matches: ts.ObjectLiteralExpression[] = [];
  for (const element of init.elements) {
    const obj = ts.isSpreadElement(element) ? null : unwrapExpression(element);
    if (!obj || !ts.isObjectLiteralExpression(obj)) return { ok: false, reason: `${JOURNEY_REGISTRY_ARRAY} has a non-object-literal element` };
    const ids = obj.properties.filter((p) => p.name !== undefined && propertyNameText(p.name) === "id");
    const idProp = ids.length === 1 && ts.isPropertyAssignment(ids[0]!) ? unwrapExpression(ids[0]!.initializer) : null;
    const id = idProp && (ts.isStringLiteral(idProp) || ts.isNoSubstitutionTemplateLiteral(idProp)) ? idProp.text : null;
    if (id === MASKED_JOURNEY_ID) matches.push(obj);
  }
  if (matches.length !== 1) return { ok: false, reason: `expected exactly one ${MASKED_JOURNEY_ID} entry, found ${matches.length}` };
  const fields = matches[0]!.properties.filter((p) => p.name !== undefined && propertyNameText(p.name) === MASKED_JOURNEY_FIELD);
  if (fields.length !== 1 || !ts.isPropertyAssignment(fields[0]!)) return { ok: false, reason: `the ${MASKED_JOURNEY_ID} entry needs exactly one plain ${MASKED_JOURNEY_FIELD} property` };
  return { ok: true, printed: printWithReplacements(source, new Map([[fields[0]!.initializer, ts.factory.createStringLiteral("")]])) };
}

export const REGISTRY_MASKS: Readonly<Record<string, (text: string) => MaskResult>> = {
  [BOUNDARY_SCRIPT_PATH]: maskBoundaryScript,
  [ARCHITECTURE_TEST_PATH]: maskArchitectureBoundariesTest,
  [CONTEXTS_PATH]: maskContexts,
  [JOURNEY_REGISTRY_PATH]: maskJourneyRegistry,
};

/** Check (3) of the evidence identity: the post-evidence diff holds only docs, markdown and masked-equal registry files. */
export function checkPostEvidenceDiff(git: GitPort, evidenceCommit: string): { reasons: string[]; diff: string[]; head: string | null } {
  const reasons: string[] = [];
  const head = git.head();
  if (!head) return { reasons: ["git rev-parse HEAD failed"], diff: [], head };
  if (!git.commitExists(evidenceCommit)) return { reasons: [`evidenceCommit ${evidenceCommit} is not a commit of this repository`], diff: [], head };
  const committed = git.diffNames(evidenceCommit, "HEAD");
  const worktree = git.diffNames(evidenceCommit, null);
  if (committed === null || worktree === null) return { reasons: [`git diff against ${evidenceCommit} failed`], diff: [], head };
  const untracked = git.untracked();
  const diff = [...new Set([...committed, ...worktree, ...untracked].map(toPosix))].sort();
  const committedSet = new Set(committed.map(toPosix));
  const worktreeSet = new Set([...worktree, ...untracked].map(toPosix));
  for (const file of diff) {
    if (isDocsPath(file) || file.endsWith(".md")) continue;
    const mask = REGISTRY_MASKS[file];
    if (!mask) {
      reasons.push(`post-evidence change outside docs/**, *.md and the W11-O registry rows: ${file}`);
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
      else if (current.printed !== base.printed) reasons.push(`${file} changed outside the W11-O-owned rows (${label} vs evidenceCommit)`);
    }
  }
  return { reasons, diff, head };
}

// ---------------------------------------------------------------------------------------------------------------------
// Evaluation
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
  /** Verified content (sha256 matched); null when missing / mismatched. */
  text: string | null;
}

type Loaded = ReadonlyMap<string, LoadedEntry>;

export interface ToleratedSkip {
  file: string;
  skipped: number;
  /** True when the file is a W11 file (its targeted run is the binding one). */
  w11File: boolean;
}

export interface SliceSummary {
  producerSlice: string;
  files: number;
  tests: number;
}

export interface JourneyResult {
  journey: W11XJourney;
  expected: Readonly<Record<string, number>>;
  reported: Record<string, unknown> | null;
  match: boolean;
}

export interface GateReport {
  gate: string;
  gateVersion: number;
  verdict: "PASS" | "FAIL";
  indexPath: string;
  indexSha256: string | null;
  evidenceCommit: string | null;
  headCommit: string | null;
  identity: { current: boolean; reasons: string[] };
  postEvidenceDiff: string[];
  /** Every reason the gate FAILs besides the identity (empty on PASS). */
  findings: string[];
  toleratedSkips: ToleratedSkip[];
  slices: SliceSummary[];
  journeys: JourneyResult[];
}

export interface GateOptions {
  /** Absolute path of `evidence-index.json`; the evidence directory is its directory. */
  indexPath: string;
  git: GitPort;
  /** The W11 file list the gate requires (defaults to {@link W11_VITEST_EVIDENCE}). */
  vitest?: readonly VitestEvidenceSpec[];
}

function emptyReport(indexPath: string, reason: string, indexSha256: string | null = null): GateReport {
  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict: "FAIL",
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit: null,
    headCommit: null,
    identity: { current: false, reasons: [reason] },
    postEvidenceDiff: [],
    findings: [],
    toleratedSkips: [],
    slices: [],
    journeys: [],
  };
}

function commandRecords(index: Json): Map<string, Json> {
  const out = new Map<string, Json>();
  for (const raw of Array.isArray(index.commands) ? (index.commands as unknown[]) : []) {
    if (isObject(raw) && typeof raw.name === "string") out.set(raw.name, raw);
  }
  return out;
}

/** The W11 file list in the index equals the required one (name, file, slice, lane flags), in any order. */
function checkW11FileList(index: Json, specs: readonly VitestEvidenceSpec[]): string[] {
  if (!Array.isArray(index.w11Files)) return ["the index has no w11Files list"];
  const key = (r: unknown): string => (isObject(r) ? JSON.stringify([r.name, r.file, r.producerSlice, r.livePg === true, r.xEvidence === true]) : "?");
  const listed = (index.w11Files as unknown[]).map(key);
  const required = w11FileRecords(specs).map(key);
  const findings: string[] = [];
  if (new Set(listed).size !== listed.length) findings.push("w11Files lists a file twice");
  for (const r of required) if (!listed.includes(r)) findings.push(`w11Files lacks ${r}`);
  for (const l of listed) if (!required.includes(l)) findings.push(`w11Files lists an unexpected entry ${l}`);
  return findings;
}

function checkCommand(name: string, commands: Map<string, Json>, loaded: Loaded, requireLog = true): string[] {
  const c = commands.get(name);
  if (!c) return [`evidence command ${name} is missing from the index`];
  const findings: string[] = [];
  if (c.exitCode !== 0) findings.push(`evidence command ${name} exited ${String(c.exitCode)}`);
  if (typeof c.kind !== "string" || !(COMMAND_KINDS as readonly string[]).includes(c.kind)) findings.push(`evidence command ${name} has no valid kind`);
  const log = typeof c.log === "string" ? c.log : null;
  const logEntry = log ? loaded.get(log) : undefined;
  if (requireLog && (!logEntry || logEntry.entry.kind !== "log")) findings.push(`evidence command ${name} has no kind "log" entry`);
  return findings;
}

/** A W11 targeted / live-PG / X file: its own run passed, ran tests, skipped none, and the report names exactly that file. */
function checkW11File(spec: VitestEvidenceSpec, commands: Map<string, Json>, loaded: Loaded): { findings: string[]; tests: number } {
  const findings = checkCommand(spec.name, commands, loaded);
  const c = commands.get(spec.name);
  if (c && c.file !== spec.file) findings.push(`evidence command ${spec.name} ran ${JSON.stringify(c.file ?? null)}, expected ${spec.file}`);
  const rel = vitestReportPath(spec.name);
  const item = loaded.get(rel);
  if (!item) return { findings: [...findings, `${rel}: not in evidence-index.json`], tests: 0 };
  if (item.entry.kind !== "vitest-json") return { findings: [...findings, `${rel}: indexed as kind "${item.entry.kind}"`], tests: 0 };
  if (item.text === null) return { findings, tests: 0 };
  let run: ReturnType<typeof parseVitestRun>;
  try {
    run = parseVitestRun(item.text);
  } catch (err) {
    return { findings: [...findings, `${rel}: ${err instanceof Error ? err.message : String(err)}`], tests: 0 };
  }
  const counts = countsFor("vitest-json", item.text);
  if (item.entry.tests !== counts.tests || item.entry.skipped !== counts.skipped || item.entry.failures !== counts.failures) {
    findings.push(`${rel}: the index counts differ from the report's own counts`);
  }
  if ((counts.skipped ?? 0) > 0 || run.files.some((f) => f.skipped > 0)) findings.push(`${rel}: skipped = ${Math.max(counts.skipped ?? 0, run.files.reduce((n, f) => n + f.skipped, 0))} in W11 file ${spec.file}`);
  if ((counts.failures ?? 0) > 0) findings.push(`${rel}: failures = ${counts.failures} in W11 file ${spec.file}`);
  if (run.numTotalTests === 0) findings.push(`${rel}: zero tests ran for W11 file ${spec.file}`);
  if (run.files.length !== 1 || !reportNamesFile(run.files[0]!.file, spec.file)) findings.push(`${rel}: the report does not cover exactly ${spec.file}`);
  if (spec.livePg || spec.xEvidence) {
    if (typeof item.entry.livePgHostPort !== "string" || item.entry.livePgHostPort === "") findings.push(`${rel}: a live-PG file without its lane host:port`);
  }
  const logItem = loaded.get(vitestLogPath(spec.name));
  if (logItem?.text && SKIPPED_LINE.test(logItem.text)) findings.push(`${vitestLogPath(spec.name)}: the captured log has a SKIPPED line (${SKIPPED_LINE.exec(logItem.text)![0]})`);
  return { findings, tests: run.numTotalTests };
}

function checkFullRun(commands: Map<string, Json>, loaded: Loaded, specs: readonly VitestEvidenceSpec[]): { findings: string[]; tolerated: ToleratedSkip[] } {
  const findings = checkCommand(FULL_VITEST_COMMAND, commands, loaded);
  const rel = vitestReportPath(FULL_VITEST_COMMAND);
  const item = loaded.get(rel);
  if (!item) return { findings: [...findings, `${rel}: not in evidence-index.json`], tolerated: [] };
  if (item.entry.kind !== "vitest-json") return { findings: [...findings, `${rel}: indexed as kind "${item.entry.kind}"`], tolerated: [] };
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
    .map((f) => ({ file: f.file, skipped: f.skipped, w11File: specs.some((s) => reportNamesFile(f.file, s.file)) }))
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { findings, tolerated };
}

function checkXReport(loaded: Loaded): { findings: string[]; journeys: JourneyResult[] } {
  const item = loaded.get(X_REPORT_PATH);
  const blank = (): JourneyResult[] => W11X_JOURNEYS.map((journey) => ({ journey, expected: W11X_EXPECTED_COUNTS[journey], reported: null, match: false }));
  if (!item) return { findings: [`${X_REPORT_PATH}: not in evidence-index.json (W11-X wrote no report)`], journeys: blank() };
  if (item.entry.kind !== "x-report") return { findings: [`${X_REPORT_PATH}: indexed as kind "${item.entry.kind}", expected "x-report"`], journeys: blank() };
  if (item.text === null) return { findings: [], journeys: blank() };
  let json: unknown;
  try {
    json = JSON.parse(item.text);
  } catch {
    return { findings: [`${X_REPORT_PATH}: not JSON`], journeys: blank() };
  }
  if (!isObject(json)) return { findings: [`${X_REPORT_PATH}: not a JSON object`], journeys: blank() };
  const findings: string[] = [];
  if (json.schema !== W11X_REPORT_SCHEMA) findings.push(`${X_REPORT_PATH}: schema is ${JSON.stringify(json.schema ?? null)}, expected "${W11X_REPORT_SCHEMA}"`);
  // a journey that never started is NOT_RUN and listed here; no skip is evidence
  if (!Array.isArray(json.notRunJourneys)) findings.push(`${X_REPORT_PATH}: notRunJourneys is missing`);
  else if (json.notRunJourneys.length > 0) findings.push(`${X_REPORT_PATH}: notRunJourneys is not empty (${json.notRunJourneys.map(String).join(", ")})`);
  const journeysObj = isObject(json.journeys) ? json.journeys : null;
  if (!journeysObj) findings.push(`${X_REPORT_PATH}: journeys is missing`);
  else {
    const unknown = Object.keys(journeysObj).filter((k) => !(W11X_JOURNEYS as readonly string[]).includes(k));
    if (unknown.length > 0) findings.push(`${X_REPORT_PATH}: unknown journey(s) ${unknown.join(", ")}`);
  }
  const journeys: JourneyResult[] = W11X_JOURNEYS.map((journey) => {
    const expected = W11X_EXPECTED_COUNTS[journey] as Readonly<Record<string, number>>;
    const entry = journeysObj && isObject(journeysObj[journey]) ? (journeysObj[journey] as Json) : null;
    if (!entry) {
      findings.push(`${X_REPORT_PATH}: journey ${journey} is missing`);
      return { journey, expected, reported: null, match: false };
    }
    const before = findings.length;
    if (entry.status !== "PASS") findings.push(`${X_REPORT_PATH}: ${journey} status is ${JSON.stringify(entry.status ?? null)}, expected "PASS"${typeof entry.failure === "string" ? ` (${entry.failure})` : ""}`);
    const reported = isObject(entry.counts) ? entry.counts : null;
    if (!reported) findings.push(`${X_REPORT_PATH}: ${journey}.counts is missing`);
    else {
      for (const [key, value] of Object.entries(expected)) {
        if (!(key in reported)) findings.push(`${X_REPORT_PATH}: ${journey}.${key} is missing (expected ${value})`);
        else if (reported[key] !== value) findings.push(`${X_REPORT_PATH}: ${journey}.${key} = ${JSON.stringify(reported[key])}, expected ${value}`);
      }
      for (const key of Object.keys(reported)) if (!(key in expected)) findings.push(`${X_REPORT_PATH}: ${journey}.${key} is not a count of the W11-X report contract`);
    }
    return { journey, expected, reported, match: findings.length === before };
  });
  return { findings, journeys };
}

export function evaluateNodeDomainReadinessGate(options: GateOptions): GateReport {
  const specs = options.vitest ?? W11_VITEST_EVIDENCE;
  const { indexPath, git } = options;
  if (!fs.existsSync(indexPath)) return emptyReport(indexPath, `${INDEX_FILE_NAME} is missing (${toPosix(indexPath)})`);
  const indexBytes = fs.readFileSync(indexPath);
  const indexSha256 = sha256Hex(indexBytes);
  let index: Json;
  try {
    const parsed = JSON.parse(indexBytes.toString("utf8")) as unknown;
    if (!isObject(parsed)) throw new Error("not an object");
    index = parsed;
  } catch {
    return emptyReport(indexPath, `${INDEX_FILE_NAME} is not a JSON object`, indexSha256);
  }
  const evidenceDir = path.dirname(indexPath);
  const reasons: string[] = [];

  // --- index shape + porcelain ---
  const evidenceCommit = typeof index.evidenceCommit === "string" && /^[0-9a-f]{40}$/.test(index.evidenceCommit) ? index.evidenceCommit : null;
  if (!evidenceCommit) reasons.push("evidenceCommit is missing or not a full commit id");
  for (const field of ["porcelainAtStart", "porcelainAtEnd"] as const) {
    const lines = index[field];
    if (!Array.isArray(lines) || lines.some((l) => typeof l !== "string")) reasons.push(`${field} is missing`);
    else {
      const dirty = porcelainOutsideDocs(lines as string[]);
      if (dirty.length > 0) reasons.push(`${field} lists changes outside docs/**: ${dirty.join(" | ")}`);
    }
  }

  // --- entries: every listed file re-verified ---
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

  // --- post-evidence diff ---
  let headCommit: string | null = null;
  let postEvidenceDiff: string[] = [];
  if (evidenceCommit) {
    const diff = checkPostEvidenceDiff(git, evidenceCommit);
    reasons.push(...diff.reasons.map((r) => `stale: ${r}`));
    headCommit = diff.head;
    postEvidenceDiff = diff.diff;
  }
  const current = reasons.length === 0;

  // --- evidence findings ---
  const findings: string[] = [];
  const commands = commandRecords(index);
  if (commands.size === 0) findings.push("the evidence command list is missing");
  for (const c of commands.values()) {
    if (c.exitCode !== 0) findings.push(`evidence command ${String(c.name)} exited ${String(c.exitCode)}`);
  }
  findings.push(...checkW11FileList(index, specs));
  for (const name of [BOUNDARIES_COMMAND, CONTRACTS_COMMAND, ...MIGRATE_CONTEXTS.map(migrateCommandName)]) findings.push(...checkCommand(name, commands, loaded));
  const full = checkFullRun(commands, loaded, specs);
  findings.push(...full.findings);
  const perSlice = new Map<string, SliceSummary>();
  for (const spec of specs) {
    const res = checkW11File(spec, commands, loaded);
    findings.push(...res.findings);
    const s = perSlice.get(spec.producerSlice) ?? { producerSlice: spec.producerSlice, files: 0, tests: 0 };
    s.files += 1;
    s.tests += res.tests;
    perSlice.set(spec.producerSlice, s);
  }
  const x = checkXReport(loaded);
  findings.push(...x.findings);
  const uniqueFindings = [...new Set(findings)];

  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict: current && uniqueFindings.length === 0 ? "PASS" : "FAIL",
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit,
    headCommit,
    identity: { current, reasons },
    postEvidenceDiff,
    findings: uniqueFindings,
    toleratedSkips: full.tolerated,
    slices: [...perSlice.values()],
    journeys: x.journeys,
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
      process.stderr.write(`node-domain-readiness-gate: ${flag} needs a value\n`);
      return 2;
    }
  }
  const indexPath = path.resolve(REPO_ROOT, arg(argv, "--index") ?? `${EVIDENCE_DIR_REL}/${INDEX_FILE_NAME}`);
  const report = evaluateNodeDomainReadinessGate({ indexPath, git: realGit(REPO_ROOT) });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const out = arg(argv, "--out");
  if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
  process.stdout.write(json);
  return report.verdict === "PASS" ? 0 : 1;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w11/node-domain-readiness-gate.ts")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`node-domain-readiness-gate: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
