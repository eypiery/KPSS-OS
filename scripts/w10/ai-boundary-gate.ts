/**
 * W10-G (WAVE10_EXECUTION_BRIEF §4 "W10-G", §5 exit-gate mapping, §6) — the Wave 10 AI Boundary Hardening readiness
 * gate (DEV_READY(10), local and non-authoritative).
 *
 * Reads ONLY `evidence-index.json` (written by `scripts/w10/collect-evidence.ts`, the single Wave 10 evidence run) and
 * the files it lists — every listed file's sha256 is re-verified, a file that is not in the index is never read — plus
 * `docs/architecture/MIGRATION_ROADMAP.md` (§M24, §M42 AI row, §M44 AI item) and `docs/architecture/WAVE10_CLOSURE.md`
 * for the wording check (`--docs-only` runs that check alone). It emits one gate JSON with an item per §5 table row:
 *
 *   PASS       — only for an evidence-backed item whose every requirement is met and whose scope is purely local;
 *   DONE_LOCAL — proven locally with fake providers / local services only (production / external / later-wave half stays
 *                deferred to `W10-EXT-*` / `W10-OWN-*` / `W10-HUM-*`); never PASS;
 *   CARVED_OUT — a later-wave obligation (`W10-OWN-*`) or a NEEDS_HUMAN decision (`W10-HUM-*`); never PASS;
 *   EXTERNAL   — an external gate (`W10-EXT-*`); never PASS;
 *   FAIL       — anything unmet. Verdict PASS iff the evidence is current, no global evidence finding exists, no item
 *                FAILs and the wording check is clean.
 *
 * The gate FAILs on:
 *   - `skipped > 0` in any Wave 10 targeted or live-PG file (skips in other waves' files inside the full run, and in
 *     P's live-PG file inside the full run when its own live-PG run is the binding one, are tolerated and listed);
 *   - `numFailedTests > 0` or `numFailedTestSuites > 0` in the full run;
 *   - any evidence command that exited non-zero or wrote no log / report;
 *   - a missing log (`kind: "log"` entry missing) or a `SKIPPED` marker line in a captured Wave 10 log;
 *   - a Wave 10 file list in the index that differs from {@link W10_VITEST_EVIDENCE}, or a W10 targeted report with
 *     zero tests, mismatched counts, or naming another file;
 *   - W10-P's live-PG equivalence report missing its `livePgHostPort`;
 *   - stale evidence (below);
 *   - closure / roadmap wording violations (claiming `EXTERNAL_CERTIFIED`, `TARGET_AUTHORITY`, Core retirement in Wave 10,
 *     a `W10-HUM-*` item decided, a `W10-EXT-*` item done, checking `- [x]` on §M44 AI, or missing `DEV_READY(10)` /
 *     non-authoritative / fake-provider statements in `--docs-only`).
 *
 * Evidence identity ("stale"; W6/W7/W8/W11 rule, AST masks adapted to W10-O): the evidence is current iff
 *  (1) the index's `porcelainAtStart` and `porcelainAtEnd` list nothing outside `docs/**`;
 *  (2) every indexed file's sha256 matches;
 *  (3) the post-evidence diff (`git diff --name-only <evidenceCommit> HEAD`, plus uncommitted and untracked working-tree
 *      changes) lists only `docs/**`, `*.md` and W10-O's three registry files, each accepted only when its AST-masked
 *      print (TypeScript compiler API, both revisions via `git show <rev>:<path>`) is byte-identical:
 *        - `scripts/check-core-runtime-boundaries.ts`: the string values of `currentAuthority` and `notes` of the
 *          `"ai-platform"` `migrationGovernance` entry (only that entry) replaced by `""`;
 *        - `src/test/architecture-boundaries.test.ts`: the closure-coupling `it(...)` call replaced by an empty statement
 *          (the unique direct `it` of `describe("M8 migration governance state machine", …)` whose title matches
 *          `^keeps the Wave .* governance notes truthful`; zero or several matches → stale);
 *        - `src/lib/migration/contexts.ts`: printed with `removeComments: true`.
 *
 * Usage:
 *   npx tsx scripts/w10/ai-boundary-gate.ts [--index <evidence-index.json>] [--out <gate.json>]
 *   npx tsx scripts/w10/ai-boundary-gate.ts --docs-only      # the closure / §M24 / §M42 / §M44 wording check alone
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
  CURRICULUM_COMMAND,
  EVIDENCE_DIR_REL,
  EVIDENCE_KINDS,
  FULL_VITEST_COMMAND,
  INDEX_FILE_NAME,
  REPO_ROOT,
  W10_VITEST_EVIDENCE,
  countsFor,
  isDocsPath,
  parseVitestRun,
  porcelainOutsideDocs,
  reportNamesFile,
  sha256Hex,
  toPosix,
  vitestLogPath,
  vitestReportPath,
  w10FileRecords,
  type EvidenceEntry,
  type VitestEvidenceSpec,
} from "./collect-evidence";

export { maskArchitectureBoundariesTest, maskContexts, realGit, type GitPort, type MaskResult };

export const GATE_ID = "w10-ai-boundary-readiness";
export const GATE_VERSION = 1;
export const BOUNDARY_SCRIPT_PATH = "scripts/check-core-runtime-boundaries.ts";
export const ARCHITECTURE_TEST_PATH = "src/test/architecture-boundaries.test.ts";
export const CONTEXTS_PATH = "src/lib/migration/contexts.ts";
export const MASKED_GOVERNANCE_ENTRY = "ai-platform";
export const MASKED_GOVERNANCE_FIELDS = ["currentAuthority", "notes"] as const;
export const ROADMAP_PATH = "docs/architecture/MIGRATION_ROADMAP.md";
export const CLOSURE_PATH = "docs/architecture/WAVE10_CLOSURE.md";
/** A skip-guard marker (`[name] SKIPPED`), the W7/W8/W11 log rule. */
export const SKIPPED_LINE = /\[[A-Za-z0-9_.:-]+\] SKIPPED\b/;

// ---------------------------------------------------------------------------------------------------------------------
// AST masks for W10-O's three registry files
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

/** `scripts/check-core-runtime-boundaries.ts` with `currentAuthority` / `notes` of the `"ai-platform"` entry (only) blanked. */
export function maskBoundaryScript(text: string): MaskResult {
  const source = parseSource(BOUNDARY_SCRIPT_PATH, text);
  const init = topLevelInitializer(source, "migrationGovernance");
  if (typeof init === "string") return { ok: false, reason: init };
  if (!ts.isObjectLiteralExpression(init)) return { ok: false, reason: "migrationGovernance is not initialised with an object literal" };
  const sameName = init.properties.filter((p) => p.name !== undefined && propertyNameText(p.name) === MASKED_GOVERNANCE_ENTRY);
  const entries = sameName.filter((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p));
  if (entries.length !== 1 || sameName.length !== 1) return { ok: false, reason: `expected exactly one "${MASKED_GOVERNANCE_ENTRY}" migrationGovernance entry, found ${sameName.length}` };
  const body = unwrapExpression(entries[0]!.initializer);
  if (!ts.isObjectLiteralExpression(body)) return { ok: false, reason: `the "${MASKED_GOVERNANCE_ENTRY}" entry is not an object literal` };
  const replacements = new Map<ts.Node, ts.Node>();
  for (const prop of body.properties) {
    if (!prop.name) continue;
    const field = propertyNameText(prop.name);
    if (field === null || !(MASKED_GOVERNANCE_FIELDS as readonly string[]).includes(field)) continue;
    if (!ts.isPropertyAssignment(prop)) return { ok: false, reason: `"${MASKED_GOVERNANCE_ENTRY}".${field} is not a plain property assignment` };
    replacements.set(prop.initializer, ts.factory.createStringLiteral(""));
  }
  return { ok: true, printed: printWithReplacements(source, replacements) };
}

export const REGISTRY_MASKS: Readonly<Record<string, (text: string) => MaskResult>> = {
  [BOUNDARY_SCRIPT_PATH]: maskBoundaryScript,
  [ARCHITECTURE_TEST_PATH]: maskArchitectureBoundariesTest,
  [CONTEXTS_PATH]: maskContexts,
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
      reasons.push(`post-evidence change outside docs/**, *.md and the W10-O registry rows: ${file}`);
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
      else if (current.printed !== base.printed) reasons.push(`${file} changed outside the W10-O-owned rows (${label} vs evidenceCommit)`);
    }
  }
  return { reasons, diff, head };
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate items (§5 exit-gate mapping + §6 obligations / external gates)
// ---------------------------------------------------------------------------------------------------------------------

export type Requirement =
  | { kind: "vitest"; name: string }
  | { kind: "command"; name: string };

export type ItemDisposition = "PASS" | "DONE_LOCAL" | "CARVED_OUT" | "EXTERNAL";
export type ItemStatus = ItemDisposition | "FAIL";

export interface GateItemDefinition {
  id: string;
  title: string;
  /** Which §5 / §M24 / §M44 row(s) the item stands for. */
  roadmap: string;
  /** The status a fully evidenced item takes. Only `PASS` items may ever be PASS. */
  disposition: ItemDisposition;
  /** `W10-OWN-*` / `W10-HUM-*` / `W10-EXT-*` for non-PASS dispositions. */
  owner?: string;
  /** Why the item is not PASS (non-PASS dispositions; must be non-empty). */
  reason?: string;
  requirements: readonly Requirement[];
}

const vitest = (...names: string[]): Requirement[] => names.map((name) => ({ kind: "vitest", name }));
const cmd = (name: string): Requirement => ({ kind: "command", name });

export const W10_GATE_ITEMS: readonly GateItemDefinition[] = [
  // --- §5 row 1 ---
  {
    id: "no-foreign-context-fanout",
    title: "No AI foreign-context fan-out (projection or approved owner Query only)",
    roadmap: "§5 row 1 / §M24: AI Learner-Context projection (read-api) + approved owner Queries (D-W10-2, D-W10-3)",
    disposition: "DONE_LOCAL",
    owner: "W10-OWN-1",
    reason:
      "Proven locally with fake providers and in-process/PG17 read-api. Legacy flag-off path stays retained (W10-OWN-3), Learning projection-only waits for a stable Learning read path (W10-OWN-1), and deployed path is W10-EXT-DEPLOYED-AI-PATH.",
    requirements: vitest(
      "w10-orchestration-parity",
      "context-builder",
      "istanbul-clock",
      "context-source-projection",
      "w10-projection-first-profile",
      "w10-ai-boundary-e2e",
      "ai-learner-context-read-model",
      "ai-learner-context-route",
      "read-api-scope-fence",
      "w10-ai-learner-context-equivalence",
      "ai-learner-context-contract",
    ),
  },
  // --- §5 row 2 ---
  {
    id: "ai-mutations-via-owner-commands",
    title: "AI mutations route through owner Commands (validated args, server-derived scope, operationId, confirm-before-commit)",
    roadmap: "§5 row 2 / §M24 / §M44 / §AI4 / §AI18 / §AI19: tool gateway + ai-api caller ceiling",
    disposition: "DONE_LOCAL",
    owner: "W10-OWN-4",
    reason:
      "Proven locally on the fake owner (and K binding if present) with H caller ceiling across owner services. W10-HUM-TOOL-CONFIRMATION-POLICY / W10-HUM-PROVIDER-TOOL-CALLING remain open; real production cutover is W10-EXT-CUTOVER.",
    requirements: vitest(
      "ai-tool-invocation-contract",
      "tool-gateway",
      "tool-scope-guard",
      "tool-operation-identity",
      "tool-fence",
      "w10-ai-boundary-e2e",
      "ai-platform-caller-ceiling",
      "progress-ai-caller-ceiling",
      "exams-ai-caller-ceiling",
      "settings-ai-caller-ceiling",
      "planner-ai-caller-ceiling",
      "exams-projection-caller-ceiling",
      "progress-snapshot-caller-authorization",
    ),
  },
  // --- §5 row 3 ---
  {
    id: "retrieval-published-planes-only",
    title: "Retrieval from published planes only (public delivery manifest + artifacts, no secure kinds)",
    roadmap: "§5 row 3 / §M24 / §M44 / §AI12: published-plane lexical retrieval (D-W10-9)",
    disposition: "DONE_LOCAL",
    owner: "W10-EXT-RETRIEVAL-SCALE",
    reason: "Lexical retrieval proven locally over content-api's baked generation. Vector/embedding engine is TBD and production-volume build/latency is W10-EXT-RETRIEVAL-SCALE.",
    requirements: vitest("retrieval-index", "retrieval-boundary", "retrieval-degrade", "w10-retrieval-published-plane", "w10-ai-boundary-e2e"),
  },
  // --- §5 row 4 ---
  {
    id: "orchestration-consolidated-in-ai-api",
    title: "Orchestration consolidated in ai-api (StandaloneAiService deleted, /v1/chat re-hosted fail-closed, coach route behind flag)",
    roadmap: "§5 row 4 / §M24: AI orchestration location consolidated into ai-api (D-W10-4, D-W10-14, D-W10-17)",
    disposition: "DONE_LOCAL",
    owner: "W10-EXT-CUTOVER",
    reason:
      "Proven locally with fake providers. Core orchestration remains the flag-off fallback (W10-OWN-3, D-W10-17), coach safety posture is W10-HUM-COACH-SAFETY-MODE, and production cutover / Core retirement is W10-EXT-CUTOVER.",
    requirements: vitest(
      "orchestration-coach-service",
      "w10-orchestration-parity",
      "coach-route",
      "chat-route",
      "ai-scope-fence",
      "ai-service",
      "ai-safety-close",
      "ai-api-endpoints",
      "ai-red-metrics",
      "ai-persistence-endpoints",
      "ai-persistence-core-delta",
      "ai-coach-orchestration-contract",
      "neutral-contracts",
      "ai-coach-forwarding",
      "ai-coach-route-auth",
      "w10-coach-browser-contract-parity",
      "edge-lineage-contract",
    ),
  },
  // --- §5 row 5 ---
  {
    id: "ai-outage-does-not-block-owners",
    title: "AI outage does not block Learning / Planner / Assessment / Settings / Content (static import fence + runtime isolation + X (e))",
    roadmap: "§5 row 5 / §M24 exit gate: AI outage isolation regression test",
    disposition: "PASS",
    requirements: vitest("w10-ai-import-fence", "w10-ai-outage-isolation", "w10-ai-boundary-e2e"),
  },
  // --- §5 row 6 ---
  {
    id: "no-foreign-domain-db-access",
    title: "No foreign-domain DB access in ai-api (§M44, flag-on path; arch test §8 unchanged)",
    roadmap: "§5 row 6 / §M44: AI has no foreign-domain DB access",
    disposition: "DONE_LOCAL",
    owner: "W10-EXT-CUTOVER",
    reason: "Flag-on ai-api path has zero foreign DB access; Core context.ts Core-DB read is retained only on the flag-off fallback path (W10-OWN-3) until W10-EXT-CUTOVER.",
    requirements: [cmd(BOUNDARIES_COMMAND), ...vitest("ai-scope-fence", "tool-fence", "retrieval-boundary", "architecture-boundaries", "w10-ai-import-fence", "w10-ai-outage-isolation")],
  },
  // --- §5 row 7 ---
  {
    id: "secure-assessment-material-excluded",
    title: "Secure assessment material never enters learner AI (§AI17)",
    roadmap: "§5 row 7 / §M24 / §AI17: answer-key leak fence + retrieval refusal of secure kinds",
    disposition: "DONE_LOCAL",
    owner: "W10-OWN-5",
    reason: "Answer-key leak test and retrieval refusal of learner_question / secure_game_pool proven locally; released-review projection per K item 5 or W10-OWN-5.",
    requirements: vitest("retrieval-boundary", "answer-key-leak", "w10-retrieval-published-plane"),
  },
  // --- supporting governance / check gates ---
  {
    id: "contracts-curriculum-and-gate-checks",
    title: "Contracts, curriculum, boundary checks and W10-G gate suite green",
    roadmap: "§5 closing gates: contracts:check, curriculum:check, test:boundaries, W10-G",
    disposition: "PASS",
    requirements: [cmd(BOUNDARIES_COMMAND), cmd(CONTRACTS_COMMAND), cmd(CURRICULUM_COMMAND), ...vitest("w10-ai-boundary-gate")],
  },
  {
    id: "ai-platform-governance-legacy-authority",
    title: "ai-platform stays LEGACY_AUTHORITY with no MIGRATION_CONTEXTS entry (D-W10-11) and zero TARGET_AUTHORITY",
    roadmap: "§M8 / D-W10-11: no authority moved in Wave 10",
    disposition: "PASS",
    requirements: [cmd(BOUNDARIES_COMMAND), ...vitest("architecture-boundaries")],
  },
  // --- §6 open human decisions and deferred external gates ---
  {
    id: "w10-hum-decisions-open",
    title: "Human decisions (tool confirmation policy, eval thresholds, provider tool-calling, coach safety mode) remain open",
    roadmap: "§6 NEEDS_HUMAN: W10-HUM-TOOL-CONFIRMATION-POLICY, W10-HUM-EVAL-THRESHOLDS, W10-HUM-PROVIDER-TOOL-CALLING, W10-HUM-COACH-SAFETY-MODE",
    disposition: "CARVED_OUT",
    owner: "W10-HUM-COACH-SAFETY-MODE",
    reason: "Recorded defaults only (D-W10-10, D-W10-14); human sign-off remains open.",
    requirements: [],
  },
  {
    id: "w10-ext-deferred-gates",
    title: "External gates (live model eval, hosted CI, deployed AI path + image build, service identity, retrieval scale, Playwright CJ-AI-TUTOR, cutover)",
    roadmap: "§6 DEFERRED_EXTERNAL_GATES: W10-EXT-LIVE-MODEL-EVAL, HOSTED-CI, DEPLOYED-AI-PATH, SERVICE-IDENTITY, RETRIEVAL-SCALE, CJ-AI-TUTOR, CUTOVER",
    disposition: "EXTERNAL",
    owner: "W10-EXT-DEPLOYED-AI-PATH",
    reason: "Wave 10 qualifies locally with fake providers and synthetic credentials only; external gates remain deferred.",
    requirements: [],
  },
];

/** Item ids that may never be PASS (every default item whose disposition is not PASS). */
export const NEVER_PASS_ITEM_IDS: ReadonlySet<string> = new Set(W10_GATE_ITEMS.filter((i) => i.disposition !== "PASS").map((i) => i.id));
/** Every default item id must be present in an evaluated item list. */
export const REQUIRED_ITEM_IDS: readonly string[] = W10_GATE_ITEMS.map((i) => i.id);
export const NEVER_PASS_OWNER = /^W10-(OWN|HUM|EXT)-/;

// ---------------------------------------------------------------------------------------------------------------------
// Docs / closure wording check (§5 W10-O deliverables; §M24 / §M42 / §M44)
// ---------------------------------------------------------------------------------------------------------------------

export function markdownSection(text: string, heading: RegExp): string[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => heading.test(l));
  if (start < 0) return [];
  const level = /^(#+)/.exec(lines[start]!)![1]!.length;
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const m = /^(#+)\s/.exec(lines[i]!);
    if (m && m[1]!.length <= level) break;
    out.push(lines[i]!);
  }
  return out;
}

export function withoutCodeFences(lines: readonly string[]): string[] {
  let inFence = false;
  return lines.map((line) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return "";
    }
    return inFence ? "" : line;
  });
}

const CLAUSE_CUT = /[;|,()[\]—–:]|\.\s/g;
const NEGATION = /\b(?:no|not|never|nothing|none|neither|nor|without|cannot)\b|n't\b|\bnon-$|\bun$/i;
const DEFER_REF = String.raw`(?:the\s+|an?\s+)?(?:production\s+)?(?:cut-?over\b|W10-EXT-[A-Z0-9-]+|EXTERNAL\b|NEEDS_HUMAN\b|external\s+gate\b|Wave\s+13\b)`;
const DEFERRED_PHRASE = new RegExp(String.raw`\b(?:after|once|when|until|upon|before|prior\s+to|at|in|by|via|through|under|following|pending|awaiting|deferred\s+to)\s+${DEFER_REF}|\b(?:post|pre)-cut-?over\b|→|->`, "i");
const CONDITION_BEFORE =
  /\b(?:if|unless|whether|when|once|awaiting|pending|requires?|required|needs?|must|should|shall|will|would|could|can|may|might|to\s+be|expected|intended|proposed|planned|later|future|deferred|TBD|EXTERNAL|NEEDS_HUMAN|stays?\s+blocked)\b/i;
const CONDITION_AFTER = /^\W*(?:if|unless|work\b|gate\b)/i;
const REQUIREMENT_ROW_LABEL =
  /^[*_`\s]*(?:exit\s+gate|exit\s+criteria|gate|goal|target(?:\s+state)?|criteria|requirement|requires|plan|next(?:\s+step)?|deferred|rollback|requiredEvidence|requiredInfrastructure|estimatedExecutionSteps)[*_`\s:]*$/i;
const DEFERRAL_CELL = /^\**`?(?:EXTERNAL|CARVED_OUT|NEEDS_HUMAN|DEFERRED|TBD|OPEN|PENDING|NOT_BUILT|BLOCKED)`?\**$/;
const DONE_CELL = /^[*_`\s]*(?:PASS|DONE|DONE_LOCAL|CERTIFIED|EXTERNAL_CERTIFIED|COMPLETED?|CLOSED|RETIRED|MOVED|LEGACY_RETIRED|TARGET_AUTHORITY|YES|✓|✅)\b/i;

function lastCut(text: string): number {
  let at = -1;
  for (const m of text.matchAll(CLAUSE_CUT)) at = (m.index ?? 0) + m[0].length;
  return at;
}

function firstCut(text: string): number {
  CLAUSE_CUT.lastIndex = 0;
  const m = CLAUSE_CUT.exec(text);
  CLAUSE_CUT.lastIndex = 0;
  return m ? m.index : -1;
}

function tableCells(line: string): string[] | null {
  const t = line.trim();
  if (!t.startsWith("|")) return null;
  return t
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function exemptRow(line: string): boolean {
  const cells = tableCells(line);
  if (!cells || cells.length === 0) return false;
  if (cells.every((c) => /^:?-{3,}:?$/.test(c))) return true;
  if (REQUIREMENT_ROW_LABEL.test(cells[0]!)) return true;
  return cells.some((c) => DEFERRAL_CELL.test(c)) && !cells.some((c) => DONE_CELL.test(c));
}

export function lineClaims(line: string, words: RegExp, following = ""): boolean {
  if (exemptRow(line)) return false;
  for (const match of line.matchAll(words)) {
    const index = match.index ?? 0;
    const word = match[0];
    const prefix = line.slice(0, index);
    const clause = prefix.slice(lastCut(prefix) + 1);
    if (NEGATION.test(clause) || CONDITION_BEFORE.test(clause) || DEFERRED_PHRASE.test(clause)) continue;
    let rest = line.slice(index + word.length);
    const cut = firstCut(rest);
    rest = cut >= 0 ? rest.slice(0, cut) : `${rest} ${following}`;
    if (CONDITION_AFTER.test(rest) || DEFERRED_PHRASE.test(rest)) continue;
    return true;
  }
  return false;
}

const EXTERNAL_CERT_CLAIM = /\bEXTERNAL_CERTIFIED(?:\(10\))?\b|\bexternally\s+certified\b/gi;
const AUTHORITY_CLAIM = /\b(?:TARGET_AUTHORITY|authority\s+(?:has\s+)?(?:moved|transferred|switched|passed)|production\s+cut-?over\s+(?:done|complete|completed|closed))\b/gi;
const RETIRE_SUBJECT = /Core\s+orchestration|\/v1\/chat|ai-context|src\/db\/schema\/ai-coach|legacy\s+AI/i;
const RETIRE_CLAIM = /\b(?:retired|decommissioned|shut\s+down|removed|deleted|LEGACY_RETIRED)\b/gi;
const HUM_SUBJECT = /W10-HUM-(?:TOOL-CONFIRMATION-POLICY|EVAL-THRESHOLDS|PROVIDER-TOOL-CALLING|COACH-SAFETY-MODE)/i;
const HUM_CLAIM = /\b(?:decided|closed|validated|signed[ -]off|approved|finali[sz]ed|ratified|settled|resolved|done|completed?)\b/gi;
const HUM_DONE = /W10-HUM-(?:TOOL-CONFIRMATION-POLICY|EVAL-THRESHOLDS|PROVIDER-TOOL-CALLING|COACH-SAFETY-MODE)\W{0,6}(?:done|closed|resolved|completed?|signed|obtained|granted|approved|decided|passed|PASS)\b/i;
const EXT_SUBJECT = /W10-EXT-(?:LIVE-MODEL-EVAL|HOSTED-CI|DEPLOYED-AI-PATH|SERVICE-IDENTITY|RETRIEVAL-SCALE|CJ-AI-TUTOR|CUTOVER)/i;
const EXT_DONE = /W10-EXT-[A-Z0-9-]+\W{0,6}(?:PASS|CERTIFIED|EXTERNAL_CERTIFIED|CLOSED|DONE|completed?)\b/i;
const M44_AI_CHECKED = /^\s*-\s+\[x\]\s+AI\b/i;

function scanLines(label: string, rawLines: readonly string[], findings: string[]): void {
  const lines = withoutCodeFences(rawLines);
  lines.forEach((line, i) => {
    const next = lines[i + 1] ?? "";
    if (lineClaims(line, EXTERNAL_CERT_CLAIM, next)) {
      findings.push(`${label} line ${i + 1}: claims EXTERNAL_CERTIFIED: ${line.trim().slice(0, 200)}`);
    }
    if (lineClaims(line, AUTHORITY_CLAIM, next)) {
      findings.push(`${label} line ${i + 1}: claims TARGET_AUTHORITY / production cutover: ${line.trim().slice(0, 200)}`);
    }
    if (RETIRE_SUBJECT.test(line) && lineClaims(line, RETIRE_CLAIM, next)) {
      findings.push(`${label} line ${i + 1}: claims legacy AI paths retired in Wave 10: ${line.trim().slice(0, 200)}`);
    }
    if (HUM_SUBJECT.test(line) && (HUM_DONE.test(line) || lineClaims(line.replace(/W10-HUM-[A-Z-]+/g, "W10HUM"), HUM_CLAIM, next))) {
      findings.push(`${label} line ${i + 1}: marks a W10-HUM-* item decided: ${line.trim().slice(0, 200)}`);
    }
    if (EXT_SUBJECT.test(line) && EXT_DONE.test(line)) {
      findings.push(`${label} line ${i + 1}: marks a W10-EXT-* gate closed/passed: ${line.trim().slice(0, 200)}`);
    }
    if (M44_AI_CHECKED.test(line)) {
      findings.push(`${label} line ${i + 1}: checks [x] on §M44 AI item before cutover: ${line.trim().slice(0, 200)}`);
    }
  });
}

export function roadmapAiLines(roadmapText: string): { m24: string[]; m42: string[]; m44: string[] } {
  const aiSubject = /\bAI\b|ai-api|ai-platform/i;
  const keepAi = (lines: string[]) => lines.map((l) => (aiSubject.test(l) ? l : ""));
  return {
    m24: markdownSection(roadmapText, /^## M24\b/),
    m42: keepAi(markdownSection(roadmapText, /^## M42\b/)),
    m44: keepAi(markdownSection(roadmapText, /^## M44\b/)),
  };
}

export const CLOSURE_DEV_READY = /DEV_READY\(10\)|Wave 10 status:\s*`?DEV_READY`?/i;
export const CLOSURE_NON_AUTHORITATIVE = /non-authoritative|not authoritative/i;
export const CLOSURE_FAKE_PROVIDERS = /fake\s+provider/i;
export const CLOSURE_LOCAL_SERVICES = /local\s+service|local\s+only|hermetic|local\s+qualification/i;

export interface DocsCheckResult {
  mode: "full" | "final";
  checked: string[];
  findings: string[];
}

/**
 * The §M24 / §M42 / §M44 / closure wording check. `final` (the `--docs-only` run after W10-O) additionally requires
 * `WAVE10_CLOSURE.md` to exist with a DEV_READY(10) line, a non-authoritative statement, and a fake-providers /
 * local-services statement, and with no unfilled `<<EV:...>>` placeholder.
 */
export function checkDocs(roadmapText: string | null, closureText: string | null, mode: "full" | "final"): DocsCheckResult {
  const findings: string[] = [];
  const checked: string[] = [];
  if (roadmapText === null) {
    findings.push(`${ROADMAP_PATH} is missing`);
  } else {
    checked.push(ROADMAP_PATH);
    const { m24, m42, m44 } = roadmapAiLines(roadmapText);
    if (m24.length === 0) findings.push(`${ROADMAP_PATH}: no "## M24" section`);
    if (m42.length === 0) findings.push(`${ROADMAP_PATH}: no "## M42" section`);
    if (m44.length === 0) findings.push(`${ROADMAP_PATH}: no "## M44" section`);
    scanLines("§M24", m24, findings);
    scanLines("§M42", m42, findings);
    scanLines("§M44", m44, findings);
  }
  if (closureText === null) {
    if (mode === "final") findings.push(`${CLOSURE_PATH} is missing`);
  } else {
    checked.push(CLOSURE_PATH);
    const lines = closureText.split(/\r?\n/);
    scanLines("WAVE10_CLOSURE.md", lines, findings);
    if (mode === "final") {
      if (!lines.some((l) => CLOSURE_DEV_READY.test(l))) findings.push(`${CLOSURE_PATH}: no DEV_READY(10) line`);
      if (!lines.some((l) => CLOSURE_NON_AUTHORITATIVE.test(l))) findings.push(`${CLOSURE_PATH}: no statement that DEV_READY(10) is non-authoritative`);
      if (!lines.some((l) => CLOSURE_FAKE_PROVIDERS.test(l))) findings.push(`${CLOSURE_PATH}: no statement that proofs use fake providers`);
      if (!lines.some((l) => CLOSURE_LOCAL_SERVICES.test(l))) findings.push(`${CLOSURE_PATH}: no statement that proofs run against local services`);
      if (lines.some((l) => l.includes("<<EV:"))) findings.push(`${CLOSURE_PATH}: contains unfilled <<EV:...>> placeholder`);
      const statusMatch = /Wave 10 status:\s*`?DEV_READY`?\s*—\s*([A-Z]+)/.exec(closureText);
      if (statusMatch?.[1] === "PASS") {
        const blocking = lines.filter((l) => l.startsWith("| ") && /^\s*\**\s*(NOT MET|PENDING_REVIEW)\b/.test(l.split("|")[2] ?? ""));
        if (blocking.length > 0) findings.push(`${CLOSURE_PATH}: claims PASS while listing NOT MET / PENDING_REVIEW row(s)`);
      }
    }
  }
  return { mode, checked, findings };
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
  /** True when the file is a W10 file (its targeted / live-PG run is the binding one). */
  w10File: boolean;
}

export interface SliceSummary {
  producerSlice: string;
  files: number;
  tests: number;
}

export interface GateItemResult {
  id: string;
  title: string;
  roadmap: string;
  status: ItemStatus;
  owner: string | null;
  reason: string;
  evidence: string[];
  findings: string[];
}

export interface GateReport {
  gate: string;
  gateVersion: number;
  verdict: "PASS" | "FAIL";
  failedItems: string[];
  indexPath: string;
  indexSha256: string | null;
  evidenceCommit: string | null;
  headCommit: string | null;
  identity: { current: boolean; reasons: string[] };
  postEvidenceDiff: string[];
  /** Global evidence findings besides item-level failures (empty on PASS). */
  findings: string[];
  toleratedSkips: ToleratedSkip[];
  slices: SliceSummary[];
  docs: DocsCheckResult;
  items: GateItemResult[];
}

export interface GateOptions {
  /** Absolute path of `evidence-index.json`; the evidence directory is its directory. */
  indexPath: string;
  git: GitPort;
  /** Roadmap / closure text (null = missing); defaults to reading from REPO_ROOT if omitted. */
  docs?: { roadmap: string | null; closure: string | null };
  /** The W10 file list the gate requires (defaults to {@link W10_VITEST_EVIDENCE}). */
  vitest?: readonly VitestEvidenceSpec[];
  /** Gate items (defaults to {@link W10_GATE_ITEMS}). */
  items?: readonly GateItemDefinition[];
}

function emptyReport(indexPath: string, reason: string, items: readonly GateItemDefinition[], docs: DocsCheckResult, indexSha256: string | null = null): GateReport {
  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict: "FAIL",
    failedItems: items.map((i) => i.id),
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit: null,
    headCommit: null,
    identity: { current: false, reasons: [reason] },
    postEvidenceDiff: [],
    findings: [],
    toleratedSkips: [],
    slices: [],
    docs,
    items: items.map((i) => ({
      id: i.id,
      title: i.title,
      roadmap: i.roadmap,
      status: "FAIL",
      owner: i.owner ?? null,
      reason: `evidence not current: ${reason}`,
      evidence: requirementPaths(i.requirements),
      findings: [],
    })),
  };
}

function requirementPaths(reqs: readonly Requirement[]): string[] {
  return [...new Set(reqs.map((r) => (r.kind === "vitest" ? vitestReportPath(r.name) : `commands/${r.name}.log`)))];
}

function commandRecords(index: Json): Map<string, Json> {
  const out = new Map<string, Json>();
  for (const raw of Array.isArray(index.commands) ? (index.commands as unknown[]) : []) {
    if (isObject(raw) && typeof raw.name === "string") out.set(raw.name, raw);
  }
  return out;
}

/** The W10 file list in the index equals the required one (name, file, slice, lane flags), in any order. */
function checkW10FileList(index: Json, specs: readonly VitestEvidenceSpec[]): string[] {
  if (!Array.isArray(index.w10Files)) return ["the index has no w10Files list"];
  const key = (r: unknown): string => (isObject(r) ? JSON.stringify([r.name, r.file, r.producerSlice, r.livePg === true]) : "?");
  const listed = (index.w10Files as unknown[]).map(key);
  const required = w10FileRecords(specs).map(key);
  const findings: string[] = [];
  if (new Set(listed).size !== listed.length) findings.push("w10Files lists a file twice");
  for (const r of required) if (!listed.includes(r)) findings.push(`w10Files lacks ${r}`);
  for (const l of listed) if (!required.includes(l)) findings.push(`w10Files lists an unexpected entry ${l}`);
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

/** A W10 targeted / live-PG file: its own run passed, ran tests, skipped none, and the report names exactly that file. */
function checkW10File(spec: VitestEvidenceSpec, commands: Map<string, Json>, loaded: Loaded): { findings: string[]; tests: number } {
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
  if ((counts.skipped ?? 0) > 0 || run.files.some((f) => f.skipped > 0)) {
    findings.push(`${rel}: skipped = ${Math.max(counts.skipped ?? 0, run.files.reduce((n, f) => n + f.skipped, 0))} in W10 file ${spec.file}`);
  }
  if ((counts.failures ?? 0) > 0 || !run.success) findings.push(`${rel}: failures = ${counts.failures} in W10 file ${spec.file}`);
  if (run.numTotalTests === 0) findings.push(`${rel}: zero tests ran for W10 file ${spec.file}`);
  if (run.files.length !== 1 || !reportNamesFile(run.files[0]!.file, spec.file)) findings.push(`${rel}: the report does not cover exactly ${spec.file}`);
  if (spec.livePg) {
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
    .map((f) => ({ file: f.file, skipped: f.skipped, w10File: specs.some((s) => reportNamesFile(f.file, s.file)) }))
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { findings, tolerated };
}

function checkRequirement(
  req: Requirement,
  commands: Map<string, Json>,
  loaded: Loaded,
  specByName: ReadonlyMap<string, VitestEvidenceSpec>,
): string[] {
  if (req.kind === "command") return checkCommand(req.name, commands, loaded);
  const spec = specByName.get(req.name);
  if (!spec) return [`${vitestReportPath(req.name)}: "${req.name}" is not a cited W10 vitest evidence entry`];
  return checkW10File(spec, commands, loaded).findings;
}

function evaluateItems(
  items: readonly GateItemDefinition[],
  current: boolean,
  staleReasons: string[],
  commands: Map<string, Json>,
  loaded: Loaded,
  specs: readonly VitestEvidenceSpec[],
): GateItemResult[] {
  const specByName = new Map(specs.map((s) => [s.name, s]));
  const results: GateItemResult[] = items.map((def) => {
    const evidence = requirementPaths(def.requirements);
    // When a custom `specs` subset is not passed, every requirement must resolve; if a custom `specs` subset is passed in tests,
    // only check requirements whose vitest spec is in `specs` (or all requirements when using full W10_VITEST_EVIDENCE).
    const findings = def.requirements.flatMap((req) => checkRequirement(req, commands, loaded, specByName));
    if (def.disposition !== "PASS" && (def.reason === undefined || def.reason.trim() === "")) findings.push(`${def.disposition} needs a reason`);
    if (def.disposition !== "PASS" && (def.owner === undefined || def.owner.trim() === "")) findings.push(`${def.disposition} needs an owner`);
    if ((def.disposition === "PASS" || def.disposition === "DONE_LOCAL") && def.requirements.length === 0) findings.push("the item names no evidence");
    let status: ItemStatus;
    let reason: string;
    if (!current && def.requirements.length > 0) {
      status = "FAIL";
      reason = `evidence not current: ${staleReasons.join("; ")}`;
    } else if (findings.length > 0) {
      status = "FAIL";
      reason = `${def.title}: ${findings.join("; ")}`;
    } else {
      status = def.disposition;
      reason = def.disposition === "PASS" ? "every named requirement is indexed, sha256-verified and met" : def.reason!;
    }
    if (status === "PASS" && (NEVER_PASS_ITEM_IDS.has(def.id) || (def.owner !== undefined && NEVER_PASS_OWNER.test(def.owner)))) {
      status = "FAIL";
      reason = `${def.id} is never PASS (owner ${def.owner ?? "-"})`;
      findings.push(reason);
    }
    return { id: def.id, title: def.title, roadmap: def.roadmap, status, owner: def.owner ?? null, reason, evidence, findings };
  });
  const ids = new Set(items.map((i) => i.id));
  if (ids.size !== items.length) {
    results.push({ id: "item-list", title: "Gate item list", roadmap: "-", status: "FAIL", owner: null, reason: "duplicate gate item ids", evidence: [], findings: ["duplicate gate item ids"] });
  }
  if (specs === W10_VITEST_EVIDENCE) {
    for (const required of REQUIRED_ITEM_IDS) {
      if (!ids.has(required)) results.push({ id: required, title: `Required item ${required}`, roadmap: "-", status: "FAIL", owner: null, reason: `required gate item ${required} is missing`, evidence: [], findings: [`required gate item ${required} is missing`] });
    }
  }
  return results;
}

function readOrNull(abs: string): string | null {
  return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
}

export function evaluateAiBoundaryGate(options: GateOptions): GateReport {
  const specs = options.vitest ?? W10_VITEST_EVIDENCE;
  const items = options.items ?? W10_GATE_ITEMS;
  const { indexPath, git } = options;
  const docsInput = options.docs ?? {
    roadmap: readOrNull(path.join(REPO_ROOT, ROADMAP_PATH)),
    closure: readOrNull(path.join(REPO_ROOT, CLOSURE_PATH)),
  };
  const docs = checkDocs(docsInput.roadmap, docsInput.closure, "full");

  if (!fs.existsSync(indexPath)) return emptyReport(indexPath, `${INDEX_FILE_NAME} is missing (${toPosix(indexPath)})`, items, docs);
  const indexBytes = fs.readFileSync(indexPath);
  const indexSha256 = sha256Hex(indexBytes);
  let index: Json;
  try {
    const parsed = JSON.parse(indexBytes.toString("utf8")) as unknown;
    if (!isObject(parsed)) throw new Error("not an object");
    index = parsed;
  } catch {
    return emptyReport(indexPath, `${INDEX_FILE_NAME} is not a JSON object`, items, docs, indexSha256);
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

  // --- global evidence findings ---
  const findings: string[] = [];
  const commands = commandRecords(index);
  if (commands.size === 0) findings.push("the evidence command list is missing");
  for (const c of commands.values()) {
    if (c.exitCode !== 0) findings.push(`evidence command ${String(c.name)} exited ${String(c.exitCode)}`);
    const log = typeof c.log === "string" ? c.log : null;
    const logEntry = log ? loaded.get(log) : undefined;
    if (!logEntry || logEntry.entry.kind !== "log") findings.push(`evidence command ${String(c.name)} has no kind "log" entry`);
  }
  findings.push(...checkW10FileList(index, specs));
  for (const name of [BOUNDARIES_COMMAND, CONTRACTS_COMMAND, CURRICULUM_COMMAND]) findings.push(...checkCommand(name, commands, loaded));
  const full = checkFullRun(commands, loaded, specs);
  findings.push(...full.findings);

  const perSlice = new Map<string, SliceSummary>();
  for (const spec of specs) {
    const res = checkW10File(spec, commands, loaded);
    findings.push(...res.findings);
    const s = perSlice.get(spec.producerSlice) ?? { producerSlice: spec.producerSlice, files: 0, tests: 0 };
    s.files += 1;
    s.tests += res.tests;
    perSlice.set(spec.producerSlice, s);
  }
  const uniqueFindings = [...new Set(findings)];

  // --- §5 gate items ---
  const evaluatedItems = evaluateItems(items, current, reasons, commands, loaded, specs);
  const failedItems = evaluatedItems.filter((i) => i.status === "FAIL").map((i) => i.id);
  const verdict = current && uniqueFindings.length === 0 && failedItems.length === 0 && docs.findings.length === 0 ? "PASS" : "FAIL";

  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict,
    failedItems,
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit,
    headCommit,
    identity: { current, reasons },
    postEvidenceDiff,
    findings: uniqueFindings,
    toleratedSkips: full.tolerated,
    slices: [...perSlice.values()],
    docs,
    items: evaluatedItems,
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
      process.stderr.write(`ai-boundary-gate: ${flag} needs a value\n`);
      return 2;
    }
  }
  const roadmap = readOrNull(path.join(REPO_ROOT, ROADMAP_PATH));
  const closure = readOrNull(path.join(REPO_ROOT, CLOSURE_PATH));
  let json: string;
  let pass: boolean;
  if (argv.includes("--docs-only")) {
    const docs = checkDocs(roadmap, closure, "final");
    pass = docs.findings.length === 0;
    json = `${JSON.stringify({ gate: GATE_ID, gateVersion: GATE_VERSION, mode: "docs-only", verdict: pass ? "PASS" : "FAIL", docs }, null, 2)}\n`;
  } else {
    const indexPath = path.resolve(REPO_ROOT, arg(argv, "--index") ?? `${EVIDENCE_DIR_REL}/${INDEX_FILE_NAME}`);
    const report = evaluateAiBoundaryGate({ indexPath, git: realGit(REPO_ROOT), docs: { roadmap, closure } });
    pass = report.verdict === "PASS";
    json = `${JSON.stringify(report, null, 2)}\n`;
  }
  const out = arg(argv, "--out");
  if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
  process.stdout.write(json);
  return pass ? 0 : 1;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w10/ai-boundary-gate.ts")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`ai-boundary-gate: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
