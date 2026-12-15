/**
 * W13-CG (`WAVE13_EXECUTION_BRIEF.md` §4 "W13-CG", §5 exit list) — Wave 13 retirement-readiness gate.
 *
 * Reads ONLY `evidence-index.json` (written by `scripts/w13/collect-evidence.ts`) and the files it indexes
 * (sha256-verified), plus:
 *   - the governance registry (`scripts/check-core-runtime-boundaries.ts`)
 *   - `docs/architecture/WAVE13_RETIREMENT_PLAN.md`
 *   - `docs/architecture/DEFERRED_EXTERNAL_GATES.md`
 *   - the §6 deferred gate tables of W7–W12 briefs and `WAVE13_EXECUTION_BRIEF.md`
 *   - `scripts/w13/w13-path-allowlist.ts`
 *   - read-only git for evidence identity & W13 commit attribution
 *
 * FAILs on:
 *   (a) `RETIREMENT_CLAIM_WITHOUT_CERTIFICATION` — any context with `migrationState !== "LEGACY_AUTHORITY"`
 *       unless its cutover gate is `CERTIFIED` in `DEFERRED_EXTERNAL_GATES.md`;
 *   (b) W13 commit attribution in `<base>..HEAD` (`/\\bW13-[A-Z0-9]+\\b/`):
 *       - `DESTRUCTIVE_SCOPE` if a W13 commit touches a migration dir/runner, `vercel.json`, `.env*`,
 *         contract/Spring registry, or alters `migrationGovernance` / `residualCoreTables` /
 *         `allowedLegacyFiles` / `calleeRegistrySlots` literals (AST compare);
 *       - `SCOPE_OUTSIDE_ALLOWLIST` if a W13 commit touches any path outside `w13-path-allowlist.ts`;
 *       - non-W13 commits in range are listed as `IGNORED_NON_W13 <sha> <subject>` and never fail;
 *   (c) `UNKNOWN_GATE` — a plan row citing an unknown or wildcard gate id (or `EXTERNAL` with zero gates),
 *       or missing any of `R-01`..`R-33`;
 *   (d) `skipped > 0` in a W13 targeted non-live run or solo required-mode live run (W13 `*.live-pg.test.ts`
 *       skips inside the full-vitest run are expected, excluded from (d), and listed as `LIVE_SKIP_IN_FULL_RUN`;
 *       non-W13 skips in full run pass and are listed as tolerated);
 *   (e) stale commit (Path A: only `docs/**` and `*.md` after `evidenceCommit`; Path B: additionally accepts
 *       W12-O's 3 AST-masked registry files);
 *   (f) porcelain outside `docs/**`.
 *
 * Usage:
 *   npx tsx scripts/w13/retirement-readiness-gate.ts [--index <evidence-index.json>] [--base <sha>] [--path-b] [--out <gate.json>]
 *   npx tsx scripts/w13/retirement-readiness-gate.ts --report [--base <sha>]
 *   npx tsx scripts/w13/retirement-readiness-gate.ts --docs-only [--out <gate.json>]
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { migrationGovernance, type MigrationGovernanceContext } from "../check-core-runtime-boundaries";
import { maskArchitectureBoundariesTest, realGit, type GitPort, type MaskResult } from "../w6/serving-readiness-gate";
import {
  BOUNDARIES_COMMAND,
  CENSUS_COMMAND,
  COMMAND_KINDS,
  EVIDENCE_DIR_REL,
  EVIDENCE_KINDS,
  FULL_VITEST_COMMAND,
  GATE_REPORT_COMMAND,
  INDEX_FILE_NAME,
  REPO_ROOT,
  W13_VITEST_EVIDENCE,
  countsFor,
  isDocsPath,
  parseVitestRun,
  porcelainOutsideDocs,
  reportNamesFile,
  sha256Hex,
  toPosix,
  vitestLogPath,
  vitestReportPath,
  w13FileRecords,
  type EvidenceEntry,
  type PathMode,
  type VitestEvidenceSpec,
} from "./collect-evidence";
import { classifyDestructiveScope, isAllowedW13Path } from "./w13-path-allowlist";

export { maskArchitectureBoundariesTest, realGit, type GitPort, type MaskResult };

export const GATE_ID = "w13-retirement-readiness";
export const GATE_VERSION = 1;

export const BOUNDARY_SCRIPT_PATH = "scripts/check-core-runtime-boundaries.ts";
export const ARCHITECTURE_TEST_PATH = "src/test/architecture-boundaries.test.ts";
export const JOURNEY_REGISTRY_PATH = "src/test/migration/e2e/journey-registry.ts";

export const RETIREMENT_PLAN_PATH = "docs/architecture/WAVE13_RETIREMENT_PLAN.md";
export const DEFERRED_GATES_PATH = "docs/architecture/DEFERRED_EXTERNAL_GATES.md";
export const W13_BRIEF_PATH = "docs/architecture/WAVE13_EXECUTION_BRIEF.md";
export const W13_CLOSURE_PATH = "docs/architecture/WAVE13_CLOSURE.md";
export const W7_TO_W12_BRIEF_PATHS = [
  "docs/architecture/WAVE7_EXECUTION_BRIEF.md",
  "docs/architecture/WAVE8_EXECUTION_BRIEF.md",
  "docs/architecture/WAVE9_EXECUTION_BRIEF.md",
  "docs/architecture/WAVE10_EXECUTION_BRIEF.md",
  "docs/architecture/WAVE11_EXECUTION_BRIEF.md",
  "docs/architecture/WAVE12_EXECUTION_BRIEF.md",
] as const;

export const W13_COMMIT_SUBJECT_REGEX = /\bW13-[A-Z0-9]+\b/;
export const SKIPPED_LINE = /\[[A-Za-z0-9_.:-]+\] SKIPPED\b/;

export const PATH_B_GOVERNANCE_ENTRIES = ["realtime-game", "game-core"] as const;
export const PATH_B_GOVERNANCE_FIELDS = ["currentAuthority", "notes"] as const;
export const PATH_B_JOURNEY_ID = "CJ-GAME-SESSION";
export const PATH_B_JOURNEY_FIELDS = new Set(["blockerReason", "notes"]);

export const EXPECTED_PLAN_ROW_IDS: readonly string[] = Array.from(
  { length: 33 },
  (_, idx) => `R-${String(idx + 1).padStart(2, "0")}`,
);

// ---------------------------------------------------------------------------------------------------------------------
// Git port extension (commit log for Check (b))
// ---------------------------------------------------------------------------------------------------------------------

export interface CommitLogEntry {
  readonly sha: string;
  readonly subject: string;
  readonly files: readonly string[];
}

export interface W13GitPort extends GitPort {
  commitLog?(fromBase: string, toRev: string): CommitLogEntry[] | null;
}

export function realGitW13(repoRoot: string): W13GitPort {
  const base = realGit(repoRoot);
  return {
    ...base,
    commitLog: (fromBase: string, toRev: string): CommitLogEntry[] | null => {
      try {
        const out = execFileSync(
          "git",
          [
            "-c",
            "core.quotepath=off",
            "log",
            "--no-renames",
            "--name-only",
            "--format=__COMMIT__%H%x09%s",
            `${fromBase}..${toRev}`,
          ],
          { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] },
        );
        const commits: CommitLogEntry[] = [];
        let current: { sha: string; subject: string; files: string[] } | null = null;
        for (const rawLine of out.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line) continue;
          if (line.startsWith("__COMMIT__")) {
            if (current) commits.push(current);
            const rest = line.slice("__COMMIT__".length);
            const tab = rest.indexOf("\t");
            const sha = tab >= 0 ? rest.slice(0, tab) : rest;
            const subject = tab >= 0 ? rest.slice(tab + 1) : "";
            current = { sha, subject, files: [] };
          } else if (current) {
            current.files.push(toPosix(line));
          }
        }
        if (current) commits.push(current);
        return commits;
      } catch {
        return null;
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// AST utilities + Path B masks (W12-O) + Check (b) protected literal extraction
// ---------------------------------------------------------------------------------------------------------------------

function parseSource(fileName: string, text: string): ts.SourceFile {
  return ts.createSourceFile(fileName, text.replace(/\r\n/g, "\n"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function printWithReplacements(source: ts.SourceFile, replacements: Map<ts.Node, ts.Node>, removeComments = false): string {
  const result = ts.transform(source, [
    (context) => (root) => {
      const visit = (node: ts.Node): ts.Node => replacements.get(node) ?? ts.visitEachChild(node, visit, context);
      return ts.visitNode(root, visit) as ts.SourceFile;
    },
  ]);
  try {
    return ts.createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments }).printFile(result.transformed[0]!);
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

/**
 * Path B AST mask for `scripts/check-core-runtime-boundaries.ts`:
 * replaces `currentAuthority` and `notes` of `"realtime-game"` and `"game-core"` with `""`.
 */
export function maskBoundaryScriptW12O(text: string): MaskResult {
  const source = parseSource(BOUNDARY_SCRIPT_PATH, text);
  const init = topLevelInitializer(source, "migrationGovernance");
  if (typeof init === "string") return { ok: false, reason: init };
  if (!ts.isObjectLiteralExpression(init)) {
    return { ok: false, reason: "migrationGovernance is not initialised with an object literal" };
  }
  const replacements = new Map<ts.Node, ts.Node>();
  for (const key of PATH_B_GOVERNANCE_ENTRIES) {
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
      if (field === null || !(PATH_B_GOVERNANCE_FIELDS as readonly string[]).includes(field)) continue;
      if (!ts.isPropertyAssignment(prop)) {
        return { ok: false, reason: `"${key}".${field} is not a plain property assignment` };
      }
      replacements.set(prop.initializer, ts.factory.createStringLiteral(""));
    }
  }
  return { ok: true, printed: printWithReplacements(source, replacements) };
}

/**
 * Path B AST mask for `src/test/migration/e2e/journey-registry.ts`:
 * strips `blockerReason` and `notes` plain properties on the `CJ-GAME-SESSION` entry.
 */
export function maskJourneyRegistryW12O(text: string): MaskResult {
  const source = parseSource(JOURNEY_REGISTRY_PATH, text);
  let init = topLevelInitializer(source, "CRITICAL_JOURNEYS");
  if (typeof init === "string") return { ok: false, reason: init };

  if (ts.isCallExpression(init)) {
    const callee = init.expression;
    const isFreeze =
      ts.isPropertyAccessExpression(callee) &&
      ts.isIdentifier(callee.expression) &&
      callee.expression.text === "Object" &&
      callee.name.text === "freeze";
    if (!isFreeze || init.arguments.length !== 1) {
      return { ok: false, reason: "CRITICAL_JOURNEYS is neither an array literal nor Object.freeze([...])" };
    }
    init = unwrapExpression(init.arguments[0]!);
  }

  if (!ts.isArrayLiteralExpression(init)) {
    return { ok: false, reason: "CRITICAL_JOURNEYS is not an array literal" };
  }

  const matches: ts.ObjectLiteralExpression[] = [];
  for (const element of init.elements) {
    const obj = ts.isSpreadElement(element) ? null : unwrapExpression(element);
    if (!obj || !ts.isObjectLiteralExpression(obj)) {
      return { ok: false, reason: "CRITICAL_JOURNEYS has a non-object-literal element" };
    }
    const ids = obj.properties.filter((p) => p.name !== undefined && propertyNameText(p.name) === "id");
    const idProp = ids.length === 1 && ts.isPropertyAssignment(ids[0]!) ? unwrapExpression(ids[0]!.initializer) : null;
    const id = idProp && (ts.isStringLiteral(idProp) || ts.isNoSubstitutionTemplateLiteral(idProp)) ? idProp.text : null;
    if (id === PATH_B_JOURNEY_ID) matches.push(obj);
  }

  if (matches.length !== 1) {
    return { ok: false, reason: `expected exactly one ${PATH_B_JOURNEY_ID} entry, found ${matches.length}` };
  }

  const targetObj = matches[0]!;
  for (const prop of targetObj.properties) {
    if (!prop.name) continue;
    const name = propertyNameText(prop.name);
    if (name !== null && PATH_B_JOURNEY_FIELDS.has(name) && !ts.isPropertyAssignment(prop)) {
      return { ok: false, reason: `${PATH_B_JOURNEY_ID}.${name} must be a plain property assignment` };
    }
  }

  const kept = targetObj.properties.filter((prop) => {
    if (!prop.name) return true;
    const name = propertyNameText(prop.name);
    return name === null || !PATH_B_JOURNEY_FIELDS.has(name);
  });

  const replacement = ts.factory.createObjectLiteralExpression(kept, true);
  return { ok: true, printed: printWithReplacements(source, new Map([[targetObj, replacement]])) };
}

export const PATH_B_REGISTRY_MASKS: Readonly<Record<string, (text: string) => MaskResult>> = {
  [BOUNDARY_SCRIPT_PATH]: maskBoundaryScriptW12O,
  [ARCHITECTURE_TEST_PATH]: maskArchitectureBoundariesTest,
  [JOURNEY_REGISTRY_PATH]: maskJourneyRegistryW12O,
};

export const PROTECTED_BOUNDARY_VARS = [
  "migrationGovernance",
  "residualCoreTables",
  "allowedLegacyFiles",
  "calleeRegistrySlots",
] as const;

export type ProtectedBoundaryVar = (typeof PROTECTED_BOUNDARY_VARS)[number];

/**
 * Extracts AST-printed (comment-free) values for the four protected governance constants
 * in `scripts/check-core-runtime-boundaries.ts` for Check (b) commit-diff verification.
 */
export function extractProtectedRegistryLiterals(sourceText: string): Record<ProtectedBoundaryVar, string | null> {
  const source = parseSource(BOUNDARY_SCRIPT_PATH, sourceText);
  const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments: true });
  const result: Record<ProtectedBoundaryVar, string | null> = {
    migrationGovernance: null,
    residualCoreTables: null,
    allowedLegacyFiles: null,
    calleeRegistrySlots: null,
  };
  const counts: Record<ProtectedBoundaryVar, number> = {
    migrationGovernance: 0,
    residualCoreTables: 0,
    allowedLegacyFiles: 0,
    calleeRegistrySlots: 0,
  };

  function visit(node: ts.Node): void {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const name = node.name.text as ProtectedBoundaryVar;
      if ((PROTECTED_BOUNDARY_VARS as readonly string[]).includes(name) && node.initializer) {
        counts[name] += 1;
        const printed = printer.printNode(ts.EmitHint.Expression, unwrapExpression(node.initializer), source);
        result[name] = counts[name] === 1 ? printed : `__DUPLICATE_${counts[name]}__:${printed}`;
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return result;
}

// ---------------------------------------------------------------------------------------------------------------------
// Evidence identity (Path A vs Path B)
// ---------------------------------------------------------------------------------------------------------------------

export function checkPostEvidenceDiff(
  git: W13GitPort,
  evidenceCommit: string,
  pathMode: PathMode = "A",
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
    if (pathMode !== "B") {
      reasons.push(`post-evidence change outside docs/** and *.md (Path A): ${file}`);
      continue;
    }
    const mask = PATH_B_REGISTRY_MASKS[file];
    if (!mask) {
      reasons.push(`post-evidence change outside docs/**, *.md and the Path-B W12-O registry rows: ${file}`);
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
      if (!current.ok) {
        reasons.push(`${file} in ${label}: ${current.reason}`);
      } else if (current.printed !== base.printed) {
        reasons.push(`${file} changed outside the W12-O-owned rows (${label} vs evidenceCommit)`);
      }
    }
  }

  return { reasons, diff, head };
}

// ---------------------------------------------------------------------------------------------------------------------
// Ledger, W7-W13 §6 gate IDs, and WAVE13_RETIREMENT_PLAN.md parser
// ---------------------------------------------------------------------------------------------------------------------

export interface LedgerGateRecord {
  readonly gateId: string;
  readonly status: string;
}

const GATE_ID_REGEX = /\bW[0-9]+-EXT-[A-Z0-9-]+\b/g;

function cleanCell(raw: string): string {
  return raw.trim().replace(/^`|`$/g, "").trim();
}

/**
 * Parses `DEFERRED_EXTERNAL_GATES.md` (both single-gate vertical tables and multi-column horizontal tables)
 * into a map of `gateId -> { gateId, status }`.
 */
export function parseDeferredGatesLedger(markdown: string): Map<string, LedgerGateRecord> {
  const gates = new Map<string, LedgerGateRecord>();
  const lines = markdown.split(/\r?\n/);

  let currentSingleId: string | null = null;
  let multiColumnIds: string[] | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith("|")) {
      currentSingleId = null;
      multiColumnIds = null;
      continue;
    }
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length < 2) continue;

    // Separator row (|---|---|...)
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;

    const first = cleanCell(cells[0]!);
    if (first === "Field" && cells.length >= 3) {
      const colIds = cells.slice(1).map(cleanCell);
      if (colIds.every((id) => /^W[0-9]+-EXT-[A-Z0-9-]+$/.test(id))) {
        multiColumnIds = colIds;
        currentSingleId = null;
        for (const id of colIds) {
          if (!gates.has(id)) gates.set(id, { gateId: id, status: "UNKNOWN" });
        }
        continue;
      }
    }

    if (multiColumnIds && first === "status") {
      for (let i = 0; i < multiColumnIds.length; i += 1) {
        const id = multiColumnIds[i]!;
        const status = cleanCell(cells[i + 1] ?? "UNKNOWN");
        gates.set(id, { gateId: id, status });
      }
      continue;
    }

    if (first === "gateId" && cells.length === 2) {
      const id = cleanCell(cells[1]!);
      if (/^W[0-9]+-EXT-[A-Z0-9-]+$/.test(id)) {
        currentSingleId = id;
        multiColumnIds = null;
        if (!gates.has(id)) gates.set(id, { gateId: id, status: "UNKNOWN" });
      }
      continue;
    }

    if (currentSingleId && first === "status" && cells.length === 2) {
      gates.set(currentSingleId, { gateId: currentSingleId, status: cleanCell(cells[1]!) });
    }
  }

  return gates;
}

/** Extracts `W*-EXT-*` gate IDs from a brief's `## 6. Deferred external gates` section (or W7's §4E list). */
export function extractBriefDeferredGateIds(briefMarkdown: string, briefPath: string): string[] {
  const ids = new Set<string>();
  const lines = briefMarkdown.split(/\r?\n/);

  if (briefPath.endsWith("WAVE7_EXECUTION_BRIEF.md")) {
    for (const line of lines) {
      if (line.includes("DEFERRED_EXTERNAL_GATES.md") && line.includes("§4E")) {
        for (const match of line.match(GATE_ID_REGEX) ?? []) {
          ids.add(match);
        }
      }
    }
    return [...ids].sort();
  }

  let inSection6 = false;
  for (const line of lines) {
    if (/^##\s+6\.\s+/.test(line)) {
      inSection6 = true;
      continue;
    }
    if (inSection6 && /^##\s+[0-9]+\.\s+/.test(line)) {
      break;
    }
    if (inSection6) {
      for (const match of line.match(GATE_ID_REGEX) ?? []) {
        ids.add(match);
      }
    }
  }

  return [...ids].sort();
}

export interface KnownExternalGates {
  readonly allGateIds: ReadonlySet<string>;
  readonly ledger: ReadonlyMap<string, LedgerGateRecord>;
}

export interface GateSourceInputs {
  readonly retirementPlanMarkdown?: string;
  readonly ledgerMarkdown?: string;
  readonly briefMarkdowns?: Readonly<Record<string, string>>;
}

export function loadKnownExternalGates(
  repoRoot: string = REPO_ROOT,
  inputs: GateSourceInputs = {},
): KnownExternalGates {
  const ledgerMarkdown =
    inputs.ledgerMarkdown ?? fs.readFileSync(path.join(repoRoot, DEFERRED_GATES_PATH), "utf-8");
  const ledger = parseDeferredGatesLedger(ledgerMarkdown);
  const allGateIds = new Set<string>(ledger.keys());

  const briefPaths = [...W7_TO_W12_BRIEF_PATHS, W13_BRIEF_PATH];
  for (const rel of briefPaths) {
    const md =
      inputs.briefMarkdowns?.[rel] ??
      (fs.existsSync(path.join(repoRoot, rel)) ? fs.readFileSync(path.join(repoRoot, rel), "utf-8") : "");
    if (!md) continue;
    for (const id of extractBriefDeferredGateIds(md, rel)) {
      allGateIds.add(id);
    }
  }

  return { allGateIds, ledger };
}

export interface ParsedRetirementPlanRow {
  readonly id: string;
  readonly target: string;
  readonly contexts: string;
  readonly rawGateCell: string;
  readonly literalGateIds: readonly string[];
  readonly wildcardTokens: readonly string[];
  readonly planClass: string;
}

export function parseRetirementPlanRows(planMarkdown: string): ParsedRetirementPlanRow[] {
  const rows: ParsedRetirementPlanRow[] = [];
  for (const rawLine of planMarkdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("| `R-")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length < 10) continue;
    const id = cleanCell(cells[0]!);
    const target = cells[1]!;
    const contexts = cells[3]!;
    const rawGateCell = cells[4]!;
    const planClass = cleanCell(cells[8]!);

    const wildcardMatches =
      rawGateCell.match(
        /\bW\*-EXT-[A-Z0-9*-]+\b|\bW[0-9]+-EXT-[A-Z0-9-]*\*[A-Z0-9*-]*\b/g,
      ) ?? [];
    const backtickWildcards = (rawGateCell.match(/`[^`]*-EXT-[^`]*\*[^`]*`/g) ?? []).map(cleanCell);
    const wildcardTokens = [...new Set([...wildcardMatches, ...backtickWildcards])].sort();

    // Remove wildcard spans before matching literal gate IDs so a partial suffix isn't mistaken
    let sanitizedForLiteral = rawGateCell;
    for (const wc of wildcardTokens) {
      sanitizedForLiteral = sanitizedForLiteral.split(wc).join(" ");
    }
    const literalGateIds = [...new Set(sanitizedForLiteral.match(GATE_ID_REGEX) ?? [])].sort();

    rows.push({
      id,
      target,
      contexts,
      rawGateCell,
      literalGateIds,
      wildcardTokens,
      planClass,
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------------------------------
// Check (a): Governance non-retirement invariant
// ---------------------------------------------------------------------------------------------------------------------

const CONTEXT_CUTOVER_GATES: Readonly<Record<string, readonly string[]>> = {
  "account-lifecycle": ["W2-EXT-STAGE6-CANARY"],
  preparation: ["W3-EXT-BASELINE-BACKFILL", "W13-EXT-PREREQ-CUTOVERS"],
  "exam-catalog": ["W3-EXT-LEGACY-IDS", "W13-EXT-PREREQ-CUTOVERS"],
  "curriculum-registry": ["W3-EXT-LEGACY-IDS", "W13-EXT-PREREQ-CUTOVERS"],
  "knowledge-engine": ["W6-EXT-KE-AUTHORITY-CUTOVER"],
  "question-bank": ["W6-EXT-KE-AUTHORITY-CUTOVER"],
  learning: ["W7-EXT-CUTOVER"],
  planner: ["W8-EXT-CUTOVER"],
  assessment: ["W9-EXT-CUTOVER"],
  "content-delivery": ["W6-EXT-KE-AUTHORITY-CUTOVER", "W11-EXT-CUTOVER"],
  "ai-platform": ["W10-EXT-CUTOVER"],
  social: ["W11-EXT-CUTOVER"],
  notifications: ["W11-EXT-CUTOVER"],
  "game-core": ["W11-EXT-CUTOVER", "W12-EXT-CUTOVER"],
  preferences: ["W11-EXT-CUTOVER"],
  "external-integrations": ["W11-EXT-CUTOVER"],
  "realtime-game": ["W12-EXT-CUTOVER"],
};

export function checkGovernanceRetirementClaims(
  governance: Readonly<Record<string, Pick<MigrationGovernanceContext, "migrationState">>>,
  ledger: ReadonlyMap<string, LedgerGateRecord>,
): string[] {
  const findings: string[] = [];
  for (const [contextKey, ctx] of Object.entries(governance)) {
    if (ctx.migrationState === "LEGACY_AUTHORITY") continue;
    const gateIds = CONTEXT_CUTOVER_GATES[contextKey] ?? [];
    const certified = gateIds.some((id) => ledger.get(id)?.status === "CERTIFIED");
    if (!certified) {
      findings.push(
        `RETIREMENT_CLAIM_WITHOUT_CERTIFICATION: context '${contextKey}' has migrationState='${ctx.migrationState}' without CERTIFIED cutover gate (${gateIds.join(", ") || "none mapped"})`,
      );
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------------------------------------------------
// §0 stale governance strings report (D-W13-6; never a FAIL)
// ---------------------------------------------------------------------------------------------------------------------

interface StaleStringRule {
  readonly context: string;
  readonly field: "currentAuthority" | "notes";
  readonly pattern: RegExp;
  readonly owningO: string;
}

const SECTION_ZERO_STALE_RULES: readonly StaleStringRule[] = [
  {
    context: "planner",
    field: "notes",
    pattern: /Spring Planner target migration has not begun/,
    owningO: "W8-O",
  },
  {
    context: "notifications",
    field: "currentAuthority",
    pattern: /not yet materially implemented/,
    owningO: "W11-O",
  },
  {
    context: "notifications",
    field: "notes",
    pattern: /has not been built/,
    owningO: "W11-O",
  },
  {
    context: "external-integrations",
    field: "currentAuthority",
    pattern: /not yet materially implemented/,
    owningO: "W11-O",
  },
  {
    context: "game-core",
    field: "notes",
    pattern: /FinalizeGameSession hardening is future Wave 11 work/,
    owningO: "W11-O/W12-O",
  },
  {
    context: "learning",
    field: "notes",
    pattern: /Current Node Progress extraction is sealed, but target Spring Learning authority has not moved\./,
    owningO: "W7-O",
  },
  {
    context: "assessment",
    field: "notes",
    pattern: /Current Exams service stores deneme results; target Assessment attempt engine is not authoritative\./,
    owningO: "W9-O",
  },
  {
    context: "ai-platform",
    field: "notes",
    pattern: /AI persistence is sealed; target AI boundary hardening\/projection routing is still migration work\./,
    owningO: "W10-O",
  },
];

export function detectSectionZeroStaleStrings(
  governance: Readonly<Record<string, Partial<Pick<MigrationGovernanceContext, "currentAuthority" | "notes">>>>,
): string[] {
  const lines: string[] = [];
  for (const rule of SECTION_ZERO_STALE_RULES) {
    const entry = governance[rule.context];
    if (!entry) continue;
    const value = entry[rule.field];
    if (typeof value === "string" && rule.pattern.test(value)) {
      lines.push(`ROUTE_TO_OWNING_O ${rule.context}.${rule.field} (owner: ${rule.owningO})`);
    }
  }
  return lines;
}

// ---------------------------------------------------------------------------------------------------------------------
// Check (b): W13 commit attribution
// ---------------------------------------------------------------------------------------------------------------------

export interface CommitAttributionResult {
  readonly findings: string[];
  readonly ignoredNonW13: string[];
  readonly checkedW13Commits: string[];
}

export function extractSection7BaseCommit(w13BriefMarkdown: string): string | null {
  const m = /(?:^|\n)[-* ]*(?:base\s+HEAD|W13\s+base\s+HEAD)\s*[:=]\s*`?([0-9a-f]{7,40})`?/i.exec(
    w13BriefMarkdown,
  );
  return m ? m[1]! : null;
}

export function checkCommitAttribution(
  git: W13GitPort,
  baseCommit: string | null | undefined,
  headRef = "HEAD",
): CommitAttributionResult {
  const findings: string[] = [];
  const ignoredNonW13: string[] = [];
  const checkedW13Commits: string[] = [];

  if (!baseCommit) {
    return { findings, ignoredNonW13, checkedW13Commits };
  }
  if (!git.commitExists(baseCommit)) {
    return {
      findings: [`commit-attribution: base commit ${baseCommit} is not a commit of this repository`],
      ignoredNonW13,
      checkedW13Commits,
    };
  }
  if (!git.commitLog) {
    return {
      findings: ["commit-attribution: git.commitLog is unavailable"],
      ignoredNonW13,
      checkedW13Commits,
    };
  }
  const commits = git.commitLog(baseCommit, headRef);
  if (commits === null) {
    return {
      findings: [`commit-attribution: git log ${baseCommit}..${headRef} failed`],
      ignoredNonW13,
      checkedW13Commits,
    };
  }

  for (const commit of commits) {
    if (!W13_COMMIT_SUBJECT_REGEX.test(commit.subject)) {
      ignoredNonW13.push(`IGNORED_NON_W13 ${commit.sha} ${commit.subject}`);
      continue;
    }

    checkedW13Commits.push(`${commit.sha} ${commit.subject}`);
    for (const file of commit.files) {
      const destructiveReason = classifyDestructiveScope(file);
      if (destructiveReason) {
        findings.push(
          `DESTRUCTIVE_SCOPE: commit ${commit.sha} (${commit.subject}) touched ${file} (${destructiveReason})`,
        );
        continue;
      }

      if (file === BOUNDARY_SCRIPT_PATH) {
        const afterText = git.show(commit.sha, file);
        const beforeText = git.show(`${commit.sha}^`, file);
        if (afterText === null || beforeText === null) {
          findings.push(
            `DESTRUCTIVE_SCOPE: commit ${commit.sha} (${commit.subject}) could not load parent/commit text for ${file}`,
          );
        } else {
          const beforeVars = extractProtectedRegistryLiterals(beforeText);
          const afterVars = extractProtectedRegistryLiterals(afterText);
          for (const key of PROTECTED_BOUNDARY_VARS) {
            if (beforeVars[key] !== afterVars[key]) {
              findings.push(
                `DESTRUCTIVE_SCOPE: commit ${commit.sha} (${commit.subject}) modified ${key} in ${file}`,
              );
            }
          }
        }
      }

      if (!isAllowedW13Path(file)) {
        findings.push(
          `SCOPE_OUTSIDE_ALLOWLIST: commit ${commit.sha} (${commit.subject}) touched ${file}`,
        );
      }
    }
  }

  return { findings, ignoredNonW13, checkedW13Commits };
}

// ---------------------------------------------------------------------------------------------------------------------
// Check (c): Plan row completeness & precondition gate IDs
// ---------------------------------------------------------------------------------------------------------------------

export interface PlanCheckResult {
  readonly rows: ParsedRetirementPlanRow[];
  readonly blockedLines: string[];
  readonly findings: string[];
}

export function checkRetirementPlan(
  planMarkdown: string,
  knownGates: KnownExternalGates,
): PlanCheckResult {
  const rows = parseRetirementPlanRows(planMarkdown);
  const findings: string[] = [];
  const blockedLines: string[] = [];

  const rowIds = new Set(rows.map((r) => r.id));
  for (const expectedId of EXPECTED_PLAN_ROW_IDS) {
    if (!rowIds.has(expectedId)) {
      findings.push(`MISSING_PLAN_ROW: ${RETIREMENT_PLAN_PATH} lacks ${expectedId}`);
    }
  }

  for (const row of rows) {
    for (const wc of row.wildcardTokens) {
      findings.push(`UNKNOWN_GATE: ${row.id} cites wildcard gate id '${wc}'`);
    }
    for (const gateId of row.literalGateIds) {
      if (!knownGates.allGateIds.has(gateId)) {
        findings.push(`UNKNOWN_GATE: ${row.id} cites unknown gate id '${gateId}'`);
      }
    }
    if (row.planClass === "EXTERNAL" && row.literalGateIds.length === 0) {
      findings.push(`UNKNOWN_GATE: ${row.id} is EXTERNAL but cites zero literal precondition gate ids`);
    }

    const gateDisplay =
      row.literalGateIds.length > 0 ? row.literalGateIds.join(", ") : row.planClass;
    blockedLines.push(`BLOCKED ${row.id} ${gateDisplay}`);
  }

  return { rows, blockedLines, findings };
}

// ---------------------------------------------------------------------------------------------------------------------
// Closure / docs-only checks
// ---------------------------------------------------------------------------------------------------------------------

export interface DocsCheckResult {
  readonly checked: string[];
  readonly findings: string[];
}

export function checkDocsWording(options: {
  closureMarkdown: string | null;
  requireClosure?: boolean;
  ledger: ReadonlyMap<string, LedgerGateRecord>;
}): DocsCheckResult {
  const checked: string[] = [RETIREMENT_PLAN_PATH, DEFERRED_GATES_PATH];
  const findings: string[] = [];

  for (const [gateId, rec] of options.ledger.entries()) {
    if (gateId.startsWith("W13-EXT-") && rec.status === "CERTIFIED") {
      findings.push(`DOCS_CLAIM_VIOLATION: ${DEFERRED_GATES_PATH} marks ${gateId} as CERTIFIED locally`);
    }
  }

  if (options.closureMarkdown === null) {
    if (options.requireClosure) {
      findings.push(`DOCS_MISSING: ${W13_CLOSURE_PATH} is missing`);
    }
    return { checked, findings };
  }

  checked.push(W13_CLOSURE_PATH);
  const text = options.closureMarkdown;

  if (!/local preparation only/i.test(text) && !/zero retirements/i.test(text)) {
    findings.push(
      `DOCS_CLAIM_VIOLATION: ${W13_CLOSURE_PATH} must state "local preparation only" / "zero retirements"`,
    );
  }
  if (/TARGET\s+MIGRATION\s+COMPLETE/i.test(text) && !/does not|never|not authorize|cannot/i.test(text)) {
    findings.push(
      `DOCS_CLAIM_VIOLATION: ${W13_CLOSURE_PATH} must not claim TARGET MIGRATION COMPLETE`,
    );
  }
  if (/\bDEV_READY\(13\)\b.*\bEXTERNAL_CERTIFIED\b/i.test(text) && !/not\s+`?EXTERNAL_CERTIFIED/i.test(text)) {
    findings.push(
      `DOCS_CLAIM_VIOLATION: ${W13_CLOSURE_PATH} must not conflate DEV_READY(13) with EXTERNAL_CERTIFIED`,
    );
  }

  return { checked, findings };
}

// ---------------------------------------------------------------------------------------------------------------------
// Evidence index verification (Checks d, e, f)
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
  kind: "LIVE_SKIP_IN_FULL_RUN" | "NON_W13_SKIP_IN_FULL_RUN";
}

export interface SliceSummary {
  producerSlice: string;
  files: number;
  tests: number;
}

export interface GateReport {
  gate: string;
  gateVersion: number;
  verdict: "PASS" | "FAIL";
  pathMode: PathMode;
  indexPath: string;
  indexSha256: string | null;
  evidenceCommit: string | null;
  headCommit: string | null;
  identity: { current: boolean; reasons: string[] };
  postEvidenceDiff: string[];
  findings: string[];
  ignoredNonW13: string[];
  liveSkipsInFullRun: string[];
  toleratedSkips: ToleratedSkip[];
  blockedRows: string[];
  routeToOwningO: string[];
  slices: SliceSummary[];
  docs: DocsCheckResult;
}

export interface GateOptions {
  indexPath: string;
  git: W13GitPort;
  repoRoot?: string;
  vitest?: readonly VitestEvidenceSpec[];
  pathMode?: PathMode;
  baseCommit?: string | null;
  governance?: Readonly<Record<string, MigrationGovernanceContext>>;
  sourceInputs?: GateSourceInputs;
  closureMarkdown?: string | null;
  requireClosure?: boolean;
}

function emptyReport(
  indexPath: string,
  reason: string,
  indexSha256: string | null = null,
  pathMode: PathMode = "A",
): GateReport {
  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict: "FAIL",
    pathMode,
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit: null,
    headCommit: null,
    identity: { current: false, reasons: [reason] },
    postEvidenceDiff: [],
    findings: [],
    ignoredNonW13: [],
    liveSkipsInFullRun: [],
    toleratedSkips: [],
    blockedRows: [],
    routeToOwningO: [],
    slices: [],
    docs: { checked: [], findings: [] },
  };
}

function commandRecords(index: Json): Map<string, Json> {
  const out = new Map<string, Json>();
  for (const raw of Array.isArray(index.commands) ? (index.commands as unknown[]) : []) {
    if (isObject(raw) && typeof raw.name === "string") out.set(raw.name, raw);
  }
  return out;
}

function checkW13FileList(index: Json, specs: readonly VitestEvidenceSpec[]): string[] {
  if (!Array.isArray(index.w13Files)) return ["the index has no w13Files list"];
  const key = (r: unknown): string =>
    isObject(r) ? JSON.stringify([r.name, r.file, r.producerSlice, r.livePg === true]) : "?";
  const listed = (index.w13Files as unknown[]).map(key);
  const required = w13FileRecords(specs).map(key);
  const findings: string[] = [];
  if (new Set(listed).size !== listed.length) findings.push("w13Files lists a file twice");
  for (const r of required) if (!listed.includes(r)) findings.push(`w13Files lacks ${r}`);
  for (const l of listed) if (!required.includes(l)) findings.push(`w13Files lists an unexpected entry ${l}`);
  return findings;
}

function checkCommand(name: string, commands: Map<string, Json>, loaded: Loaded): string[] {
  const c = commands.get(name);
  if (!c) return [`evidence command ${name} is missing from the index`];
  const findings: string[] = [];
  if (c.exitCode !== 0) findings.push(`evidence command ${name} exited ${String(c.exitCode)}`);
  if (typeof c.kind !== "string" || !(COMMAND_KINDS as readonly string[]).includes(c.kind)) {
    findings.push(`evidence command ${name} has no valid kind`);
  }
  const log = typeof c.log === "string" ? c.log : null;
  const report = typeof c.report === "string" ? c.report : null;
  const logEntry = log ? loaded.get(log) : undefined;
  const reportEntry = report ? loaded.get(report) : undefined;
  const hasSharedBoundariesJson =
    c.shared === true && name === BOUNDARIES_COMMAND && reportEntry && reportEntry.entry.kind === "boundaries-json";
  if (!hasSharedBoundariesJson && (!logEntry || logEntry.entry.kind !== "log")) {
    findings.push(`evidence command ${name} has no kind "log" entry`);
  }
  return findings;
}

function checkW13File(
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

  const fileSkipped = Math.max(
    counts.skipped ?? 0,
    run.files.reduce((n, f) => n + f.skipped, 0),
  );
  if (fileSkipped > 0) {
    findings.push(`${rel}: skipped = ${fileSkipped} in W13 file ${spec.file}`);
  }
  if ((counts.failures ?? 0) > 0) {
    findings.push(`${rel}: failures = ${counts.failures} in W13 file ${spec.file}`);
  }
  if (run.numTotalTests === 0) {
    findings.push(`${rel}: zero tests ran for W13 file ${spec.file}`);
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
): { findings: string[]; tolerated: ToleratedSkip[]; liveSkipsInFullRun: string[] } {
  const c = commands.get(FULL_VITEST_COMMAND);
  const findings: string[] = [];
  if (!c) {
    findings.push(`evidence command ${FULL_VITEST_COMMAND} is missing from the index`);
  } else {
    if (c.exitCode !== 0) findings.push(`evidence command ${FULL_VITEST_COMMAND} exited ${String(c.exitCode)}`);
    if (c.shared !== true) {
      const log = typeof c.log === "string" ? c.log : null;
      const logEntry = log ? loaded.get(log) : undefined;
      if (!logEntry || logEntry.entry.kind !== "log") {
        findings.push(`evidence command ${FULL_VITEST_COMMAND} has no kind "log" entry`);
      }
    }
  }

  const rel = vitestReportPath(FULL_VITEST_COMMAND);
  const item = loaded.get(rel);
  if (!item) {
    return { findings: [...findings, `${rel}: not in evidence-index.json`], tolerated: [], liveSkipsInFullRun: [] };
  }
  if (item.entry.kind !== "vitest-json") {
    return {
      findings: [...findings, `${rel}: indexed as kind "${item.entry.kind}"`],
      tolerated: [],
      liveSkipsInFullRun: [],
    };
  }
  if (item.text === null) return { findings, tolerated: [], liveSkipsInFullRun: [] };

  let run: ReturnType<typeof parseVitestRun>;
  try {
    run = parseVitestRun(item.text);
  } catch (err) {
    return {
      findings: [...findings, `${rel}: ${err instanceof Error ? err.message : String(err)}`],
      tolerated: [],
      liveSkipsInFullRun: [],
    };
  }

  if (run.numFailedTests > 0) findings.push(`${rel}: numFailedTests = ${run.numFailedTests} in the full run`);
  if (run.numFailedTestSuites > 0) {
    findings.push(`${rel}: numFailedTestSuites = ${run.numFailedTestSuites} in the full run`);
  }
  if (run.numTotalTests === 0) findings.push(`${rel}: the full run ran zero tests`);

  const tolerated: ToleratedSkip[] = [];
  const liveSkipsInFullRun: string[] = [];

  for (const f of run.files) {
    if (f.skipped <= 0) continue;
    const matchedSpec = specs.find((s) => reportNamesFile(f.file, s.file));
    if (matchedSpec?.livePg) {
      // Expected: W13 *.live-pg.test.ts files skip when W13_LIVE_PG_URL/REQUIRED are unset in full run
      liveSkipsInFullRun.push(`LIVE_SKIP_IN_FULL_RUN ${f.file} (skipped=${f.skipped})`);
      tolerated.push({ file: f.file, skipped: f.skipped, kind: "LIVE_SKIP_IN_FULL_RUN" });
    } else if (matchedSpec && !matchedSpec.livePg) {
      findings.push(`${rel}: skipped = ${f.skipped} in non-live W13 file ${matchedSpec.file} during full run`);
    } else {
      tolerated.push({ file: f.file, skipped: f.skipped, kind: "NON_W13_SKIP_IN_FULL_RUN" });
    }
  }

  tolerated.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  liveSkipsInFullRun.sort();
  return { findings, tolerated, liveSkipsInFullRun };
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate evaluation
// ---------------------------------------------------------------------------------------------------------------------

export function evaluateRetirementReadinessGate(options: GateOptions): GateReport {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const specs = options.vitest ?? W13_VITEST_EVIDENCE;
  const { indexPath, git } = options;

  if (!fs.existsSync(indexPath)) {
    return emptyReport(indexPath, `${INDEX_FILE_NAME} is missing (${toPosix(indexPath)})`, null, options.pathMode ?? "A");
  }
  const indexBytes = fs.readFileSync(indexPath);
  const indexSha256 = sha256Hex(indexBytes);
  let index: Json;
  try {
    const parsed = JSON.parse(indexBytes.toString("utf8")) as unknown;
    if (!isObject(parsed)) throw new Error("not an object");
    index = parsed;
  } catch {
    return emptyReport(indexPath, `${INDEX_FILE_NAME} is not a JSON object`, indexSha256, options.pathMode ?? "A");
  }

  const pathMode: PathMode = options.pathMode ?? (index.pathMode === "B" ? "B" : "A");
  const evidenceDir = path.dirname(indexPath);
  const reasons: string[] = [];

  // --- index shape + porcelain (Check f) ---
  const evidenceCommit =
    typeof index.evidenceCommit === "string" && /^[0-9a-f]{40}$/.test(index.evidenceCommit)
      ? index.evidenceCommit
      : null;
  if (!evidenceCommit) reasons.push("evidenceCommit is missing or not a full commit id");

  for (const field of ["porcelainAtStart", "porcelainAtEnd"] as const) {
    const lines = index[field];
    if (!Array.isArray(lines) || lines.some((l) => typeof l !== "string")) {
      reasons.push(`${field} is missing`);
    } else {
      const dirty = porcelainOutsideDocs(lines as string[]);
      if (dirty.length > 0) {
        reasons.push(`${field} lists changes outside docs/**: ${dirty.join(" | ")}`);
      }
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

  // --- Check (e): post-evidence diff / stale check ---
  let headCommit: string | null = null;
  let postEvidenceDiff: string[] = [];
  if (evidenceCommit) {
    const diff = checkPostEvidenceDiff(git, evidenceCommit, pathMode);
    reasons.push(...diff.reasons.map((r) => `stale: ${r}`));
    headCommit = diff.head;
    postEvidenceDiff = diff.diff;
  }
  const current = reasons.length === 0;

  // --- Checks (a), (b), (c), (d) ---
  const findings: string[] = [];
  const governance = options.governance ?? migrationGovernance;
  const knownGates = loadKnownExternalGates(repoRoot, options.sourceInputs);

  // Check (a)
  findings.push(...checkGovernanceRetirementClaims(governance, knownGates.ledger));

  // Check (b)
  const w13BriefText =
    options.sourceInputs?.briefMarkdowns?.[W13_BRIEF_PATH] ??
    (fs.existsSync(path.join(repoRoot, W13_BRIEF_PATH))
      ? fs.readFileSync(path.join(repoRoot, W13_BRIEF_PATH), "utf-8")
      : "");
  const baseCommit =
    options.baseCommit !== undefined ? options.baseCommit : extractSection7BaseCommit(w13BriefText);
  const attribution = checkCommitAttribution(git, baseCommit, "HEAD");
  findings.push(...attribution.findings);

  // Check (c)
  const planMarkdown =
    options.sourceInputs?.retirementPlanMarkdown ??
    fs.readFileSync(path.join(repoRoot, RETIREMENT_PLAN_PATH), "utf-8");
  const planCheck = checkRetirementPlan(planMarkdown, knownGates);
  findings.push(...planCheck.findings);

  // Docs wording check (when closure exists or required)
  const closureAbs = path.join(repoRoot, W13_CLOSURE_PATH);
  const closureMarkdown =
    options.closureMarkdown !== undefined
      ? options.closureMarkdown
      : fs.existsSync(closureAbs)
        ? fs.readFileSync(closureAbs, "utf-8")
        : null;
  const docs = checkDocsWording({
    closureMarkdown,
    requireClosure: options.requireClosure,
    ledger: knownGates.ledger,
  });
  findings.push(...docs.findings);

  // Check (d) & evidence commands
  const commands = commandRecords(index);
  if (commands.size === 0) findings.push("the evidence command list is missing");
  for (const c of commands.values()) {
    if (c.exitCode !== 0) findings.push(`evidence command ${String(c.name)} exited ${String(c.exitCode)}`);
  }
  findings.push(...checkW13FileList(index, specs));
  for (const name of [BOUNDARIES_COMMAND, CENSUS_COMMAND, GATE_REPORT_COMMAND]) {
    findings.push(...checkCommand(name, commands, loaded));
  }
  const full = checkFullRun(commands, loaded, specs);
  findings.push(...full.findings);

  const perSlice = new Map<string, SliceSummary>();
  for (const spec of specs) {
    const res = checkW13File(spec, commands, loaded);
    findings.push(...res.findings);
    const s = perSlice.get(spec.producerSlice) ?? { producerSlice: spec.producerSlice, files: 0, tests: 0 };
    s.files += 1;
    s.tests += res.tests;
    perSlice.set(spec.producerSlice, s);
  }

  const routeToOwningO = detectSectionZeroStaleStrings(governance);
  const uniqueFindings = [...new Set(findings)];

  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict: current && uniqueFindings.length === 0 ? "PASS" : "FAIL",
    pathMode,
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit,
    headCommit,
    identity: { current, reasons },
    postEvidenceDiff,
    findings: uniqueFindings,
    ignoredNonW13: attribution.ignoredNonW13,
    liveSkipsInFullRun: full.liveSkipsInFullRun,
    toleratedSkips: full.tolerated,
    blockedRows: planCheck.blockedLines,
    routeToOwningO,
    slices: [...perSlice.values()],
    docs,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Standalone --docs-only and --report evaluation
// ---------------------------------------------------------------------------------------------------------------------

export interface DocsOnlyGateReport {
  gate: string;
  gateVersion: number;
  mode: "docs-only";
  verdict: "PASS" | "FAIL";
  findings: string[];
  blockedRows: string[];
  routeToOwningO: string[];
  docs: DocsCheckResult;
}

export function evaluateDocsOnlyGate(options: {
  repoRoot?: string;
  governance?: Readonly<Record<string, MigrationGovernanceContext>>;
  sourceInputs?: GateSourceInputs;
  closureMarkdown?: string | null;
  requireClosure?: boolean;
} = {}): DocsOnlyGateReport {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const governance = options.governance ?? migrationGovernance;
  const knownGates = loadKnownExternalGates(repoRoot, options.sourceInputs);
  const planMarkdown =
    options.sourceInputs?.retirementPlanMarkdown ??
    fs.readFileSync(path.join(repoRoot, RETIREMENT_PLAN_PATH), "utf-8");

  const findings: string[] = [];
  findings.push(...checkGovernanceRetirementClaims(governance, knownGates.ledger));
  const planCheck = checkRetirementPlan(planMarkdown, knownGates);
  findings.push(...planCheck.findings);

  const closureAbs = path.join(repoRoot, W13_CLOSURE_PATH);
  const closureMarkdown =
    options.closureMarkdown !== undefined
      ? options.closureMarkdown
      : fs.existsSync(closureAbs)
        ? fs.readFileSync(closureAbs, "utf-8")
        : null;
  const docs = checkDocsWording({
    closureMarkdown,
    requireClosure: options.requireClosure,
    ledger: knownGates.ledger,
  });
  findings.push(...docs.findings);

  const uniqueFindings = [...new Set(findings)];
  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    mode: "docs-only",
    verdict: uniqueFindings.length === 0 ? "PASS" : "FAIL",
    findings: uniqueFindings,
    blockedRows: planCheck.blockedLines,
    routeToOwningO: detectSectionZeroStaleStrings(governance),
    docs,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------------------------------

function arg(argv: readonly string[], name: string): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === name && i + 1 < argv.length) return argv[i + 1];
    if (argv[i]!.startsWith(`${name}=`)) return argv[i]!.slice(name.length + 1);
  }
  return undefined;
}

function main(argv: readonly string[]): number {
  for (const flag of ["--index", "--out", "--base"]) {
    if (argv.includes(flag) && !arg(argv, flag)) {
      process.stderr.write(`retirement-readiness-gate: ${flag} needs a value\n`);
      return 2;
    }
  }

  const baseCommit = arg(argv, "--base");
  const git = realGitW13(REPO_ROOT);

  if (argv.includes("--report")) {
    const docsReport = evaluateDocsOnlyGate({ repoRoot: REPO_ROOT });
    const w13BriefText = fs.existsSync(path.join(REPO_ROOT, W13_BRIEF_PATH))
      ? fs.readFileSync(path.join(REPO_ROOT, W13_BRIEF_PATH), "utf-8")
      : "";
    const effectiveBase = baseCommit ?? extractSection7BaseCommit(w13BriefText);
    const attribution = checkCommitAttribution(git, effectiveBase, "HEAD");

    const lines = [
      ...docsReport.blockedRows,
      ...docsReport.routeToOwningO,
      ...attribution.ignoredNonW13,
      ...docsReport.findings,
      ...attribution.findings,
    ];
    const output = `${lines.join("\n")}\n`;
    const out = arg(argv, "--out");
    if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), output);
    process.stdout.write(output);
    return docsReport.verdict === "PASS" && attribution.findings.length === 0 ? 0 : 1;
  }

  if (argv.includes("--docs-only")) {
    const report = evaluateDocsOnlyGate({
      repoRoot: REPO_ROOT,
      requireClosure: argv.includes("--require-closure"),
    });
    const json = `${JSON.stringify(report, null, 2)}\n`;
    const out = arg(argv, "--out");
    if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
    process.stdout.write(json);
    return report.verdict === "PASS" ? 0 : 1;
  }

  const indexPath = path.resolve(REPO_ROOT, arg(argv, "--index") ?? `${EVIDENCE_DIR_REL}/${INDEX_FILE_NAME}`);
  const pathMode: PathMode | undefined = argv.includes("--path-b")
    ? "B"
    : argv.includes("--path-a")
      ? "A"
      : undefined;

  const report = evaluateRetirementReadinessGate({
    indexPath,
    git,
    repoRoot: REPO_ROOT,
    pathMode,
    baseCommit,
    requireClosure: argv.includes("--require-closure"),
  });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const out = arg(argv, "--out");
  if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
  process.stdout.write(json);
  return report.verdict === "PASS" ? 0 : 1;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w13/retirement-readiness-gate.ts")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`retirement-readiness-gate: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
