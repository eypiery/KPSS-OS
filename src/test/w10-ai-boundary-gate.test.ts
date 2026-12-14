/**
 * W10-G (WAVE10_EXECUTION_BRIEF §4 "W10-G", §5, §6) — the AI boundary readiness gate and evidence collector, on
 * synthetic evidence.
 *
 * The real run happens once in the Wave 10 tail; these tests prove that the gate FAILs / PASSes for the reasons the brief
 * names (all §5 exit-gate items, skipped > 0, missing logs/reports, stale commits, porcelain outside docs/**, AST masks
 * for W10-O's three registry files, and closure/roadmap wording rules), and that the collector isolates the live-PG
 * lane variables per command and writes an index the gate accepts.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BOUNDARIES_COMMAND,
  CONTRACTS_COMMAND,
  CURRICULUM_COMMAND,
  FULL_VITEST_COMMAND,
  INDEX_FILE_NAME,
  LIVE_PG_REQUIRED_VAR,
  LIVE_PG_URL_VAR,
  REPO_ROOT,
  W10_VITEST_EVIDENCE,
  buildEvidencePlan,
  collectEvidence,
  countsFor,
  preflight,
  sha256Hex,
  vitestLogPath,
  vitestReportPath,
  w10FileRecords,
  type CollectDeps,
  type EvidenceCommandRecord,
  type EvidenceEntry,
  type EvidenceKind,
  type PlannedCommand,
  type VitestEvidenceSpec,
} from "../../scripts/w10/collect-evidence";
import {
  ARCHITECTURE_TEST_PATH,
  BOUNDARY_SCRIPT_PATH,
  CLOSURE_PATH,
  CONTEXTS_PATH,
  REGISTRY_MASKS,
  ROADMAP_PATH,
  W10_GATE_ITEMS,
  checkDocs,
  checkPostEvidenceDiff,
  evaluateAiBoundaryGate,
  realGit,
  type GateItemDefinition,
  type GitPort,
} from "../../scripts/w10/ai-boundary-gate";

const EVIDENCE_COMMIT = "a".repeat(40);
const HEAD_COMMIT = "b".repeat(40);
const LANE_URL = "postgresql://postgres:postgres@127.0.0.1:54371/postgres";
const LANE = "127.0.0.1:54371";

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic evidence + docs
// ---------------------------------------------------------------------------------------------------------------------

type AssertionStatus = "passed" | "failed" | "skipped" | "todo";

function vitestJson(files: Array<{ file: string; statuses: AssertionStatus[]; status?: string }>, extra: { failedSuites?: number } = {}): string {
  const all = files.flatMap((f) => f.statuses);
  const failedSuites = extra.failedSuites ?? 0;
  return `${JSON.stringify({
    numTotalTests: all.length,
    numPassedTests: all.filter((s) => s === "passed").length,
    numFailedTests: all.filter((s) => s === "failed").length,
    numPendingTests: all.filter((s) => s === "skipped").length,
    numTodoTests: all.filter((s) => s === "todo").length,
    numFailedTestSuites: failedSuites,
    success: !all.includes("failed") && failedSuites === 0,
    testResults: files.map((f) => ({
      name: path.join("C:/Projects/KPSS-OS", f.file).replace(/\\/g, "/"),
      status: f.status ?? (f.statuses.includes("failed") ? "failed" : "passed"),
      assertionResults: f.statuses.map((status, i) => ({ title: `case ${i}`, fullName: `${f.file} case ${i}`, status })),
    })),
  })}\n`;
}

const VALID_ROADMAP = `# Migration Roadmap

## M24. Wave 10 — AI Boundary Hardening

AI stays Node. It is NOT rewritten into Spring. The migration is boundary hardening.
Local vs external (§M8.1). AI boundary hardening is DEV_READY-qualifiable with a local / mock / hermetic AI provider.
Live provider / model evaluation is EXTERNAL_CERTIFIED work and stays deferred.

## M42. Migration Decision Register

| Decision | Migration choice | Why | Alternative rejected | Prerequisite | Rollback implication | Status |
|---|---|---|---|---|---|---|
| AI | harden in place (Node); no rewrite; projection + owner Commands | §FTA21; AI owns no truth | rewrite AI into Spring (prohibited) | Wave 7/8/9 contracts | revert to the edge-context fan-out | **LOCKED** |

## M44. Completion Definition

- [ ] AI has no foreign-domain DB access; AI mutations route through owner Commands; retrieval is from published planes.
`;

const VALID_CLOSURE = `# Wave 10 — DEV_READY Closure Record

> **Wave 10 status: \`DEV_READY\` — PASS (2026-11-20).** Local qualification only (\`DEV_READY(10)\`), non-authoritative, never \`EXTERNAL_CERTIFIED(10)\`.
> Every proof uses fake providers and local services only. Core orchestration stays retained as the flag-off fallback (\`W10-OWN-3\`, D-W10-17) until \`W10-EXT-CUTOVER\`.
> Evidence commit: \`${EVIDENCE_COMMIT}\`.

## Delegated owner decisions

- \`D-W10-1\` … \`D-W10-19\` recorded.
- \`W10-OWN-1\` … \`W10-OWN-5\` recorded.
- \`W10-HUM-COACH-SAFETY-MODE\`, \`W10-HUM-TOOL-CONFIRMATION-POLICY\`, \`W10-HUM-EVAL-THRESHOLDS\`, \`W10-HUM-PROVIDER-TOOL-CALLING\`: open (NEEDS_HUMAN).

## Exit Criteria (§5)

| §M24 / §M44 item | Class | Evidence |
|---|---|---|
| No AI foreign-context fan-out | DONE_LOCAL | \`no-foreign-context-fanout\` |
| AI mutations route through owner Commands | DONE_LOCAL | \`ai-mutations-via-owner-commands\` |
| Retrieval from published planes only | DONE_LOCAL | \`retrieval-published-planes-only\` |
| Orchestration consolidated in ai-api | DONE_LOCAL | \`orchestration-consolidated-in-ai-api\` |
| AI outage does not block owners | PASS | \`ai-outage-does-not-block-owners\` |
| No foreign-domain DB access (§M44) | DONE_LOCAL | \`no-foreign-domain-db-access\` |
| Secure assessment material never in learner AI (§AI17) | DONE_LOCAL | \`secure-assessment-material-excluded\` |
`;

interface FixtureFile {
  rel: string;
  content: string;
  kind: EvidenceKind;
  producerSlice: string;
  command?: string;
  exitCode?: number;
  livePgHostPort?: string;
}

interface Fixture {
  files: FixtureFile[];
  commands: EvidenceCommandRecord[];
  porcelainAtStart: string[];
  porcelainAtEnd: string[];
  w10Files: unknown[];
  patchEntries?: (entries: EvidenceEntry[]) => void;
}

const FULL_RUN_FILES = [
  ...W10_VITEST_EVIDENCE.map((s) => ({ file: s.file, statuses: ["passed"] as AssertionStatus[] })),
  { file: "src/test/w5-ke-shadow-e2e.test.ts", statuses: ["passed"] as AssertionStatus[] },
];

function baseFixture(): Fixture {
  const files: FixtureFile[] = [];
  const commands: EvidenceCommandRecord[] = [];
  const addLog = (name: string, log: string, producerSlice: string, kind: EvidenceCommandRecord["kind"], extra: Partial<EvidenceCommandRecord> = {}, lane?: string): void => {
    files.push({ rel: log, content: `${name} ok\n`, kind: "log", producerSlice, command: name, exitCode: 0, ...(lane ? { livePgHostPort: lane } : {}) });
    commands.push({ name, kind, producerSlice, exitCode: 0, log, ...extra });
  };
  addLog(BOUNDARIES_COMMAND, `commands/${BOUNDARIES_COMMAND}.log`, "W10 (test:boundaries)", "boundaries");
  addLog(CONTRACTS_COMMAND, `commands/${CONTRACTS_COMMAND}.log`, "W10 (contracts:check)", "contracts-check");
  addLog(CURRICULUM_COMMAND, `commands/${CURRICULUM_COMMAND}.log`, "W10 (curriculum:check)", "curriculum-check");
  addLog(FULL_VITEST_COMMAND, vitestLogPath(FULL_VITEST_COMMAND), "W10 (full vitest)", "vitest-full", { report: vitestReportPath(FULL_VITEST_COMMAND) });
  files.push({ rel: vitestReportPath(FULL_VITEST_COMMAND), content: vitestJson(FULL_RUN_FILES), kind: "vitest-json", producerSlice: "W10 (full vitest)", command: FULL_VITEST_COMMAND, exitCode: 0 });
  for (const spec of W10_VITEST_EVIDENCE) {
    const lane = spec.livePg ? LANE : undefined;
    const kind = spec.livePg ? "vitest-live-pg" : "vitest-targeted";
    addLog(spec.name, vitestLogPath(spec.name), spec.producerSlice, kind, { report: vitestReportPath(spec.name), file: spec.file }, lane);
    files.push({
      rel: vitestReportPath(spec.name),
      content: vitestJson([{ file: spec.file, statuses: ["passed", "passed"] }]),
      kind: "vitest-json",
      producerSlice: spec.producerSlice,
      command: spec.name,
      exitCode: 0,
      ...(lane ? { livePgHostPort: lane } : {}),
    });
  }
  return { files, commands, porcelainAtStart: [], porcelainAtEnd: [" M docs/architecture/WAVE10_EXECUTION_BRIEF.md"], w10Files: w10FileRecords() };
}

function fixtureFile(fx: Fixture, rel: string): FixtureFile {
  const f = fx.files.find((x) => x.rel === rel);
  if (!f) throw new Error(`fixture has no ${rel}`);
  return f;
}

let tmpRoot: string;

beforeEach(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "w10g-"));
});

afterEach(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function writeFixture(fx: Fixture): string {
  const dir = path.join(tmpRoot, "evidence");
  const entries: EvidenceEntry[] = [];
  for (const f of fx.files) {
    const abs = path.join(dir, ...f.rel.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, f.content);
    entries.push({
      path: f.rel,
      sha256: sha256Hex(f.content),
      producerSlice: f.producerSlice,
      kind: f.kind,
      ...countsFor(f.kind, f.content),
      ...(f.command ? { command: f.command } : {}),
      ...(f.exitCode !== undefined ? { exitCode: f.exitCode } : {}),
      ...(f.livePgHostPort ? { livePgHostPort: f.livePgHostPort } : {}),
    });
  }
  fx.patchEntries?.(entries);
  const index = {
    indexVersion: 1,
    evidenceCommit: EVIDENCE_COMMIT,
    porcelainAtStart: fx.porcelainAtStart,
    porcelainAtEnd: fx.porcelainAtEnd,
    startedAt: "2026-11-20T10:00:00.000Z",
    finishedAt: "2026-11-20T10:30:00.000Z",
    w10Files: fx.w10Files,
    commands: fx.commands,
    entries,
  };
  const indexPath = path.join(dir, INDEX_FILE_NAME);
  fs.writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
  return indexPath;
}

function fakeGit(options: { committed?: string[]; worktree?: string[]; untracked?: string[]; texts?: Record<string, string>; commitExists?: boolean } = {}): GitPort {
  return {
    head: () => HEAD_COMMIT,
    commitExists: () => options.commitExists ?? true,
    diffNames: (_from, to) => (to === null ? (options.worktree ?? []) : (options.committed ?? [])),
    untracked: () => options.untracked ?? [],
    show: (rev, file) => options.texts?.[`${rev}:${file}`] ?? null,
    readWorktree: (file) => options.texts?.[`worktree:${file}`] ?? null,
  };
}

function gate(
  fx: Fixture,
  options: { git?: GitPort; docs?: { roadmap: string | null; closure: string | null }; items?: readonly GateItemDefinition[]; vitest?: readonly VitestEvidenceSpec[] } = {},
) {
  return evaluateAiBoundaryGate({
    indexPath: writeFixture(fx),
    git: options.git ?? fakeGit(),
    docs: options.docs ?? { roadmap: VALID_ROADMAP, closure: VALID_CLOSURE },
    items: options.items,
    vitest: options.vitest,
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------------------------------------------------

describe("W10-G AI boundary readiness gate (synthetic evidence index)", () => {
  it("PASSes a complete, current index and maps all §5 items to their expected dispositions", () => {
    const report = gate(baseFixture());
    expect(report.findings).toEqual([]);
    expect(report.failedItems).toEqual([]);
    expect(report.docs.findings).toEqual([]);
    expect(report.identity).toEqual({ current: true, reasons: [] });
    expect(report.verdict).toBe("PASS");

    const statusById = Object.fromEntries(report.items.map((i) => [i.id, i.status]));
    expect(statusById).toEqual({
      "no-foreign-context-fanout": "DONE_LOCAL",
      "ai-mutations-via-owner-commands": "DONE_LOCAL",
      "retrieval-published-planes-only": "DONE_LOCAL",
      "orchestration-consolidated-in-ai-api": "DONE_LOCAL",
      "ai-outage-does-not-block-owners": "PASS",
      "no-foreign-domain-db-access": "DONE_LOCAL",
      "secure-assessment-material-excluded": "DONE_LOCAL",
      "contracts-curriculum-and-gate-checks": "PASS",
      "ai-platform-governance-legacy-authority": "PASS",
      "w10-hum-decisions-open": "CARVED_OUT",
      "w10-ext-deferred-gates": "EXTERNAL",
    });
    expect(report.slices.find((s) => s.producerSlice === "W10-X")).toEqual({ producerSlice: "W10-X", files: 1, tests: 2 });
  });

  it("FAILs when any item is missing from the index (missing report, missing command, or missing log)", () => {
    const missingReport = baseFixture();
    missingReport.files = missingReport.files.filter((f) => f.rel !== vitestReportPath("tool-gateway"));
    const r1 = gate(missingReport);
    expect(r1.verdict).toBe("FAIL");
    expect(r1.failedItems).toContain("ai-mutations-via-owner-commands");
    expect(r1.findings).toContain("vitest/tool-gateway.json: not in evidence-index.json");

    const missingLog = baseFixture();
    missingLog.files = missingLog.files.filter((f) => f.rel !== vitestLogPath("retrieval-boundary"));
    const r2 = gate(missingLog);
    expect(r2.verdict).toBe("FAIL");
    expect(r2.failedItems).toContain("retrieval-published-planes-only");
    expect(r2.findings).toContain('evidence command retrieval-boundary has no kind "log" entry');

    const missingCmd = baseFixture();
    missingCmd.commands = missingCmd.commands.filter((c) => c.name !== "w10-ai-boundary-e2e");
    const r3 = gate(missingCmd);
    expect(r3.verdict).toBe("FAIL");
    expect(r3.failedItems).toContain("ai-outage-does-not-block-owners");
    expect(r3.findings).toContain("evidence command w10-ai-boundary-e2e is missing from the index");

    const droppedW10File = baseFixture();
    droppedW10File.w10Files = (droppedW10File.w10Files as Array<{ name: string }>).filter((r) => r.name !== "w10-projection-first-profile");
    const r4 = gate(droppedW10File);
    expect(r4.verdict).toBe("FAIL");
    expect(r4.findings.some((f) => f.startsWith("w10Files lacks") && f.includes("w10-projection-first-profile"))).toBe(true);
  });

  it("FAILs on skipped > 0 in any Wave 10 targeted or live-PG file (even if the index entry hides it)", () => {
    const targeted = baseFixture();
    const specA = W10_VITEST_EVIDENCE.find((s) => s.name === "w10-ai-import-fence")!;
    fixtureFile(targeted, vitestReportPath(specA.name)).content = vitestJson([{ file: specA.file, statuses: ["passed", "skipped"] }]);
    const r1 = gate(targeted);
    expect(r1.verdict).toBe("FAIL");
    expect(r1.failedItems).toContain("ai-outage-does-not-block-owners");
    expect(r1.findings.some((f) => f.includes("skipped = 1 in W10 file src/test/w10-ai-import-fence.test.ts"))).toBe(true);

    const live = baseFixture();
    const specP = W10_VITEST_EVIDENCE.find((s) => s.name === "w10-ai-learner-context-equivalence")!;
    fixtureFile(live, vitestReportPath(specP.name)).content = vitestJson([{ file: specP.file, statuses: ["passed", "skipped"] }]);
    live.patchEntries = (entries) => {
      entries.find((e) => e.path === vitestReportPath(specP.name))!.skipped = 0;
    };
    const r2 = gate(live);
    expect(r2.verdict).toBe("FAIL");
    expect(r2.failedItems).toContain("no-foreign-context-fanout");
    expect(r2.findings.some((f) => f.includes("skipped = 1 in W10 file src/test/w10-ai-learner-context-equivalence.test.ts"))).toBe(true);
    expect(r2.findings.some((f) => f.includes("the index counts differ"))).toBe(true);
  });

  it("FAILs on a SKIPPED marker in a captured log, a live-PG report without livePgHostPort, zero tests, or wrong file", () => {
    const marker = baseFixture();
    fixtureFile(marker, vitestLogPath("w10-ai-boundary-e2e")).content = "[w10-ai-boundary-e2e] SKIPPED: missing env\n";
    expect(gate(marker).findings.some((f) => f.includes("has a SKIPPED line"))).toBe(true);

    const noLane = baseFixture();
    const eq = fixtureFile(noLane, vitestReportPath("w10-ai-learner-context-equivalence"));
    delete eq.livePgHostPort;
    expect(gate(noLane).findings).toContain("vitest/w10-ai-learner-context-equivalence.json: a live-PG file without its lane host:port");

    const empty = baseFixture();
    const spec = W10_VITEST_EVIDENCE.find((s) => s.name === "tool-fence")!;
    fixtureFile(empty, vitestReportPath(spec.name)).content = vitestJson([{ file: spec.file, statuses: [] }]);
    expect(gate(empty).findings).toContain(`vitest/tool-fence.json: zero tests ran for W10 file ${spec.file}`);

    const wrongFile = baseFixture();
    fixtureFile(wrongFile, vitestReportPath("coach-route")).content = vitestJson([{ file: "services/ai-api/src/__tests__/other.test.ts", statuses: ["passed"] }]);
    expect(gate(wrongFile).findings).toContain("vitest/coach-route.json: the report does not cover exactly services/ai-api/src/__tests__/coach-route.test.ts");
  });

  it("tolerates skips in non-W10 files (or W10 live-PG inside full run) while failing on any full-run failure", () => {
    const ok = baseFixture();
    const liveFile = W10_VITEST_EVIDENCE.find((s) => s.name === "w10-ai-learner-context-equivalence")!.file;
    fixtureFile(ok, vitestReportPath(FULL_VITEST_COMMAND)).content = vitestJson(
      FULL_RUN_FILES.map((f) =>
        f.file === "src/test/w5-ke-shadow-e2e.test.ts" || f.file === liveFile ? { file: f.file, statuses: ["skipped"] as AssertionStatus[] } : f,
      ),
    );
    const rOk = gate(ok);
    expect(rOk.verdict).toBe("PASS");
    expect(rOk.toleratedSkips).toEqual([
      { file: `C:/Projects/KPSS-OS/${liveFile}`, skipped: 1, w10File: true },
      { file: "C:/Projects/KPSS-OS/src/test/w5-ke-shadow-e2e.test.ts", skipped: 1, w10File: false },
    ]);

    const bad = baseFixture();
    fixtureFile(bad, vitestReportPath(FULL_VITEST_COMMAND)).content = vitestJson([...FULL_RUN_FILES, { file: "src/test/other.test.ts", statuses: ["failed"] }]);
    const rBad = gate(bad);
    expect(rBad.verdict).toBe("FAIL");
    expect(rBad.findings).toContain("vitest/vitest-full.json: numFailedTests = 1 in the full run");
  });

  it("enforces never-PASS dispositions and fails when a required gate item is omitted or duplicated", () => {
    const custom = W10_GATE_ITEMS.map((item) => (item.id === "no-foreign-context-fanout" ? { ...item, disposition: "PASS" as const } : item));
    const r1 = gate(baseFixture(), { items: custom });
    expect(r1.verdict).toBe("FAIL");
    expect(r1.failedItems).toContain("no-foreign-context-fanout");

    const missing = W10_GATE_ITEMS.filter((i) => i.id !== "retrieval-published-planes-only");
    const r2 = gate(baseFixture(), { items: missing });
    expect(r2.verdict).toBe("FAIL");
    expect(r2.items.find((i) => i.id === "retrieval-published-planes-only")?.status).toBe("FAIL");
  });

  it("FAILs when the index is missing, sha256 mismatches, or porcelain is dirty outside docs/**", () => {
    const rMissing = evaluateAiBoundaryGate({
      indexPath: path.join(tmpRoot, "nope", INDEX_FILE_NAME),
      git: fakeGit(),
      docs: { roadmap: VALID_ROADMAP, closure: VALID_CLOSURE },
    });
    expect(rMissing.verdict).toBe("FAIL");
    expect(rMissing.identity.reasons[0]).toContain("is missing");

    const fx = baseFixture();
    const indexPath = writeFixture(fx);
    fs.appendFileSync(path.join(path.dirname(indexPath), "vitest", "tool-gateway.json"), " ");
    const rSha = evaluateAiBoundaryGate({ indexPath, git: fakeGit(), docs: { roadmap: VALID_ROADMAP, closure: VALID_CLOSURE } });
    expect(rSha.verdict).toBe("FAIL");
    expect(rSha.identity.reasons).toContain("sha256 mismatch (evidence changed after the evidence run): vitest/tool-gateway.json");

    const dirtyFx = baseFixture();
    dirtyFx.porcelainAtEnd = [" M services/ai-api/src/app.ts"];
    const rDirty = gate(dirtyFx);
    expect(rDirty.verdict).toBe("FAIL");
    expect(rDirty.identity.reasons).toContain("porcelainAtEnd lists changes outside docs/**:  M services/ai-api/src/app.ts");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence identity: stale detection + AST masks
// ---------------------------------------------------------------------------------------------------------------------

const BOUNDARY_BASE = `export const migrationGovernance: Record<string, Ctx> = {
  learning: { migrationState: "LEGACY_AUTHORITY", currentAuthority: "legacy learning", notes: "learning notes" },
  "ai-platform": { migrationState: "LEGACY_AUTHORITY", currentAuthority: "ai-api persistence plus partial Core orchestration", notes: "AI persistence is sealed." },
};
export function check(): number {
  return 1;
}
`;

const ARCH_BASE = `describe("M8 migration governance state machine", () => {
  it("lists the contexts", () => {
    expect(1).toBe(1);
  });
  it("keeps the Wave 2 / 3 / 5 / 6 governance notes truthful: local Spring work exists, authority has not moved", () => {
    expect("a").toContain("a");
  });
});
`;

const CONTEXTS_BASE = `// Migration contexts (comment)
export const MIGRATION_CONTEXTS = {
  learning: { targetProvisioned: false }, // trailing comment
};
`;

function identityReasons(file: string, base: string, changed: string): string[] {
  const git = fakeGit({ committed: [file], texts: { [`${EVIDENCE_COMMIT}:${file}`]: base, [`HEAD:${file}`]: changed } });
  return checkPostEvidenceDiff(git, EVIDENCE_COMMIT).reasons;
}

describe("W10-G evidence identity and AST masks", () => {
  it("rejects stale commits (code change outside docs/registry, untracked files, missing commit) and accepts docs/** + *.md", () => {
    const stale = gate(baseFixture(), { git: fakeGit({ committed: ["services/ai-api/src/app.ts", "docs/architecture/WAVE10_CLOSURE.md"] }) });
    expect(stale.verdict).toBe("FAIL");
    expect(stale.identity.current).toBe(false);
    expect(stale.identity.reasons).toEqual([
      "stale: post-evidence change outside docs/**, *.md and the W10-O registry rows: services/ai-api/src/app.ts",
    ]);

    expect(gate(baseFixture(), { git: fakeGit({ untracked: ["scripts/new.ts"] }) }).verdict).toBe("FAIL");
    const missing = gate(baseFixture(), { git: fakeGit({ commitExists: false }) });
    expect(missing.verdict).toBe("FAIL");
    expect(missing.identity.reasons[0]).toContain("is not a commit of this repository");

    const docsOnly = gate(baseFixture(), { git: fakeGit({ committed: ["docs/architecture/WAVE10_CLOSURE.md", "README.md"] }) });
    expect(docsOnly.verdict).toBe("PASS");
    expect(docsOnly.postEvidenceDiff).toEqual(["README.md", "docs/architecture/WAVE10_CLOSURE.md"]);
  });

  it("scripts/check-core-runtime-boundaries.ts: accepts currentAuthority/notes of ai-platform only, rejects anything else", () => {
    const ok1 = BOUNDARY_BASE.replace(
      'currentAuthority: "ai-api persistence plus partial Core orchestration"',
      'currentAuthority: "ai-api orchestration available behind flags (DEV_READY(10), local, non-authoritative); Core orchestration remains the default path"',
    );
    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, ok1)).toEqual([]);

    const ok2 = BOUNDARY_BASE.replace('notes: "AI persistence is sealed."', 'notes: "Wave 10 DEV_READY(10) local only; never EXTERNAL_CERTIFIED."');
    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, ok2)).toEqual([]);

    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY"', 'migrationState: "TARGET_AUTHORITY"'))).toHaveLength(1);
    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace('notes: "learning notes"', 'notes: "changed"'))).toHaveLength(1);
    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace("return 1;", "return 2;"))).toHaveLength(1);
    expect(
      identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace("};\nexport", '  "ai-platform": { migrationState: "LEGACY_AUTHORITY" },\n};\nexport'))[0],
    ).toContain('expected exactly one "ai-platform" migrationGovernance entry');
  });

  it("src/test/architecture-boundaries.test.ts: accepts an edit inside the closure-coupling it, rejects a sibling it", () => {
    const extended = ARCH_BASE.replace('expect("a").toContain("a");', 'expect("a").toContain("a");\n    expect("Wave 10").toContain("10");').replace(
      "Wave 2 / 3 / 5 / 6",
      "Wave 2 / 3 / 5 / 6 / 10",
    );
    expect(identityReasons(ARCHITECTURE_TEST_PATH, ARCH_BASE, extended)).toEqual([]);

    const sibling = ARCH_BASE.replace("});\n", '});\n  it("checks one more thing", () => {\n    expect(2).toBe(2);\n  });\n');
    expect(identityReasons(ARCHITECTURE_TEST_PATH, ARCH_BASE, sibling)).toEqual([`${ARCHITECTURE_TEST_PATH} changed outside the W10-O-owned rows (HEAD vs evidenceCommit)`]);
  });

  it("src/lib/migration/contexts.ts: accepts comment-only edits, rejects code edits, checks working tree", () => {
    expect(identityReasons(CONTEXTS_PATH, CONTEXTS_BASE, CONTEXTS_BASE.replace("(comment)", "(Wave 10 comment)").replace("trailing comment", "W10-O"))).toEqual([]);
    expect(identityReasons(CONTEXTS_PATH, CONTEXTS_BASE, CONTEXTS_BASE.replace("targetProvisioned: false", "targetProvisioned: true"))).toHaveLength(1);

    const git = fakeGit({
      worktree: [CONTEXTS_PATH],
      texts: { [`${EVIDENCE_COMMIT}:${CONTEXTS_PATH}`]: CONTEXTS_BASE, [`worktree:${CONTEXTS_PATH}`]: CONTEXTS_BASE.replace("false", "true") },
    });
    expect(checkPostEvidenceDiff(git, EVIDENCE_COMMIT).reasons).toEqual([`${CONTEXTS_PATH} changed outside the W10-O-owned rows (working tree vs evidenceCommit)`]);
  });

  it("every mask locates its target in the real repository files at HEAD", () => {
    const git = realGit(REPO_ROOT);
    for (const file of [BOUNDARY_SCRIPT_PATH, ARCHITECTURE_TEST_PATH, CONTEXTS_PATH]) {
      const text = git.show("HEAD", file);
      expect(text, file).not.toBeNull();
      const masked = REGISTRY_MASKS[file]!(text!);
      expect(masked, `${file}: ${masked.ok ? "" : masked.reason}`).toMatchObject({ ok: true });
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Docs / closure wording check (--docs-only, §M24 / §M42 / §M44 / WAVE10_CLOSURE.md)
// ---------------------------------------------------------------------------------------------------------------------

describe("W10-G closure and roadmap wording check", () => {
  it("accepts the real MIGRATION_ROADMAP.md in full mode and valid synthetic closure docs in final mode", () => {
    const realRoadmap = fs.readFileSync(path.join(REPO_ROOT, ROADMAP_PATH), "utf8");
    expect(checkDocs(realRoadmap, null, "full").findings).toEqual([]);
    expect(checkDocs(VALID_ROADMAP, VALID_CLOSURE, "final").findings).toEqual([]);
  });

  it("FAILs in final (--docs-only) mode when WAVE10_CLOSURE.md is missing or omits required qualifiers", () => {
    const missing = checkDocs(VALID_ROADMAP, null, "final");
    expect(missing.findings).toContain(`${CLOSURE_PATH} is missing`);

    expect(checkDocs(VALID_ROADMAP, VALID_CLOSURE.replace(/DEV_READY\(10\)/g, "DONE").replace(/`DEV_READY`/g, "`READY`"), "final").findings.some((f) => f.includes("no DEV_READY(10) line"))).toBe(true);
    expect(checkDocs(VALID_ROADMAP, VALID_CLOSURE.replace(/non-authoritative/gi, "authoritative"), "final").findings.some((f) => f.includes("non-authoritative"))).toBe(true);
    expect(checkDocs(VALID_ROADMAP, VALID_CLOSURE.replace(/fake providers/gi, "providers"), "final").findings.some((f) => f.includes("fake providers"))).toBe(true);
    expect(checkDocs(VALID_ROADMAP, `${VALID_CLOSURE}\n| Metric | \`<<EV:count>>\` |\n`, "final").findings.some((f) => f.includes("<<EV:...>>"))).toBe(true);
  });

  it("FAILs on EXTERNAL_CERTIFIED claims, TARGET_AUTHORITY claims, premature retirement, HUM/EXT closure, or checked §M44 AI", () => {
    expect(checkDocs(VALID_ROADMAP, `${VALID_CLOSURE}\nWave 10 is EXTERNAL_CERTIFIED(10).\n`, "final").findings.some((f) => f.includes("EXTERNAL_CERTIFIED"))).toBe(true);
    expect(checkDocs(VALID_ROADMAP, `${VALID_CLOSURE}\nai-platform moved to TARGET_AUTHORITY.\n`, "final").findings.some((f) => f.includes("TARGET_AUTHORITY"))).toBe(true);
    expect(checkDocs(VALID_ROADMAP, `${VALID_CLOSURE}\nCore orchestration was retired in Wave 10.\n`, "final").findings.some((f) => f.includes("retired in Wave 10"))).toBe(true);
    expect(checkDocs(VALID_ROADMAP, `${VALID_CLOSURE}\nW10-HUM-COACH-SAFETY-MODE is decided.\n`, "final").findings.some((f) => f.includes("W10-HUM-*"))).toBe(true);
    expect(checkDocs(VALID_ROADMAP, `${VALID_CLOSURE}\nW10-EXT-LIVE-MODEL-EVAL PASS\n`, "final").findings.some((f) => f.includes("W10-EXT-*"))).toBe(true);

    const checkedM44 = VALID_ROADMAP.replace("- [ ] AI has no foreign-domain DB access", "- [x] AI has no foreign-domain DB access");
    expect(checkDocs(checkedM44, VALID_CLOSURE, "final").findings.some((f) => f.includes("§M44 AI item"))).toBe(true);

    const gateWithBadDocs = gate(baseFixture(), { docs: { roadmap: checkedM44, closure: VALID_CLOSURE } });
    expect(gateWithBadDocs.verdict).toBe("FAIL");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence collector
// ---------------------------------------------------------------------------------------------------------------------

describe("W10-G evidence collector", () => {
  it("cites only collected, non-integration test files under the vitest include roots, each once", () => {
    const files = W10_VITEST_EVIDENCE.map((s) => s.file);
    expect(new Set(files).size).toBe(files.length);
    expect(new Set(W10_VITEST_EVIDENCE.map((s) => s.name)).size).toBe(files.length);
    for (const file of files) {
      expect(file, file).toMatch(/^(src|packages|services)\/.+\.test\.ts$/);
      expect(file, file).not.toMatch(/\.integration\.test\.ts$/);
    }
    expect(W10_VITEST_EVIDENCE.filter((s) => s.livePg).map((s) => s.name)).toEqual(["w10-ai-learner-context-equivalence"]);
  });

  it("sets W10_LIVE_PG_* variables ONLY in W10-P equivalence live-PG child env and strips W10_* elsewhere", () => {
    const parentEnv = { PATH: "p", W10_LIVE_PG_URL: "leak", W10_LIVE_PG_REQUIRED: "1" };
    const plan = buildEvidencePlan({ evidenceDir: path.join(tmpRoot, "ev"), livePgUrl: LANE_URL, parentEnv });
    expect(plan.map((c) => c.name).slice(0, 4)).toEqual([BOUNDARIES_COMMAND, CONTRACTS_COMMAND, CURRICULUM_COMMAND, FULL_VITEST_COMMAND]);
    for (const c of plan) {
      const lane = c.kind === "vitest-live-pg";
      expect(c.env[LIVE_PG_REQUIRED_VAR], c.name).toBe(lane ? "1" : undefined);
      expect(c.env[LIVE_PG_URL_VAR], c.name).toBe(lane ? LANE_URL : undefined);
      expect(c.args.some((a) => a.includes("postgres:postgres")), c.name).toBe(false);
    }
  });

  it("refuses a dirty tree, a non-local lane URL, a W10_* variable in .env, missing files, or non-target evidence dir", () => {
    const opts = { livePgUrl: LANE_URL, parentEnv: {} };
    expect(() => preflight(tmpRoot, opts, [" M services/ai-api/src/app.ts"])).toThrow(/outside docs/);
    expect(() => preflight(tmpRoot, { ...opts, livePgUrl: "postgresql://u:p@db.example.com:5432/x" }, [])).toThrow(/non-local host/);
    fs.writeFileSync(path.join(tmpRoot, ".env"), "W10_LIVE_PG_URL=postgresql://x\n");
    expect(() => preflight(tmpRoot, opts, [" M docs/x.md"])).toThrow(/\.env defines W10_LIVE_PG_URL/);
    fs.rmSync(path.join(tmpRoot, ".env"));
    expect(() => preflight(tmpRoot, opts, [])).toThrow(/cited files are missing/);
    expect(() => preflight(tmpRoot, opts, [], path.join(tmpRoot, "evidence"))).toThrow(/must be inside services\/spring-platform/);
  });

  it("writes an evidence-index.json with no credentials that evaluateAiBoundaryGate accepts as PASS, and exits 1 on failure", async () => {
    const specs: VitestEvidenceSpec[] = W10_VITEST_EVIDENCE.filter((s) => ["tool-gateway", "w10-ai-learner-context-equivalence"].includes(s.name));
    for (const file of [
      ...specs.map((s) => s.file),
      "node_modules/tsx/dist/cli.mjs",
      "node_modules/vitest/vitest.mjs",
      "scripts/check-core-runtime-boundaries.ts",
      "contracts/codegen/generate.mjs",
      "scripts/generate-curriculum.ts",
    ]) {
      fs.mkdirSync(path.dirname(path.join(tmpRoot, file)), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, file), "");
    }
    const evidenceDir = path.join(tmpRoot, "services/spring-platform/platform-app/target/w10-evidence");
    const deps: CollectDeps = {
      repoRoot: tmpRoot,
      evidenceDir,
      gitHead: () => EVIDENCE_COMMIT,
      gitPorcelain: () => [],
      run: async (command: PlannedCommand, absLog: string) => {
        fs.writeFileSync(absLog, `${command.name} ran\n`);
        const out = command.args.find((a) => a.startsWith("--outputFile.json="));
        if (out) {
          const files = command.file ? [{ file: command.file, statuses: ["passed"] as AssertionStatus[] }] : [{ file: "src/test/a.test.ts", statuses: ["passed", "skipped"] as AssertionStatus[] }];
          fs.writeFileSync(out.slice("--outputFile.json=".length), vitestJson(files));
        }
        return 0;
      },
      now: () => "2026-11-20T12:00:00.000Z",
      log: () => undefined,
    };
    const { exitCode, index } = await collectEvidence({ livePgUrl: LANE_URL, parentEnv: { PATH: "p", W10_LIVE_PG_REQUIRED: "1" }, vitest: specs }, deps);
    expect(exitCode).toBe(0);
    expect(index).not.toBeNull();
    expect(index!.w10Files.map((f) => f.name)).toEqual(specs.map((s) => s.name));
    const indexText = fs.readFileSync(path.join(evidenceDir, INDEX_FILE_NAME), "utf8");
    expect(indexText).not.toContain("postgres:postgres");
    expect(indexText).toContain(LANE);

    const subsetItems: GateItemDefinition[] = [
      { id: "p", title: "P", roadmap: "§5", disposition: "DONE_LOCAL", owner: "W10-OWN-1", reason: "local", requirements: [{ kind: "vitest", name: "w10-ai-learner-context-equivalence" }] },
      { id: "t", title: "T", roadmap: "§5", disposition: "DONE_LOCAL", owner: "W10-OWN-4", reason: "local", requirements: [{ kind: "vitest", name: "tool-gateway" }] },
    ];
    const report = evaluateAiBoundaryGate({
      indexPath: path.join(evidenceDir, INDEX_FILE_NAME),
      git: fakeGit(),
      docs: { roadmap: VALID_ROADMAP, closure: VALID_CLOSURE },
      vitest: specs,
      items: subsetItems,
    });
    expect(report.findings).toEqual([]);
    expect(report.verdict).toBe("PASS");

    const failRun = await collectEvidence(
      { livePgUrl: LANE_URL, parentEnv: {}, vitest: specs },
      { ...deps, run: async (command, absLog) => { fs.writeFileSync(absLog, "failed\n"); return command.name === "tool-gateway" ? 1 : 0; } },
    );
    expect(failRun.exitCode).toBe(1);
    expect(failRun.index?.commands.find((c) => c.name === "tool-gateway")?.exitCode).toBe(1);
  });
});
