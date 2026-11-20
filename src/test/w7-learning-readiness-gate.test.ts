/**
 * W7-G (WAVE7_EXECUTION_BRIEF §4 "W7-G") — unit tests of the Learning readiness gate and the evidence-run driver, on
 * FIXTURE evidence only (synthetic indexes, synthetic W7-X / K reports, synthetic doc fixtures). The real evidence run
 * (T16) and the gate's real run happen in the R3 tail; nothing here runs Maven, vitest children or a database.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EVIDENCE_DIR_REL,
  GOVERNANCE_STATE_PATH,
  INDEX_FILE_NAME,
  LIVE_PG_REQUIRED_VAR,
  LIVE_PG_URL_VAR,
  PARITY_REPORT_SCHEMA,
  PARITY_RUN_ROLES,
  SNAPSHOT_ROUTES,
  SPRING_CLASS_PRODUCERS,
  SPRING_COMMAND_NAME,
  VITEST_EVIDENCE,
  W7X_REPORT_SCHEMA,
  X_EVIDENCE_DIR_VAR,
  X_REPORT_PATH,
  buildEvidencePlan,
  classifyXFile,
  collectEvidence,
  countsFor,
  extractGovernanceState,
  sha256Hex,
  springXmlPath,
  vitestLogPath,
  vitestReportPath,
  w7VariablesDefinedIn,
  type CollectDeps,
  type EvidenceEntry,
  type EvidenceIndex,
  type EvidenceKind,
  type ParityRunRole,
  type SpringModule,
  type VitestEvidenceSpec,
  type W7XReport,
} from "../../scripts/w7/collect-evidence";
import {
  ARCHITECTURE_TEST_PATH,
  BOUNDARY_SCRIPT_PATH,
  CONTEXTS_PATH,
  M42_REQUIRED_WORDING,
  NEVER_PASS_ITEM_IDS,
  W7_GATE_ITEMS,
  X_SKIPPED_MARKER,
  checkDocs,
  evaluateLearningReadinessGate,
  maskArchitectureBoundariesTest,
  maskBoundaryScript,
  maskContexts,
  marksDecided,
  type GateItemDefinition,
  type GateReport,
  type GitPort,
} from "../../scripts/w7/learning-readiness-gate";

const REPO = path.resolve(__dirname, "../..");
const EVIDENCE_COMMIT = "1111111111111111111111111111111111111111";
const HEAD_COMMIT = "2222222222222222222222222222222222222222";

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic registry sources
// ---------------------------------------------------------------------------------------------------------------------

const BOUNDARY_BASE = `export const migrationGovernance: Record<string, { label: string; migrationState: string; currentAuthority: string; notes: string }> = {
  "knowledge-engine": {
    label: "Knowledge Engine",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core knowledge_engine schema",
    notes: "Authoring authority remains in Core.",
  },
  learning: {
    label: "Learning",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "progress-api",
    notes: "Current Node Progress extraction is sealed, but target Spring Learning authority has not moved.",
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
  // learning moves in Wave 7
  learning: { key: "learning", targetProvisioned: false },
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
    "docs/architecture/WAVE7_CLOSURE.md": "# Wave 7\n",
    "services/progress-api/src/app.ts": "export const app = 1;\n",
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
const ACTIVE = [uuid(1), uuid(2)];
const CONTROL = [uuid(3), uuid(4), uuid(5)];
const SEEDED = [...ACTIVE, ...CONTROL];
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
  if (fqcn.startsWith("dev.kpssos.platform.learning.")) return "platform-learning";
  if (fqcn.startsWith("dev.kpssos.platform.foundation.")) return "platform-foundation";
  return "platform-app";
}

function springRel(fqcn: string): string {
  return springXmlPath(moduleOf(fqcn), /IT$/.test(fqcn) ? "failsafe" : "surefire", fqcn);
}

interface LearnerSpec {
  userId: string;
  status?: string;
  conceptStatus?: string | null;
  checks?: string[];
  notComparedReason?: string | null;
}

function kReport(opts: { learners: LearnerSpec[]; profile?: string; conceptSection?: string; verdict?: string; notCompared?: Record<string, number>; lagging?: number; incident?: number }): string {
  const learners = opts.learners.map((l) => {
    const findings = (l.checks ?? []).map((check) => ({ check, ref: "x", detail: "y" }));
    return {
      userId: l.userId,
      status: l.status ?? (findings.length > 0 ? "MISMATCH" : "CLEAN"),
      notComparedReason: l.notComparedReason ?? null,
      findings,
      findingCount: findings.length,
      conceptStatus: l.conceptStatus === undefined ? "NO_MAPPED_TOPICS" : l.conceptStatus,
      datasetChecksums: {},
      formulaChecked: 0,
      formulaNotApplicable: 0,
      unrepresentableSrContributors: 0,
    };
  });
  const compared = learners.filter((l) => ["CLEAN", "MISMATCH", "BLOCKED_MAPPING"].includes(l.status)).length;
  const mismatched = learners.filter((l) => l.status === "MISMATCH").length;
  const verdict = opts.verdict ?? (compared === 0 ? "NO_COMPARABLE_LEARNERS" : mismatched > 0 ? "MISMATCH" : "CLEAN");
  return JSON.stringify({
    schema: PARITY_REPORT_SCHEMA,
    profile: opts.profile ?? "REAL_DATA",
    verdict,
    legacyLearners: learners.length,
    compared,
    notCompared: opts.notCompared ?? {},
    lagging: opts.lagging ?? 0,
    mismatched,
    blockedMapping: learners.filter((l) => l.status === "BLOCKED_MAPPING").length,
    incident: opts.incident ?? 0,
    globalFindingCount: 0,
    globalFindings: [],
    conceptSection: opts.conceptSection ?? "NOT_APPLICABLE",
    learners,
    learnersTruncated: false,
  });
}

const PARITY_PATHS: Record<ParityRunRole, string> = Object.fromEntries(PARITY_RUN_ROLES.map((r) => [r, `w7x/k-${r}.json`])) as Record<ParityRunRole, string>;

function defaultParity(): Record<ParityRunRole, string> {
  return {
    "live-clean": kReport({ learners: SEEDED.map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING" })), conceptSection: "BLOCKED_MAPPING" }),
    "sequence-gap": kReport({ learners: [{ userId: ACTIVE[0]!, status: "INCIDENT", checks: ["STREAM_HALTED"] }, { userId: CONTROL[0]! }], verdict: "INCIDENT", incident: 1 }),
    "injected-drift": kReport({ learners: [{ userId: ACTIVE[0]!, checks: ["MIRROR_ROW"] }, { userId: CONTROL[0]! }] }),
    "blocked-no-seal": kReport({ learners: SEEDED.map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING" })), conceptSection: "BLOCKED_MAPPING" }),
    "blocked-not-ready": kReport({ learners: SEEDED.map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NOT_READY" })), conceptSection: "BLOCKED_MAPPING" }),
    "fixture-a-clean": kReport({ learners: SEEDED.map((userId) => ({ userId, conceptStatus: "READY" })), profile: "TEST_PROFILE", conceptSection: "CLEAN" }),
  };
}

function captures(): W7XReport["historicalSnapshot"]["captures"] {
  const cap = (label: string): Record<string, Record<string, string>> =>
    Object.fromEntries(SEEDED.map((u) => [u, Object.fromEntries(SNAPSHOT_ROUTES.map((r) => [r, sha(`${label}:${u}:${r}`)]))]));
  const A = cap("A");
  const B = JSON.parse(JSON.stringify(A)) as typeof A;
  const C = JSON.parse(JSON.stringify(A)) as typeof A;
  C[ACTIVE[0]!]!["read-api.learner-home"] = sha("changed learner-home");
  return { A, B, C };
}

function xReport(overrides: Partial<W7XReport> = {}): W7XReport {
  return {
    schema: W7X_REPORT_SCHEMA,
    seededLearners: { count: SEEDED.length, ids: [...SEEDED] },
    activeSet: [...ACTIVE],
    controlSet: [...CONTROL],
    backfill: { parked: 0, skipped: 0, quarantined: 0, completedCheckpoints: SEEDED.length },
    historicalSnapshot: { captures: captures() },
    untouchedFanInCase: { userId: CONTROL[1]!, conceptId: uuid(900), topicKey: "tarih-osmanli-kurulus" },
    parityRuns: { ...PARITY_PATHS },
    skippedParts: [],
    ...overrides,
  };
}

const GOVERNANCE_OK = () => extractGovernanceState(BOUNDARY_BASE, CONTEXTS_BASE, EVIDENCE_COMMIT);

function kindOf(rel: string): EvidenceKind {
  if (rel === GOVERNANCE_STATE_PATH) return "governance";
  if (rel === X_REPORT_PATH) return "x-report";
  if (rel.startsWith("w7x/")) return "parity-report";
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
  for (const fqcn of Object.keys(SPRING_CLASS_PRODUCERS)) {
    writeFile(dir, springRel(fqcn), junitXml(fqcn));
    entries.push(entryFor(dir, springRel(fqcn)));
  }
  writeFile(dir, GOVERNANCE_STATE_PATH, JSON.stringify(GOVERNANCE_OK()));
  entries.push(entryFor(dir, GOVERNANCE_STATE_PATH));
  writeFile(dir, X_REPORT_PATH, JSON.stringify(xReport()));
  entries.push(entryFor(dir, X_REPORT_PATH));
  const parity = defaultParity();
  for (const role of PARITY_RUN_ROLES) {
    writeFile(dir, PARITY_PATHS[role], parity[role]);
    entries.push(entryFor(dir, PARITY_PATHS[role]));
  }
  writeFile(dir, "spring/spring-test.log", "[INFO] Reactor Summary:\n[INFO] platform-learning ... SUCCESS\n[INFO] BUILD SUCCESS\n");
  entries.push(entryFor(dir, "spring/spring-test.log", { command: SPRING_COMMAND_NAME, exitCode: 0 }));
  entries.sort((a, b) => (a.path < b.path ? -1 : 1));
  const index: EvidenceIndex = {
    indexVersion: 1,
    evidenceCommit: EVIDENCE_COMMIT,
    porcelainAtStart: [" M docs/architecture/WAVE7_CLOSURE.md"],
    porcelainAtEnd: [" M docs/architecture/WAVE7_CLOSURE.md"],
    startedAt: "2026-11-18T00:00:00.000Z",
    finishedAt: "2026-11-18T01:00:00.000Z",
    commands: [
      { name: SPRING_COMMAND_NAME, producerSlice: "W7 (spring suite)", exitCode: 0, log: "spring/spring-test.log" },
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

function editX(dir: string, edit: (x: W7XReport) => void): void {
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

## M17. Wave 7 — Learning

### M17.1 Target Learning shape
- PreparationProgress(preparation_id, concept_id) per a documented split rule (a domain decision, validated before Wave 7).

## M18. Learning Data Deep Dive

### M18.4 Concept mapping requirement
- 1:many per a documented split rule (a domain decision, validated before Wave 7).

### M18.5 Reconciliation
- exact.

## M19. GLK Migration
- combine per a documented aggregation rule (a domain decision, validated pre-Wave-7).

## M42. Migration Decision Register
| Decision | Choice | Status |
| Global SR merge | requirements locked; **the algorithm itself is NOT chosen** — no rule is selected | **LOCKED (requirements); ${M42_REQUIRED_WORDING}** |

## M43. Anti-Patterns
`;

let tmp: string;
let evidenceDir: string;
let indexPath: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "w7g-"));
  evidenceDir = path.join(tmp, "w7-evidence");
  fs.mkdirSync(evidenceDir, { recursive: true });
  indexPath = path.join(evidenceDir, INDEX_FILE_NAME);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function gate(opts: { git?: GitPort; items?: readonly GateItemDefinition[]; roadmap?: string | null; closure?: string | null } = {}): GateReport {
  return evaluateLearningReadinessGate({
    indexPath,
    git: opts.git ?? gitWith(),
    items: opts.items,
    docs: { roadmap: opts.roadmap === undefined ? ROADMAP_OK : opts.roadmap, closure: opts.closure === undefined ? null : opts.closure },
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
  return W7_GATE_ITEMS.map((def) => (def.id === id ? { ...def, disposition: "PASS" as const, requirements: def.requirements.length > 0 ? def.requirements : [{ kind: "x-report-complete" as const }] } : def));
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate items
// ---------------------------------------------------------------------------------------------------------------------

describe("W7-G Learning readiness gate — items", () => {
  it("complete, current evidence → PASS; every item takes its disposition, carve-outs never PASS", () => {
    writeCompleteEvidence(evidenceDir);
    const report = gate();
    expect(report.identity).toEqual({ current: true, reasons: [] });
    expect(report.evidenceFindings).toEqual([]);
    expect(report.docs?.findings).toEqual([]);
    expect(report.failedItems).toEqual([]);
    expect(report.verdict).toBe("PASS");
    expect(report.evidenceCommit).toBe(EVIDENCE_COMMIT);
    expect(report.indexSha256).toBe(sha256Hex(fs.readFileSync(indexPath)));
    for (const def of W7_GATE_ITEMS) expect(item(report, def.id).status).toBe(def.disposition);
    expect(item(report, "parked-learners").reason).toMatch(/NO_BASELINE = 0, ELIGIBILITY_NOT_ESTABLISHED = 0/);
    expect(item(report, "sr-merge-algorithm").reason).toBe(M42_REQUIRED_WORDING + ".");
  });

  it("emits the explicit roadmap items with their fixed non-PASS dispositions and owners", () => {
    const disp = Object.fromEntries(W7_GATE_ITEMS.map((i) => [i.id, [i.disposition, i.owner ?? null]]));
    expect(disp["readiness-sealed-snapshot"]).toEqual(["CARVED_OUT", "W7-OWN-2"]);
    expect(disp["readiness-tolerance"]).toEqual(["CARVED_OUT", "W7-OWN-2"]);
    expect(disp["point-in-time-insufficient-history"]).toEqual(["CARVED_OUT", "W7-OWN-3"]);
    expect(disp["glk-aggregation-split-rule"]).toEqual(["CARVED_OUT", "W7-HUM-GLK-RULE-SIGNOFF"]);
    expect(disp["prep-concept-progress-rule"]).toEqual(["CARVED_OUT", "W7-HUM-PREP-CONCEPT-RULE-SIGNOFF"]);
    expect(disp["spring-own-stream-aggregate-version"]).toEqual(["CARVED_OUT", "W7-EXT-CUTOVER"]);
    expect(disp["shadow-lag-criteria"]).toEqual(["EXTERNAL", "W7-EXT-DEPLOYED-SHADOW"]);
    expect(disp["cutover-stages"]).toEqual(["EXTERNAL", "W7-EXT-CUTOVER"]);
    expect(disp["old-schema-retirement"]).toEqual(["EXTERNAL", "W7-EXT-CUTOVER"]);
    expect(disp["global-sr-due-set-synthetic"]![0]).toBe("DONE_LOCAL");
    expect(disp["concept-progress-synthetic"]![0]).toBe("DONE_LOCAL");
    expect(disp["glk-contributors-synthetic"]![0]).toBe("DONE_LOCAL");
    expect(disp["parked-learners"]).toEqual(["INFORMATIONAL", "W7-EXT-CUTOVER"]);
    expect(disp["applied-sequence-gap-free"]![0]).toBe("PASS");
    expect(disp["evidence-completeness"]![0]).toBe("PASS");
  });

  const neverPass = [
    "point-in-time-insufficient-history", // W7-OWN-3
    "glk-aggregation-split-rule", // W7-HUM-GLK-RULE-SIGNOFF
    "prep-concept-progress-rule", // W7-HUM-PREP-CONCEPT-RULE-SIGNOFF
    "learning-evidence-assessment-outcomes", // C8
    "preparation-concept-priority",
    "shadow-lag-criteria", // §M17.3
    "cutover-stages", // §M17.4
    "old-schema-retirement", // §M17.5
    "spring-own-stream-aggregate-version",
    "concept-progress-synthetic", // must be DONE_LOCAL
    "glk-contributors-synthetic", // must be DONE_LOCAL
    "global-sr-due-set-synthetic",
    "readiness-sealed-snapshot",
    "readiness-tolerance",
    "parked-learners",
  ];
  it.each(neverPass)("%s reported PASS → FAIL", (id) => {
    writeCompleteEvidence(evidenceDir);
    expect(NEVER_PASS_ITEM_IDS.has(id)).toBe(true);
    expectFail(gate({ items: withPass(id) }), /is never PASS/, id);
  });

  it("an item owned by W7-OWN-* / W7-HUM-* / W7-EXT-* reported PASS under a new id → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const items = [...W7_GATE_ITEMS, { id: "sneaky", title: "x", roadmap: "x", disposition: "PASS" as const, owner: "W7-OWN-3", requirements: [{ kind: "x-report-complete" as const }] }];
    expectFail(gate({ items }), /never PASS/, "sneaky");
  });

  it("a required item dropped from the list → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    expectFail(gate({ items: W7_GATE_ITEMS.filter((i) => i.id !== "historical-snapshot-non-interference") }), /required gate item historical-snapshot-non-interference is missing/);
  });

  // --- historical snapshot ---
  it("capture B ≠ A for a learner → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.historicalSnapshot.captures.B[ACTIVE[1]!]!["preparation.selected"] = sha("drift");
    });
    expectFail(gate(), /capture B ≠ A/, "historical-snapshot-non-interference");
  });

  it("a historical-snapshot diff on a control-set learner (capture C ≠ A on learner-home) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.historicalSnapshot.captures.C[CONTROL[2]!]!["read-api.learner-home"] = sha("drift");
    });
    expectFail(gate(), /capture C ≠ A for control-set learner/, "historical-snapshot-non-interference");
  });

  it("an active learner's Spring Preparation route changed in capture C → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.historicalSnapshot.captures.C[ACTIVE[0]!]!["preparation.baseline"] = sha("drift");
    });
    expectFail(gate(), /Spring Preparation route/, "historical-snapshot-non-interference");
  });

  it("a vacuous snapshot run (no active learner's learner-home changed) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.historicalSnapshot.captures.C = JSON.parse(JSON.stringify(x.historicalSnapshot.captures.A)) as typeof x.historicalSnapshot.captures.A;
    });
    expectFail(gate(), /vacuous run/, "historical-snapshot-non-interference");
  });

  it("a control set of fewer than 3 learners → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.activeSet = [...ACTIVE, CONTROL[0]!];
      x.controlSet = CONTROL.slice(1);
    });
    expectFail(gate(), /at least 3 required/, "historical-snapshot-non-interference");
  });

  // --- K reports ---
  it("a NO_COMPARABLE_LEARNERS report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["live-clean"], kReport({ learners: SEEDED.map((userId) => ({ userId, status: "NOT_COMPARED", notComparedReason: "ELIGIBILITY_NOT_ESTABLISHED", conceptStatus: null })), notCompared: { ELIGIBILITY_NOT_ESTABLISHED: 5 } }));
    const report = gate();
    expectFail(report, /NO_COMPARABLE_LEARNERS/);
    expect(item(report, "shadow-live-parity").status).toBe("FAIL");
  });

  it("a CLEAN report with compared = 0 → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["blocked-no-seal"], kReport({ learners: [], verdict: "CLEAN", conceptSection: "BLOCKED_MAPPING" }));
    expectFail(gate(), /CLEAN K report with compared = 0/);
  });

  it("an X report whose compared count is one below its seeded count → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["live-clean"], kReport({ learners: SEEDED.slice(1).map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING" })), conceptSection: "BLOCKED_MAPPING" }));
    const report = gate();
    expectFail(report, /compared = 4, but W7-X seeded 5/, "shadow-live-parity");
    expect(item(report, "evidence-completeness").status).toBe("FAIL");
    expect(item(report, "applied-sequence-gap-free").status).toBe("FAIL");
  });

  it("compared ids differing from the seeded ids (same count) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["live-clean"], kReport({ learners: [...SEEDED.slice(1), uuid(77)].map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING" })), conceptSection: "BLOCKED_MAPPING" }));
    expectFail(gate(), /compared learner ids differ/, "shadow-live-parity");
  });

  it("an X report with a parked learner (backfill) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.backfill = { parked: 1, skipped: 0, quarantined: 0, completedCheckpoints: SEEDED.length - 1 };
    });
    expectFail(gate(), /backfill\.parked = 1/, "backfill-complete");
  });

  it("a parked learner in K's live run (notCompared not all zero) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(
      evidenceDir,
      PARITY_PATHS["live-clean"],
      kReport({ learners: [...SEEDED.map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING" })), { userId: uuid(99), status: "NOT_COMPARED", notComparedReason: "NO_BASELINE", conceptStatus: null }], notCompared: { NO_BASELINE: 1 }, conceptSection: "BLOCKED_MAPPING" }),
    );
    const report = gate();
    expectFail(report, /notCompared is not all zero \(NO_BASELINE=1\)/, "shadow-live-parity");
    expect(item(report, "parked-learners").status).toBe("FAIL");
  });

  it("a LAGGING learner in K's live run → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["live-clean"], kReport({ learners: [...SEEDED.map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING" }))], verdict: "LAGGING", lagging: 1, conceptSection: "BLOCKED_MAPPING" }));
    expectFail(gate(), /lagging = 1/, "shadow-live-parity");
  });

  it("an evidence finding in the live run → evidence-completeness FAILs", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["live-clean"], kReport({ learners: SEEDED.map((userId, i) => ({ userId, checks: i === 0 ? ["EVIDENCE_EXTRA"] : [] })) }));
    expectFail(gate(), /EVIDENCE_EXTRA/, "evidence-completeness");
  });

  it("a sequence-gap negative control that reads CLEAN → applied-sequence-gap-free FAILs", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["sequence-gap"], kReport({ learners: [{ userId: ACTIVE[0]! }] }));
    expectFail(gate(), /sequence-gap negative control reads CLEAN/, "applied-sequence-gap-free");
  });

  it("an injected drift that reads CLEAN → shadow-live-parity FAILs", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["injected-drift"], kReport({ learners: [{ userId: ACTIVE[0]! }] }));
    expectFail(gate(), /injected-drift negative control reads CLEAN/, "shadow-live-parity");
  });

  it("a concept section READY without readiness in a blocked run → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["blocked-not-ready"], kReport({ learners: SEEDED.map((userId) => ({ userId, conceptStatus: "READY" })), conceptSection: "CLEAN" }));
    expectFail(gate(), /expected BLOCKED_MAPPING/, "concept-section-blocked-without-readiness");
  });

  it("a blocked-not-ready run whose learners are blocked by the missing seal (not fixture (b) NOT_READY) → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["blocked-not-ready"], kReport({ learners: SEEDED.map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING" })), conceptSection: "BLOCKED_MAPPING" }));
    const report = gate();
    expectFail(report, /no learner reads BLOCKED_MAPPING:NOT_READY/, "concept-section-blocked-without-readiness");
    expect(report.items.find((i) => i.id === "concept-section-blocked-without-readiness")?.findings.join("\n")).toMatch(/blocked for another reason \(BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING\)/);
  });

  it("a blocked-no-seal run whose learners read NOT_READY → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["blocked-no-seal"], kReport({ learners: SEEDED.map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NOT_READY" })), conceptSection: "BLOCKED_MAPPING" }));
    expectFail(gate(), /no learner reads BLOCKED_MAPPING:NO_EFFECTIVE_MAPPING/, "concept-section-blocked-without-readiness");
  });

  it("two parityRuns roles citing one K report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.parityRuns = { ...x.parityRuns, "blocked-not-ready": PARITY_PATHS["blocked-no-seal"] };
    });
    const report = gate();
    expectFail(report, /cites one K report for more than one role/, "concept-section-blocked-without-readiness");
    expect(report.evidenceFindings.join("\n")).toMatch(/k-blocked-not-ready\.json: an indexed K report that no W7-X parityRuns role cites/);
  });

  it("an unknown parityRuns role → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      (x.parityRuns as Record<string, string>)["live-attempt-1"] = "w7x/k-live-attempt-1.json";
    });
    expectFail(gate(), /unknown role\(s\) live-attempt-1/, "shadow-live-parity");
  });

  it.each([
    ["MISMATCH", { verdict: "MISMATCH" }],
    ["INCIDENT", { verdict: "INCIDENT", incident: 1 }],
    ["LAGGING", { verdict: "LAGGING", lagging: 1 }],
  ] as const)("an uncited %s K report kept beside the cited ones → FAIL", (verdict, extra) => {
    writeCompleteEvidence(evidenceDir);
    const rel = "w7x/k-live-attempt-1.json";
    writeFile(evidenceDir, rel, kReport({ learners: SEEDED.map((userId) => ({ userId })), ...extra }));
    const index = readIndex(evidenceDir);
    index.entries = [...index.entries, entryFor(evidenceDir, rel)].sort((a, b) => (a.path < b.path ? -1 : 1));
    writeIndex(evidenceDir, index);
    const report = gate();
    expect(report.verdict).toBe("FAIL");
    expect(report.evidenceFindings.join("\n")).toMatch(/k-live-attempt-1.json: an indexed K report that no W7-X parityRuns role cites/);
    expect(JSON.parse(fs.readFileSync(path.join(evidenceDir, rel), "utf8")).verdict).toBe(verdict);
  });

  it("a cited non-negative-control K report that is not CLEAN → global FAIL; the negative controls may read MISMATCH / INCIDENT", () => {
    writeCompleteEvidence(evidenceDir);
    expect(gate().evidenceFindings.join("\n")).not.toMatch(/only the negative controls/);
    replaceEvidence(evidenceDir, PARITY_PATHS["fixture-a-clean"], kReport({ learners: SEEDED.map((userId) => ({ userId, conceptStatus: "READY" })), profile: "TEST_PROFILE", conceptSection: "CLEAN", verdict: "LAGGING", lagging: 1 }));
    const report = gate();
    expect(report.verdict).toBe("FAIL");
    expect(report.evidenceFindings.join("\n")).toMatch(/k-fixture-a-clean\.json: K verdict LAGGING on the fixture-a-clean run/);
  });

  it("a concept-level item without readiness (fixture (a) concept section BLOCKED) → the DONE_LOCAL items FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["fixture-a-clean"], kReport({ learners: SEEDED.map((userId) => ({ userId, status: "BLOCKED_MAPPING", conceptStatus: "BLOCKED_MAPPING:NOT_READY" })), profile: "TEST_PROFILE", conceptSection: "BLOCKED_MAPPING" }));
    const report = gate();
    for (const id of ["global-sr-due-set-synthetic", "concept-progress-synthetic", "glk-contributors-synthetic"]) expectFail(report, /without readiness|without READY/, id);
  });

  it("a fixture-(a) run under the real-data profile → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, PARITY_PATHS["fixture-a-clean"], kReport({ learners: SEEDED.map((userId) => ({ userId, conceptStatus: "READY" })), profile: "REAL_DATA", conceptSection: "CLEAN" }));
    expectFail(gate(), /expected TEST_PROFILE/, "glk-contributors-synthetic");
  });

  it("an X report with no N:1 untouched-fan-in-topic case → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.untouchedFanInCase = null;
    });
    expectFail(gate(), /no N:1 untouched-fan-in-topic case/, "concept-progress-synthetic");
  });

  it("an X report missing a parity run role → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      delete (x.parityRuns as Partial<Record<ParityRunRole, string>>)["sequence-gap"];
    });
    expectFail(gate(), /parityRuns lacks sequence-gap/, "applied-sequence-gap-free");
  });

  it("an X report with a skipped part → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    editX(evidenceDir, (x) => {
      x.skippedParts = ["injected drift"];
    });
    expectFail(gate(), /skipped parts/, "shadow-live-parity");
  });

  // --- logs, skips, fences, governance ---
  it("a SKIPPED line in the W7-X log → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestLogPath("w7-learning-shadow-e2e"), `${logText(specNamed("w7-learning-shadow-e2e"))}${X_SKIPPED_MARKER}: Docker missing\n`);
    const report = gate();
    expectFail(report, /SKIPPED line/);
    expect(item(report, "shadow-live-parity").status).toBe("FAIL");
  });

  it("a Maven reactor SKIPPED module in the Spring log → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, "spring/spring-test.log", "[INFO] platform-app ........................ SKIPPED\n[INFO] BUILD FAILURE\n");
    expectFail(gate(), /SKIPPED line/);
  });

  it("skipped > 0 in any report → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("platform-relay-config"), vitestJson(specNamed("platform-relay-config"), {}, ["passed", "pending"]));
    expectFail(gate(), /skipped = 1/);
  });

  it("a skipped Learning*IT case → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const fqcn = "dev.kpssos.platform.learning.shadow.LearningShadowRebaseIT";
    replaceEvidence(evidenceDir, springRel(fqcn), junitXml(fqcn, ["passed", "skipped"]));
    expectFail(gate(), /skipped/, "spring-learning-suite");
  });

  it("a missing kind \"log\" entry for a command → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => e.path !== vitestLogPath("learning-sr-merge"));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /learning-sr-merge has no kind "log" entry/);
  });

  it("the W3-F fence red → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("selected-preparation-contract"), vitestJson(specNamed("selected-preparation-contract"), {}, ["passed", "failed"]));
    expectFail(gate(), /failures = 1/, "w3f-fence-green");
  });

  it("learning not LEGACY_AUTHORITY → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, GOVERNANCE_STATE_PATH, JSON.stringify(extractGovernanceState(BOUNDARY_BASE.replace(/migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "progress-api"/, 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "progress-api"'), CONTEXTS_BASE, EVIDENCE_COMMIT)));
    expectFail(gate(), /learning migrationState is "TARGET_AUTHORITY"/, "learning-legacy-authority");
  });

  it("any TARGET_AUTHORITY context → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, GOVERNANCE_STATE_PATH, JSON.stringify(extractGovernanceState(BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "Core', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "Core'), CONTEXTS_BASE, EVIDENCE_COMMIT)));
    expectFail(gate(), /knowledge-engine is TARGET_AUTHORITY/, "learning-legacy-authority");
  });

  it("learning targetProvisioned true → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, GOVERNANCE_STATE_PATH, JSON.stringify(extractGovernanceState(BOUNDARY_BASE, CONTEXTS_BASE.replace("targetProvisioned: false", "targetProvisioned: true"), EVIDENCE_COMMIT)));
    expectFail(gate(), /targetProvisioned is true/, "learning-legacy-authority");
  });

  it("a non-literal migrationState cannot prove the absence of TARGET_AUTHORITY → FAIL", () => {
    const state = extractGovernanceState(BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "Core', "migrationState: STATE,\n    currentAuthority: \"Core"), CONTEXTS_BASE, EVIDENCE_COMMIT);
    expect(state.migrationGovernance["knowledge-engine"]).toEqual({ migrationState: null });
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, GOVERNANCE_STATE_PATH, JSON.stringify(state));
    expectFail(gate(), /not a literal/, "learning-legacy-authority");
  });

  it("missing (unindexed) evidence → the citing item FAILs", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.filter((e) => e.path !== vitestReportPath("w7-progress-fence"));
    writeIndex(evidenceDir, index);
    expectFail(gate(), /not in evidence-index\.json/, "progress-writer-fence-drill");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence identity
// ---------------------------------------------------------------------------------------------------------------------

describe("W7-G Learning readiness gate — evidence identity (stale)", () => {
  const learningNotesEdit = BOUNDARY_BASE.replace("but target Spring Learning authority has not moved.", "DEV_READY(7) is a local qualification only; no authority moved.");
  const otherNotesEdit = BOUNDARY_BASE.replace("Authoring authority remains in Core.", "Edited.");
  const learningStateEdit = BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY",\n    currentAuthority: "progress-api"', 'migrationState: "TARGET_AUTHORITY",\n    currentAuthority: "progress-api"');
  const closureItEdit = ARCH_BASE.replace("const waves = [2, 3];\n      expect(waves).toEqual([2, 3]);", "const waves = [2, 3, 7];\n      expect(waves).toEqual([2, 3, 7]);");
  const siblingItEdit = ARCH_BASE.replace("expect(targetAuthorityContexts).toEqual([]);", "expect(targetAuthorityContexts.length).toBeGreaterThanOrEqual(0);");
  const nonMatchingRetitle = ARCH_BASE.replace(CLOSURE_TITLE, "documents Wave 7 governance");
  const matchingRetitle = ARCH_BASE.replace(CLOSURE_TITLE, "keeps the Wave 2 / Wave 3 / Wave 7 governance notes truthful: W7-OWN-1");
  const contextsCommentEdit = CONTEXTS_BASE.replace("// learning moves in Wave 7", "// Wave 7 / W7-O: DEV_READY(7) flips nothing");
  const contextsCodeEdit = CONTEXTS_BASE.replace("targetProvisioned: false", "targetProvisioned: true");

  it("a doc-only diff after evidenceCommit stays current", () => {
    writeCompleteEvidence(evidenceDir);
    const report = gate({ git: gitWith({ "docs/architecture/WAVE7_CLOSURE.md": "# Wave 7 closed\n", "docs/architecture/NEW.md": "x\n" }, { "README.md": "edited\n" }) });
    expect(report.identity.current).toBe(true);
    expect(report.verdict).toBe("PASS");
  });

  it.each([
    ["a learning notes edit", { [BOUNDARY_SCRIPT_PATH]: learningNotesEdit }],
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
    ["an edit of another entry's notes", { [BOUNDARY_SCRIPT_PATH]: otherNotesEdit }, /changed outside the W7-O-owned rows/],
    ["an edit of another learning field", { [BOUNDARY_SCRIPT_PATH]: learningStateEdit }, /changed outside the W7-O-owned rows/],
    ["a sibling-it edit", { [ARCHITECTURE_TEST_PATH]: siblingItEdit }, /changed outside the W7-O-owned rows/],
    ["a non-matching retitle", { [ARCHITECTURE_TEST_PATH]: nonMatchingRetitle }, /expected exactly one closure-coupling/],
    ["a contexts.ts code edit", { [CONTEXTS_PATH]: contextsCodeEdit }, /changed outside the W7-O-owned rows/],
    ["a code file", { "services/progress-api/src/app.ts": "export const app = 2;\n" }, /outside docs\/\*\*, \*\.md and the W7-O registry rows/],
  ])("%s is stale → FAIL", (_label, edits, pattern) => {
    writeCompleteEvidence(evidenceDir);
    for (const git of [gitWith(edits), gitWith({}, edits)]) {
      const report = gate({ git });
      expect(report.identity.current).toBe(false);
      expect(report.verdict).toBe("FAIL");
      expect(report.identity.reasons.join("\n")).toMatch(pattern);
      expect(item(report, "shadow-live-parity").status).toBe("FAIL");
    }
  });

  it("a second matching closure-coupling it is stale", () => {
    writeCompleteEvidence(evidenceDir);
    const twice = ARCH_BASE.replace("  });\n});", `    it("keeps the Wave 7 governance notes truthful", () => {});\n  });\n});`);
    expect(gate({ git: gitWith({ [ARCHITECTURE_TEST_PATH]: twice }) }).identity.reasons.join("\n")).toMatch(/found 2/);
  });

  it("a dirty porcelainAtStart outside docs/** → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.porcelainAtStart = [" M services/progress-api/src/app.ts"];
    writeIndex(evidenceDir, index);
    expectFail(gate(), /porcelainAtStart lists changes outside docs/);
  });

  it("a sha256 mismatch → FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    writeFile(evidenceDir, X_REPORT_PATH, JSON.stringify(xReport({ skippedParts: [] })) + " ");
    expectFail(gate(), /sha256 mismatch: w7x\/x-report\.json/);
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

  it("the masks apply to the real registry files at HEAD", () => {
    for (const [file, mask] of [[BOUNDARY_SCRIPT_PATH, maskBoundaryScript], [ARCHITECTURE_TEST_PATH, maskArchitectureBoundariesTest], [CONTEXTS_PATH, maskContexts]] as const) {
      const result = mask(fs.readFileSync(path.join(REPO, file), "utf8"));
      expect(result.ok, `${file}: ${"reason" in result ? result.reason : ""}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Docs wording check
// ---------------------------------------------------------------------------------------------------------------------

describe("W7-G Learning readiness gate — §M42 / closure wording check", () => {
  it("the fixture roadmap and closure pass in final mode; the real roadmap has no forbidden line", () => {
    expect(checkDocs(ROADMAP_OK, "# Wave 7\nGlobal SR merge: algorithm OPEN — default policy sr-merge-v1 implemented locally, W7-HUM-SR-MERGE-SIGNOFF pending\n", "final").findings).toEqual([]);
    expect(checkDocs(fs.readFileSync(path.join(REPO, "docs/architecture/MIGRATION_ROADMAP.md"), "utf8"), null, "full").findings).toEqual([]);
  });

  it.each([
    ["a §M42 'decided' line", ROADMAP_OK.replace("**LOCKED (requirements); ", "**LOCKED; merge algorithm is decided; "), null, /§M42 line .*SR merge algorithm/],
    ["a §M42 DECIDED status", ROADMAP_OK.replace("| **LOCKED (requirements); ", "| **DECIDED** "), null, /§M42 line/],
    ["a closure line calling the SR merge algorithm closed", ROADMAP_OK, "| Global SR merge | sr-merge-v1 | the algorithm is now closed |\n", /WAVE7_CLOSURE\.md line 1: marks the SR merge algorithm/],
    ["a 'GLK rule validated' closure line", ROADMAP_OK, "The GLK aggregation rule glk-baseline-v1 has been validated by the domain owner.\n", /GLK aggregation \/ split rule/],
    ["a §M19 'GLK rule decided' line", ROADMAP_OK.replace("combine per a documented aggregation rule", "the GLK aggregation rule is decided; combine per a documented aggregation rule"), null, /§M19 line/],
    ["a concept-progress rule marked validated", ROADMAP_OK, "prep-concept-progress-v1 is validated (W7-HUM-PREP-CONCEPT-RULE-SIGNOFF done)\n", /concept-progress rule/],
    ["a §M18.4 split rule marked VALIDATED", ROADMAP_OK.replace("- 1:many per a documented split rule", "- 1:many per a documented split rule VALIDATED"), null, /§M18\.4 line/],
  ])("%s → FAIL", (_label, roadmap, closure, pattern) => {
    const docs = checkDocs(roadmap, closure, "full");
    expect(docs.findings.join("\n")).toMatch(pattern);
    writeCompleteEvidence(evidenceDir);
    const report = gate({ roadmap, closure });
    expect(report.verdict).toBe("FAIL");
    expect(report.docs?.findings.join("\n")).toMatch(pattern);
  });

  it("final (--docs-only) mode requires the exact §M42 wording and WAVE7_CLOSURE.md", () => {
    const roadmapWithoutWording = ROADMAP_OK.replace(M42_REQUIRED_WORDING, "algorithm OPEN — domain / runbook decision (M20.2)");
    expect(checkDocs(roadmapWithoutWording, "# Wave 7\n", "final").findings.join("\n")).toMatch(/does not read exactly/);
    expect(checkDocs(ROADMAP_OK, null, "final").findings.join("\n")).toMatch(/WAVE7_CLOSURE\.md is missing/);
    expect(checkDocs(roadmapWithoutWording, null, "full").findings).toEqual([]);
  });

  it("negated and requirement wording is not a 'decided' claim", () => {
    expect(marksDecided("**the algorithm itself is NOT chosen by Phase 15** — no `min` rule is selected")).toBe(false);
    expect(marksDecided("combine per a documented aggregation rule (a domain decision, validated pre-Wave-7)")).toBe(false);
    expect(marksDecided("glk-baseline-v1 is not validated; W7-HUM-GLK-RULE-SIGNOFF pending")).toBe(false);
    expect(marksDecided("the merge algorithm was chosen")).toBe(true);
    expect(marksDecided("W7-HUM-SR-MERGE-SIGNOFF: done")).toBe(true);
    expect(marksDecided("algorithm OPEN — default policy sr-merge-v1 implemented locally, W7-HUM-SR-MERGE-SIGNOFF pending")).toBe(false);
    expect(marksDecided("the GLK rule must be validated by the domain owner")).toBe(false);
    expect(marksDecided("W7-HUM-GLK-RULE-SIGNOFF stays open until the GLK rule is validated")).toBe(false);
    expect(marksDecided("the SR merge algorithm is OPEN, not decided")).toBe(false);
    expect(marksDecided("GLK rule isn't validated")).toBe(false);
    expect(marksDecided("GLK contributors resolved through the mapping fan-in")).toBe(false);
    expect(marksDecided("concept-progress for the selected preparation")).toBe(false);
    // a wrapped requirement sentence: the condition sits on the next line
    expect(marksDecided("mapped concept per a documented split rule (a domain decision, validated", "  before Wave 7).")).toBe(false);
  });

  it.each([
    "GLK rule validated",
    "GLK rule validated by the domain owner",
    "GLK rule: validated",
    "SR merge algorithm: decided",
    "SR merge algorithm: decided (sr-merge-v1)",
    "| §M20.2 Global SR merge | DONE | merge algorithm decided |",
    "| Global SR merge | sr-merge-v1 | Decided |",
    "| Global SR merge | sr-merge-v1 | CLOSED |",
    "| GLK aggregation rule | glk-baseline-v1 | Validated by the domain owner (2026-11-20) |",
    "Global SR merge — closed",
    "sr-merge-v1 adopted as the decided algorithm",
    "prep-concept-progress-v1 signed off by the domain owner",
    "The GLK aggregation rule, which has no open questions, is validated.",
    "The GLK aggregation rule, with no open objections, is validated.",
    "The merge algorithm (no longer a default) is decided.",
    "| Global SR merge | sr-merge-v1 | RESOLVED |",
  ])("verbless / table / negation-elsewhere claim %j → marks decided", (line) => {
    expect(marksDecided(line)).toBe(true);
  });

  it.each([
    ["| Global SR merge | sr-merge-v1 | Decided |", /SR merge algorithm/],
    ["| GLK aggregation rule | glk-baseline-v1 | Validated by the domain owner (2026-11-20) |", /GLK aggregation \/ split rule/],
    ["SR merge algorithm: decided (sr-merge-v1)", /SR merge algorithm/],
    ["prep-concept-progress-v1 signed off by the domain owner", /concept-progress rule/],
  ])("closure line %j → default run and --docs-only both FAIL", (line, pattern) => {
    const closure = `# Wave 7\nGlobal SR merge: ${M42_REQUIRED_WORDING}\n${line}\n`;
    expect(checkDocs(ROADMAP_OK, closure, "full").findings.join("\n")).toMatch(pattern);
    expect(checkDocs(ROADMAP_OK, closure, "final").findings.join("\n")).toMatch(pattern);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// collect-evidence
// ---------------------------------------------------------------------------------------------------------------------

describe("W7-G collect-evidence", () => {
  const URL = "postgresql://postgres:secret@127.0.0.1:54371/postgres";

  it("sets the lane variables only on the live-PG commands, W7_X_EVIDENCE_DIR only on W7-X, and strips every other W7_* variable", () => {
    const plan = buildEvidencePlan({ evidenceDir: path.join(tmp, "ev"), livePgUrl: URL, parentEnv: { PATH: "p", W7_STRAY: "x", [LIVE_PG_URL_VAR]: "leak" } });
    expect(plan[0]!.name).toBe(SPRING_COMMAND_NAME);
    for (const command of plan) {
      const spec = VITEST_EVIDENCE.find((s) => s.name === command.name);
      expect(command.env.W7_STRAY).toBeUndefined();
      expect(command.env.PATH).toBe("p");
      expect(LIVE_PG_URL_VAR in command.env).toBe(spec?.livePg === true);
      expect(LIVE_PG_REQUIRED_VAR in command.env).toBe(spec?.livePg === true);
      expect(X_EVIDENCE_DIR_VAR in command.env).toBe(spec?.xEvidence === true);
      if (spec?.livePg) expect(command.livePgHostPort).toBe("127.0.0.1:54371");
    }
    expect(VITEST_EVIDENCE.filter((s) => s.livePg).map((s) => s.name)).toEqual([
      "learning-baseline.live-pg",
      "w7-progress-read-golden",
      "learning-fact-producer.live-pg",
      "platform-outbox-relay.live-pg",
      "w7-progress-fence",
      "w7-topic-reference-census",
      "w7-topic-concept-worksheet",
    ]);
    expect(plan.find((c) => c.name === "w7-learning-shadow-e2e")!.env[X_EVIDENCE_DIR_VAR]).toBe(path.join(tmp, "ev", "w7x"));
  });

  it("every listed test file that gates a describe on W7_LIVE_PG_REQUIRED is a live-PG command (else its PG17 half skips and the real gate fails)", () => {
    for (const spec of VITEST_EVIDENCE) {
      const abs = path.join(REPO, ...spec.file.split("/"));
      if (!fs.existsSync(abs)) continue; // a sibling file not written yet (W7-X); collect-evidence refuses to start without it
      const gatesOnLane = /W7_LIVE_PG_REQUIRED/.test(fs.readFileSync(abs, "utf8"));
      expect({ name: spec.name, livePg: spec.livePg === true }).toEqual({ name: spec.name, livePg: gatesOnLane });
    }
  });

  it("refuses a non-local live-PG URL and names W7_* variables of an env file", () => {
    expect(() => buildEvidencePlan({ evidenceDir: tmp, livePgUrl: "postgresql://u:p@db.example.com:5432/x", parentEnv: {} })).toThrow(/non-local host/);
    expect(w7VariablesDefinedIn("A=1\nW7_PROGRESS_LIVE_PG_URL=x\nexport W7_OTHER=2\n")).toEqual(["W7_OTHER", "W7_PROGRESS_LIVE_PG_URL"]);
  });

  it("classifies W7-X files: its report by name, K reports by schema", () => {
    expect(classifyXFile(X_REPORT_PATH, "{}")).toBe("x-report");
    expect(classifyXFile("w7x/k-live-clean.json", kReport({ learners: [{ userId: uuid(1) }] }))).toBe("parity-report");
    expect(classifyXFile("w7x/other.json", "{}")).toBe("artifact");
  });

  it("the default evidence dir is git-ignored build output", () => {
    expect(EVIDENCE_DIR_REL).toMatch(/^services\/spring-platform\/platform-app\/target\//);
  });

  function deps(repoRoot: string, porcelain: string[][], runner: CollectDeps["run"]): CollectDeps {
    let call = 0;
    return {
      repoRoot,
      evidenceDir: path.join(repoRoot, "services/spring-platform/platform-app/target/w7-evidence"),
      gitHead: () => EVIDENCE_COMMIT,
      gitPorcelain: () => porcelain[Math.min(call++, porcelain.length - 1)]!,
      gitShow: (_rev, file) => (file === BOUNDARY_SCRIPT_PATH ? BOUNDARY_BASE : file === CONTEXTS_PATH ? CONTEXTS_BASE : null),
      run: runner,
      now: () => "2026-11-18T00:00:00.000Z",
      log: () => {},
    };
  }

  function fakeRepo(): string {
    const root = path.join(tmp, "repo");
    fs.mkdirSync(path.join(root, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(root, "scripts/spring.mjs"), "");
    return root;
  }

  const SPECS: VitestEvidenceSpec[] = [
    { name: "unit", file: "a.test.ts", producerSlice: "W7-P" },
    { name: "e2e", file: "b.test.ts", producerSlice: "W7-X", xEvidence: true },
  ];

  it("indexes logs, reports, the governance snapshot and W7-X's files; exit 0 on a clean run", async () => {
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
        fs.writeFileSync(path.join(command.env[X_EVIDENCE_DIR_VAR]!, "k-live-clean.json"), kReport({ learners: [{ userId: uuid(1) }] }));
      }
      return 0;
    });
    const { exitCode, index } = await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, d);
    expect(exitCode).toBe(0);
    const kinds = Object.fromEntries(index!.entries.map((e) => [e.path, e.kind]));
    expect(kinds).toMatchObject({
      [GOVERNANCE_STATE_PATH]: "governance",
      "spring/spring-test.log": "log",
      "vitest/unit.json": "vitest-json",
      "vitest/unit.log": "log",
      "vitest/e2e.log": "log",
      [X_REPORT_PATH]: "x-report",
      "w7x/k-live-clean.json": "parity-report",
    });
    const governance = JSON.parse(fs.readFileSync(path.join(d.evidenceDir, GOVERNANCE_STATE_PATH), "utf8")) as { migrationGovernance: Record<string, unknown>; problems: string[] };
    expect(governance.migrationGovernance.learning).toEqual({ migrationState: "LEGACY_AUTHORITY" });
    expect(governance.problems).toEqual([]);
    expect(fs.existsSync(path.join(d.evidenceDir, INDEX_FILE_NAME))).toBe(true);
  });

  it("a failing command or a dirty end porcelain → exit 1 (index still written)", async () => {
    const root = fakeRepo();
    for (const s of SPECS) writeFile(root, s.file, "");
    const failing = deps(root, [[], []], async (command, absLog) => {
      fs.writeFileSync(absLog, "x\n");
      return command.name === "unit" ? 1 : 0;
    });
    const res = await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, failing);
    expect(res.exitCode).toBe(1);
    expect(res.index?.commands.find((c) => c.name === "unit")?.exitCode).toBe(1);
    const dirty = deps(root, [[], [" M services/progress-api/src/app.ts"]], async (_c, absLog) => {
      fs.writeFileSync(absLog, "x\n");
      return 0;
    });
    expect((await collectEvidence({ livePgUrl: URL, parentEnv: {}, vitest: SPECS, springModules: [] }, dirty)).exitCode).toBe(1);
  });

  it.each([
    ["a dirty tree", [" M services/progress-api/src/app.ts"], URL, () => {}],
    ["a non-local URL", [], "postgresql://u:p@10.0.0.5/x", () => {}],
    ["a W7_* variable in .env.local", [], URL, (root: string) => fs.writeFileSync(path.join(root, ".env.local"), "W7_LIVE_PG_REQUIRED=1\n")],
    ["a missing cited test file", [], URL, (root: string) => fs.rmSync(path.join(root, "b.test.ts"))],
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

  it("cites every W7 slice's vitest files and the W3-F fence, one command per file", () => {
    const slices = new Set(VITEST_EVIDENCE.map((s) => s.producerSlice));
    for (const slice of ["W3-F", "W7-B", "W7-C", "W7-D1", "W7-D2", "W7-P", "W7-T", "W7-K", "W7-N", "W7-X"]) expect(slices.has(slice)).toBe(true);
    expect(new Set(VITEST_EVIDENCE.map((s) => s.file)).size).toBe(VITEST_EVIDENCE.length);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// V019 pin (prepared by W7-G; must be recomputed on the committed V019 at the R3 tail if V019 changed)
// ---------------------------------------------------------------------------------------------------------------------

describe("W7-G V019 pin", () => {
  it("MigrationHistoryImmutabilityTest pins V019 to the LF-normalised sha256 of the file in the tree", () => {
    const javaTest = fs.readFileSync(path.join(REPO, "services/spring-platform/platform-foundation/src/test/java/dev/kpssos/platform/foundation/migration/MigrationHistoryImmutabilityTest.java"), "utf8");
    const pin = /PINNED\.put\("V019__provision_learning\.sql", "([0-9a-f]{64})"\)/.exec(javaTest);
    expect(pin).not.toBeNull();
    const v019 = fs.readFileSync(path.join(REPO, "services/spring-platform/platform-foundation/src/main/resources/db/migration/V019__provision_learning.sql"), "utf8").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    expect(sha(v019)).toBe(pin![1]);
  });
});
