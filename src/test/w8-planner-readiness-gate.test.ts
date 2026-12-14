/**
 * W8-G (WAVE8_EXECUTION_BRIEF §5 "W8-G") — unit tests of the Planner readiness gate and the evidence-run driver, on
 * FIXTURE evidence only (synthetic indexes, synthetic W8-X / K reports, synthetic doc fixtures): one synthetic index per
 * failure (non-zero verdict) plus one clean index, and the W7-G identity cases with the `planner` masks. The real
 * evidence run and the gate's real run (exit 0) happen in the Wave 8 tail; nothing here runs Maven, vitest children or
 * a database. The only real-repo reads are read-only invariants that hold before and after the tail (registry masks,
 * W8-L integrity, module list, the V020 pin is never present-but-wrong).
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
  LIVE_PG_REQUIRED_VAR,
  LIVE_PG_URL_VAR,
  K_FINDING_CHECKS,
  L_INTEGRITY_PATH,
  NOT_COMPARED_REASONS,
  PARITY_REPORT_ID,
  PARITY_RUN_ROLES,
  Q_CHECK_COMMAND_NAME,
  Q_CHECK_LOG_PATH,
  Q_CHECK_OK_LINE,
  Q_GENERATOR_PATH,
  SPRING_CLASS_PRODUCERS,
  SPRING_COMMAND_NAME,
  SPRING_MODULES,
  TSX_CLI_PATH,
  V020_PATH,
  V020_PIN_PATH,
  VITEST_EVIDENCE,
  W8L_COMMIT,
  W8L_FILES,
  W8X_REPORT_SCHEMA,
  X_EVIDENCE_DIR_VAR,
  X_REPORT_PATH,
  buildEvidencePlan,
  classifyXFile,
  collectEvidence,
  countsFor,
  extractLIntegrity,
  extractV020Pin,
  extractW8GovernanceState,
  gitIsAncestorCommit,
  lfNormalise,
  resolveSpringModules,
  sha256Hex,
  springProducerOf,
  springXmlPath,
  vitestLogPath,
  vitestReportPath,
  w8VariablesDefinedIn,
  type CollectDeps,
  type EvidenceEntry,
  type EvidenceIndex,
  type EvidenceKind,
  type ParityRunRole,
  type SpringModule,
  type VitestEvidenceSpec,
  type W8XReport,
} from "../../scripts/w8/collect-evidence";
import {
  ARCHITECTURE_TEST_PATH,
  BOUNDARY_SCRIPT_PATH,
  CONTEXTS_PATH,
  NEVER_PASS_ITEM_IDS,
  W8_GATE_ITEMS,
  X_SKIPPED_MARKER,
  checkDocs,
  evaluatePlannerReadinessGate,
  lineClaims,
  maskArchitectureBoundariesTest,
  maskBoundaryScript,
  maskContexts,
  AUTHORITY_CLAIM,
  CRON_CLAIM,
  RETIRE_CLAIM,
  type GateItemDefinition,
  type GateReport,
  type GitPort,
} from "../../scripts/w8/planner-readiness-gate";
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
    notes: "DEV_READY(7) is local; target Spring Learning authority has not moved.",
  },
  planner: {
    label: "Planner",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "planner-api",
    notes: "Current Node Planner extraction is sealed, but target Spring Planner authority has not moved.",
  },
};
`;

const CLOSURE_TITLE = "keeps the Wave 2 / Wave 3 governance notes truthful: local Spring work exists, authority has not moved";

const ARCH_BASE = `import { describe, expect, it } from "vitest";

describe("Architecture Boundaries", () => {
  describe("M8 migration governance state machine", () => {
    it("does not fabricate target migration progress", () => {
      const targetAuthorityContexts: string[] = [];
      expect(targetAuthorityContexts).toEqual([]);
    });

    it("${CLOSURE_TITLE}", () => {
      const waves = [2, 3];
      expect(waves).toEqual([2, 3]);
    });
  });
});
`;

const CONTEXTS_BASE = `/** The migration context registry. */
export const MIGRATION_CONTEXTS = {
  // learning moved to DEV_READY in Wave 7
  learning: { key: "learning", targetProvisioned: false },
  // planner moves in Wave 8
  planner: { key: "planner", targetProvisioned: false },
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
    "docs/architecture/WAVE8_CLOSURE.md": "# Wave 8\n",
    "services/planner-api/src/app.ts": "export const app = 1;\n",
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
const ATTRIBUTED = [uuid(1), uuid(2), uuid(3)];
const NO_BASELINE = [uuid(4)];
const INELIGIBLE = [uuid(5)];
const SEEDED = [...ATTRIBUTED, ...NO_BASELINE, ...INELIGIBLE];
const sha = (s: string): string => createHash("sha256").update(s).digest("hex");

/** Spring classes whose names R2 slices fix (package / pattern requirements) — one synthetic report each. */
const EXTRA_SPRING_CLASSES = [
  "dev.kpssos.platform.planner.shadow.PlannerShadowConsumerIT",
  "dev.kpssos.platform.planner.parity.PlannerParityReconcilerTest",
  "dev.kpssos.platform.app.planner.Wave8CompositionPackagesNotEmptyTest",
];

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
  if (fqcn.startsWith("dev.kpssos.platform.planner.")) return "platform-planner";
  if (fqcn.startsWith("dev.kpssos.platform.foundation.")) return "platform-foundation";
  return "platform-app";
}

function springRel(fqcn: string): string {
  return springXmlPath(moduleOf(fqcn), /IT$/.test(fqcn) ? "failsafe" : "surefire", fqcn);
}

interface LearnerSpec {
  userId: string;
  status?: "CLEAN" | "DRIFT" | "NOT_COMPARED";
  notComparedReason?: string | null;
  checks?: string[];
  /** Null this compared learner's check details (a check that did not run for it). */
  withoutDetails?: Array<"ledger" | "sealed" | "replay" | "program">;
}

/**
 * A K artifact exactly as `PlannerParityReport.toJson()` writes it (header + every learner row); the verdict and every
 * header count are derived from the rows the way K derives them, unless a test overrides them.
 */
function kReport(opts: {
  learners: LearnerSpec[];
  verdict?: string;
  informational?: Record<string, unknown>;
  report?: string;
  programCases?: number;
  globalFindings?: Array<{ check: string; code: string; ref: string }>;
  header?: Record<string, unknown>;
}): string {
  const learners = opts.learners.map((l, i) => {
    const findings = (l.checks ?? []).map((check) => ({ check, code: "X", ref: `r${i}` }));
    const status = l.status ?? (findings.length > 0 ? "DRIFT" : "CLEAN");
    const compared = status !== "NOT_COMPARED";
    const detail = <T,>(name: "ledger" | "sealed" | "replay" | "program", value: T): T | null => (compared && !(l.withoutDetails ?? []).includes(name) ? value : null);
    return {
      userId: l.userId,
      status,
      notComparedReason: compared ? null : (l.notComparedReason ?? "NO_BASELINE"),
      appliedPosition: compared ? 10 : null,
      pagePosition: compared ? 10 : 0,
      incidents: 0,
      findings,
      ledger: detail("ledger", { carriedOut: 1, carryoverLinks: 1, restDayLinks: 1, blocked: 0, blockedDateUnknown: 0, restDayResets: 0, legacyAnomalies: {} }),
      sealed: detail("sealed", { legacySealedDays: 1, records: 1, postSealChanges: 0, daysWithPostSealChanges: 0 }),
      replay: detail("replay", { factsRead: 3, carryReplayed: 1, reconcileReplayed: 1 }),
      program: detail("program", "MATCHES_CANONICAL"),
    };
  });
  const globalFindings = opts.globalFindings ?? [];
  const compared = learners.filter((l) => l.status !== "NOT_COMPARED").length;
  const drifted = learners.filter((l) => l.status === "DRIFT").length;
  const lagging = learners.some((l) => l.notComparedReason === "LAGGING");
  const notComparedByReason = Object.fromEntries(NOT_COMPARED_REASONS.map((r) => [r, learners.filter((l) => l.notComparedReason === r).length]));
  const driftByCheck = Object.fromEntries(
    K_FINDING_CHECKS.map((c) => [c, learners.filter((l) => l.findings.some((f) => f.check === c)).length + (globalFindings.some((f) => f.check === c) ? 1 : 0)]),
  );
  return JSON.stringify({
    report: opts.report ?? PARITY_REPORT_ID,
    verdict: opts.verdict ?? (compared === 0 ? "NO_COMPARABLE_LEARNERS" : drifted > 0 || globalFindings.length > 0 ? "DRIFT" : lagging ? "NOT_COMPARED" : "CLEAN"),
    consumer: "planner-shadow-w8x",
    runKey: "w8x-run",
    asOf: "2026-07-20",
    legacyLearners: learners.length,
    compared,
    notCompared: learners.length - compared,
    notComparedByReason,
    driftedLearners: drifted,
    driftByCheck,
    globalFindings,
    program: { corpusSha256: sha("corpus"), cases: opts.programCases ?? 12, mismatches: 0 },
    informational: opts.informational ?? {
      restDayResets: 1,
      legacyLedgerAnomalies: 1,
      postSealChanges: 1,
      carryReplayed: 2,
      reconcileReplayed: 2,
      program: { MATCHES_CANONICAL: 3, APPENDED: 0, CARRIED: 0, IMPORTED_OR_OTHER: 0 },
    },
    learners,
    ...opts.header,
  });
}

const PARITY_PATHS: Record<ParityRunRole, string> = Object.fromEntries(PARITY_RUN_ROLES.map((r) => [r, `w8x/k-${r}.json`])) as Record<ParityRunRole, string>;

const LIVE_LEARNERS = (): LearnerSpec[] => [
  ...ATTRIBUTED.map((userId) => ({ userId })),
  ...NO_BASELINE.map((userId) => ({ userId, status: "NOT_COMPARED" as const, notComparedReason: "NO_BASELINE" })),
  ...INELIGIBLE.map((userId) => ({ userId, status: "NOT_COMPARED" as const, notComparedReason: "INELIGIBLE" })),
];

function defaultParity(): Record<ParityRunRole, string> {
  return {
    "live-clean": kReport({ learners: LIVE_LEARNERS() }),
    "corrupted-mirror": kReport({ learners: [{ userId: ATTRIBUTED[0]!, checks: ["ACTIVE_STATE"] }, { userId: ATTRIBUTED[1]! }] }),
  };
}

const digests = (label: string): Record<string, string> => Object.fromEntries(SEEDED.map((u) => [u, sha(`${label}:${u}`)]));

function xReport(overrides: Partial<W8XReport> = {}): W8XReport {
  return {
    schema: W8X_REPORT_SCHEMA,
    learners: { attributed: [...ATTRIBUTED], noBaseline: [...NO_BASELINE], ineligible: [...INELIGIBLE] },
    backfill: { completedCheckpoints: ATTRIBUTED.length, rejected: { NO_BASELINE: 1, ELIGIBILITY_NOT_ESTABLISHED: 0, INELIGIBLE: 1, INTEGRITY_VIOLATION: 0 } },
    learnerHome: { withRelay: digests("home"), controlWithoutRelay: digests("home") },
    relayDisabled: { platformDeliveries: 0, legacyOutputs: { withRelay: digests("legacy"), withoutRelay: digests("legacy") } },
    classified: { postSealChanges: 1, ledgerAnomalies: 1, restDayLinks: { legacy: 2, spring: 2 } },
    parityRuns: { ...PARITY_PATHS },
    skippedParts: [],
    ...overrides,
  };
}

const V020_SQL = "CREATE SCHEMA planner;\n";
const IMMUTABILITY_PINNED = (hex: string) => `class MigrationHistoryImmutabilityTest {\n  static {\n    PINNED.put("V019__provision_learning.sql", "${"0".repeat(64)}");\n    PINNED.put("V020__provision_planner.sql", "${hex}");\n  }\n}\n`;
const L_CONTENT = (file: string) => `content of ${file}\n`;

const GOVERNANCE_OK = () => extractW8GovernanceState(BOUNDARY_BASE, CONTEXTS_BASE, EVIDENCE_COMMIT);
const L_INTEGRITY_OK = () => extractLIntegrity((_rev, file) => L_CONTENT(file), () => true, EVIDENCE_COMMIT);
const V020_PIN_OK = () => extractV020Pin(V020_SQL, IMMUTABILITY_PINNED(sha(V020_SQL)), EVIDENCE_COMMIT);

function kindOf(rel: string): EvidenceKind {
  if (rel === GOVERNANCE_STATE_PATH) return "governance";
  if (rel === L_INTEGRITY_PATH) return "l-integrity";
  if (rel === V020_PIN_PATH) return "migration-pin";
  if (rel === X_REPORT_PATH) return "x-report";
  if (rel.startsWith("w8x/")) return "parity-report";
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
  for (const fqcn of [...Object.keys(SPRING_CLASS_PRODUCERS), ...EXTRA_SPRING_CLASSES]) {
    writeFile(dir, springRel(fqcn), junitXml(fqcn));
    entries.push(entryFor(dir, springRel(fqcn)));
  }
  for (const [rel, state] of [[GOVERNANCE_STATE_PATH, GOVERNANCE_OK()], [L_INTEGRITY_PATH, L_INTEGRITY_OK()], [V020_PIN_PATH, V020_PIN_OK()]] as const) {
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
  writeFile(dir, "spring/spring-test.log", "[INFO] Reactor Summary:\n[INFO] platform-planner ... SUCCESS\n[INFO] BUILD SUCCESS\n");
  entries.push(entryFor(dir, "spring/spring-test.log", { command: SPRING_COMMAND_NAME, exitCode: 0 }));
  writeFile(dir, Q_CHECK_LOG_PATH, `${Q_CHECK_OK_LINE}\n`);
  entries.push(entryFor(dir, Q_CHECK_LOG_PATH, { command: Q_CHECK_COMMAND_NAME, exitCode: 0 }));
  entries.sort((a, b) => (a.path < b.path ? -1 : 1));
  const index: EvidenceIndex = {
    indexVersion: 1,
    evidenceCommit: EVIDENCE_COMMIT,
    porcelainAtStart: [" M docs/architecture/WAVE8_CLOSURE.md"],
    porcelainAtEnd: [" M docs/architecture/WAVE8_CLOSURE.md"],
    startedAt: "2026-11-20T00:00:00.000Z",
    finishedAt: "2026-11-20T01:00:00.000Z",
    commands: [
      { name: SPRING_COMMAND_NAME, producerSlice: "W8 (spring suite)", exitCode: 0, log: "spring/spring-test.log" },
      { name: Q_CHECK_COMMAND_NAME, producerSlice: "W8-Q", exitCode: 0, log: Q_CHECK_LOG_PATH },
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

function editX(dir: string, edit: (x: W8XReport) => void): void {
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

## M21. Wave 8 — Planner

Migrates after Learning event contracts stabilize (the current cron reconciles
Planner from Learning events).

\`\`\`mermaid
flowchart LR
    SEAL --> CUT["CUTOVER: Planner commands route to Spring; planner-api fenced"]
    CUT --> RET["planner-api → read-only adapter → retired"]
\`\`\`

| Aspect | Decision |
|---|---|
| Cron | the Planner slice of the nightly cron (\`processWorkItems\` day-close) moves to a Spring Planner worker + the dispatcher (M31) |
| Exit gate | Spring Planner authoritative; carryover parity; sealed-day history intact; cron slice moved; \`planner-api\` retired |

## M22. Wave 9 — Assessment

## M31. Cron / Background Job Transition

| Nightly day close (\`closeSingleDay\`, snapshot + seal) | \`planner-api\` + \`progress-api\` | Spring Planner worker | moves at Wave 8 (Planner) cutover |
| Planner reconciliation | \`planner-api\` | Spring Planner worker | Wave 8 |

## M32. Backfill Framework

## M33. Reconciliation Framework

| Planner | carryover accounting parity; sealed-day history intact; active plan state parity; deterministic program output parity |

## M34. Cutover Framework
`;

const CLOSURE_OK = `# Wave 8 closure

Wave 8 status: DEV_READY(8) — local, non-authoritative; it authorizes only what §M8.1 lists.

| Item | After Wave 8 | Evidence |
|---|---|---|
| Authoritative, commands routed | EXTERNAL | \`W8-EXT-CUTOVER\` |
| Cron slice moved | EXTERNAL | \`W8-EXT-CRON-MOVE\` |
| planner-api retired | EXTERNAL | \`W8-EXT-RETIRE\` |
| Sealed-day history intact | PASS (local); enforcement NEEDS_HUMAN | gate item sealed-history-intact |

planner stays LEGACY_AUTHORITY; no Planner authority moved and the cron slice has not moved.
W8-HUM-PROGRAM-CYCLE stays open until the domain owner decides the next cycle.
`;

const DEFERRED_OK = `# Deferred gates

## 4F. Current Wave-8 deferred external gates

- **\`W8-EXT-CUTOVER\`** (\`TARGET_AUTHORITY\` → \`LEGACY_RETIRED\`): commands routed to Spring at cutover.
- **\`W8-EXT-RETIRE\`**: read-only adapter → retired after stabilization.
- **\`W8-HUM-SEALED-DAY-POLICY\`**: whether Spring rejects post-seal edits after cutover (pending).

## 5. Policy Decision Register
`;

let tmp: string;
let evidenceDir: string;
let indexPath: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "w8g-"));
  evidenceDir = path.join(tmp, "w8-evidence");
  fs.mkdirSync(evidenceDir, { recursive: true });
  indexPath = path.join(evidenceDir, INDEX_FILE_NAME);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function gate(opts: { git?: GitPort; items?: readonly GateItemDefinition[]; roadmap?: string | null; closure?: string | null; deferred?: string | null } = {}): GateReport {
  return evaluatePlannerReadinessGate({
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
  return W8_GATE_ITEMS.map((def) => (def.id === id ? { ...def, disposition: "PASS" as const, requirements: def.requirements.length > 0 ? def.requirements : [{ kind: "x-report-complete" as const }] } : def));
}

function editLive(dir: string, opts: Parameters<typeof kReport>[0]): void {
  replaceEvidence(dir, PARITY_PATHS["live-clean"], kReport(opts));
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate items
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-G Planner readiness gate — items", () => {
  it("complete, current evidence → PASS; every item takes its disposition, carve-outs never PASS", () => {
    writeCompleteEvidence(evidenceDir);
    const report = gate({ closure: CLOSURE_OK, deferred: DEFERRED_OK });
    expect(report.identity).toEqual({ current: true, reasons: [] });
    expect(report.evidenceFindings).toEqual([]);
    expect(report.docs?.findings).toEqual([]);
    expect(report.failedItems).toEqual([]);
    expect(report.verdict).toBe("PASS");
    expect(report.evidenceCommit).toBe(EVIDENCE_COMMIT);
    expect(report.indexSha256).toBe(sha256Hex(fs.readFileSync(indexPath)));
    for (const def of W8_GATE_ITEMS) expect(item(report, def.id).status).toBe(def.disposition);
    expect(item(report, "parked-learners").reason).toMatch(/LAGGING = 0, NO_BASELINE = 1, ELIGIBILITY_NOT_ESTABLISHED = 0, INELIGIBLE = 1, INTEGRITY_VIOLATION = 0, BACKFILL_IN_PROGRESS = 0, NOT_BACKFILLED = 0/);
    expect(item(report, "carry-ledger-informational").reason).toMatch(/restDayResets = 1, legacyLedgerAnomalies = 1, postSealChanges = 1/);
  });

  it("emits the §5 table rows with their fixed dispositions and owners", () => {
    const disp = Object.fromEntries(W8_GATE_ITEMS.map((i) => [i.id, [i.disposition, i.owner ?? null]]));
    expect(disp["module-schema-role-split"]).toEqual(["PASS", null]);
    expect(disp["active-state-migrated"]).toEqual(["DONE_LOCAL", "W8-EXT-PROD-BACKFILL"]);
    expect(disp["carryover-parity"]).toEqual(["PASS", null]);
    expect(disp["sealed-history-intact"]).toEqual(["PASS", null]);
    expect(disp["sealed-day-enforcement"]).toEqual(["CARVED_OUT", "W8-HUM-SEALED-DAY-POLICY"]);
    expect(disp["deterministic-program-output"]).toEqual(["PASS", null]);
    expect(disp["shadow-from-planner-facts"]).toEqual(["PASS", null]);
    expect(disp["writer-fence-drill"]).toEqual(["PASS", null]);
    expect(disp["local-rollback"]).toEqual(["DONE_LOCAL", "W8-EXT-CUTOVER"]);
    expect(disp["authoritative-commands-routed"]).toEqual(["EXTERNAL", "W8-EXT-CUTOVER"]);
    expect(disp["cron-slice-moved"]).toEqual(["EXTERNAL", "W8-EXT-CRON-MOVE"]);
    expect(disp["planner-api-retired"]).toEqual(["EXTERNAL", "W8-EXT-RETIRE"]);
    expect(disp["preparation-concept-priority"]).toEqual(["CARVED_OUT", "W8-OWN-2"]);
    expect(disp["post-cutover-task-question-totals"]).toEqual(["CARVED_OUT", "W8-OWN-1"]);
    expect(disp["program-cycle"]).toEqual(["CARVED_OUT", "W8-HUM-PROGRAM-CYCLE"]);
    for (const id of ["deployed-shadow", "production-backfill", "ledger-census-production", "snapshot-volume", "writer-fence-production", "backup-restore", "service-identity", "hosted-ci"]) {
      expect(disp[id]![0]).toBe("EXTERNAL");
      expect(disp[id]![1]).toMatch(/^W8-EXT-/);
    }
    for (const def of W8_GATE_ITEMS) if (def.disposition !== "PASS") expect(NEVER_PASS_ITEM_IDS.has(def.id)).toBe(true);
  });

  it.each(["authoritative-commands-routed", "cron-slice-moved", "planner-api-retired", "program-cycle", "sealed-day-enforcement", "active-state-migrated", "local-rollback", "parked-learners"])(
    "a never-PASS item (%s) reported PASS → FAIL",
    (id) => {
      writeCompleteEvidence(evidenceDir);
      expectFail(gate({ items: withPass(id) }), /is never PASS/, id);
    },
  );

  it("an item owned by W8-OWN-* / W8-HUM-* / W8-EXT-* reported PASS under a new id → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const items = [...W8_GATE_ITEMS, { id: "sneaky", title: "x", roadmap: "x", disposition: "PASS" as const, owner: "W8-EXT-CUTOVER", requirements: [{ kind: "x-report-complete" as const }] }];
    expectFail(gate({ items }), /is never PASS/, "sneaky");
  });

  it("a required item dropped from the list → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    expectFail(gate({ items: W8_GATE_ITEMS.filter((i) => i.id !== "planner-legacy-authority") }), /required gate item planner-legacy-authority is missing/);
  });

  // --- §5 failure list: skipped / missing log -------------------------------------------------------------------------

  it("skipped > 0 in any report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const spec = specNamed("planner-fact-producer.live-pg");
    replaceEvidence(evidenceDir, vitestReportPath(spec.name), vitestJson(spec, {}, ["passed", "skipped"]));
    expectFail(gate(), /skipped = 1/);
  });

  it("a skipped Planner*IT case → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const fqcn = "dev.kpssos.platform.planner.PlannerSchemaIT";
    replaceEvidence(evidenceDir, springRel(fqcn), junitXml(fqcn, ["passed", "skipped"]));
    expectFail(gate(), /skipped = 1/, "v020-frozen");
  });

  it("a missing kind \"log\" entry for a command → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => e.path !== vitestLogPath("planner-baseline-route"));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /evidence command planner-baseline-route has no kind "log" entry/);
  });

  it("a SKIPPED line in the W8-X log → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const spec = specNamed("w8-planner-shadow-e2e");
    replaceEvidence(evidenceDir, vitestLogPath(spec.name), `${logText(spec)}${X_SKIPPED_MARKER}: Docker unavailable\n`);
    expectFail(gate(), /SKIPPED line/);
    expectFail(gate(), /contains "\[w8-planner-shadow-e2e\] SKIPPED"/, "shadow-from-planner-facts");
  });

  it("a W8-X log without reporter output → the SKIPPED scan proves nothing → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestLogPath("w8-planner-shadow-e2e"), "\n");
    expectFail(gate(), /never shows src\/test\/w8-planner-shadow-e2e\.test\.ts/, "x-compared-is-attributed");
  });

  it("a Maven reactor SKIPPED module in the Spring log → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, "spring/spring-test.log", "[INFO] platform-planner ...................... SKIPPED\n");
    expectFail(gate(), /SKIPPED line/);
  });

  it("an X report with a skipped part → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.skippedParts = ["relay-disabled control"];
    });
    expectFail(gate(), /skipped parts/, "shadow-from-planner-facts");
  });

  // --- K verdict / compared --------------------------------------------------------------------------------------------

  it("K's live run reads DRIFT → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l, i) => (i === 0 ? { ...l, checks: ["LEDGER"] } : l)) });
    expectFail(gate(), /K verdict is DRIFT, not CLEAN/, "x-compared-is-attributed");
    expectFail(gate(), /check LEDGER is DRIFT/, "carryover-parity");
    expectFail(gate(), /K verdict DRIFT on the live-clean run/);
  });

  it("a check K's output does not show as run (zero program-corpus cases) with a CLEAN verdict → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS(), programCases: 0 });
    expectFail(gate(), /check PROGRAM_OUTPUT is NOT_RUN/, "deterministic-program-output");
  });

  it("a compared learner without its ledger / replay detail (the check did not run for it) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l, i) => (i === 0 ? { ...l, withoutDetails: ["ledger", "replay"] } : l)) });
    expectFail(gate(), /check LEDGER is NOT_RUN/, "carryover-parity");
    expectFail(gate(), /check DECISION_REPLAY is NOT_RUN/, "decision-replay");
  });

  it("a K report without its driftByCheck map → FAIL (contract)", () => {
    writeCompleteEvidence(evidenceDir);
    const json = JSON.parse(kReport({ learners: LIVE_LEARNERS() })) as Record<string, unknown>;
    delete json.driftByCheck;
    replaceEvidence(evidenceDir, PARITY_PATHS["live-clean"], JSON.stringify(json));
    expectFail(gate(), /driftByCheck is missing/);
  });

  it("a K header that contradicts its own learner rows → FAIL (hand-edited / truncated artifact)", () => {
    const cases: Array<[Record<string, unknown>, RegExp]> = [
      [{ legacyLearners: 6 }, /lists 5 learner row\(s\) but legacyLearners = 6 \(truncated or padded artifact\)/],
      [{ notCompared: 3 }, /notComparedByReason sums to 2, but notCompared = 3/],
      [{ verdict: "CLEAN", driftedLearners: 0 }, /driftedLearners = 0 but 1 learner row\(s\) are DRIFT/],
      [{ compared: 2 }, /compared = 2 but 3 learner row\(s\) are CLEAN or DRIFT/],
    ];
    for (const [header, pattern] of cases) {
      writeCompleteEvidence(evidenceDir);
      const learners = header.verdict === "CLEAN" ? LIVE_LEARNERS().map((l, i) => (i === 0 ? { ...l, checks: ["ACTIVE_STATE"] } : l)) : LIVE_LEARNERS();
      replaceEvidence(evidenceDir, PARITY_PATHS["live-clean"], kReport({ learners, header }));
      expectFail(gate(), pattern, "x-compared-is-attributed");
    }
  });

  it("a CLEAN verdict over a DRIFT row or a global finding → FAIL (K's verdict rule recomputed)", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS(), globalFindings: [{ check: "PROGRAM_OUTPUT", code: "CORPUS_MISMATCH", ref: "case-1" }], verdict: "CLEAN" });
    expectFail(gate(), /verdict CLEAN contradicts its learner rows and global findings \(K's rule gives DRIFT\)/, "x-compared-is-attributed");
  });

  it("a NOT_BACKFILLED / BACKFILL_IN_PROGRESS learner (K's other reasons) parses and fails the live run's parked set", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l) => (l.userId === NO_BASELINE[0] ? { ...l, notComparedReason: "NOT_BACKFILLED" } : l)) });
    expectFail(gate(), /notCompared\.NOT_BACKFILLED = 1, expected 0/, "x-compared-is-attributed");
    expectFail(gate(), /learners NOT_COMPARED with NO_BASELINE differ/, "x-compared-is-attributed");
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l) => (l.userId === INELIGIBLE[0] ? { ...l, notComparedReason: "BACKFILL_IN_PROGRESS" } : l)) });
    expectFail(gate(), /notCompared\.BACKFILL_IN_PROGRESS = 1, expected 0/, "x-compared-is-attributed");
  });

  it("a NO_COMPARABLE_LEARNERS report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().filter((l) => l.status === "NOT_COMPARED") });
    expectFail(gate(), /NO_COMPARABLE_LEARNERS/);
  });

  it("a CLEAN report with compared = 0 → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().filter((l) => l.status === "NOT_COMPARED"), verdict: "CLEAN" });
    // K never writes this (its verdict rule gives NO_COMPARABLE_LEARNERS); the gate recomputes the rule and refuses it.
    expectFail(gate(), /verdict CLEAN contradicts its learner rows and global findings \(K's rule gives NO_COMPARABLE_LEARNERS\)/);
    expectFail(gate(), /K's rule gives NO_COMPARABLE_LEARNERS/, "x-compared-is-attributed");
  });

  it("X's compared count one below its attributed count → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().slice(1) });
    expectFail(gate(), /compared = 2, but W8-X attributed 3/, "x-compared-is-attributed");
  });

  it("compared ids differing from the attributed ids (same count) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: [...LIVE_LEARNERS().slice(1), { userId: uuid(99) }] });
    expectFail(gate(), /compared learner ids differ from W8-X's attributed/, "x-compared-is-attributed");
  });

  it("an attributed learner parked as NOT_COMPARED → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l, i) => (i === 0 ? { ...l, status: "NOT_COMPARED" as const, notComparedReason: "ELIGIBILITY_NOT_ESTABLISHED" } : l)) });
    expectFail(gate(), /notCompared\.ELIGIBILITY_NOT_ESTABLISHED = 1, expected 0/, "x-compared-is-attributed");
  });

  it("a NoBaseline learner parked for the wrong reason → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l) => (l.userId === NO_BASELINE[0] ? { ...l, notComparedReason: "INTEGRITY_VIOLATION" } : l)) });
    expectFail(gate(), /learners NOT_COMPARED with NO_BASELINE differ/, "x-compared-is-attributed");
  });

  it("a LAGGING learner (relays not drained) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS().map((l, i) => (i === 0 ? { ...l, status: "NOT_COMPARED" as const, notComparedReason: "LAGGING" } : l)) });
    expectFail(gate(), /lagging = 1/, "x-compared-is-attributed");
    expectFail(gate(), /notCompared\.LAGGING = 1, expected 0 \(relays not drained\)/, "x-compared-is-attributed");
    expectFail(gate(), /K verdict is NOT_COMPARED, not CLEAN/, "x-compared-is-attributed");
  });

  it("the corrupted-mirror bite reads CLEAN → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["corrupted-mirror"], kReport({ learners: [{ userId: ATTRIBUTED[0]! }] }));
    expectFail(gate(), /corrupted-mirror bite reads CLEAN, expected DRIFT/, "reconciliation-parity-cli");
    expectFail(gate(), /no learner reads DRIFT with an ACTIVE_STATE finding/, "active-state-migrated");
  });

  it("an indexed K report that no parityRuns role cites → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    writeFile(evidenceDir, "w8x/k-earlier-attempt.json", kReport({ learners: LIVE_LEARNERS() }));
    const index = readIndex(evidenceDir);
    index.entries.push(entryFor(evidenceDir, "w8x/k-earlier-attempt.json"));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /an indexed K report that no W8-X parityRuns role cites/);
  });

  it("two parityRuns roles citing one K report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.parityRuns["corrupted-mirror"] = PARITY_PATHS["live-clean"];
    });
    expectFail(gate(), /cites one K report for more than one role/);
  });

  // --- W8-X report ------------------------------------------------------------------------------------------------------

  it("an X report with fewer learners than the brief seeds → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.learners.ineligible = [];
    });
    expectFail(gate(), /learners\.ineligible has 0 learner\(s\), at least 1 required/);
  });

  it("an X backfill whose rejections differ from the parked sets → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.backfill.rejected.ELIGIBILITY_NOT_ESTABLISHED = 1;
    });
    expectFail(gate(), /backfill\.rejected\.ELIGIBILITY_NOT_ESTABLISHED = 1, expected 0/, "active-state-migrated");
  });

  it("read-api learner-home differing from the control run without the relay → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.learnerHome.withRelay[ATTRIBUTED[1]!] = sha("changed");
    });
    expectFail(gate(), /learner .* differs between the platform-relay run and the control run/, "learner-home-non-interference");
  });

  it("a learner-home digest missing for a seeded learner → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      delete x.learnerHome.controlWithoutRelay[INELIGIBLE[0]!];
    });
    expectFail(gate(), /no sha256 for learner/, "learner-home-non-interference");
  });

  it("relay disabled but platform deliveries written → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.relayDisabled.platformDeliveries = 3;
    });
    expectFail(gate(), /platformDeliveries = 3, expected 0/, "local-rollback");
  });

  it("relay disabled changes a legacy output → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.relayDisabled.legacyOutputs.withoutRelay[ATTRIBUTED[0]!] = sha("other");
    });
    expectFail(gate(), /differs between the relay-enabled run and the relay-disabled run/, "local-rollback");
  });

  it("no post-seal edit seeded → the sealed-history item FAILs (vacuous)", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.classified.postSealChanges = 0;
    });
    expectFail(gate(), /postSealChanges = 0, at least 1 required/, "sealed-history-intact");
  });

  it("REST_DAY links differing between the ledgers → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.classified.restDayLinks.spring = 1;
    });
    expectFail(gate(), /REST_DAY links differ between the ledgers/, "carryover-parity");
  });

  it("an import anomaly K did not classify (informational 0) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editLive(evidenceDir, { learners: LIVE_LEARNERS(), informational: { restDayResets: 0, legacyLedgerAnomalies: 0, postSealChanges: 1 } });
    expectFail(gate(), /informational\.legacyLedgerAnomalies = 0 although W8-X seeded an import anomaly/, "carryover-parity");
  });

  // --- governance, W3-F, L, V020, Q -----------------------------------------------------------------------------------

  it("the W3-F fence red → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const spec = specNamed("selected-preparation-contract");
    replaceEvidence(evidenceDir, vitestReportPath(spec.name), vitestJson(spec, {}, ["passed", "failed"]));
    expectFail(gate(), /failures = 1/, "w3f-fence-green");
  });

  it.each([
    ["planner not LEGACY_AUTHORITY", BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "planner-api"', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "planner-api"'), CONTEXTS_BASE, /planner migrationState is "TARGET_AUTHORITY"/],
    ["any TARGET_AUTHORITY context", BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "progress-api"', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "progress-api"'), CONTEXTS_BASE, /learning is TARGET_AUTHORITY/],
    ["planner targetProvisioned true", BOUNDARY_BASE, CONTEXTS_BASE.replace('planner: { key: "planner", targetProvisioned: false }', 'planner: { key: "planner", targetProvisioned: true }'), /planner\.targetProvisioned is true/],
    ["a non-literal migrationState", BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "progress-api"', 'migrationState: STATE,\n    currentAuthority: "progress-api"'), CONTEXTS_BASE, /not a literal/],
  ])("%s → FAIL", (_label, boundary, contexts, pattern) => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, GOVERNANCE_STATE_PATH, JSON.stringify(extractW8GovernanceState(boundary, contexts, EVIDENCE_COMMIT)));
    expectFail(gate(), pattern, "planner-legacy-authority");
  });

  it("L's files changed since L's commit → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const changed = extractLIntegrity((rev, file) => (rev === EVIDENCE_COMMIT && file === W8L_FILES[2] ? "regenerated golden\n" : L_CONTENT(file)), () => true, EVIDENCE_COMMIT);
    expect(changed.problems.join("\n")).toMatch(/changed after W8-L's commit/);
    replaceEvidence(evidenceDir, L_INTEGRITY_PATH, JSON.stringify(changed));
    expectFail(gate(), /L's file services\/planner-api\/src\/__tests__\/fixtures\/w8-planner-legacy-golden\.json changed since W8-L's commit/, "w8l-golden-unchanged");
  });

  it("W8-L's commit not an ancestor of evidenceCommit → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, L_INTEGRITY_PATH, JSON.stringify(extractLIntegrity((_r, file) => L_CONTENT(file), () => false, EVIDENCE_COMMIT)));
    expectFail(gate(), /not an ancestor of evidenceCommit/, "w8l-golden-unchanged");
  });

  it("an L snapshot taken at another commit → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, L_INTEGRITY_PATH, JSON.stringify(extractLIntegrity((_r, file) => L_CONTENT(file), () => true, HEAD_COMMIT)));
    expectFail(gate(), /not at evidenceCommit/, "w8l-golden-unchanged");
  });

  it("V020 not pinned at evidenceCommit → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, V020_PIN_PATH, JSON.stringify(extractV020Pin(V020_SQL, "class MigrationHistoryImmutabilityTest {}\n", EVIDENCE_COMMIT)));
    expectFail(gate(), /no V020 pin row/, "v020-frozen");
  });

  it("a V020 pin that is not V020's sha256 → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, V020_PIN_PATH, JSON.stringify(extractV020Pin("CREATE SCHEMA planner; -- edited\n", IMMUTABILITY_PINNED(sha(V020_SQL)), EVIDENCE_COMMIT)));
    expectFail(gate(), /V020 is not pinned to its LF-normalised sha256/, "v020-frozen");
  });

  it("a failing W8-Q --check → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, Q_CHECK_LOG_PATH, "planner-differential-corpus is stale: regenerate x\n");
    expectFail(gate(), /never shows "planner-differential-corpus is up to date"/, "java-legacy-ports");
  });

  it("missing (unindexed) evidence → the citing item FAILs", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => e.path !== vitestReportPath("w8-planner-fence"));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /not in evidence-index\.json/, "writer-fence-drill");
  });

  it("too few Planner*IT reports → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => !/TEST-dev\.kpssos\.platform\.planner\.(shadow\.PlannerShadowConsumerIT|persistence\.PlannerStoresIT)\.xml$/.test(e.path));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /Planner\*IT: 6 report\(s\) indexed, at least 7 required/, "spring-planner-suite");
  });

  it("no shadow-package report (F) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => !e.path.includes("planner.shadow."));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /dev\.kpssos\.platform\.planner\.shadow\.\*: 0 report\(s\) indexed/, "shadow-from-planner-facts");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence identity
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-G Planner readiness gate — K artifact contract", () => {
  // Review fix (W8-G finding 1): the gate reads K's artifact as K writes it. This tripwire fails when K's
  // PlannerParityReport changes its report id, its enums or its header keys without the gate following.
  it("the K contract the gate parses equals K's PlannerParityReport.java (report id, checks, reasons, header keys)", () => {
    const src = fs.readFileSync(path.join(REPO, "services/spring-platform/platform-planner/src/main/java/dev/kpssos/platform/planner/parity/PlannerParityReport.java"), "utf8");
    const enumValues = (name: string): string[] => {
      const m = new RegExp(`enum ${name} \\{([^}]*)\\}`).exec(src);
      expect(m, `enum ${name}`).not.toBeNull();
      return m![1]!.split(",").map((v) => v.trim()).filter(Boolean);
    };
    expect(src).toContain(`m.put("report", "${PARITY_REPORT_ID}");`);
    expect(enumValues("Check")).toEqual([...K_FINDING_CHECKS]);
    expect(enumValues("NotComparedReason")).toEqual([...NOT_COMPARED_REASONS]);
    expect(enumValues("Verdict")).toEqual(["CLEAN", "DRIFT", "NOT_COMPARED", "NO_COMPARABLE_LEARNERS"]);
    const header = /private Map<String, Object> header\(\) \{([\s\S]*?)\n {2}\}/.exec(src)![1]!;
    const keys = [...header.matchAll(/m\.put\("([A-Za-z]+)"/g)].map((k) => k[1]);
    expect(keys).toEqual(["report", "verdict", "consumer", "runKey", "asOf", "legacyLearners", "compared", "notCompared", "notComparedByReason", "driftedLearners", "driftByCheck", "globalFindings", "program", "informational"]);
    for (const field of ["restDayResets", "legacyLedgerAnomalies", "postSealChanges"]) expect(src).toContain(`m.put("${field}", `);
    expect(src).toContain('m.put("learners", rows);');
  });
});

describe("W8-G Planner readiness gate — evidence identity (stale)", () => {
  const plannerNotesEdit = BOUNDARY_BASE.replace("but target Spring Planner authority has not moved.", "DEV_READY(8) is a local qualification only; no authority moved.");
  const plannerAuthorityEdit = BOUNDARY_BASE.replace('currentAuthority: "planner-api"', 'currentAuthority: "planner-api (DEV_READY(8) local shadow)"');
  const otherNotesEdit = BOUNDARY_BASE.replace("DEV_READY(7) is local; target Spring Learning authority has not moved.", "Edited.");
  const plannerStateEdit = BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "planner-api"', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "planner-api"');
  const plannerLabelEdit = BOUNDARY_BASE.replace('label: "Planner"', 'label: "Planner (Wave 8)"');
  const closureItEdit = ARCH_BASE.replace("const waves = [2, 3];\n      expect(waves).toEqual([2, 3]);", "const waves = [2, 3, 8];\n      expect(waves).toEqual([2, 3, 8]);");
  const siblingItEdit = ARCH_BASE.replace("expect(targetAuthorityContexts).toEqual([]);", "expect(targetAuthorityContexts.length).toBeGreaterThanOrEqual(0);");
  const nonMatchingRetitle = ARCH_BASE.replace(CLOSURE_TITLE, "documents Wave 8 governance");
  const matchingRetitle = ARCH_BASE.replace(CLOSURE_TITLE, "keeps the Wave 2 / Wave 3 / Wave 8 governance notes truthful: W8-OWN-1");
  const contextsCommentEdit = CONTEXTS_BASE.replace("// planner moves in Wave 8", "// Wave 8 / W8-O: DEV_READY(8) flips nothing");
  const contextsCodeEdit = CONTEXTS_BASE.replace('planner: { key: "planner", targetProvisioned: false }', 'planner: { key: "planner", targetProvisioned: true }');

  it("a doc-only diff after evidenceCommit stays current", () => {
    writeCompleteEvidence(evidenceDir);
    const report = gate({ git: gitWith({ "docs/architecture/WAVE8_CLOSURE.md": "# Wave 8 closed\n", "docs/architecture/NEW.md": "x\n" }, { "README.md": "edited\n" }) });
    expect(report.identity.current).toBe(true);
    expect(report.verdict).toBe("PASS");
  });

  it.each([
    ["a planner notes edit", { [BOUNDARY_SCRIPT_PATH]: plannerNotesEdit }],
    ["a planner currentAuthority edit", { [BOUNDARY_SCRIPT_PATH]: plannerAuthorityEdit }],
    ["an edit inside the closure-coupling it", { [ARCHITECTURE_TEST_PATH]: closureItEdit }],
    ["a closure-coupling retitle that still matches the locator", { [ARCHITECTURE_TEST_PATH]: matchingRetitle }],
    ["a contexts.ts comment edit", { [CONTEXTS_PATH]: contextsCommentEdit }],
  ])("%s stays current", (_label, edits) => {
    writeCompleteEvidence(evidenceDir);
    const committed = gate({ git: gitWith(edits) });
    expect(committed.identity).toEqual({ current: true, reasons: [] });
    expect(committed.verdict).toBe("PASS");
    expect(gate({ git: gitWith({}, edits) }).identity.current).toBe(true);
  });

  it.each([
    ["an edit of another entry's notes", { [BOUNDARY_SCRIPT_PATH]: otherNotesEdit }, /changed outside the W8-O-owned rows/],
    ["an edit of the planner migrationState", { [BOUNDARY_SCRIPT_PATH]: plannerStateEdit }, /changed outside the W8-O-owned rows/],
    ["an edit of another planner field", { [BOUNDARY_SCRIPT_PATH]: plannerLabelEdit }, /changed outside the W8-O-owned rows/],
    ["a sibling-it edit", { [ARCHITECTURE_TEST_PATH]: siblingItEdit }, /changed outside the W8-O-owned rows/],
    ["a non-matching retitle", { [ARCHITECTURE_TEST_PATH]: nonMatchingRetitle }, /expected exactly one closure-coupling/],
    ["a contexts.ts code edit", { [CONTEXTS_PATH]: contextsCodeEdit }, /changed outside the W8-O-owned rows/],
    ["a code file", { "services/planner-api/src/app.ts": "export const app = 2;\n" }, /outside docs\/\*\*, \*\.md and the W8-O registry rows/],
  ])("%s is stale → FAIL", (_label, edits, pattern) => {
    writeCompleteEvidence(evidenceDir);
    for (const git of [gitWith(edits), gitWith({}, edits)]) {
      const report = gate({ git });
      expect(report.identity.current).toBe(false);
      expect(report.verdict).toBe("FAIL");
      expect(report.identity.reasons.join("\n")).toMatch(pattern);
      expect(item(report, "shadow-from-planner-facts").status).toBe("FAIL");
    }
  });

  it("a second matching closure-coupling it is stale", () => {
    writeCompleteEvidence(evidenceDir);
    const twice = ARCH_BASE.replace("  });\n});", `    it("keeps the Wave 8 governance notes truthful", () => {});\n  });\n});`);
    expect(gate({ git: gitWith({ [ARCHITECTURE_TEST_PATH]: twice }) }).identity.reasons.join("\n")).toMatch(/found 2/);
  });

  it("a dirty porcelainAtStart outside docs/** → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.porcelainAtStart = [" M services/planner-api/src/app.ts"];
    writeIndex(evidenceDir, index);
    expectFail(gate(), /porcelainAtStart lists changes outside docs/);
  });

  it("a sha256 mismatch → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    writeFile(evidenceDir, X_REPORT_PATH, JSON.stringify(xReport()) + " ");
    expectFail(gate(), /sha256 mismatch: w8x\/x-report\.json/);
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

  it("the masks apply to the real registry files in the working tree (planner entry present exactly once)", () => {
    for (const [file, mask] of [[BOUNDARY_SCRIPT_PATH, maskBoundaryScript], [ARCHITECTURE_TEST_PATH, maskArchitectureBoundariesTest], [CONTEXTS_PATH, maskContexts]] as const) {
      const result = mask(fs.readFileSync(path.join(REPO, file), "utf8"));
      expect(result.ok, `${file}: ${"reason" in result ? result.reason : ""}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Docs wording check
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-G Planner readiness gate — authority / cron / retirement / W8-HUM wording check", () => {
  it("the fixture docs pass in final mode; the real roadmap and deferred-gates ledger have no forbidden line", () => {
    expect(checkDocs(ROADMAP_OK, CLOSURE_OK, DEFERRED_OK, "final").findings).toEqual([]);
    const realRoadmap = fs.readFileSync(path.join(REPO, "docs/architecture/MIGRATION_ROADMAP.md"), "utf8");
    const realDeferred = fs.readFileSync(path.join(REPO, "docs/architecture/DEFERRED_EXTERNAL_GATES.md"), "utf8");
    expect(checkDocs(realRoadmap, null, realDeferred, "full").findings).toEqual([]);
  });

  it.each([
    ["a closure line claiming Planner authority", "Spring Planner is now authoritative for program days and tasks.\n", /claims Planner authority/],
    ["a closure line claiming TARGET_AUTHORITY", "planner moved to TARGET_AUTHORITY in Wave 8.\n", /claims Planner authority/],
    ["a closure line claiming commands routed", "All Planner commands are routed to Spring.\n", /claims Planner authority/],
    ["a closure line claiming the cron moved", "The nightly cron day-close slice moved to the Spring Planner worker.\n", /claims the Planner cron slice moved/],
    ["a closure line claiming retirement", "planner-api was retired on 2026-11-20.\n", /claims planner-api retired/],
    ["a closure table row claiming retirement", "| planner-api | LEGACY_RETIRED | done |\n", /claims planner-api retired/],
    ["a W8-HUM item marked decided", "W8-HUM-PROGRAM-CYCLE: decided by the domain owner (2026-11-20).\n", /marks a W8-HUM-\* item decided/],
    ["a W8-HUM item marked done", "| Sealed-day policy | W8-HUM-SEALED-DAY-POLICY done |\n", /marks a W8-HUM-\* item decided/],
    ["a sealed-day policy marked approved", "The sealed-day policy is approved: Spring rejects post-seal edits.\n", /marks a W8-HUM-\* item decided/],
  ])("%s → FAIL (default run and --docs-only)", (_label, line, pattern) => {
    const closure = `${CLOSURE_OK}${line}`;
    expect(checkDocs(ROADMAP_OK, closure, DEFERRED_OK, "full").findings.join("\n")).toMatch(pattern);
    expect(checkDocs(ROADMAP_OK, closure, DEFERRED_OK, "final").findings.join("\n")).toMatch(pattern);
    writeCompleteEvidence(evidenceDir);
    const report = gate({ closure });
    expect(report.verdict).toBe("FAIL");
    expect(report.docs?.findings.join("\n")).toMatch(pattern);
  });

  it.each([
    ["a §M21 authority claim", ROADMAP_OK.replace("Migrates after Learning event contracts stabilize", "Spring Planner is authoritative since Wave 8. Migrates after Learning event contracts stabilize"), /§M21 line .*Planner authority/],
    ["a §M31 cron claim", ROADMAP_OK.replace("| Planner reconciliation | `planner-api` | Spring Planner worker | Wave 8 |", "| Planner reconciliation | `planner-api` | Spring Planner worker | the day close cron slice moved in Wave 8 |"), /§M31 line .*cron slice moved/],
  ])("%s → FAIL", (_label, roadmap, pattern) => {
    expect(checkDocs(roadmap, null, null, "full").findings.join("\n")).toMatch(pattern);
  });

  it("a §4F line claiming retirement → FAIL", () => {
    const deferred = DEFERRED_OK.replace("(pending).", "(pending).\n- planner-api is retired and its database dropped.");
    expect(checkDocs(ROADMAP_OK, null, deferred, "full").findings.join("\n")).toMatch(/DEFERRED_EXTERNAL_GATES\.md §4F line .*planner-api retired/);
  });

  it("final (--docs-only) mode requires WAVE8_CLOSURE.md with the DEV_READY(8) non-authoritative statement and §4F", () => {
    expect(checkDocs(ROADMAP_OK, null, DEFERRED_OK, "final").findings.join("\n")).toMatch(/WAVE8_CLOSURE\.md is missing/);
    expect(checkDocs(ROADMAP_OK, "# Wave 8\nDEV_READY(8)\n", DEFERRED_OK, "final").findings.join("\n")).toMatch(/non-authoritative/);
    expect(checkDocs(ROADMAP_OK, CLOSURE_OK, "# Deferred\n", "final").findings.join("\n")).toMatch(/no "## 4F" section/);
    expect(checkDocs(ROADMAP_OK, null, null, "full").findings).toEqual([]);
  });

  it("negated, conditional, deferral and plan wording is not a claim", () => {
    const notClaims: Array<[string, RegExp]> = [
      ["planner stays LEGACY_AUTHORITY; Spring Planner is not authoritative", AUTHORITY_CLAIM],
      ["DEV_READY(8) is local and non-authoritative", AUTHORITY_CLAIM],
      ["Spring Planner becomes authoritative only at W8-EXT-CUTOVER", AUTHORITY_CLAIM],
      ["Planner commands will be routed to Spring at cutover", AUTHORITY_CLAIM],
      ["| Authoritative, commands routed | EXTERNAL | `W8-EXT-CUTOVER` |", AUTHORITY_CLAIM],
      ["| Exit gate | Spring Planner authoritative; cron slice moved; `planner-api` retired |", AUTHORITY_CLAIM],
      ["- **`W8-EXT-CUTOVER`** (`TARGET_AUTHORITY` → `LEGACY_RETIRED`): commands routed to Spring at cutover", AUTHORITY_CLAIM],
      ["planner-api stays authoritative until W8-EXT-CUTOVER", AUTHORITY_CLAIM],
      ["| `requirement` | Spring Planner authoritative, commands routed to Spring, planner-api fenced. |", AUTHORITY_CLAIM],
      ["the cron slice has not moved; W8-EXT-CRON-MOVE", CRON_CLAIM],
      ["the day-close cron is moved to Spring after W8-EXT-CRON-MOVE", CRON_CLAIM],
      ["| Cron slice moved | EXTERNAL | `W8-EXT-CRON-MOVE` |", CRON_CLAIM],
      ["- **`W8-EXT-RETIRE`**: read-only adapter → retired after stabilization", RETIRE_CLAIM],
      ["planner-api is never retired in Wave 8", RETIRE_CLAIM],
      ["planner-api must be retired by W8-EXT-RETIRE", RETIRE_CLAIM],
    ];
    for (const [line, words] of notClaims) expect({ line, claim: lineClaims(line, words, "", words === AUTHORITY_CLAIM) }).toEqual({ line, claim: false });
    expect(lineClaims("Spring Planner is authoritative", AUTHORITY_CLAIM)).toBe(true);
    expect(lineClaims("the cron slice moved to Spring", CRON_CLAIM)).toBe(true);
    expect(lineClaims("planner-api retired", RETIRE_CLAIM)).toBe(true);
    // a wrapped requirement sentence: the condition sits on the next line
    expect(lineClaims("the Planner slice of the nightly cron moved", CRON_CLAIM, "  to the Spring day-close worker.")).toBe(true);
    expect(lineClaims("the Planner slice of the nightly cron is moved", CRON_CLAIM, "  at the cutover (W8-EXT-CRON-MOVE).")).toBe(false);
    expect(lineClaims("the Planner slice of the nightly cron moved", CRON_CLAIM, "  after W8-EXT-CRON-MOVE.")).toBe(false);
  });

  // Review fix (W8-G findings 2, 4, 5): "target", "plan", "remains", and an "after" / "once" whose object is not the
  // cutover or an external gate no longer exempt a claim; ledger-form lines (W8-EXT-* / W8-HUM-* first) are read like
  // any other line; the authority rule needs no "planner" on the line (the §5 closure row names none).
  it.each([
    "Target Spring Planner is now authoritative.",
    "The target Planner is authoritative since Wave 8.",
    "The target Spring Planner is now authoritative.",
    "Spring Planner remains authoritative for all writes.",
    "Spring Planner is authoritative after Wave 8.",
    "Spring Planner is authoritative after Wave 8 closed.",
    "Spring Planner is authoritative since W8-EXT-CUTOVER.",
    "The Planner cron slice moved to Spring after W8-O.",
    "W8-EXT-CRON-MOVE is done and the cron moved to Spring.",
    "planner-api was retired once Wave 8 closed.",
    "| Authoritative, commands routed | PASS (local) | gate item x |",
    "| Authoritative, commands routed | DONE | W8-EXT-CUTOVER |",
    "| Target Spring Planner authoritative | PASS |",
    "| planner-api retired | DONE | EXTERNAL |",
    "| Cron slice moved | PASS (local) | N |",
    "- **`W8-EXT-CRON-MOVE`**: done — the Planner day-close cron moved to the Spring worker.",
    "- `W8-EXT-CRON-MOVE`: the Planner day-close cron moved to the Spring worker.",
    "- **`W8-HUM-PROGRAM-CYCLE`**: the plan after 2026-10-04 was decided by the domain owner on 2026-11-20.",
  ])("a realistic claim is caught in the closure and in §4F: %s", (line) => {
    expect(checkDocs(ROADMAP_OK, `${CLOSURE_OK}${line}\n`, DEFERRED_OK, "final").findings.length).toBeGreaterThan(0);
    const deferred = DEFERRED_OK.replace("(pending).", `(pending).\n${line}`);
    expect(checkDocs(ROADMAP_OK, null, deferred, "full").findings.join("\n")).toMatch(/DEFERRED_EXTERNAL_GATES\.md §4F line /);
  });

  it("the §5 rows that are never done must read their disposition (EXTERNAL / CARVED_OUT)", () => {
    const row = (line: string) => checkDocs(ROADMAP_OK, `${CLOSURE_OK}${line}\n`, DEFERRED_OK, "final").findings.join("\n");
    expect(row("| Authoritative, commands routed | DONE_LOCAL | gate item x |")).toMatch(/the §5 row "Authoritative, commands routed" must read EXTERNAL/);
    expect(row("| `planner-api` retired | EXTERNAL | PASS |")).toMatch(/the §5 row "planner-api retired" must read EXTERNAL/);
    expect(row("| `PreparationConceptPriority` | PASS | W8-OWN-2 |")).toMatch(/the §5 row "PreparationConceptPriority" must read CARVED_OUT/);
    expect(row("| `PreparationConceptPriority` | CARVED_OUT | `W8-OWN-2` |")).toBe("");
  });

  it("mermaid / fenced diagrams state plans, not facts", () => {
    const roadmap = ROADMAP_OK.replace('CUT --> RET["planner-api → read-only adapter → retired"]', 'CUT --> RET["planner-api retired; Spring Planner authoritative"]');
    expect(checkDocs(roadmap, null, null, "full").findings).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Snapshots (W8-L integrity, V020 pin)
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-G snapshots", () => {
  it("W8-L integrity: unchanged files at an ancestor commit are clean; a missing file is a problem", () => {
    expect(L_INTEGRITY_OK().problems).toEqual([]);
    expect(L_INTEGRITY_OK().files.map((f) => f.path)).toEqual([...W8L_FILES]);
    const missing = extractLIntegrity((rev, file) => (rev === W8L_COMMIT && file === W8L_FILES[0] ? null : L_CONTENT(file)), () => true, EVIDENCE_COMMIT);
    expect(missing.problems.join("\n")).toMatch(/does not exist at W8-L's commit/);
  });

  it("W8-L integrity holds for the real repository at HEAD (L's files are unchanged since W8-L's commit)", () => {
    const head = gitShowFile(REPO, "HEAD", W8L_FILES[0]) === null ? null : "HEAD";
    expect(head).toBe("HEAD");
    const state = extractLIntegrity((rev, file) => gitShowFile(REPO, rev, file), (a, d) => gitIsAncestorCommit(REPO, a, d), "HEAD");
    expect(state.problems).toEqual([]);
  });

  it("V020 pin: LF-normalised sha256 (CRLF and LF agree); missing, duplicate and mismatched rows are problems", () => {
    expect(V020_PIN_OK()).toMatchObject({ pinned: true, problems: [] });
    expect(extractV020Pin(V020_SQL.replace(/\n/g, "\r\n"), IMMUTABILITY_PINNED(sha(V020_SQL)), EVIDENCE_COMMIT).pinned).toBe(true);
    expect(lfNormalise("a\r\nb\rc\n")).toBe("a\nb\nc\n");
    expect(extractV020Pin(V020_SQL, "class T {}\n", EVIDENCE_COMMIT).problems.join("\n")).toMatch(/no V020 pin row/);
    expect(extractV020Pin(V020_SQL, IMMUTABILITY_PINNED(sha(V020_SQL)) + IMMUTABILITY_PINNED(sha(V020_SQL)), EVIDENCE_COMMIT).problems.join("\n")).toMatch(/2 V020 pin rows/);
    expect(extractV020Pin(V020_SQL, IMMUTABILITY_PINNED("a".repeat(64)), EVIDENCE_COMMIT).problems.join("\n")).toMatch(/is not the LF-normalised sha256/);
    expect(extractV020Pin(null, IMMUTABILITY_PINNED("a".repeat(64)), EVIDENCE_COMMIT).problems.join("\n")).toMatch(/does not exist/);
  });

  it("the working tree never holds a V020 pin that is present but wrong (the pin itself lands in the Wave 8 tail)", () => {
    const sql = fs.readFileSync(path.join(REPO, V020_PATH), "utf8");
    const javaTest = fs.readFileSync(path.join(REPO, IMMUTABILITY_TEST_PATH), "utf8");
    const state = extractV020Pin(sql, javaTest, "working tree");
    expect(state.pinnedSha256 === null || state.pinned).toBe(true);
    expect(state.migrationSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// collect-evidence
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-G collect-evidence", () => {
  const URL = "postgresql://postgres:secret@127.0.0.1:54371/postgres";

  it("the parent pom holds the 10 Wave 8 modules in order; the run collects the pom's list (a later wave's module too)", () => {
    expect(SPRING_MODULES).toHaveLength(10);
    const pom = fs.readFileSync(path.join(REPO, "services/spring-platform/pom.xml"), "utf8");
    const modules = resolveSpringModules(pom);
    expect(modules.filter((m) => (SPRING_MODULES as readonly string[]).includes(m))).toEqual([...SPRING_MODULES]);
    const pomOf = (list: string[]) => `<modules>${list.map((m) => `<module>${m}</module>`).join("\n")}</modules>`;
    expect(resolveSpringModules(pomOf([...SPRING_MODULES.slice(0, 9), "platform-assessment", "platform-app"]))).toContain("platform-assessment");
    expect(() => resolveSpringModules(pomOf(SPRING_MODULES.filter((m) => m !== "platform-planner")))).toThrow(/lacks the Wave 8 module\(s\) platform-planner/);
    expect(() => resolveSpringModules(pomOf([...SPRING_MODULES].reverse()))).toThrow(/out of order/);
    expect(() => resolveSpringModules(null)).toThrow(/is missing/);
  });

  it("sets the lane variables only on the live-PG commands, W8_X_EVIDENCE_DIR only on W8-X, and strips every other W8_* variable", () => {
    const plan = buildEvidencePlan({ evidenceDir: path.join(tmp, "ev"), livePgUrl: URL, parentEnv: { PATH: "p", W8_STRAY: "x", [LIVE_PG_URL_VAR]: "leak" } });
    expect(plan.map((c) => c.name).slice(0, 2)).toEqual([SPRING_COMMAND_NAME, Q_CHECK_COMMAND_NAME]);
    expect(plan[1]!.args).toEqual([TSX_CLI_PATH, Q_GENERATOR_PATH, "--check"]);
    for (const command of plan) {
      const spec = VITEST_EVIDENCE.find((s) => s.name === command.name);
      expect(command.env.W8_STRAY).toBeUndefined();
      expect(command.env.PATH).toBe("p");
      expect(LIVE_PG_URL_VAR in command.env).toBe(spec?.livePg === true);
      expect(LIVE_PG_REQUIRED_VAR in command.env).toBe(spec?.livePg === true);
      expect(X_EVIDENCE_DIR_VAR in command.env).toBe(spec?.xEvidence === true);
      if (spec?.livePg) expect(command.livePgHostPort).toBe("127.0.0.1:54371");
    }
    expect(VITEST_EVIDENCE.filter((s) => s.livePg).map((s) => s.name)).toEqual([
      "planner-legacy-values",
      "planner-baseline.live-pg",
      "planner-fact-legacy-values",
      "planner-fact-producer.live-pg",
      "platform-outbox-relay.live-pg",
      "w8-planner-fence",
      "w8-carry-ledger-census",
      "w8-planner-shadow-e2e",
    ]);
    expect(plan.find((c) => c.name === "w8-planner-shadow-e2e")!.env[X_EVIDENCE_DIR_VAR]).toBe(path.join(tmp, "ev", "w8x"));
  });

  it("every listed test file that gates a describe on W8_LIVE_PG_REQUIRED is a live-PG command (else its PG17 half skips and the real gate fails)", () => {
    for (const spec of VITEST_EVIDENCE) {
      const abs = path.join(REPO, ...spec.file.split("/"));
      if (!fs.existsSync(abs)) continue; // an R2 sibling file not written yet (T/K/N/X); collect-evidence refuses to start without it
      const gatesOnLane = /W8_LIVE_PG_REQUIRED/.test(fs.readFileSync(abs, "utf8"));
      if (gatesOnLane) expect({ name: spec.name, livePg: spec.livePg === true }).toEqual({ name: spec.name, livePg: true });
    }
  });

  it("refuses a non-local live-PG URL and names W8_* variables of an env file", () => {
    expect(() => buildEvidencePlan({ evidenceDir: tmp, livePgUrl: "postgresql://u:p@db.example.com:5432/x", parentEnv: {} })).toThrow(/non-local host/);
    expect(w8VariablesDefinedIn("A=1\nW8_PLANNER_LIVE_PG_URL=x\nexport W8_OTHER=2\nW7_X=1\n")).toEqual(["W8_OTHER", "W8_PLANNER_LIVE_PG_URL"]);
  });

  it("classifies W8-X files: its report by name, K reports by schema", () => {
    expect(classifyXFile(X_REPORT_PATH, "{}")).toBe("x-report");
    expect(classifyXFile("w8x/k-live-clean.json", kReport({ learners: [{ userId: uuid(1) }] }))).toBe("parity-report");
    expect(classifyXFile("w8x/k-learning.json", kReport({ learners: [{ userId: uuid(1) }], report: "learning.parity.v1" }))).toBe("artifact");
    expect(classifyXFile("w8x/other.json", "{}")).toBe("artifact");
  });

  it("names the producer slice of R2 Spring classes by package", () => {
    expect(springProducerOf("dev.kpssos.platform.planner.shadow.PlannerShadowConsumerIT")).toBe("W8-F");
    expect(springProducerOf("dev.kpssos.platform.app.planner.parity.PlannerParityCliIT")).toBe("W8-K");
    expect(springProducerOf("dev.kpssos.platform.app.planner.Wave8CompositionPackagesNotEmptyTest")).toBe("W8-H");
    expect(springProducerOf("dev.kpssos.platform.planner.PlannerSchemaIT")).toBe("W8-A");
    expect(springProducerOf("dev.kpssos.platform.learning.LearningSchemaIT")).toBe("spring suite");
  });

  it("the default evidence dir is git-ignored build output", () => {
    expect(EVIDENCE_DIR_REL).toMatch(/^services\/spring-platform\/platform-app\/target\//);
  });

  function deps(repoRoot: string, porcelain: string[][], runner: CollectDeps["run"], opts: { pinned?: boolean } = {}): CollectDeps {
    let call = 0;
    const pinned = opts.pinned ?? true;
    return {
      repoRoot,
      evidenceDir: path.join(repoRoot, "services/spring-platform/platform-app/target/w8-evidence"),
      gitHead: () => EVIDENCE_COMMIT,
      gitPorcelain: () => porcelain[Math.min(call++, porcelain.length - 1)]!,
      gitShow: (_rev, file) => {
        if (file === BOUNDARY_SCRIPT_PATH) return BOUNDARY_BASE;
        if (file === CONTEXTS_PATH) return CONTEXTS_BASE;
        if (file === V020_PATH) return V020_SQL;
        if (file === IMMUTABILITY_TEST_PATH) return pinned ? IMMUTABILITY_PINNED(sha(V020_SQL)) : "class T {}\n";
        if ((W8L_FILES as readonly string[]).includes(file)) return L_CONTENT(file);
        return null;
      },
      gitIsAncestor: () => true,
      run: runner,
      now: () => "2026-11-20T00:00:00.000Z",
      log: () => {},
    };
  }

  function fakeRepo(): string {
    const root = path.join(tmp, "repo");
    for (const rel of ["scripts/spring.mjs", Q_GENERATOR_PATH, TSX_CLI_PATH]) writeFile(root, rel, "");
    return root;
  }

  const SPECS: VitestEvidenceSpec[] = [
    { name: "unit", file: "a.test.ts", producerSlice: "W8-P" },
    { name: "e2e", file: "b.test.ts", producerSlice: "W8-X", livePg: true, xEvidence: true },
  ];

  it("indexes logs, reports, the three snapshots and W8-X's files; exit 0 on a clean run", async () => {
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
        fs.writeFileSync(path.join(command.env[X_EVIDENCE_DIR_VAR]!, "k-live-clean.json"), kReport({ learners: LIVE_LEARNERS() }));
      }
      return 0;
    });
    const { exitCode, index } = await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, d);
    expect(exitCode).toBe(0);
    const kinds = Object.fromEntries(index!.entries.map((e) => [e.path, e.kind]));
    expect(kinds).toMatchObject({
      [GOVERNANCE_STATE_PATH]: "governance",
      [L_INTEGRITY_PATH]: "l-integrity",
      [V020_PIN_PATH]: "migration-pin",
      "spring/spring-test.log": "log",
      [Q_CHECK_LOG_PATH]: "log",
      "vitest/unit.json": "vitest-json",
      "vitest/unit.log": "log",
      "vitest/e2e.log": "log",
      [X_REPORT_PATH]: "x-report",
      "w8x/k-live-clean.json": "parity-report",
    });
    expect(index!.entries.find((e) => e.path === "vitest/e2e.log")!.livePgHostPort).toBe("127.0.0.1:54371");
    expect(JSON.stringify(index)).not.toContain("secret");
    const governance = JSON.parse(fs.readFileSync(path.join(d.evidenceDir, GOVERNANCE_STATE_PATH), "utf8")) as { schema: string; migrationGovernance: Record<string, unknown>; problems: string[] };
    expect(governance.schema).toBe("kpss.w8-governance-state.v1");
    expect(governance.migrationGovernance.planner).toEqual({ migrationState: "LEGACY_AUTHORITY" });
    expect(governance.problems).toEqual([]);
    expect(index!.commands.map((c) => c.name)).toEqual([SPRING_COMMAND_NAME, Q_CHECK_COMMAND_NAME, "unit", "e2e"]);
    expect(fs.existsSync(path.join(d.evidenceDir, INDEX_FILE_NAME))).toBe(true);
  });

  it("an unpinned V020, a failing command or a dirty end porcelain → exit 1 (index still written)", async () => {
    const root = fakeRepo();
    for (const s of SPECS) writeFile(root, s.file, "");
    const ok = async (_c: unknown, absLog: string) => {
      fs.writeFileSync(absLog, "x\n");
      return 0;
    };
    const unpinned = await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, deps(root, [[], []], ok, { pinned: false }));
    expect(unpinned.exitCode).toBe(1);
    expect(unpinned.index?.entries.some((e) => e.path === V020_PIN_PATH)).toBe(true);
    const failing = deps(root, [[], []], async (command, absLog) => {
      fs.writeFileSync(absLog, "x\n");
      return command.name === "unit" ? 1 : 0;
    });
    const res = await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, failing);
    expect(res.exitCode).toBe(1);
    expect(res.index?.commands.find((c) => c.name === "unit")?.exitCode).toBe(1);
    expect((await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, deps(root, [[], [" M services/planner-api/src/app.ts"]], ok))).exitCode).toBe(1);
  });

  it.each([
    ["a dirty tree", [" M services/planner-api/src/app.ts"], URL, () => {}],
    ["a non-local URL", [], "postgresql://u:p@10.0.0.5/x", () => {}],
    ["a W8_* variable in .env.local", [], URL, (root: string) => fs.writeFileSync(path.join(root, ".env.local"), "W8_LIVE_PG_REQUIRED=1\n")],
    ["a missing cited test file", [], URL, (root: string) => fs.rmSync(path.join(root, "b.test.ts"))],
    ["a missing W8-Q generator", [], URL, (root: string) => fs.rmSync(path.join(root, Q_GENERATOR_PATH))],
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

  it("cites every W8 slice's vitest files, L, Q and the W3-F fence, one command per file", () => {
    const slices = new Set(VITEST_EVIDENCE.map((s) => s.producerSlice));
    for (const slice of ["W3-F", "W8-L", "W8-Q", "W8-C", "W8-B", "W8-P", "W8-T", "W8-K", "W8-N", "W8-X"]) expect(slices.has(slice)).toBe(true);
    expect(new Set(VITEST_EVIDENCE.map((s) => s.file)).size).toBe(VITEST_EVIDENCE.length);
    expect(new Set(VITEST_EVIDENCE.map((s) => s.name)).size).toBe(VITEST_EVIDENCE.length);
    for (const f of W8L_FILES.filter((f) => f.endsWith(".test.ts"))) expect(VITEST_EVIDENCE.some((s) => s.file === f)).toBe(true);
  });

  it("every vitest name a gate item cites is a listed evidence entry", () => {
    const names = new Set(VITEST_EVIDENCE.map((s) => s.name));
    for (const def of W8_GATE_ITEMS) for (const req of def.requirements) if (req.kind === "vitest" || req.kind === "log-clean") expect(names.has(req.name)).toBe(true);
  });
});
