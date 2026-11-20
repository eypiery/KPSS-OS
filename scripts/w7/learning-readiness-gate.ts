/**
 * W7-G (WAVE7_EXECUTION_BRIEF §4 "W7-G"; MIGRATION_ROADMAP §M17–§M20, §M33) — the Wave 7 Learning readiness gate.
 *
 * Reads ONLY `evidence-index.json` (written by `scripts/w7/collect-evidence.ts`, the single T16 evidence run) and the
 * files it lists — every listed file's sha256 is re-verified, a file that is not in the index is never read — plus
 * `docs/architecture/MIGRATION_ROADMAP.md` and `docs/architecture/WAVE7_CLOSURE.md` for the wording check
 * (`--docs-only` runs that check alone). It emits one gate JSON with an item per §M17–§M20 / §M33 row W7-O cites:
 *
 *   PASS         — only for an evidence-backed item whose every requirement is met;
 *   DONE_LOCAL   — a concept-level item proven on the synthetic sealed mapping (fixture (a)) only; never PASS;
 *   CARVED_OUT   — a later-wave obligation (`W7-OWN-1/2/3`) or a NEEDS_HUMAN sign-off (`W7-HUM-*`); never PASS;
 *   EXTERNAL     — an external gate (`W7-EXT-*`); never PASS;
 *   INFORMATIONAL— K's parked-learner counts, mapped to `W7-EXT-CUTOVER` (must be zero there); never PASS;
 *   FAIL         — anything unmet. Verdict PASS iff the evidence is current, no global evidence finding exists, no item
 *                  FAILs and the wording check is clean.
 *
 * Global evidence findings (verdict FAIL): `skipped > 0` on any indexed report, a command without its `kind: "log"`
 * entry, a SKIPPED marker line in any captured log, a K report with verdict `NO_COMPARABLE_LEARNERS` or a CLEAN K report
 * whose `compared` is 0. Any item that is reported PASS although it is a never-PASS item (by id or by a `W7-OWN-*` /
 * `W7-HUM-*` / `W7-EXT-*` owner), or a missing required item, FAILs.
 *
 * Evidence identity ("stale"; WAVE6 §4 W6-G rule, masks adapted): the evidence is current iff
 *  (1) the index's `porcelainAtStart` and `porcelainAtEnd` list nothing outside `docs/**` (and every command exited 0);
 *  (2) every indexed file's sha256 matches;
 *  (3) the post-evidence diff (`git diff --name-only <evidenceCommit> HEAD`, plus uncommitted and untracked working-tree
 *      changes) lists only `docs/**`, `*.md` and W7-O's three registry files, each accepted only when its AST-masked
 *      print is byte-identical at `evidenceCommit` and at HEAD / in the working tree:
 *        - `scripts/check-core-runtime-boundaries.ts`: `currentAuthority` and `notes` of the `learning`
 *          `migrationGovernance` entry (only that entry) replaced by `""`;
 *        - `src/test/architecture-boundaries.test.ts`: the closure-coupling `it(...)` call replaced by an empty statement
 *          (the unique `it` directly in `describe("M8 migration governance state machine", …)` whose title matches
 *          `^keeps the Wave .* governance notes truthful`; zero / several matches or a changed describe title → stale);
 *        - `src/lib/migration/contexts.ts`: printed with `removeComments: true`.
 *
 * Usage:
 *   npx tsx scripts/w7/learning-readiness-gate.ts [--index <evidence-index.json>] [--out <gate.json>]
 *   npx tsx scripts/w7/learning-readiness-gate.ts --docs-only      # the §M42 / closure wording check alone (after W7-O)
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
  LEARNER_HOME_ROUTE,
  PARITY_REPORT_SCHEMA,
  PARITY_RUN_ROLES,
  PREPARATION_ROUTES,
  REPO_ROOT,
  SNAPSHOT_ROUTES,
  VITEST_EVIDENCE,
  W7X_REPORT_SCHEMA,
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

export const GATE_ID = "w7-learning-readiness";
export const GATE_VERSION = 1;
export const ARCHITECTURE_TEST_PATH = "src/test/architecture-boundaries.test.ts";
export { BOUNDARY_SCRIPT_PATH, CONTEXTS_PATH };
export const MASKED_GOVERNANCE_ENTRY = "learning";
export const MASKED_GOVERNANCE_FIELDS = ["currentAuthority", "notes"] as const;
export const ROADMAP_PATH = "docs/architecture/MIGRATION_ROADMAP.md";
export const CLOSURE_PATH = "docs/architecture/WAVE7_CLOSURE.md";
export const X_SKIPPED_MARKER = "[w7-learning-shadow-e2e] SKIPPED";

// ---------------------------------------------------------------------------------------------------------------------
// AST masks for W7-O's three registry files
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

/** `scripts/check-core-runtime-boundaries.ts` with `currentAuthority` / `notes` of the `learning` entry (only) blanked. */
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
      reasons.push(`post-evidence change outside docs/**, *.md and the W7-O registry rows: ${file}`);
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
      else if (current.printed !== base.printed) reasons.push(`${file} changed outside the W7-O-owned rows (${label} vs evidenceCommit)`);
    }
  }
  return { reasons, diff, head };
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate items
// ---------------------------------------------------------------------------------------------------------------------

/** K's per-learner checks (`LearningParityReport.Check`) that belong to the mapping-independent sections. */
export const EVIDENCE_CHECKS = ["EVIDENCE_MISSING", "EVIDENCE_EXTRA", "EVIDENCE_DIGEST"] as const;
export const SEQUENCE_CHECKS = ["APPLIED_SEQUENCE", "STREAM_HALTED"] as const;

export type Requirement =
  | { kind: "vitest"; name: string; caseTitle?: { label: string; test: RegExp } }
  | { kind: "junit-class"; module: SpringModule; report: SpringReport; fqcn: string }
  /** Every indexed Spring report whose class simple name matches `pattern` passed; at least `min` of them. */
  | { kind: "junit-pattern"; label: string; pattern: RegExp; min: number }
  /** `mustShow`: text the verbose reporter prints for the cited file; its absence means the `forbidden` scan proves nothing. */
  | { kind: "log-clean"; name: string; forbidden: string; mustShow: string }
  | { kind: "governance-legacy-authority" }
  | { kind: "x-report-complete" }
  | { kind: "x-backfill-complete" }
  | { kind: "x-historical-snapshot" }
  | { kind: "x-untouched-fan-in" }
  /** K's live CLEAN run: CLEAN, `compared` = X's seeded set (count and ids), `notCompared` all zero, `lagging = 0`. */
  | { kind: "k-live-clean" }
  /** K's live CLEAN run carries no finding of these checks (explicit, next to the verdict). */
  | { kind: "k-live-no-findings"; checks: readonly string[] }
  /** A negative control: the run of `role` is not CLEAN (`expect`: the verdict set and, optionally, a finding check). */
  | { kind: "k-negative-control"; role: ParityRunRole; verdicts: readonly string[]; findingChecks?: readonly string[] }
  /** A run of `role` is CLEAN for the mapping-independent checks with the concept section `BLOCKED_MAPPING`. */
  /** `reason`: the readiness outcome the run must exercise — K reports each blocked learner as `BLOCKED_MAPPING:<reason>`. */
  | { kind: "k-blocked-mapping"; role: ParityRunRole; reason: "NO_EFFECTIVE_MAPPING" | "NOT_READY" }
  /** The fixture-(a) run: CLEAN, TEST_PROFILE, concept section CLEAN, every compared learner READY. */
  | { kind: "k-fixture-a-ready" };

export type ItemDisposition = "PASS" | "DONE_LOCAL" | "CARVED_OUT" | "EXTERNAL" | "INFORMATIONAL";
export type ItemStatus = ItemDisposition | "FAIL";

export interface GateItemDefinition {
  id: string;
  title: string;
  /** Which roadmap row(s) the item stands for. */
  roadmap: string;
  /** The status a fully evidenced item takes. Only `PASS` items may ever be PASS. */
  disposition: ItemDisposition;
  /** `W7-OWN-*` / `W7-HUM-*` / `W7-EXT-*` (or another later-wave owner) for non-PASS dispositions. */
  owner?: string;
  /** Why the item is not PASS (non-PASS dispositions; must be non-empty). */
  reason?: string;
  requirements: readonly Requirement[];
}

const LRN: SpringModule = "platform-learning";
const APP: SpringModule = "platform-app";
const FND: SpringModule = "platform-foundation";
const X_FILE = (() => {
  const spec = VITEST_EVIDENCE.find((s) => s.name === "w7-learning-shadow-e2e");
  if (!spec) throw new Error("W7-G: w7-learning-shadow-e2e is not in VITEST_EVIDENCE");
  return spec.file;
})();

const vitest = (...names: string[]): Requirement[] => names.map((name) => ({ kind: "vitest", name }));
const failsafe = (module: SpringModule, ...fqcns: string[]): Requirement[] => fqcns.map((fqcn) => ({ kind: "junit-class", module, report: "failsafe", fqcn }));
const surefire = (module: SpringModule, ...fqcns: string[]): Requirement[] => fqcns.map((fqcn) => ({ kind: "junit-class", module, report: "surefire", fqcn }));
const X_E2E: Requirement[] = [
  { kind: "vitest", name: "w7-learning-shadow-e2e" },
  { kind: "log-clean", name: "w7-learning-shadow-e2e", forbidden: X_SKIPPED_MARKER, mustShow: X_FILE },
  { kind: "x-report-complete" },
];
const FIXTURE_A: Requirement[] = [...X_E2E, { kind: "k-fixture-a-ready" }];

export const W7_GATE_ITEMS: readonly GateItemDefinition[] = [
  // --- fences and governance ---------------------------------------------------------------------------------------
  {
    id: "w3f-fence-green",
    title: "The W3-F Preparation fence is green and unchanged",
    roadmap: "§M17 precondition: W3-F fence while learning is LEGACY_AUTHORITY",
    disposition: "PASS",
    requirements: [...vitest("selected-preparation-contract"), ...surefire(APP, "dev.kpssos.platform.PreparationTransportFenceTest")],
  },
  {
    id: "learning-legacy-authority",
    title: "learning stays LEGACY_AUTHORITY, targetProvisioned false, no context is TARGET_AUTHORITY",
    roadmap: "§M17.4 / M8 governance: no authority moved in Wave 7",
    disposition: "PASS",
    requirements: [{ kind: "governance-legacy-authority" }],
  },
  {
    id: "v019-frozen",
    title: "V019 is pinned and every historical migration unmodified",
    roadmap: "§M17.1 Learning schema provisioned (V019), migration history immutable",
    disposition: "PASS",
    requirements: [
      ...surefire(FND, "dev.kpssos.platform.foundation.migration.MigrationHistoryImmutabilityTest"),
      ...failsafe(LRN, "dev.kpssos.platform.learning.LearningSchemaIT", "dev.kpssos.platform.learning.LearningPrivilegeIT"),
    ],
  },
  {
    id: "spring-learning-suite",
    title: "Every Learning*IT and Wave7*AppIT passed (no skip)",
    roadmap: "§M17.1 / §M17.2 Spring Learning module (T16 Spring evidence)",
    disposition: "PASS",
    requirements: [
      { kind: "junit-pattern", label: "Learning*IT", pattern: /^Learning\w*IT$/, min: 12 },
      { kind: "junit-pattern", label: "Wave7*AppIT", pattern: /^Wave7\w*AppIT$/, min: 1 },
      ...failsafe(LRN, "dev.kpssos.platform.learning.persistence.LearningStoresIT", "dev.kpssos.platform.learning.backfill.LearningBackfillIT", "dev.kpssos.platform.learning.shadow.LearningShadowConsumerIT", "dev.kpssos.platform.learning.shadow.LearningShadowReplayParityIT"),
      ...failsafe(APP, "dev.kpssos.platform.app.it.Wave7CompositionAppIT", "dev.kpssos.platform.app.it.Wave7DefaultBootIT", "dev.kpssos.platform.app.it.LearningDefaultBootIT", "dev.kpssos.platform.app.learning.parity.LearningParityCliIT"),
      ...surefire(LRN, "dev.kpssos.platform.learning.parity.LearningParityReconcilerTest", "dev.kpssos.platform.learning.LearningArchTest"),
    ],
  },
  // --- producer, relay, baseline -----------------------------------------------------------------------------------
  {
    id: "learning-fact-contracts",
    title: "Learning fact and baseline contracts (W7-C)",
    roadmap: "§M17.2 shadow mode: producer fact contracts",
    disposition: "PASS",
    requirements: vitest("topic-progress-changed-contract", "wrong-answer-changed-contract", "sr-review-recorded-contract", "study-session-state-changed-contract", "sr-item-state-changed-contract", "learning-text-digest", "learning-baseline-snapshot"),
  },
  {
    id: "baseline-snapshot-watermark",
    title: "Legacy baseline route at a watermark, read golden unchanged (W7-B)",
    roadmap: "§M17.3 backfill: snapshot + watermark",
    disposition: "PASS",
    requirements: vitest("learning-legacy-values", "learning-baseline-route", "learning-baseline-ceiling", "learning-baseline.live-pg", "w7-progress-read-golden", "w7-learner-home-unaffected", "w7-learning-read-path-inventory", "learning-baseline-caller-ceiling"),
  },
  {
    id: "producer-facts-in-transaction",
    title: "progress-api writes emit gapless learning facts in-transaction (W7-P)",
    roadmap: "§M17.2 shadow mode: live tail producer",
    disposition: "PASS",
    requirements: vitest("learning-fact-producer", "learning-fact-legacy-values", "learning-write-path-scan", "learning-fact-producer.live-pg"),
  },
  {
    id: "platform-relay",
    title: "progress -> platform_event_backbone relay, off by default (W7-T)",
    roadmap: "§M17.2 shadow mode: relay",
    disposition: "PASS",
    requirements: vitest("platform-outbox-relay", "platform-relay-config", "platform-outbox-relay.live-pg"),
  },
  {
    id: "domain-rules-recorded-defaults",
    title: "GLK / concept-progress / SR-merge default policies match their goldens (TS mirrors, W7-D1/D2)",
    roadmap: "§M19 / §M20 / §M17.1 recorded default policies (implementation only; sign-offs are separate items)",
    disposition: "PASS",
    requirements: [
      ...vitest("learning-glk-baseline", "learning-prep-concept-progress", "legacy-formula-fixture-parity", "learning-differential-corpus", "learning-sr-merge"),
      ...surefire(LRN, "dev.kpssos.platform.learning.domain.glk.GlkBaselineRuleGoldenTest", "dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRuleGoldenTest", "dev.kpssos.platform.learning.domain.sr.SrMergeGoldenTest", "dev.kpssos.platform.learning.domain.evidence.LiveEvidenceSetTest"),
    ],
  },
  // --- W7-X cross-runtime proof + K ----------------------------------------------------------------------------------
  {
    id: "backfill-complete",
    title: "Spring backfill at the captured watermarks: parked = 0, skipped = 0, quarantined = 0, every seeded learner completed",
    roadmap: "§M17.3 backfill (snapshot + watermark + live-tail)",
    disposition: "PASS",
    requirements: [...X_E2E, { kind: "x-backfill-complete" }, ...failsafe(LRN, "dev.kpssos.platform.learning.backfill.LearningBackfillIT")],
  },
  {
    id: "shadow-live-parity",
    title: "Shadow mode: K's live run is CLEAN with compared = the seeded set, notCompared all zero, lagging 0",
    roadmap: "§M17.2 shadow mode; §M18.5 / §M33 mirror parity (canonical checksums, review-sequence hash, mastery T20, completion)",
    disposition: "PASS",
    requirements: [
      ...X_E2E,
      { kind: "k-live-clean" },
      { kind: "k-negative-control", role: "injected-drift", verdicts: ["MISMATCH"] },
      ...vitest("w7-learning-reconciliation-independent"),
    ],
  },
  {
    id: "evidence-completeness",
    title: "Evidence completeness: LiveEvidenceSet set equality (zero missing, zero fabricated)",
    roadmap: "§M18.5 / §M33 evidence-completeness row",
    disposition: "PASS",
    requirements: [...X_E2E, { kind: "k-live-clean" }, { kind: "k-live-no-findings", checks: [...EVIDENCE_CHECKS, "PROVENANCE"] }],
  },
  {
    id: "applied-sequence-gap-free",
    title: "Consumed stream: applied learning_fact_stream sequence gap-free (C36, consumed half)",
    roadmap: "§M18.5 stream row / §M33 'stream sequence gap-free' (consumed half)",
    disposition: "PASS",
    requirements: [
      ...X_E2E,
      { kind: "k-live-clean" },
      { kind: "k-live-no-findings", checks: SEQUENCE_CHECKS },
      { kind: "k-negative-control", role: "sequence-gap", verdicts: ["INCIDENT", "MISMATCH"], findingChecks: SEQUENCE_CHECKS },
    ],
  },
  {
    id: "spring-own-stream-aggregate-version",
    title: "Spring-own per-stream aggregate_version (C36, Spring half)",
    roadmap: "§M18.5 stream row (Spring-own-stream half)",
    disposition: "CARVED_OUT",
    owner: "W7-EXT-CUTOVER",
    reason: "C36: Spring Learning has no own event stream in Wave 7 (no learning.platform_outbox, no learning.* fact); the authority wave adds the stream and its version.",
    requirements: [],
  },
  {
    id: "historical-snapshot-non-interference",
    title: "Historical snapshot: Wave 7 actions change no Preparation read and no control-set learner-home (capture A/B/C)",
    roadmap: "§M18.5 / §M33 'Historical snapshot' row (zero-change half, non-interference)",
    disposition: "PASS",
    requirements: [...X_E2E, { kind: "x-historical-snapshot" }],
  },
  {
    id: "readiness-sealed-snapshot",
    title: "Preparation Readiness sealed snapshot (M13.4)",
    roadmap: "§M18.5 / §M33 historical report; §M19 sealed snapshot (C27)",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-2",
    reason: "C27: no Learning-owned Preparation Readiness model or sealed snapshot exists in Wave 7; a W7-EXT-CUTOVER prerequisite.",
    requirements: [],
  },
  {
    id: "readiness-tolerance",
    title: "Preparation readiness within tolerance",
    roadmap: "§M18.5 / §M17.2 'Preparation readiness' row (C28)",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-2",
    reason: "C28: no readiness model exists on either side; the completion half is checked exactly by K (shadow-live-parity).",
    requirements: [],
  },
  {
    id: "prep-progress-exam-scoped-mastery",
    title: "Exam-scoped mastery of PreparationProgress",
    roadmap: "§M17.1 PreparationProgress 'incl. exam-scoped mastery/readiness' (C28)",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-2",
    reason: "C28: topic-level preparation_progress carries completion only; no exam-scoped mastery model exists on either side.",
    requirements: [],
  },
  {
    id: "point-in-time-insufficient-history",
    title: "Pre-migration point-in-time global queries answer 'insufficient historical evidence'",
    roadmap: "§M19 point-in-time row (C34)",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-3",
    reason: "C34: vacuous in Wave 7 (no Learning read query exists); the first Learning read path must answer it.",
    requirements: [],
  },
  {
    id: "parked-learners",
    title: "K's parked-learner counts (NO_BASELINE, ELIGIBILITY_NOT_ESTABLISHED), informational",
    roadmap: "§M18.5 parked learners → W7-EXT-CUTOVER (must be zero there)",
    disposition: "INFORMATIONAL",
    owner: "W7-EXT-CUTOVER",
    reason: "Wave 7 reports parked learners informationally; W7-EXT-CUTOVER requires both counts to be zero.",
    requirements: [...X_E2E, { kind: "k-live-clean" }],
  },
  // --- concept section (synthetic sealed mapping only) ---------------------------------------------------------------
  {
    id: "concept-section-blocked-without-readiness",
    title: "The concept section is BLOCKED_MAPPING with no seal and with fixture (b) NOT_READY",
    roadmap: "§M18.4 concept mapping requirement (readiness gating)",
    disposition: "PASS",
    // No seal → readiness NO_EFFECTIVE_MAPPING; fixture (b) is sealed with needs_concept topics → NEEDS_CONCEPT_TOPICS,
    // which the platform-app resolution adapter answers as NOT_READY (CurriculumConceptResolutionAdapter, T9).
    requirements: [
      ...X_E2E,
      { kind: "k-blocked-mapping", role: "blocked-no-seal", reason: "NO_EFFECTIVE_MAPPING" },
      { kind: "k-blocked-mapping", role: "blocked-not-ready", reason: "NOT_READY" },
    ],
  },
  {
    id: "global-sr-due-set-synthetic",
    title: "Global SR due-set check on the synthetic sealed mapping (fixture (a))",
    roadmap: "§M20.3 / §M18.5 SR-due row (synthetic half)",
    disposition: "DONE_LOCAL",
    owner: "W7-OWN-1",
    reason: "Proven on the synthetic sealed mapping (fixture (a)) only; the real-data half is global-sr-due-set-real (W7-OWN-1).",
    requirements: FIXTURE_A,
  },
  {
    id: "concept-progress-synthetic",
    title: "PreparationProgress(preparation_id, concept_id) through the mapping fan-in, incl. an N:1 untouched fan-in topic",
    roadmap: "§M17.1 PreparationProgress(preparation_id, concept_id) (synthetic half, D-W7-29)",
    disposition: "DONE_LOCAL",
    owner: "W7-OWN-1",
    reason: "Proven on the synthetic sealed mapping (fixture (a)) only; the real-data half is concept-progress-real (W7-OWN-1).",
    requirements: [...FIXTURE_A, { kind: "x-untouched-fan-in" }],
  },
  {
    id: "glk-contributors-synthetic",
    title: "GLK records which legacy topics contributed (K's GLK contributor check, fixture (a))",
    roadmap: "§M19 'record which legacy topics contributed' (synthetic half)",
    disposition: "DONE_LOCAL",
    owner: "W7-OWN-1",
    reason: "Proven on the synthetic sealed mapping (fixture (a)) only; the real-data half is glk-contributors-real (W7-OWN-1).",
    requirements: FIXTURE_A,
  },
  {
    id: "global-sr-due-set-real",
    title: "Global SR due set on real data",
    roadmap: "§M20.3 / §M18.5 SR-due row (real-data half)",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-1",
    reason: "Needs the real topic → concept mapping (W7-HUM-TOPIC-CONCEPT-MAPPING); no seal exists.",
    requirements: [],
  },
  {
    id: "concept-progress-real",
    title: "Concept-level PreparationProgress on real data",
    roadmap: "§M17.1 PreparationProgress(preparation_id, concept_id) (real-data half)",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-1",
    reason: "Needs the real topic → concept mapping; no seal exists.",
    requirements: [],
  },
  {
    id: "glk-contributors-real",
    title: "GLK contributors on real data",
    roadmap: "§M19 contributor row (real-data half)",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-1",
    reason: "Needs the real topic → concept mapping; no seal exists.",
    requirements: [],
  },
  {
    id: "real-topic-concept-mapping",
    title: "Real topic → concept mapping (seal, readiness READY on real data)",
    roadmap: "§M18.4 concept mapping requirement (real mapping); §M13.3",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-1",
    reason: "The mapping exercise is NEEDS_HUMAN W7-HUM-TOPIC-CONCEPT-MAPPING (= W3-OWN-2); Wave 7 ships the worksheet only.",
    requirements: [],
  },
  {
    id: "ke-redirect-following",
    title: "KE redirect-following after the seal (D-W7-15)",
    roadmap: "§M18.4 concept mapping (KE redirect after the seal)",
    disposition: "CARVED_OUT",
    owner: "W7-OWN-1",
    reason: "D-W7-15: a redirected concept is NOT_USABLE in Wave 7; following redirects is the real re-key wave.",
    requirements: [],
  },
  {
    id: "glk-aggregation-split-rule",
    title: "GLK many:1 aggregation and 1:N split rule (glk-baseline-v1 is a recorded default)",
    roadmap: "§M19 aggregation rule; §M18.4 split rule (C33)",
    disposition: "CARVED_OUT",
    owner: "W7-HUM-GLK-RULE-SIGNOFF",
    reason: "C33 / D-W7-10: glk-baseline-v1 is a recorded default, not a validated domain decision; blocks real-data GLK execution.",
    requirements: [],
  },
  {
    id: "prep-concept-progress-rule",
    title: "Topic completion → concept progress rule (prep-concept-progress-v1 is a recorded default)",
    roadmap: "§M17.1 concept-level PreparationProgress; §M18.4 1:N split rule for completion (C37)",
    disposition: "CARVED_OUT",
    owner: "W7-HUM-PREP-CONCEPT-RULE-SIGNOFF",
    reason: "C37 / D-W7-29: prep-concept-progress-v1 is a recorded default; blocks real-data concept-progress execution.",
    requirements: [],
  },
  {
    id: "sr-merge-algorithm",
    title: "Global SR merge algorithm (sr-merge-v1 is a recorded default)",
    roadmap: "§M20.2 / §M42 Global SR merge",
    disposition: "CARVED_OUT",
    owner: "W7-HUM-SR-MERGE-SIGNOFF",
    reason: "algorithm OPEN — default policy sr-merge-v1 implemented locally, W7-HUM-SR-MERGE-SIGNOFF pending.",
    requirements: [],
  },
  // --- explicit items for the remaining roadmap rows ------------------------------------------------------------------
  {
    id: "learning-evidence-assessment-outcomes",
    title: "Learning Evidence '+ assessment outcomes'",
    roadmap: "§M17.1 Learning Evidence (assessment outcomes half, C8)",
    disposition: "CARVED_OUT",
    owner: "WAVE9-ATTEMPT-ENGINE",
    reason: "C8: no assessment outcome feeds Learning today; the Wave 9 attempt engine adds it.",
    requirements: [],
  },
  {
    id: "preparation-concept-priority",
    title: "PreparationConceptPriority (optional)",
    roadmap: "§M17.1 PreparationConceptPriority (T2 item 5)",
    disposition: "CARVED_OUT",
    owner: "WAVE8-PLANNER",
    reason: "Not provisioned in Wave 7; added with Planner.",
    requirements: [],
  },
  {
    id: "shadow-lag-criteria",
    title: "Shadow lag criteria (sustained clean window, lag threshold)",
    roadmap: "§M17.3 lag criteria",
    disposition: "EXTERNAL",
    owner: "W7-EXT-DEPLOYED-SHADOW",
    reason: "Needs a deployed relay + backbone + Spring shadow over a sustained window.",
    requirements: [],
  },
  {
    id: "cutover-stages",
    title: "Cutover stages (TARGET_AUTHORITY → LEGACY_RETIRED)",
    roadmap: "§M17.4 cutover; §M18.6",
    disposition: "EXTERNAL",
    owner: "W7-EXT-CUTOVER",
    reason: "No authority moves in Wave 7.",
    requirements: [],
  },
  {
    id: "old-schema-retirement",
    title: "Old schema retirement",
    roadmap: "§M17.5 old schema retirement; §M18.7",
    disposition: "EXTERNAL",
    owner: "W7-EXT-CUTOVER",
    reason: "Retirement follows the cutover.",
    requirements: [],
  },
  {
    id: "progress-writer-fence-drill",
    title: "Local progress writer fence drill: FENCED only when route and direct-DB negatives both fail (W7-N)",
    roadmap: "§M17.4 / §M35 writer fence (local drill)",
    disposition: "PASS",
    requirements: vitest("w7-progress-fence"),
  },
  {
    id: "progress-writer-fence-production",
    title: "Writer fence on the real DB with independent verification",
    roadmap: "§M17.4 / §M35 writer fence (production)",
    disposition: "EXTERNAL",
    owner: "W7-EXT-WRITER-FENCE",
    reason: "The production run is an external gate.",
    requirements: [],
  },
  {
    id: "topic-reference-census-local",
    title: "Topic reference census and mapping worksheet tooling (W7-N, seeded data)",
    roadmap: "§M18.1 / §M18.4 topic reference census and worksheet (tooling)",
    disposition: "PASS",
    requirements: vitest("w7-topic-reference-census", "w7-topic-concept-worksheet"),
  },
  {
    id: "topic-reference-census-production",
    title: "Topic reference census on production data",
    roadmap: "§M18.1 / §M18.4 topic reference census (production)",
    disposition: "EXTERNAL",
    owner: "W7-EXT-TOPIC-CENSUS",
    reason: "The production census is an external gate.",
    requirements: [],
  },
];

/** Item ids that may never be PASS (every default item whose disposition is not PASS). */
export const NEVER_PASS_ITEM_IDS: ReadonlySet<string> = new Set(W7_GATE_ITEMS.filter((i) => i.disposition !== "PASS").map((i) => i.id));
/** Every default item id must be present in an evaluated item list. */
export const REQUIRED_ITEM_IDS: readonly string[] = W7_GATE_ITEMS.map((i) => i.id);
export const NEVER_PASS_OWNER = /^W7-(OWN|HUM|EXT)-/;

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

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isUuidLike(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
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

// --- W7-X report ----------------------------------------------------------------------------------------------------

interface XReportView {
  seeded: string[];
  active: string[];
  control: string[];
  backfill: Json;
  captures: Record<"A" | "B" | "C", Json>;
  untouched: Json | null;
  parityRuns: Record<string, unknown>;
  skippedParts: unknown[];
}

/** X's report, validated for shape (problems listed instead of a view). */
function loadXReport(loaded: Loaded): { x: XReportView } | { problems: string[] } {
  const res = loadJson(loaded, X_REPORT_PATH, "x-report");
  if ("problems" in res) return res;
  const j = res.json;
  const problems: string[] = [];
  if (j.schema !== W7X_REPORT_SCHEMA) problems.push(`${X_REPORT_PATH}: schema is ${JSON.stringify(j.schema ?? null)}, expected "${W7X_REPORT_SCHEMA}"`);
  const seededObj = isObject(j.seededLearners) ? j.seededLearners : null;
  const ids = seededObj && Array.isArray(seededObj.ids) ? seededObj.ids : null;
  const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every(isUuidLike) ? (v as string[]) : null);
  const seeded = strList(ids);
  if (!seeded) problems.push(`${X_REPORT_PATH}: seededLearners.ids is not a list of user ids`);
  else {
    if (seededObj!.count !== seeded.length) problems.push(`${X_REPORT_PATH}: seededLearners.count (${String(seededObj!.count)}) differs from its id list (${seeded.length})`);
    if (new Set(seeded).size !== seeded.length) problems.push(`${X_REPORT_PATH}: seededLearners.ids lists a learner twice`);
    if (seeded.length === 0) problems.push(`${X_REPORT_PATH}: no seeded learner`);
  }
  const active = strList(j.activeSet);
  const control = strList(j.controlSet);
  if (!active) problems.push(`${X_REPORT_PATH}: activeSet is not a list of user ids`);
  if (!control) problems.push(`${X_REPORT_PATH}: controlSet is not a list of user ids`);
  if (seeded && active && control) {
    if (active.length === 0) problems.push(`${X_REPORT_PATH}: the active set is empty`);
    if (control.length < 3) problems.push(`${X_REPORT_PATH}: the control set has ${control.length} learner(s), at least 3 required`);
    const union = new Set([...active, ...control]);
    if (active.some((id) => control.includes(id))) problems.push(`${X_REPORT_PATH}: the active and control sets overlap`);
    if (union.size !== seeded.length || seeded.some((id) => !union.has(id))) problems.push(`${X_REPORT_PATH}: active ∪ control is not the seeded set`);
  }
  if (!isObject(j.backfill)) problems.push(`${X_REPORT_PATH}: backfill is missing`);
  const snap = isObject(j.historicalSnapshot) && isObject(j.historicalSnapshot.captures) ? j.historicalSnapshot.captures : null;
  if (!snap || !isObject(snap.A) || !isObject(snap.B) || !isObject(snap.C)) problems.push(`${X_REPORT_PATH}: historicalSnapshot.captures A / B / C are missing`);
  if (j.untouchedFanInCase !== null && !isObject(j.untouchedFanInCase)) problems.push(`${X_REPORT_PATH}: untouchedFanInCase is neither null nor an object`);
  if (!isObject(j.parityRuns)) problems.push(`${X_REPORT_PATH}: parityRuns is missing`);
  else {
    const missingRoles = PARITY_RUN_ROLES.filter((role) => typeof (j.parityRuns as Json)[role] !== "string");
    if (missingRoles.length > 0) problems.push(`${X_REPORT_PATH}: parityRuns lacks ${missingRoles.join(", ")}`);
    const unknownRoles = Object.keys(j.parityRuns).filter((role) => !(PARITY_RUN_ROLES as readonly string[]).includes(role));
    if (unknownRoles.length > 0) problems.push(`${X_REPORT_PATH}: parityRuns has unknown role(s) ${unknownRoles.join(", ")}`);
    const paths = PARITY_RUN_ROLES.map((role) => (j.parityRuns as Json)[role]).filter((v): v is string => typeof v === "string");
    if (new Set(paths).size !== paths.length) problems.push(`${X_REPORT_PATH}: parityRuns cites one K report for more than one role (each role needs its own run)`);
  }
  if (!Array.isArray(j.skippedParts)) problems.push(`${X_REPORT_PATH}: skippedParts is missing`);
  if (problems.length > 0) return { problems };
  return {
    x: {
      seeded: seeded!,
      active: active!,
      control: control!,
      backfill: j.backfill as Json,
      captures: { A: snap!.A as Json, B: snap!.B as Json, C: snap!.C as Json },
      untouched: (j.untouchedFanInCase as Json | null) ?? null,
      parityRuns: j.parityRuns as Json,
      skippedParts: j.skippedParts as unknown[],
    },
  };
}

// --- K parity reports -------------------------------------------------------------------------------------------------

interface ParityView {
  rel: string;
  verdict: string;
  profile: string;
  compared: number;
  notCompared: Record<string, number>;
  lagging: number;
  incident: number;
  globalFindingCount: number;
  conceptSection: string;
  learners: Array<{ userId: string; status: string; conceptStatus: string | null; checks: string[] }>;
  truncated: boolean;
}

const COMPARED_STATUSES = new Set(["CLEAN", "MISMATCH", "BLOCKED_MAPPING"]);

/** Parses one K report (`LearningParityReport.toJson()`); problems instead of a view when it is not one. */
export function parseParityReport(rel: string, j: Json): { view: ParityView } | { problems: string[] } {
  const problems: string[] = [];
  if (j.schema !== PARITY_REPORT_SCHEMA) problems.push(`${rel}: schema is ${JSON.stringify(j.schema ?? null)}, expected "${PARITY_REPORT_SCHEMA}"`);
  const int = (field: string): number => {
    const v = j[field];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
      problems.push(`${rel}: ${field} is not a non-negative integer`);
      return -1;
    }
    return v;
  };
  const compared = int("compared");
  const lagging = int("lagging");
  const incident = int("incident");
  const globalFindingCount = int("globalFindingCount");
  const notCompared: Record<string, number> = {};
  if (!isObject(j.notCompared)) problems.push(`${rel}: notCompared is missing`);
  else {
    for (const [k, v] of Object.entries(j.notCompared)) {
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0) problems.push(`${rel}: notCompared.${k} is not a count`);
      else notCompared[k] = v;
    }
  }
  if (typeof j.verdict !== "string") problems.push(`${rel}: verdict is missing`);
  if (typeof j.profile !== "string") problems.push(`${rel}: profile is missing`);
  if (typeof j.conceptSection !== "string") problems.push(`${rel}: conceptSection is missing`);
  const learners: ParityView["learners"] = [];
  if (!Array.isArray(j.learners)) problems.push(`${rel}: learners is missing`);
  else {
    for (const raw of j.learners) {
      if (!isObject(raw) || !isUuidLike(raw.userId) || typeof raw.status !== "string" || !Array.isArray(raw.findings)) {
        problems.push(`${rel}: a learner entry is malformed`);
        continue;
      }
      const checks = raw.findings.map((f) => (isObject(f) && typeof f.check === "string" ? f.check : "?"));
      if (typeof raw.findingCount === "number" && raw.findingCount !== raw.findings.length) problems.push(`${rel}: learner ${raw.userId} lists ${raw.findings.length} of ${raw.findingCount} findings (truncated)`);
      learners.push({ userId: raw.userId, status: raw.status, conceptStatus: typeof raw.conceptStatus === "string" ? raw.conceptStatus : null, checks });
    }
  }
  if (problems.length > 0) return { problems };
  return {
    view: {
      rel,
      verdict: j.verdict as string,
      profile: j.profile as string,
      compared,
      notCompared,
      lagging,
      incident,
      globalFindingCount,
      conceptSection: j.conceptSection as string,
      learners,
      truncated: j.learnersTruncated === true,
    },
  };
}

function loadParityRun(loaded: Loaded, x: XReportView, role: ParityRunRole): { view: ParityView } | { problems: string[] } {
  const rel = x.parityRuns[role];
  if (typeof rel !== "string" || !isSafeRelative(rel)) return { problems: [`${X_REPORT_PATH}: parityRuns["${role}"] names no evidence-relative K report`] };
  const res = loadJson(loaded, rel, "parity-report");
  if ("problems" in res) return res;
  return parseParityReport(rel, res.json);
}

function comparedIds(view: ParityView): string[] {
  return view.learners.filter((l) => COMPARED_STATUSES.has(l.status)).map((l) => l.userId);
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  const sa = new Set(a);
  return sa.size === new Set(b).size && b.every((v) => sa.has(v));
}

/** The live CLEAN run's problems (empty = CLEAN with compared = the seeded set, notCompared all zero, lagging 0). */
function liveCleanProblems(view: ParityView, x: XReportView): string[] {
  const p: string[] = [];
  const rel = view.rel;
  if (view.verdict !== "CLEAN") p.push(`${rel}: K verdict is ${view.verdict}, not CLEAN`);
  if (view.compared === 0) p.push(`${rel}: compared = 0`);
  if (view.truncated) p.push(`${rel}: the learner list is truncated`);
  const ids = comparedIds(view);
  if (view.compared !== x.seeded.length) p.push(`${rel}: compared = ${view.compared}, but W7-X seeded ${x.seeded.length} learner(s)`);
  if (!sameSet(ids, x.seeded)) p.push(`${rel}: the compared learner ids differ from W7-X's seeded learner ids`);
  if (ids.length !== view.compared) p.push(`${rel}: compared (${view.compared}) differs from its compared learner entries (${ids.length})`);
  const nc = Object.entries(view.notCompared).filter(([, n]) => n !== 0);
  if (nc.length > 0) p.push(`${rel}: notCompared is not all zero (${nc.map(([k, n]) => `${k}=${n}`).join(", ")})`);
  if (view.lagging !== 0) p.push(`${rel}: lagging = ${view.lagging}`);
  if (view.incident !== 0) p.push(`${rel}: incident = ${view.incident}`);
  if (view.globalFindingCount !== 0) p.push(`${rel}: globalFindingCount = ${view.globalFindingCount}`);
  const notClean = view.learners.filter((l) => l.status !== "CLEAN" && l.status !== "BLOCKED_MAPPING");
  if (notClean.length > 0) p.push(`${rel}: ${notClean.length} learner(s) not CLEAN for the mapping-independent checks`);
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
    case "governance-legacy-authority":
      return [GOVERNANCE_STATE_PATH];
    case "x-report-complete":
    case "x-backfill-complete":
    case "x-historical-snapshot":
    case "x-untouched-fan-in":
      return [X_REPORT_PATH];
    case "k-live-clean":
    case "k-live-no-findings":
      return [`${X_REPORT_PATH}#parityRuns.live-clean`];
    case "k-negative-control":
    case "k-blocked-mapping":
      return [`${X_REPORT_PATH}#parityRuns.${req.role}`];
    case "k-fixture-a-ready":
      return [`${X_REPORT_PATH}#parityRuns.fixture-a-clean`];
  }
}

function matchesMethodlessClass(fqcn: string, pattern: RegExp): boolean {
  const simple = fqcn.slice(fqcn.lastIndexOf(".") + 1);
  return pattern.test(simple);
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

interface CheckContext {
  loaded: Loaded;
  x: { x: XReportView } | { problems: string[] };
  details: Record<string, unknown>;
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
      if (recomputed.tests !== item.entry.tests || recomputed.skipped !== item.entry.skipped || recomputed.failures !== item.entry.failures) {
        problems.push(`${rel}: index counts differ from the file`);
      }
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
    case "junit-pattern": {
      const problems: string[] = [];
      let count = 0;
      for (const [rel, item] of loaded) {
        const m = /^spring\/[^/]+\/(?:surefire|failsafe)-reports\/TEST-(.+)\.xml$/.exec(rel);
        if (!m || !matchesMethodlessClass(m[1]!, req.pattern)) continue;
        count++;
        if (item.text === null) problems.push(`${rel}: ${item.problem ?? "unreadable"}`);
        else problems.push(...checkJUnitText(rel, item.entry, item.text, m[1]!));
      }
      if (count < req.min) problems.push(`${req.label}: ${count} report(s) indexed, at least ${req.min} required`);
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
        const learning = isObject(gov.learning) ? gov.learning.migrationState : undefined;
        if (learning !== "LEGACY_AUTHORITY") problems.push(`learning migrationState is ${JSON.stringify(learning ?? null)}, not "LEGACY_AUTHORITY"`);
        for (const [key, value] of Object.entries(gov)) {
          const state = isObject(value) ? value.migrationState : null;
          if (state === "TARGET_AUTHORITY") problems.push(`${key} is TARGET_AUTHORITY`);
          else if (typeof state !== "string") problems.push(`${key}: migrationState is not a literal (cannot prove it is not TARGET_AUTHORITY)`);
        }
      }
      if (ctx2) {
        const tp = isObject(ctx2.learning) ? ctx2.learning.targetProvisioned : undefined;
        if (tp !== false) problems.push(`MIGRATION_CONTEXTS.learning.targetProvisioned is ${JSON.stringify(tp ?? null)}, not false`);
      }
      return problems;
    }
    case "x-report-complete":
      return withX((x) => (x.skippedParts.length > 0 ? [`${X_REPORT_PATH}: skipped parts ${JSON.stringify(x.skippedParts)} (no skip is evidence, T17)`] : []));
    case "x-backfill-complete":
      return withX((x) => {
        const p: string[] = [];
        for (const field of ["parked", "skipped", "quarantined"]) {
          if (x.backfill[field] !== 0) p.push(`${X_REPORT_PATH}: backfill.${field} = ${JSON.stringify(x.backfill[field] ?? null)}, expected 0 (a parked learner)`);
        }
        if (x.backfill.completedCheckpoints !== x.seeded.length) p.push(`${X_REPORT_PATH}: backfill.completedCheckpoints = ${JSON.stringify(x.backfill.completedCheckpoints ?? null)}, expected ${x.seeded.length} (every seeded learner)`);
        return p;
      });
    case "x-historical-snapshot":
      return withX((x) => historicalSnapshotProblems(x));
    case "x-untouched-fan-in":
      return withX((x) => {
        const c = x.untouched;
        if (c === null) return [`${X_REPORT_PATH}: no N:1 untouched-fan-in-topic case recorded (the concept-progress check would be vacuous)`];
        const p: string[] = [];
        if (!isUuidLike(c.userId) || !x.seeded.includes(c.userId)) p.push(`${X_REPORT_PATH}: untouchedFanInCase.userId is not a seeded learner`);
        if (typeof c.conceptId !== "string" || c.conceptId === "") p.push(`${X_REPORT_PATH}: untouchedFanInCase.conceptId is missing`);
        if (typeof c.topicKey !== "string" || c.topicKey === "") p.push(`${X_REPORT_PATH}: untouchedFanInCase.topicKey is missing`);
        const run = loadParityRun(loaded, x, "fixture-a-clean");
        if ("problems" in run) return [...p, ...run.problems];
        const learner = run.view.learners.find((l) => l.userId === c.userId);
        if (!learner || learner.status !== "CLEAN" || learner.conceptStatus !== "READY") p.push(`${run.view.rel}: the untouched-fan-in learner is not compared CLEAN with concept status READY`);
        return p;
      });
    case "k-live-clean":
      return withX((x) => {
        const run = loadParityRun(loaded, x, "live-clean");
        if ("problems" in run) return run.problems;
        const nc = run.view.notCompared;
        ctx.details.parked = { NO_BASELINE: nc.NO_BASELINE ?? 0, ELIGIBILITY_NOT_ESTABLISHED: nc.ELIGIBILITY_NOT_ESTABLISHED ?? 0, report: run.view.rel };
        return liveCleanProblems(run.view, x);
      });
    case "k-live-no-findings":
      return withX((x) => {
        const run = loadParityRun(loaded, x, "live-clean");
        if ("problems" in run) return run.problems;
        const hits = run.view.learners.filter((l) => l.checks.some((c) => req.checks.includes(c)));
        return hits.length > 0 ? [`${run.view.rel}: ${hits.length} learner(s) with a ${req.checks.join(" / ")} finding`] : [];
      });
    case "k-negative-control":
      return withX((x) => {
        const run = loadParityRun(loaded, x, req.role);
        if ("problems" in run) return run.problems;
        const p: string[] = [];
        if (!req.verdicts.includes(run.view.verdict)) p.push(`${run.view.rel}: the ${req.role} negative control reads ${run.view.verdict}, expected ${req.verdicts.join(" or ")}`);
        if (req.findingChecks && !run.view.learners.some((l) => l.checks.some((c) => req.findingChecks!.includes(c)))) {
          p.push(`${run.view.rel}: the ${req.role} negative control carries no ${req.findingChecks.join(" / ")} finding`);
        }
        return p;
      });
    case "k-blocked-mapping":
      return withX((x) => {
        const run = loadParityRun(loaded, x, req.role);
        if ("problems" in run) return run.problems;
        const v = run.view;
        const p: string[] = [];
        if (v.verdict !== "CLEAN") p.push(`${v.rel}: K verdict is ${v.verdict}, not CLEAN for the mapping-independent checks`);
        if (v.compared === 0) p.push(`${v.rel}: compared = 0`);
        if (v.conceptSection !== "BLOCKED_MAPPING") p.push(`${v.rel}: concept section is ${v.conceptSection}, expected BLOCKED_MAPPING`);
        if (v.learners.some((l) => l.conceptStatus === "READY")) p.push(`${v.rel}: a learner reads READY without readiness`);
        const expected = `BLOCKED_MAPPING:${req.reason}`;
        const blocked = v.learners.filter((l) => l.conceptStatus !== null && l.conceptStatus.startsWith("BLOCKED_MAPPING"));
        if (!blocked.some((l) => l.conceptStatus === expected)) p.push(`${v.rel}: no learner reads ${expected}, so the ${req.role} run does not exercise that readiness outcome`);
        const other = [...new Set(blocked.map((l) => l.conceptStatus!).filter((s) => s !== expected))];
        if (other.length > 0) p.push(`${v.rel}: the ${req.role} run has learner(s) blocked for another reason (${other.join(", ")}), expected only ${expected}`);
        return p;
      });
    case "k-fixture-a-ready":
      return withX((x) => {
        const run = loadParityRun(loaded, x, "fixture-a-clean");
        if ("problems" in run) return run.problems;
        const v = run.view;
        const p: string[] = [];
        if (v.verdict !== "CLEAN") p.push(`${v.rel}: K verdict is ${v.verdict}, not CLEAN`);
        if (v.compared === 0) p.push(`${v.rel}: compared = 0`);
        if (v.profile !== "TEST_PROFILE") p.push(`${v.rel}: profile is ${v.profile}, expected TEST_PROFILE (fixture (a) is synthetic)`);
        if (v.conceptSection !== "CLEAN") p.push(`${v.rel}: concept section is ${v.conceptSection}, not CLEAN (a concept-level item without readiness)`);
        const compared = v.learners.filter((l) => COMPARED_STATUSES.has(l.status));
        const notReady = compared.filter((l) => l.conceptStatus !== "READY");
        if (notReady.length > 0) p.push(`${v.rel}: ${notReady.length} compared learner(s) without READY concept status`);
        if (compared.some((l) => l.status !== "CLEAN")) p.push(`${v.rel}: a compared learner is not CLEAN`);
        return p;
      });
  }
}

/** Capture A/B/C digest comparison (§4 W7-X "historical snapshot"); the gate compares digests itself. */
export function historicalSnapshotProblems(x: XReportView): string[] {
  const p: string[] = [];
  const digest = (cap: "A" | "B" | "C", user: string, route: string): string | null => {
    const perUser = x.captures[cap][user];
    const d = isObject(perUser) ? perUser[route] : undefined;
    return isSha256(d) ? d : null;
  };
  for (const cap of ["A", "B", "C"] as const) {
    for (const user of x.seeded) {
      for (const route of SNAPSHOT_ROUTES) {
        if (digest(cap, user, route) === null) p.push(`capture ${cap}: no sha256 for learner ${user} on ${route}`);
      }
    }
  }
  if (p.length > 0) return p;
  const control = new Set(x.control);
  for (const user of x.seeded) {
    for (const route of SNAPSHOT_ROUTES) {
      if (digest("B", user, route) !== digest("A", user, route)) p.push(`capture B ≠ A for learner ${user} on ${route}`);
      const mustEqualInC = control.has(user) || PREPARATION_ROUTES.includes(route);
      if (mustEqualInC && digest("C", user, route) !== digest("A", user, route)) {
        p.push(control.has(user) ? `capture C ≠ A for control-set learner ${user} on ${route}` : `capture C ≠ A for learner ${user} on Spring Preparation route ${route}`);
      }
    }
  }
  if (!x.active.some((user) => digest("C", user, LEARNER_HOME_ROUTE) !== digest("A", user, LEARNER_HOME_ROUTE))) {
    p.push("no active learner's learner-home changed between capture A and C (a vacuous run: the read-api consumer did not run)");
  }
  return p;
}

// --- docs wording check --------------------------------------------------------------------------------------------------

export const M42_REQUIRED_WORDING = "algorithm OPEN — default policy sr-merge-v1 implemented locally, W7-HUM-SR-MERGE-SIGNOFF pending";

/** Lines of one top-level `## M<n>.` section (or `### M<n>.<m>` subsection) of the roadmap. */
export function roadmapSection(text: string, heading: RegExp): string[] {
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

/**
 * The decision words. Each counts with or without a verb ("is validated", "GLK rule validated", "| Decided |",
 * "SR merge algorithm: decided", "Global SR merge — closed"). `resolved` / `chosen` / `selected` are ordinary technical
 * words ("topic references resolved", "the selected preparation"), so they count only after a verb ("is chosen") or
 * written in upper case ("RESOLVED").
 */
const DECISION_WORD = /\b(decided|closed|validated|signed[ -]off|approved|finali[sz]ed|ratified|settled|resolved|chosen|selected)\b/gi;
const VERB_ONLY_WORD = /^(?:resolved|chosen|selected)$/i;
const VERB_BEFORE = /\b(?:is|was|are|were|been|being|now)\s+(?:(?:now|fully|formally|finally|officially|already)\s+)*$/i;
/** Clause boundaries: a negation or condition before one of these does not reach a claim after it. */
const CLAUSE_CUT = /[;|,()[\]—–:]|\.\s/g;
const NEGATION = /\b(?:no|not|never|nothing|none|neither|nor|without|cannot)\b|n't\b/i;
/** Requirement / future / conditional wording before the word: "must be validated", "until the rule is decided". */
const CONDITION_BEFORE = /\b(?:be|until|unless|if|once|when|whether|before|awaiting|pending|requires?|required|needs?|must|should|shall|will|would|can|may|might)\b/i;
/** Requirement / conditional wording right after the word: "validated pre-Wave-7", "validated before Wave 7", "decided only after". */
const CONDITION_AFTER = /^\W*(?:pre-|before\b|prior\b|only\b|once\b|when\b|upon\b|until\b|unless\b|if\b|later\b)/i;
const SIGNOFF_DONE = /W7-HUM-(?:SR-MERGE|GLK-RULE|PREP-CONCEPT-RULE)-SIGNOFF\W{0,6}(?:done|closed|resolved|completed?|signed|obtained|granted|passed|PASS)\b/i;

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

/**
 * True iff one decision word of `line` is a claim: not negated and not conditional inside its own clause (the text
 * after the last clause boundary before it), and not followed by requirement wording. `following` is the next line,
 * read only when the claim's clause runs on past the end of `line` (a wrapped sentence).
 */
function decisionClaim(line: string, match: RegExpMatchArray, following: string): boolean {
  const index = match.index ?? 0;
  const word = match[0];
  const prefix = line.slice(0, index);
  const clause = prefix.slice(lastCut(prefix) + 1);
  if (VERB_ONLY_WORD.test(word) && word !== word.toUpperCase() && !VERB_BEFORE.test(prefix)) return false;
  if (NEGATION.test(clause) || CONDITION_BEFORE.test(clause)) return false;
  let rest = line.slice(index + word.length);
  const cut = firstCut(rest);
  rest = cut >= 0 ? rest.slice(0, cut) : `${rest} ${following}`;
  return !CONDITION_AFTER.test(rest);
}

/** A line that marks its subject decided / validated / closed (an un-negated, unconditional decision word, or a done sign-off). */
export function marksDecided(line: string, following = ""): boolean {
  for (const m of line.matchAll(DECISION_WORD)) if (decisionClaim(line, m, following)) return true;
  return SIGNOFF_DONE.test(line);
}

const SR_SUBJECT = /\bSR[ -]merge\b|sr-merge|merge algorithm|Global SR\b/i;
const GLK_SUBJECT = /\bGLK\b|glk-baseline|aggregation rule|split rule/i;
const PREP_SUBJECT = /prep-concept-progress|concept[- ]progress|concept-level\s+`?PreparationProgress|split rule/i;

function scanLines(label: string, lines: readonly string[], subject: RegExp, what: string, findings: string[]): void {
  lines.forEach((line, i) => {
    if (subject.test(line) && marksDecided(line, lines[i + 1] ?? "")) findings.push(`${label} line ${i + 1}: marks the ${what} decided / validated / closed: ${line.trim().slice(0, 200)}`);
  });
}

/**
 * The §M42 / §M19 / §M17 / §M18.4 / closure wording check. `final` (the `--docs-only` run after W7-O) additionally
 * requires `WAVE7_CLOSURE.md` to exist and the §M42 SR-merge note to carry {@link M42_REQUIRED_WORDING} exactly.
 */
export function checkDocs(roadmapText: string | null, closureText: string | null, mode: "full" | "final"): DocsCheckResult {
  const findings: string[] = [];
  const checked: string[] = [];
  if (roadmapText === null) findings.push(`${ROADMAP_PATH} is missing`);
  else {
    checked.push(ROADMAP_PATH);
    const m42 = roadmapSection(roadmapText, /^## M42\b/);
    const m19 = roadmapSection(roadmapText, /^## M19\b/);
    const m17 = roadmapSection(roadmapText, /^## M17\b/);
    const m184 = roadmapSection(roadmapText, /^### M18\.4\b/);
    if (m42.length === 0) findings.push(`${ROADMAP_PATH}: no "## M42" section`);
    if (m19.length === 0) findings.push(`${ROADMAP_PATH}: no "## M19" section`);
    if (m17.length === 0) findings.push(`${ROADMAP_PATH}: no "## M17" section`);
    if (m184.length === 0) findings.push(`${ROADMAP_PATH}: no "### M18.4" section`);
    scanLines("§M42", m42, SR_SUBJECT, "SR merge algorithm", findings);
    scanLines("§M19", m19, GLK_SUBJECT, "GLK aggregation / split rule", findings);
    scanLines("§M18.4", m184, GLK_SUBJECT, "GLK aggregation / split rule", findings);
    scanLines("§M17", m17, PREP_SUBJECT, "concept-progress rule", findings);
    scanLines("§M18.4", m184, PREP_SUBJECT, "concept-progress rule", findings);
    if (mode === "final") {
      const srRows = m42.filter((l) => SR_SUBJECT.test(l));
      if (!srRows.some((l) => l.includes(M42_REQUIRED_WORDING))) findings.push(`§M42: the SR-merge note does not read exactly "${M42_REQUIRED_WORDING}"`);
    }
  }
  if (closureText === null) {
    if (mode === "final") findings.push(`${CLOSURE_PATH} is missing`);
  } else {
    checked.push(CLOSURE_PATH);
    const lines = closureText.split(/\r?\n/);
    scanLines("WAVE7_CLOSURE.md", lines, SR_SUBJECT, "SR merge algorithm", findings);
    scanLines("WAVE7_CLOSURE.md", lines, GLK_SUBJECT, "GLK aggregation / split rule", findings);
    scanLines("WAVE7_CLOSURE.md", lines, PREP_SUBJECT, "concept-progress rule", findings);
  }
  return { mode, checked, findings };
}

// --- global evidence findings ----------------------------------------------------------------------------------------------

/** A skip-guard marker (`[name] SKIPPED`) or a Maven reactor line for a skipped module. */
export const SKIPPED_LINE = /\[[A-Za-z0-9_.:-]+\] SKIPPED\b|^\[INFO\] .+ SKIPPED\s*$/m;

/** The two parity runs that must NOT read CLEAN (§4 W7-X negative controls); every other cited K report must be CLEAN. */
const NEGATIVE_CONTROL_ROLES: readonly ParityRunRole[] = ["sequence-gap", "injected-drift"];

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
          // beside a later CLEAN run) or a non-CLEAN report outside the negative controls fails the gate.
          const roles = citing(rel);
          if (roles.length === 0) findings.push(`${rel}: an indexed K report that no W7-X parityRuns role cites`);
          else if (roles.length > 1) findings.push(`${rel}: cited by more than one parityRuns role (${roles.join(", ")})`);
          else if (!NEGATIVE_CONTROL_ROLES.includes(roles[0]!) && res.view.verdict !== "CLEAN") findings.push(`${rel}: K verdict ${res.view.verdict} on the ${roles[0]} run (only the negative controls may read other than CLEAN)`);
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
  /** Roadmap / closure text (null = missing); the wording check runs in `full` mode. */
  docs: { roadmap: string | null; closure: string | null };
  items?: readonly GateItemDefinition[];
}

function evaluateItems(items: readonly GateItemDefinition[], current: boolean, staleReasons: string[], loaded: Loaded): GateItemResult[] {
  const x = loadXReport(loaded);
  const results: GateItemResult[] = items.map((def) => {
    const details: Record<string, unknown> = {};
    const evidence = [...new Set(def.requirements.flatMap(requirementPaths))];
    const findings = def.requirements.flatMap((req) => checkRequirement(req, { loaded, x, details }));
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
      reason = `${def.id} is never PASS (owner ${def.owner ?? "-"}, expected ${W7_GATE_ITEMS.find((i) => i.id === def.id)?.disposition ?? "a non-PASS disposition"})`;
      findings.push(reason);
    }
    if (def.id === "parked-learners" && details.parked) {
      reason = `${reason} (NO_BASELINE = ${String((details.parked as Json).NO_BASELINE)}, ELIGIBILITY_NOT_ESTABLISHED = ${String((details.parked as Json).ELIGIBILITY_NOT_ESTABLISHED)})`;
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

export function evaluateLearningReadinessGate(options: GateOptions): GateReport {
  const items = options.items ?? W7_GATE_ITEMS;
  const { indexPath, git } = options;
  const docs = checkDocs(options.docs.roadmap, options.docs.closure, "full");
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
  const results = evaluateItems(items, current, reasons, loaded);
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
      process.stderr.write(`learning-readiness-gate: ${flag} needs a value\n`);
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
    const report = evaluateLearningReadinessGate({ indexPath, git: realGit(REPO_ROOT), docs: { roadmap, closure } });
    pass = report.verdict === "PASS";
    json = `${JSON.stringify(report, null, 2)}\n`;
  }
  const out = arg(argv, "--out");
  if (out) fs.writeFileSync(path.resolve(REPO_ROOT, out), json);
  process.stdout.write(json);
  return pass ? 0 : 1;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w7/learning-readiness-gate.ts")) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`learning-readiness-gate: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
