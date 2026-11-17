/**
 * W6-G (WAVE6_EXECUTION_BRIEF §4 "W6-G") — unit tests of the serving-readiness gate aggregator and the evidence-run
 * driver, on FIXTURE evidence only. The real evidence run (T16) and the gate's real run happen in the R3 tail; nothing
 * here runs Maven, vitest children or a database.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DELIVERY_PARITY_PATH,
  INDEX_FILE_NAME,
  LIVE_PG_REQUIRED_VAR,
  LIVE_PG_URL_VAR,
  SPRING_COMMAND_NAME,
  VITEST_EVIDENCE,
  buildEvidencePlan,
  collectEvidence,
  countsFor,
  laneVariablesDefinedIn,
  livePgHostPort,
  parseJUnitXml,
  porcelainOutsideDocs,
  sha256Hex,
  springXmlPath,
  vitestLogPath,
  vitestReportPath,
  type CollectDeps,
  type EvidenceEntry,
  type EvidenceIndex,
  type EvidenceKind,
  type PlannedCommand,
  type VitestEvidenceSpec,
} from "../../scripts/w6/collect-evidence";
import {
  ARCHITECTURE_TEST_PATH,
  BOUNDARY_SCRIPT_PATH,
  CONTEXTS_PATH,
  W5I_PARITY_TEST_SUFFIX,
  W5I_SKIPPED_MARKER,
  W6_GATE_ITEMS,
  evaluateServingReadinessGate,
  maskArchitectureBoundariesTest,
  maskBoundaryScript,
  maskContexts,
  realGit,
  type GateItemDefinition,
  type GateReport,
  type GitPort,
  type Requirement,
} from "../../scripts/w6/serving-readiness-gate";

const REPO = path.resolve(__dirname, "../..");
const EVIDENCE_COMMIT = "1111111111111111111111111111111111111111";
const HEAD_COMMIT = "2222222222222222222222222222222222222222";

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic registry sources (stable; the real files are checked separately below)
// ---------------------------------------------------------------------------------------------------------------------

const BOUNDARY_BASE = `import ts from "typescript";

export const migrationGovernance: Record<string, { label: string; migrationState: string; currentAuthority: string; notes: string }> = {
  "account-lifecycle": {
    label: "Account Lifecycle",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core profiles",
    notes: "Wave 2 LOCAL / DEV only.",
  },
  "knowledge-engine": {
    label: "Knowledge Engine",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core knowledge_engine schema",
    notes: "Authoring authority remains in Core.",
  },
  "question-bank": {
    label: "Question Bank",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core/content-era question material",
    notes: "Not bootstrapped.",
  },
  "content-delivery": {
    label: "Content Delivery",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "content-api with live Core Knowledge Engine dependency",
    notes: "Hardening has not begun.",
  },
};

export const dbConnectionOwnership = { core: ["DATABASE_URL"] };
`;

const CLOSURE_TITLE = "keeps the Wave 2 / Wave 3 governance notes truthful: local Spring work exists, authority has not moved";

const ARCH_BASE = `import { describe, expect, it } from "vitest";

describe("Architecture Boundaries & Anti-Corruption Layer Guards", () => {
  describe("M8 migration governance state machine", () => {
    it("does not fabricate target migration progress before Spring/Go target migration begins", () => {
      const targetAuthorityContexts: string[] = [];
      expect(targetAuthorityContexts).toEqual([]);
    });

    it("${CLOSURE_TITLE}", () => {
      const waves = [2, 3];
      expect(waves).toEqual([2, 3]);
    });

    it("keeps the runtime routing registry as an explicit subset of the canonical governance catalogue", () => {
      expect(1).toBeLessThan(2);
    });
  });

  describe("DB connection ownership audit", () => {
    it("assigns every known current DB identifier to exactly one runtime owner", () => {
      expect(true).toBe(true);
    });
  });
});
`;

const CONTEXTS_BASE = `/**
 * @fileoverview The migration context registry.
 */
export const MIGRATION_CONTEXTS = {
  // account lifecycle moves in Wave 2
  "account-lifecycle": { key: "account-lifecycle", targetProvisioned: false },
} as const;
`;

// ---------------------------------------------------------------------------------------------------------------------
// Fake git
// ---------------------------------------------------------------------------------------------------------------------

interface FakeGitState {
  commits: Record<string, Record<string, string>>;
  head: string;
  worktree: Record<string, string>;
  untracked: string[];
}

function baseFiles(): Record<string, string> {
  return {
    [BOUNDARY_SCRIPT_PATH]: BOUNDARY_BASE,
    [ARCHITECTURE_TEST_PATH]: ARCH_BASE,
    [CONTEXTS_PATH]: CONTEXTS_BASE,
    "docs/architecture/WAVE6_CLOSURE.md": "# Wave 6\n",
    "services/content-api/src/app.ts": "export const app = 1;\n",
  };
}

function diffMaps(a: Record<string, string>, b: Record<string, string>): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
}

function fakeGit(state: FakeGitState): GitPort {
  return {
    head: () => state.head,
    commitExists: (rev) => rev in state.commits,
    diffNames: (from, to) => {
      const base = state.commits[from];
      if (!base) return null;
      return diffMaps(base, to === null ? state.worktree : state.commits[to === "HEAD" ? state.head : to] ?? {});
    },
    untracked: () => [...state.untracked],
    show: (rev, file) => state.commits[rev === "HEAD" ? state.head : rev]?.[file] ?? null,
    readWorktree: (file) => state.worktree[file] ?? null,
  };
}

/** A repo whose HEAD = evidenceCommit + `headEdits`, and whose working tree = HEAD + `worktreeEdits`. */
function gitWith(headEdits: Record<string, string> = {}, worktreeEdits: Record<string, string> = {}, untracked: string[] = []): GitPort {
  const base = baseFiles();
  const head = { ...base, ...headEdits };
  const worktree = { ...head, ...worktreeEdits };
  for (const u of untracked) worktree[u] = worktree[u] ?? "untracked\n";
  const committedWorktree = Object.fromEntries(Object.entries(worktree).filter(([k]) => !untracked.includes(k)));
  return fakeGit({ commits: { [EVIDENCE_COMMIT]: base, [HEAD_COMMIT]: head }, head: HEAD_COMMIT, worktree: committedWorktree, untracked });
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixture evidence
// ---------------------------------------------------------------------------------------------------------------------

const STORE_SERVING_HEADER_TITLE = "legacy slug routes answer Cache-Control public, max-age=60 and x-content-generation";
const W5I_PARITY_TITLE = `the unwired shadow consumer drains every fact and ${W5I_PARITY_TEST_SUFFIX}`;

/** The shape of W6-P's `DeliveryParityReport` (services/content-api/src/parity/delivery-parity.ts), reduced. */
function parityReport(status: "CLEAN" | "FINDINGS", findings: unknown[]): string {
  return JSON.stringify({ reportVersion: 1, status, counts: { readyMaterialized: 3, held: 0, baseline: 0, findings: findings.length }, findings, held: [], known: [] });
}
const PARITY_CLEAN = parityReport("CLEAN", []);

function vitestJson(spec: VitestEvidenceSpec, override: Partial<Record<string, unknown>> = {}, titles?: string[]): string {
  const names = titles ?? ["first case", "second case", ...(spec.name === "store-serving" ? [STORE_SERVING_HEADER_TITLE] : []), ...(spec.name === "w5-ke-shadow-e2e" ? [W5I_PARITY_TITLE] : [])];
  const assertionResults = names.map((title) => ({ ancestorTitles: [spec.name], fullName: `${spec.name} ${title}`, status: "passed", title, failureMessages: [] }));
  return JSON.stringify({
    numTotalTestSuites: 1,
    numPassedTestSuites: 1,
    numFailedTestSuites: 0,
    numPendingTestSuites: 0,
    numTotalTests: assertionResults.length,
    numPassedTests: assertionResults.length,
    numFailedTests: 0,
    numPendingTests: 0,
    numTodoTests: 0,
    success: true,
    testResults: [{ name: `C:/Projects/KPSS-OS/${spec.file}`, status: "passed", message: "", assertionResults }],
    ...override,
  });
}

interface XmlCase {
  name: string;
  outcome?: "passed" | "failed" | "skipped" | "error";
}

function junitXml(fqcn: string, cases: XmlCase[]): string {
  const failures = cases.filter((c) => c.outcome === "failed").length;
  const errors = cases.filter((c) => c.outcome === "error").length;
  const skipped = cases.filter((c) => c.outcome === "skipped").length;
  const body = cases
    .map((c) => {
      const child = c.outcome === "failed" ? `<failure message="boom" type="AssertionError"><![CDATA[stack]]></failure>` : c.outcome === "error" ? `<error message="x"/>` : c.outcome === "skipped" ? `<skipped message="assumption"/>` : "";
      return child ? `  <testcase name="${c.name}" classname="${fqcn}" time="0.1">${child}</testcase>` : `  <testcase name="${c.name}" classname="${fqcn}" time="0.1"/>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuite xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" version="3.0.2" name="${fqcn}" time="1.0" tests="${cases.length}" errors="${errors}" skipped="${skipped}" failures="${failures}" flakes="0">
  <properties><property name="java.version" value="21"/></properties>
${body}
  <system-out><![CDATA[<testcase name="fakeFromLog" classname="${fqcn}"/>]]></system-out>
</testsuite>
`;
}

type JUnitRequirement = Extract<Requirement, { kind: "junit-class" | "junit-case" }>;

/** Every XML file the W6 items cite, with the methods each must contain. */
function requiredXml(): Map<string, { fqcn: string; methods: string[] }> {
  const out = new Map<string, { fqcn: string; methods: string[] }>();
  for (const item of W6_GATE_ITEMS) {
    for (const req of item.requirements) {
      if (req.kind !== "junit-class" && req.kind !== "junit-case") continue;
      const r = req as JUnitRequirement;
      const rel = springXmlPath(r.module, r.report, r.fqcn);
      const current = out.get(rel) ?? { fqcn: r.fqcn, methods: ["baselineCase"] };
      if (r.kind === "junit-case" && !current.methods.includes(r.method)) current.methods.push(r.method);
      out.set(rel, current);
    }
  }
  return out;
}

function kindOf(rel: string): EvidenceKind {
  if (rel === DELIVERY_PARITY_PATH) return "delivery-parity";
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

/** Writes a complete, passing evidence set + index into `dir`. */
function writeCompleteEvidence(dir: string): EvidenceIndex {
  const entries: EvidenceEntry[] = [];
  for (const spec of VITEST_EVIDENCE) {
    writeFile(dir, vitestReportPath(spec.name), vitestJson(spec));
    writeFile(dir, vitestLogPath(spec.name), ` RUN  v4\n ✓ ${spec.file}\n`);
    entries.push(entryFor(dir, vitestReportPath(spec.name), { command: spec.name, exitCode: 0 }));
    entries.push(entryFor(dir, vitestLogPath(spec.name), { command: spec.name, exitCode: 0 }));
  }
  for (const [rel, { fqcn, methods }] of requiredXml()) {
    writeFile(dir, rel, junitXml(fqcn, methods.map((name) => ({ name }))));
    entries.push(entryFor(dir, rel));
  }
  writeFile(dir, DELIVERY_PARITY_PATH, PARITY_CLEAN);
  entries.push(entryFor(dir, DELIVERY_PARITY_PATH));
  writeFile(dir, "spring/spring-test.log", "[INFO] BUILD SUCCESS\n");
  entries.push(entryFor(dir, "spring/spring-test.log", { command: SPRING_COMMAND_NAME, exitCode: 0 }));
  entries.sort((a, b) => (a.path < b.path ? -1 : 1));
  const index: EvidenceIndex = {
    indexVersion: 1,
    evidenceCommit: EVIDENCE_COMMIT,
    porcelainAtStart: [" M docs/architecture/WAVE6_CLOSURE.md"],
    porcelainAtEnd: [" M docs/architecture/WAVE6_CLOSURE.md"],
    startedAt: "2026-11-18T00:00:00.000Z",
    finishedAt: "2026-11-18T01:00:00.000Z",
    commands: [{ name: SPRING_COMMAND_NAME, producerSlice: "W6 (spring suite)", exitCode: 0, log: "spring/spring-test.log" }, ...VITEST_EVIDENCE.map((s) => ({ name: s.name, producerSlice: s.producerSlice, exitCode: 0, log: vitestLogPath(s.name) }))],
    entries,
  };
  writeIndex(dir, index);
  return index;
}

/** Rewrites an evidence file and re-indexes it (sha + counts consistent: the content itself is what fails). */
function replaceEvidence(dir: string, rel: string, text: string, extra: Partial<EvidenceEntry> = {}): void {
  writeFile(dir, rel, text);
  const index = readIndex(dir);
  const old = index.entries.find((e) => e.path === rel);
  index.entries = index.entries.map((e) => (e.path === rel ? entryFor(dir, rel, { command: old?.command, exitCode: old?.exitCode, ...extra }) : e));
  writeIndex(dir, index);
}

function dropFromIndex(dir: string, rel: string): void {
  const index = readIndex(dir);
  index.entries = index.entries.filter((e) => e.path !== rel);
  writeIndex(dir, index);
}

function requirementPathOf(req: Requirement): string {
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

function specNamed(name: string): VitestEvidenceSpec {
  const spec = VITEST_EVIDENCE.find((s) => s.name === name);
  if (!spec) throw new Error(`no spec ${name}`);
  return spec;
}

function item(report: GateReport, id: string) {
  const found = report.items.find((i) => i.id === id);
  if (!found) throw new Error(`no item ${id}`);
  return found;
}

let tmp: string;
let evidenceDir: string;
let indexPath: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "w6g-"));
  evidenceDir = path.join(tmp, "w6-evidence");
  fs.mkdirSync(evidenceDir, { recursive: true });
  indexPath = path.join(evidenceDir, INDEX_FILE_NAME);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function gate(git: GitPort = gitWith(), items?: readonly GateItemDefinition[]): GateReport {
  return evaluateServingReadinessGate({ indexPath, git, items });
}

// ---------------------------------------------------------------------------------------------------------------------
// Gate items
// ---------------------------------------------------------------------------------------------------------------------

describe("W6-G serving-readiness gate — items", () => {
  it("complete, current evidence → PASS (Assessment item NOT_REQUIRED_IN_W6 with its D-W6-3 reason)", () => {
    writeCompleteEvidence(evidenceDir);
    const report = gate();
    expect(report.identity).toEqual({ current: true, reasons: [] });
    expect(report.failedItems).toEqual([]);
    expect(report.verdict).toBe("PASS");
    expect(report.step5Declarable).toBe(true);
    expect(report.evidenceCommit).toBe(EVIDENCE_COMMIT);
    expect(report.headCommit).toBe(HEAD_COMMIT);
    expect(report.indexSha256).toBe(sha256Hex(fs.readFileSync(indexPath)));
    expect(report.items.map((i) => [i.id, i.status])).toEqual([
      ["immutable-published-version-contract", "PASS"],
      ["step-1-generation-read-model", "PASS"],
      ["delivery-ready-materialization", "PASS"],
      ["step-3-version-keyed-serving", "PASS"],
      ["serves-without-live-authoring-db", "PASS"],
      ["assessment-secure-artifact-path", "NOT_REQUIRED_IN_W6"],
      ["keeps-serving-during-outage", "PASS"],
      ["publication-output-parity", "PASS"],
      ["rollback-previous-generation", "PASS"],
    ]);
    expect(item(report, "assessment-secure-artifact-path").reason).toMatch(/D-W6-3/);
    for (const i of report.items) expect(i.evidence.length).toBeGreaterThan(0);
  });

  it("covers the six §M16 readiness items plus explicit step 1, step 3 and Rollback items; steps 2 and 4 map to one readiness item each", () => {
    const roadmaps = W6_GATE_ITEMS.map((i) => i.roadmap);
    expect(roadmaps.filter((r) => r.startsWith("§M16 readiness:"))).toHaveLength(6);
    expect(roadmaps.filter((r) => /step 2/.test(r))).toEqual(["§M16 readiness: delivery-ready materialization = step 2"]);
    expect(roadmaps.filter((r) => /step 4/.test(r))).toEqual(["§M16 readiness: keeps serving during an authoring outage = step 4"]);
    expect(roadmaps).toContain("§M16 step 1");
    expect(roadmaps).toContain("§M16 step 3");
    expect(roadmaps).toContain("§M16 Rollback row");
  });

  const pairs = W6_GATE_ITEMS.flatMap((def) => def.requirements.map((req) => ({ id: def.id, req, rel: requirementPathOf(req), label: req.kind === "junit-case" ? `${req.fqcn.split(".").pop()}#${req.method}` : requirementPathOf(req) })));

  it.each(pairs)("missing evidence $label → $id FAILs (named)", ({ id, rel }) => {
    writeCompleteEvidence(evidenceDir);
    dropFromIndex(evidenceDir, rel);
    fs.rmSync(path.join(evidenceDir, ...rel.split("/")));
    const report = gate();
    expect(report.verdict).toBe("FAIL");
    expect(report.failedItems).toContain(id);
    expect(item(report, id).status).toBe("FAIL");
    expect(item(report, id).reason).toContain(rel);
  });

  it.each(pairs.filter((p) => p.req.kind === "junit-case"))("XML without the test case $label → $id FAILs", ({ id, req, rel }) => {
    writeCompleteEvidence(evidenceDir);
    const r = req as Extract<Requirement, { kind: "junit-case" }>;
    const { fqcn, methods } = requiredXml().get(rel)!;
    replaceEvidence(evidenceDir, rel, junitXml(fqcn, methods.filter((m) => m !== r.method).map((name) => ({ name }))));
    const report = gate();
    expect(item(report, id).status).toBe("FAIL");
    expect(item(report, id).reason).toContain(`#${r.method} is not present`);
  });

  it.each(pairs.filter((p) => p.req.kind === "junit-case"))("XML with the test case $label failed → $id FAILs", ({ id, req, rel }) => {
    writeCompleteEvidence(evidenceDir);
    const r = req as Extract<Requirement, { kind: "junit-case" }>;
    const { fqcn, methods } = requiredXml().get(rel)!;
    replaceEvidence(evidenceDir, rel, junitXml(fqcn, methods.map((name) => ({ name, outcome: name === r.method ? ("failed" as const) : ("passed" as const) }))));
    expect(item(gate(), id).status).toBe("FAIL");
  });

  it("names step 3 for a missing delivery-routes / delivery-cache-headers report or a store-serving report without the legacy-route header test", () => {
    for (const name of ["delivery-routes", "delivery-cache-headers"]) {
      writeCompleteEvidence(evidenceDir);
      dropFromIndex(evidenceDir, vitestReportPath(name));
      expect(gate().failedItems).toEqual(["step-3-version-keyed-serving"]);
    }
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("store-serving"), vitestJson(specNamed("store-serving"), {}, ["tampered artifact → readiness 503", "never an empty catalog"]));
    const report = gate();
    expect(report.failedItems).toEqual(["step-3-version-keyed-serving"]);
    expect(item(report, "step-3-version-keyed-serving").reason).toMatch(/legacy-route header test/);
  });

  it("names Rollback, step 1, step 2 and step 4 for their missing entries", () => {
    const expectations: Array<[string, string]> = [
      [vitestReportPath("generation-rollback"), "rollback-previous-generation"],
      [vitestReportPath("generation-cli"), "rollback-previous-generation"],
      [vitestReportPath("no-study-content-data-import"), "step-1-generation-read-model"],
      [vitestReportPath("delivery-ready"), "delivery-ready-materialization"],
      [vitestReportPath("delivery-materializer"), "delivery-ready-materialization"],
      [vitestReportPath("platform-backbone-reader"), "delivery-ready-materialization"],
      [vitestReportPath("platform-backbone-reader.live-pg"), "delivery-ready-materialization"],
      [springXmlPath("platform-app", "failsafe", "dev.kpssos.platform.app.it.WaveSixPipelineHarnessIT"), "delivery-ready-materialization"],
    ];
    for (const [rel, id] of expectations) {
      writeCompleteEvidence(evidenceDir);
      dropFromIndex(evidenceDir, rel);
      expect(gate().failedItems, rel).toEqual([id]);
    }
    writeCompleteEvidence(evidenceDir);
    dropFromIndex(evidenceDir, vitestReportPath("delivery-outage"));
    expect(gate().failedItems).toEqual(["serves-without-live-authoring-db", "keeps-serving-during-outage"]);
    writeCompleteEvidence(evidenceDir);
    dropFromIndex(evidenceDir, vitestReportPath("content-api-no-db-fence"));
    expect(gate().failedItems).toEqual(["step-1-generation-read-model", "serves-without-live-authoring-db"]);
  });

  it("skipped evidence FAILs: a pending vitest test, numPendingTests on the live-PG lane, a skipped XML case", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("platform-backbone-reader.live-pg"), vitestJson(specNamed("platform-backbone-reader.live-pg"), { numPendingTests: 1, numTotalTests: 3 }));
    let report = gate();
    expect(report.failedItems).toEqual(["delivery-ready-materialization"]);
    expect(item(report, "delivery-ready-materialization").reason).toMatch(/numPendingTests = 1/);

    writeCompleteEvidence(evidenceDir);
    const spec = specNamed("generation-rollback");
    const skipped = JSON.parse(vitestJson(spec)) as { testResults: Array<{ assertionResults: Array<{ status: string }> }>; numPendingTests: number };
    skipped.testResults[0]!.assertionResults[0]!.status = "skipped";
    skipped.numPendingTests = 1;
    replaceEvidence(evidenceDir, vitestReportPath(spec.name), JSON.stringify(skipped));
    expect(gate().failedItems).toEqual(["rollback-previous-generation"]);

    writeCompleteEvidence(evidenceDir);
    const rel = springXmlPath("platform-knowledge-engine", "failsafe", "dev.kpssos.platform.knowledgeengine.KnowledgeEnginePrivilegeIT");
    replaceEvidence(evidenceDir, rel, junitXml("dev.kpssos.platform.knowledgeengine.KnowledgeEnginePrivilegeIT", [{ name: "a" }, { name: "b", outcome: "skipped" }]));
    report = gate();
    expect(report.failedItems).toEqual(["immutable-published-version-contract"]);
    expect(item(report, "immutable-published-version-contract").reason).toMatch(/skipped = 1/);
  });

  it("failed evidence FAILs: a failing vitest file, a suite that did not load, zero tests, a failing / erroring XML class", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("delivery-routes"), vitestJson(specNamed("delivery-routes"), { numFailedTests: 1, success: false }));
    expect(gate().failedItems).toEqual(["step-3-version-keyed-serving"]);

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("delivery-routes"), vitestJson(specNamed("delivery-routes"), { numFailedTestSuites: 1, numTotalTests: 0, success: false }, []));
    expect(gate().failedItems).toEqual(["step-3-version-keyed-serving"]);

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("generation-cli"), vitestJson(specNamed("generation-cli"), {}, []));
    expect(item(gate(), "rollback-previous-generation").reason).toMatch(/tests = 0/);

    const fqcn = "dev.kpssos.platform.questionbank.QuestionBankPrivilegeIT";
    for (const outcome of ["failed", "error"] as const) {
      writeCompleteEvidence(evidenceDir);
      replaceEvidence(evidenceDir, springXmlPath("platform-question-bank", "failsafe", fqcn), junitXml(fqcn, [{ name: "a" }, { name: "b", outcome }]));
      expect(gate().failedItems).toEqual(["immutable-published-version-contract"]);
    }
  });

  it("a cited vitest command that exited non-zero, or a non-zero evidence command, FAILs", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("delivery-outage"), vitestJson(specNamed("delivery-outage")), { exitCode: 1 });
    expect(gate().failedItems).toContain("keeps-serving-during-outage");

    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.commands[0]!.exitCode = 1;
    writeIndex(evidenceDir, index);
    const report = gate();
    expect(report.verdict).toBe("FAIL");
    expect(report.identity.reasons.join(" ")).toMatch(/spring-test exited 1/);
  });

  it("unindexed evidence is never read: a file present on disk but absent from the index FAILs its item", () => {
    writeCompleteEvidence(evidenceDir);
    dropFromIndex(evidenceDir, vitestReportPath("generation-rollback"));
    expect(fs.existsSync(path.join(evidenceDir, "vitest", "generation-rollback.json"))).toBe(true);
    const report = gate();
    expect(report.failedItems).toEqual(["rollback-previous-generation"]);
    expect(item(report, "rollback-previous-generation").reason).toMatch(/not in evidence-index\.json/);
  });

  it("a sha256 mismatch (evidence changed after the run) or an indexed file deleted makes the evidence not current → every item FAILs", () => {
    writeCompleteEvidence(evidenceDir);
    fs.appendFileSync(path.join(evidenceDir, "vitest", "delivery-routes.json"), " ");
    let report = gate();
    expect(report.identity.current).toBe(false);
    expect(report.identity.reasons).toContain("sha256 mismatch: vitest/delivery-routes.json");
    expect(report.failedItems).toEqual(W6_GATE_ITEMS.map((i) => i.id));
    expect(item(report, "step-3-version-keyed-serving").findings.join(" ")).toMatch(/sha256 mismatch/);

    writeCompleteEvidence(evidenceDir);
    fs.rmSync(path.join(evidenceDir, "spring", "spring-test.log"));
    report = gate();
    expect(report.identity.reasons).toContain("indexed evidence file is missing: spring/spring-test.log");
    expect(report.verdict).toBe("FAIL");
  });

  it("index counts that disagree with the file, or a report of another test file, FAIL", () => {
    writeCompleteEvidence(evidenceDir);
    const index = readIndex(evidenceDir);
    index.entries = index.entries.map((e) => (e.path === vitestReportPath("generation-cli") ? { ...e, tests: 99 } : e));
    writeIndex(evidenceDir, index);
    expect(item(gate(), "rollback-previous-generation").reason).toMatch(/index counts/);

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("generation-cli"), vitestJson({ ...specNamed("generation-cli"), file: "services/content-api/src/__tests__/content-api.test.ts" }));
    expect(item(gate(), "rollback-previous-generation").reason).toMatch(/not \(only\)/);
  });

  it("an XML report of another class, or a test case only named inside captured output (CDATA), does not count", () => {
    writeCompleteEvidence(evidenceDir);
    const rel = springXmlPath("platform-app", "failsafe", "dev.kpssos.platform.app.it.WaveSixAuthoringOutageIT");
    replaceEvidence(evidenceDir, rel, junitXml("dev.kpssos.platform.app.it.SomethingElseIT", [{ name: "authoringOutageKeepsServing" }, { name: "authoringStallKeepsServing" }, { name: "materializerDownAndRollback" }]));
    expect(gate().failedItems).toEqual(["serves-without-live-authoring-db", "keeps-serving-during-outage", "rollback-previous-generation"]);

    const xml = junitXml("dev.kpssos.platform.app.it.WaveSixAuthoringOutageIT", [{ name: "authoringOutageKeepsServing" }]).replace(
      "<system-out><![CDATA[",
      '<system-out><![CDATA[<testcase name="materializerDownAndRollback" classname="dev.kpssos.platform.app.it.WaveSixAuthoringOutageIT"/>',
    );
    expect(parseJUnitXml(xml).cases.map((c) => c.name)).toEqual(["authoringOutageKeepsServing"]);
  });

  it("publication output parity FAILs on a non-CLEAN delivery-parity report, a SKIPPED W5-I log, or a missing W5-I parity test", () => {
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, DELIVERY_PARITY_PATH, parityReport("FINDINGS", [{ kind: "MISSING", key: "x" }]));
    let report = gate();
    expect(report.failedItems).toEqual(["publication-output-parity"]);
    expect(item(report, "publication-output-parity").reason).toMatch(/status is "FINDINGS", not "CLEAN"/);

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, DELIVERY_PARITY_PATH, parityReport("CLEAN", [{ kind: "MISSING", key: "x" }]));
    expect(gate().failedItems).toEqual(["publication-output-parity"]);

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, DELIVERY_PARITY_PATH, JSON.stringify({ status: "CLEAN" }));
    expect(item(gate(), "publication-output-parity").reason).toMatch(/no findings list/);

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestLogPath("w5-ke-shadow-e2e"), `${W5I_SKIPPED_MARKER}: no KE classpath record\n`);
    report = gate();
    expect(report.failedItems).toEqual(["publication-output-parity"]);
    expect(item(report, "publication-output-parity").reason).toContain(W5I_SKIPPED_MARKER);

    // a log that holds no console-reporter output (json-only run) cannot prove the absence of the marker
    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestLogPath("w5-ke-shadow-e2e"), "JSON report written to /x/vitest/w5-ke-shadow-e2e.json\n");
    report = gate();
    expect(report.failedItems).toEqual(["publication-output-parity"]);
    expect(item(report, "publication-output-parity").reason).toMatch(/never shows src\/test\/w5-ke-shadow-e2e\.test\.ts/);

    writeCompleteEvidence(evidenceDir);
    replaceEvidence(evidenceDir, vitestReportPath("w5-ke-shadow-e2e"), vitestJson(specNamed("w5-ke-shadow-e2e"), {}, ["Core emitted a gapless fact stream", "a re-run is deterministic"]));
    expect(gate().failedItems).toEqual(["publication-output-parity"]);

    writeCompleteEvidence(evidenceDir);
    dropFromIndex(evidenceDir, vitestLogPath("w5-ke-shadow-e2e"));
    expect(gate().failedItems).toEqual(["publication-output-parity"]);
  });

  it("the Assessment item is NOT_REQUIRED_IN_W6 only with its W6-Q evidence passing; a NOT_REQUIRED item needs a reason", () => {
    writeCompleteEvidence(evidenceDir);
    dropFromIndex(evidenceDir, springXmlPath("platform-question-bank", "failsafe", "dev.kpssos.platform.questionbank.derivation.SecurePlaneOutageIT"));
    expect(gate().failedItems).toEqual(["assessment-secure-artifact-path"]);

    writeCompleteEvidence(evidenceDir);
    const items: GateItemDefinition[] = W6_GATE_ITEMS.map((i) => (i.id === "assessment-secure-artifact-path" ? { ...i, notRequiredReason: "  " } : i));
    const report = gate(gitWith(), items);
    expect(report.failedItems).toEqual(["assessment-secure-artifact-path"]);
    expect(item(report, "assessment-secure-artifact-path").reason).toMatch(/NOT_REQUIRED_IN_W6 needs a reason/);
  });

  it("a dirty porcelainAtStart / porcelainAtEnd outside docs/** FAILs; docs-only porcelain stays current", () => {
    writeCompleteEvidence(evidenceDir);
    let index = readIndex(evidenceDir);
    index.porcelainAtStart = [" M docs/architecture/WAVE6_CLOSURE.md", "?? docs/notes/new.md"];
    writeIndex(evidenceDir, index);
    expect(gate().verdict).toBe("PASS");

    index = readIndex(evidenceDir);
    index.porcelainAtStart = [" M services/content-api/src/app.ts"];
    writeIndex(evidenceDir, index);
    let report = gate();
    expect(report.verdict).toBe("FAIL");
    expect(report.identity.reasons.join(" ")).toMatch(/porcelainAtStart lists changes outside docs/);
    expect(report.failedItems).toEqual(W6_GATE_ITEMS.map((i) => i.id));

    writeCompleteEvidence(evidenceDir);
    index = readIndex(evidenceDir);
    index.porcelainAtEnd = ["R  docs/a.md -> src/a.md"];
    writeIndex(evidenceDir, index);
    report = gate();
    expect(report.identity.reasons.join(" ")).toMatch(/porcelainAtEnd/);
  });

  it("a missing or malformed index, an unsafe entry path or a bad evidenceCommit FAILs", () => {
    let report = gate();
    expect(report.verdict).toBe("FAIL");
    expect(report.identity.reasons[0]).toMatch(/evidence-index\.json is missing/);

    writeCompleteEvidence(evidenceDir);
    let index = readIndex(evidenceDir);
    index.entries.push({ path: "../outside.json", sha256: "0".repeat(64), producerSlice: "x", kind: "artifact", tests: null, skipped: null, failures: null });
    writeIndex(evidenceDir, index);
    report = gate();
    expect(report.identity.reasons.join(" ")).toMatch(/unsafe index entry/);

    writeCompleteEvidence(evidenceDir);
    index = readIndex(evidenceDir);
    index.evidenceCommit = "HEAD";
    writeIndex(evidenceDir, index);
    expect(gate().identity.reasons.join(" ")).toMatch(/evidenceCommit is missing/);

    fs.writeFileSync(indexPath, "{not json");
    expect(gate().verdict).toBe("FAIL");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence identity ("stale")
// ---------------------------------------------------------------------------------------------------------------------

describe("W6-G serving-readiness gate — evidence identity", () => {
  beforeEach(() => {
    writeCompleteEvidence(evidenceDir);
  });

  const expectCurrent = (git: GitPort): GateReport => {
    const report = gate(git);
    expect(report.identity.reasons).toEqual([]);
    expect(report.verdict).toBe("PASS");
    return report;
  };
  const expectStale = (git: GitPort, pattern: RegExp): GateReport => {
    const report = gate(git);
    expect(report.identity.current).toBe(false);
    expect(report.identity.reasons.join(" | ")).toMatch(pattern);
    expect(report.failedItems).toEqual(W6_GATE_ITEMS.map((i) => i.id));
    for (const i of report.items) expect(i.reason).toMatch(/^evidence not current: /);
    return report;
  };

  it("a doc-only (docs/** or *.md) diff after evidenceCommit stays current and is listed", () => {
    const report = expectCurrent(gitWith({ "docs/architecture/WAVE6_CLOSURE.md": "# Wave 6 — PASS\n", "services/content-api/README.md": "x\n" }, { "docs/architecture/MIGRATION_ROADMAP.md": "y\n" }));
    expect(report.postEvidenceDiff).toEqual(["docs/architecture/MIGRATION_ROADMAP.md", "docs/architecture/WAVE6_CLOSURE.md", "services/content-api/README.md"]);
  });

  it("any other committed, uncommitted or untracked change is stale", () => {
    expectStale(gitWith({ "services/content-api/src/app.ts": "export const app = 2;\n" }), /outside docs\/\*\*.*services\/content-api\/src\/app\.ts/);
    expectStale(gitWith({}, { "services/content-api/src/app.ts": "export const app = 3;\n" }), /services\/content-api\/src\/app\.ts/);
    expectStale(gitWith({}, {}, ["scripts/new-tool.ts"]), /scripts\/new-tool\.ts/);
  });

  it("an unknown evidenceCommit is stale", () => {
    const index = readIndex(evidenceDir);
    index.evidenceCommit = "3".repeat(40);
    writeIndex(evidenceDir, index);
    expectStale(gitWith(), /is not a commit of this repository/);
  });

  it("boundary script: editing notes / currentAuthority of the three W6 entries stays current", () => {
    const edited = BOUNDARY_BASE.replace('notes: "Authoring authority remains in Core."', 'notes: "Wave 5 Spring Knowledge Engine is built LOCAL / DEV only (non-authoritative); DEV_READY(5) is PASS."')
      .replace('currentAuthority: "content-api with live Core Knowledge Engine dependency"', 'currentAuthority: "content-api serving immutable generations (g0 baked from @kpss/study-content)"')
      .replace('notes: "Not bootstrapped."', 'notes:\n      "Question Bank " + "LOCAL / DEV only."');
    expect(edited).not.toBe(BOUNDARY_BASE);
    expectCurrent(gitWith({ [BOUNDARY_SCRIPT_PATH]: edited }));
    expectCurrent(gitWith({}, { [BOUNDARY_SCRIPT_PATH]: edited }));
  });

  it("boundary script: editing any other field (label, migrationState, another entry's notes, another export) is stale", () => {
    const edits = [
      BOUNDARY_BASE.replace('label: "Knowledge Engine"', 'label: "KE"'),
      BOUNDARY_BASE.replace(/("content-delivery": \{\n\s+label: "Content Delivery",\n\s+migrationState: )"LEGACY_AUTHORITY"/, '$1"TARGET_AUTHORITY"'),
      BOUNDARY_BASE.replace('notes: "Wave 2 LOCAL / DEV only."', 'notes: "Wave 2 changed."'),
      BOUNDARY_BASE.replace('core: ["DATABASE_URL"]', 'core: ["DATABASE_URL", "OTHER_DATABASE_URL"]'),
      BOUNDARY_BASE.replace('    notes: "Hardening has not begun.",\n', '    notes: "Hardening has not begun.",\n    extra: "x",\n'),
    ];
    for (const edited of edits) {
      expect(edited).not.toBe(BOUNDARY_BASE);
      expectStale(gitWith({ [BOUNDARY_SCRIPT_PATH]: edited }), /check-core-runtime-boundaries\.ts changed outside the W6-O-owned rows/);
    }
    expectStale(gitWith({ [BOUNDARY_SCRIPT_PATH]: BOUNDARY_BASE.replace('"question-bank": {', '"question-bank-renamed": {') }), /expected exactly one "question-bank" migrationGovernance entry/);
  });

  it("architecture test: an edit inside the closure-coupling it — incl. a retitle that still matches the locator — stays current", () => {
    const body = ARCH_BASE.replace("const waves = [2, 3];\n      expect(waves).toEqual([2, 3]);", "const waves = [2, 3, 5, 6];\n      // generalised by W6-O\n      expect(waves).toHaveLength(4);");
    expectCurrent(gitWith({ [ARCHITECTURE_TEST_PATH]: body }));
    const retitled = body.replace(CLOSURE_TITLE, "keeps the Wave 2 / 3 / 5 / 6 governance notes truthful: local Spring work exists, authority has not moved");
    expectCurrent(gitWith({ [ARCHITECTURE_TEST_PATH]: retitled }));
  });

  it("architecture test: an edit of the zero-TARGET_AUTHORITY assertion, of another it in the M8 describe or outside it is stale", () => {
    const edits = [
      ARCH_BASE.replace("expect(targetAuthorityContexts).toEqual([]);", "expect(targetAuthorityContexts.length).toBeGreaterThanOrEqual(0);"),
      ARCH_BASE.replace("expect(1).toBeLessThan(2);", "expect(1).toBeLessThan(3);"),
      ARCH_BASE.replace("expect(true).toBe(true);", "expect(false).toBe(false);"),
      ARCH_BASE.replace('describe("Architecture Boundaries & Anti-Corruption Layer Guards"', 'describe("Architecture Boundaries"'),
    ];
    for (const edited of edits) {
      expect(edited).not.toBe(ARCH_BASE);
      expectStale(gitWith({ [ARCHITECTURE_TEST_PATH]: edited }), /architecture-boundaries\.test\.ts changed outside the W6-O-owned rows/);
    }
  });

  it("architecture test: a retitle that no longer matches the locator, a second matching it, or a changed M8 describe title is stale", () => {
    expectStale(gitWith({ [ARCHITECTURE_TEST_PATH]: ARCH_BASE.replace(CLOSURE_TITLE, "keeps governance notes truthful") }), /found 0/);
    const second = ARCH_BASE.replace(
      '    it("keeps the runtime routing',
      '    it("keeps the Wave 6 governance notes truthful too", () => {\n      expect(6).toBe(6);\n    });\n\n    it("keeps the runtime routing',
    );
    expectStale(gitWith({ [ARCHITECTURE_TEST_PATH]: second }), /found 2/);
    expectStale(gitWith({ [ARCHITECTURE_TEST_PATH]: ARCH_BASE.replace('describe("M8 migration governance state machine"', 'describe("M8 governance state machine"') }), /expected exactly one describe\("M8 migration governance state machine"\), found 0/);
  });

  it("contexts.ts: a comment edit stays current, a code edit is stale", () => {
    expectCurrent(gitWith({ [CONTEXTS_PATH]: CONTEXTS_BASE.replace("// account lifecycle moves in Wave 2", "// account lifecycle: DEV_READY(2) PASS, CLOSED; content-delivery stays out (D-W6-10)") }));
    expectStale(gitWith({ [CONTEXTS_PATH]: CONTEXTS_BASE.replace("targetProvisioned: false", "targetProvisioned: true") }), /contexts\.ts changed outside the W6-O-owned rows/);
  });

  it("a registry file deleted after evidenceCommit is stale", () => {
    const base = baseFiles();
    const head = { ...base };
    delete head[CONTEXTS_PATH];
    expectStale(fakeGit({ commits: { [EVIDENCE_COMMIT]: base, [HEAD_COMMIT]: head }, head: HEAD_COMMIT, worktree: head, untracked: [] }), /contexts\.ts is missing in HEAD/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The masks on the real registry files, and the real git port
// ---------------------------------------------------------------------------------------------------------------------

describe("W6-G masks on the real registry files", () => {
  it("each real registry file masks (the locator finds exactly one closure-coupling it; the three governance entries exist)", () => {
    const read = (p: string) => fs.readFileSync(path.join(REPO, p), "utf8");
    const boundary = maskBoundaryScript(read(BOUNDARY_SCRIPT_PATH));
    expect(boundary.ok, boundary.ok ? "" : boundary.reason).toBe(true);
    const arch = maskArchitectureBoundariesTest(read(ARCHITECTURE_TEST_PATH));
    expect(arch.ok, arch.ok ? "" : arch.reason).toBe(true);
    if (arch.ok) {
      expect(arch.printed).toContain("does not fabricate target migration progress");
      expect(arch.printed).toContain("keeps the runtime routing registry");
      expect(arch.printed).not.toMatch(/keeps the Wave .* governance notes truthful/);
    }
    if (boundary.ok) expect(boundary.printed).toMatch(/"knowledge-engine": \{[^}]*currentAuthority: "",\s*notes: ""/);
    expect(maskContexts(read(CONTEXTS_PATH)).ok).toBe(true);
  });

  it("the real git port: docs and notes edits stay current, a code edit is stale (temp repository)", () => {
    writeCompleteEvidence(evidenceDir);
    const repo = path.join(tmp, "repo");
    fs.mkdirSync(repo);
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=w6g", "-c", "user.email=w6g@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: repo, encoding: "utf8" });
    git("init", "-q");
    for (const [rel, text] of Object.entries(baseFiles())) writeFile(repo, rel, text);
    git("add", "-A");
    git("commit", "-q", "-m", "evidence");
    const evidenceCommit = git("rev-parse", "HEAD").trim();
    const index = readIndex(evidenceDir);
    index.evidenceCommit = evidenceCommit;
    writeIndex(evidenceDir, index);

    writeFile(repo, "docs/architecture/WAVE6_CLOSURE.md", "# Wave 6 — PASS\n");
    writeFile(repo, BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE.replace('notes: "Hardening has not begun."', 'notes: "DEV_READY(6) is PASS."'));
    git("add", "-A");
    git("commit", "-q", "-m", "W6-O rows");
    writeFile(repo, "docs/notes.md", "draft\n");
    let report = evaluateServingReadinessGate({ indexPath, git: realGit(repo) });
    expect(report.identity.reasons).toEqual([]);
    expect(report.verdict).toBe("PASS");
    expect(report.postEvidenceDiff).toEqual(["docs/architecture/WAVE6_CLOSURE.md", "docs/notes.md", BOUNDARY_SCRIPT_PATH]);

    writeFile(repo, "services/content-api/src/app.ts", "export const app = 9;\n");
    report = evaluateServingReadinessGate({ indexPath, git: realGit(repo) });
    expect(report.verdict).toBe("FAIL");
    expect(report.identity.reasons.join(" ")).toMatch(/services\/content-api\/src\/app\.ts/);
  });

  it("the real git port: a code file renamed into docs/** or to *.md after evidenceCommit is stale (the removed path is seen)", () => {
    writeCompleteEvidence(evidenceDir);
    const repo = path.join(tmp, "repo-rename");
    fs.mkdirSync(repo);
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=w6g", "-c", "user.email=w6g@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", "-c", "diff.renames=true", ...args], { cwd: repo, encoding: "utf8" });
    git("init", "-q");
    for (const [rel, text] of Object.entries(baseFiles())) writeFile(repo, rel, text);
    writeFile(repo, "services/x/app.ts", "export const app = 1;\n// enough shared content for git rename detection\n".repeat(4));
    git("add", "-A");
    git("commit", "-q", "-m", "evidence");
    const evidenceCommit = git("rev-parse", "HEAD").trim();
    const index = readIndex(evidenceDir);
    index.evidenceCommit = evidenceCommit;
    writeIndex(evidenceDir, index);

    // committed rename into docs/** (with rename detection on, git would list only docs/app.ts)
    git("mv", "services/x/app.ts", "docs/app.ts");
    git("commit", "-q", "-m", "move into docs");
    let report = evaluateServingReadinessGate({ indexPath, git: realGit(repo) });
    expect(report.verdict).toBe("FAIL");
    expect(report.postEvidenceDiff).toEqual(["docs/app.ts", "services/x/app.ts"]);
    expect(report.identity.reasons.join(" ")).toMatch(/services\/x\/app\.ts/);

    // a further working-tree rename to a *.md name
    git("mv", "docs/app.ts", "services/x/app.md");
    report = evaluateServingReadinessGate({ indexPath, git: realGit(repo) });
    expect(report.verdict).toBe("FAIL");
    expect(report.postEvidenceDiff).toContain("services/x/app.ts");
    expect(report.identity.reasons.join(" ")).toMatch(/services\/x\/app\.ts/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// collect-evidence (fake runner; never runs Maven, vitest or a database)
// ---------------------------------------------------------------------------------------------------------------------

describe("W6-G collect-evidence", () => {
  const LIVE_URL = "postgresql://postgres:s3cret-pw@127.0.0.1:54371/w6_lane";

  it("pure helpers: porcelain outside docs, lane variables in env files, local-only live-PG URL (host:port, never credentials)", () => {
    expect(porcelainOutsideDocs([" M docs/a.md", "?? docs/b/c.md", 'R  docs/x.md -> "docs/y z.md"'])).toEqual([]);
    expect(porcelainOutsideDocs([" M docs/a.md", " M src/a.ts", "R  docs/x.md -> src/x.md"])).toEqual([" M src/a.ts", "R  docs/x.md -> src/x.md"]);
    expect(laneVariablesDefinedIn("A=1\n# W6_LIVE_PG_REQUIRED=1\nexport W6_CONTENT_DELIVERY_LIVE_PG_URL=postgres://x\n  W6_LIVE_PG_REQUIRED = 1\n")).toEqual([LIVE_PG_URL_VAR, LIVE_PG_REQUIRED_VAR].sort());
    expect(livePgHostPort(LIVE_URL)).toBe("127.0.0.1:54371");
    expect(livePgHostPort("postgres://u:p@localhost/db")).toBe("localhost:5432");
    for (const bad of [undefined, "", "not a url", "mysql://127.0.0.1/db", "postgresql://u:p@db.example.com:5432/x", "postgresql://u:p@127.0.0.1/x?host=evil"]) {
      expect(() => livePgHostPort(bad)).toThrow(/--live-pg-url refused/);
    }
    try {
      livePgHostPort("postgresql://u:topsecret@db.example.com/x");
    } catch (err) {
      expect(String(err)).not.toContain("topsecret");
    }
  });

  it("the plan: spring first, one vitest command per cited file with a console (verbose) reporter plus --reporter=json --outputFile.json, lane variables only in the live-PG command", () => {
    const plan = buildEvidencePlan({ evidenceDir: path.join(tmp, "ev"), livePgUrl: LIVE_URL, parentEnv: { PATH: "/bin", [LIVE_PG_REQUIRED_VAR]: "1", [LIVE_PG_URL_VAR]: "postgres://leak" } });
    expect(plan[0]).toMatchObject({ name: SPRING_COMMAND_NAME, args: ["scripts/spring.mjs", "test"], log: "spring/spring-test.log" });
    expect(plan.slice(1).map((c) => c.name)).toEqual(VITEST_EVIDENCE.map((s) => s.name));
    for (const command of plan) {
      const spec = VITEST_EVIDENCE.find((s) => s.name === command.name);
      if (spec?.livePg) {
        expect(command.env[LIVE_PG_REQUIRED_VAR]).toBe("1");
        expect(command.env[LIVE_PG_URL_VAR]).toBe(LIVE_URL);
        expect(command.livePgHostPort).toBe("127.0.0.1:54371");
      } else {
        expect(command.env).not.toHaveProperty(LIVE_PG_REQUIRED_VAR);
        expect(command.env).not.toHaveProperty(LIVE_PG_URL_VAR);
      }
      expect(command.env.PATH).toBe("/bin");
      if (spec) {
        expect(command.args.slice(0, 6)).toEqual(["node_modules/vitest/vitest.mjs", "run", spec.file, "--reporter=verbose", "--reporter=json", `--outputFile.json=${path.join(tmp, "ev", vitestReportPath(spec.name))}`]);
        // a json-only run would leave the log without test names or test console output (the W5-I SKIPPED scan would be vacuous)
        expect(command.args.filter((a) => a.startsWith("--reporter=") && a !== "--reporter=json").length).toBeGreaterThan(0);
        expect(command.args.some((a) => a.startsWith("--outputFile="))).toBe(false);
        expect(command.log).toBe(vitestLogPath(spec.name));
      }
    }
    expect(VITEST_EVIDENCE.filter((s) => s.livePg).map((s) => s.name)).toEqual(["platform-backbone-reader.live-pg"]);
    expect(new Set(VITEST_EVIDENCE.map((s) => s.name)).size).toBe(VITEST_EVIDENCE.length);
  });

  /** A temp "repo" with the cited files, a fake runner that writes complete passing evidence, and a fake git. */
  function fakeRepo(opts: { porcelainStart?: string[]; porcelainEnd?: string[]; failCommand?: string; envLocal?: string; vitest?: readonly VitestEvidenceSpec[] } = {}) {
    const root = path.join(tmp, "repo");
    const ev = path.join(root, "services/spring-platform/platform-app/target/w6-evidence");
    const specs = opts.vitest ?? VITEST_EVIDENCE;
    for (const spec of specs) writeFile(root, spec.file, "// test\n");
    writeFile(root, "scripts/spring.mjs", "// spring\n");
    if (opts.envLocal !== undefined) writeFile(root, ".env.local", opts.envLocal);
    // stale outputs of an earlier run that must not survive
    writeFile(root, "services/spring-platform/platform-app/target/failsafe-reports/TEST-dev.kpssos.platform.app.it.StaleIT.xml", junitXml("dev.kpssos.platform.app.it.StaleIT", [{ name: "old" }]));
    writeFile(ev, "stale-capture.json", "{}");
    const calls: PlannedCommand[] = [];
    let porcelainCalls = 0;
    const deps: CollectDeps = {
      repoRoot: root,
      evidenceDir: ev,
      gitHead: () => "a".repeat(40),
      gitPorcelain: () => (porcelainCalls++ === 0 ? opts.porcelainStart ?? [] : opts.porcelainEnd ?? []),
      run: async (command, absLog) => {
        calls.push(command);
        const logged = specs.find((s) => s.name === command.name);
        // what the verbose reporter prints: the file path of every case (spring: its own output)
        fs.writeFileSync(absLog, logged ? ` RUN  v4\n ✓ ${logged.file} > case\n` : `${command.name} output\n`);
        if (command.name === SPRING_COMMAND_NAME) {
          for (const [rel, { fqcn, methods }] of requiredXml()) {
            const [, module, reportDir, file] = rel.split("/");
            writeFile(root, `services/spring-platform/${module}/target/${reportDir}/${file}`, junitXml(fqcn, methods.map((name) => ({ name }))));
          }
          writeFile(ev, DELIVERY_PARITY_PATH, PARITY_CLEAN);
          writeFile(ev, "capture-a.json", "{\"a\":1}");
        } else {
          const spec = specs.find((s) => s.name === command.name)!;
          const out = command.args.find((a) => a.startsWith("--outputFile.json="))!.slice("--outputFile.json=".length);
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, vitestJson(spec));
        }
        return command.name === opts.failCommand ? 1 : 0;
      },
      now: () => "2026-11-18T00:00:00.000Z",
      log: () => undefined,
    };
    return { root, ev, deps, calls };
  }

  it("a complete fake run writes an index the gate accepts (PASS), removes stale outputs and records the lane as host:port only", async () => {
    const { root, ev, deps, calls } = fakeRepo({ porcelainStart: [" M docs/architecture/WAVE6_CLOSURE.md"], porcelainEnd: [" M docs/architecture/WAVE6_CLOSURE.md"] });
    const { exitCode, index } = await collectEvidence({ livePgUrl: LIVE_URL, parentEnv: { PATH: "/bin" } }, deps);
    expect(exitCode).toBe(0);
    expect(calls.map((c) => c.name)).toEqual([SPRING_COMMAND_NAME, ...VITEST_EVIDENCE.map((s) => s.name)]);
    expect(fs.existsSync(path.join(root, "services/spring-platform/platform-app/target/failsafe-reports/TEST-dev.kpssos.platform.app.it.StaleIT.xml"))).toBe(false);
    expect(fs.existsSync(path.join(ev, "stale-capture.json"))).toBe(false);
    const written = fs.readFileSync(path.join(ev, INDEX_FILE_NAME), "utf8");
    expect(written).not.toContain("s3cret-pw");
    expect(index!.evidenceCommit).toBe("a".repeat(40));
    expect(index!.entries.find((e) => e.path === vitestReportPath("platform-backbone-reader.live-pg"))?.livePgHostPort).toBe("127.0.0.1:54371");
    expect(index!.entries.find((e) => e.path === DELIVERY_PARITY_PATH)).toMatchObject({ kind: "delivery-parity", producerSlice: "W6-P" });
    expect(index!.entries.find((e) => e.path === "capture-a.json")).toMatchObject({ kind: "artifact", producerSlice: "W6-X" });
    expect(index!.entries.find((e) => e.path === vitestLogPath("w5-ke-shadow-e2e"))).toMatchObject({ kind: "log", producerSlice: "W5-I" });
    const outage = index!.entries.find((e) => e.path === springXmlPath("platform-app", "failsafe", "dev.kpssos.platform.app.it.WaveSixAuthoringOutageIT"));
    expect(outage).toMatchObject({ kind: "failsafe-xml", producerSlice: "W6-X", tests: 4, skipped: 0, failures: 0 });
    const paths = index!.entries.map((e) => e.path);
    expect(paths).toEqual([...paths].sort());

    const indexGit = fakeGit({ commits: { ["a".repeat(40)]: baseFiles() }, head: "a".repeat(40), worktree: baseFiles(), untracked: [] });
    const report = evaluateServingReadinessGate({ indexPath: path.join(ev, INDEX_FILE_NAME), git: indexGit });
    expect(report.identity.reasons).toEqual([]);
    expect(report.verdict).toBe("PASS");
  });

  it("refuses (exit 2, nothing run) on a dirty tree, a lane variable in .env.local, a bad live-PG URL, a missing cited file or an evidence dir outside target/", async () => {
    let repo = fakeRepo({ porcelainStart: [" M src/app.ts"] });
    expect((await collectEvidence({ livePgUrl: LIVE_URL, parentEnv: {} }, repo.deps)).exitCode).toBe(2);
    expect(repo.calls).toEqual([]);
    fs.rmSync(repo.root, { recursive: true, force: true });

    repo = fakeRepo({ envLocal: `OTHER=1\n${LIVE_PG_REQUIRED_VAR}=1\n` });
    expect((await collectEvidence({ livePgUrl: LIVE_URL, parentEnv: {} }, repo.deps)).exitCode).toBe(2);
    expect(repo.calls).toEqual([]);
    fs.rmSync(repo.root, { recursive: true, force: true });

    repo = fakeRepo();
    expect((await collectEvidence({ livePgUrl: "postgresql://u:p@db.example.com/x", parentEnv: {} }, repo.deps)).exitCode).toBe(2);
    expect((await collectEvidence({ livePgUrl: undefined, parentEnv: {} }, repo.deps)).exitCode).toBe(2);
    fs.rmSync(path.join(repo.root, VITEST_EVIDENCE[0]!.file));
    expect((await collectEvidence({ livePgUrl: LIVE_URL, parentEnv: {} }, repo.deps)).exitCode).toBe(2);
    expect(repo.calls).toEqual([]);
    fs.rmSync(repo.root, { recursive: true, force: true });

    repo = fakeRepo();
    const logs: string[] = [];
    const outside = { ...repo.deps, evidenceDir: path.join(repo.root, "evidence"), log: (m: string) => logs.push(m) };
    expect((await collectEvidence({ livePgUrl: LIVE_URL, parentEnv: {} }, outside)).exitCode).toBe(2);
    expect(logs.join(" ")).toMatch(/must be inside services\/spring-platform\/<module>\/target\//);
    expect(repo.calls).toEqual([]);
  });

  it("a failing command or a tree dirtied by the run exits 1, still writes the index, and the gate FAILs on it", async () => {
    let repo = fakeRepo({ failCommand: "delivery-routes" });
    let result = await collectEvidence({ livePgUrl: LIVE_URL, parentEnv: {} }, repo.deps);
    expect(result.exitCode).toBe(1);
    expect(result.index!.commands.find((c) => c.name === "delivery-routes")?.exitCode).toBe(1);
    const git = fakeGit({ commits: { ["a".repeat(40)]: baseFiles() }, head: "a".repeat(40), worktree: baseFiles(), untracked: [] });
    let report = evaluateServingReadinessGate({ indexPath: path.join(repo.ev, INDEX_FILE_NAME), git });
    expect(report.verdict).toBe("FAIL");
    expect(report.identity.reasons.join(" ")).toMatch(/delivery-routes exited 1/);
    fs.rmSync(repo.root, { recursive: true, force: true });

    repo = fakeRepo({ porcelainEnd: [" M services/content-api/generations/CURRENT.json"] });
    result = await collectEvidence({ livePgUrl: LIVE_URL, parentEnv: {} }, repo.deps);
    expect(result.exitCode).toBe(1);
    report = evaluateServingReadinessGate({ indexPath: path.join(repo.ev, INDEX_FILE_NAME), git });
    expect(report.identity.reasons.join(" ")).toMatch(/porcelainAtEnd lists changes outside docs/);
  });
});
