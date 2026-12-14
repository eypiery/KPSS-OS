/**
 * W9-G (WAVE9_EXECUTION_BRIEF §5 "W9-G") — unit tests of the Assessment readiness gate and the evidence-run driver, on
 * FIXTURE evidence only (synthetic indexes, synthetic W9-X / R reports, synthetic doc fixtures): one synthetic index
 * per failure (non-zero verdict) plus one clean index, and the W7-G / W8-G identity cases with the `assessment` /
 * `exam-catalog` masks. The real evidence run and the gate's real run (exit 0) happen in the Wave 9 tail; nothing here
 * runs Maven, vitest children or a database. The only real-repo reads are read-only invariants that hold before and
 * after the tail (registry masks, W9-L integrity, module list, the V021/V022 pins are never present-but-wrong).
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EVIDENCE_DIR_REL,
  GOVERNANCE_STATE_PATH,
  IMMUTABILITY_TEST_PATH,
  INDEX_FILE_NAME,
  L_FIXTURES_CHECK_COMMAND_NAME,
  L_FIXTURES_CHECK_LOG_PATH,
  L_FIXTURES_CHECK_OK_LINE,
  L_FIXTURES_GENERATOR_PATH,
  L_INTEGRITY_PATH,
  LIVE_PG_REQUIRED_VAR,
  LIVE_PG_URL_VAR,
  PARITY_CHECKS,
  PARITY_LEARNER_STATUSES,
  PARITY_REPORT_ID,
  PARITY_RUN_ROLES,
  PARITY_VERDICTS,
  SPRING_CLASS_PRODUCERS,
  SPRING_COMMAND_NAME,
  SPRING_LOG_PATH,
  SPRING_MODULES,
  TSX_CLI_PATH,
  V021_PATH,
  V021_V022_PIN_PATH,
  V022_PATH,
  VITEST_EVIDENCE,
  W9L_COMMIT,
  W9L_FILES,
  W9X_REPORT_SCHEMA,
  X_EVIDENCE_DIR_VAR,
  X_REPORT_PATH,
  buildEvidencePlan,
  classifyXFile,
  collectEvidence,
  countsFor,
  extractLIntegrity,
  extractV021V022Pins,
  extractW9GovernanceState,
  gitIsAncestorCommit,
  lfNormalise,
  resolveSpringModules,
  sha256Hex,
  springProducerOf,
  springXmlPath,
  vitestLogPath,
  vitestReportPath,
  w9VariablesDefinedIn,
  type CollectDeps,
  type EvidenceEntry,
  type EvidenceIndex,
  type EvidenceKind,
  type ParityCheck,
  type ParityRunRole,
  type SpringModule,
  type VitestEvidenceSpec,
  type W9XReport,
} from "../../scripts/w9/collect-evidence";
import {
  ARCHITECTURE_TEST_PATH,
  AUTHORITY_CLAIM,
  BOUNDARY_SCRIPT_PATH,
  CONTEXTS_PATH,
  CRON_CLAIM,
  NEVER_PASS_ITEM_IDS,
  RETIRE_CLAIM,
  W9_GATE_ITEMS,
  X_SKIPPED_MARKER,
  checkDocs,
  evaluateAssessmentReadinessGate,
  lineClaims,
  maskArchitectureBoundariesTest,
  maskBoundaryScript,
  maskContexts,
  type GateItemDefinition,
  type GateReport,
  type GitPort,
} from "../../scripts/w9/assessment-readiness-gate";
import { gitShowFile } from "../../scripts/w7/collect-evidence";

const REPO = path.resolve(__dirname, "../..");
const EVIDENCE_COMMIT = "1111111111111111111111111111111111111111";
const HEAD_COMMIT = "2222222222222222222222222222222222222222";

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic registry sources
// ---------------------------------------------------------------------------------------------------------------------

const BOUNDARY_BASE = `export const migrationGovernance: Record<string, { label: string; migrationState: string; currentAuthority: string; notes: string }> = {
  learning: {
    label: "Learning",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "progress-api",
    notes: "Current Node Progress extraction is sealed, but target Spring Learning authority has not moved.",
  },
  "exam-catalog": {
    label: "Exam Catalog",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core curriculum rows and exams-api scoring/result logic",
    notes: "Wave 3 Spring Exam Catalog publishes an immutable KPSS ExamVersion v1 LOCAL / DEV only.",
  },
  assessment: {
    label: "Assessment",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "exams-api practice-exam results",
    notes: "Current Exams service stores deneme results; target Assessment attempt engine is not authoritative.",
  },
};
`;

const CLOSURE_TITLE = "keeps the Wave 2 / 3 / 5 / 6 governance notes truthful: local Spring work exists, authority has not moved";

const ARCH_BASE = `import { describe, expect, it } from "vitest";

describe("Architecture Boundaries", () => {
  describe("M8 migration governance state machine", () => {
    it("does not fabricate target migration progress", () => {
      const targetAuthorityContexts: string[] = [];
      expect(targetAuthorityContexts).toEqual([]);
    });

    it("${CLOSURE_TITLE}", () => {
      const waves = [2, 3, 5, 6];
      expect(waves).toEqual([2, 3, 5, 6]);
    });
  });
});
`;

const CONTEXTS_BASE = `/** The migration context registry. */
export const MIGRATION_CONTEXTS = {
  // learning moved to DEV_READY in Wave 7
  learning: { key: "learning", targetProvisioned: false },
  // assessment moves in Wave 9
  assessment: { key: "assessment", targetProvisioned: false },
} as const;
`;

// ---------------------------------------------------------------------------------------------------------------------
// Fake git
// ---------------------------------------------------------------------------------------------------------------------

function baseFiles(): Record<string, string> {
  return {
    [BOUNDARY_SCRIPT_PATH]: BOUNDARY_BASE,
    [ARCHITECTURE_TEST_PATH]: ARCH_BASE,
    [CONTEXTS_PATH]: CONTEXTS_BASE,
    "docs/architecture/WAVE9_CLOSURE.md": "# Wave 9\n",
    "services/exams-api/src/app.ts": "export const app = 1;\n",
  };
}

function diffMaps(a: Record<string, string>, b: Record<string, string>): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
}

/** A repo whose HEAD = evidenceCommit + `headEdits`, and whose working tree = HEAD + `worktreeEdits`. */
function gitWith(headEdits: Record<string, string> = {}, worktreeEdits: Record<string, string> = {}): GitPort {
  const base = baseFiles();
  const head = { ...base, ...headEdits };
  const worktree = { ...head, ...worktreeEdits };
  const commits: Record<string, Record<string, string>> = { [EVIDENCE_COMMIT]: base, [HEAD_COMMIT]: head };
  return {
    head: () => HEAD_COMMIT,
    commitExists: (rev) => rev in commits,
    diffNames: (from, to) => (commits[from] ? diffMaps(commits[from]!, to === null ? worktree : commits[to === "HEAD" ? HEAD_COMMIT : to] ?? {}) : null),
    untracked: () => [],
    show: (rev, file) => commits[rev === "HEAD" ? HEAD_COMMIT : rev]?.[file] ?? null,
    readWorktree: (file) => worktree[file] ?? null,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixture evidence
// ---------------------------------------------------------------------------------------------------------------------

const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ELIGIBLE = [uuid(1), uuid(2), uuid(3)];
const INELIGIBLE = [uuid(4)];
const SEEDED = [...ELIGIBLE, ...INELIGIBLE];
const sha = (s: string): string => createHash("sha256").update(s).digest("hex");

function vitestJson(spec: VitestEvidenceSpec, override: Record<string, unknown> = {}, statuses: string[] = ["passed", "passed"]): string {
  const assertionResults = statuses.map((status, i) => ({ ancestorTitles: [spec.name], fullName: `${spec.name} case ${i}`, status, title: `case ${i}`, failureMessages: [] }));
  const failed = statuses.filter((s) => s === "failed").length;
  const pending = statuses.filter((s) => s === "pending" || s === "skipped").length;
  return JSON.stringify({
    numTotalTestSuites: 1,
    numFailedTestSuites: 0,
    numTotalTests: assertionResults.length,
    numPassedTests: assertionResults.length - failed - pending,
    numFailedTests: failed,
    numPendingTests: pending,
    numTodoTests: 0,
    success: failed === 0,
    testResults: [{ name: `C:/Projects/KPSS-OS/${spec.file}`, status: failed ? "failed" : "passed", assertionResults }],
    ...override,
  });
}

function junitXml(fqcn: string, outcomes: Array<"passed" | "failed" | "skipped"> = ["passed"]): string {
  const cases = outcomes
    .map((o, i) => (o === "passed" ? `<testcase name="case${i}" classname="${fqcn}"/>` : `<testcase name="case${i}" classname="${fqcn}">${o === "failed" ? '<failure message="x"/>' : '<skipped message="x"/>'}</testcase>`))
    .join("\n");
  const failures = outcomes.filter((o) => o === "failed").length;
  const skipped = outcomes.filter((o) => o === "skipped").length;
  return `<?xml version="1.0"?>\n<testsuite name="${fqcn}" tests="${outcomes.length}" errors="0" skipped="${skipped}" failures="${failures}">\n${cases}\n</testsuite>\n`;
}

function moduleOf(fqcn: string): SpringModule {
  if (fqcn.startsWith("dev.kpssos.platform.assessment.")) return "platform-assessment";
  if (fqcn.startsWith("dev.kpssos.platform.examcatalog.")) return "platform-exam-catalog";
  if (fqcn.startsWith("dev.kpssos.platform.foundation.")) return "platform-foundation";
  return "platform-app";
}

function springRel(fqcn: string): string {
  return springXmlPath(moduleOf(fqcn), /IT$/.test(fqcn) ? "failsafe" : "surefire", fqcn);
}

interface LearnerSpec {
  userId: string;
  status?: (typeof PARITY_LEARNER_STATUSES)[number];
  checks?: ParityCheck[];
  ambiguousSubjectIds?: string[];
}

/**
 * An R artifact matching `AssessmentParityReport.toJson()` (header + every learner row); the verdict and header counts
 * are derived from the rows the way `AssessmentParityReport.verdictOf(...)` derives them, unless a test overrides them.
 */
function rReport(opts: {
  learners: LearnerSpec[];
  verdict?: string;
  report?: string;
  checks?: { historical: boolean; grading: boolean; trend: boolean };
  globalFindings?: Array<{ check: ParityCheck; code: string; ref: string }>;
  grading?: { checked: number; passed: number; mismatches: number; findings?: Array<{ check: ParityCheck; code: string; ref: string }> } | null;
  header?: Record<string, unknown>;
}): string {
  const checks = opts.checks ?? { historical: true, grading: true, trend: true };
  const learners = opts.learners.map((l, i) => {
    const findings = (l.checks ?? []).map((check) => ({ check, code: "MISMATCH", ref: `r${i}` }));
    const status = l.status ?? (findings.length > 0 ? "DRIFT" : "CLEAN");
    const skipped = status === "SKIPPED_INELIGIBLE";
    return {
      userId: l.userId,
      status,
      legacyWatermark: 10,
      storedWatermark: skipped || status === "NOT_BACKFILLED" ? null : 10,
      legacyExamCount: 2,
      springExamCount: skipped || status === "NOT_BACKFILLED" ? 0 : 2,
      legacyTypeCounts: { DENEME: 2 },
      springTypeCounts: skipped || status === "NOT_BACKFILLED" ? {} : { DENEME: 2 },
      recordHashesMatched: skipped || status === "NOT_BACKFILLED" ? 0 : 2,
      trendSubjects: skipped ? [] : [{ subjectId: "turkish", lastThreeNetsChronological: ["20.00", "22.50"], latestExamId: uuid(100 + i) }],
      ambiguousSubjectIds: l.ambiguousSubjectIds ?? (status === "AMBIGUOUS" ? ["turkish"] : []),
      findings,
    };
  });
  const globalFindings = opts.globalFindings ?? [];
  const grading =
    opts.grading === undefined
      ? checks.grading
        ? { checked: 20, passed: 20, mismatches: 0, findings: [] }
        : null
      : opts.grading === null
        ? null
        : { findings: [], ...opts.grading };
  const compared = learners.filter((l) => l.status === "CLEAN" || l.status === "DRIFT" || l.status === "AMBIGUOUS").length;
  const skippedIneligible = learners.filter((l) => l.status === "SKIPPED_INELIGIBLE").length;
  const drifted = learners.filter((l) => l.status === "DRIFT").length;
  const ambiguous = learners.filter((l) => l.status === "AMBIGUOUS").length;
  const anyDrift = globalFindings.length > 0 || drifted > 0 || (grading !== null && grading.mismatches > 0);
  const requiresUsers = checks.historical || checks.trend;
  const derivedVerdict = anyDrift
    ? "DRIFT"
    : requiresUsers && compared === 0
      ? "NO_COMPARABLE_LEARNERS"
      : !requiresUsers && checks.grading && (!grading || grading.checked === 0)
        ? "NO_COMPARABLE_LEARNERS"
        : ambiguous > 0
          ? "AMBIGUOUS"
          : "CLEAN";

  return JSON.stringify({
    report: opts.report ?? PARITY_REPORT_ID,
    verdict: opts.verdict ?? derivedVerdict,
    runKey: "w9x-run",
    checks,
    sourceUsers: learners.length,
    comparedUsers: compared,
    skippedIneligibleUsers: skippedIneligible,
    skippedExams: skippedIneligible * 2,
    unaccountedUsers: 0,
    driftedUsers: drifted,
    ambiguousUsers: ambiguous,
    globalFindings,
    grading,
    learners,
    ...opts.header,
  });
}

const PARITY_PATHS: Record<ParityRunRole, string> = Object.fromEntries(PARITY_RUN_ROLES.map((r) => [r, `w9x/r-${r}.json`])) as Record<ParityRunRole, string>;

const LIVE_LEARNERS = (): LearnerSpec[] => [
  ...ELIGIBLE.map((userId) => ({ userId })),
  ...INELIGIBLE.map((userId) => ({ userId, status: "SKIPPED_INELIGIBLE" as const })),
];

function defaultParity(): Record<ParityRunRole, string> {
  return {
    "live-clean": rReport({ learners: LIVE_LEARNERS() }),
  };
}

function xReport(overrides: Partial<W9XReport> = {}): W9XReport {
  return {
    schema: W9X_REPORT_SCHEMA,
    learners: { eligible: [...ELIGIBLE], ineligible: [...INELIGIBLE] },
    backfill: { usersSeen: SEEDED.length, imported: ELIGIBLE.length, skippedIneligible: INELIGIBLE.length, skippedNotEstablished: 0 },
    pinning: { expectedCount: 487, pinnedCount: 487 },
    attemptRoutes: {
      gradingFixturesChecked: 20,
      gradingFixturesMatched: 20,
      outboxValidated: 1,
      keyLeakScanFindings: 0,
      ineligibleStartStatus: 404,
    },
    trendParity: { matchedUsers: ELIGIBLE.length, mismatches: 0 },
    qbIsolationDenied: true,
    parityRuns: { ...PARITY_PATHS },
    skippedParts: [],
    ...overrides,
  };
}

const V021_SQL = "CREATE SCHEMA assessment;\n";
const V022_SQL = "CREATE TABLE exam_catalog.exam_scoring_policy (id uuid primary key);\n";
const IMMUTABILITY_PINNED = (v021Hex: string, v022Hex: string) =>
  `class MigrationHistoryImmutabilityTest {\n  static {\n    PINNED.put("V020__provision_planner.sql", "${"0".repeat(64)}");\n    PINNED.put("V021__provision_assessment.sql", "${v021Hex}");\n    PINNED.put("V022__exam_catalog_scoring_policy.sql", "${v022Hex}");\n  }\n}\n`;
const L_CONTENT = (file: string) => `content of ${file}\n`;

const GOVERNANCE_OK = () => extractW9GovernanceState(BOUNDARY_BASE, CONTEXTS_BASE, EVIDENCE_COMMIT);
const L_INTEGRITY_OK = () => extractLIntegrity((_rev, file) => L_CONTENT(file), () => true, EVIDENCE_COMMIT);
const V021_V022_PIN_OK = () => extractV021V022Pins(V021_SQL, V022_SQL, IMMUTABILITY_PINNED(sha(V021_SQL), sha(V022_SQL)), EVIDENCE_COMMIT);

function kindOf(rel: string): EvidenceKind {
  if (rel === GOVERNANCE_STATE_PATH) return "governance";
  if (rel === L_INTEGRITY_PATH) return "l-integrity";
  if (rel === V021_V022_PIN_PATH) return "migration-pin";
  if (rel === X_REPORT_PATH) return "x-report";
  if (rel.startsWith("w9x/")) return "parity-report";
  if (rel.endsWith(".log")) return "log";
  if (rel.startsWith("vitest/")) return "vitest-json";
  if (rel.includes("/surefire-reports/")) return "surefire-xml";
  if (rel.includes("/failsafe-reports/")) return "failsafe-xml";
  return "artifact";
}

function writeFile(dir: string, rel: string, text: string): void {
  const abs = path.join(dir, ...rel.split("/"));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
}

function readIndex(dir: string): EvidenceIndex {
  return JSON.parse(fs.readFileSync(path.join(dir, INDEX_FILE_NAME), "utf8")) as EvidenceIndex;
}

function writeIndex(dir: string, index: EvidenceIndex): void {
  fs.writeFileSync(path.join(dir, INDEX_FILE_NAME), `${JSON.stringify(index, null, 2)}\n`);
}

function entryFor(dir: string, rel: string, extra: Partial<EvidenceEntry> = {}): EvidenceEntry {
  const bytes = fs.readFileSync(path.join(dir, ...rel.split("/")));
  const kind = kindOf(rel);
  return { path: rel, sha256: sha256Hex(bytes), producerSlice: "fixture", kind, ...countsFor(kind, bytes.toString("utf8")), ...extra };
}

function logText(spec: VitestEvidenceSpec): string {
  return ` RUN  v4\n ✓ ${spec.file} (2 tests)\n`;
}

/** Writes a complete, passing evidence set + index into `dir`. */
function writeCompleteEvidence(dir: string): EvidenceIndex {
  const entries: EvidenceEntry[] = [];
  for (const spec of VITEST_EVIDENCE) {
    writeFile(dir, vitestReportPath(spec.name), vitestJson(spec));
    writeFile(dir, vitestLogPath(spec.name), logText(spec));
    entries.push(entryFor(dir, vitestReportPath(spec.name), { command: spec.name, exitCode: 0 }));
    entries.push(entryFor(dir, vitestLogPath(spec.name), { command: spec.name, exitCode: 0 }));
  }
  const springClasses = new Set<string>([
    ...Object.keys(SPRING_CLASS_PRODUCERS),
    ...W9_GATE_ITEMS.flatMap((i) => i.requirements).flatMap((r) => (r.kind === "junit-class" ? [r.fqcn] : [])),
  ]);
  for (const fqcn of springClasses) {
    writeFile(dir, springRel(fqcn), junitXml(fqcn));
    entries.push(entryFor(dir, springRel(fqcn)));
  }
  for (const [rel, state] of [
    [GOVERNANCE_STATE_PATH, GOVERNANCE_OK()],
    [L_INTEGRITY_PATH, L_INTEGRITY_OK()],
    [V021_V022_PIN_PATH, V021_V022_PIN_OK()],
  ] as const) {
    writeFile(dir, rel, JSON.stringify(state));
    entries.push(entryFor(dir, rel));
  }
  writeFile(dir, X_REPORT_PATH, JSON.stringify(xReport()));
  entries.push(entryFor(dir, X_REPORT_PATH));
  const parity = defaultParity();
  for (const role of PARITY_RUN_ROLES) {
    writeFile(dir, PARITY_PATHS[role], parity[role]);
    entries.push(entryFor(dir, PARITY_PATHS[role]));
  }
  writeFile(dir, SPRING_LOG_PATH, "[INFO] Reactor Summary:\n[INFO] platform-assessment ... SUCCESS\n[INFO] BUILD SUCCESS\n");
  entries.push(entryFor(dir, SPRING_LOG_PATH, { command: SPRING_COMMAND_NAME, exitCode: 0 }));
  writeFile(dir, L_FIXTURES_CHECK_LOG_PATH, `${L_FIXTURES_CHECK_OK_LINE}\n`);
  entries.push(entryFor(dir, L_FIXTURES_CHECK_LOG_PATH, { command: L_FIXTURES_CHECK_COMMAND_NAME, exitCode: 0 }));
  entries.sort((a, b) => (a.path < b.path ? -1 : 1));
  const index: EvidenceIndex = {
    indexVersion: 1,
    evidenceCommit: EVIDENCE_COMMIT,
    porcelainAtStart: [" M docs/architecture/WAVE9_CLOSURE.md"],
    porcelainAtEnd: [" M docs/architecture/WAVE9_CLOSURE.md"],
    startedAt: "2026-12-08T00:00:00.000Z",
    finishedAt: "2026-12-08T01:00:00.000Z",
    commands: [
      { name: SPRING_COMMAND_NAME, producerSlice: "W9 (spring suite)", exitCode: 0, log: SPRING_LOG_PATH },
      { name: L_FIXTURES_CHECK_COMMAND_NAME, producerSlice: "W9-L", exitCode: 0, log: L_FIXTURES_CHECK_LOG_PATH },
      ...VITEST_EVIDENCE.map((s) => ({ name: s.name, producerSlice: s.producerSlice, exitCode: 0, log: vitestLogPath(s.name) })),
    ],
    entries,
  };
  writeIndex(dir, index);
  return index;
}

/** Rewrites an evidence file and re-indexes it (sha + counts consistent: the content itself is what fails). */
function replaceEvidence(dir: string, rel: string, text: string): void {
  writeFile(dir, rel, text);
  const index = readIndex(dir);
  index.entries = index.entries.map((e) => (e.path === rel ? entryFor(dir, rel, { command: e.command, exitCode: e.exitCode }) : e));
  writeIndex(dir, index);
}

function editX(dir: string, edit: (x: W9XReport) => void): void {
  const x = xReport();
  edit(x);
  replaceEvidence(dir, X_REPORT_PATH, JSON.stringify(x));
}

function specNamed(name: string): VitestEvidenceSpec {
  const spec = VITEST_EVIDENCE.find((s) => s.name === name);
  if (!spec) throw new Error(`no spec ${name}`);
  return spec;
}

const ROADMAP_OK = `# Roadmap

## M22. Wave 9 — Assessment

### M22.3 Active attempt cutover rule

- Today there is **no live attempt engine**, so there are **no active attempts**
  to grandfather — new attempts simply start on Spring Assessment from the moment
  it is authoritative.

### M22.4 Migration

\`\`\`mermaid
flowchart LR
    PAR["result parity + grading parity"] --> CUT["CUTOVER: new attempts → Spring Assessment; exams-api → read-only historical adapter"]
    CUT --> RET["exams-api trend-input cron → Spring Assessment worker; exams-api retired after the historical-read window"]
\`\`\`

| Aspect | Decision |
|---|---|
| Rollback | traffic fallback to fenced \`exams-api\`; forward-fix |
| Exit gate | Spring Assessment authoritative for new attempts; historical denemeler migrated with provenance; grading parity green; no \`Assessment → live Question Bank DB\` path; trend cron moved |

## M23. Assessment Deep Dive

| Question | Repo-verified answer / roadmap decision |
|---|---|
| Cutover | new attempts → Spring; \`exams-api\` → historical read-only adapter |

## M30. Auth / Security Transition

| Cross-user isolation | extended to cross-Preparation isolation; every wave keeps it green |

## M31. Cron / Background Job Transition

| Assessment trend inputs | \`exams-api\` | Spring Assessment worker | Wave 9 |

## M33. Reconciliation Framework

| **Assessment** | attempt state; answers; result; question-version binding; grading result vs fixture; historical denemeler count + per-record hash |

## M42. Migration Decision Register

| Assessment | greenfield attempt engine + migrate historical denemeler as baseline results | \`exams-api\` has no attempt engine today | — | Wave 5 + Wave 3 | traffic fallback to fenced \`exams-api\` | **LOCKED** |
`;

const CLOSURE_OK = `# Wave 9 closure

Wave 9 status: DEV_READY(9) — local, non-authoritative; it authorizes only what §M8.1 lists.

| Item | After Wave 9 | Evidence |
|---|---|---|
| Authoritative, new attempts routed | EXTERNAL | \`W9-EXT-CUTOVER\` |
| Trend cron moved | EXTERNAL | \`W9-EXT-CUTOVER\` |
| \`exams-api\` retired | EXTERNAL | \`W9-EXT-RETIRE-EXAMS-API\` |
| Learning fold | CARVED_OUT | \`W9-OWN-1\` |

assessment and exam-catalog stay LEGACY_AUTHORITY; no Assessment authority moved and the trend cron has not moved.
W9-HUM-TREND-TIE stays open until the domain owner decides.
`;

const DEFERRED_OK = `# Deferred gates

## 4G. Current Wave-9 deferred external gates

- **\`W9-EXT-CUTOVER\`** (\`TARGET_AUTHORITY\` → \`LEGACY_RETIRED\`): new attempts routed to Spring Assessment at cutover; trend cron re-pointed at cutover.
- **\`W9-EXT-RETIRE-EXAMS-API\`**: read-only historical adapter → retired after stabilization window.
- **\`W9-OWN-1\`** (open): Learning fold rule, post-submission review projection, attempt blueprint/timer, trend tie-break.

## 5. Policy Decision Register
`;

let tmp: string;
let evidenceDir: string;
let indexPath: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "w9g-"));
  evidenceDir = path.join(tmp, "w9-evidence");
  fs.mkdirSync(evidenceDir, { recursive: true });
  indexPath = path.join(evidenceDir, INDEX_FILE_NAME);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function gate(opts: { git?: GitPort; items?: readonly GateItemDefinition[]; roadmap?: string | null; closure?: string | null; deferred?: string | null } = {}): GateReport {
  return evaluateAssessmentReadinessGate({
    indexPath,
    git: opts.git ?? gitWith(),
    items: opts.items,
    docs: {
      roadmap: opts.roadmap === undefined ? ROADMAP_OK : opts.roadmap,
      closure: opts.closure === undefined ? null : opts.closure,
      deferred: opts.deferred === undefined ? null : opts.deferred,
    },
  });
}

function item(report: GateReport, id: string) {
  const found = report.items.find((i) => i.id === id);
  if (!found) throw new Error(`no item ${id}`);
  return found;
}

function expectFail(report: GateReport, pattern: RegExp, id?: string): void {
  expect(report.verdict).toBe("FAIL");
  const text = id
    ? [item(report, id).reason, ...item(report, id).findings].join("\n")
    : [...report.identity.reasons, ...report.evidenceFindings, ...(report.docs?.findings ?? []), ...report.items.flatMap((i) => [i.reason, ...i.findings])].join("\n");
  if (id) expect(item(report, id).status).toBe("FAIL");
  expect(text).toMatch(pattern);
}

/** The default item list with one item's disposition forced to PASS (what a mis-reporting gate would emit). */
function withPass(id: string): GateItemDefinition[] {
  return W9_GATE_ITEMS.map((def) => (def.id === id ? { ...def, disposition: "PASS" as const, requirements: def.requirements.length > 0 ? def.requirements : [{ kind: "x-report-complete" as const }] } : def));
}

function editLive(dir: string, opts: Parameters<typeof rReport>[0]): void {
  replaceEvidence(dir, PARITY_PATHS["live-clean"], rReport(opts));
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate items
// ---------------------------------------------------------------------------------------------------------------------

describe("W9-G Assessment readiness gate — items", () => {
  it("complete, current evidence → PASS; every item takes its disposition, non-PASS items never PASS", () => {
    writeCompleteEvidence(evidenceDir);
    const report = gate({ closure: CLOSURE_OK, deferred: DEFERRED_OK });
    expect(report.identity).toEqual({ current: true, reasons: [] });
    expect(report.evidenceFindings).toEqual([]);
    expect(report.docs?.findings).toEqual([]);
    expect(report.failedItems).toEqual([]);
    expect(report.verdict).toBe("PASS");
    expect(report.evidenceCommit).toBe(EVIDENCE_COMMIT);
    expect(report.indexSha256).toBe(sha256Hex(fs.readFileSync(indexPath)));
    for (const def of W9_GATE_ITEMS) expect(item(report, def.id).status).toBe(def.disposition);
  });

  it("emits the §5 table rows with their fixed dispositions and owners", () => {
    const disp = Object.fromEntries(W9_GATE_ITEMS.map((i) => [i.id, [i.disposition, i.owner ?? null]]));
    expect(disp["w3f-fence-green"]).toEqual(["PASS", null]);
    expect(disp["assessment-legacy-authority"]).toEqual(["PASS", null]);
    expect(disp["w9l-golden-unchanged"]).toEqual(["PASS", null]);
    expect(disp["v021-v022-frozen"]).toEqual(["PASS", null]);
    expect(disp["spring-assessment-suite"]).toEqual(["PASS", null]);
    expect(disp["assessment-contracts"]).toEqual(["PASS", null]);
    expect(disp["baseline-snapshot-watermark"]).toEqual(["PASS", null]);
    expect(disp["domain-pure-and-reconciliation"]).toEqual(["PASS", null]);
    expect(disp["exams-historical-census-local"]).toEqual(["PASS", null]);
    expect(disp["own-schema-roles-off-by-default"]).toEqual(["DONE_LOCAL", "W9-EXT-PROVIDER-BACKUP-RESTORE"]);
    expect(disp["attempt-engine-deterministic-grading"]).toEqual(["DONE_LOCAL", "W9-EXT-CUTOVER"]);
    expect(disp["grading-parity-frozen-fixtures"]).toEqual(["DONE_LOCAL", "W9-EXT-HOSTED-CI"]);
    expect(disp["net-parity-both-copies"]).toEqual(["DONE_LOCAL", "W9-EXT-HOSTED-CI"]);
    expect(disp["historical-denemeler-migration-baseline"]).toEqual(["DONE_LOCAL", "W9-EXT-PROD-HISTORICAL-BACKFILL"]);
    expect(disp["no-assessment-live-qb-db-path"]).toEqual(["DONE_LOCAL", "W9-EXT-DEPLOYED-PIPELINE"]);
    expect(disp["keys-never-reach-learner-payload"]).toEqual(["DONE_LOCAL", "W9-EXT-HOSTED-CI"]);
    expect(disp["scoring-config-in-exam-catalog"]).toEqual(["DONE_LOCAL", "W9-EXT-HOSTED-CI"]);
    expect(disp["trend-inputs-shadow-parity"]).toEqual(["DONE_LOCAL_SHADOW", "W9-EXT-CUTOVER"]);
    expect(disp["completed-event-produced-under-cap"]).toEqual(["DONE_LOCAL", "W9-EXT-DEPLOYED-PIPELINE"]);
    expect(disp["writer-fence-drill-local"]).toEqual(["DONE_LOCAL", "W9-EXT-CUTOVER"]);
    expect(disp["learning-fold-out-of-scope"]).toEqual(["CARVED_OUT", "W9-OWN-1"]);
    expect(disp["historical-topic-concept-mapping"]).toEqual(["CARVED_OUT", "W3-OWN-2"]);
    for (const id of [
      "ext-hosted-ci",
      "ext-prod-historical-backfill",
      "ext-service-identity",
      "ext-deployed-pipeline",
      "ext-cutover",
      "ext-critical-journey",
      "ext-retire-exams-api",
      "ext-provider-backup-restore",
    ]) {
      expect(disp[id]![0]).toBe("EXTERNAL");
      expect(disp[id]![1]).toMatch(/^W9-EXT-/);
    }
    for (const def of W9_GATE_ITEMS) if (def.disposition !== "PASS") expect(NEVER_PASS_ITEM_IDS.has(def.id)).toBe(true);
  });

  it.each([
    "own-schema-roles-off-by-default",
    "attempt-engine-deterministic-grading",
    "historical-denemeler-migration-baseline",
    "trend-inputs-shadow-parity",
    "learning-fold-out-of-scope",
    "ext-cutover",
    "ext-retire-exams-api",
  ])("a never-PASS item (%s) reported PASS → FAIL", (id) => {
    writeCompleteEvidence(evidenceDir);
    expectFail(gate({ items: withPass(id) }), /is never PASS/, id);
  });

  it("an item owned by W9-OWN-* / W9-HUM-* / W9-EXT-* / W3-OWN-* reported PASS under a new id → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const items = [...W9_GATE_ITEMS, { id: "sneaky", title: "x", roadmap: "x", disposition: "PASS" as const, owner: "W9-EXT-CUTOVER", requirements: [{ kind: "x-report-complete" as const }] }];
    expectFail(gate({ items }), /is never PASS/, "sneaky");
  });

  it("a required item dropped from the list → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    expectFail(gate({ items: W9_GATE_ITEMS.filter((i) => i.id !== "assessment-legacy-authority") }), /required gate item assessment-legacy-authority is missing/);
  });

  // --- §5 failure list: skipped / pending / missing log --------------------------------------------------------------

  it("skipped > 0 in a vitest report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const spec = specNamed("historical-results-baseline.live-pg");
    replaceEvidence(evidenceDir, vitestReportPath(spec.name), vitestJson(spec, {}, ["passed", "skipped"]));
    expectFail(gate(), /skipped = 1/);
  });

  it("numPendingTests > 0 or numTodoTests > 0 in a vitest report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const spec = specNamed("w9-assessment-e2e");
    replaceEvidence(evidenceDir, vitestReportPath(spec.name), vitestJson(spec, { numPendingTests: 1, numTodoTests: 0 }));
    expectFail(gate(), /numPendingTests = 1/);
  });

  it("a skipped Assessment*IT case → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const fqcn = "dev.kpssos.platform.assessment.AssessmentSchemaIT";
    replaceEvidence(evidenceDir, springRel(fqcn), junitXml(fqcn, ["passed", "skipped"]));
    expectFail(gate(), /skipped = 1/, "v021-v022-frozen");
  });

  it('a missing kind "log" entry for a command → FAIL', () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => e.path !== vitestLogPath("w9-exams-fence"));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /evidence command w9-exams-fence has no kind "log" entry/);
  });

  it("a SKIPPED line in the W9-X log → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const spec = specNamed("w9-assessment-e2e");
    replaceEvidence(evidenceDir, vitestLogPath(spec.name), `${logText(spec)}${X_SKIPPED_MARKER}: Docker unavailable\n`);
    expectFail(gate(), /SKIPPED line/);
    expectFail(gate(), /contains "\[w9-assessment-e2e\] SKIPPED"/, "attempt-engine-deterministic-grading");
  });

  it("a W9-X log without reporter output → the SKIPPED scan proves nothing → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestLogPath("w9-assessment-e2e"), "\n");
    expectFail(gate(), /never shows src\/test\/w9-assessment-e2e\.test\.ts/, "attempt-engine-deterministic-grading");
  });

  it("a Maven reactor SKIPPED module in the Spring log → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, SPRING_LOG_PATH, "[INFO] platform-assessment .................... SKIPPED\n");
    expectFail(gate(), /SKIPPED line/);
  });

  it("an X report with a skipped part → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.skippedParts = ["outage step"];
    });
    expectFail(gate(), /skipped parts/, "historical-denemeler-migration-baseline");
  });

  // --- R parity verdict / compared / contract ------------------------------------------------------------------------

  it("R's live run reads DRIFT → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l, i) => (i === 0 ? { ...l, checks: ["HISTORICAL_HASH"] } : l)) });
    expectFail(gate(), /R verdict is DRIFT, not CLEAN/, "historical-denemeler-migration-baseline");
    expectFail(gate(), /R verdict DRIFT, expected CLEAN/);
  });

  it("R's live run reads AMBIGUOUS → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l, i) => (i === 0 ? { ...l, status: "AMBIGUOUS" as const, ambiguousSubjectIds: ["turkish"] } : l)) });
    expectFail(gate(), /R verdict is AMBIGUOUS, not CLEAN/, "trend-inputs-shadow-parity");
  });

  it("a NO_COMPARABLE_LEARNERS R report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().filter((l) => l.status === "SKIPPED_INELIGIBLE") });
    expectFail(gate(), /NO_COMPARABLE_LEARNERS/);
  });

  it("a CLEAN R report with comparedUsers = 0 → FAIL (R's verdict rule recomputed)", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().filter((l) => l.status === "SKIPPED_INELIGIBLE"), verdict: "CLEAN" });
    expectFail(gate(), /verdict CLEAN contradicts its learner rows and findings \(R's rule gives NO_COMPARABLE_LEARNERS\)/);
  });

  it("an R header that contradicts its own learner rows → FAIL (hand-edited / truncated artifact)", () => {
    const cases: Array<[Record<string, unknown>, RegExp]> = [
      [{ comparedUsers: 2 }, /comparedUsers = 2 but 3 learner row\(s\) are compared/],
      [{ skippedIneligibleUsers: 2 }, /skippedIneligibleUsers = 2 but 1 learner row\(s\) are SKIPPED_INELIGIBLE/],
      [{ verdict: "CLEAN", driftedUsers: 0 }, /driftedUsers = 0 but 1 learner row\(s\) are DRIFT/],
      [{ ambiguousUsers: 1 }, /ambiguousUsers = 1 but 0 learner row\(s\) are AMBIGUOUS/],
    ];
    for (const [header, pattern] of cases) {
      writeCompleteEvidence(evidenceDir);
      const learners = header.verdict === "CLEAN" ? LIVE_LEARNERS().map((l, i) => (i === 0 ? { ...l, checks: ["TREND" as const] } : l)) : LIVE_LEARNERS();
      replaceEvidence(evidenceDir, PARITY_PATHS["live-clean"], rReport({ learners, header }));
      expectFail(gate(), pattern, "historical-denemeler-migration-baseline");
    }
  });

  it("a CLEAN verdict over a DRIFT row or a global finding → FAIL (R's verdict rule recomputed)", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS(), globalFindings: [{ check: "ACCOUNTING", code: "UNACCOUNTED_USER", ref: uuid(9) }], verdict: "CLEAN" });
    expectFail(gate(), /verdict CLEAN contradicts its learner rows and findings \(R's rule gives DRIFT\)/, "historical-denemeler-migration-baseline");
  });

  it("comparedUsers differing from W9-X eligible count or ids → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().slice(1) });
    expectFail(gate(), /comparedUsers = 2, but W9-X eligible set has 3/, "historical-denemeler-migration-baseline");

    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: [...LIVE_LEARNERS().slice(1), { userId: uuid(99) }] });
    expectFail(gate(), /compared learner ids differ from W9-X's eligible learner ids/, "historical-denemeler-migration-baseline");
  });

  it("unaccountedUsers > 0 or compared + skipped != sourceUsers → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS(), header: { unaccountedUsers: 1, sourceUsers: 5 } });
    expectFail(gate(), /unaccountedUsers = 1/, "historical-denemeler-migration-baseline");
  });

  it("an indexed R report that no parityRuns role cites → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    writeFile(evidenceDir, "w9x/r-earlier-attempt.json", rReport({ learners: LIVE_LEARNERS() }));
    const index = readIndex(evidenceDir);
    index.entries.push(entryFor(evidenceDir, "w9x/r-earlier-attempt.json"));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /an indexed R report that no W9-X parityRuns role cites/);
  });

  // --- W9-X report checks --------------------------------------------------------------------------------------------

  it("W9-X backfill / pinning / attemptRoutes / trendParity / qbIsolation failures → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.learners.ineligible = [];
    });
    expectFail(gate(), /learners\.ineligible has 0 learner\(s\), at least 1 required/);

    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.backfill.skippedNotEstablished = 1;
    });
    expectFail(gate(), /backfill skipped = 2, expected 1/, "historical-denemeler-migration-baseline");

    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.pinning.pinnedCount = 486;
    });
    expectFail(gate(), /pinning\.pinnedCount = 486, expected 487/, "no-assessment-live-qb-db-path");

    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.attemptRoutes.keyLeakScanFindings = 1;
    });
    expectFail(gate(), /attemptRoutes\.keyLeakScanFindings = 1, expected 0/, "keys-never-reach-learner-payload");

    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.attemptRoutes.ineligibleStartStatus = 201;
    });
    expectFail(gate(), /attemptRoutes\.ineligibleStartStatus = 201, expected 404/, "attempt-engine-deterministic-grading");

    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.trendParity.mismatches = 1;
    });
    expectFail(gate(), /trendParity\.mismatches = 1, expected 0/, "trend-inputs-shadow-parity");

    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.qbIsolationDenied = false;
    });
    expectFail(gate(), /qbIsolationDenied is false/, "no-assessment-live-qb-db-path");
  });

  // --- Governance, W3-F, W9-L, V021/V022, missing/unindexed evidence -------------------------------------------------

  it("the W3-F fence red → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const spec = specNamed("selected-preparation-contract");
    replaceEvidence(evidenceDir, vitestReportPath(spec.name), vitestJson(spec, {}, ["passed", "failed"]));
    expectFail(gate(), /failures = 1/, "w3f-fence-green");
  });

  it.each([
    ["assessment not LEGACY_AUTHORITY", BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "exams-api practice-exam results"', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "exams-api practice-exam results"'), CONTEXTS_BASE, /assessment migrationState is "TARGET_AUTHORITY"/],
    ["exam-catalog not LEGACY_AUTHORITY", BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "Core curriculum rows and exams-api scoring/result logic"', 'migrationState: "SHADOWING",\n    currentAuthority: "Core curriculum rows and exams-api scoring/result logic"'), CONTEXTS_BASE, /exam-catalog migrationState is "SHADOWING"/],
    ["any TARGET_AUTHORITY context", BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "progress-api"', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "progress-api"'), CONTEXTS_BASE, /learning is TARGET_AUTHORITY/],
    ["assessment targetProvisioned true", BOUNDARY_BASE, CONTEXTS_BASE.replace('assessment: { key: "assessment", targetProvisioned: false }', 'assessment: { key: "assessment", targetProvisioned: true }'), /assessment\.targetProvisioned is true/],
    ["a non-literal migrationState", BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "progress-api"', 'migrationState: STATE,\n    currentAuthority: "progress-api"'), CONTEXTS_BASE, /not a literal/],
  ])("%s → FAIL", (_label, boundary, contexts, pattern) => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, GOVERNANCE_STATE_PATH, JSON.stringify(extractW9GovernanceState(boundary, contexts, EVIDENCE_COMMIT)));
    expectFail(gate(), pattern, "assessment-legacy-authority");
  });

  it("L's files changed since L's commit / non-ancestor / wrong snapshot commit → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const changed = extractLIntegrity((rev, file) => (rev === EVIDENCE_COMMIT && file === W9L_FILES[4] ? "regenerated golden\n" : L_CONTENT(file)), () => true, EVIDENCE_COMMIT);
    replaceEvidence(evidenceDir, L_INTEGRITY_PATH, JSON.stringify(changed));
    expectFail(gate(), /L's file services\/exams-api\/src\/__tests__\/fixtures\/w9-legacy-output-golden\.json changed since W9-L's commit/, "w9l-golden-unchanged");

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, L_INTEGRITY_PATH, JSON.stringify(extractLIntegrity((_r, file) => L_CONTENT(file), () => false, EVIDENCE_COMMIT)));
    expectFail(gate(), /not an ancestor of evidenceCommit/, "w9l-golden-unchanged");

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, L_INTEGRITY_PATH, JSON.stringify(extractLIntegrity((_r, file) => L_CONTENT(file), () => true, HEAD_COMMIT)));
    expectFail(gate(), /not at evidenceCommit/, "w9l-golden-unchanged");
  });

  it("V021 or V022 unpinned or pinned to wrong sha256 → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, V021_V022_PIN_PATH, JSON.stringify(extractV021V022Pins(V021_SQL, V022_SQL, "class MigrationHistoryImmutabilityTest {}\n", EVIDENCE_COMMIT)));
    expectFail(gate(), /no V021__provision_assessment\.sql pin row/, "v021-v022-frozen");

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, V021_V022_PIN_PATH, JSON.stringify(extractV021V022Pins(V021_SQL, "CREATE TABLE exam_catalog.edited (id uuid);", IMMUTABILITY_PINNED(sha(V021_SQL), sha(V022_SQL)), EVIDENCE_COMMIT)));
    expectFail(gate(), /V022 is not pinned to its LF-normalised sha256/, "v021-v022-frozen");
  });

  it("a failing generate-w9-fixtures.ts --check → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, L_FIXTURES_CHECK_LOG_PATH, "[generate-w9-fixtures] 1 file(s) drifted\n");
    expectFail(gate(), /never shows "\[generate-w9-fixtures\] no drift/, "w9l-golden-unchanged");
  });

  it("missing (unindexed) evidence → the citing item FAILs", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => e.path !== vitestReportPath("w9-exams-fence"));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /not in evidence-index\.json/, "writer-fence-drill-local");
  });

  it("too few Assessment*IT or Wave9*IT reports → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => !/TEST-dev\.kpssos\.platform\.app\.it\.Wave9/.test(e.path));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /Wave9\*IT: 0 report\(s\) indexed, at least 4 required/, "spring-assessment-suite");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// R artifact contract tripwire
// ---------------------------------------------------------------------------------------------------------------------

describe("W9-G Assessment readiness gate — R artifact contract", () => {
  it("the R contract the gate parses equals R's AssessmentParityReport.java (report id, enums, toJsonMap keys)", () => {
    const src = fs.readFileSync(path.join(REPO, "services/spring-platform/platform-assessment/src/main/java/dev/kpssos/platform/assessment/parity/AssessmentParityReport.java"), "utf8");
    const enumValues = (name: string): string[] => {
      const m = new RegExp(`enum ${name} \\{([^}]*)\\}`).exec(src);
      expect(m, `enum ${name}`).not.toBeNull();
      return m![1]!.split(",").map((v) => v.trim()).filter(Boolean);
    };
    expect(src).toContain(`REPORT_TYPE = "${PARITY_REPORT_ID}";`);
    expect(enumValues("Verdict")).toEqual([...PARITY_VERDICTS]);
    expect(enumValues("LearnerStatus")).toEqual([...PARITY_LEARNER_STATUSES]);
    expect(enumValues("Check")).toEqual([...PARITY_CHECKS]);
    const toJsonMap = /private Map<String, Object> toJsonMap\(\) \{([\s\S]*?)\n {2}\}/.exec(src)![1]!;
    const keys = [...toJsonMap.matchAll(/m\.put\("([A-Za-z]+)"/g)].map((k) => k[1]);
    expect(keys).toEqual([
      "report",
      "verdict",
      "runKey",
      "checks",
      "sourceUsers",
      "comparedUsers",
      "skippedIneligibleUsers",
      "skippedExams",
      "unaccountedUsers",
      "driftedUsers",
      "ambiguousUsers",
      "globalFindings",
      "grading",
      "learners",
    ]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence identity (stale + W9-O AST masks)
// ---------------------------------------------------------------------------------------------------------------------

describe("W9-G Assessment readiness gate — evidence identity (stale)", () => {
  const assessmentNotesEdit = BOUNDARY_BASE.replace("target Assessment attempt engine is not authoritative.", "DEV_READY(9) is a local qualification only; no authority moved.");
  const assessmentAuthorityEdit = BOUNDARY_BASE.replace('currentAuthority: "exams-api practice-exam results"', 'currentAuthority: "exams-api practice-exam results (DEV_READY(9) local)"');
  const examCatalogNotesEdit = BOUNDARY_BASE.replace("immutable KPSS ExamVersion v1 LOCAL / DEV only.", "immutable KPSS ExamVersion v1 + V022 scoring policy LOCAL / DEV only.");
  const examCatalogAuthorityEdit = BOUNDARY_BASE.replace('currentAuthority: "Core curriculum rows and exams-api scoring/result logic"', 'currentAuthority: "exams-api scoring logic (V022 policy local)"');
  const otherNotesEdit = BOUNDARY_BASE.replace("Current Node Progress extraction is sealed, but target Spring Learning authority has not moved.", "Edited.");
  const assessmentStateEdit = BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "exams-api practice-exam results"', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "exams-api practice-exam results"');
  const examCatalogStateEdit = BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "Core curriculum rows and exams-api scoring/result logic"', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "Core curriculum rows and exams-api scoring/result logic"');
  const assessmentLabelEdit = BOUNDARY_BASE.replace('label: "Assessment"', 'label: "Assessment (Wave 9)"');
  const closureItEdit = ARCH_BASE.replace("const waves = [2, 3, 5, 6];\n      expect(waves).toEqual([2, 3, 5, 6]);", "const waves = [2, 3, 5, 6, 9];\n      expect(waves).toEqual([2, 3, 5, 6, 9]);");
  const siblingItEdit = ARCH_BASE.replace("expect(targetAuthorityContexts).toEqual([]);", "expect(targetAuthorityContexts.length).toBeGreaterThanOrEqual(0);");
  const nonMatchingRetitle = ARCH_BASE.replace(CLOSURE_TITLE, "documents Wave 9 governance");
  const matchingRetitle = ARCH_BASE.replace(CLOSURE_TITLE, "keeps the Wave 2 / 3 / 5 / 6 / 9 governance notes truthful: W9-OWN-1");
  const contextsCommentEdit = CONTEXTS_BASE.replace("// assessment moves in Wave 9", "// Wave 9 / W9-O: DEV_READY(9) flips nothing");
  const contextsCodeEdit = CONTEXTS_BASE.replace('assessment: { key: "assessment", targetProvisioned: false }', 'assessment: { key: "assessment", targetProvisioned: true }');

  it("a doc-only diff after evidenceCommit stays current", () => {
    writeCompleteEvidence(evidenceDir);
    const report = gate({ git: gitWith({ "docs/architecture/WAVE9_CLOSURE.md": "# Wave 9 closed\n", "docs/architecture/NEW.md": "x\n" }, { "README.md": "edited\n" }) });
    expect(report.identity.current).toBe(true);
    expect(report.verdict).toBe("PASS");
  });

  it.each([
    ["an assessment notes edit", { [BOUNDARY_SCRIPT_PATH]: assessmentNotesEdit }],
    ["an assessment currentAuthority edit", { [BOUNDARY_SCRIPT_PATH]: assessmentAuthorityEdit }],
    ["an exam-catalog notes edit", { [BOUNDARY_SCRIPT_PATH]: examCatalogNotesEdit }],
    ["an exam-catalog currentAuthority edit", { [BOUNDARY_SCRIPT_PATH]: examCatalogAuthorityEdit }],
    ["an edit inside the closure-coupling it", { [ARCHITECTURE_TEST_PATH]: closureItEdit }],
    ["a closure-coupling retitle that still matches the locator", { [ARCHITECTURE_TEST_PATH]: matchingRetitle }],
    ["a contexts.ts comment edit", { [CONTEXTS_PATH]: contextsCommentEdit }],
  ])("%s stays current (committed and uncommitted)", (_label, edits) => {
    writeCompleteEvidence(evidenceDir);
    const committed = gate({ git: gitWith(edits) });
    expect(committed.identity).toEqual({ current: true, reasons: [] });
    expect(committed.verdict).toBe("PASS");
    expect(gate({ git: gitWith({}, edits) }).identity.current).toBe(true);
  });

  it.each([
    ["an edit of another entry's notes", { [BOUNDARY_SCRIPT_PATH]: otherNotesEdit }, /changed outside the W9-O-owned rows/],
    ["an edit of assessment migrationState", { [BOUNDARY_SCRIPT_PATH]: assessmentStateEdit }, /changed outside the W9-O-owned rows/],
    ["an edit of exam-catalog migrationState", { [BOUNDARY_SCRIPT_PATH]: examCatalogStateEdit }, /changed outside the W9-O-owned rows/],
    ["an edit of another assessment field", { [BOUNDARY_SCRIPT_PATH]: assessmentLabelEdit }, /changed outside the W9-O-owned rows/],
    ["a sibling-it edit", { [ARCHITECTURE_TEST_PATH]: siblingItEdit }, /changed outside the W9-O-owned rows/],
    ["a non-matching retitle", { [ARCHITECTURE_TEST_PATH]: nonMatchingRetitle }, /expected exactly one closure-coupling/],
    ["a contexts.ts code edit", { [CONTEXTS_PATH]: contextsCodeEdit }, /changed outside the W9-O-owned rows/],
    ["a code file", { "services/exams-api/src/app.ts": "export const app = 2;\n" }, /outside docs\/\*\*, \*\.md and the W9-O registry rows/],
  ])("%s is stale → FAIL", (_label, edits, pattern) => {
    writeCompleteEvidence(evidenceDir);
    for (const git of [gitWith(edits), gitWith({}, edits)]) {
      const report = gate({ git });
      expect(report.identity.current).toBe(false);
      expect(report.verdict).toBe("FAIL");
      expect(report.identity.reasons.join("\n")).toMatch(pattern);
      expect(item(report, "historical-denemeler-migration-baseline").status).toBe("FAIL");
    }
  });

  it("a second matching closure-coupling it is stale", () => {
    writeCompleteEvidence(evidenceDir);
    const twice = ARCH_BASE.replace("  });\n});", `    it("keeps the Wave 9 governance notes truthful", () => {});\n  });\n});`);
    expect(gate({ git: gitWith({ [ARCHITECTURE_TEST_PATH]: twice }) }).identity.reasons.join("\n")).toMatch(/found 2/);
  });

  it("a dirty porcelainAtStart outside docs/** → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.porcelainAtStart = [" M services/exams-api/src/app.ts"];
    writeIndex(evidenceDir, index);
    expectFail(gate(), /porcelainAtStart lists changes outside docs/);
  });

  it("a sha256 mismatch → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    writeFile(evidenceDir, X_REPORT_PATH, JSON.stringify(xReport()) + " ");
    expectFail(gate(), /sha256 mismatch: w9x\/x-report\.json/);
  });

  it("a failed evidence command → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.commands[0]!.exitCode = 1;
    writeIndex(evidenceDir, index);
    expectFail(gate(), /evidence command spring-test exited 1/);
  });

  it("a missing index → FAIL", () => {
    expectFail(gate(), /evidence-index\.json is missing/);
  });

  it("an unknown evidenceCommit → stale", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.evidenceCommit = "3333333333333333333333333333333333333333";
    writeIndex(evidenceDir, index);
    expectFail(gate(), /is not a commit of this repository/);
  });

  it("the masks apply to the real registry files in the working tree (assessment & exam-catalog present exactly once)", () => {
    for (const [file, mask] of [
      [BOUNDARY_SCRIPT_PATH, maskBoundaryScript],
      [ARCHITECTURE_TEST_PATH, maskArchitectureBoundariesTest],
      [CONTEXTS_PATH, maskContexts],
    ] as const) {
      const result = mask(fs.readFileSync(path.join(REPO, file), "utf8"));
      expect(result.ok, `${file}: ${"reason" in result ? result.reason : ""}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Docs wording check (--docs-only and default gate)
// ---------------------------------------------------------------------------------------------------------------------

describe("W9-G Assessment readiness gate — authority / cron / retirement / W9-HUM wording check", () => {
  it("the fixture docs pass in final (--docs-only) mode; the real roadmap and deferred-gates ledger have no forbidden line", () => {
    expect(checkDocs(ROADMAP_OK, CLOSURE_OK, DEFERRED_OK, "final").findings).toEqual([]);
    const realRoadmap = fs.readFileSync(path.join(REPO, "docs/architecture/MIGRATION_ROADMAP.md"), "utf8");
    const realDeferred = fs.readFileSync(path.join(REPO, "docs/architecture/DEFERRED_EXTERNAL_GATES.md"), "utf8");
    expect(checkDocs(realRoadmap, null, realDeferred, "full").findings).toEqual([]);
  });

  it.each([
    ["a closure line claiming Assessment authority", "Spring Assessment is now authoritative for new attempts.\n", /claims Assessment authority/],
    ["a closure line claiming TARGET_AUTHORITY", "assessment moved to TARGET_AUTHORITY in Wave 9.\n", /claims Assessment authority/],
    ["a closure line claiming attempts routed to Spring", "New attempts are routed to Spring.\n", /claims Assessment authority/],
    ["a closure line claiming the trend cron moved", "The Assessment trend cron moved to the Spring Assessment worker.\n", /claims the Assessment trend cron moved/],
    ["a closure line claiming exams-api retirement", "exams-api was retired on 2026-12-08.\n", /claims exams-api retired/],
    ["a closure table row claiming retirement", "| exams-api | LEGACY_RETIRED | done |\n", /claims exams-api retired/],
    ["a W9-HUM item marked decided", "W9-HUM-TREND-TIE: decided by the domain owner (2026-12-08).\n", /marks a W9-HUM-\* \/ carved-out item decided/],
    ["a W9-OWN-1 item marked done", "| Learning fold | W9-OWN-1 done |\n", /marks a W9-HUM-\* \/ carved-out item decided/],
    ["a carved-out rule marked approved", "The Learning fold rule is approved: Spring Learning consumes it now.\n", /marks a W9-HUM-\* \/ carved-out item decided/],
  ])("%s → FAIL (default run and --docs-only final mode)", (_label, line, pattern) => {
    const closure = `${CLOSURE_OK}${line}`;
    expect(checkDocs(ROADMAP_OK, closure, DEFERRED_OK, "full").findings.join("\n")).toMatch(pattern);
    expect(checkDocs(ROADMAP_OK, closure, DEFERRED_OK, "final").findings.join("\n")).toMatch(pattern);
    writeCompleteEvidence(evidenceDir);
    const report = gate({ closure });
    expect(report.verdict).toBe("FAIL");
    expect(report.docs?.findings.join("\n")).toMatch(pattern);
  });

  it.each([
    ["a §M22 authority claim", ROADMAP_OK.replace("### M22.3 Active attempt cutover rule", "### M22.3 Active attempt cutover rule\n\nSpring Assessment is authoritative since Wave 9."), /§M22 line .*Assessment authority/],
    ["a §M31 cron claim", ROADMAP_OK.replace("| Assessment trend inputs | `exams-api` | Spring Assessment worker | Wave 9 |", "| Assessment trend inputs | `exams-api` | Spring Assessment worker | trend inputs cron moved in Wave 9 |"), /§M31 line .*trend cron moved/],
  ])("%s → FAIL", (_label, roadmap, pattern) => {
    expect(checkDocs(roadmap, null, null, "full").findings.join("\n")).toMatch(pattern);
  });

  it("a §4G line claiming retirement → FAIL", () => {
    const deferred = DEFERRED_OK.replace("stabilization window.", "stabilization window.\n- exams-api is retired and its database dropped.");
    expect(checkDocs(ROADMAP_OK, null, deferred, "full").findings.join("\n")).toMatch(/DEFERRED_EXTERNAL_GATES\.md §4G line .*exams-api retired/);
  });

  it("--docs-only (final mode) requires WAVE9_CLOSURE.md with DEV_READY(9), non-authoritative statement, and §4G", () => {
    expect(checkDocs(ROADMAP_OK, null, DEFERRED_OK, "final").findings.join("\n")).toMatch(/WAVE9_CLOSURE\.md is missing/);
    expect(checkDocs(ROADMAP_OK, "# Wave 9\nDEV_READY(9)\n", DEFERRED_OK, "final").findings.join("\n")).toMatch(/non-authoritative/);
    expect(checkDocs(ROADMAP_OK, CLOSURE_OK, "# Deferred\n", "final").findings.join("\n")).toMatch(/no "## 4G" section/);
    expect(checkDocs(ROADMAP_OK, null, null, "full").findings).toEqual([]);
  });

  it("the §5 rows that are never done must read their disposition (EXTERNAL / CARVED_OUT)", () => {
    const row = (line: string) => checkDocs(ROADMAP_OK, `${CLOSURE_OK}${line}\n`, DEFERRED_OK, "final").findings.join("\n");
    expect(row("| Authoritative, new attempts routed | DONE_LOCAL | gate item x |")).toMatch(/the §5 row "Authoritative" must read EXTERNAL/);
    expect(row("| `exams-api` retired | EXTERNAL | PASS |")).toMatch(/the §5 row "exams-api retired" must read EXTERNAL/);
    expect(row("| Learning fold | PASS | W9-OWN-1 |")).toMatch(/the §5 row "Learning fold" must read CARVED_OUT/);
    expect(row("| Learning fold | CARVED_OUT | `W9-OWN-1` |")).toBe("");
  });

  it("negated, conditional, deferral, wrapped-condition, and mermaid wording is not a claim", () => {
    const notClaims: Array<[string, RegExp]> = [
      ["assessment stays LEGACY_AUTHORITY; Spring Assessment is not authoritative", AUTHORITY_CLAIM],
      ["DEV_READY(9) is local and non-authoritative", AUTHORITY_CLAIM],
      ["Spring Assessment becomes authoritative only at W9-EXT-CUTOVER", AUTHORITY_CLAIM],
      ["New attempts will be routed to Spring at cutover", AUTHORITY_CLAIM],
      ["| Authoritative, new attempts routed | EXTERNAL | `W9-EXT-CUTOVER` |", AUTHORITY_CLAIM],
      ["| Exit gate | Spring Assessment authoritative; trend cron moved |", AUTHORITY_CLAIM],
      ["- **`W9-EXT-CUTOVER`** (`TARGET_AUTHORITY` → `LEGACY_RETIRED`): new attempts routed to Spring at cutover", AUTHORITY_CLAIM],
      ["exams-api stays authoritative until W9-EXT-CUTOVER", AUTHORITY_CLAIM],
      ["the trend cron has not moved; W9-EXT-CUTOVER", CRON_CLAIM],
      ["trend inputs cron is moved to Spring after W9-EXT-CUTOVER", CRON_CLAIM],
      ["exams-api is never retired in Wave 9", RETIRE_CLAIM],
      ["exams-api must be retired after W9-EXT-RETIRE-EXAMS-API", RETIRE_CLAIM],
    ];
    for (const [line, words] of notClaims) expect({ line, claim: lineClaims(line, words, "", words === AUTHORITY_CLAIM) }).toEqual({ line, claim: false });
    expect(lineClaims("Spring Assessment is authoritative", AUTHORITY_CLAIM)).toBe(true);
    expect(lineClaims("the trend cron moved to Spring", CRON_CLAIM)).toBe(true);
    expect(lineClaims("exams-api retired", RETIRE_CLAIM)).toBe(true);
    // wrapped positive claim across two lines is still caught; wrapped condition is exempted
    expect(lineClaims("it is authoritative.", AUTHORITY_CLAIM, "", true, "Spring Assessment is now")).toBe(true);
    expect(lineClaims("it is authoritative.", AUTHORITY_CLAIM, "", true, "new attempts start on Spring Assessment from the moment")).toBe(false);
    // mermaid / fenced diagrams state plans, not facts
    const roadmap = ROADMAP_OK.replace('CUT --> RET["exams-api trend-input cron → Spring Assessment worker; exams-api retired after the historical-read window"]', 'CUT --> RET["exams-api retired; Spring Assessment authoritative"]');
    expect(checkDocs(roadmap, null, null, "full").findings).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Snapshots (W9-L integrity, V021/V022 pins)
// ---------------------------------------------------------------------------------------------------------------------

describe("W9-G snapshots", () => {
  it("W9-L integrity: unchanged files at an ancestor commit are clean; a missing file is a problem", () => {
    expect(L_INTEGRITY_OK().problems).toEqual([]);
    expect(L_INTEGRITY_OK().files.map((f) => f.path)).toEqual([...W9L_FILES]);
    const missing = extractLIntegrity((rev, file) => (rev === W9L_COMMIT && file === W9L_FILES[0] ? null : L_CONTENT(file)), () => true, EVIDENCE_COMMIT);
    expect(missing.problems.join("\n")).toMatch(/does not exist at W9-L's commit/);
  });

  it("W9-L integrity holds for the real repository at HEAD (L's files are unchanged since W9-L's commit)", () => {
    const head = gitShowFile(REPO, "HEAD", W9L_FILES[0]) === null ? null : "HEAD";
    expect(head).toBe("HEAD");
    const state = extractLIntegrity((rev, file) => gitShowFile(REPO, rev, file), (a, d) => gitIsAncestorCommit(REPO, a, d), "HEAD");
    expect(state.problems).toEqual([]);
  });

  it("V021/V022 pins: LF-normalised sha256 (CRLF and LF agree); missing, duplicate and mismatched rows are problems", () => {
    expect(V021_V022_PIN_OK()).toMatchObject({ pinned: true, problems: [] });
    expect(extractV021V022Pins(V021_SQL.replace(/\n/g, "\r\n"), V022_SQL.replace(/\n/g, "\r\n"), IMMUTABILITY_PINNED(sha(V021_SQL), sha(V022_SQL)), EVIDENCE_COMMIT).pinned).toBe(true);
    expect(lfNormalise("a\r\nb\rc\n")).toBe("a\nb\nc\n");
    expect(extractV021V022Pins(V021_SQL, V022_SQL, "class T {}\n", EVIDENCE_COMMIT).problems.join("\n")).toMatch(/no V021__provision_assessment\.sql pin row/);
    expect(
      extractV021V022Pins(
        V021_SQL,
        V022_SQL,
        IMMUTABILITY_PINNED(sha(V021_SQL), sha(V022_SQL)) + IMMUTABILITY_PINNED(sha(V021_SQL), sha(V022_SQL)),
        EVIDENCE_COMMIT,
      ).problems.join("\n"),
    ).toMatch(/2 V021__provision_assessment\.sql pin rows/);
    expect(extractV021V022Pins(V021_SQL, V022_SQL, IMMUTABILITY_PINNED("a".repeat(64), sha(V022_SQL)), EVIDENCE_COMMIT).problems.join("\n")).toMatch(/is not the LF-normalised sha256/);
    expect(extractV021V022Pins(null, V022_SQL, IMMUTABILITY_PINNED("a".repeat(64), sha(V022_SQL)), EVIDENCE_COMMIT).problems.join("\n")).toMatch(/does not exist/);
  });

  it("the working tree never holds a V021/V022 pin that is present but wrong (the pins land in the Wave 9 tail)", () => {
    const v021 = fs.readFileSync(path.join(REPO, V021_PATH), "utf8");
    const v022 = fs.readFileSync(path.join(REPO, V022_PATH), "utf8");
    const javaTest = fs.readFileSync(path.join(REPO, IMMUTABILITY_TEST_PATH), "utf8");
    const state = extractV021V022Pins(v021, v022, javaTest, "working tree");
    expect(state.v021.pinnedSha256 === null || state.v021.pinned).toBe(true);
    expect(state.v022.pinnedSha256 === null || state.v022.pinned).toBe(true);
    expect(state.v021.migrationSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(state.v022.migrationSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// collect-evidence
// ---------------------------------------------------------------------------------------------------------------------

describe("W9-G collect-evidence", () => {
  const URL = "postgresql://postgres:secret@127.0.0.1:54371/postgres";

  it("the parent pom holds the 11 Wave 9 modules in order; the run collects the pom's list (a later wave's module too)", () => {
    expect(SPRING_MODULES).toHaveLength(11);
    const pom = fs.readFileSync(path.join(REPO, "services/spring-platform/pom.xml"), "utf8");
    const modules = resolveSpringModules(pom);
    expect(modules.filter((m) => (SPRING_MODULES as readonly string[]).includes(m))).toEqual([...SPRING_MODULES]);
    const pomOf = (list: string[]) => `<modules>${list.map((m) => `<module>${m}</module>`).join("\n")}</modules>`;
    expect(resolveSpringModules(pomOf([...SPRING_MODULES.slice(0, 10), "platform-realtime", "platform-app"]))).toContain("platform-realtime");
    expect(() => resolveSpringModules(pomOf(SPRING_MODULES.filter((m) => m !== "platform-assessment")))).toThrow(/lacks the Wave 9 module\(s\) platform-assessment/);
    expect(() => resolveSpringModules(pomOf([...SPRING_MODULES].reverse()))).toThrow(/out of order/);
    expect(() => resolveSpringModules(null)).toThrow(/is missing/);
  });

  it("sets the lane variables only on the live-PG commands, W9_X_EVIDENCE_DIR only on W9-X, and strips every other W9_* variable", () => {
    const plan = buildEvidencePlan({ evidenceDir: path.join(tmp, "ev"), livePgUrl: URL, parentEnv: { PATH: "p", W9_STRAY: "x", [LIVE_PG_URL_VAR]: "leak" } });
    expect(plan.map((c) => c.name).slice(0, 2)).toEqual([SPRING_COMMAND_NAME, L_FIXTURES_CHECK_COMMAND_NAME]);
    expect(plan[1]!.args).toEqual([TSX_CLI_PATH, L_FIXTURES_GENERATOR_PATH, "--check"]);
    for (const command of plan) {
      const spec = VITEST_EVIDENCE.find((s) => s.name === command.name);
      expect(command.env.W9_STRAY).toBeUndefined();
      expect(command.env.PATH).toBe("p");
      expect(LIVE_PG_URL_VAR in command.env).toBe(spec?.livePg === true);
      expect(LIVE_PG_REQUIRED_VAR in command.env).toBe(spec?.livePg === true);
      expect(X_EVIDENCE_DIR_VAR in command.env).toBe(spec?.xEvidence === true);
      if (spec?.livePg) expect(command.livePgHostPort).toBe("127.0.0.1:54371");
    }
    expect(VITEST_EVIDENCE.filter((s) => s.livePg).map((s) => s.name)).toEqual([
      "historical-results-baseline.live-pg",
      "w9-exams-fence",
      "w9-exams-census",
      "w9-assessment-e2e",
    ]);
    expect(plan.find((c) => c.name === "w9-assessment-e2e")!.env[X_EVIDENCE_DIR_VAR]).toBe(path.join(tmp, "ev", "w9x"));
  });

  it("every listed test file that gates a describe on W9_LIVE_PG_REQUIRED is a live-PG command", () => {
    for (const spec of VITEST_EVIDENCE) {
      const abs = path.join(REPO, ...spec.file.split("/"));
      if (!fs.existsSync(abs)) continue; // W9-X lands in R3; collect-evidence refuses to start without it
      const gatesOnLane = /W9_LIVE_PG_REQUIRED/.test(fs.readFileSync(abs, "utf8"));
      if (gatesOnLane) expect({ name: spec.name, livePg: spec.livePg === true }).toEqual({ name: spec.name, livePg: true });
    }
  });

  it("refuses a non-local live-PG URL and names W9_* variables of an env file", () => {
    expect(() => buildEvidencePlan({ evidenceDir: tmp, livePgUrl: "postgresql://u:p@db.example.com:5432/x", parentEnv: {} })).toThrow(/non-local host/);
    expect(w9VariablesDefinedIn("A=1\nW9_EXAMS_LIVE_PG_URL=x\nexport W9_OTHER=2\nW8_X=1\n")).toEqual(["W9_EXAMS_LIVE_PG_URL", "W9_OTHER"]);
  });

  it("classifies W9-X files: its report by name, R reports by schema", () => {
    expect(classifyXFile(X_REPORT_PATH, "{}")).toBe("x-report");
    expect(classifyXFile("w9x/r-live-clean.json", rReport({ learners: [{ userId: uuid(1) }] }))).toBe("parity-report");
    expect(classifyXFile("w9x/r-other.json", JSON.stringify({ report: "planner.parity.v1" }))).toBe("artifact");
    expect(classifyXFile("w9x/other.json", "{}")).toBe("artifact");
  });

  it("names the producer slice of Wave 9 Spring classes by class and package", () => {
    expect(springProducerOf("dev.kpssos.platform.assessment.AssessmentSchemaIT")).toBe("W9-A");
    expect(springProducerOf("dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyIT")).toBe("W9-K");
    expect(springProducerOf("dev.kpssos.platform.app.assessment.snapshot.AssessmentPinningIT")).toBe("W9-S");
    expect(springProducerOf("dev.kpssos.platform.assessment.application.AttemptServiceIT")).toBe("W9-E");
    expect(springProducerOf("dev.kpssos.platform.assessment.backfill.HistoricalBackfillIT")).toBe("W9-H");
    expect(springProducerOf("dev.kpssos.platform.assessment.domain.scoring.ScoringRuleV1Test")).toBe("W9-D");
    expect(springProducerOf("dev.kpssos.platform.app.assessment.parity.AssessmentParityCliIT")).toBe("W9-R");
    expect(springProducerOf("dev.kpssos.platform.app.assessment.transport.AttemptControllerTest")).toBe("W9-P");
    expect(springProducerOf("dev.kpssos.platform.app.it.Wave9AssessmentOutageIT")).toBe("W9-X");
    expect(springProducerOf("dev.kpssos.platform.planner.PlannerSchemaIT")).toBe("spring suite");
  });

  it("the default evidence dir is git-ignored build output", () => {
    expect(EVIDENCE_DIR_REL).toMatch(/^services\/spring-platform\/platform-app\/target\//);
  });

  function deps(repoRoot: string, porcelain: string[][], runner: CollectDeps["run"], opts: { pinned?: boolean } = {}): CollectDeps {
    let call = 0;
    const pinned = opts.pinned ?? true;
    return {
      repoRoot,
      evidenceDir: path.join(repoRoot, "services/spring-platform/platform-app/target/w9-evidence"),
      gitHead: () => EVIDENCE_COMMIT,
      gitPorcelain: () => porcelain[Math.min(call++, porcelain.length - 1)]!,
      gitShow: (_rev, file) => {
        if (file === BOUNDARY_SCRIPT_PATH) return BOUNDARY_BASE;
        if (file === CONTEXTS_PATH) return CONTEXTS_BASE;
        if (file === V021_PATH) return V021_SQL;
        if (file === V022_PATH) return V022_SQL;
        if (file === IMMUTABILITY_TEST_PATH) return pinned ? IMMUTABILITY_PINNED(sha(V021_SQL), sha(V022_SQL)) : "class T {}\n";
        if ((W9L_FILES as readonly string[]).includes(file)) return L_CONTENT(file);
        return null;
      },
      gitIsAncestor: () => true,
      run: runner,
      now: () => "2026-12-08T00:00:00.000Z",
      log: () => {},
    };
  }

  function fakeRepo(): string {
    const root = path.join(tmp, "repo");
    for (const rel of ["scripts/spring.mjs", L_FIXTURES_GENERATOR_PATH, TSX_CLI_PATH]) writeFile(root, rel, "");
    return root;
  }

  const SPECS: VitestEvidenceSpec[] = [
    { name: "unit", file: "a.test.ts", producerSlice: "W9-R" },
    { name: "e2e", file: "b.test.ts", producerSlice: "W9-X", livePg: true, xEvidence: true },
  ];

  it("indexes logs, reports, the three snapshots and W9-X's files; exit 0 on a clean run", async () => {
    const root = fakeRepo();
    for (const s of SPECS) writeFile(root, s.file, "");
    const d = deps(root, [[" M docs/x.md"], [" M docs/x.md"]], async (command, absLog) => {
      fs.writeFileSync(absLog, `ran ${command.name}\n`);
      if (command.report) {
        const reportArg = command.args.find((a) => a.startsWith("--outputFile.json="))!.slice("--outputFile.json=".length);
        fs.writeFileSync(reportArg, vitestJson({ name: command.name, file: SPECS.find((s) => s.name === command.name)!.file, producerSlice: "x" }));
      }
      if (command.env[X_EVIDENCE_DIR_VAR]) {
        fs.mkdirSync(command.env[X_EVIDENCE_DIR_VAR]!, { recursive: true });
        fs.writeFileSync(path.join(command.env[X_EVIDENCE_DIR_VAR]!, "x-report.json"), JSON.stringify(xReport()));
        fs.writeFileSync(path.join(command.env[X_EVIDENCE_DIR_VAR]!, "r-live-clean.json"), rReport({ learners: LIVE_LEARNERS() }));
      }
      return 0;
    });
    const { exitCode, index } = await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, d);
    expect(exitCode).toBe(0);
    const kinds = Object.fromEntries(index!.entries.map((e) => [e.path, e.kind]));
    expect(kinds).toMatchObject({
      [GOVERNANCE_STATE_PATH]: "governance",
      [L_INTEGRITY_PATH]: "l-integrity",
      [V021_V022_PIN_PATH]: "migration-pin",
      [SPRING_LOG_PATH]: "log",
      [L_FIXTURES_CHECK_LOG_PATH]: "log",
      "vitest/unit.json": "vitest-json",
      "vitest/unit.log": "log",
      "vitest/e2e.log": "log",
      [X_REPORT_PATH]: "x-report",
      "w9x/r-live-clean.json": "parity-report",
    });
    expect(index!.entries.find((e) => e.path === "vitest/e2e.log")!.livePgHostPort).toBe("127.0.0.1:54371");
    expect(JSON.stringify(index)).not.toContain("secret");
    const governance = JSON.parse(fs.readFileSync(path.join(d.evidenceDir, GOVERNANCE_STATE_PATH), "utf8")) as {
      schema: string;
      migrationGovernance: Record<string, unknown>;
      problems: string[];
    };
    expect(governance.schema).toBe("kpss.w9-governance-state.v1");
    expect(governance.migrationGovernance.assessment).toEqual({ migrationState: "LEGACY_AUTHORITY" });
    expect(governance.migrationGovernance["exam-catalog"]).toEqual({ migrationState: "LEGACY_AUTHORITY" });
    expect(governance.problems).toEqual([]);
    expect(index!.commands.map((c) => c.name)).toEqual([SPRING_COMMAND_NAME, L_FIXTURES_CHECK_COMMAND_NAME, "unit", "e2e"]);
    expect(fs.existsSync(path.join(d.evidenceDir, INDEX_FILE_NAME))).toBe(true);
  });

  it("an unpinned V021/V022, a failing command or a dirty end porcelain → exit 1 (index still written)", async () => {
    const root = fakeRepo();
    for (const s of SPECS) writeFile(root, s.file, "");
    const ok = async (_c: unknown, absLog: string) => {
      fs.writeFileSync(absLog, "x\n");
      return 0;
    };
    const unpinned = await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, deps(root, [[], []], ok, { pinned: false }));
    expect(unpinned.exitCode).toBe(1);
    expect(unpinned.index?.entries.some((e) => e.path === V021_V022_PIN_PATH)).toBe(true);
    const failing = deps(root, [[], []], async (command, absLog) => {
      fs.writeFileSync(absLog, "x\n");
      return command.name === "unit" ? 1 : 0;
    });
    const res = await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, failing);
    expect(res.exitCode).toBe(1);
    expect(res.index?.commands.find((c) => c.name === "unit")?.exitCode).toBe(1);
    expect((await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, deps(root, [[], [" M services/exams-api/src/app.ts"]], ok))).exitCode).toBe(1);
  });

  it.each([
    ["a dirty tree", [" M services/exams-api/src/app.ts"], URL, () => {}],
    ["a non-local URL", [], "postgresql://u:p@10.0.0.5/x", () => {}],
    ["a W9_* variable in .env.local", [], URL, (root: string) => fs.writeFileSync(path.join(root, ".env.local"), "W9_LIVE_PG_REQUIRED=1\n")],
    ["a missing cited test file", [], URL, (root: string) => fs.rmSync(path.join(root, "b.test.ts"))],
    ["a missing W9-L generator", [], URL, (root: string) => fs.rmSync(path.join(root, L_FIXTURES_GENERATOR_PATH))],
  ])("refuses (exit 2) on %s before anything runs", async (_label, porcelain, url, prepare) => {
    const root = fakeRepo();
    for (const s of SPECS) writeFile(root, s.file, "");
    prepare(root);
    let ran = 0;
    const d = deps(root, [porcelain as string[]], async () => {
      ran++;
      return 0;
    });
    const res = await collectEvidence({ livePgUrl: url, parentEnv: {}, vitest: SPECS, springModules: [] }, d);
    expect(res.exitCode).toBe(2);
    expect(res.index).toBeNull();
    expect(ran).toBe(0);
  });

  it("cites every Wave 9 vitest slice, L, W3-F and W5-M fences, one command per file", () => {
    const slices = new Set(VITEST_EVIDENCE.map((s) => s.producerSlice));
    for (const slice of ["W3-F", "W5-M/W9-C", "W9-A (V021/V022 rows)", "W9-L", "W9-C", "W9-B", "W9-R", "W9-N", "W9-X"]) {
      expect(slices.has(slice)).toBe(true);
    }
    expect(new Set(VITEST_EVIDENCE.map((s) => s.file)).size).toBe(VITEST_EVIDENCE.length);
    expect(new Set(VITEST_EVIDENCE.map((s) => s.name)).size).toBe(VITEST_EVIDENCE.length);
    for (const f of W9L_FILES.filter((f) => f.endsWith(".test.ts"))) expect(VITEST_EVIDENCE.some((s) => s.file === f)).toBe(true);
  });

  it("every vitest name a gate item cites is a listed evidence entry", () => {
    const names = new Set(VITEST_EVIDENCE.map((s) => s.name));
    for (const def of W9_GATE_ITEMS) {
      for (const req of def.requirements) {
        if (req.kind === "vitest" || req.kind === "log-clean") expect(names.has(req.name)).toBe(true);
      }
    }
  });
});
