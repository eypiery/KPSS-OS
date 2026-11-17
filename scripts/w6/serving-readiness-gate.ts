/**
 * W6-G (WAVE6_EXECUTION_BRIEF §4 "W6-G"; MIGRATION_ROADMAP §M16) — the Wave 6 serving-readiness gate aggregator.
 *
 * Reads ONLY `evidence-index.json` (written by `scripts/w6/collect-evidence.ts`, the single T16 evidence run) and the
 * files it lists — every listed file's sha256 is re-verified, a file that is not in the index is never read — and emits
 * one gate JSON that marks each §M16 item PASS / FAIL / NOT_REQUIRED_IN_W6 with a reason and its evidence paths:
 *
 *   the six §M16 readiness items, plus explicit items for roadmap step 1, step 3 and the Rollback row; step 2 is the
 *   "delivery-ready materialization" readiness item and step 4 the "keeps serving during an outage" one. Step 5 (the
 *   gate itself) may be declared only when the verdict is PASS (steps 1-4 pass, the Assessment secure-artifact path is
 *   settled and publication output parity is validated).
 *
 * Evidence identity ("stale"): the evidence is current iff
 *  (1) the index's `porcelainAtStart` and `porcelainAtEnd` list nothing outside `docs/**` (and every evidence command
 *      exited 0);
 *  (2) every indexed file's sha256 matches;
 *  (3) the post-evidence diff (`git diff --name-only <evidenceCommit> HEAD`, plus uncommitted and untracked working-tree
 *      changes) lists only `docs/**`, `*.md` and the three W6-O registry files, each of which is accepted only when its
 *      AST-masked print is byte-identical at `evidenceCommit` and at HEAD / in the working tree:
 *        - `scripts/check-core-runtime-boundaries.ts`: the values of `currentAuthority` and `notes` in the
 *          `knowledge-engine`, `question-bank` and `content-delivery` `migrationGovernance` entries replaced by `""`;
 *        - `src/test/architecture-boundaries.test.ts`: the closure-coupling `it(...)` call replaced by an empty
 *          statement — the unique `it(...)` that is a direct statement of the callback of
 *          `describe("M8 migration governance state machine", …)` and whose title matches
 *          `^keeps the Wave .* governance notes truthful`; zero / several matches or a changed M8 describe title → stale;
 *        - `src/lib/migration/contexts.ts`: printed with `removeComments: true`.
 *  Anything else → stale → every item FAILs. Commit identity always comes from the index, never from an evidence file.
 *
 * Usage:
 *   npx tsx scripts/w6/serving-readiness-gate.ts [--index <evidence-index.json>] [--out <gate.json>]
 * Exit: 0 = PASS, 1 = FAIL, 2 = usage error. The gate JSON always goes to stdout (and to `--out` when given).
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  DELIVERY_PARITY_PATH,
  EVIDENCE_DIR_REL,
  INDEX_FILE_NAME,
  REPO_ROOT,
  VITEST_EVIDENCE,
  countsFor,
  isDocsPath,
  parseJUnitXml,
  parseVitestReport,
  porcelainOutsideDocs,
  sha256Hex,
  springXmlPath,
  toPosix,
  vitestLogPath,
  vitestReportPath,
  type EvidenceEntry,
  type EvidenceKind,
  type SpringModule,
  type SpringReport,
  type VitestEvidenceSpec,
} from "./collect-evidence";

export const GATE_ID = "w6-serving-readiness";
export const GATE_VERSION = 1;

// ---------------------------------------------------------------------------------------------------------------------
// AST masks for the three W6-O registry files
// ---------------------------------------------------------------------------------------------------------------------

export const BOUNDARY_SCRIPT_PATH = "scripts/check-core-runtime-boundaries.ts";
export const ARCHITECTURE_TEST_PATH = "src/test/architecture-boundaries.test.ts";
export const CONTEXTS_PATH = "src/lib/migration/contexts.ts";
export const MASKED_GOVERNANCE_ENTRIES = ["knowledge-engine", "question-bank", "content-delivery"] as const;
export const MASKED_GOVERNANCE_FIELDS = ["currentAuthority", "notes"] as const;
export const M8_DESCRIBE_TITLE = "M8 migration governance state machine";
export const CLOSURE_COUPLING_LOCATOR = /^keeps the Wave .* governance notes truthful/;

export type MaskResult = { ok: true; printed: string } | { ok: false; reason: string };

function parseSource(fileName: string, text: string): ts.SourceFile {
  return ts.createSourceFile(fileName, text.replace(/\r\n/g, "\n"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function printWithReplacements(source: ts.SourceFile, replacements: Map<ts.Node, ts.Node>, removeComments: boolean): string {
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
  while (ts.isAsExpression(current) || ts.isSatisfiesExpression(current) || ts.isParenthesizedExpression(current) || ts.isTypeAssertionExpression(current)) {
    current = current.expression;
  }
  return current;
}

function propertyNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

function stringLiteralText(node: ts.Node | undefined): string | null {
  return node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null;
}

/** `scripts/check-core-runtime-boundaries.ts` with the W6-O-owned governance values blanked. */
export function maskBoundaryScript(text: string): MaskResult {
  const source = parseSource(BOUNDARY_SCRIPT_PATH, text);
  const declarations: ts.VariableDeclaration[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.name.text === "migrationGovernance") declarations.push(decl);
    }
  }
  if (declarations.length !== 1) return { ok: false, reason: `expected exactly one top-level migrationGovernance declaration, found ${declarations.length}` };
  const init = declarations[0]!.initializer ? unwrapExpression(declarations[0]!.initializer) : undefined;
  if (!init || !ts.isObjectLiteralExpression(init)) return { ok: false, reason: "migrationGovernance is not initialised with an object literal" };
  const replacements = new Map<ts.Node, ts.Node>();
  for (const key of MASKED_GOVERNANCE_ENTRIES) {
    const entries = init.properties.filter((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && propertyNameText(p.name) === key);
    const sameName = init.properties.filter((p) => p.name !== undefined && propertyNameText(p.name) === key);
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
  return { ok: true, printed: printWithReplacements(source, replacements, false) };
}

/** `src/test/architecture-boundaries.test.ts` with the closure-coupling `it(...)` call replaced by an empty statement. */
export function maskArchitectureBoundariesTest(text: string): MaskResult {
  const source = parseSource(ARCHITECTURE_TEST_PATH, text);
  const describes: ts.CallExpression[] = [];
  const findDescribes = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "describe" && stringLiteralText(node.arguments[0]) === M8_DESCRIBE_TITLE) {
      describes.push(node);
    }
    ts.forEachChild(node, findDescribes);
  };
  findDescribes(source);
  if (describes.length !== 1) return { ok: false, reason: `expected exactly one describe("${M8_DESCRIBE_TITLE}"), found ${describes.length}` };
  const callback = describes[0]!.arguments[1];
  if (!callback || !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) || !ts.isBlock(callback.body)) {
    return { ok: false, reason: `the "${M8_DESCRIBE_TITLE}" describe has no block-bodied callback` };
  }
  const matches = callback.body.statements.filter((statement) => {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) return false;
    const call = statement.expression;
    if (!ts.isIdentifier(call.expression) || call.expression.text !== "it") return false;
    const title = stringLiteralText(call.arguments[0]);
    return title !== null && CLOSURE_COUPLING_LOCATOR.test(title);
  });
  if (matches.length !== 1) return { ok: false, reason: `expected exactly one closure-coupling it(...) matching ${String(CLOSURE_COUPLING_LOCATOR)} in the M8 describe, found ${matches.length}` };
  return { ok: true, printed: printWithReplacements(source, new Map([[matches[0]!, ts.factory.createEmptyStatement()]]), false) };
}

/** `src/lib/migration/contexts.ts` printed without comments. */
export function maskContexts(text: string): MaskResult {
  return { ok: true, printed: printWithReplacements(parseSource(CONTEXTS_PATH, text), new Map(), true) };
}

export const REGISTRY_MASKS: Readonly<Record<string, (text: string) => MaskResult>> = {
  [BOUNDARY_SCRIPT_PATH]: maskBoundaryScript,
  [ARCHITECTURE_TEST_PATH]: maskArchitectureBoundariesTest,
  [CONTEXTS_PATH]: maskContexts,
};

// ---------------------------------------------------------------------------------------------------------------------
// Git port
// ---------------------------------------------------------------------------------------------------------------------

export interface GitPort {
  /** `git rev-parse HEAD`, or null. */
  head(): string | null;
  /** True iff `rev` names a commit in this repository. */
  commitExists(rev: string): boolean;
  /** `git diff --no-renames --name-only from to` (`to = null`: against the working tree); null on error. */
  diffNames(from: string, to: string | null): string[] | null;
  /** Untracked, not ignored files. */
  untracked(): string[];
  /** File content at a revision, or null when it does not exist there. */
  show(rev: string, file: string): string | null;
  /** Working-tree content, or null when the file does not exist. */
  readWorktree(file: string): string | null;
}

export function realGit(repoRoot: string): GitPort {
  const git = (args: string[]): string => execFileSync("git", ["-c", "core.quotepath=off", ...args], { cwd: repoRoot, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const z = (out: string): string[] => out.split("\0").filter((p) => p !== "");
  return {
    head: () => {
      try {
        return git(["rev-parse", "HEAD"]).trim();
      } catch {
        return null;
      }
    },
    commitExists: (rev) => {
      try {
        git(["cat-file", "-e", `${rev}^{commit}`]);
        return true;
      } catch {
        return false;
      }
    },
    diffNames: (from, to) => {
      try {
        // --no-renames: a rename must list BOTH paths, or a code file moved into docs/** (or renamed to *.md) would
        // drop out of the diff and stale evidence would still count as current.
        return z(git(to === null ? ["diff", "--no-renames", "--name-only", "-z", from] : ["diff", "--no-renames", "--name-only", "-z", from, to]));
      } catch {
        return null;
      }
    },
    untracked: () => z(git(["ls-files", "--others", "--exclude-standard", "-z"])),
    show: (rev, file) => {
      try {
        return git(["show", `${rev}:${file}`]);
      } catch {
        return null;
      }
    },
    readWorktree: (file) => {
      const abs = path.join(repoRoot, file);
      return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
    },
  };
}

export interface IdentityResult {
  current: boolean;
  reasons: string[];
  headCommit: string | null;
  postEvidenceDiff: string[];
}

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
      reasons.push(`post-evidence change outside docs/**, *.md and the W6-O registry rows: ${file}`);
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
      else if (current.printed !== base.printed) reasons.push(`${file} changed outside the W6-O-owned rows (${label} vs evidenceCommit)`);
    }
  }
  return { reasons, diff, head };
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate items
// ---------------------------------------------------------------------------------------------------------------------

export type Requirement =
  | { kind: "vitest"; name: string; caseTitle?: { label: string; test: RegExp } }
  | { kind: "junit-class"; module: SpringModule; report: SpringReport; fqcn: string }
  | { kind: "junit-case"; module: SpringModule; report: SpringReport; fqcn: string; method: string }
  /** `mustShow`: text the console (verbose) reporter prints for the cited file; its absence means the log never captured test output, so the `forbidden` scan would be vacuous. */
  | { kind: "log-clean"; name: string; forbidden: string; mustShow: string }
  | { kind: "delivery-parity-clean" };

export interface GateItemDefinition {
  id: string;
  title: string;
  /** Which §M16 row(s) the item stands for. */
  roadmap: string;
  requirements: readonly Requirement[];
  /** When set, a fully evidenced item is NOT_REQUIRED_IN_W6 (never PASS); the reason must be non-empty. */
  notRequiredReason?: string;
}

const KE_MODULE: SpringModule = "platform-knowledge-engine";
const QB_MODULE: SpringModule = "platform-question-bank";
const APP_MODULE: SpringModule = "platform-app";
const OUTAGE_IT = "dev.kpssos.platform.app.it.WaveSixAuthoringOutageIT";
const QB_PARITY_IT = "dev.kpssos.platform.questionbank.publication.QuestionBankPublicationParityIT";
export const W5I_SKIPPED_MARKER = "[w5-ke-shadow-e2e] SKIPPED";
const W5I_FILE = (() => {
  const spec = VITEST_EVIDENCE.find((s) => s.name === "w5-ke-shadow-e2e");
  if (!spec) throw new Error("W6-G: w5-ke-shadow-e2e is not in VITEST_EVIDENCE");
  return spec.file;
})();
export const W5I_PARITY_TEST_SUFFIX = "the operator parity report over the full corpus is CLEAN";

export const W6_GATE_ITEMS: readonly GateItemDefinition[] = [
  {
    id: "immutable-published-version-contract",
    title: "An immutable published-version contract exists",
    roadmap: "§M16 readiness: immutable published-version contract",
    requirements: [
      { kind: "vitest", name: "content-delivery-contracts" },
      { kind: "vitest", name: "publication-read-contracts" },
      { kind: "junit-class", module: KE_MODULE, report: "failsafe", fqcn: "dev.kpssos.platform.knowledgeengine.KnowledgeEnginePrivilegeIT" },
      { kind: "junit-class", module: QB_MODULE, report: "failsafe", fqcn: "dev.kpssos.platform.questionbank.QuestionBankPrivilegeIT" },
      { kind: "junit-class", module: "platform-foundation", report: "surefire", fqcn: "dev.kpssos.platform.foundation.migration.MigrationHistoryImmutabilityTest" },
    ],
  },
  {
    id: "step-1-generation-read-model",
    title: "Step 1 — content-api serves from the generation read model, no study-content data import",
    roadmap: "§M16 step 1",
    requirements: [
      { kind: "vitest", name: "no-study-content-data-import" },
      { kind: "vitest", name: "store-serving" },
      { kind: "vitest", name: "content-api-no-db-fence" },
    ],
  },
  {
    id: "delivery-ready-materialization",
    title: "Delivery-ready materialization exists (step 2)",
    roadmap: "§M16 readiness: delivery-ready materialization = step 2",
    requirements: [
      { kind: "vitest", name: "delivery-ready" },
      { kind: "vitest", name: "delivery-materializer" },
      { kind: "vitest", name: "platform-backbone-reader" },
      { kind: "vitest", name: "platform-backbone-reader.live-pg" },
      { kind: "junit-class", module: APP_MODULE, report: "failsafe", fqcn: "dev.kpssos.platform.app.it.WaveSixPipelineHarnessIT" },
    ],
  },
  {
    id: "step-3-version-keyed-serving",
    title: "Step 3 — version-keyed immutable serving + cache policy",
    roadmap: "§M16 step 3",
    requirements: [
      { kind: "vitest", name: "delivery-routes" },
      { kind: "vitest", name: "delivery-cache-headers" },
      { kind: "vitest", name: "store-serving", caseTitle: { label: "legacy-route header test", test: /header|cache-control|max-age|x-content-generation/i } },
    ],
  },
  {
    id: "serves-without-live-authoring-db",
    title: "Content Delivery serves without a live authoring DB",
    roadmap: "§M16 readiness: serves without a live authoring DB",
    requirements: [
      { kind: "vitest", name: "content-api-no-db-fence" },
      { kind: "vitest", name: "delivery-outage" },
      { kind: "junit-case", module: APP_MODULE, report: "failsafe", fqcn: OUTAGE_IT, method: "authoringOutageKeepsServing" },
    ],
  },
  {
    id: "assessment-secure-artifact-path",
    title: "The Assessment secure-artifact path exists where required",
    roadmap: "§M16 readiness: Assessment secure-artifact path where required",
    notRequiredReason:
      "D-W6-3: not required in Wave 6 (C10) — no Wave 6 surface serves assessment attempts; evidence = the Wave 5 secure plane plus W6-Q's cross-runtime grading parity and fail-closed characterization; materialization / transport stay Wave 9.",
    requirements: [
      { kind: "junit-class", module: QB_MODULE, report: "failsafe", fqcn: QB_PARITY_IT },
      { kind: "junit-class", module: QB_MODULE, report: "failsafe", fqcn: "dev.kpssos.platform.questionbank.derivation.SecureArtifactCrossRuntimeIT" },
      { kind: "junit-class", module: QB_MODULE, report: "failsafe", fqcn: "dev.kpssos.platform.questionbank.derivation.SecurePlaneOutageIT" },
    ],
  },
  {
    id: "keeps-serving-during-outage",
    title: "Already-ready learner content keeps serving during an authoring outage (step 4)",
    roadmap: "§M16 readiness: keeps serving during an authoring outage = step 4",
    requirements: [
      { kind: "vitest", name: "delivery-outage" },
      { kind: "junit-case", module: APP_MODULE, report: "failsafe", fqcn: OUTAGE_IT, method: "authoringOutageKeepsServing" },
      { kind: "junit-case", module: APP_MODULE, report: "failsafe", fqcn: OUTAGE_IT, method: "authoringStallKeepsServing" },
    ],
  },
  {
    id: "publication-output-parity",
    title: "Publication output parity has been validated",
    roadmap: "§M16 readiness: publication output parity",
    requirements: [
      { kind: "vitest", name: "w5-ke-shadow-e2e", caseTitle: { label: `"…${W5I_PARITY_TEST_SUFFIX}"`, test: new RegExp(`${W5I_PARITY_TEST_SUFFIX.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) } },
      { kind: "log-clean", name: "w5-ke-shadow-e2e", forbidden: W5I_SKIPPED_MARKER, mustShow: W5I_FILE },
      { kind: "junit-class", module: QB_MODULE, report: "failsafe", fqcn: QB_PARITY_IT },
      { kind: "vitest", name: "w6-qb-publication-parity-revision" },
      { kind: "delivery-parity-clean" },
      { kind: "vitest", name: "legacy-parity" },
      { kind: "junit-class", module: KE_MODULE, report: "surefire", fqcn: "dev.kpssos.platform.knowledgeengine.delivery.DeliveryLeakContractTest" },
      { kind: "vitest", name: "knowledge-engine-delivery" },
      { kind: "junit-class", module: KE_MODULE, report: "failsafe", fqcn: "dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryIT" },
    ],
  },
  {
    id: "rollback-previous-generation",
    title: "Rollback — repoint to the previous generation",
    roadmap: "§M16 Rollback row",
    requirements: [
      { kind: "vitest", name: "generation-rollback" },
      { kind: "vitest", name: "generation-cli" },
      { kind: "junit-case", module: APP_MODULE, report: "failsafe", fqcn: OUTAGE_IT, method: "materializerDownAndRollback" },
    ],
  },
];

export type ItemStatus = "PASS" | "FAIL" | "NOT_REQUIRED_IN_W6";

export interface GateItemResult {
  id: string;
  title: string;
  roadmap: string;
  status: ItemStatus;
  reason: string;
  evidence: string[];
  findings: string[];
}

export interface GateReport {
  gate: string;
  gateVersion: number;
  verdict: "PASS" | "FAIL";
  /** Step 5 of §M16 may be declared only on PASS (a local qualification, C13). */
  step5Declarable: boolean;
  failedItems: string[];
  indexPath: string;
  indexSha256: string | null;
  evidenceCommit: string | null;
  headCommit: string | null;
  identity: { current: boolean; reasons: string[] };
  postEvidenceDiff: string[];
  items: GateItemResult[];
}

interface LoadedEntry {
  entry: EvidenceEntry;
  /** Verified content (sha256 matched); null when missing / mismatched / unsafe. */
  text: string | null;
  problem: string | null;
}

const EVIDENCE_KINDS: readonly EvidenceKind[] = ["vitest-json", "log", "surefire-xml", "failsafe-xml", "delivery-parity", "artifact"];

function isSafeRelative(p: string): boolean {
  if (p === "" || p.includes("\\") || p.startsWith("/") || /^[A-Za-z]:/.test(p)) return false;
  return p.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

function isCount(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);
}

function vitestSpec(name: string): VitestEvidenceSpec | undefined {
  return VITEST_EVIDENCE.find((spec) => spec.name === name);
}

function requirementPath(req: Requirement): string {
  switch (req.kind) {
    case "vitest":
      return vitestReportPath(req.name);
    case "log-clean":
      return vitestLogPath(req.name);
    case "junit-class":
    case "junit-case":
      return springXmlPath(req.module, req.report, req.fqcn);
    case "delivery-parity-clean":
      return DELIVERY_PARITY_PATH;
  }
}

function matchesMethod(caseName: string, method: string): boolean {
  return caseName === method || caseName.startsWith(`${method}(`) || caseName.startsWith(`${method}[`);
}

/** Problems of one requirement against the verified evidence (empty = met). */
function checkRequirement(req: Requirement, loaded: ReadonlyMap<string, LoadedEntry>): string[] {
  const rel = requirementPath(req);
  const item = loaded.get(rel);
  if (!item) return [`${rel}: not in evidence-index.json (missing or unindexed evidence)`];
  if (item.text === null) return [`${rel}: ${item.problem ?? "unreadable"}`];
  const { entry, text } = item;
  const problems: string[] = [];
  const expectKind = (kind: EvidenceKind): boolean => {
    if (entry.kind !== kind) problems.push(`${rel}: indexed as kind "${entry.kind}", expected "${kind}"`);
    return entry.kind === kind;
  };
  const expectIndexCounts = (): void => {
    try {
      const recomputed = countsFor(entry.kind, text);
      if (recomputed.tests !== entry.tests || recomputed.skipped !== entry.skipped || recomputed.failures !== entry.failures) {
        problems.push(`${rel}: index counts (${entry.tests}/${entry.skipped}/${entry.failures}) differ from the file (${recomputed.tests}/${recomputed.skipped}/${recomputed.failures})`);
      }
    } catch (err) {
      problems.push(`${rel}: unparsable (${err instanceof Error ? err.message : String(err)})`);
    }
  };

  switch (req.kind) {
    case "vitest": {
      const spec = vitestSpec(req.name);
      if (!spec) return [`${rel}: "${req.name}" is not a cited vitest evidence entry`];
      if (!expectKind("vitest-json")) return problems;
      if (entry.exitCode !== 0) problems.push(`${rel}: its command exited ${String(entry.exitCode)}`);
      let report: ReturnType<typeof parseVitestReport>;
      try {
        report = parseVitestReport(text);
      } catch (err) {
        return [...problems, `${rel}: unparsable vitest report (${err instanceof Error ? err.message : String(err)})`];
      }
      expectIndexCounts();
      if (report.files.length === 0 || report.files.some((f) => !f.endsWith(spec.file))) problems.push(`${rel}: the report is not (only) ${spec.file}`);
      if (report.tests <= 0) problems.push(`${rel}: tests = 0`);
      if (report.numPendingTests > 0 || report.numTodoTests > 0) problems.push(`${rel}: numPendingTests = ${report.numPendingTests}, numTodoTests = ${report.numTodoTests} (skipped evidence)`);
      if (report.failures > 0) problems.push(`${rel}: failures = ${report.failures}`);
      if (!report.success) problems.push(`${rel}: success = false`);
      const notPassed = report.assertions.filter((a) => a.status !== "passed");
      if (notPassed.length > 0) problems.push(`${rel}: ${notPassed.length} test(s) not passed (${notPassed.map((a) => `${a.status}: ${a.fullName}`).slice(0, 3).join("; ")})`);
      if (req.caseTitle && !report.assertions.some((a) => a.status === "passed" && (req.caseTitle!.test.test(a.title) || req.caseTitle!.test.test(a.fullName)))) {
        problems.push(`${rel}: the ${req.caseTitle.label} is not present and passed`);
      }
      return problems;
    }
    case "log-clean": {
      if (!expectKind("log")) return problems;
      if (text.includes(req.forbidden)) problems.push(`${rel}: the captured log contains "${req.forbidden}"`);
      if (!toPosix(text).includes(req.mustShow)) problems.push(`${rel}: the captured log never shows ${req.mustShow} (no console reporter output; the "${req.forbidden}" scan would prove nothing)`);
      return problems;
    }
    case "junit-class":
    case "junit-case": {
      if (!expectKind(`${req.report}-xml`)) return problems;
      let suite: ReturnType<typeof parseJUnitXml>;
      try {
        suite = parseJUnitXml(text);
      } catch (err) {
        return [...problems, `${rel}: unparsable JUnit XML (${err instanceof Error ? err.message : String(err)})`];
      }
      expectIndexCounts();
      if (suite.suiteName !== req.fqcn) problems.push(`${rel}: the report is for "${suite.suiteName}", not ${req.fqcn}`);
      if (req.kind === "junit-class") {
        if (suite.tests <= 0) problems.push(`${rel}: tests = 0`);
        if (suite.skipped > 0) problems.push(`${rel}: skipped = ${suite.skipped} (skipped evidence)`);
        if (suite.failures > 0) problems.push(`${rel}: failures + errors = ${suite.failures}`);
        const bad = suite.cases.filter((c) => c.outcome !== "passed");
        if (bad.length > 0) problems.push(`${rel}: ${bad.length} test case(s) not passed (${bad.map((c) => `${c.outcome}: ${c.name}`).slice(0, 3).join("; ")})`);
        if (suite.cases.length === 0) problems.push(`${rel}: no test case recorded`);
      } else {
        const cases = suite.cases.filter((c) => c.classname === req.fqcn && matchesMethod(c.name, req.method));
        if (cases.length === 0) problems.push(`${rel}: test case ${req.fqcn}#${req.method} is not present`);
        else if (cases.some((c) => c.outcome !== "passed")) problems.push(`${rel}: test case ${req.fqcn}#${req.method} did not pass (${cases.map((c) => c.outcome).join(", ")})`);
      }
      return problems;
    }
    case "delivery-parity-clean": {
      if (!expectKind("delivery-parity")) return problems;
      let report: Record<string, unknown>;
      try {
        report = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return [...problems, `${rel}: not JSON`];
      }
      // W6-P's DeliveryParityReport: `status: "CLEAN" | "FINDINGS"`, `findings: [...]`, `counts.findings`
      if (report === null || typeof report !== "object" || Array.isArray(report)) return [...problems, `${rel}: not a delivery-parity report object`];
      if (report.status !== "CLEAN") problems.push(`${rel}: the delivery-parity status is ${JSON.stringify(report.status ?? null)}, not "CLEAN"`);
      if (!(Array.isArray(report.findings) && report.findings.length === 0)) problems.push(`${rel}: the delivery-parity report lists findings (or has no findings list)`);
      const counts = report.counts as Record<string, unknown> | undefined;
      if (counts && typeof counts === "object" && "findings" in counts && counts.findings !== 0) problems.push(`${rel}: counts.findings = ${JSON.stringify(counts.findings)}`);
      return problems;
    }
  }
}

function emptyReport(indexPath: string, reason: string, items: readonly GateItemDefinition[]): GateReport {
  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict: "FAIL",
    step5Declarable: false,
    failedItems: items.map((i) => i.id),
    indexPath: toPosix(indexPath),
    indexSha256: null,
    evidenceCommit: null,
    headCommit: null,
    identity: { current: false, reasons: [reason] },
    postEvidenceDiff: [],
    items: items.map((i) => ({ id: i.id, title: i.title, roadmap: i.roadmap, status: "FAIL", reason: `evidence not current: ${reason}`, evidence: i.requirements.map(requirementPath), findings: [] })),
  };
}

export interface GateOptions {
  /** Absolute path of `evidence-index.json`; the evidence directory is its directory. */
  indexPath: string;
  git: GitPort;
  items?: readonly GateItemDefinition[];
}

export function evaluateServingReadinessGate(options: GateOptions): GateReport {
  const items = options.items ?? W6_GATE_ITEMS;
  const { indexPath, git } = options;
  if (!fs.existsSync(indexPath)) return emptyReport(indexPath, `${INDEX_FILE_NAME} is missing (${toPosix(indexPath)})`, items);
  const indexBytes = fs.readFileSync(indexPath);
  const indexSha256 = sha256Hex(indexBytes);
  let index: Record<string, unknown>;
  try {
    index = JSON.parse(indexBytes.toString("utf8")) as Record<string, unknown>;
  } catch {
    return { ...emptyReport(indexPath, `${INDEX_FILE_NAME} is not JSON`, items), indexSha256 };
  }
  const evidenceDir = path.dirname(indexPath);
  const reasons: string[] = [];

  // --- index shape ---
  const evidenceCommit = typeof index?.evidenceCommit === "string" && /^[0-9a-f]{40}$/.test(index.evidenceCommit) ? index.evidenceCommit : null;
  if (!evidenceCommit) reasons.push("evidenceCommit is missing or not a full commit id");
  for (const field of ["porcelainAtStart", "porcelainAtEnd"] as const) {
    const lines = index?.[field];
    if (!Array.isArray(lines) || lines.some((l) => typeof l !== "string")) reasons.push(`${field} is missing`);
    else {
      const dirty = porcelainOutsideDocs(lines as string[]);
      if (dirty.length > 0) reasons.push(`${field} lists changes outside docs/**: ${dirty.join(" | ")}`);
    }
  }
  if (!Array.isArray(index?.commands)) reasons.push("the evidence command list is missing");
  else {
    for (const command of index.commands as Array<Record<string, unknown>>) {
      if (command?.exitCode !== 0) reasons.push(`evidence command ${String(command?.name)} exited ${String(command?.exitCode)}`);
    }
  }

  // --- entries: every listed file re-verified ---
  const loaded = new Map<string, LoadedEntry>();
  const rawEntries = Array.isArray(index?.entries) ? (index.entries as unknown[]) : null;
  if (!rawEntries) reasons.push("entries are missing");
  for (const raw of rawEntries ?? []) {
    const e = raw as Record<string, unknown>;
    const p = typeof e?.path === "string" ? e.path : "";
    const shapeOk =
      isSafeRelative(p) &&
      typeof e.sha256 === "string" &&
      /^[0-9a-f]{64}$/.test(e.sha256) &&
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
      loaded.set(p, { entry, text: null, problem: "indexed but missing on disk" });
      continue;
    }
    const bytes = fs.readFileSync(abs);
    if (sha256Hex(bytes) !== entry.sha256) {
      reasons.push(`sha256 mismatch: ${p}`);
      loaded.set(p, { entry, text: null, problem: "sha256 mismatch (evidence changed after the evidence run)" });
      continue;
    }
    loaded.set(p, { entry, text: bytes.toString("utf8"), problem: null });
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

  // --- items ---
  const results: GateItemResult[] = items.map((def) => {
    const evidence = def.requirements.map(requirementPath);
    const findings = def.requirements.flatMap((req) => checkRequirement(req, loaded));
    if (def.notRequiredReason !== undefined && def.notRequiredReason.trim() === "") findings.push("NOT_REQUIRED_IN_W6 needs a reason");
    if (def.requirements.length === 0) findings.push("the item names no evidence");
    let status: ItemStatus;
    let reason: string;
    if (!current) {
      status = "FAIL";
      reason = `evidence not current: ${reasons.join("; ")}`;
    } else if (findings.length > 0) {
      status = "FAIL";
      reason = `${def.title}: ${findings.join("; ")}`;
    } else if (def.notRequiredReason !== undefined) {
      status = "NOT_REQUIRED_IN_W6";
      reason = def.notRequiredReason;
    } else {
      status = "PASS";
      reason = `every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0)`;
    }
    return { id: def.id, title: def.title, roadmap: def.roadmap, status, reason, evidence, findings };
  });
  const failedItems = results.filter((r) => r.status === "FAIL").map((r) => r.id);
  const verdict = current && failedItems.length === 0 ? "PASS" : "FAIL";
  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict,
    step5Declarable: verdict === "PASS",
    failedItems,
    indexPath: toPosix(indexPath),
    indexSha256,
    evidenceCommit,
    headCommit,
    identity: { current, reasons },
    postEvidenceDiff,
    items: results,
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
      process.stderr.write(`serving-readiness-gate: ${flag} needs a value\n`);
      return 2;
    }
  }
  const indexPath = path.resolve(REPO_ROOT, arg(argv, "--index") ?? `${EVIDENCE_DIR_REL}/${INDEX_FILE_NAME}`);
  const report = evaluateServingReadinessGate({ indexPath, git: realGit(REPO_ROOT) });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const out = arg(argv, "--out");
  if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
  process.stdout.write(json);
  return report.verdict === "PASS" ? 0 : 1;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w6/serving-readiness-gate.ts")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`serving-readiness-gate: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
