/**
 * @fileoverview W12-V (WAVE12_EXECUTION_BRIEF §4 "W12-V", §5 exit list) — readiness gate & evidence collector tests
 * on synthetic evidence.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BOUNDARIES_COMMAND,
  CONTRACTS_COMMAND,
  FULL_VITEST_COMMAND,
  GO_FMT_COMMAND,
  GO_MOD_VERIFY_COMMAND,
  GO_REQUIRED_VAR,
  GO_TEST_COMMAND,
  GO_VET_COMMAND,
  H_EVIDENCE_DIR_VAR,
  H_REPORT_PATH,
  INDEX_FILE_NAME,
  L_EVIDENCE_DIR_VAR,
  L_REPORT_PATH,
  LIVE_PG_REQUIRED_VAR,
  LIVE_PG_URL_VAR,
  REPO_ROOT,
  W12_VITEST_EVIDENCE,
  W12H_REPORT_SCHEMA,
  W12H_REQUIRED_TESTS,
  W12L_REPORT_SCHEMA,
  activeVitestSpecs,
  buildEvidencePlan,
  collectEvidence,
  countsFor,
  preflight,
  sha256Hex,
  vitestLogPath,
  vitestReportPath,
  w12FileRecords,
  type CollectDeps,
  type EvidenceCommandRecord,
  type EvidenceEntry,
  type EvidenceKind,
  type GoToolchainEvidence,
  type GovernanceSnapshot,
  type OwnerDecisions,
  type PlannedCommand,
  type VitestEvidenceSpec,
} from "../../scripts/w12/collect-evidence";
import {
  ARCHITECTURE_TEST_PATH,
  BOUNDARY_SCRIPT_PATH,
  REGISTRY_MASKS,
  checkPostEvidenceDiff,
  evaluateRealtimeReadinessGate,
  realGit,
  type GitPort,
} from "../../scripts/w12/realtime-readiness-gate";

const EVIDENCE_COMMIT = "a".repeat(40);
const HEAD_COMMIT = "b".repeat(40);
const LANE_URL = "postgresql://postgres:postgres@127.0.0.1:54371/postgres";
const LANE = "127.0.0.1:54371";

type AssertionStatus = "passed" | "failed" | "skipped" | "todo";

function vitestJson(
  files: Array<{ file: string; statuses: AssertionStatus[]; status?: string }>,
  extra: { failedSuites?: number } = {},
): string {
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

function hReport(mutate?: (tests: Record<string, { status: string; counts?: Record<string, number> }>) => void): string {
  const tests: Record<string, { status: string; counts?: Record<string, number> }> = {};
  for (const id of W12H_REQUIRED_TESTS) {
    tests[id] = { status: "PASS", counts: { ok: 1 } };
  }
  mutate?.(tests);
  return `${JSON.stringify({
    schema: W12H_REPORT_SCHEMA,
    generatedAt: "2026-11-20T12:00:00.000Z",
    postgresServerVersion: "17.6",
    tests,
    notRunTests: [],
  })}\n`;
}

function lReport(finalizeP95Ms = 120): string {
  const single = (scenario: string) => ({
    schemaVersion: "w12-load-report.v1",
    scenario,
    transportKind: "in-memory",
    generatedAt: "2026-11-20T12:00:00.000Z",
    durationMs: 50,
    config: { scenario },
    counts: {
      totalAttempts: 10,
      admitted: 10,
      completed: 10,
      rejectedOverloaded: 0,
      rejectedDraining: 0,
      inFlightLost: 0,
      errors: 0,
    },
    latenciesMs: {
      handshake: { count: 10, min: 1, p50: 2, p95: 5, p99: 6, max: 7 },
      answerResult: { count: 30, min: 1, p50: 2, p95: 4, p99: 5, max: 6 },
      finalize: { count: 10, min: 5, p50: 20, p95: finalizeP95Ms, p99: finalizeP95Ms, max: finalizeP95Ms },
    },
    memory: { samples: [], peakRssBytes: 1000, peakHeapUsedBytes: 500, deltaHeapUsedBytes: 0 },
    thresholds: { finalizeP95MaxMs: 5000, handshakeP95MaxMs: null, answerResultP95MaxMs: null, note: "§O36 row 11" },
    finalizeSloObservedWithinO36Row11: finalizeP95Ms <= 5000,
  });
  return `${JSON.stringify({
    schema: W12L_REPORT_SCHEMA,
    generatedAt: "2026-11-20T12:00:00.000Z",
    transportKind: "in-memory",
    scenarios: {
      "connection-storm": single("connection-storm"),
      "steady-soak": single("steady-soak"),
      "cap-saturation": single("cap-saturation"),
      "drain-under-load": single("drain-under-load"),
    },
  })}\n`;
}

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
  ownerDecisions: OwnerDecisions;
  goToolchain: GoToolchainEvidence;
  governance: GovernanceSnapshot;
  w12Files: unknown[];
  patchEntries?: (entries: EvidenceEntry[]) => void;
}

function baseFixture(options: { withGo?: boolean; scope?: OwnerDecisions["scope"] } = {}): Fixture {
  const withGo = options.withGo ?? true;
  const scope = options.scope ?? (withGo ? "enabled" : "pending");
  const specs = activeVitestSpecs(W12_VITEST_EVIDENCE, withGo);
  const files: FixtureFile[] = [];
  const commands: EvidenceCommandRecord[] = [];

  const addLog = (
    name: string,
    log: string,
    producerSlice: string,
    kind: EvidenceCommandRecord["kind"],
    extra: Partial<EvidenceCommandRecord> = {},
    lane?: string,
    content = `${name} ok\n`,
  ): void => {
    files.push({
      rel: log,
      content,
      kind: "log",
      producerSlice,
      command: name,
      exitCode: 0,
      ...(lane ? { livePgHostPort: lane } : {}),
    });
    commands.push({ name, kind, producerSlice, exitCode: 0, log, ...extra });
  };

  addLog(BOUNDARIES_COMMAND, `commands/${BOUNDARIES_COMMAND}.log`, "W12 (test:boundaries)", "boundaries");
  addLog(CONTRACTS_COMMAND, `commands/${CONTRACTS_COMMAND}.log`, "W12 (contracts:check)", "contracts-check");
  addLog(FULL_VITEST_COMMAND, vitestLogPath(FULL_VITEST_COMMAND), "W12 (full vitest)", "vitest-full", {
    report: vitestReportPath(FULL_VITEST_COMMAND),
  });
  files.push({
    rel: vitestReportPath(FULL_VITEST_COMMAND),
    content: vitestJson([
      ...specs.map((s) => ({ file: s.file, statuses: ["passed"] as AssertionStatus[] })),
      { file: "src/test/w5-ke-shadow-e2e.test.ts", statuses: ["passed"] as AssertionStatus[] },
    ]),
    kind: "vitest-json",
    producerSlice: "W12 (full vitest)",
    command: FULL_VITEST_COMMAND,
    exitCode: 0,
  });

  for (const spec of specs) {
    const lane = spec.livePg ? LANE : undefined;
    const kind = spec.livePg ? "vitest-live-pg" : "vitest-targeted";
    addLog(
      spec.name,
      vitestLogPath(spec.name),
      spec.producerSlice,
      kind,
      { report: vitestReportPath(spec.name), file: spec.file },
      lane,
    );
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

  if (withGo) {
    addLog(GO_VET_COMMAND, `commands/${GO_VET_COMMAND}.log`, "W12-GA1/GB/GC", "go-vet");
    addLog(GO_TEST_COMMAND, `commands/${GO_TEST_COMMAND}.log`, "W12-GA1/GA2/GB/GC", "go-test", {}, undefined, "ok\n");
    addLog(GO_FMT_COMMAND, `commands/${GO_FMT_COMMAND}.log`, "W12-GA1/GA2/GB/GC", "go-fmt", {}, undefined, "");
    addLog(GO_MOD_VERIFY_COMMAND, `commands/${GO_MOD_VERIFY_COMMAND}.log`, "W12-GA1", "go-mod-verify");
  }

  files.push({ rel: H_REPORT_PATH, content: hReport(), kind: "h-report", producerSlice: "W12-H" });
  files.push({ rel: L_REPORT_PATH, content: lReport(), kind: "l-report", producerSlice: "W12-L" });

  return {
    files,
    commands,
    porcelainAtStart: [],
    porcelainAtEnd: [" M docs/architecture/WAVE12_EXECUTION_BRIEF.md"],
    ownerDecisions: {
      scope,
      goApproved: withGo ? "approved" : "pending",
      goDepsApproved: withGo ? "approved" : "pending",
      cgoAvailable: "absent",
    },
    goToolchain: withGo
      ? {
          status: "RAN",
          reason: null,
          goVersion: "go version go1.27.4 windows/amd64",
          vetExitCode: 0,
          testExitCode: 0,
          fmtClean: true,
          modVerifyExitCode: 0,
          raceRan: false,
          raceGapReason: "no C compiler on windows/amd64; carried to W12-EXT-HOSTED-CI",
          parityPassed: true,
          forbiddenEnvPassed: true,
        }
      : {
          status: "NOT_RUN",
          reason: "W12-HUM-GO / W12-HUM-GO-DEPS pending",
          goVersion: null,
          vetExitCode: null,
          testExitCode: null,
          fmtClean: null,
          modVerifyExitCode: null,
          raceRan: false,
          raceGapReason: "Go NOT_RUN",
          parityPassed: null,
          forbiddenEnvPassed: null,
        },
    governance: {
      "realtime-game": {
        migrationState: "LEGACY_AUTHORITY",
        targetRuntime: "go",
        currentAuthority: "no Go runtime authority; local Go foundation DEV_READY (off by default)",
        notes: "Wave 12",
      },
      "game-core": {
        migrationState: "LEGACY_AUTHORITY",
        targetRuntime: "node",
        currentAuthority: "game-api",
        notes: "Wave 12",
      },
      targetAuthorityContexts: [],
    },
    w12Files: w12FileRecords(specs),
  };
}

function fixtureFile(fx: Fixture, rel: string): FixtureFile {
  const f = fx.files.find((x) => x.rel === rel);
  if (!f) throw new Error(`fixture has no ${rel}`);
  return f;
}

let tmpRoot: string;

beforeEach(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "w12v-"));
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
    startedAt: "2026-11-20T12:00:00.000Z",
    finishedAt: "2026-11-20T12:15:00.000Z",
    ownerDecisions: fx.ownerDecisions,
    goToolchain: fx.goToolchain,
    governance: fx.governance,
    w12Files: fx.w12Files,
    commands: fx.commands,
    entries,
  };
  const indexPath = path.join(dir, INDEX_FILE_NAME);
  fs.writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
  return indexPath;
}

function fakeGit(
  options: {
    committed?: string[];
    worktree?: string[];
    untracked?: string[];
    texts?: Record<string, string>;
    commitExists?: boolean;
  } = {},
): GitPort {
  return {
    head: () => HEAD_COMMIT,
    commitExists: () => options.commitExists ?? true,
    diffNames: (_from, to) => (to === null ? (options.worktree ?? []) : (options.committed ?? [])),
    untracked: () => options.untracked ?? [],
    show: (rev, file) => options.texts?.[`${rev}:${file}`] ?? null,
    readWorktree: (file) => options.texts?.[`worktree:${file}`] ?? null,
  };
}

function gate(fx: Fixture, opts: { git?: GitPort; goRequired?: boolean } = {}) {
  return evaluateRealtimeReadinessGate({
    indexPath: writeFixture(fx),
    git: opts.git ?? fakeGit(),
    goRequired: opts.goRequired,
  });
}

describe("W12-V realtime readiness gate (synthetic evidence)", () => {
  it("PASSes a complete synthetic index with Go RAN (even when -race gap is named)", () => {
    const report = gate(baseFixture({ withGo: true }));
    expect(report.findings).toEqual([]);
    expect(report.identity).toEqual({ current: true, reasons: [] });
    expect(report.verdict).toBe("PASS");
    expect(report.devReady).toBe("PASS");
    for (const id of ["E1", "E2", "E3", "E4", "E5", "E6", "E7", "E8a", "E8b", "E9", "E10", "E11", "E12", "E13"] as const) {
      expect(report.rows.find((r) => r.id === id)?.status, id).toBe("PASS");
    }
    expect(report.rows.find((r) => r.id === "E14")?.status).toBe("NOT_APPLICABLE");
  });

  it("yields DEV_READY(12) = PARTIAL and BLOCKED_OWNER on Go rows when Go is NOT_RUN and Go-free rows are green", () => {
    const report = gate(baseFixture({ withGo: false }));
    expect(report.findings).toEqual([]);
    expect(report.verdict).toBe("PARTIAL");
    expect(report.devReady).toBe("PARTIAL");
    for (const id of ["E1", "E3", "E4", "E6", "E8a", "E12", "E13"] as const) {
      expect(report.rows.find((r) => r.id === id)?.status, id).toBe("PASS");
    }
    for (const id of ["E2", "E7"] as const) {
      expect(report.rows.find((r) => r.id === id)?.status, id).toBe("PARTIAL");
    }
    for (const id of ["E5", "E8b", "E9", "E10", "E11"] as const) {
      expect(report.rows.find((r) => r.id === id)?.status, id).toBe("BLOCKED_OWNER");
    }
    // Never PASS on Go-dependent rows when Go is NOT_RUN
    for (const id of ["E2", "E5", "E7", "E8b", "E9", "E10", "E11"] as const) {
      expect(report.rows.find((r) => r.id === id)?.status).not.toBe("PASS");
    }
  });

  it("FAILs Go rows when Go is NOT_RUN and W12_GO_REQUIRED=1 is set", () => {
    const report = gate(baseFixture({ withGo: false }), { goRequired: true });
    expect(report.verdict).toBe("FAIL");
    for (const id of ["E2", "E5", "E7", "E8b", "E9", "E10", "E11"] as const) {
      expect(report.rows.find((r) => r.id === id)?.status, id).toBe("FAIL");
    }
  });

  it("yields DEFERRED when W12-HUM-SCOPE is not_enabled and marks Go rows NOT_APPLICABLE", () => {
    const report = gate(baseFixture({ withGo: false, scope: "not_enabled" }));
    expect(report.verdict).toBe("DEFERRED");
    expect(report.devReady).toBe("DEFERRED");
    for (const id of ["E5", "E8b", "E9", "E10", "E11"] as const) {
      expect(report.rows.find((r) => r.id === id)?.status, id).toBe("NOT_APPLICABLE");
    }
  });

  it("FAILs E3 and E4 when W12-H report is missing", () => {
    const fx = baseFixture({ withGo: false });
    fx.files = fx.files.filter((f) => f.rel !== H_REPORT_PATH);
    const report = gate(fx);
    expect(report.verdict).toBe("FAIL");
    expect(report.rows.find((r) => r.id === "E3")?.status).toBe("FAIL");
    expect(report.rows.find((r) => r.id === "E4")?.status).toBe("FAIL");
    expect(report.findings.some((f) => f.includes(H_REPORT_PATH))).toBe(true);
  });

  it("FAILs E10 when W12-L report is missing or finalize p95 exceeds §O36 row 11 (5000ms)", () => {
    const missingL = baseFixture({ withGo: true });
    missingL.files = missingL.files.filter((f) => f.rel !== L_REPORT_PATH);
    const r1 = gate(missingL);
    expect(r1.verdict).toBe("FAIL");
    expect(r1.rows.find((r) => r.id === "E10")?.status).toBe("FAIL");

    const slowL = baseFixture({ withGo: true });
    fixtureFile(slowL, L_REPORT_PATH).content = lReport(5001);
    const r2 = gate(slowL);
    expect(r2.verdict).toBe("FAIL");
    expect(r2.rows.find((r) => r.id === "E10")?.status).toBe("FAIL");
  });

  it("rejects a skipped live-PG file (skipped > 0 or SKIPPED marker in log) and stale commits", () => {
    const skippedLive = baseFixture({ withGo: false });
    const spec = W12_VITEST_EVIDENCE.find((s) => s.name === "game-reserve.live-pg")!;
    fixtureFile(skippedLive, vitestReportPath(spec.name)).content = vitestJson([{ file: spec.file, statuses: ["skipped"] }]);
    const r1 = gate(skippedLive);
    expect(r1.verdict).toBe("FAIL");
    expect(r1.findings.some((f) => f.includes("skipped = 1 in W12 file"))).toBe(true);

    const skippedMarker = baseFixture({ withGo: false });
    fixtureFile(skippedMarker, vitestLogPath("w12-owner-race.live-pg")).content = "[w12-owner-race] SKIPPED: no pg\n";
    expect(gate(skippedMarker).verdict).toBe("FAIL");

    const stale = gate(baseFixture({ withGo: false }), {
      git: fakeGit({ committed: ["services/game-api/src/app.ts"] }),
    });
    expect(stale.verdict).toBe("FAIL");
    expect(stale.identity.current).toBe(false);
  });

  it("is 100% deterministic for a fixed input", () => {
    const indexPath = writeFixture(baseFixture({ withGo: false }));
    const r1 = evaluateRealtimeReadinessGate({ indexPath, git: fakeGit() });
    const r2 = evaluateRealtimeReadinessGate({ indexPath, git: fakeGit() });
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
  });

  it("FAILs when evidence-index.json is missing or sha256 mismatches", () => {
    const missing = evaluateRealtimeReadinessGate({ indexPath: path.join(tmpRoot, "none", INDEX_FILE_NAME), git: fakeGit() });
    expect(missing.verdict).toBe("FAIL");

    const fx = baseFixture({ withGo: false });
    const indexPath = writeFixture(fx);
    fs.appendFileSync(path.join(path.dirname(indexPath), H_REPORT_PATH), " ");
    const tampered = evaluateRealtimeReadinessGate({ indexPath, git: fakeGit() });
    expect(tampered.verdict).toBe("FAIL");
    expect(tampered.identity.reasons.some((r) => r.includes("sha256 mismatch"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence identity: W12-O AST masks
// ---------------------------------------------------------------------------------------------------------------------

const BOUNDARY_BASE = `export const migrationGovernance: Record<string, Ctx> = {
  learning: { migrationState: "LEGACY_AUTHORITY", currentAuthority: "legacy learning", notes: "learning notes" },
  "game-core": { migrationState: "LEGACY_AUTHORITY", currentAuthority: "game-api", notes: "game notes" },
  "realtime-game": { migrationState: "LEGACY_AUTHORITY", currentAuthority: "no Go runtime", notes: "greenfield" },
};
`;

const ARCH_BASE = `describe("M8 migration governance state machine", () => {
  it("keeps the Wave 2 / 3 / 5 / 6 governance notes truthful: local work exists", () => {
    expect("a").toContain("a");
  });
});
`;

function identityReasons(file: string, base: string, changed: string): string[] {
  const git = fakeGit({
    committed: [file],
    texts: { [`${EVIDENCE_COMMIT}:${file}`]: base, [`HEAD:${file}`]: changed },
  });
  return checkPostEvidenceDiff(git, EVIDENCE_COMMIT).reasons;
}

describe("W12-V evidence identity AST masks (W12-O registry files)", () => {
  it("accepts currentAuthority/notes edits on realtime-game & game-core, rejects other entries or fields", () => {
    expect(
      identityReasons(
        BOUNDARY_SCRIPT_PATH,
        BOUNDARY_BASE,
        BOUNDARY_BASE
          .replace('currentAuthority: "no Go runtime"', 'currentAuthority: "Go context deferred with documented contract"')
          .replace('notes: "game notes"', 'notes: "Wave 12 reserve + single-owner guard"'),
      ),
    ).toEqual([]);

    expect(
      identityReasons(
        BOUNDARY_SCRIPT_PATH,
        BOUNDARY_BASE,
        BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY", currentAuthority: "no Go runtime"', 'migrationState: "TARGET_AUTHORITY", currentAuthority: "no Go runtime"'),
      ).length,
    ).toBe(1);

    expect(
      identityReasons(
        BOUNDARY_SCRIPT_PATH,
        BOUNDARY_BASE,
        BOUNDARY_BASE.replace('notes: "learning notes"', 'notes: "changed"'),
      ).length,
    ).toBe(1);
  });

  it("accepts edits inside closure-coupling it and rejects journey-registry.ts or contexts.ts changes", () => {
    const extendedArch = ARCH_BASE.replace('expect("a").toContain("a");', 'expect("a").toContain("a");\n    expect("w12").toBe("w12");');
    expect(identityReasons(ARCHITECTURE_TEST_PATH, ARCH_BASE, extendedArch)).toEqual([]);

    const unmasked = checkPostEvidenceDiff(
      fakeGit({ committed: ["src/test/migration/e2e/journey-registry.ts"] }),
      EVIDENCE_COMMIT,
    ).reasons;
    expect(unmasked).toEqual(["post-evidence change outside docs/**, *.md and W12-O registry rows: src/test/migration/e2e/journey-registry.ts"]);
  });

  it("every mask locates its target in the real HEAD file", () => {
    const git = realGit(REPO_ROOT);
    for (const file of [BOUNDARY_SCRIPT_PATH, ARCHITECTURE_TEST_PATH]) {
      const text = git.show("HEAD", file);
      expect(text, file).not.toBeNull();
      const res = REGISTRY_MASKS[file]!(text!);
      expect(res, `${file}: ${res.ok ? "" : res.reason}`).toMatchObject({ ok: true });
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence collector
// ---------------------------------------------------------------------------------------------------------------------

describe("W12-V evidence collector", () => {
  it("cites only non-integration test files under vitest include roots, each once", () => {
    const files = W12_VITEST_EVIDENCE.map((s) => s.file);
    expect(new Set(files).size).toBe(files.length);
    expect(new Set(W12_VITEST_EVIDENCE.map((s) => s.name)).size).toBe(files.length);
    for (const file of files) {
      expect(file, file).toMatch(/^(src|packages|services)\/.+\.test\.ts$/);
      expect(file, file).not.toMatch(/\.integration\.test\.ts$/);
    }
  });

  it("isolates W12_* lane/report/go variables per command", () => {
    const parentEnv = { PATH: "p", W12_LIVE_PG_URL: "leak", W12_GO_REQUIRED: "1", W12_H_EVIDENCE_DIR: "leak" };
    const planNoGo = buildEvidencePlan({ evidenceDir: path.join(tmpRoot, "ev"), livePgUrl: LANE_URL, parentEnv, goApproved: false });
    expect(planNoGo.some((c) => c.kind.startsWith("go-"))).toBe(false);
    for (const c of planNoGo) {
      const isLive = c.kind === "vitest-live-pg";
      expect(c.env[LIVE_PG_REQUIRED_VAR]).toBe(isLive ? "1" : undefined);
      expect(c.env[LIVE_PG_URL_VAR]).toBe(isLive ? LANE_URL : undefined);
      expect(c.env[GO_REQUIRED_VAR]).toBeUndefined();
      const spec = W12_VITEST_EVIDENCE.find((s) => s.name === c.name);
      expect(c.env[H_EVIDENCE_DIR_VAR]).toBe(spec?.hEvidence ? path.join(tmpRoot, "ev", "w12h") : undefined);
      expect(c.env[L_EVIDENCE_DIR_VAR]).toBe(spec?.lEvidence ? path.join(tmpRoot, "ev", "w12l") : undefined);
    }

    const planGo = buildEvidencePlan({ evidenceDir: path.join(tmpRoot, "ev"), livePgUrl: LANE_URL, parentEnv, goApproved: true });
    expect(planGo.some((c) => c.name === GO_VET_COMMAND)).toBe(true);
    expect(planGo.find((c) => c.name === "neutral-contracts")?.env[GO_REQUIRED_VAR]).toBe("1");
  });

  it("refuses dirty tree, non-local lane URL, W12_* in .env, missing files, and non-target evidenceDir", () => {
    const opts = { livePgUrl: LANE_URL, parentEnv: {} };
    expect(() => preflight(tmpRoot, opts, [" M services/game-api/src/app.ts"])).toThrow(/outside docs/);
    expect(() => preflight(tmpRoot, { ...opts, livePgUrl: "postgresql://u:p@db.example.com:5432/x" }, [])).toThrow(/non-local host/);
    fs.writeFileSync(path.join(tmpRoot, ".env"), "W12_LIVE_PG_URL=postgresql://x\n");
    expect(() => preflight(tmpRoot, opts, [])).toThrow(/\.env defines W12_LIVE_PG_URL/);
    fs.rmSync(path.join(tmpRoot, ".env"));
    expect(() => preflight(tmpRoot, opts, [])).toThrow(/cited files are missing/);
    expect(() => preflight(tmpRoot, opts, [], path.join(tmpRoot, "evidence"))).toThrow(/must be inside services\/spring-platform/);
  });

  it("collectEvidence writes a valid Go-free index that evaluates to PARTIAL", async () => {
    const specs: VitestEvidenceSpec[] = W12_VITEST_EVIDENCE.filter((s) => !s.goOnly);
    for (const file of [
      ...specs.map((s) => s.file),
      "node_modules/tsx/dist/cli.mjs",
      "node_modules/vitest/vitest.mjs",
      "scripts/check-core-runtime-boundaries.ts",
      "contracts/codegen/generate.mjs",
    ]) {
      fs.mkdirSync(path.dirname(path.join(tmpRoot, file)), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, file), "");
    }
    fs.writeFileSync(
      path.join(tmpRoot, "scripts/check-core-runtime-boundaries.ts"),
      `export const migrationGovernance = {
        "game-core": { migrationState: "LEGACY_AUTHORITY", targetRuntime: "node", currentAuthority: "game-api", notes: "w12" },
        "realtime-game": { migrationState: "LEGACY_AUTHORITY", targetRuntime: "go", currentAuthority: "none", notes: "w12" },
      };`,
    );

    const evidenceDir = path.join(tmpRoot, "services/spring-platform/platform-app/target/w12-evidence");
    let wroteH = false;
    let wroteL = false;
    const deps: CollectDeps = {
      repoRoot: tmpRoot,
      evidenceDir,
      gitHead: () => EVIDENCE_COMMIT,
      gitPorcelain: () => [],
      run: async (command: PlannedCommand, absLog: string) => {
        fs.writeFileSync(absLog, `${command.name} ok\n`);
        const out = command.args.find((a) => a.startsWith("--outputFile.json="));
        if (out) {
          const files = command.file
            ? [{ file: command.file, statuses: ["passed"] as AssertionStatus[] }]
            : [{ file: "src/test/other.test.ts", statuses: ["passed", "skipped"] as AssertionStatus[] }];
          fs.writeFileSync(out.slice("--outputFile.json=".length), vitestJson(files));
        }
        if (command.env[H_EVIDENCE_DIR_VAR] && !wroteH) {
          wroteH = true;
          fs.writeFileSync(path.join(command.env[H_EVIDENCE_DIR_VAR], "w12-harness-report.json"), hReport());
        }
        if (command.env[L_EVIDENCE_DIR_VAR] && !wroteL) {
          wroteL = true;
          fs.writeFileSync(path.join(command.env[L_EVIDENCE_DIR_VAR], "w12-load-report.json"), lReport());
        }
        return 0;
      },
      now: () => "2026-11-20T12:00:00.000Z",
      log: () => undefined,
    };

    const { exitCode, index } = await collectEvidence(
      { livePgUrl: LANE_URL, parentEnv: { PATH: "p" }, goApproved: false, vitest: specs },
      deps,
    );
    expect(exitCode).toBe(0);
    expect(index?.goToolchain.status).toBe("NOT_RUN");

    const report = evaluateRealtimeReadinessGate({
      indexPath: path.join(evidenceDir, INDEX_FILE_NAME),
      git: fakeGit(),
      vitest: specs,
    });
    expect(report.verdict).toBe("PARTIAL");
    expect(report.findings).toEqual([]);
  });
});
