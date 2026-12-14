/**
 * W8-G (WAVE8_EXECUTION_BRIEF §5 "W8-G"; MIGRATION_ROADMAP §M21, §M31, §M33 Planner rows) — the Wave 8 Planner
 * readiness gate (DEV_READY(8), local and non-authoritative).
 *
 * Reads ONLY `evidence-index.json` (written by `scripts/w8/collect-evidence.ts`, the single evidence run) and the files
 * it lists — every listed file's sha256 is re-verified, a file that is not in the index is never read — plus the roadmap
 * (§M21, the Planner rows of §M31 / §M33), `docs/architecture/WAVE8_CLOSURE.md` and `DEFERRED_EXTERNAL_GATES.md` §4F for
 * the wording check (`--docs-only` runs that check alone). It emits one gate JSON with an item per §5 table row:
 *
 *   PASS          — only for an evidence-backed item whose every requirement is met;
 *   DONE_LOCAL    — proven locally only (the real-data / production half is an external gate); never PASS;
 *   CARVED_OUT    — a later-wave obligation (`W8-OWN-*`) or a NEEDS_HUMAN decision (`W8-HUM-*`); never PASS;
 *   EXTERNAL      — an external gate (`W8-EXT-*`); never PASS;
 *   INFORMATIONAL — counts that are never drift (T11 `restDayResets`, `LEGACY_LEDGER_ANOMALY`, post-seal rows, parked
 *                   learners), mapped to their external gate; never PASS;
 *   FAIL          — anything unmet. Verdict PASS iff the evidence is current, no global evidence finding exists, no item
 *                   FAILs and the wording check is clean.
 *
 * The gate fails on (§5 W8-G): `skipped > 0` or a missing log; stale evidence; a K verdict ≠ CLEAN or `compared = 0`;
 * X's compared set ≠ its attributed set; `planner` ≠ `LEGACY_AUTHORITY`, or any `TARGET_AUTHORITY`; W3-F red; L's files
 * changed since L's commit; a doc line claiming authority, cron moved, retirement, or a `W8-HUM-*` item decided.
 *
 * Evidence identity ("stale"; W7-G rule, masks adapted): the evidence is current iff
 *  (1) the index's `porcelainAtStart` and `porcelainAtEnd` list nothing outside `docs/**` (and every command exited 0);
 *  (2) every indexed file's sha256 matches;
 *  (3) the post-evidence diff (`git diff --name-only <evidenceCommit> HEAD`, plus uncommitted and untracked working-tree
 *      changes) lists only `docs/**`, `*.md` and W8-O's three registry files, each accepted only when its AST-masked
 *      print is byte-identical at `evidenceCommit` and at HEAD / in the working tree:
 *        - `scripts/check-core-runtime-boundaries.ts`: `currentAuthority` and `notes` of the `planner`
 *          `migrationGovernance` entry (only that entry) replaced by `""`;
 *        - `src/test/architecture-boundaries.test.ts`: the closure-coupling `it(...)` call replaced by an empty statement
 *          (the unique `it` directly in `describe("M8 migration governance state machine", …)` whose title matches
 *          `^keeps the Wave .* governance notes truthful`; zero / several matches or a changed describe title → stale);
 *        - `src/lib/migration/contexts.ts`: printed with `removeComments: true`.
 *
 * Usage:
 *   npx tsx scripts/w8/planner-readiness-gate.ts [--index <evidence-index.json>] [--out <gate.json>]
 *   npx tsx scripts/w8/planner-readiness-gate.ts --docs-only      # the wording check alone (after W8-O)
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
  K_FINDING_CHECKS,
  L_INTEGRITY_PATH,
  L_INTEGRITY_SCHEMA,
  NOT_COMPARED_REASONS,
  PARITY_REPORT_ID,
  PARITY_RUN_ROLES,
  PARITY_VERDICTS,
  Q_CHECK_COMMAND_NAME,
  Q_CHECK_LOG_PATH,
  Q_CHECK_OK_LINE,
  REPO_ROOT,
  V020_PIN_PATH,
  V020_PIN_SCHEMA,
  VITEST_EVIDENCE,
  W8L_COMMIT,
  W8L_FILES,
  W8X_REPORT_SCHEMA,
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
  type ParityCheck,
  type ParityRunRole,
  type SpringModule,
  type SpringReport,
  type VitestEvidenceSpec,
} from "./collect-evidence";

export { maskArchitectureBoundariesTest, maskContexts, realGit, type GitPort, type MaskResult };

export const GATE_ID = "w8-planner-readiness";
export const GATE_VERSION = 1;
export const ARCHITECTURE_TEST_PATH = "src/test/architecture-boundaries.test.ts";
export { BOUNDARY_SCRIPT_PATH, CONTEXTS_PATH };
export const MASKED_GOVERNANCE_ENTRY = "planner";
export const MASKED_GOVERNANCE_FIELDS = ["currentAuthority", "notes"] as const;
export const ROADMAP_PATH = "docs/architecture/MIGRATION_ROADMAP.md";
export const CLOSURE_PATH = "docs/architecture/WAVE8_CLOSURE.md";
export const DEFERRED_GATES_PATH = "docs/architecture/DEFERRED_EXTERNAL_GATES.md";
export const X_SKIPPED_MARKER = "[w8-planner-shadow-e2e] SKIPPED";

// ---------------------------------------------------------------------------------------------------------------------
// AST masks for W8-O's three registry files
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

/** `scripts/check-core-runtime-boundaries.ts` with `currentAuthority` / `notes` of the `planner` entry (only) blanked. */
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
      reasons.push(`post-evidence change outside docs/**, *.md and the W8-O registry rows: ${file}`);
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
      else if (current.printed !== base.printed) reasons.push(`${file} changed outside the W8-O-owned rows (${label} vs evidenceCommit)`);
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
  /** The W8-Q `--check` command exited 0, its log is indexed and shows the generator's up-to-date line. */
  | { kind: "q-check" }
  | { kind: "governance-legacy-authority" }
  | { kind: "l-integrity" }
  | { kind: "v020-pinned" }
  | { kind: "x-report-complete" }
  | { kind: "x-backfill" }
  | { kind: "x-learner-home" }
  | { kind: "x-relay-disabled" }
  | { kind: "x-classified" }
  /** K's live run: CLEAN, compared = X's attributed set, parked = X's NoBaseline / INELIGIBLE learners, lagging 0, every K check (POSITION, SHADOW, checks 1–5) CLEAN. */
  | { kind: "k-live-clean" }
  /** K's live run: check `check` is CLEAN and no learner carries a finding of it. */
  | { kind: "k-live-check"; check: ParityCheck }
  /** The bite: the superuser-corrupted mirror row reads DRIFT with an ACTIVE_STATE finding. */
  | { kind: "k-corrupted-mirror-drift" };

export type ItemDisposition = "PASS" | "DONE_LOCAL" | "CARVED_OUT" | "EXTERNAL" | "INFORMATIONAL";
export type ItemStatus = ItemDisposition | "FAIL";

export interface GateItemDefinition {
  id: string;
  title: string;
  /** Which roadmap / §5 row(s) the item stands for. */
  roadmap: string;
  /** The status a fully evidenced item takes. Only `PASS` items may ever be PASS. */
  disposition: ItemDisposition;
  /** `W8-OWN-*` / `W8-HUM-*` / `W8-EXT-*` for non-PASS dispositions. */
  owner?: string;
  /** Why the item is not PASS (non-PASS dispositions; must be non-empty). */
  reason?: string;
  requirements: readonly Requirement[];
}

const PLN: SpringModule = "platform-planner";
const APP: SpringModule = "platform-app";
const FND: SpringModule = "platform-foundation";
const X_FILE = (() => {
  const spec = VITEST_EVIDENCE.find((s) => s.name === "w8-planner-shadow-e2e");
  if (!spec) throw new Error("W8-G: w8-planner-shadow-e2e is not in VITEST_EVIDENCE");
  return spec.file;
})();

const vitest = (...names: string[]): Requirement[] => names.map((name) => ({ kind: "vitest", name }));
const failsafe = (module: SpringModule, ...fqcns: string[]): Requirement[] => fqcns.map((fqcn) => ({ kind: "junit-class", module, report: "failsafe", fqcn }));
const surefire = (module: SpringModule, ...fqcns: string[]): Requirement[] => fqcns.map((fqcn) => ({ kind: "junit-class", module, report: "surefire", fqcn }));
const X_E2E: Requirement[] = [
  { kind: "vitest", name: "w8-planner-shadow-e2e" },
  { kind: "log-clean", name: "w8-planner-shadow-e2e", forbidden: X_SKIPPED_MARKER, mustShow: X_FILE },
  { kind: "x-report-complete" },
];
const PKG = "dev.kpssos.platform.planner";

export const W8_GATE_ITEMS: readonly GateItemDefinition[] = [
  // --- fences, governance, frozen inputs ---------------------------------------------------------------------------
  {
    id: "w3f-fence-green",
    title: "The W3-F Preparation fence is green (its only Wave 8 edit is W8-C's allow-list entries)",
    roadmap: "§M21 precondition (D-W8-3): W3-F fence unchanged while planner is LEGACY_AUTHORITY",
    disposition: "PASS",
    requirements: [...vitest("selected-preparation-contract"), ...surefire(APP, "dev.kpssos.platform.PreparationTransportFenceTest")],
  },
  {
    id: "planner-legacy-authority",
    title: "planner stays LEGACY_AUTHORITY, targetProvisioned false, no context is TARGET_AUTHORITY",
    roadmap: "§M21 / M8 governance: no authority moved in Wave 8 (T1, D-W8-1)",
    disposition: "PASS",
    requirements: [{ kind: "governance-legacy-authority" }],
  },
  {
    id: "w8l-golden-unchanged",
    title: "W8-L's legacy golden and call inventory are unchanged since W8-L's commit and green",
    roadmap: "§3.4a: L's golden re-runs unmodified; planner.day.changed output byte-unchanged (T4)",
    disposition: "PASS",
    requirements: [{ kind: "l-integrity" }, ...vitest("w8-planner-legacy-golden", "w8-planner-call-inventory")],
  },
  {
    id: "v020-frozen",
    title: "V020 is pinned (before the evidence run) and every historical migration unmodified",
    roadmap: "§M21 module + schema (V020, T2); §3.4a 'the V020 pin is committed before the EV'",
    disposition: "PASS",
    requirements: [
      { kind: "v020-pinned" },
      ...surefire(FND, "dev.kpssos.platform.foundation.migration.MigrationHistoryImmutabilityTest"),
      ...failsafe(PLN, `${PKG}.PlannerSchemaIT`),
    ],
  },
  {
    id: "module-schema-role-split",
    title: "Spring Planner module, schema planner and the app / backfill role split (W8-A)",
    roadmap: "§5 'Module + schema/role split' — PASS (local), evidence A",
    disposition: "PASS",
    requirements: [
      ...failsafe(PLN, `${PKG}.PlannerSchemaIT`, `${PKG}.PlannerPrivilegeIT`),
      ...surefire(PLN, `${PKG}.PlannerArchTest`),
      ...failsafe(APP, "dev.kpssos.platform.app.it.PlannerDefaultBootIT", "dev.kpssos.platform.app.it.PlannerAppIT"),
      ...surefire(APP, "dev.kpssos.platform.PlannerCompositionSeamBiteTest", "dev.kpssos.platform.SpringFoundationBoundaryTest"),
    ],
  },
  {
    id: "spring-planner-suite",
    title: "Every Planner*IT and Wave8*IT passed (no skip)",
    roadmap: "§M21 Spring Planner module (T16 Spring evidence)",
    disposition: "PASS",
    requirements: [
      { kind: "junit-pattern", label: "Planner*IT", pattern: /^Planner\w*IT$/, min: 7 },
      { kind: "junit-pattern", label: "Wave8*IT", pattern: /^Wave8\w*IT$/, min: 2 },
    ],
  },
  // --- contracts, baseline, producer, relay ---------------------------------------------------------------------------
  {
    id: "planner-contracts",
    title: "Planner fact, row-digest and baseline contracts (W8-C)",
    roadmap: "§M21 shadow from planner.* facts: contracts first (T13)",
    disposition: "PASS",
    requirements: vitest("planner-program-day-state-changed-contract", "planner-task-state-changed-contract", "planner-row-digest", "planner-baseline-snapshot"),
  },
  {
    id: "baseline-snapshot-watermark",
    title: "Legacy baseline route at a watermark (REPEATABLE READ pages, stream positions), ceiling, legacy values (W8-B)",
    roadmap: "§M21 active plan state: backfill snapshot + watermark (T6)",
    disposition: "PASS",
    requirements: vitest(
      "planner-legacy-values",
      "planner-baseline-route",
      "planner-baseline-ceiling",
      "planner-baseline.live-pg",
      "w8-learner-home-unaffected",
      "planner-baseline-caller-ceiling",
      "planner-day-source-producer",
      "planner-cutover",
    ),
  },
  {
    id: "producer-facts-in-transaction",
    title: "All 8 planner-api writers emit gapless planner facts in-transaction, recorded inputs, T4 order (W8-P)",
    roadmap: "§M21 shadow from planner.* facts: live-tail producer (T4)",
    disposition: "PASS",
    requirements: vitest("planner-fact-producer", "planner-fact-legacy-values", "planner-fact-write-path-scan", "planner-fact-producer.live-pg"),
  },
  {
    id: "platform-relay",
    title: "planner-api → platform_event_backbone relay, off by default (W8-T)",
    roadmap: "§M21 shadow from planner.* facts: transport (T5)",
    disposition: "PASS",
    requirements: vitest("platform-outbox-relay", "platform-relay-config", "platform-outbox-relay.live-pg", "planner-day-source-relay"),
  },
  // --- deterministic logic -----------------------------------------------------------------------------------------------
  {
    id: "java-legacy-ports",
    title: "Bit-exact Java ports of the legacy decisions match every W8-Q corpus case and W8-L's golden (W8-D)",
    roadmap: "§M21 Determinism (T10, D-W8-4)",
    disposition: "PASS",
    requirements: [
      { kind: "q-check" },
      ...vitest("planner-differential-corpus"),
      ...surefire(PLN, `${PKG}.domain.legacy.LegacyCorpusTest`, `${PKG}.domain.legacy.LegacyGoldenReplayTest`, `${PKG}.domain.digest.PlannerRowDigestGoldenTest`, `${PKG}.domain.digest.BaselineRowStatesGoldenTest`),
    ],
  },
  {
    id: "deterministic-program-output",
    title: "Deterministic program output: ProgramSliceV1 equals the W8-Q corpus (K check 4)",
    roadmap: "§5 'Deterministic program output' — PASS (function-level), evidence Q, D, K4",
    disposition: "PASS",
    requirements: [{ kind: "q-check" }, ...vitest("planner-differential-corpus"), ...surefire(PLN, `${PKG}.domain.program.ProgramSliceV1Test`), ...X_E2E, { kind: "k-live-check", check: "PROGRAM_OUTPUT" }],
  },
  {
    id: "decision-replay",
    title: "Every recorded carryInput / reconcileInput re-decided by the Java ports equals the legacy post-state (K check 5)",
    roadmap: "§M21 Determinism: replay exact inside the Planner stream (T4, T10)",
    disposition: "PASS",
    requirements: [...surefire(PLN, `${PKG}.domain.legacy.LegacyCorpusTest`), ...X_E2E, { kind: "k-live-check", check: "DECISION_REPLAY" }],
  },
  // --- migration, ledger, sealed history, shadow ---------------------------------------------------------------------------
  {
    id: "active-state-migrated",
    title: "Active plan state migrated locally, keyed (preparation_id, date, task) (E backfill, K check 1, X)",
    roadmap: "§5 'Active state migrated, (preparation_id, date, task)' — DONE_LOCAL, evidence E, K1, X",
    disposition: "DONE_LOCAL",
    owner: "W8-EXT-PROD-BACKFILL",
    reason: "Proven on the local evidence run only; real learners, K CLEAN and parked learners dispositioned are W8-EXT-PROD-BACKFILL.",
    requirements: [
      ...failsafe(PLN, `${PKG}.persistence.PlannerStoresIT`, `${PKG}.backfill.PlannerBackfillIT`),
      ...surefire(PLN, `${PKG}.backfill.PlannerBackfillIntegrityTest`),
      ...failsafe(APP, "dev.kpssos.platform.app.it.Wave8CompositionAppIT"),
      ...X_E2E,
      { kind: "x-backfill" },
      { kind: "k-live-clean" },
      { kind: "k-live-check", check: "ACTIVE_STATE" },
      { kind: "k-corrupted-mirror-drift" },
    ],
  },
  {
    id: "carryover-parity",
    title: "Carryover parity in = out: Spring and legacy ledgers set-equal (link kinds included), rest-day links REST_DAY in both",
    roadmap: "§5 'Carryover parity in = out, before and after' — PASS (local), evidence D, K2, X (T11)",
    disposition: "PASS",
    requirements: [...surefire(PLN, `${PKG}.domain.ledger.CarryLedgerTest`, `${PKG}.domain.legacy.LegacyGoldenReplayTest`), ...X_E2E, { kind: "k-live-check", check: "LEDGER" }, { kind: "x-classified" }],
  },
  {
    id: "sealed-history-intact",
    title: "Sealed-day history intact: one record per sealed day, post-seal changes classified, never drift (T7, F, K check 3, X)",
    roadmap: "§5 'Sealed-day history intact' — PASS (local), evidence T7, F, K3, X",
    disposition: "PASS",
    requirements: [{ kind: "junit-package", prefix: `${PKG}.shadow.`, min: 1 }, ...X_E2E, { kind: "k-live-check", check: "SEALED_HISTORY" }, { kind: "x-classified" }],
  },
  {
    id: "sealed-day-enforcement",
    title: "Whether Spring rejects post-seal edits after cutover",
    roadmap: "§5 'Sealed-day history intact' — enforcement NEEDS_HUMAN (C7, T7)",
    disposition: "CARVED_OUT",
    owner: "W8-HUM-SEALED-DAY-POLICY",
    reason: "C7: legacy does not enforce sealed days; Wave 8 mirrors post-seal changes exactly. The post-cutover policy is a human decision.",
    requirements: [],
  },
  {
    id: "shadow-from-planner-facts",
    title: "Shadow from planner.* facts: producer → relay → backbone → shadow consumer, K live run CLEAN (P, T, F, X)",
    roadmap: "§5 'Shadow from planner.* facts' — PASS (local), evidence P, T, F, X",
    disposition: "PASS",
    requirements: [
      ...vitest("planner-fact-producer", "platform-outbox-relay.live-pg"),
      { kind: "junit-package", prefix: `${PKG}.shadow.`, min: 1 },
      ...X_E2E,
      { kind: "k-live-clean" },
    ],
  },
  {
    id: "composition-off-by-default",
    title: "platform-app composition: no planner bean or runner without the flags; backfill against C's golden (W8-H)",
    roadmap: "§M21 composition (T12); §3.6 local rollback item 1",
    disposition: "PASS",
    requirements: [
      ...failsafe(APP, "dev.kpssos.platform.app.it.Wave8CompositionAppIT", "dev.kpssos.platform.app.it.Wave8DefaultBootIT"),
      { kind: "junit-pattern", label: "Wave8CompositionPackagesNotEmptyTest", pattern: /^Wave8CompositionPackagesNotEmptyTest$/, min: 1 },
    ],
  },
  {
    id: "reconciliation-parity-cli",
    title: "§M33 Planner reconciliation: parity CLI, independent TS recomputation, the corrupted-mirror bite reads DRIFT (W8-K)",
    roadmap: "§M33 Planner row (carryover accounting, sealed history, active state, program output)",
    disposition: "PASS",
    requirements: [
      ...failsafe(APP, "dev.kpssos.platform.app.planner.parity.PlannerParityCliIT"),
      { kind: "junit-package", prefix: `${PKG}.parity.`, min: 1 },
      ...vitest("w8-planner-reconciliation-independent"),
      ...X_E2E,
      { kind: "k-live-clean" },
      { kind: "k-corrupted-mirror-drift" },
    ],
  },
  {
    id: "x-compared-is-attributed",
    title: "X's compared set is exactly its attributed set; NoBaseline / INELIGIBLE learners parked NOT_COMPARED with their reasons",
    roadmap: "§4 W8-X assertions (vacuous-parity guard)",
    disposition: "PASS",
    requirements: [...X_E2E, { kind: "k-live-clean" }],
  },
  {
    id: "learner-home-non-interference",
    title: "read-api learner-home byte-identical with and without the platform relay",
    roadmap: "§4 W8-X; C17 (read-api projects planner days)",
    disposition: "PASS",
    requirements: [...vitest("w8-learner-home-unaffected"), ...X_E2E, { kind: "x-learner-home" }],
  },
  {
    id: "writer-fence-drill",
    title: "Local planner writer fence drill: FENCED only when every write route and the direct-DB probe fail (W8-N)",
    roadmap: "§5 'Fence drill / rollback' — fence drill PASS, evidence N",
    disposition: "PASS",
    requirements: vitest("w8-planner-fence"),
  },
  {
    id: "carry-ledger-census-local",
    title: "Carry-ledger census tooling: exact anomaly counts on seeded data, restDayResets separate (W8-N)",
    roadmap: "§M21 carryover accounting (T11 census tooling, seeded data)",
    disposition: "PASS",
    requirements: vitest("w8-carry-ledger-census"),
  },
  {
    id: "local-rollback",
    title: "Local rollback: flags off → no planner bean, no relay connection, zero platform deliveries, identical legacy outputs",
    roadmap: "§5 'Fence drill / rollback' — rollback DONE_LOCAL (§3.6)",
    disposition: "DONE_LOCAL",
    owner: "W8-EXT-CUTOVER",
    reason: "§3.6 is a local rollback only; dropping the inert schema and the §M36 traffic fallback belong to W8-EXT-CUTOVER.",
    requirements: [
      ...failsafe(APP, "dev.kpssos.platform.app.it.PlannerDefaultBootIT", "dev.kpssos.platform.app.it.Wave8DefaultBootIT"),
      ...vitest("platform-relay-config"),
      ...X_E2E,
      { kind: "x-relay-disabled" },
    ],
  },
  // --- informational ------------------------------------------------------------------------------------------------------
  {
    id: "carry-ledger-informational",
    title: "restDayResets (C19), LEGACY_LEDGER_ANOMALY and post-seal change counts from K's live run, informational",
    roadmap: "T11 / T7 informational counts → W8-EXT-LEDGER-CENSUS (real data)",
    disposition: "INFORMATIONAL",
    owner: "W8-EXT-LEDGER-CENSUS",
    reason: "Never drift (T7, T11, C19); the census on real data is W8-EXT-LEDGER-CENSUS.",
    requirements: [...X_E2E, { kind: "k-live-clean" }],
  },
  {
    id: "parked-learners",
    title: "K's parked-learner counts by backfill rejection reason, informational",
    roadmap: "§M21 parked learners → W8-EXT-PROD-BACKFILL / W8-EXT-CUTOVER (D-W8-11)",
    disposition: "INFORMATIONAL",
    owner: "W8-EXT-CUTOVER",
    reason: "Wave 8 parks NoBaseline / ineligible learners and reports them; their disposition belongs to W8-EXT-PROD-BACKFILL and W8-EXT-CUTOVER.",
    requirements: [...X_E2E, { kind: "k-live-clean" }],
  },
  // --- carved out --------------------------------------------------------------------------------------------------------------
  {
    id: "program-cycle",
    title: "The program plan after 2026-10-04 (expired calendar)",
    roadmap: "C4 / D-W8-6",
    disposition: "CARVED_OUT",
    owner: "W8-HUM-PROGRAM-CYCLE",
    reason: "C4: the fixed 82-day dataset ends 2026-10-04; the next cycle is a human decision. Fixtures use a fixed asOf.",
    requirements: [],
  },
  {
    id: "post-cutover-task-question-totals",
    title: "Post-cutover per-task question totals from a Spring Learning query",
    roadmap: "D-W8-9",
    disposition: "CARVED_OUT",
    owner: "W8-OWN-1",
    reason: "D-W8-9: needs a Spring Learning query after the Learning cutover.",
    requirements: [],
  },
  {
    id: "preparation-concept-priority",
    title: "PreparationConceptPriority",
    roadmap: "§5 'PreparationConceptPriority' — CARVED_OUT (D-W8-13)",
    disposition: "CARVED_OUT",
    owner: "W8-OWN-2",
    reason: "D-W8-13: topic-keyed Planner, unsealed topic → concept mapping.",
    requirements: [],
  },
  // --- external ------------------------------------------------------------------------------------------------------------------
  {
    id: "authoritative-commands-routed",
    title: "Spring Planner authoritative, commands routed",
    roadmap: "§5 'Authoritative, commands routed' — EXTERNAL; §M21 exit gate",
    disposition: "EXTERNAL",
    owner: "W8-EXT-CUTOVER",
    reason: "§M8.1 forbids authority under DEV_READY (D-W8-1).",
    requirements: [],
  },
  {
    id: "cron-slice-moved",
    title: "The Planner slice of the nightly cron moved to a Spring day-close worker",
    roadmap: "§5 'Cron slice moved' — EXTERNAL; §M31 Planner rows",
    disposition: "EXTERNAL",
    owner: "W8-EXT-CRON-MOVE",
    reason: "D-W8-8: no Spring day-close worker in Wave 8 (it would be a second writer before authority).",
    requirements: [],
  },
  {
    id: "planner-api-retired",
    title: "planner-api retired",
    roadmap: "§5 'planner-api retired' — EXTERNAL",
    disposition: "EXTERNAL",
    owner: "W8-EXT-RETIRE",
    reason: "Retirement follows the cutover (read-only adapter first; no table, schema or credential deletion, §M27).",
    requirements: [],
  },
  {
    id: "deployed-shadow",
    title: "Deployed relay, backbone and shadow over a sustained clean window",
    roadmap: "§6 W8-EXT-DEPLOYED-SHADOW (lag threshold TBD)",
    disposition: "EXTERNAL",
    owner: "W8-EXT-DEPLOYED-SHADOW",
    reason: "Needs a deployed environment; the lag threshold is TBD.",
    requirements: [],
  },
  {
    id: "production-backfill",
    title: "Backfill on real learners",
    roadmap: "§6 W8-EXT-PROD-BACKFILL",
    disposition: "EXTERNAL",
    owner: "W8-EXT-PROD-BACKFILL",
    reason: "Real learners, K CLEAN, parked learners dispositioned.",
    requirements: [],
  },
  {
    id: "ledger-census-production",
    title: "Carry-ledger census on real data",
    roadmap: "§6 W8-EXT-LEDGER-CENSUS (counts TBD)",
    disposition: "EXTERNAL",
    owner: "W8-EXT-LEDGER-CENSUS",
    reason: "The census runs on real data outside Wave 8.",
    requirements: [],
  },
  {
    id: "snapshot-volume",
    title: "Baseline page size and latency at production volume",
    roadmap: "§6 W8-EXT-SNAPSHOT-VOLUME (TBD)",
    disposition: "EXTERNAL",
    owner: "W8-EXT-SNAPSHOT-VOLUME",
    reason: "Production volume is TBD.",
    requirements: [],
  },
  {
    id: "writer-fence-production",
    title: "Writer fence on the real DB with independent verification",
    roadmap: "§6 W8-EXT-WRITER-FENCE (§M35)",
    disposition: "EXTERNAL",
    owner: "W8-EXT-WRITER-FENCE",
    reason: "The production fence is an external gate; Wave 8 runs the local drill only.",
    requirements: [],
  },
  {
    id: "backup-restore",
    title: "Backup and restore incl. schema planner and planner_fact_stream",
    roadmap: "§6 W8-EXT-RESTORE",
    disposition: "EXTERNAL",
    owner: "W8-EXT-RESTORE",
    reason: "Needs real backup artifacts.",
    requirements: [],
  },
  {
    id: "service-identity",
    title: "platform-planner caller, baseline credential and the relay flag as a deployed workload",
    roadmap: "§6 W8-EXT-SERVICE-IDENTITY",
    disposition: "EXTERNAL",
    owner: "W8-EXT-SERVICE-IDENTITY",
    reason: "Deployed service identity is an external gate.",
    requirements: [],
  },
  {
    id: "hosted-ci",
    title: "Wave 8 gates plus W8-X in hosted CI",
    roadmap: "§6 W8-EXT-HOSTED-CI",
    disposition: "EXTERNAL",
    owner: "W8-EXT-HOSTED-CI",
    reason: "Hosted CI needs billing.",
    requirements: [],
  },
];

/** Item ids that may never be PASS (every default item whose disposition is not PASS). */
export const NEVER_PASS_ITEM_IDS: ReadonlySet<string> = new Set(W8_GATE_ITEMS.filter((i) => i.disposition !== "PASS").map((i) => i.id));
/** Every default item id must be present in an evaluated item list. */
export const REQUIRED_ITEM_IDS: readonly string[] = W8_GATE_ITEMS.map((i) => i.id);
export const NEVER_PASS_OWNER = /^W8-(OWN|HUM|EXT)-/;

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
  /** Informational values (e.g. parked counts). */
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

// --- W8-X report ------------------------------------------------------------------------------------------------------

export interface XReportView {
  attributed: string[];
  noBaseline: string[];
  ineligible: string[];
  /** attributed ∪ noBaseline ∪ ineligible. */
  seeded: string[];
  backfill: Json;
  learnerHome: { withRelay: Json; controlWithoutRelay: Json };
  relayDisabled: Json;
  classified: Json;
  parityRuns: Json;
  skippedParts: unknown[];
}

/** WAVE8 §4 W8-X seeds 3 attributed, 1 NoBaseline and 1 INELIGIBLE learner; fewer is a FAIL. */
export const X_MIN_LEARNERS = { attributed: 3, noBaseline: 1, ineligible: 1 } as const;

/** X's report, validated for shape (problems listed instead of a view). */
export function parseXReport(j: Json): { x: XReportView } | { problems: string[] } {
  const problems: string[] = [];
  const rel = X_REPORT_PATH;
  if (j.schema !== W8X_REPORT_SCHEMA) problems.push(`${rel}: schema is ${JSON.stringify(j.schema ?? null)}, expected "${W8X_REPORT_SCHEMA}"`);
  const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every(isUuidLike) ? (v as string[]) : null);
  const learners = isObject(j.learners) ? j.learners : null;
  const attributed = learners ? strList(learners.attributed) : null;
  const noBaseline = learners ? strList(learners.noBaseline) : null;
  const ineligible = learners ? strList(learners.ineligible) : null;
  if (!attributed || !noBaseline || !ineligible) problems.push(`${rel}: learners.attributed / noBaseline / ineligible are not lists of user ids`);
  else {
    for (const [name, list] of [["attributed", attributed], ["noBaseline", noBaseline], ["ineligible", ineligible]] as const) {
      if (new Set(list).size !== list.length) problems.push(`${rel}: learners.${name} lists a learner twice`);
      if (list.length < X_MIN_LEARNERS[name]) problems.push(`${rel}: learners.${name} has ${list.length} learner(s), at least ${X_MIN_LEARNERS[name]} required`);
    }
    const all = [...attributed, ...noBaseline, ...ineligible];
    if (new Set(all).size !== all.length) problems.push(`${rel}: the attributed / noBaseline / ineligible sets overlap`);
  }
  if (!isObject(j.backfill) || !isObject(j.backfill.rejected)) problems.push(`${rel}: backfill (with rejected) is missing`);
  const lh = isObject(j.learnerHome) ? j.learnerHome : null;
  if (!lh || !isObject(lh.withRelay) || !isObject(lh.controlWithoutRelay)) problems.push(`${rel}: learnerHome.withRelay / controlWithoutRelay are missing`);
  const rd = isObject(j.relayDisabled) ? j.relayDisabled : null;
  if (!rd || !isObject(rd.legacyOutputs) || !isObject(rd.legacyOutputs.withRelay) || !isObject(rd.legacyOutputs.withoutRelay)) problems.push(`${rel}: relayDisabled (with legacyOutputs.withRelay / withoutRelay) is missing`);
  if (!isObject(j.classified) || !isObject(j.classified.restDayLinks)) problems.push(`${rel}: classified (with restDayLinks) is missing`);
  if (!isObject(j.parityRuns)) problems.push(`${rel}: parityRuns is missing`);
  else {
    const runs = j.parityRuns;
    const missingRoles = PARITY_RUN_ROLES.filter((role) => typeof runs[role] !== "string");
    if (missingRoles.length > 0) problems.push(`${rel}: parityRuns lacks ${missingRoles.join(", ")}`);
    const unknownRoles = Object.keys(runs).filter((role) => !(PARITY_RUN_ROLES as readonly string[]).includes(role));
    if (unknownRoles.length > 0) problems.push(`${rel}: parityRuns has unknown role(s) ${unknownRoles.join(", ")}`);
    const paths = PARITY_RUN_ROLES.map((role) => runs[role]).filter((v): v is string => typeof v === "string");
    if (new Set(paths).size !== paths.length) problems.push(`${rel}: parityRuns cites one K report for more than one role (each role needs its own run)`);
  }
  if (!Array.isArray(j.skippedParts)) problems.push(`${rel}: skippedParts is missing`);
  if (problems.length > 0) return { problems };
  return {
    x: {
      attributed: attributed!,
      noBaseline: noBaseline!,
      ineligible: ineligible!,
      seeded: [...attributed!, ...noBaseline!, ...ineligible!],
      backfill: j.backfill as Json,
      learnerHome: { withRelay: lh!.withRelay as Json, controlWithoutRelay: lh!.controlWithoutRelay as Json },
      relayDisabled: rd!,
      classified: j.classified as Json,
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

// --- K parity reports -------------------------------------------------------------------------------------------------

/** One check's status in a K run, derived from K's own fields (K writes no per-check status of its own). */
export type ParityCheckStatus = "CLEAN" | "DRIFT" | "NOT_RUN";

export interface ParityView {
  rel: string;
  verdict: string;
  compared: number;
  /** `notComparedByReason`, every K reason present. */
  notCompared: Record<string, number>;
  /** `notComparedByReason.LAGGING`. */
  lagging: number;
  /** `globalFindings.length`. */
  globalFindingCount: number;
  /**
   * Per {@link K_FINDING_CHECKS} check: `DRIFT` when `driftByCheck` counts it (or, for `PROGRAM_OUTPUT`, the corpus
   * check reports a mismatch); `NOT_RUN` when K's output does not show the check ran (nobody compared, a compared learner
   * without that check's detail, zero program-corpus cases); `CLEAN` otherwise.
   */
  checks: Record<string, ParityCheckStatus>;
  /** `informational.{restDayResets, legacyLedgerAnomalies, postSealChanges}`. */
  informational: Record<string, number>;
  learners: Array<{ userId: string; status: string; notComparedReason: string | null; checks: string[] }>;
}

const COMPARED_STATUSES = new Set(["CLEAN", "DRIFT"]);
const LEARNER_STATUSES = new Set(["CLEAN", "DRIFT", "NOT_COMPARED"]);
const INFORMATIONAL_FIELDS = ["restDayResets", "legacyLedgerAnomalies", "postSealChanges"] as const;
/** The per-learner detail each check writes for a compared learner (`PlannerParityReport.LearnerResult`). */
const CHECK_DETAIL: ReadonlyArray<readonly [ParityCheck, "ledger" | "sealed" | "replay" | "program"]> = [
  ["LEDGER", "ledger"],
  ["SEALED_HISTORY", "sealed"],
  ["DECISION_REPLAY", "replay"],
  ["PROGRAM_OUTPUT", "program"],
];

/** A count map with exactly `keys` (K writes every key, 0 when none); problems for a missing, unknown or non-count key. */
function exactCountMap(rel: string, field: string, value: unknown, keys: readonly string[], problems: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObject(value)) {
    problems.push(`${rel}: ${field} is missing`);
    return out;
  }
  for (const k of Object.keys(value)) if (!keys.includes(k)) problems.push(`${rel}: ${field}.${k} is not a known ${field === "driftByCheck" ? "check" : "reason"}`);
  for (const k of keys) {
    const v = value[k];
    if (!isNonNegInt(v)) problems.push(`${rel}: ${field}.${k} is ${v === undefined ? "missing" : "not a count"}`);
    else out[k] = v;
  }
  return out;
}

/** The check names of a K findings list (`{check, code, ref}` each); null (with a problem) when it is not a list. */
function findingChecksOf(rel: string, where: string, value: unknown, problems: string[]): string[] | null {
  if (!Array.isArray(value)) {
    problems.push(`${rel}: ${where} findings is not a list`);
    return null;
  }
  const checks: string[] = [];
  for (const f of value) {
    if (!isObject(f) || typeof f.check !== "string" || !(K_FINDING_CHECKS as readonly string[]).includes(f.check) || typeof f.code !== "string" || typeof f.ref !== "string") {
      problems.push(`${rel}: ${where} has a malformed finding (check one of ${K_FINDING_CHECKS.join(" | ")}, plus a code and a ref)`);
      checks.push("?");
    } else checks.push(f.check);
  }
  return checks;
}

/**
 * Parses one K artifact as `PlannerParityReport.toJson()` writes it ({@link PARITY_REPORT_ID}); problems instead of a
 * view when it is not one, or when its header contradicts its own learner rows (fail closed: a hand-edited, truncated
 * or padded artifact never reads CLEAN).
 */
export function parseParityReport(rel: string, j: Json): { view: ParityView } | { problems: string[] } {
  const problems: string[] = [];
  if (j.report !== PARITY_REPORT_ID) problems.push(`${rel}: report is ${JSON.stringify(j.report ?? null)}, expected "${PARITY_REPORT_ID}"`);
  const int = (field: string): number => {
    const v = j[field];
    if (!isNonNegInt(v)) {
      problems.push(`${rel}: ${field} is not a non-negative integer`);
      return -1;
    }
    return v;
  };
  const legacyLearners = int("legacyLearners");
  const compared = int("compared");
  const notComparedCount = int("notCompared");
  const driftedLearners = int("driftedLearners");
  const verdictKnown = typeof j.verdict === "string" && (PARITY_VERDICTS as readonly string[]).includes(j.verdict);
  if (!verdictKnown) problems.push(`${rel}: verdict ${JSON.stringify(j.verdict ?? null)} is not one of ${PARITY_VERDICTS.join(" | ")}`);
  const notCompared = exactCountMap(rel, "notComparedByReason", j.notComparedByReason, NOT_COMPARED_REASONS, problems);
  const driftByCheck = exactCountMap(rel, "driftByCheck", j.driftByCheck, K_FINDING_CHECKS, problems);
  const globalChecks = findingChecksOf(rel, "globalFindings:", j.globalFindings, problems) ?? [];
  let programCases = -1;
  let programMismatches = -1;
  if (!isObject(j.program) || typeof j.program.corpusSha256 !== "string" || !isNonNegInt(j.program.cases) || !isNonNegInt(j.program.mismatches)) {
    problems.push(`${rel}: program is not { corpusSha256, cases, mismatches }`);
  } else {
    programCases = j.program.cases;
    programMismatches = j.program.mismatches;
  }
  const informational: Record<string, number> = {};
  if (!isObject(j.informational)) problems.push(`${rel}: informational is missing`);
  else {
    for (const field of INFORMATIONAL_FIELDS) {
      const v = j.informational[field];
      if (!isNonNegInt(v)) problems.push(`${rel}: informational.${field} is not a count`);
      else informational[field] = v;
    }
  }
  const learners: ParityView["learners"] = [];
  const missingDetail = new Set<string>();
  if (!Array.isArray(j.learners)) problems.push(`${rel}: learners is missing`);
  else {
    for (const raw of j.learners) {
      if (!isObject(raw) || !isUuidLike(raw.userId) || typeof raw.status !== "string" || !LEARNER_STATUSES.has(raw.status)) {
        problems.push(`${rel}: a learner entry is malformed`);
        continue;
      }
      const reason = typeof raw.notComparedReason === "string" ? raw.notComparedReason : null;
      if ((raw.status === "NOT_COMPARED") !== (reason !== null)) problems.push(`${rel}: learner ${raw.userId} has status ${raw.status} with notComparedReason ${JSON.stringify(reason)}`);
      if (reason !== null && !(NOT_COMPARED_REASONS as readonly string[]).includes(reason)) problems.push(`${rel}: learner ${raw.userId} has an unknown notComparedReason ${JSON.stringify(reason)}`);
      const findingChecks = findingChecksOf(rel, `learner ${raw.userId}`, raw.findings, problems) ?? [];
      if ((raw.status === "DRIFT") !== findingChecks.length > 0) problems.push(`${rel}: learner ${raw.userId} has status ${raw.status} with ${findingChecks.length} finding(s) (DRIFT iff a finding)`);
      if (COMPARED_STATUSES.has(raw.status)) {
        for (const [check, field] of CHECK_DETAIL) if (raw[field] === null || raw[field] === undefined) missingDetail.add(check);
      }
      learners.push({ userId: raw.userId, status: raw.status, notComparedReason: reason, checks: findingChecks });
    }
    if (new Set(learners.map((l) => l.userId)).size !== learners.length) problems.push(`${rel}: a learner appears more than once`);
    if (legacyLearners >= 0 && j.learners.length !== legacyLearners) problems.push(`${rel}: lists ${j.learners.length} learner row(s) but legacyLearners = ${legacyLearners} (truncated or padded artifact)`);
  }
  const comparedRows = learners.filter((l) => COMPARED_STATUSES.has(l.status)).length;
  const driftRows = learners.filter((l) => l.status === "DRIFT").length;
  if (compared >= 0 && compared !== comparedRows) problems.push(`${rel}: compared = ${compared} but ${comparedRows} learner row(s) are CLEAN or DRIFT`);
  if (legacyLearners >= 0 && compared >= 0 && notComparedCount >= 0 && compared + notComparedCount !== legacyLearners) problems.push(`${rel}: compared + notCompared differs from legacyLearners`);
  const reasonSum = Object.values(notCompared).reduce((a, b) => a + b, 0);
  if (notComparedCount >= 0 && reasonSum !== notComparedCount) problems.push(`${rel}: notComparedByReason sums to ${reasonSum}, but notCompared = ${notComparedCount}`);
  for (const reason of NOT_COMPARED_REASONS) {
    const rows = learners.filter((l) => l.notComparedReason === reason).length;
    if (notCompared[reason] !== undefined && notCompared[reason] !== rows) problems.push(`${rel}: notComparedByReason.${reason} = ${notCompared[reason]} but ${rows} learner row(s) carry it`);
  }
  if (driftedLearners >= 0 && driftedLearners !== driftRows) problems.push(`${rel}: driftedLearners = ${driftedLearners} but ${driftRows} learner row(s) are DRIFT`);
  for (const check of K_FINDING_CHECKS) {
    const expected = learners.filter((l) => l.checks.includes(check)).length + (globalChecks.includes(check) ? 1 : 0);
    if (driftByCheck[check] !== undefined && driftByCheck[check] !== expected) problems.push(`${rel}: driftByCheck.${check} = ${driftByCheck[check]} but the findings give ${expected}`);
  }
  // K's verdict rule (`PlannerParityReport.verdictOf`), recomputed: a verdict that contradicts the rows is not trusted.
  const derived = comparedRows === 0 ? "NO_COMPARABLE_LEARNERS" : globalChecks.length > 0 || driftRows > 0 ? "DRIFT" : learners.some((l) => l.notComparedReason === "LAGGING") ? "NOT_COMPARED" : "CLEAN";
  if (verdictKnown && j.verdict !== derived) problems.push(`${rel}: verdict ${String(j.verdict)} contradicts its learner rows and global findings (K's rule gives ${derived})`);
  if (problems.length > 0) return { problems };
  const checks: Record<string, ParityCheckStatus> = {};
  for (const check of K_FINDING_CHECKS) {
    const drift = (driftByCheck[check] ?? 0) > 0 || (check === "PROGRAM_OUTPUT" && programMismatches > 0);
    const notRun = comparedRows === 0 || missingDetail.has(check) || (check === "PROGRAM_OUTPUT" && programCases < 1);
    checks[check] = drift ? "DRIFT" : notRun ? "NOT_RUN" : "CLEAN";
  }
  return {
    view: { rel, verdict: j.verdict as string, compared, notCompared, lagging: notCompared.LAGGING ?? 0, globalFindingCount: globalChecks.length, checks, informational, learners },
  };
}

function loadParityRun(loaded: Loaded, x: XReportView, role: ParityRunRole): { view: ParityView } | { problems: string[] } {
  const rel = x.parityRuns[role];
  if (typeof rel !== "string" || !isSafeRelative(rel)) return { problems: [`${X_REPORT_PATH}: parityRuns["${role}"] names no evidence-relative K report`] };
  const res = loadJson(loaded, rel, "parity-report");
  if ("problems" in res) return res;
  return parseParityReport(rel, res.json);
}

/** The live CLEAN run's problems (empty = CLEAN, compared = attributed, parked = NoBaseline / INELIGIBLE, lagging 0, every K check CLEAN). */
export function liveCleanProblems(view: ParityView, x: XReportView): string[] {
  const p: string[] = [];
  const rel = view.rel;
  if (view.verdict !== "CLEAN") p.push(`${rel}: K verdict is ${view.verdict}, not CLEAN`);
  if (view.compared === 0) p.push(`${rel}: compared = 0`);
  const compared = view.learners.filter((l) => COMPARED_STATUSES.has(l.status)).map((l) => l.userId);
  if (view.compared !== x.attributed.length) p.push(`${rel}: compared = ${view.compared}, but W8-X attributed ${x.attributed.length} learner(s)`);
  if (!sameSet(compared, x.attributed)) p.push(`${rel}: the compared learner ids differ from W8-X's attributed learner ids`);
  if (compared.length !== view.compared) p.push(`${rel}: compared (${view.compared}) differs from its compared learner entries (${compared.length})`);
  const expectedParked: Record<string, string[]> = { NO_BASELINE: x.noBaseline, INELIGIBLE: x.ineligible };
  for (const reason of NOT_COMPARED_REASONS) {
    const expected = expectedParked[reason]?.length ?? 0;
    const actual = view.notCompared[reason] ?? 0;
    if (actual !== expected) p.push(`${rel}: notCompared.${reason} = ${actual}, expected ${expected}${reason === "LAGGING" ? " (relays not drained)" : ""}`);
  }
  for (const [reason, ids] of Object.entries(expectedParked)) {
    const parked = view.learners.filter((l) => l.status === "NOT_COMPARED" && l.notComparedReason === reason).map((l) => l.userId);
    if (!sameSet(parked, ids)) p.push(`${rel}: the learners NOT_COMPARED with ${reason} differ from W8-X's ${reason === "NO_BASELINE" ? "noBaseline" : "ineligible"} set`);
  }
  const unexpected = view.learners.filter((l) => !x.seeded.includes(l.userId));
  if (unexpected.length > 0) p.push(`${rel}: ${unexpected.length} learner(s) that W8-X did not seed`);
  if (view.lagging !== 0) p.push(`${rel}: lagging = ${view.lagging}`);
  if (view.globalFindingCount !== 0) p.push(`${rel}: globalFindingCount = ${view.globalFindingCount}`);
  for (const check of K_FINDING_CHECKS) if (view.checks[check] !== "CLEAN") p.push(`${rel}: check ${check} is ${view.checks[check]}, not CLEAN`);
  const drift = view.learners.filter((l) => l.status === "DRIFT" || l.checks.length > 0);
  if (drift.length > 0) p.push(`${rel}: ${drift.length} learner(s) with DRIFT or findings`);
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
    case "q-check":
      return [Q_CHECK_LOG_PATH];
    case "governance-legacy-authority":
      return [GOVERNANCE_STATE_PATH];
    case "l-integrity":
      return [L_INTEGRITY_PATH];
    case "v020-pinned":
      return [V020_PIN_PATH];
    case "x-report-complete":
    case "x-backfill":
    case "x-learner-home":
    case "x-relay-disabled":
    case "x-classified":
      return [X_REPORT_PATH];
    case "k-live-clean":
    case "k-live-check":
      return [`${X_REPORT_PATH}#parityRuns.live-clean`];
    case "k-corrupted-mirror-drift":
      return [`${X_REPORT_PATH}#parityRuns.corrupted-mirror`];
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
  details: Record<string, unknown>;
}

function digestMapProblems(label: string, a: Json, b: Json, users: readonly string[], aName: string, bName: string): string[] {
  const p: string[] = [];
  for (const user of users) {
    const da = a[user];
    const db = b[user];
    if (!isSha256(da) || !isSha256(db)) p.push(`${label}: no sha256 for learner ${user} in ${!isSha256(da) ? aName : bName}`);
    else if (da !== db) p.push(`${label}: learner ${user} differs between ${aName} and ${bName}`);
  }
  return p;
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
    case "q-check": {
      const item = loaded.get(Q_CHECK_LOG_PATH);
      if (!item) return [`${Q_CHECK_LOG_PATH}: not in evidence-index.json (missing or unindexed evidence)`];
      if (item.text === null) return [`${Q_CHECK_LOG_PATH}: ${item.problem ?? "unreadable"}`];
      if (item.entry.kind !== "log") return [`${Q_CHECK_LOG_PATH}: indexed as kind "${item.entry.kind}", expected "log"`];
      const problems: string[] = [];
      const command = (Array.isArray(ctx.index.commands) ? (ctx.index.commands as unknown[]) : []).find((c) => isObject(c) && c.name === Q_CHECK_COMMAND_NAME);
      if (!isObject(command)) problems.push(`the ${Q_CHECK_COMMAND_NAME} command is not in the evidence command list`);
      else if (command.exitCode !== 0) problems.push(`${Q_CHECK_COMMAND_NAME} exited ${String(command.exitCode)}`);
      if (item.entry.exitCode !== 0) problems.push(`${Q_CHECK_LOG_PATH}: its command exited ${String(item.entry.exitCode)}`);
      if (!item.text.includes(Q_CHECK_OK_LINE)) problems.push(`${Q_CHECK_LOG_PATH}: the log never shows "${Q_CHECK_OK_LINE}"`);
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
        const planner = isObject(gov.planner) ? gov.planner.migrationState : undefined;
        if (planner !== "LEGACY_AUTHORITY") problems.push(`planner migrationState is ${JSON.stringify(planner ?? null)}, not "LEGACY_AUTHORITY"`);
        for (const [key, value] of Object.entries(gov)) {
          const state = isObject(value) ? value.migrationState : null;
          if (state === "TARGET_AUTHORITY") problems.push(`${key} is TARGET_AUTHORITY`);
          else if (typeof state !== "string") problems.push(`${key}: migrationState is not a literal (cannot prove it is not TARGET_AUTHORITY)`);
        }
      }
      if (ctx2) {
        const tp = isObject(ctx2.planner) ? ctx2.planner.targetProvisioned : undefined;
        if (tp !== false) problems.push(`MIGRATION_CONTEXTS.planner.targetProvisioned is ${JSON.stringify(tp ?? null)}, not false`);
      }
      return problems;
    }
    case "l-integrity": {
      const res = loadJson(loaded, L_INTEGRITY_PATH, "l-integrity");
      if ("problems" in res) return res.problems;
      const s = res.json;
      const problems: string[] = [];
      if (s.schema !== L_INTEGRITY_SCHEMA) problems.push(`${L_INTEGRITY_PATH}: schema is not "${L_INTEGRITY_SCHEMA}"`);
      if (s.lCommit !== W8L_COMMIT) problems.push(`${L_INTEGRITY_PATH}: lCommit is ${JSON.stringify(s.lCommit ?? null)}, not W8-L's commit ${W8L_COMMIT}`);
      if (typeof ctx.index.evidenceCommit === "string" && s.evidenceCommit !== ctx.index.evidenceCommit) problems.push(`${L_INTEGRITY_PATH}: taken at ${String(s.evidenceCommit)}, not at evidenceCommit`);
      if (s.lCommitIsAncestor !== true) problems.push(`W8-L's commit is not an ancestor of evidenceCommit`);
      if (!Array.isArray(s.problems) || s.problems.length > 0) problems.push(`${L_INTEGRITY_PATH}: ${JSON.stringify(s.problems ?? null)}`);
      const files = Array.isArray(s.files) ? (s.files as unknown[]).filter(isObject) : [];
      if (!sameSet(files.map((f) => String(f.path)), W8L_FILES)) problems.push(`${L_INTEGRITY_PATH}: the file list is not exactly W8-L's ${W8L_FILES.length} files`);
      for (const f of files) {
        if (f.unchanged !== true || !isSha256(f.atLCommitSha256) || f.atLCommitSha256 !== f.atEvidenceSha256) problems.push(`L's file ${String(f.path)} changed since W8-L's commit`);
      }
      return problems;
    }
    case "v020-pinned": {
      const res = loadJson(loaded, V020_PIN_PATH, "migration-pin");
      if ("problems" in res) return res.problems;
      const s = res.json;
      const problems: string[] = [];
      if (s.schema !== V020_PIN_SCHEMA) problems.push(`${V020_PIN_PATH}: schema is not "${V020_PIN_SCHEMA}"`);
      if (typeof ctx.index.evidenceCommit === "string" && s.sourceCommit !== ctx.index.evidenceCommit) problems.push(`${V020_PIN_PATH}: taken at ${String(s.sourceCommit)}, not at evidenceCommit`);
      if (!Array.isArray(s.problems) || s.problems.length > 0) problems.push(`${V020_PIN_PATH}: ${JSON.stringify(s.problems ?? null)}`);
      if (s.pinned !== true || !isSha256(s.pinnedSha256) || s.pinnedSha256 !== s.migrationSha256) problems.push("V020 is not pinned to its LF-normalised sha256 at evidenceCommit");
      return problems;
    }
    case "x-report-complete":
      return withX((x) => (x.skippedParts.length > 0 ? [`${X_REPORT_PATH}: skipped parts ${JSON.stringify(x.skippedParts)} (no skip is evidence, T17)`] : []));
    case "x-backfill":
      return withX((x) => {
        const p: string[] = [];
        const b = x.backfill;
        const rejected = b.rejected as Json;
        if (b.completedCheckpoints !== x.attributed.length) p.push(`${X_REPORT_PATH}: backfill.completedCheckpoints = ${JSON.stringify(b.completedCheckpoints ?? null)}, expected ${x.attributed.length} (every attributed learner)`);
        const expected: Record<string, number> = { NO_BASELINE: x.noBaseline.length, INELIGIBLE: x.ineligible.length, ELIGIBILITY_NOT_ESTABLISHED: 0, INTEGRITY_VIOLATION: 0 };
        for (const [reason, n] of Object.entries(expected)) {
          if (rejected[reason] !== n) p.push(`${X_REPORT_PATH}: backfill.rejected.${reason} = ${JSON.stringify(rejected[reason] ?? null)}, expected ${n}`);
        }
        return p;
      });
    case "x-learner-home":
      return withX((x) => digestMapProblems(`${X_REPORT_PATH} learnerHome`, x.learnerHome.withRelay, x.learnerHome.controlWithoutRelay, x.seeded, "the platform-relay run", "the control run without it"));
    case "x-relay-disabled":
      return withX((x) => {
        const p: string[] = [];
        const rd = x.relayDisabled;
        if (rd.platformDeliveries !== 0) p.push(`${X_REPORT_PATH}: relayDisabled.platformDeliveries = ${JSON.stringify(rd.platformDeliveries ?? null)}, expected 0`);
        const outputs = rd.legacyOutputs as Json;
        p.push(...digestMapProblems(`${X_REPORT_PATH} relayDisabled.legacyOutputs`, outputs.withRelay as Json, outputs.withoutRelay as Json, x.seeded, "the relay-enabled run", "the relay-disabled run"));
        return p;
      });
    case "x-classified":
      return withX((x) => {
        const p: string[] = [];
        const c = x.classified;
        const links = c.restDayLinks as Json;
        if (!isNonNegInt(c.postSealChanges) || c.postSealChanges < 1) p.push(`${X_REPORT_PATH}: classified.postSealChanges = ${JSON.stringify(c.postSealChanges ?? null)}, at least 1 required (the post-seal edit was not seeded)`);
        if (!isNonNegInt(c.ledgerAnomalies) || c.ledgerAnomalies < 1) p.push(`${X_REPORT_PATH}: classified.ledgerAnomalies = ${JSON.stringify(c.ledgerAnomalies ?? null)}, at least 1 required (the import anomaly was not seeded)`);
        if (!isNonNegInt(links.legacy) || links.legacy < 1) p.push(`${X_REPORT_PATH}: classified.restDayLinks.legacy = ${JSON.stringify(links.legacy ?? null)}, at least 1 required (the rest-day step left no REST_DAY link)`);
        if (links.spring !== links.legacy) p.push(`${X_REPORT_PATH}: REST_DAY links differ between the ledgers (legacy ${JSON.stringify(links.legacy ?? null)}, Spring ${JSON.stringify(links.spring ?? null)})`);
        const run = loadParityRun(loaded, x, "live-clean");
        if ("problems" in run) return [...p, ...run.problems];
        if ((run.view.informational.postSealChanges ?? 0) < 1) p.push(`${run.view.rel}: informational.postSealChanges = 0 although W8-X seeded a post-seal edit (not classified)`);
        if ((run.view.informational.legacyLedgerAnomalies ?? 0) < 1) p.push(`${run.view.rel}: informational.legacyLedgerAnomalies = 0 although W8-X seeded an import anomaly (not classified)`);
        return p;
      });
    case "k-live-clean":
      return withX((x) => {
        const run = loadParityRun(loaded, x, "live-clean");
        if ("problems" in run) return run.problems;
        ctx.details.parked = { ...run.view.notCompared, report: run.view.rel };
        ctx.details.informational = { ...run.view.informational, report: run.view.rel };
        return liveCleanProblems(run.view, x);
      });
    case "k-live-check":
      return withX((x) => {
        const run = loadParityRun(loaded, x, "live-clean");
        if ("problems" in run) return run.problems;
        const p: string[] = [];
        if (run.view.checks[req.check] !== "CLEAN") p.push(`${run.view.rel}: check ${req.check} is ${run.view.checks[req.check]}, not CLEAN`);
        const hits = run.view.learners.filter((l) => l.checks.includes(req.check));
        if (hits.length > 0) p.push(`${run.view.rel}: ${hits.length} learner(s) with a ${req.check} finding`);
        if (run.view.compared === 0) p.push(`${run.view.rel}: compared = 0 (the ${req.check} check compared nobody)`);
        return p;
      });
    case "k-corrupted-mirror-drift":
      return withX((x) => {
        const run = loadParityRun(loaded, x, "corrupted-mirror");
        if ("problems" in run) return run.problems;
        const p: string[] = [];
        if (run.view.verdict !== "DRIFT") p.push(`${run.view.rel}: the corrupted-mirror bite reads ${run.view.verdict}, expected DRIFT`);
        if (!run.view.learners.some((l) => l.status === "DRIFT" && l.checks.includes("ACTIVE_STATE"))) p.push(`${run.view.rel}: no learner reads DRIFT with an ACTIVE_STATE finding`);
        return p;
      });
  }
}

// --- docs wording check --------------------------------------------------------------------------------------------------

/** Lines of one top-level `## M<n>.` section (or `### M<n>.<m>` subsection) of a markdown file. */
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

/** Clause boundaries: a negation or condition before one of these does not reach a claim after it. */
const CLAUSE_CUT = /[;|,()[\]—–:]|\.\s/g;
/**
 * Negation inside the claim's clause. `stays` / `remains` / `still` are NOT negations ("Spring Planner remains
 * authoritative" is a claim); a legacy-side statement ("planner-api stays authoritative") is exempted by
 * {@link LEGACY_SIDE} instead, and only for the authority rule.
 */
const NEGATION = /\b(?:no|not|never|nothing|none|neither|nor|without|cannot)\b|n't\b|\bnon-$|\bun$/i;
/**
 * What a deferral points at: the cutover, an external gate id, or the EXTERNAL / NEEDS_HUMAN status. Ordinary words
 * ("target", "plan", "Wave 8", "W8-O", a date) never defer a claim.
 */
const DEFER_REF = String.raw`(?:the\s+|an?\s+)?(?:production\s+)?(?:cut-?over\b|W8-EXT-[A-Z0-9-]+|EXTERNAL\b|NEEDS_HUMAN\b|external\s+gate\b)`;
/** A temporal / prepositional link to a {@link DEFER_REF} ("after W8-EXT-CRON-MOVE", "at the cutover"), or a transition arrow. */
const DEFERRED_PHRASE = new RegExp(String.raw`\b(?:after|once|when|until|upon|before|prior\s+to|at|in|by|via|through|under|following|pending|awaiting)\s+${DEFER_REF}|\b(?:post|pre)-cut-?over\b|→|->`, "i");
/**
 * Requirement / future / hypothetical wording before the claim word, inside its clause. `when` / `once` / `if` /
 * `unless` / `whether` open a hypothetical clause ("once Spring Planner is authoritative, …"); `after` / `before` /
 * `until` defer only through {@link DEFERRED_PHRASE}.
 */
const CONDITION_BEFORE =
  /\b(?:if|unless|whether|when|once|awaiting|pending|requires?|required|needs?|must|should|shall|will|would|could|can|may|might|to\s+be|expected|intended|proposed|planned|later|future|deferred|TBD|EXTERNAL|NEEDS_HUMAN)\b/i;
/** Right after the claim word: an `if` / `unless` condition (a deferral after it is read through {@link DEFERRED_PHRASE}). */
const CONDITION_AFTER = /^\W*(?:if|unless)\b/i;
/** The claim of the legacy side ("planner-api stays authoritative"): the authority rule only flags the Spring / target side. */
const LEGACY_SIDE = /\blegacy\b|planner-api|\bNode\b|LEGACY_AUTHORITY/i;
const SPRING_SIDE = /\bSpring\b|platform-planner|\btarget\b|\bshadow\b/i;
/**
 * A table row whose first cell IS a requirement / plan label (the whole cell, not its first word: "| Target Spring
 * Planner authoritative | PASS |" is a claim), or a §4F ledger field that states a requirement, makes no claim.
 */
const REQUIREMENT_ROW_LABEL =
  /^[*_`\s]*(?:exit\s+gate|exit\s+criteria|gate|goal|target(?:\s+state)?|criteria|requirement|requires|plan|next(?:\s+step)?|deferred|rollback|requiredEvidence|requiredInfrastructure|estimatedExecutionSteps)[*_`\s:]*$/i;
const DEFERRAL_CELL = /^\**`?(?:EXTERNAL|CARVED_OUT|NEEDS_HUMAN|DEFERRED|TBD|OPEN|PENDING|NOT_BUILT)`?\**$/;
/** A cell that reports the item done; a row with one is never exempted by a deferral cell elsewhere in it. */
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

/** True iff the table row (if `line` is one) is a separator, a requirement row, or a deferral row that reports nothing done. */
function exemptRow(line: string): boolean {
  const cells = tableCells(line);
  if (!cells || cells.length === 0) return false;
  if (cells.every((c) => /^:?-{3,}:?$/.test(c))) return true;
  if (REQUIREMENT_ROW_LABEL.test(cells[0]!)) return true;
  return cells.some((c) => DEFERRAL_CELL.test(c)) && !cells.some((c) => DONE_CELL.test(c));
}

/**
 * True iff one match of `words` in `line` is a claim: not negated and not conditional inside its own clause (the text
 * after the last clause boundary before it), and not restricted or deferred after it (a deferral must point at the
 * cutover, an external gate or EXTERNAL / NEEDS_HUMAN). `following` is the next line, read only when the claim's clause
 * runs on past the end of `line` (a wrapped sentence). `legacyExempt`: a clause about the legacy side only
 * ("planner-api stays authoritative") is not a claim (the authority rule). A line that starts with a `W8-EXT-*` /
 * `W8-HUM-*` id gets no exemption of its own (D-W8G-6, review fix): the ledger form is read like any other line.
 */
export function lineClaims(line: string, words: RegExp, following = "", legacyExempt = false): boolean {
  if (exemptRow(line)) return false;
  for (const match of line.matchAll(words)) {
    const index = match.index ?? 0;
    const word = match[0];
    const prefix = line.slice(0, index);
    const clause = prefix.slice(lastCut(prefix) + 1);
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

export const PLANNER_SUBJECT = /\bplanner\b|planner-api|platform-planner/i;
/** Every line the check reads is Planner text (§M21, the Planner lines of §M31 / §M33, the Wave 8 closure, §4F). */
const ANY_LINE = /\S/;
export const AUTHORITY_CLAIM = /\b(?:authoritative|TARGET_AUTHORITY|authority\s+(?:has\s+)?(?:moved|transferred|switched|passed)|cut\s+over|routed\s+to\s+Spring)\b/gi;
export const CRON_SUBJECT = /\bcron\b|day-close|day close|stepCarryOver|stepSealDay|systemCarryover|systemSeal/i;
export const CRON_CLAIM = /\b(?:moved|re-?pointed|migrated|ported|switched|cut\s+over)\b/gi;
export const RETIRE_SUBJECT = /planner-api/i;
export const RETIRE_CLAIM = /\b(?:retired|decommissioned|shut\s+down|LEGACY_RETIRED)\b/gi;
export const HUM_SUBJECT = /W8-HUM-(?:PROGRAM-CYCLE|SEALED-DAY-POLICY)|program cycle|sealed-day policy/i;
/** Decision words; `resolved` / `chosen` / `selected` are ordinary technical words, so only these count. */
export const HUM_CLAIM = /\b(?:decided|closed|validated|signed[ -]off|approved|finali[sz]ed|ratified|settled|resolved|done|completed?)\b/gi;
const HUM_DONE = /W8-HUM-(?:PROGRAM-CYCLE|SEALED-DAY-POLICY)\W{0,6}(?:done|closed|resolved|completed?|signed|obtained|granted|approved|decided|passed|PASS)\b/i;

interface ClaimRule {
  what: string;
  subject: RegExp;
  words: RegExp;
  /** The legacy side's own statement is not a claim (authority only). */
  legacyExempt?: boolean;
}

/**
 * The authority rule needs no subject on the line: the §5 closure row "Authoritative, commands routed" names no Planner,
 * and every line the check reads is Planner text. `migrated` / `moved` are ordinary words, so the cron and retirement
 * rules keep their subjects.
 */
export const CLAIM_RULES: readonly ClaimRule[] = [
  { what: "Planner authority (moved / authoritative)", subject: ANY_LINE, words: AUTHORITY_CLAIM, legacyExempt: true },
  { what: "the Planner cron slice moved", subject: CRON_SUBJECT, words: CRON_CLAIM },
  { what: "planner-api retired", subject: RETIRE_SUBJECT, words: RETIRE_CLAIM },
];

/** The §5 rows that may never read done: their status cell (the second) must be exactly this disposition. */
export const FIXED_STATUS_ROWS: ReadonlyArray<{ label: RegExp; name: string; status: "EXTERNAL" | "CARVED_OUT" }> = [
  { label: /^[*_`\s]*authoritative,?\s+commands\s+routed[*_`\s]*$/i, name: "Authoritative, commands routed", status: "EXTERNAL" },
  { label: /^[*_`\s]*cron\s+slice\s+moved[*_`\s]*$/i, name: "Cron slice moved", status: "EXTERNAL" },
  { label: /^[*_`\s]*planner-api`?\s+retired[*_`\s]*$/i, name: "planner-api retired", status: "EXTERNAL" },
  { label: /^[*_`\s]*PreparationConceptPriority[*_`\s]*$/, name: "PreparationConceptPriority", status: "CARVED_OUT" },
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

function scanLines(label: string, rawLines: readonly string[], findings: string[]): void {
  const lines = withoutCodeFences(rawLines);
  lines.forEach((line, i) => {
    const next = lines[i + 1] ?? "";
    const fixed = fixedStatusRowFinding(line);
    if (fixed) findings.push(`${label} line ${i + 1}: ${fixed}: ${line.trim().slice(0, 200)}`);
    for (const rule of CLAIM_RULES) {
      if (rule.subject.test(line) && lineClaims(line, rule.words, next, rule.legacyExempt === true)) findings.push(`${label} line ${i + 1}: claims ${rule.what}: ${line.trim().slice(0, 200)}`);
    }
    if (HUM_SUBJECT.test(line) && (HUM_DONE.test(line) || lineClaims(line.replace(/W8-HUM-[A-Z-]+/g, "W8HUM"), HUM_CLAIM, next))) {
      findings.push(`${label} line ${i + 1}: marks a W8-HUM-* item decided: ${line.trim().slice(0, 200)}`);
    }
  });
}

/** The roadmap lines the check reads: all of §M21, and the Planner lines of §M31 and §M33. */
export function roadmapPlannerLines(roadmapText: string): { m21: string[]; m31: string[]; m33: string[] } {
  const keepPlanner = (lines: string[]) => lines.map((l) => (PLANNER_SUBJECT.test(l) ? l : ""));
  return {
    m21: markdownSection(roadmapText, /^## M21\b/),
    m31: keepPlanner(markdownSection(roadmapText, /^## M31\b/)),
    m33: keepPlanner(markdownSection(roadmapText, /^## M33\b/)),
  };
}

/** The DEV_READY(8) statement the closure must carry (final mode). */
export const CLOSURE_DEV_READY = /DEV_READY\(8\)/;
export const CLOSURE_NON_AUTHORITATIVE = /non-authoritative|not authoritative/i;

/**
 * The wording check. `final` (the `--docs-only` run after W8-O) additionally requires `WAVE8_CLOSURE.md` (with a
 * DEV_READY(8) line and a non-authoritative statement) and the deferred-gates ledger's §4F section to exist.
 */
export function checkDocs(roadmapText: string | null, closureText: string | null, deferredText: string | null, mode: "full" | "final"): DocsCheckResult {
  const findings: string[] = [];
  const checked: string[] = [];
  if (roadmapText === null) findings.push(`${ROADMAP_PATH} is missing`);
  else {
    checked.push(ROADMAP_PATH);
    const { m21, m31, m33 } = roadmapPlannerLines(roadmapText);
    if (m21.length === 0) findings.push(`${ROADMAP_PATH}: no "## M21" section`);
    if (m31.length === 0) findings.push(`${ROADMAP_PATH}: no "## M31" section`);
    if (m33.length === 0) findings.push(`${ROADMAP_PATH}: no "## M33" section`);
    scanLines("§M21", m21, findings);
    scanLines("§M31", m31, findings);
    scanLines("§M33", m33, findings);
  }
  if (closureText === null) {
    if (mode === "final") findings.push(`${CLOSURE_PATH} is missing`);
  } else {
    checked.push(CLOSURE_PATH);
    const lines = closureText.split(/\r?\n/);
    scanLines("WAVE8_CLOSURE.md", lines, findings);
    if (mode === "final") {
      if (!lines.some((l) => CLOSURE_DEV_READY.test(l))) findings.push(`${CLOSURE_PATH}: no DEV_READY(8) line`);
      if (!lines.some((l) => CLOSURE_NON_AUTHORITATIVE.test(l))) findings.push(`${CLOSURE_PATH}: no statement that DEV_READY(8) is non-authoritative`);
    }
  }
  if (deferredText === null) {
    if (mode === "final") findings.push(`${DEFERRED_GATES_PATH} is missing`);
  } else {
    const s4f = markdownSection(deferredText, /^## 4F\b/);
    if (s4f.length === 0) {
      if (mode === "final") findings.push(`${DEFERRED_GATES_PATH}: no "## 4F" section`);
    } else {
      checked.push(`${DEFERRED_GATES_PATH}#4F`);
      scanLines("DEFERRED_EXTERNAL_GATES.md §4F", s4f, findings);
    }
  }
  return { mode, checked, findings };
}

// --- global evidence findings ----------------------------------------------------------------------------------------------

/** A skip-guard marker (`[name] SKIPPED`) or a Maven reactor line for a skipped module. */
export const SKIPPED_LINE = /\[[A-Za-z0-9_.:-]+\] SKIPPED\b|^\[INFO\] .+ SKIPPED\s*$/m;

/** The parity run that must NOT read CLEAN (§4 W8-X bite); every other cited K report must be CLEAN. */
const NEGATIVE_CONTROL_ROLES: readonly ParityRunRole[] = ["corrupted-mirror"];

function globalEvidenceFindings(index: Json, loaded: Loaded): string[] {
  const findings: string[] = [];
  const xRes = loadXReport(loaded);
  const citing = (rel: string): ParityRunRole[] => ("x" in xRes ? PARITY_RUN_ROLES.filter((role) => xRes.x.parityRuns[role] === rel) : []);
  for (const [rel, item] of loaded) {
    if (typeof item.entry.skipped === "number" && item.entry.skipped > 0) findings.push(`${rel}: skipped = ${item.entry.skipped}`);
    if (item.text === null) continue;
    if (item.entry.kind === "log" && SKIPPED_LINE.test(item.text)) findings.push(`${rel}: the captured log has a SKIPPED line (${SKIPPED_LINE.exec(item.text)![0].trim()})`);
    if (item.entry.kind === "vitest-json" || item.entry.kind === "surefire-xml" || item.entry.kind === "failsafe-xml") {
      try {
        const c = countsFor(item.entry.kind, item.text);
        if (c.skipped !== null && c.skipped > 0 && !(typeof item.entry.skipped === "number" && item.entry.skipped > 0)) findings.push(`${rel}: skipped = ${c.skipped} (not recorded in the index)`);
      } catch {
        /* unparsable reports fail where they are cited */
      }
    }
    if (item.entry.kind === "parity-report") {
      try {
        const res = parseParityReport(rel, JSON.parse(item.text) as Json);
        if ("problems" in res) findings.push(...res.problems);
        else {
          if (res.view.verdict === "NO_COMPARABLE_LEARNERS") findings.push(`${rel}: K verdict NO_COMPARABLE_LEARNERS`);
          if (res.view.verdict === "CLEAN" && res.view.compared === 0) findings.push(`${rel}: a CLEAN K report with compared = 0`);
          // Every indexed K report is cited by exactly one parityRuns role; an uncited one (an earlier attempt kept
          // beside a later CLEAN run) or a non-CLEAN report outside the negative control fails the gate.
          const roles = citing(rel);
          if (roles.length === 0) findings.push(`${rel}: an indexed K report that no W8-X parityRuns role cites`);
          else if (roles.length > 1) findings.push(`${rel}: cited by more than one parityRuns role (${roles.join(", ")})`);
          else if (!NEGATIVE_CONTROL_ROLES.includes(roles[0]!) && res.view.verdict !== "CLEAN") findings.push(`${rel}: K verdict ${res.view.verdict} on the ${roles[0]} run (only the corrupted-mirror bite may read other than CLEAN)`);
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
    const details: Record<string, unknown> = {};
    const evidence = [...new Set(def.requirements.flatMap(requirementPaths))];
    const findings = def.requirements.flatMap((req) => checkRequirement(req, { index, loaded, x, details }));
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
      reason = `${def.id} is never PASS (owner ${def.owner ?? "-"}, expected ${W8_GATE_ITEMS.find((i) => i.id === def.id)?.disposition ?? "a non-PASS disposition"})`;
      findings.push(reason);
    }
    if (status === "INFORMATIONAL" && def.id === "parked-learners" && isObject(details.parked)) {
      const parked = details.parked;
      reason = `${reason} (${NOT_COMPARED_REASONS.map((r) => `${r} = ${String(parked[r] ?? 0)}`).join(", ")})`;
    }
    if (status === "INFORMATIONAL" && def.id === "carry-ledger-informational" && isObject(details.informational)) {
      const info = details.informational;
      reason = `${reason} (restDayResets = ${String(info.restDayResets)}, legacyLedgerAnomalies = ${String(info.legacyLedgerAnomalies)}, postSealChanges = ${String(info.postSealChanges)})`;
    }
    return { id: def.id, title: def.title, roadmap: def.roadmap, status, owner: def.owner ?? null, reason, evidence, findings, ...(Object.keys(details).length > 0 ? { details } : {}) };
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

export function evaluatePlannerReadinessGate(options: GateOptions): GateReport {
  const items = options.items ?? W8_GATE_ITEMS;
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
      process.stderr.write(`planner-readiness-gate: ${flag} needs a value\n`);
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
    const report = evaluatePlannerReadinessGate({ indexPath, git: realGit(REPO_ROOT), docs: { roadmap, closure, deferred } });
    pass = report.verdict === "PASS";
    json = `${JSON.stringify(report, null, 2)}\n`;
  }
  const out = arg(argv, "--out");
  if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
  process.stdout.write(json);
  return pass ? 0 : 1;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w8/planner-readiness-gate.ts")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`planner-readiness-gate: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
