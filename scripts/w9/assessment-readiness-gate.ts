/**
 * W9-G (WAVE9_EXECUTION_BRIEF §5 "W9-G"; MIGRATION_ROADMAP §M22, §M23, §M33 Assessment rows) — the Wave 9 Assessment
 * readiness gate (DEV_READY(9), local and non-authoritative).
 *
 * Reads ONLY `evidence-index.json` (written by `scripts/w9/collect-evidence.ts`, the single evidence run) and the files
 * it lists — every listed file's sha256 is re-verified, a file that is not in the index is never read — plus the roadmap
 * (§M22, §M23, the Assessment rows of §M30 / §M31 / §M33 / §M42), `docs/architecture/WAVE9_CLOSURE.md` and
 * `DEFERRED_EXTERNAL_GATES.md` §4G for the wording check (`--docs-only` runs that check alone). It emits one gate JSON
 * with an item per §5 table row:
 *
 *   PASS              — only for an evidence-backed precondition/invariant item whose every requirement is met;
 *   DONE_LOCAL        — proven locally only (DEV_READY(9) items 1–8, 10, 11; external gate remains); never PASS;
 *   DONE_LOCAL_SHADOW — proven locally in shadow only (DEV_READY(9) item 9 trend parity; cron re-point deferred); never PASS;
 *   CARVED_OUT        — a later-wave/owner obligation (`W9-OWN-1`, `W3-OWN-2`, `W9-HUM-*`); never PASS;
 *   EXTERNAL          — an external gate (`W9-EXT-*`); never PASS;
 *   FAIL              — anything unmet. Verdict PASS iff the evidence is current, no global evidence finding exists, no item
 *                       FAILs and the wording check is clean.
 *
 * The gate fails on (§5 W9-G): `skipped > 0`, `numPendingTests > 0` / `numTodoTests > 0`, a missing log, stale or
 * unindexed evidence, an R parity verdict != CLEAN (`NO_COMPARABLE_LEARNERS` included), `assessment` or `exam-catalog`
 * != `LEGACY_AUTHORITY` or any `TARGET_AUTHORITY`, W3-F / W5-M leak fence red, L's files changed since L's commit,
 * V021/V022 unpinned, or a doc line claiming Assessment authority, trend cron moved, `exams-api` retirement, or a
 * `W9-HUM-*` / carved-out owner decision decided.
 *
 * Evidence identity ("stale"; W7-G / W8-G rule, masks adapted to W9-O): the evidence is current iff
 *  (1) the index's `porcelainAtStart` and `porcelainAtEnd` list nothing outside `docs/**` (and every command exited 0);
 *  (2) every indexed file's sha256 matches;
 *  (3) the post-evidence diff (`git diff --name-only <evidenceCommit> HEAD`, plus uncommitted and untracked working-tree
 *      changes) lists only `docs/**`, `*.md` and W9-O's three registry files, each accepted only when its AST-masked
 *      print is byte-identical at `evidenceCommit` and at HEAD / in the working tree:
 *        - `scripts/check-core-runtime-boundaries.ts`: `currentAuthority` and `notes` of the `assessment` and
 *          `exam-catalog` `migrationGovernance` entries (only those entries) replaced by `""`;
 *        - `src/test/architecture-boundaries.test.ts`: the closure-coupling `it(...)` call replaced by an empty statement
 *          (the unique `it` directly in `describe("M8 migration governance state machine", …)` whose title matches
 *          `^keeps the Wave .* governance notes truthful`; zero / several matches or a changed describe title → stale);
 *        - `src/lib/migration/contexts.ts`: printed with `removeComments: true`.
 *
 * Usage:
 *   npx tsx scripts/w9/assessment-readiness-gate.ts [--index <evidence-index.json>] [--out <gate.json>]
 *   npx tsx scripts/w9/assessment-readiness-gate.ts --docs-only      # the wording check alone (after W9-O)
 * Exit: 0 = PASS, 1 = FAIL, 2 = usage error. The gate JSON always goes to stdout (and to `--out` when given).
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { maskArchitectureBoundariesTest, maskContexts, realGit, type GitPort, type MaskResult } from "../w6/serving-readiness-gate";
import {
  BOUNDARY_SCRIPT_PATH,
  CONTEXTS_PATH,
  EVIDENCE_DIR_REL,
  EVIDENCE_KINDS,
  GOVERNANCE_STATE_PATH,
  GOVERNANCE_STATE_SCHEMA,
  INDEX_FILE_NAME,
  L_FIXTURES_CHECK_COMMAND_NAME,
  L_FIXTURES_CHECK_LOG_PATH,
  L_FIXTURES_CHECK_OK_LINE,
  L_INTEGRITY_PATH,
  L_INTEGRITY_SCHEMA,
  PARITY_CHECKS,
  PARITY_LEARNER_STATUSES,
  PARITY_REPORT_ID,
  PARITY_RUN_ROLES,
  PARITY_VERDICTS,
  REPO_ROOT,
  V021_V022_PIN_PATH,
  V021_V022_PIN_SCHEMA,
  VITEST_EVIDENCE,
  W9L_COMMIT,
  W9L_FILES,
  W9X_REPORT_SCHEMA,
  X_REPORT_PATH,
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
  type ParityRunRole,
  type SpringModule,
  type SpringReport,
  type VitestEvidenceSpec,
} from "./collect-evidence";

export { maskArchitectureBoundariesTest, maskContexts, realGit, type GitPort, type MaskResult };

export const GATE_ID = "w9-assessment-readiness";
export const GATE_VERSION = 1;
export const ARCHITECTURE_TEST_PATH = "src/test/architecture-boundaries.test.ts";
export { BOUNDARY_SCRIPT_PATH, CONTEXTS_PATH };
export const MASKED_GOVERNANCE_ENTRIES = ["assessment", "exam-catalog"] as const;
export const MASKED_GOVERNANCE_FIELDS = ["currentAuthority", "notes"] as const;
export const ROADMAP_PATH = "docs/architecture/MIGRATION_ROADMAP.md";
export const CLOSURE_PATH = "docs/architecture/WAVE9_CLOSURE.md";
export const DEFERRED_GATES_PATH = "docs/architecture/DEFERRED_EXTERNAL_GATES.md";
export const X_SKIPPED_MARKER = "[w9-assessment-e2e] SKIPPED";

// ---------------------------------------------------------------------------------------------------------------------
// AST masks for W9-O's three registry files
// ---------------------------------------------------------------------------------------------------------------------

function unwrapExpression(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isAsExpression(current) || ts.isSatisfiesExpression(current) || ts.isParenthesizedExpression(current) || ts.isTypeAssertionExpression(current)) current = current.expression;
  return current;
}

function propertyNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

/** `scripts/check-core-runtime-boundaries.ts` with `currentAuthority` / `notes` of `assessment` & `exam-catalog` (only) blanked. */
export function maskBoundaryScript(text: string): MaskResult {
  const source = ts.createSourceFile(BOUNDARY_SCRIPT_PATH, text.replace(/\r\n/g, "\n"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const declarations: ts.VariableDeclaration[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const decl of statement.declarationList.declarations) if (ts.isIdentifier(decl.name) && decl.name.text === "migrationGovernance") declarations.push(decl);
  }
  if (declarations.length !== 1) return { ok: false, reason: `expected exactly one top-level migrationGovernance declaration, found ${declarations.length}` };
  const init = declarations[0]!.initializer ? unwrapExpression(declarations[0]!.initializer) : undefined;
  if (!init || !ts.isObjectLiteralExpression(init)) return { ok: false, reason: "migrationGovernance is not initialised with an object literal" };
  const replacements = new Map<ts.Node, ts.Node>();
  for (const entryKey of MASKED_GOVERNANCE_ENTRIES) {
    const sameName = init.properties.filter((p) => p.name !== undefined && propertyNameText(p.name) === entryKey);
    const entries = sameName.filter((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p));
    if (entries.length !== 1 || sameName.length !== 1) return { ok: false, reason: `expected exactly one "${entryKey}" migrationGovernance entry, found ${sameName.length}` };
    const body = unwrapExpression(entries[0]!.initializer);
    if (!ts.isObjectLiteralExpression(body)) return { ok: false, reason: `the "${entryKey}" entry is not an object literal` };
    for (const prop of body.properties) {
      if (!prop.name) continue;
      const field = propertyNameText(prop.name);
      if (field === null || !(MASKED_GOVERNANCE_FIELDS as readonly string[]).includes(field)) continue;
      if (!ts.isPropertyAssignment(prop)) return { ok: false, reason: `"${entryKey}".${field} is not a plain property assignment` };
      replacements.set(prop.initializer, ts.factory.createStringLiteral(""));
    }
  }
  const result = ts.transform(source, [
    (context) => (root) => {
      const visit = (node: ts.Node): ts.Node => replacements.get(node) ?? ts.visitEachChild(node, visit, context);
      return ts.visitNode(root, visit) as ts.SourceFile;
    },
  ]);
  try {
    return { ok: true, printed: ts.createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments: false }).printFile(result.transformed[0]!) };
  } finally {
    result.dispose();
  }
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
      reasons.push(`post-evidence change outside docs/**, *.md and the W9-O registry rows: ${file}`);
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
      else if (current.printed !== base.printed) reasons.push(`${file} changed outside the W9-O-owned rows (${label} vs evidenceCommit)`);
    }
  }
  return { reasons, diff, head };
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate items
// ---------------------------------------------------------------------------------------------------------------------

export type Requirement =
  | { kind: "vitest"; name: string }
  | { kind: "junit-class"; module: SpringModule; report: SpringReport; fqcn: string }
  /** Every indexed Spring report whose class simple name matches `pattern` passed; at least `min` of them. */
  | { kind: "junit-pattern"; label: string; pattern: RegExp; min: number }
  /** Every indexed Spring report whose class name starts with `prefix` passed; at least `min` of them. */
  | { kind: "junit-package"; prefix: string; min: number }
  /** `mustShow`: text the verbose reporter prints for the cited file; its absence means the `forbidden` scan proves nothing. */
  | { kind: "log-clean"; name: string; forbidden: string; mustShow: string }
  /** `generate-w9-fixtures.ts --check` exited 0, its log is indexed and shows the no-drift line. */
  | { kind: "l-fixtures-check" }
  | { kind: "governance-legacy-authority" }
  | { kind: "l-integrity" }
  | { kind: "v021-v022-pinned" }
  | { kind: "x-report-complete" }
  | { kind: "x-backfill" }
  | { kind: "x-pinning" }
  | { kind: "x-attempt-routes" }
  | { kind: "x-trend-parity" }
  | { kind: "x-qb-isolation" }
  /** R's live run: CLEAN, comparedUsers >= 1, comparedUsers == x.eligible.length, skippedIneligibleUsers == x.ineligible.length, unaccounted == 0. */
  | { kind: "r-live-clean" };

export type ItemDisposition = "PASS" | "DONE_LOCAL" | "DONE_LOCAL_SHADOW" | "CARVED_OUT" | "EXTERNAL" | "INFORMATIONAL";
export type ItemStatus = ItemDisposition | "FAIL";

export interface GateItemDefinition {
  id: string;
  title: string;
  /** Which roadmap / §5 row(s) the item stands for. */
  roadmap: string;
  /** The status a fully evidenced item takes. Only `PASS` items may ever be PASS. */
  disposition: ItemDisposition;
  /** `W9-OWN-*` / `W9-HUM-*` / `W9-EXT-*` / `W3-OWN-*` for non-PASS dispositions. */
  owner?: string;
  /** Why the item is not PASS (non-PASS dispositions; must be non-empty). */
  reason?: string;
  requirements: readonly Requirement[];
}

const ASM: SpringModule = "platform-assessment";
const ECAT: SpringModule = "platform-exam-catalog";
const FND: SpringModule = "platform-foundation";
const APP: SpringModule = "platform-app";
const X_FILE = (() => {
  const spec = VITEST_EVIDENCE.find((s) => s.name === "w9-assessment-e2e");
  if (!spec) throw new Error("W9-G: w9-assessment-e2e is not in VITEST_EVIDENCE");
  return spec.file;
})();

const vitest = (...names: string[]): Requirement[] => names.map((name) => ({ kind: "vitest", name }));
const failsafe = (module: SpringModule, ...fqcns: string[]): Requirement[] => fqcns.map((fqcn) => ({ kind: "junit-class", module, report: "failsafe", fqcn }));
const surefire = (module: SpringModule, ...fqcns: string[]): Requirement[] => fqcns.map((fqcn) => ({ kind: "junit-class", module, report: "surefire", fqcn }));
const X_E2E: Requirement[] = [
  { kind: "vitest", name: "w9-assessment-e2e" },
  { kind: "log-clean", name: "w9-assessment-e2e", forbidden: X_SKIPPED_MARKER, mustShow: X_FILE },
  { kind: "x-report-complete" },
];
const PKG = "dev.kpssos.platform.assessment";
const ECAT_PKG = "dev.kpssos.platform.examcatalog";
const APP_ASM = "dev.kpssos.platform.app.assessment";

export const W9_GATE_ITEMS: readonly GateItemDefinition[] = [
  // --- fences, governance, frozen inputs ---------------------------------------------------------------------------
  {
    id: "w3f-fence-green",
    title: "The W3-F Preparation fence is green (PreparationTransportStructureTest adds only AttemptController and AssessmentResultsController)",
    roadmap: "§M22 precondition (D-W9-7): W3-F fence unchanged while assessment is LEGACY_AUTHORITY",
    disposition: "PASS",
    requirements: [
      ...vitest("selected-preparation-contract"),
      ...surefire(APP, "dev.kpssos.platform.PreparationTransportFenceTest", "dev.kpssos.platform.PreparationTransportStructureTest"),
    ],
  },
  {
    id: "assessment-legacy-authority",
    title: "assessment and exam-catalog stay LEGACY_AUTHORITY, targetProvisioned false, no context is TARGET_AUTHORITY",
    roadmap: "§M22 / M8 governance: no authority moved in Wave 9 (§5 DEV_READY(9))",
    disposition: "PASS",
    requirements: [{ kind: "governance-legacy-authority" }],
  },
  {
    id: "w9l-golden-unchanged",
    title: "W9-L's legacy golden, record hashes, net and grading fixtures are unchanged since W9-L's commit and drift-free",
    roadmap: "§4 W9-L: golden captured from unmodified exams-api; generate-w9-fixtures.ts --check clean",
    disposition: "PASS",
    requirements: [{ kind: "l-integrity" }, { kind: "l-fixtures-check" }, ...vitest("w9-legacy-output-golden", "w9-net-formula-copies")],
  },
  {
    id: "v021-v022-frozen",
    title: "V021 and V022 are pinned (before the evidence run) and every historical migration is unmodified",
    roadmap: "§M22 module + schema (V021 T2, V022 T2a); §5 'pinned before the evidence run'",
    disposition: "PASS",
    requirements: [
      { kind: "v021-v022-pinned" },
      ...surefire(FND, "dev.kpssos.platform.foundation.migration.MigrationHistoryImmutabilityTest"),
      ...vitest("read-api-scope-fence"),
      ...failsafe(ASM, `${PKG}.AssessmentSchemaIT`),
      ...failsafe(ECAT, `${ECAT_PKG}.ExamCatalogSchemaIT`),
    ],
  },
  {
    id: "spring-assessment-suite",
    title: "Every Assessment*IT and Wave9*IT passed (no skip)",
    roadmap: "§M22 Spring Assessment module (T11 Spring evidence)",
    disposition: "PASS",
    requirements: [
      { kind: "junit-pattern", label: "Assessment*IT", pattern: /^Assessment\w*IT$/, min: 4 },
      { kind: "junit-pattern", label: "Wave9*IT", pattern: /^Wave9\w*IT$/, min: 4 },
    ],
  },
  {
    id: "assessment-contracts",
    title: "Assessment attempt, completed event, historical baseline and exam scoring policy contracts (W9-C)",
    roadmap: "§M22 / §M9.1 neutral contracts (T6, T7, T10)",
    disposition: "PASS",
    requirements: vitest("assessment-attempt", "assessment-attempt-completed-events", "assessment-historical-baseline", "exam-scoring-policy"),
  },
  {
    id: "baseline-snapshot-watermark",
    title: "Legacy historical-results-baseline route at REPEATABLE READ watermark, ceiling and live-PG proofs (W9-B)",
    roadmap: "§M22 historical baseline query + caller ceiling (T7, T8, T9)",
    disposition: "PASS",
    requirements: vitest(
      "historical-results-baseline-route",
      "historical-results-baseline-ceiling",
      "historical-results-baseline.live-pg",
      "assessment-baseline-caller-ceiling",
    ),
  },
  {
    id: "domain-pure-and-reconciliation",
    title: "Pure domain rules and independent TS reconciliation match frozen W9-L and W9-R goldens (W9-D, W9-R)",
    roadmap: "§M22 / §M33 Determinism and independent recomputation",
    disposition: "PASS",
    requirements: [
      ...surefire(
        ASM,
        `${PKG}.domain.scoring.ScoringRuleV1Test`,
        `${PKG}.domain.grading.GraderTest`,
        `${PKG}.domain.history.HistoricalResultCanonicalTest`,
        `${PKG}.domain.trend.TrendRuleV1Test`,
        `${PKG}.parity.AssessmentParityReconcilerTest`,
        `${PKG}.parity.AssessmentParityIndependentGoldenTest`,
      ),
      ...vitest("w9-assessment-reconciliation-independent"),
    ],
  },
  {
    id: "exams-historical-census-local",
    title: "Exams historical census tooling reports exact counts and maxima on L's seed (W9-N)",
    roadmap: "§4 W9-N, D-W9-13 (observed local maxima)",
    disposition: "PASS",
    requirements: vitest("w9-exams-census"),
  },
  // --- DEV_READY(9) table items 1–11 (§5) ---------------------------------------------------------------------------
  {
    id: "own-schema-roles-off-by-default",
    title: "1. Own schema + roles, off by default (§M28)",
    roadmap: "§5 DEV_READY(9) item 1 — DONE_LOCAL (W9-A)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-PROVIDER-BACKUP-RESTORE",
    reason: "Schema assessment, V021 role boundaries and default-off boot proven locally; hosted provisioning/restore is W9-EXT-PROVIDER-BACKUP-RESTORE.",
    requirements: [
      ...failsafe(ASM, `${PKG}.AssessmentSchemaIT`, `${PKG}.AssessmentPrivilegeIT`),
      ...surefire(ASM, `${PKG}.AssessmentArchTest`),
      ...failsafe(APP, "dev.kpssos.platform.app.it.AssessmentDefaultBootIT", "dev.kpssos.platform.app.it.AssessmentAppIT"),
      ...surefire(APP, "dev.kpssos.platform.SpringFoundationBoundaryTest", "dev.kpssos.platform.AssessmentCompositionSeamBiteTest"),
    ],
  },
  {
    id: "attempt-engine-deterministic-grading",
    title: "2. Greenfield attempt engine, deterministic server-side grading (§AI17)",
    roadmap: "§5 DEV_READY(9) item 2 — DONE_LOCAL (W9-E, W9-P, W9-X step 5)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-CUTOVER",
    reason: "Attempt start/answer/submit and deterministic grading proven locally and off by default; BFF traffic switch is W9-EXT-CUTOVER.",
    requirements: [
      ...failsafe(ASM, `${PKG}.application.AttemptServiceIT`),
      ...failsafe(APP, "dev.kpssos.platform.app.it.Wave9AttemptEngineAppIT", "dev.kpssos.platform.app.it.Wave9AssessmentRoutesAppIT"),
      ...X_E2E,
      { kind: "x-attempt-routes" },
    ],
  },
  {
    id: "grading-parity-frozen-fixtures",
    title: "3. Grading parity on the frozen fixture set (§M22.4, §M33)",
    roadmap: "§5 DEV_READY(9) item 3 — DONE_LOCAL (W9-L, W9-E, W9-X step 5)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-HOSTED-CI",
    reason: "Grading parity proven locally on frozen W9-L fixtures and E's pinned baseline fixture; hosted CI execution is W9-EXT-HOSTED-CI.",
    requirements: [
      { kind: "l-fixtures-check" },
      ...surefire(APP, `${APP_ASM}.snapshot.fixture.PinnedBaselineFixtureTest`),
      ...failsafe(ASM, `${PKG}.application.AttemptServiceIT`),
      ...X_E2E,
      { kind: "x-attempt-routes" },
    ],
  },
  {
    id: "net-parity-both-copies",
    title: "4. Net (result) parity vs the legacy calculator, both copies (§M10)",
    roadmap: "§5 DEV_READY(9) item 4 — DONE_LOCAL (W9-L, W9-D)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-HOSTED-CI",
    reason: "Both legacy net-calculator copies and Spring ScoringRuleV1 match every frozen net fixture locally; hosted CI is W9-EXT-HOSTED-CI.",
    requirements: [...surefire(ASM, `${PKG}.domain.scoring.ScoringRuleV1Test`), ...vitest("w9-net-formula-copies")],
  },
  {
    id: "historical-denemeler-migration-baseline",
    title: "5. Historical denemeler -> MIGRATION_BASELINE with provenance, count + per-record hash, idempotent and restartable, deletion-excluded incl. all-deleted users (§M32/§M33/§M40)",
    roadmap: "§5 DEV_READY(9) item 5 — DONE_LOCAL (local data only; W9-B, W9-D, W9-H, W9-R, W9-X step 3)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-PROD-HISTORICAL-BACKFILL",
    reason: "Historical backfill, all-deleted user replacement and per-record hash parity proven on local data only; production backfill is W9-EXT-PROD-HISTORICAL-BACKFILL.",
    requirements: [
      ...vitest("historical-results-baseline.live-pg"),
      ...surefire(ASM, `${PKG}.domain.history.HistoricalResultCanonicalTest`),
      ...failsafe(ASM, `${PKG}.backfill.HistoricalBackfillIT`),
      ...failsafe(APP, "dev.kpssos.platform.app.it.Wave9BackfillAppIT", `${APP_ASM}.parity.AssessmentParityCliIT`),
      ...X_E2E,
      { kind: "x-backfill" },
      { kind: "r-live-clean" },
    ],
  },
  {
    id: "no-assessment-live-qb-db-path",
    title: "6. No Assessment -> live Question Bank DB path (§M22.4, §M44)",
    roadmap: "§5 DEV_READY(9) item 6 — DONE_LOCAL (W9-A, W9-S, W9-X steps 4, 6, 7)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-DEPLOYED-PIPELINE",
    reason: "In-process pinning, T12 seam/arch guards, schema privilege denial and QB outage isolation proven locally; deployed pipeline is W9-EXT-DEPLOYED-PIPELINE.",
    requirements: [
      ...failsafe(ASM, `${PKG}.AssessmentPrivilegeIT`),
      ...surefire(APP, "dev.kpssos.platform.AssessmentCompositionSeamBiteTest", `${APP_ASM}.snapshot.PinningArchTest`, `${APP_ASM}.snapshot.PinningConfigurationTest`),
      ...failsafe(APP, `${APP_ASM}.snapshot.AssessmentPinningIT`, `${APP_ASM}.snapshot.BackboneReaderPoolIT`, `${APP_ASM}.snapshot.PinnedReadUnderQbOutageIT`, "dev.kpssos.platform.app.it.Wave9AssessmentOutageIT"),
      ...X_E2E,
      { kind: "x-pinning" },
      { kind: "x-qb-isolation" },
    ],
  },
  {
    id: "keys-never-reach-learner-payload",
    title: "7. Keys never reach a learner payload (R7, §M23)",
    roadmap: "§5 DEV_READY(9) item 7 — DONE_LOCAL (W9-C, W9-P, W9-X)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-HOSTED-CI",
    reason: "Answer-key leak contracts, controller response key-scan and correct_option_id sentinel proven locally; hosted CI is W9-EXT-HOSTED-CI.",
    requirements: [
      ...vitest("answer-key-leak", "assessment-attempt"),
      ...failsafe(APP, "dev.kpssos.platform.app.it.Wave9AssessmentRoutesAppIT"),
      ...X_E2E,
      { kind: "x-attempt-routes" },
    ],
  },
  {
    id: "scoring-config-in-exam-catalog",
    title: "8. Scoring config in Exam Catalog (§M22.2)",
    roadmap: "§5 DEV_READY(9) item 8 — DONE_LOCAL (W9-K)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-HOSTED-CI",
    reason: "V022 exam_scoring_policy, immutability, privilege guard and KPSS v1 registration proven locally; hosted CI is W9-EXT-HOSTED-CI.",
    requirements: [
      ...failsafe(ECAT, `${ECAT_PKG}.ExamCatalogSchemaIT`, `${ECAT_PKG}.ExamCatalogPrivilegeIT`, `${ECAT_PKG}.scoring.ExamScoringPolicyIT`),
      ...surefire(ECAT, `${ECAT_PKG}.scoring.ExamScoringPolicyTest`, `${ECAT_PKG}.scoring.ExamScoringPolicyContractGoldenTest`),
      ...surefire(APP, `${APP_ASM.replace(".assessment", ".examcatalog")}.ScoringPolicyRegistrationEnabledConditionTest`),
    ],
  },
  {
    id: "trend-inputs-shadow-parity",
    title: "9. Trend inputs: Spring projection in shadow with parity (cron re-point deferred)",
    roadmap: "§5 DEV_READY(9) item 9 — DONE_LOCAL_SHADOW (W9-D, W9-R, W9-X step 3)",
    disposition: "DONE_LOCAL_SHADOW",
    owner: "W9-EXT-CUTOVER",
    reason: "TrendRuleV1 and Spring TrendInputProjection parity against live /trend-inputs proven locally in shadow; cron re-point belongs to W9-EXT-CUTOVER (D-W9-10).",
    requirements: [
      ...surefire(ASM, `${PKG}.domain.trend.TrendRuleV1Test`, `${PKG}.trend.TrendInputProjectionTest`),
      ...failsafe(APP, `${APP_ASM}.parity.AssessmentParityCliIT`),
      ...X_E2E,
      { kind: "x-trend-parity" },
      { kind: "r-live-clean" },
    ],
  },
  {
    id: "completed-event-produced-under-cap",
    title: "10. assessment.attempt.completed v1 produced (relay off), within the 16384-byte outbox cap",
    roadmap: "§5 DEV_READY(9) item 10 — DONE_LOCAL (W9-C, W9-E, W9-X)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-DEPLOYED-PIPELINE",
    reason: "Completed event schema, n = 120 worst-case outbox INSERT under pg_column_size <= 16384 CHECK and relay-off provenance proven locally; deployed pipeline is W9-EXT-DEPLOYED-PIPELINE.",
    requirements: [
      ...vitest("assessment-attempt-completed-events"),
      ...failsafe(ASM, `${PKG}.application.AttemptServiceIT`),
      ...X_E2E,
      { kind: "x-attempt-routes" },
    ],
  },
  {
    id: "writer-fence-drill-local",
    title: "11. Local exams-api writer-fence drill (§M35, local)",
    roadmap: "§5 DEV_READY(9) item 11 — DONE_LOCAL (W9-N)",
    disposition: "DONE_LOCAL",
    owner: "W9-EXT-CUTOVER",
    reason: "Local PG17 exams-api writer-fence drill and read preservation proven; production writer fencing with independent verification is W9-EXT-CUTOVER.",
    requirements: vitest("w9-exams-fence"),
  },
  // --- carved out (W9-OWN-1 / W3-OWN-2) ------------------------------------------------------------------------------
  {
    id: "learning-fold-out-of-scope",
    title: "Learning fold (assessment.attempt.completed -> PreparationProgress / GLK / GlobalSRState)",
    roadmap: "§5 / §6 W9-OWN-1 (D-W9-3): NOT IN DEV_READY(9)",
    disposition: "CARVED_OUT",
    owner: "W9-OWN-1",
    reason: "D-W9-3: Learning consumer and fold rule are a later owner decision after Wave 7 closes.",
    requirements: [],
  },
  {
    id: "post-submit-review-projection",
    title: "Post-submission review projection (§AI17, rationale release)",
    roadmap: "§6 W9-OWN-1 (D-W9-8)",
    disposition: "CARVED_OUT",
    owner: "W9-OWN-1",
    reason: "D-W9-8: no key, rubric or rationale in any learner payload in Wave 9; review projection is open owner work.",
    requirements: [],
  },
  {
    id: "attempt-blueprint-and-timer",
    title: "Attempt blueprint / exam form and timer",
    roadmap: "§6 W9-OWN-1 (D-W9-6)",
    disposition: "CARVED_OUT",
    owner: "W9-OWN-1",
    reason: "D-W9-6: attempt assembly v1 uses an explicit pinned questionVersionId list; blueprint and timer are product TBD.",
    requirements: [],
  },
  {
    id: "multi-preparation-attempts",
    title: "Multi-Preparation attempts",
    roadmap: "§6 W9-OWN-1 (D-W9-7)",
    disposition: "CARVED_OUT",
    owner: "W9-OWN-1",
    reason: "D-W9-7: Wave 9 binds attempts to BaselineTarget.KPSS_V1; multi-Preparation support is TBD.",
    requirements: [],
  },
  {
    id: "historical-topic-concept-mapping",
    title: "Topic -> concept mapping for historical results",
    roadmap: "§6 W3-OWN-2 (D-W9-4)",
    disposition: "CARVED_OUT",
    owner: "W3-OWN-2",
    reason: "W3-OWN-2 / D-W9-4: historical results are not folded to concepts in Wave 9.",
    requirements: [],
  },
  {
    id: "trend-tie-break-policy",
    title: "Trend tie-break beyond (date, createdAt) and stale MIGRATION_BASELINE policy for newly ineligible users",
    roadmap: "§6 W9-OWN-1 (C9, T8)",
    disposition: "CARVED_OUT",
    owner: "W9-OWN-1",
    reason: "C9 / T8: trend ties classify as AMBIGUOUS until the owner defines a tie-break; stale MIGRATION_BASELINE rows on newly ineligible users are §M40 TBD.",
    requirements: [],
  },
  // --- external (§6) ------------------------------------------------------------------------------------------------
  {
    id: "ext-hosted-ci",
    title: "Wave 9 gates, W9-X e2e and live-PG lanes in hosted CI",
    roadmap: "§6 W9-EXT-HOSTED-CI",
    disposition: "EXTERNAL",
    owner: "W9-EXT-HOSTED-CI",
    reason: "Hosted CI requires GitHub Actions billing.",
    requirements: [],
  },
  {
    id: "ext-prod-historical-backfill",
    title: "Production historical denemeler backfill counts, per-record hash parity and deletion-status census",
    roadmap: "§6 W9-EXT-PROD-HISTORICAL-BACKFILL",
    disposition: "EXTERNAL",
    owner: "W9-EXT-PROD-HISTORICAL-BACKFILL",
    reason: "Requires production data under governance approval.",
    requirements: [],
  },
  {
    id: "ext-service-identity",
    title: "Deployed registration of caller platform-assessment on exams-api and BFF core on Spring routes",
    roadmap: "§6 W9-EXT-SERVICE-IDENTITY",
    disposition: "EXTERNAL",
    owner: "W9-EXT-SERVICE-IDENTITY",
    reason: "Requires deployed Stage-1 workload identity configuration.",
    requirements: [],
  },
  {
    id: "ext-deployed-pipeline",
    title: "Deployed QB relay -> pinning consumer (with backbone-reader role) -> assessment outbox relay",
    roadmap: "§6 W9-EXT-DEPLOYED-PIPELINE",
    disposition: "EXTERNAL",
    owner: "W9-EXT-DEPLOYED-PIPELINE",
    reason: "Requires staging infrastructure and lag/incident telemetry.",
    requirements: [],
  },
  {
    id: "ext-cutover",
    title: "TARGET_AUTHORITY(assessment), production exams-api fence, BFF traffic switch, historical read-only adapter and cron re-point",
    roadmap: "§6 W9-EXT-CUTOVER",
    disposition: "EXTERNAL",
    owner: "W9-EXT-CUTOVER",
    reason: "§M8.1 forbids authority transfer under DEV_READY(9); thresholds are TBD runbook values (D-W9-13).",
    requirements: [],
  },
  {
    id: "ext-critical-journey",
    title: "§M38 'start · submit · grading' browser journey in hosted CI",
    roadmap: "§6 W9-EXT-CRITICAL-JOURNEY (C12)",
    disposition: "EXTERNAL",
    owner: "W9-EXT-CRITICAL-JOURNEY",
    reason: "C12: requires a learner UI (product TBD) and hosted CI.",
    requirements: [],
  },
  {
    id: "ext-retire-exams-api",
    title: "exams-api retirement after historical-read window",
    roadmap: "§6 W9-EXT-RETIRE-EXAMS-API",
    disposition: "EXTERNAL",
    owner: "W9-EXT-RETIRE-EXAMS-API",
    reason: "Retirement follows cutover and stabilization (§M4.12).",
    requirements: [],
  },
  {
    id: "ext-provider-backup-restore",
    title: "Provider backups and scratch restore of the assessment schema",
    roadmap: "§6 W9-EXT-PROVIDER-BACKUP-RESTORE",
    disposition: "EXTERNAL",
    owner: "W9-EXT-PROVIDER-BACKUP-RESTORE",
    reason: "Requires paid provider backup artifacts.",
    requirements: [],
  },
];

/** Item ids that may never be PASS (every default item whose disposition is not PASS). */
export const NEVER_PASS_ITEM_IDS: ReadonlySet<string> = new Set(W9_GATE_ITEMS.filter((i) => i.disposition !== "PASS").map((i) => i.id));
/** Every default item id must be present in an evaluated item list. */
export const REQUIRED_ITEM_IDS: readonly string[] = W9_GATE_ITEMS.map((i) => i.id);
export const NEVER_PASS_OWNER = /^(?:W9-(?:OWN|HUM|EXT)|W3-OWN)-/;

// ---------------------------------------------------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------------------------------------------------

export interface GateItemResult {
  id: string;
  title: string;
  roadmap: string;
  status: ItemStatus;
  owner: string | null;
  reason: string;
  evidence: string[];
  findings: string[];
  details?: Record<string, unknown>;
}

export interface DocsCheckResult {
  mode: "full" | "final";
  checked: string[];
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
  evidenceFindings: string[];
  postEvidenceDiff: string[];
  docs: DocsCheckResult | null;
  items: GateItemResult[];
}

interface LoadedEntry {
  entry: EvidenceEntry;
  /** Verified content (sha256 matched); null when missing / mismatched / unsafe. */
  text: string | null;
  problem: string | null;
}

type Loaded = ReadonlyMap<string, LoadedEntry>;
type Json = Record<string, unknown>;

function isSafeRelative(p: string): boolean {
  if (p === "" || p.includes("\\") || p.startsWith("/") || /^[A-Za-z]:/.test(p)) return false;
  return p.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

function isCount(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function vitestSpec(name: string): VitestEvidenceSpec | undefined {
  return VITEST_EVIDENCE.find((spec) => spec.name === name);
}

function isObject(value: unknown): value is Json {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isUuidLike(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  const sa = new Set(a);
  return sa.size === new Set(b).size && b.every((v) => sa.has(v));
}

/** The verified JSON of an indexed file of the expected kind, or the problems. */
function loadJson(loaded: Loaded, rel: string, kind: EvidenceKind): { json: Json } | { problems: string[] } {
  const item = loaded.get(rel);
  if (!item) return { problems: [`${rel}: not in evidence-index.json (missing or unindexed evidence)`] };
  if (item.text === null) return { problems: [`${rel}: ${item.problem ?? "unreadable"}`] };
  if (item.entry.kind !== kind) return { problems: [`${rel}: indexed as kind "${item.entry.kind}", expected "${kind}"`] };
  try {
    const json = JSON.parse(item.text) as unknown;
    if (!isObject(json)) return { problems: [`${rel}: not a JSON object`] };
    return { json };
  } catch {
    return { problems: [`${rel}: not JSON`] };
  }
}

// --- W9-X report ------------------------------------------------------------------------------------------------------

export interface XReportView {
  eligible: string[];
  ineligible: string[];
  seeded: string[];
  backfill: { usersSeen: number; imported: number; skippedIneligible: number; skippedNotEstablished: number };
  pinning: { expectedCount: number; pinnedCount: number };
  attemptRoutes: {
    gradingFixturesChecked: number;
    gradingFixturesMatched: number;
    outboxValidated: number;
    keyLeakScanFindings: number;
    ineligibleStartStatus: number;
  };
  trendParity: { matchedUsers: number; mismatches: number };
  qbIsolationDenied: boolean;
  parityRuns: Json;
  skippedParts: unknown[];
}

export const X_MIN_LEARNERS = { eligible: 1, ineligible: 1 } as const;

export function parseXReport(j: Json): { x: XReportView } | { problems: string[] } {
  const problems: string[] = [];
  const rel = X_REPORT_PATH;
  if (j.schema !== W9X_REPORT_SCHEMA) problems.push(`${rel}: schema is ${JSON.stringify(j.schema ?? null)}, expected "${W9X_REPORT_SCHEMA}"`);
  const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every(isUuidLike) ? (v as string[]) : null);
  const learners = isObject(j.learners) ? j.learners : null;
  const eligible = learners ? strList(learners.eligible) : null;
  const ineligible = learners ? strList(learners.ineligible) : null;
  if (!eligible || !ineligible) problems.push(`${rel}: learners.eligible / ineligible are not lists of user ids`);
  else {
    for (const [name, list] of [["eligible", eligible], ["ineligible", ineligible]] as const) {
      if (new Set(list).size !== list.length) problems.push(`${rel}: learners.${name} lists a learner twice`);
      if (list.length < X_MIN_LEARNERS[name]) problems.push(`${rel}: learners.${name} has ${list.length} learner(s), at least ${X_MIN_LEARNERS[name]} required`);
    }
    const all = [...eligible, ...ineligible];
    if (new Set(all).size !== all.length) problems.push(`${rel}: learners.eligible and learners.ineligible overlap`);
  }
  const b = isObject(j.backfill) ? j.backfill : null;
  if (!b || !isNonNegInt(b.usersSeen) || !isNonNegInt(b.imported) || !isNonNegInt(b.skippedIneligible) || !isNonNegInt(b.skippedNotEstablished)) {
    problems.push(`${rel}: backfill counts (usersSeen, imported, skippedIneligible, skippedNotEstablished) are missing or invalid`);
  }
  const pin = isObject(j.pinning) ? j.pinning : null;
  if (!pin || !isNonNegInt(pin.expectedCount) || !isNonNegInt(pin.pinnedCount)) {
    problems.push(`${rel}: pinning counts (expectedCount, pinnedCount) are missing or invalid`);
  }
  const ar = isObject(j.attemptRoutes) ? j.attemptRoutes : null;
  if (
    !ar ||
    !isNonNegInt(ar.gradingFixturesChecked) ||
    !isNonNegInt(ar.gradingFixturesMatched) ||
    !isNonNegInt(ar.outboxValidated) ||
    !isNonNegInt(ar.keyLeakScanFindings) ||
    !isNonNegInt(ar.ineligibleStartStatus)
  ) {
    problems.push(`${rel}: attemptRoutes counts are missing or invalid`);
  }
  const tp = isObject(j.trendParity) ? j.trendParity : null;
  if (!tp || !isNonNegInt(tp.matchedUsers) || !isNonNegInt(tp.mismatches)) {
    problems.push(`${rel}: trendParity counts are missing or invalid`);
  }
  if (typeof j.qbIsolationDenied !== "boolean") problems.push(`${rel}: qbIsolationDenied is missing or not boolean`);
  if (!isObject(j.parityRuns)) problems.push(`${rel}: parityRuns is missing`);
  else {
    const runs = j.parityRuns;
    const missingRoles = PARITY_RUN_ROLES.filter((role) => typeof runs[role] !== "string");
    if (missingRoles.length > 0) problems.push(`${rel}: parityRuns lacks ${missingRoles.join(", ")}`);
    const unknownRoles = Object.keys(runs).filter((role) => !(PARITY_RUN_ROLES as readonly string[]).includes(role));
    if (unknownRoles.length > 0) problems.push(`${rel}: parityRuns has unknown role(s) ${unknownRoles.join(", ")}`);
  }
  if (!Array.isArray(j.skippedParts)) problems.push(`${rel}: skippedParts is missing`);
  if (problems.length > 0) return { problems };
  return {
    x: {
      eligible: eligible!,
      ineligible: ineligible!,
      seeded: [...eligible!, ...ineligible!],
      backfill: {
        usersSeen: b!.usersSeen as number,
        imported: b!.imported as number,
        skippedIneligible: b!.skippedIneligible as number,
        skippedNotEstablished: b!.skippedNotEstablished as number,
      },
      pinning: { expectedCount: pin!.expectedCount as number, pinnedCount: pin!.pinnedCount as number },
      attemptRoutes: {
        gradingFixturesChecked: ar!.gradingFixturesChecked as number,
        gradingFixturesMatched: ar!.gradingFixturesMatched as number,
        outboxValidated: ar!.outboxValidated as number,
        keyLeakScanFindings: ar!.keyLeakScanFindings as number,
        ineligibleStartStatus: ar!.ineligibleStartStatus as number,
      },
      trendParity: { matchedUsers: tp!.matchedUsers as number, mismatches: tp!.mismatches as number },
      qbIsolationDenied: j.qbIsolationDenied as boolean,
      parityRuns: j.parityRuns as Json,
      skippedParts: j.skippedParts as unknown[],
    },
  };
}

function loadXReport(loaded: Loaded): { x: XReportView } | { problems: string[] } {
  const res = loadJson(loaded, X_REPORT_PATH, "x-report");
  if ("problems" in res) return res;
  return parseXReport(res.json);
}

// --- R parity reports -------------------------------------------------------------------------------------------------

export interface ParityView {
  rel: string;
  verdict: string;
  checks: { historical: boolean; grading: boolean; trend: boolean };
  sourceUsers: number;
  comparedUsers: number;
  skippedIneligibleUsers: number;
  skippedExams: number;
  unaccountedUsers: number;
  driftedUsers: number;
  ambiguousUsers: number;
  globalFindingCount: number;
  grading: { checked: number; passed: number; mismatches: number } | null;
  learners: Array<{ userId: string; status: string; findingsCount: number }>;
}

const COMPARED_STATUSES = new Set(["CLEAN", "DRIFT", "AMBIGUOUS"]);

function findingListProblems(rel: string, where: string, value: unknown, problems: string[]): number {
  if (!Array.isArray(value)) {
    problems.push(`${rel}: ${where} findings is not a list`);
    return 0;
  }
  for (const f of value) {
    if (!isObject(f) || typeof f.check !== "string" || !(PARITY_CHECKS as readonly string[]).includes(f.check) || typeof f.code !== "string" || typeof f.ref !== "string") {
      problems.push(`${rel}: ${where} has a malformed finding (check one of ${PARITY_CHECKS.join(" | ")}, plus code and ref)`);
    }
  }
  return value.length;
}

/**
 * Parses one R artifact as `AssessmentParityReport.toJson()` writes it ({@link PARITY_REPORT_ID}); problems instead of
 * a view when it is malformed or when its header contradicts its own learner rows / grading / globalFindings.
 */
export function parseParityReport(rel: string, j: Json): { view: ParityView } | { problems: string[] } {
  const problems: string[] = [];
  if (j.report !== PARITY_REPORT_ID) problems.push(`${rel}: report is ${JSON.stringify(j.report ?? null)}, expected "${PARITY_REPORT_ID}"`);
  const verdictKnown = typeof j.verdict === "string" && (PARITY_VERDICTS as readonly string[]).includes(j.verdict);
  if (!verdictKnown) problems.push(`${rel}: verdict ${JSON.stringify(j.verdict ?? null)} is not one of ${PARITY_VERDICTS.join(" | ")}`);
  if (typeof j.runKey !== "string") problems.push(`${rel}: runKey is missing`);
  const checksObj = isObject(j.checks) ? j.checks : null;
  if (!checksObj || typeof checksObj.historical !== "boolean" || typeof checksObj.grading !== "boolean" || typeof checksObj.trend !== "boolean") {
    problems.push(`${rel}: checks is not { historical, grading, trend }`);
  }
  const int = (field: string): number => {
    const v = j[field];
    if (!isNonNegInt(v)) {
      problems.push(`${rel}: ${field} is not a non-negative integer`);
      return -1;
    }
    return v;
  };
  const sourceUsers = int("sourceUsers");
  const comparedUsers = int("comparedUsers");
  const skippedIneligibleUsers = int("skippedIneligibleUsers");
  const skippedExams = int("skippedExams");
  const unaccountedUsers = int("unaccountedUsers");
  const driftedUsers = int("driftedUsers");
  const ambiguousUsers = int("ambiguousUsers");
  const globalFindingCount = findingListProblems(rel, "globalFindings:", j.globalFindings, problems);

  let gradingView: ParityView["grading"] = null;
  if (j.grading !== null && j.grading !== undefined) {
    if (!isObject(j.grading) || !isNonNegInt(j.grading.checked) || !isNonNegInt(j.grading.passed) || !isNonNegInt(j.grading.mismatches)) {
      problems.push(`${rel}: grading is not { checked, passed, mismatches, findings }`);
    } else {
      findingListProblems(rel, "grading:", j.grading.findings, problems);
      gradingView = { checked: j.grading.checked, passed: j.grading.passed, mismatches: j.grading.mismatches };
    }
  } else if (checksObj && checksObj.grading === true) {
    problems.push(`${rel}: checks.grading is true but grading summary is null`);
  }

  const learners: ParityView["learners"] = [];
  if (!Array.isArray(j.learners)) problems.push(`${rel}: learners is missing`);
  else {
    for (const raw of j.learners) {
      if (!isObject(raw) || !isUuidLike(raw.userId) || typeof raw.status !== "string" || !(PARITY_LEARNER_STATUSES as readonly string[]).includes(raw.status)) {
        problems.push(`${rel}: a learner entry is malformed`);
        continue;
      }
      const findingsCount = findingListProblems(rel, `learner ${raw.userId}`, raw.findings, problems);
      if ((raw.status === "DRIFT") !== (findingsCount > 0)) {
        problems.push(`${rel}: learner ${raw.userId} has status ${raw.status} with ${findingsCount} finding(s) (DRIFT iff findings non-empty)`);
      }
      if (raw.status === "AMBIGUOUS" && (!Array.isArray(raw.ambiguousSubjectIds) || raw.ambiguousSubjectIds.length === 0)) {
        problems.push(`${rel}: learner ${raw.userId} is AMBIGUOUS without ambiguousSubjectIds`);
      }
      learners.push({ userId: raw.userId, status: raw.status, findingsCount });
    }
    if (new Set(learners.map((l) => l.userId)).size !== learners.length) problems.push(`${rel}: a learner appears more than once`);
  }

  const comparedRows = learners.filter((l) => COMPARED_STATUSES.has(l.status)).length;
  const driftRows = learners.filter((l) => l.status === "DRIFT").length;
  const ambiguousRows = learners.filter((l) => l.status === "AMBIGUOUS").length;
  const skippedRows = learners.filter((l) => l.status === "SKIPPED_INELIGIBLE").length;
  if (comparedUsers >= 0 && comparedUsers !== comparedRows) problems.push(`${rel}: comparedUsers = ${comparedUsers} but ${comparedRows} learner row(s) are compared`);
  if (driftedUsers >= 0 && driftedUsers !== driftRows) problems.push(`${rel}: driftedUsers = ${driftedUsers} but ${driftRows} learner row(s) are DRIFT`);
  if (ambiguousUsers >= 0 && ambiguousUsers !== ambiguousRows) problems.push(`${rel}: ambiguousUsers = ${ambiguousUsers} but ${ambiguousRows} learner row(s) are AMBIGUOUS`);
  if (skippedIneligibleUsers >= 0 && skippedIneligibleUsers !== skippedRows) {
    problems.push(`${rel}: skippedIneligibleUsers = ${skippedIneligibleUsers} but ${skippedRows} learner row(s) are SKIPPED_INELIGIBLE`);
  }

  if (checksObj && typeof checksObj.historical === "boolean" && typeof checksObj.grading === "boolean" && typeof checksObj.trend === "boolean") {
    const anyDrift = globalFindingCount > 0 || driftRows > 0 || (gradingView !== null && gradingView.mismatches > 0);
    const requiresUsers = checksObj.historical || checksObj.trend;
    const derived = anyDrift
      ? "DRIFT"
      : requiresUsers && comparedUsers === 0
        ? "NO_COMPARABLE_LEARNERS"
        : !requiresUsers && checksObj.grading && (gradingView === null || gradingView.checked === 0)
          ? "NO_COMPARABLE_LEARNERS"
          : ambiguousRows > 0
            ? "AMBIGUOUS"
            : "CLEAN";
    if (verdictKnown && j.verdict !== derived) {
      problems.push(`${rel}: verdict ${String(j.verdict)} contradicts its learner rows and findings (R's rule gives ${derived})`);
    }
  }

  if (problems.length > 0) return { problems };
  return {
    view: {
      rel,
      verdict: j.verdict as string,
      checks: { historical: checksObj!.historical as boolean, grading: checksObj!.grading as boolean, trend: checksObj!.trend as boolean },
      sourceUsers,
      comparedUsers,
      skippedIneligibleUsers,
      skippedExams,
      unaccountedUsers,
      driftedUsers,
      ambiguousUsers,
      globalFindingCount,
      grading: gradingView,
      learners,
    },
  };
}

function loadParityRun(loaded: Loaded, x: XReportView, role: ParityRunRole): { view: ParityView } | { problems: string[] } {
  const rel = x.parityRuns[role];
  if (typeof rel !== "string" || !isSafeRelative(rel)) return { problems: [`${X_REPORT_PATH}: parityRuns["${role}"] names no evidence-relative R report`] };
  const res = loadJson(loaded, rel, "parity-report");
  if ("problems" in res) return res;
  return parseParityReport(rel, res.json);
}

/** R's live run problems (empty = CLEAN, historical & trend checked, compared == eligible, skipped == ineligible, 0 unaccounted). */
export function liveCleanProblems(view: ParityView, x: XReportView): string[] {
  const p: string[] = [];
  const rel = view.rel;
  if (view.verdict !== "CLEAN") p.push(`${rel}: R verdict is ${view.verdict}, not CLEAN`);
  if (!view.checks.historical) p.push(`${rel}: checks.historical is false`);
  if (!view.checks.trend) p.push(`${rel}: checks.trend is false`);
  if (view.comparedUsers === 0) p.push(`${rel}: comparedUsers = 0`);
  if (view.unaccountedUsers !== 0) p.push(`${rel}: unaccountedUsers = ${view.unaccountedUsers}`);
  if (view.comparedUsers + view.skippedIneligibleUsers !== view.sourceUsers) {
    p.push(`${rel}: comparedUsers (${view.comparedUsers}) + skippedIneligibleUsers (${view.skippedIneligibleUsers}) != sourceUsers (${view.sourceUsers})`);
  }
  const comparedIds = view.learners.filter((l) => COMPARED_STATUSES.has(l.status)).map((l) => l.userId);
  if (view.comparedUsers !== x.eligible.length) p.push(`${rel}: comparedUsers = ${view.comparedUsers}, but W9-X eligible set has ${x.eligible.length}`);
  if (!sameSet(comparedIds, x.eligible)) p.push(`${rel}: compared learner ids differ from W9-X's eligible learner ids`);
  const skippedIds = view.learners.filter((l) => l.status === "SKIPPED_INELIGIBLE").map((l) => l.userId);
  if (view.skippedIneligibleUsers !== x.ineligible.length) p.push(`${rel}: skippedIneligibleUsers = ${view.skippedIneligibleUsers}, expected ${x.ineligible.length}`);
  if (!sameSet(skippedIds, x.ineligible)) p.push(`${rel}: SKIPPED_INELIGIBLE learner ids differ from W9-X's ineligible learner ids`);
  if (view.globalFindingCount !== 0) p.push(`${rel}: globalFindingCount = ${view.globalFindingCount}`);
  if (view.ambiguousUsers !== 0) p.push(`${rel}: ambiguousUsers = ${view.ambiguousUsers}`);
  if (view.driftedUsers !== 0) p.push(`${rel}: driftedUsers = ${view.driftedUsers}`);
  if (view.checks.grading && (!view.grading || view.grading.checked === 0 || view.grading.mismatches > 0)) {
    p.push(`${rel}: grading check not clean (${JSON.stringify(view.grading)})`);
  }
  return p;
}

// --- requirement paths and checks --------------------------------------------------------------------------------------

function requirementPaths(req: Requirement): string[] {
  switch (req.kind) {
    case "vitest":
      return [vitestReportPath(req.name)];
    case "log-clean":
      return [vitestLogPath(req.name)];
    case "junit-class":
      return [springXmlPath(req.module, req.report, req.fqcn)];
    case "junit-pattern":
      return [`spring/**/TEST-*.${req.label}.xml`];
    case "junit-package":
      return [`spring/**/TEST-${req.prefix}*.xml`];
    case "l-fixtures-check":
      return [L_FIXTURES_CHECK_LOG_PATH];
    case "governance-legacy-authority":
      return [GOVERNANCE_STATE_PATH];
    case "l-integrity":
      return [L_INTEGRITY_PATH];
    case "v021-v022-pinned":
      return [V021_V022_PIN_PATH];
    case "x-report-complete":
    case "x-backfill":
    case "x-pinning":
    case "x-attempt-routes":
    case "x-trend-parity":
    case "x-qb-isolation":
      return [X_REPORT_PATH];
    case "r-live-clean":
      return [`${X_REPORT_PATH}#parityRuns.live-clean`];
  }
}

function checkJUnitText(rel: string, entry: EvidenceEntry, text: string, fqcn: string | null): string[] {
  const problems: string[] = [];
  let suite: ReturnType<typeof parseJUnitXml>;
  try {
    suite = parseJUnitXml(text);
  } catch (err) {
    return [`${rel}: unparsable JUnit XML (${err instanceof Error ? err.message : String(err)})`];
  }
  const recomputed = countsFor(entry.kind, text);
  if (recomputed.tests !== entry.tests || recomputed.skipped !== entry.skipped || recomputed.failures !== entry.failures) {
    problems.push(`${rel}: index counts (${entry.tests}/${entry.skipped}/${entry.failures}) differ from the file (${recomputed.tests}/${recomputed.skipped}/${recomputed.failures})`);
  }
  if (fqcn !== null && suite.suiteName !== fqcn) problems.push(`${rel}: the report is for "${suite.suiteName}", not ${fqcn}`);
  if (suite.tests <= 0) problems.push(`${rel}: tests = 0`);
  if (suite.skipped > 0) problems.push(`${rel}: skipped = ${suite.skipped} (skipped evidence)`);
  if (suite.failures > 0) problems.push(`${rel}: failures + errors = ${suite.failures}`);
  const bad = suite.cases.filter((c) => c.outcome !== "passed");
  if (bad.length > 0) problems.push(`${rel}: ${bad.length} test case(s) not passed (${bad.map((c) => `${c.outcome}: ${c.name}`).slice(0, 3).join("; ")})`);
  if (suite.cases.length === 0) problems.push(`${rel}: no test case recorded`);
  return problems;
}

const SPRING_REPORT_PATH = /^spring\/[^/]+\/(?:surefire|failsafe)-reports\/TEST-(.+)\.xml$/;

function checkSpringReports(loaded: Loaded, label: string, min: number, select: (fqcn: string) => boolean): string[] {
  const problems: string[] = [];
  let count = 0;
  for (const [rel, item] of loaded) {
    const m = SPRING_REPORT_PATH.exec(rel);
    if (!m || !select(m[1]!)) continue;
    count++;
    if (item.text === null) problems.push(`${rel}: ${item.problem ?? "unreadable"}`);
    else problems.push(...checkJUnitText(rel, item.entry, item.text, m[1]!));
  }
  if (count < min) problems.push(`${label}: ${count} report(s) indexed, at least ${min} required`);
  return problems;
}

interface CheckContext {
  index: Json;
  loaded: Loaded;
  x: { x: XReportView } | { problems: string[] };
}

/** Problems of one requirement against the verified evidence (empty = met). */
function checkRequirement(req: Requirement, ctx: CheckContext): string[] {
  const { loaded } = ctx;
  const withX = (fn: (x: XReportView) => string[]): string[] => ("problems" in ctx.x ? ctx.x.problems : fn(ctx.x.x));
  switch (req.kind) {
    case "vitest": {
      const rel = vitestReportPath(req.name);
      const spec = vitestSpec(req.name);
      if (!spec) return [`${rel}: "${req.name}" is not a cited vitest evidence entry`];
      const item = loaded.get(rel);
      if (!item) return [`${rel}: not in evidence-index.json (missing or unindexed evidence)`];
      if (item.text === null) return [`${rel}: ${item.problem ?? "unreadable"}`];
      if (item.entry.kind !== "vitest-json") return [`${rel}: indexed as kind "${item.entry.kind}", expected "vitest-json"`];
      const problems: string[] = [];
      if (item.entry.exitCode !== 0) problems.push(`${rel}: its command exited ${String(item.entry.exitCode)}`);
      let report: ReturnType<typeof parseVitestReport>;
      try {
        report = parseVitestReport(item.text);
      } catch (err) {
        return [...problems, `${rel}: unparsable vitest report (${err instanceof Error ? err.message : String(err)})`];
      }
      const recomputed = countsFor("vitest-json", item.text);
      if (recomputed.tests !== item.entry.tests || recomputed.skipped !== item.entry.skipped || recomputed.failures !== item.entry.failures) problems.push(`${rel}: index counts differ from the file`);
      if (report.files.length === 0 || report.files.some((f) => !toPosix(f).endsWith(spec.file))) problems.push(`${rel}: the report is not (only) ${spec.file}`);
      if (report.tests <= 0) problems.push(`${rel}: tests = 0`);
      if (report.numPendingTests > 0 || report.numTodoTests > 0) problems.push(`${rel}: numPendingTests = ${report.numPendingTests}, numTodoTests = ${report.numTodoTests} (skipped evidence)`);
      if (report.failures > 0) problems.push(`${rel}: failures = ${report.failures}`);
      if (!report.success) problems.push(`${rel}: success = false`);
      const notPassed = report.assertions.filter((a) => a.status !== "passed");
      if (notPassed.length > 0) problems.push(`${rel}: ${notPassed.length} test(s) not passed (${notPassed.map((a) => `${a.status}: ${a.fullName}`).slice(0, 3).join("; ")})`);
      return problems;
    }
    case "log-clean": {
      const rel = vitestLogPath(req.name);
      const item = loaded.get(rel);
      if (!item) return [`${rel}: not in evidence-index.json (missing or unindexed evidence)`];
      if (item.text === null) return [`${rel}: ${item.problem ?? "unreadable"}`];
      if (item.entry.kind !== "log") return [`${rel}: indexed as kind "${item.entry.kind}", expected "log"`];
      const problems: string[] = [];
      if (item.text.includes(req.forbidden)) problems.push(`${rel}: the captured log contains "${req.forbidden}"`);
      if (!toPosix(item.text).includes(req.mustShow)) problems.push(`${rel}: the captured log never shows ${req.mustShow} (no console reporter output; the "${req.forbidden}" scan would prove nothing)`);
      return problems;
    }
    case "junit-class": {
      const rel = springXmlPath(req.module, req.report, req.fqcn);
      const item = loaded.get(rel);
      if (!item) return [`${rel}: not in evidence-index.json (missing or unindexed evidence)`];
      if (item.text === null) return [`${rel}: ${item.problem ?? "unreadable"}`];
      if (item.entry.kind !== `${req.report}-xml`) return [`${rel}: indexed as kind "${item.entry.kind}", expected "${req.report}-xml"`];
      return checkJUnitText(rel, item.entry, item.text, req.fqcn);
    }
    case "junit-pattern":
      return checkSpringReports(loaded, req.label, req.min, (fqcn) => req.pattern.test(fqcn.slice(fqcn.lastIndexOf(".") + 1)));
    case "junit-package":
      return checkSpringReports(loaded, `${req.prefix}*`, req.min, (fqcn) => fqcn.startsWith(req.prefix));
    case "l-fixtures-check": {
      const item = loaded.get(L_FIXTURES_CHECK_LOG_PATH);
      if (!item) return [`${L_FIXTURES_CHECK_LOG_PATH}: not in evidence-index.json (missing or unindexed evidence)`];
      if (item.text === null) return [`${L_FIXTURES_CHECK_LOG_PATH}: ${item.problem ?? "unreadable"}`];
      if (item.entry.kind !== "log") return [`${L_FIXTURES_CHECK_LOG_PATH}: indexed as kind "${item.entry.kind}", expected "log"`];
      const problems: string[] = [];
      const command = (Array.isArray(ctx.index.commands) ? (ctx.index.commands as unknown[]) : []).find((c) => isObject(c) && c.name === L_FIXTURES_CHECK_COMMAND_NAME);
      if (!isObject(command)) problems.push(`the ${L_FIXTURES_CHECK_COMMAND_NAME} command is not in the evidence command list`);
      else if (command.exitCode !== 0) problems.push(`${L_FIXTURES_CHECK_COMMAND_NAME} exited ${String(command.exitCode)}`);
      if (item.entry.exitCode !== 0) problems.push(`${L_FIXTURES_CHECK_LOG_PATH}: its command exited ${String(item.entry.exitCode)}`);
      if (!item.text.includes(L_FIXTURES_CHECK_OK_LINE)) problems.push(`${L_FIXTURES_CHECK_LOG_PATH}: the log never shows "${L_FIXTURES_CHECK_OK_LINE}"`);
      return problems;
    }
    case "governance-legacy-authority": {
      const res = loadJson(loaded, GOVERNANCE_STATE_PATH, "governance");
      if ("problems" in res) return res.problems;
      const g = res.json;
      const problems: string[] = [];
      if (g.schema !== GOVERNANCE_STATE_SCHEMA) problems.push(`${GOVERNANCE_STATE_PATH}: schema is not "${GOVERNANCE_STATE_SCHEMA}"`);
      if (!Array.isArray(g.problems) || g.problems.length > 0) problems.push(`${GOVERNANCE_STATE_PATH}: the snapshot recorded problems (${JSON.stringify(g.problems ?? null)})`);
      const gov = isObject(g.migrationGovernance) ? g.migrationGovernance : null;
      const ctx2 = isObject(g.migrationContexts) ? g.migrationContexts : null;
      if (!gov || Object.keys(gov).length === 0) problems.push(`${GOVERNANCE_STATE_PATH}: no migrationGovernance entries`);
      if (!ctx2 || Object.keys(ctx2).length === 0) problems.push(`${GOVERNANCE_STATE_PATH}: no MIGRATION_CONTEXTS entries`);
      if (gov) {
        for (const ctxKey of MASKED_GOVERNANCE_ENTRIES) {
          const state = isObject(gov[ctxKey]) ? gov[ctxKey]!.migrationState : undefined;
          if (state !== "LEGACY_AUTHORITY") problems.push(`${ctxKey} migrationState is ${JSON.stringify(state ?? null)}, not "LEGACY_AUTHORITY"`);
        }
        for (const [key, value] of Object.entries(gov)) {
          const state = isObject(value) ? value.migrationState : null;
          if (state === "TARGET_AUTHORITY") problems.push(`${key} is TARGET_AUTHORITY`);
          else if (typeof state !== "string") problems.push(`${key}: migrationState is not a literal (cannot prove it is not TARGET_AUTHORITY)`);
        }
      }
      if (ctx2) {
        const tp = isObject(ctx2.assessment) ? ctx2.assessment.targetProvisioned : undefined;
        if (tp !== false) problems.push(`MIGRATION_CONTEXTS.assessment.targetProvisioned is ${JSON.stringify(tp ?? null)}, not false`);
      }
      return problems;
    }
    case "l-integrity": {
      const res = loadJson(loaded, L_INTEGRITY_PATH, "l-integrity");
      if ("problems" in res) return res.problems;
      const s = res.json;
      const problems: string[] = [];
      if (s.schema !== L_INTEGRITY_SCHEMA) problems.push(`${L_INTEGRITY_PATH}: schema is not "${L_INTEGRITY_SCHEMA}"`);
      if (s.lCommit !== W9L_COMMIT) problems.push(`${L_INTEGRITY_PATH}: lCommit is ${JSON.stringify(s.lCommit ?? null)}, not W9-L's commit ${W9L_COMMIT}`);
      if (typeof ctx.index.evidenceCommit === "string" && s.evidenceCommit !== ctx.index.evidenceCommit) problems.push(`${L_INTEGRITY_PATH}: taken at ${String(s.evidenceCommit)}, not at evidenceCommit`);
      if (s.lCommitIsAncestor !== true) problems.push(`W9-L's commit is not an ancestor of evidenceCommit`);
      if (!Array.isArray(s.problems) || s.problems.length > 0) problems.push(`${L_INTEGRITY_PATH}: ${JSON.stringify(s.problems ?? null)}`);
      const files = Array.isArray(s.files) ? (s.files as unknown[]).filter(isObject) : [];
      if (!sameSet(files.map((f) => String(f.path)), W9L_FILES)) problems.push(`${L_INTEGRITY_PATH}: the file list is not exactly W9-L's ${W9L_FILES.length} files`);
      for (const f of files) {
        if (f.unchanged !== true || !isSha256(f.atLCommitSha256) || f.atLCommitSha256 !== f.atEvidenceSha256) problems.push(`L's file ${String(f.path)} changed since W9-L's commit`);
      }
      return problems;
    }
    case "v021-v022-pinned": {
      const res = loadJson(loaded, V021_V022_PIN_PATH, "migration-pin");
      if ("problems" in res) return res.problems;
      const s = res.json;
      const problems: string[] = [];
      if (s.schema !== V021_V022_PIN_SCHEMA) problems.push(`${V021_V022_PIN_PATH}: schema is not "${V021_V022_PIN_SCHEMA}"`);
      if (typeof ctx.index.evidenceCommit === "string" && s.sourceCommit !== ctx.index.evidenceCommit) problems.push(`${V021_V022_PIN_PATH}: taken at ${String(s.sourceCommit)}, not at evidenceCommit`);
      if (!Array.isArray(s.problems) || s.problems.length > 0) problems.push(`${V021_V022_PIN_PATH}: ${JSON.stringify(s.problems ?? null)}`);
      const v021 = isObject(s.v021) ? s.v021 : null;
      const v022 = isObject(s.v022) ? s.v022 : null;
      if (s.pinned !== true || !v021 || v021.pinned !== true || !isSha256(v021.pinnedSha256) || v021.pinnedSha256 !== v021.migrationSha256) {
        problems.push("V021 is not pinned to its LF-normalised sha256 at evidenceCommit");
      }
      if (s.pinned !== true || !v022 || v022.pinned !== true || !isSha256(v022.pinnedSha256) || v022.pinnedSha256 !== v022.migrationSha256) {
        problems.push("V022 is not pinned to its LF-normalised sha256 at evidenceCommit");
      }
      return problems;
    }
    case "x-report-complete":
      return withX((x) => (x.skippedParts.length > 0 ? [`${X_REPORT_PATH}: skipped parts ${JSON.stringify(x.skippedParts)} (no skip is evidence, T11)`] : []));
    case "x-backfill":
      return withX((x) => {
        const p: string[] = [];
        const b = x.backfill;
        if (b.usersSeen < x.seeded.length) p.push(`${X_REPORT_PATH}: backfill.usersSeen = ${b.usersSeen}, expected >= ${x.seeded.length}`);
        if (b.imported !== x.eligible.length) p.push(`${X_REPORT_PATH}: backfill.imported = ${b.imported}, expected ${x.eligible.length} (every eligible learner)`);
        if (b.skippedIneligible + b.skippedNotEstablished !== x.ineligible.length) {
          p.push(`${X_REPORT_PATH}: backfill skipped = ${b.skippedIneligible + b.skippedNotEstablished}, expected ${x.ineligible.length}`);
        }
        return p;
      });
    case "x-pinning":
      return withX((x) => {
        const p: string[] = [];
        if (x.pinning.expectedCount < 487) p.push(`${X_REPORT_PATH}: pinning.expectedCount = ${x.pinning.expectedCount}, expected >= 487`);
        if (x.pinning.pinnedCount !== x.pinning.expectedCount) p.push(`${X_REPORT_PATH}: pinning.pinnedCount = ${x.pinning.pinnedCount}, expected ${x.pinning.expectedCount}`);
        return p;
      });
    case "x-attempt-routes":
      return withX((x) => {
        const p: string[] = [];
        const ar = x.attemptRoutes;
        if (ar.gradingFixturesChecked < 20) p.push(`${X_REPORT_PATH}: attemptRoutes.gradingFixturesChecked = ${ar.gradingFixturesChecked}, at least 20 required`);
        if (ar.gradingFixturesMatched !== ar.gradingFixturesChecked) p.push(`${X_REPORT_PATH}: attemptRoutes.gradingFixturesMatched = ${ar.gradingFixturesMatched}, expected ${ar.gradingFixturesChecked}`);
        if (ar.outboxValidated < 1) p.push(`${X_REPORT_PATH}: attemptRoutes.outboxValidated = ${ar.outboxValidated}, at least 1 required`);
        if (ar.keyLeakScanFindings !== 0) p.push(`${X_REPORT_PATH}: attemptRoutes.keyLeakScanFindings = ${ar.keyLeakScanFindings}, expected 0`);
        if (ar.ineligibleStartStatus !== 404) p.push(`${X_REPORT_PATH}: attemptRoutes.ineligibleStartStatus = ${ar.ineligibleStartStatus}, expected 404`);
        return p;
      });
    case "x-trend-parity":
      return withX((x) => {
        const p: string[] = [];
        if (x.trendParity.matchedUsers < x.eligible.length) p.push(`${X_REPORT_PATH}: trendParity.matchedUsers = ${x.trendParity.matchedUsers}, expected >= ${x.eligible.length}`);
        if (x.trendParity.mismatches !== 0) p.push(`${X_REPORT_PATH}: trendParity.mismatches = ${x.trendParity.mismatches}, expected 0`);
        return p;
      });
    case "x-qb-isolation":
      return withX((x) => (x.qbIsolationDenied ? [] : [`${X_REPORT_PATH}: qbIsolationDenied is false`]));
    case "r-live-clean":
      return withX((x) => {
        const run = loadParityRun(loaded, x, "live-clean");
        if ("problems" in run) return run.problems;
        return liveCleanProblems(run.view, x);
      });
  }
}

// --- docs wording check --------------------------------------------------------------------------------------------------

/** Lines of one top-level `## M<n>.` section (or `## 4G` subsection) of a markdown file. */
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

/** The text with fenced code blocks (``` … ```) replaced by empty lines (line numbers kept): diagrams state plans, not facts. */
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
const DEFER_REF = String.raw`(?:the\s+|an?\s+)?(?:production\s+)?(?:cut-?over\b|W9-EXT-[A-Z0-9-]+|EXTERNAL\b|NEEDS_HUMAN\b|external\s+gate\b)`;
const DEFERRED_PHRASE = new RegExp(String.raw`\b(?:after|once|when|until|upon|before|prior\s+to|at|in|by|via|through|under|following|pending|awaiting)\s+${DEFER_REF}|\b(?:post|pre)-cut-?over\b|→|->`, "i");
const CONDITION_BEFORE =
  /\b(?:if|unless|whether|when|once|from\s+the\s+moment|awaiting|pending|requires?|required|needs?|must|should|shall|will|would|could|can|may|might|to\s+be|expected|intended|proposed|planned|later|future|deferred|TBD|EXTERNAL|NEEDS_HUMAN)\b/i;
const CONDITION_AFTER = /^\W*(?:if|unless)\b/i;
const LEGACY_SIDE = /\blegacy\b|exams-api|\bNode\b|LEGACY_AUTHORITY/i;
const SPRING_SIDE = /\bSpring\b|platform-assessment|\btarget\b|\bshadow\b/i;
const REQUIREMENT_ROW_LABEL =
  /^[*_`\s]*(?:exit\s+gate|exit\s+criteria|gate|goal|target(?:\s+state)?|criteria|requirement|requires|plan|next(?:\s+step)?|deferred|rollback|cutover|migration|requiredEvidence|requiredInfrastructure|estimatedExecutionSteps)[*_`\s:]*$/i;
const DEFERRAL_CELL = /^\**`?(?:EXTERNAL|CARVED_OUT|NEEDS_HUMAN|DEFERRED|TBD|OPEN|PENDING|NOT_BUILT|NOT_IN_DEV_READY)`?\**$/;
const DONE_CELL = /^[*_`\s]*(?:PASS|DONE|DONE_LOCAL|DONE_LOCAL_SHADOW|CERTIFIED|EXTERNAL_CERTIFIED|COMPLETED?|CLOSED|RETIRED|MOVED|LEGACY_RETIRED|TARGET_AUTHORITY|YES|✓|✅)\b/i;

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

export function lineClaims(line: string, words: RegExp, following = "", legacyExempt = false, preceding = ""): boolean {
  if (exemptRow(line)) return false;
  for (const match of line.matchAll(words)) {
    const index = match.index ?? 0;
    const word = match[0];
    const prefix = line.slice(0, index);
    const cutBefore = lastCut(prefix);
    const clause =
      cutBefore >= 0 || preceding === "" || tableCells(line) !== null
        ? prefix.slice(cutBefore + 1)
        : `${preceding.slice(lastCut(preceding) + 1)} ${prefix}`;
    if (NEGATION.test(clause) || CONDITION_BEFORE.test(clause) || DEFERRED_PHRASE.test(clause)) continue;
    if (legacyExempt && LEGACY_SIDE.test(clause) && !SPRING_SIDE.test(clause)) continue;
    let rest = line.slice(index + word.length);
    const cut = firstCut(rest);
    rest = cut >= 0 ? rest.slice(0, cut) : `${rest} ${following}`;
    if (CONDITION_AFTER.test(rest) || DEFERRED_PHRASE.test(rest)) continue;
    return true;
  }
  return false;
}

export const ASSESSMENT_SUBJECT = /\bassessment\b|exams-api|platform-assessment|deneme|scoring\s+policy/i;
const ANY_LINE = /\S/;
export const AUTHORITY_CLAIM = /\b(?:authoritative|TARGET_AUTHORITY|authority\s+(?:has\s+)?(?:moved|transferred|switched|passed)|cut\s+over|routed\s+to\s+Spring)\b/gi;
export const CRON_SUBJECT = /\bcron\b|trend[- ]?inputs?|getCronTrendInputs|systemGetTrendInputs|trend\s+worker/i;
export const CRON_CLAIM = /\b(?:moved|re-?pointed|migrated|ported|switched|cut\s+over)\b/gi;
export const RETIRE_SUBJECT = /exams-api/i;
export const RETIRE_CLAIM = /\b(?:retired|decommissioned|shut\s+down|LEGACY_RETIRED)\b/gi;
export const HUM_SUBJECT = /W9-HUM-[A-Z0-9-]+|W9-OWN-1|W3-OWN-2|Learning\s+fold|review\s+projection|attempt\s+blueprint|trend\s+tie-?break/i;
export const HUM_CLAIM = /\b(?:decided|closed|validated|signed[ -]off|approved|finali[sz]ed|ratified|settled|resolved|done|completed?)\b/gi;
const HUM_DONE = /W9-HUM-[A-Z0-9-]+\W{0,6}(?:done|closed|resolved|completed?|signed|obtained|granted|approved|decided|passed|PASS)\b/i;

interface ClaimRule {
  what: string;
  subject: RegExp;
  words: RegExp;
  legacyExempt?: boolean;
}

export const CLAIM_RULES: readonly ClaimRule[] = [
  { what: "Assessment authority (moved / authoritative)", subject: ANY_LINE, words: AUTHORITY_CLAIM, legacyExempt: true },
  { what: "the Assessment trend cron moved", subject: CRON_SUBJECT, words: CRON_CLAIM },
  { what: "exams-api retired", subject: RETIRE_SUBJECT, words: RETIRE_CLAIM },
];

export const FIXED_STATUS_ROWS: ReadonlyArray<{ label: RegExp; name: string; status: "EXTERNAL" | "CARVED_OUT" }> = [
  { label: /^[*_`\s]*authoritative,?\s*(?:new\s+attempts\s+routed)?[*_`\s]*$/i, name: "Authoritative", status: "EXTERNAL" },
  { label: /^[*_`\s]*(?:trend\s+)?cron\s+(?:moved|re-?pointed)[*_`\s]*$/i, name: "Trend cron moved", status: "EXTERNAL" },
  { label: /^[*_`\s]*exams-api`?\s+retired[*_`\s]*$/i, name: "exams-api retired", status: "EXTERNAL" },
  { label: /^[*_`\s]*learning\s+fold[*_`\s]*$/i, name: "Learning fold", status: "CARVED_OUT" },
];

function fixedStatusRowFinding(line: string): string | null {
  const cells = tableCells(line);
  if (!cells || cells.length < 2) return null;
  const row = FIXED_STATUS_ROWS.find((r) => r.label.test(cells[0]!));
  if (!row) return null;
  const status = cells[1]!.replace(/[*`\s]/g, "");
  if (status === row.status && !cells.some((c) => DONE_CELL.test(c))) return null;
  return `the §5 row "${row.name}" must read ${row.status} and report nothing done (status cell "${cells[1]!}")`;
}

function wrappedPreceding(lines: readonly string[], i: number): string {
  if (i <= 0) return "";
  const line = lines[i]!;
  const prev = lines[i - 1]!;
  if (/^\s*(?:[-*+#>]|\d+\.|[|]|$)/.test(line)) return "";
  const prevTrim = prev.trim();
  if (prevTrim === "" || /^\s*(?:#|>|\|)/.test(prev) || /[.;:!?]$/.test(prevTrim)) return "";
  return prev;
}

function scanLines(label: string, rawLines: readonly string[], findings: string[]): void {
  const lines = withoutCodeFences(rawLines);
  lines.forEach((line, i) => {
    const next = lines[i + 1] ?? "";
    const prev = wrappedPreceding(lines, i);
    const fixed = fixedStatusRowFinding(line);
    if (fixed) findings.push(`${label} line ${i + 1}: ${fixed}: ${line.trim().slice(0, 200)}`);
    for (const rule of CLAIM_RULES) {
      if (rule.subject.test(line) && lineClaims(line, rule.words, next, rule.legacyExempt === true, prev)) {
        findings.push(`${label} line ${i + 1}: claims ${rule.what}: ${line.trim().slice(0, 200)}`);
      }
    }
    if (HUM_SUBJECT.test(line) && (HUM_DONE.test(line) || lineClaims(line.replace(/W9-HUM-[A-Z0-9-]+/g, "W9HUM").replace(/W[39]-OWN-[0-9]+/g, "OWNITEM"), HUM_CLAIM, next, false, prev))) {
      findings.push(`${label} line ${i + 1}: marks a W9-HUM-* / carved-out item decided: ${line.trim().slice(0, 200)}`);
    }
  });
}

/** The roadmap lines the check reads: all of §M22 and §M23, and the Assessment lines of §M30 / §M31 / §M33 / §M42. */
export function roadmapAssessmentLines(roadmapText: string): {
  m22: string[];
  m23: string[];
  m30: string[];
  m31: string[];
  m33: string[];
  m42: string[];
} {
  const keepAssessment = (lines: string[]) => lines.map((l) => (ASSESSMENT_SUBJECT.test(l) ? l : ""));
  return {
    m22: markdownSection(roadmapText, /^## M22\b/),
    m23: markdownSection(roadmapText, /^## M23\b/),
    m30: keepAssessment(markdownSection(roadmapText, /^## M30\b/)),
    m31: keepAssessment(markdownSection(roadmapText, /^## M31\b/)),
    m33: keepAssessment(markdownSection(roadmapText, /^## M33\b/)),
    m42: keepAssessment(markdownSection(roadmapText, /^## M42\b/)),
  };
}

export const CLOSURE_DEV_READY = /DEV_READY\(9\)/;
export const CLOSURE_NON_AUTHORITATIVE = /non-authoritative|not authoritative/i;

export function checkDocs(roadmapText: string | null, closureText: string | null, deferredText: string | null, mode: "full" | "final"): DocsCheckResult {
  const findings: string[] = [];
  const checked: string[] = [];
  if (roadmapText === null) findings.push(`${ROADMAP_PATH} is missing`);
  else {
    checked.push(ROADMAP_PATH);
    const { m22, m23, m30, m31, m33, m42 } = roadmapAssessmentLines(roadmapText);
    if (m22.length === 0) findings.push(`${ROADMAP_PATH}: no "## M22" section`);
    if (m23.length === 0) findings.push(`${ROADMAP_PATH}: no "## M23" section`);
    if (m31.length === 0) findings.push(`${ROADMAP_PATH}: no "## M31" section`);
    if (m33.length === 0) findings.push(`${ROADMAP_PATH}: no "## M33" section`);
    scanLines("§M22", m22, findings);
    scanLines("§M23", m23, findings);
    scanLines("§M30", m30, findings);
    scanLines("§M31", m31, findings);
    scanLines("§M33", m33, findings);
    scanLines("§M42", m42, findings);
  }
  if (closureText === null) {
    if (mode === "final") findings.push(`${CLOSURE_PATH} is missing`);
  } else {
    checked.push(CLOSURE_PATH);
    const lines = closureText.split(/\r?\n/);
    scanLines("WAVE9_CLOSURE.md", lines, findings);
    if (mode === "final") {
      if (!lines.some((l) => CLOSURE_DEV_READY.test(l))) findings.push(`${CLOSURE_PATH}: no DEV_READY(9) line`);
      if (!lines.some((l) => CLOSURE_NON_AUTHORITATIVE.test(l))) findings.push(`${CLOSURE_PATH}: no statement that DEV_READY(9) is non-authoritative`);
    }
  }
  if (deferredText === null) {
    if (mode === "final") findings.push(`${DEFERRED_GATES_PATH} is missing`);
  } else {
    const s4g = markdownSection(deferredText, /^## 4G\b/);
    if (s4g.length === 0) {
      if (mode === "final") findings.push(`${DEFERRED_GATES_PATH}: no "## 4G" section`);
    } else {
      checked.push(`${DEFERRED_GATES_PATH}#4G`);
      scanLines("DEFERRED_EXTERNAL_GATES.md §4G", s4g, findings);
    }
  }
  return { mode, checked, findings };
}

// --- global evidence findings ----------------------------------------------------------------------------------------------

/** A skip-guard marker (`[name] SKIPPED`) or a Maven reactor line for a skipped module. */
export const SKIPPED_LINE = /\[[A-Za-z0-9_.:-]+\] SKIPPED\b|^\[INFO\] .+ SKIPPED\s*$/m;

function globalEvidenceFindings(index: Json, loaded: Loaded): string[] {
  const findings: string[] = [];
  const xRes = loadXReport(loaded);
  const citing = (rel: string): ParityRunRole[] => ("x" in xRes ? PARITY_RUN_ROLES.filter((role) => xRes.x.parityRuns[role] === rel) : []);
  for (const [rel, item] of loaded) {
    if (typeof item.entry.skipped === "number" && item.entry.skipped > 0) findings.push(`${rel}: skipped = ${item.entry.skipped}`);
    if (item.text === null) continue;
    if (item.entry.kind === "log" && SKIPPED_LINE.test(item.text)) findings.push(`${rel}: the captured log has a SKIPPED line (${SKIPPED_LINE.exec(item.text)![0].trim()})`);
    if (item.entry.kind === "vitest-json") {
      try {
        const vr = parseVitestReport(item.text);
        if (vr.numPendingTests > 0 || vr.numTodoTests > 0) {
          findings.push(`${rel}: numPendingTests = ${vr.numPendingTests}, numTodoTests = ${vr.numTodoTests} (skipped evidence)`);
        }
        if (vr.skipped > 0 && !(typeof item.entry.skipped === "number" && item.entry.skipped > 0)) {
          findings.push(`${rel}: skipped = ${vr.skipped} (not recorded in the index)`);
        }
      } catch {
        /* unparsable reports fail where they are cited */
      }
    }
    if (item.entry.kind === "surefire-xml" || item.entry.kind === "failsafe-xml") {
      try {
        const c = countsFor(item.entry.kind, item.text);
        if (c.skipped !== null && c.skipped > 0 && !(typeof item.entry.skipped === "number" && item.entry.skipped > 0)) {
          findings.push(`${rel}: skipped = ${c.skipped} (not recorded in the index)`);
        }
      } catch {
        /* unparsable reports fail where they are cited */
      }
    }
    if (item.entry.kind === "parity-report") {
      try {
        const res = parseParityReport(rel, JSON.parse(item.text) as Json);
        if ("problems" in res) findings.push(...res.problems);
        else {
          if (res.view.verdict === "NO_COMPARABLE_LEARNERS") findings.push(`${rel}: R verdict NO_COMPARABLE_LEARNERS`);
          else if (res.view.verdict !== "CLEAN") findings.push(`${rel}: R verdict ${res.view.verdict}, expected CLEAN`);
          if (res.view.verdict === "CLEAN" && (res.view.checks.historical || res.view.checks.trend) && res.view.comparedUsers === 0) {
            findings.push(`${rel}: a CLEAN R report with comparedUsers = 0`);
          }
          const roles = citing(rel);
          if (roles.length === 0) findings.push(`${rel}: an indexed R report that no W9-X parityRuns role cites`);
          else if (roles.length > 1) findings.push(`${rel}: cited by more than one parityRuns role (${roles.join(", ")})`);
        }
      } catch {
        findings.push(`${rel}: not JSON`);
      }
    }
  }
  const logs = new Set([...loaded.values()].filter((l) => l.entry.kind === "log").map((l) => l.entry.path));
  for (const command of Array.isArray(index.commands) ? (index.commands as unknown[]) : []) {
    const log = isObject(command) && typeof command.log === "string" ? command.log : null;
    if (!log || !logs.has(log)) findings.push(`evidence command ${String(isObject(command) ? command.name : command)} has no kind "log" entry`);
  }
  return findings;
}

// --- the gate ------------------------------------------------------------------------------------------------------------

export interface GateOptions {
  /** Absolute path of `evidence-index.json`; the evidence directory is its directory. */
  indexPath: string;
  git: GitPort;
  /** Roadmap / closure / deferred-gates text (null = missing); the wording check runs in `full` mode. */
  docs: { roadmap: string | null; closure: string | null; deferred: string | null };
  items?: readonly GateItemDefinition[];
}

function evaluateItems(items: readonly GateItemDefinition[], current: boolean, staleReasons: string[], index: Json, loaded: Loaded): GateItemResult[] {
  const x = loadXReport(loaded);
  const results: GateItemResult[] = items.map((def) => {
    const evidence = [...new Set(def.requirements.flatMap(requirementPaths))];
    const findings = def.requirements.flatMap((req) => checkRequirement(req, { index, loaded, x }));
    if (def.disposition !== "PASS" && (def.reason === undefined || def.reason.trim() === "")) findings.push(`${def.disposition} needs a reason`);
    if (def.disposition !== "PASS" && (def.owner === undefined || def.owner.trim() === "")) findings.push(`${def.disposition} needs an owner`);
    if ((def.disposition === "PASS" || def.disposition === "DONE_LOCAL" || def.disposition === "DONE_LOCAL_SHADOW") && def.requirements.length === 0) {
      findings.push("the item names no evidence");
    }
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
      reason = `${def.id} is never PASS (owner ${def.owner ?? "-"}, expected ${W9_GATE_ITEMS.find((i) => i.id === def.id)?.disposition ?? "a non-PASS disposition"})`;
      findings.push(reason);
    }
    return { id: def.id, title: def.title, roadmap: def.roadmap, status, owner: def.owner ?? null, reason, evidence, findings };
  });
  const ids = new Set(items.map((i) => i.id));
  if (ids.size !== items.length) {
    results.push({ id: "item-list", title: "Gate item list", roadmap: "-", status: "FAIL", owner: null, reason: "duplicate gate item ids", evidence: [], findings: ["duplicate gate item ids"] });
  }
  for (const required of REQUIRED_ITEM_IDS) {
    if (!ids.has(required)) results.push({ id: required, title: `Required item ${required}`, roadmap: "-", status: "FAIL", owner: null, reason: `required gate item ${required} is missing`, evidence: [], findings: [`required gate item ${required} is missing`] });
  }
  return results;
}

function emptyReport(indexPath: string, reason: string, items: readonly GateItemDefinition[], docs: DocsCheckResult): GateReport {
  return {
    gate: GATE_ID,
    gateVersion: GATE_VERSION,
    verdict: "FAIL",
    failedItems: items.map((i) => i.id),
    indexPath: toPosix(indexPath),
    indexSha256: null,
    evidenceCommit: null,
    headCommit: null,
    identity: { current: false, reasons: [reason] },
    evidenceFindings: [],
    postEvidenceDiff: [],
    docs,
    items: items.map((i) => ({ id: i.id, title: i.title, roadmap: i.roadmap, status: "FAIL", owner: i.owner ?? null, reason: `evidence not current: ${reason}`, evidence: i.requirements.flatMap(requirementPaths), findings: [] })),
  };
}

export function evaluateAssessmentReadinessGate(options: GateOptions): GateReport {
  const items = options.items ?? W9_GATE_ITEMS;
  const { indexPath, git } = options;
  const docs = checkDocs(options.docs.roadmap, options.docs.closure, options.docs.deferred, "full");
  if (!fs.existsSync(indexPath)) return emptyReport(indexPath, `${INDEX_FILE_NAME} is missing (${toPosix(indexPath)})`, items, docs);
  const indexBytes = fs.readFileSync(indexPath);
  const indexSha256 = sha256Hex(indexBytes);
  let index: Json;
  try {
    const parsed = JSON.parse(indexBytes.toString("utf8")) as unknown;
    if (!isObject(parsed)) throw new Error("not an object");
    index = parsed;
  } catch {
    return { ...emptyReport(indexPath, `${INDEX_FILE_NAME} is not a JSON object`, items, docs), indexSha256 };
  }
  const evidenceDir = path.dirname(indexPath);
  const reasons: string[] = [];

  // --- index shape ---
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
  if (!Array.isArray(index.commands) || index.commands.length === 0) reasons.push("the evidence command list is missing");
  else {
    for (const command of index.commands as unknown[]) {
      const c = isObject(command) ? command : {};
      if (c.exitCode !== 0) reasons.push(`evidence command ${String(c.name)} exited ${String(c.exitCode)}`);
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
  const evidenceFindings = globalEvidenceFindings(index, loaded);
  const results = evaluateItems(items, current, reasons, index, loaded);
  const failedItems = results.filter((r) => r.status === "FAIL").map((r) => r.id);
  const verdict = current && evidenceFindings.length === 0 && failedItems.length === 0 && docs.findings.length === 0 ? "PASS" : "FAIL";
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
    evidenceFindings,
    postEvidenceDiff,
    docs,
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

function readOrNull(abs: string): string | null {
  return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
}

function main(argv: readonly string[]): number {
  for (const flag of ["--index", "--out"]) {
    if (argv.includes(flag) && !arg(argv, flag)) {
      process.stderr.write(`assessment-readiness-gate: ${flag} needs a value\n`);
      return 2;
    }
  }
  const roadmap = readOrNull(path.join(REPO_ROOT, ROADMAP_PATH));
  const closure = readOrNull(path.join(REPO_ROOT, CLOSURE_PATH));
  const deferred = readOrNull(path.join(REPO_ROOT, DEFERRED_GATES_PATH));
  let json: string;
  let pass: boolean;
  if (argv.includes("--docs-only")) {
    const docs = checkDocs(roadmap, closure, deferred, "final");
    pass = docs.findings.length === 0;
    json = `${JSON.stringify({ gate: GATE_ID, gateVersion: GATE_VERSION, mode: "docs-only", verdict: pass ? "PASS" : "FAIL", docs }, null, 2)}\n`;
  } else {
    const indexPath = path.resolve(REPO_ROOT, arg(argv, "--index") ?? `${EVIDENCE_DIR_REL}/${INDEX_FILE_NAME}`);
    const report = evaluateAssessmentReadinessGate({ indexPath, git: realGit(REPO_ROOT), docs: { roadmap, closure, deferred } });
    pass = report.verdict === "PASS";
    json = `${JSON.stringify(report, null, 2)}\n`;
  }
  const out = arg(argv, "--out");
  if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
  process.stdout.write(json);
  return pass ? 0 : 1;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w9/assessment-readiness-gate.ts")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`assessment-readiness-gate: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
