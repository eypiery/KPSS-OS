/**
 * W13-CG (`WAVE13_EXECUTION_BRIEF.md` §4 W13-CG) — Retirement-readiness gate & evidence collector tests (synthetic + real plan).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrationGovernance, type MigrationGovernanceContext } from "../../scripts/check-core-runtime-boundaries";
import {
  BOUNDARIES_COMMAND,
  CENSUS_COMMAND,
  FULL_VITEST_COMMAND,
  GATE_REPORT_COMMAND,
  INDEX_FILE_NAME,
  LIVE_PG_REQUIRED_VAR,
  LIVE_PG_URL_VAR,
  REPO_ROOT,
  W13_VITEST_EVIDENCE,
  buildEvidencePlan,
  collectEvidence,
  countsFor,
  preflight,
  sha256Hex,
  vitestLogPath,
  vitestReportPath,
  w13FileRecords,
  type CollectDeps,
  type EvidenceCommandRecord,
  type EvidenceEntry,
  type EvidenceKind,
  type PathMode,
  type PlannedCommand,
  type VitestEvidenceSpec,
} from "../../scripts/w13/collect-evidence";
import {
  ARCHITECTURE_TEST_PATH,
  BOUNDARY_SCRIPT_PATH,
  EXPECTED_PLAN_ROW_IDS,
  JOURNEY_REGISTRY_PATH,
  PATH_B_REGISTRY_MASKS,
  RETIREMENT_PLAN_PATH,
  checkPostEvidenceDiff,
  evaluateDocsOnlyGate,
  evaluateRetirementReadinessGate,
  loadKnownExternalGates,
  realGitW13,
  type CommitLogEntry,
  type W13GitPort,
} from "../../scripts/w13/retirement-readiness-gate";

const BASE_COMMIT = "0".repeat(40);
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
      assertionResults: f.statuses.map((status, i) => ({
        title: `case ${i}`,
        fullName: `${f.file} case ${i}`,
        status,
      })),
    })),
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
  w13Files: unknown[];
  pathMode?: PathMode;
  patchEntries?: (entries: EvidenceEntry[]) => void;
}

const FULL_RUN_FILES = [
  ...W13_VITEST_EVIDENCE.map((s) => ({
    file: s.file,
    statuses: [s.livePg ? ("skipped" as AssertionStatus) : ("passed" as AssertionStatus)],
  })),
  { file: "src/test/w5-ke-shadow-e2e.test.ts", statuses: ["passed"] as AssertionStatus[] },
];

function baseFixture(): Fixture {
  const files: FixtureFile[] = [];
  const commands: EvidenceCommandRecord[] = [];
  const addLog = (
    name: string,
    log: string,
    producerSlice: string,
    kind: EvidenceCommandRecord["kind"],
    extra: Partial<EvidenceCommandRecord> = {},
    lane?: string,
  ): void => {
    files.push({
      rel: log,
      content: `${name} ok\n`,
      kind: "log",
      producerSlice,
      command: name,
      exitCode: 0,
      ...(lane ? { livePgHostPort: lane } : {}),
    });
    commands.push({ name, kind, producerSlice, exitCode: 0, log, ...extra });
  };

  addLog(BOUNDARIES_COMMAND, `commands/${BOUNDARIES_COMMAND}.log`, "W13 (test:boundaries)", "boundaries");
  addLog(FULL_VITEST_COMMAND, vitestLogPath(FULL_VITEST_COMMAND), "W13 (full vitest)", "vitest-full", {
    report: vitestReportPath(FULL_VITEST_COMMAND),
  });
  files.push({
    rel: vitestReportPath(FULL_VITEST_COMMAND),
    content: vitestJson(FULL_RUN_FILES),
    kind: "vitest-json",
    producerSlice: "W13 (full vitest)",
    command: FULL_VITEST_COMMAND,
    exitCode: 0,
  });

  for (const spec of W13_VITEST_EVIDENCE) {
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

  addLog(CENSUS_COMMAND, `commands/${CENSUS_COMMAND}.log`, "W13-CG", "auth-census");
  addLog(GATE_REPORT_COMMAND, `commands/${GATE_REPORT_COMMAND}.log`, "W13-CG", "gate-report");

  return {
    files,
    commands,
    porcelainAtStart: [],
    porcelainAtEnd: [" M docs/architecture/WAVE13_EXECUTION_BRIEF.md"],
    w13Files: w13FileRecords(),
    pathMode: "A",
  };
}

function fixtureFile(fx: Fixture, rel: string): FixtureFile {
  const f = fx.files.find((x) => x.rel === rel);
  if (!f) throw new Error(`fixture has no ${rel}`);
  return f;
}

let tmpRoot: string;

beforeEach(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "w13cg-"));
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
    pathMode: fx.pathMode ?? "A",
    sharedRun: null,
    porcelainAtStart: fx.porcelainAtStart,
    porcelainAtEnd: fx.porcelainAtEnd,
    startedAt: "2026-11-20T10:00:00.000Z",
    finishedAt: "2026-11-20T10:25:00.000Z",
    w13Files: fx.w13Files,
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
    commits?: CommitLogEntry[];
  } = {},
): W13GitPort {
  return {
    head: () => HEAD_COMMIT,
    commitExists: () => options.commitExists ?? true,
    diffNames: (_from, to) => (to === null ? (options.worktree ?? []) : (options.committed ?? [])),
    untracked: () => options.untracked ?? [],
    show: (rev, file) => options.texts?.[`${rev}:${file}`] ?? null,
    readWorktree: (file) => options.texts?.[`worktree:${file}`] ?? null,
    commitLog: () => options.commits ?? [],
  };
}

function runGate(
  fx: Fixture,
  overrides: {
    git?: W13GitPort;
    pathMode?: PathMode;
    baseCommit?: string | null;
    governance?: Readonly<Record<string, MigrationGovernanceContext>>;
    retirementPlanMarkdown?: string;
    ledgerMarkdown?: string;
  } = {},
) {
  return evaluateRetirementReadinessGate({
    indexPath: writeFixture(fx),
    git: overrides.git ?? fakeGit(),
    pathMode: overrides.pathMode,
    baseCommit: overrides.baseCommit ?? BASE_COMMIT,
    governance: overrides.governance,
    sourceInputs:
      overrides.retirementPlanMarkdown || overrides.ledgerMarkdown
        ? {
            ...(overrides.retirementPlanMarkdown
              ? { retirementPlanMarkdown: overrides.retirementPlanMarkdown }
              : {}),
            ...(overrides.ledgerMarkdown ? { ledgerMarkdown: overrides.ledgerMarkdown } : {}),
          }
        : undefined,
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Tests 1–8 from WAVE13_EXECUTION_BRIEF.md §4 W13-CG
// ---------------------------------------------------------------------------------------------------------------------

describe("W13-CG retirement-readiness gate (synthetic & real plan)", () => {
  it("7. PASSes a clean synthetic index", () => {
    const report = runGate(baseFixture());
    expect(report.identity).toEqual({ current: true, reasons: [] });
    expect(report.findings).toEqual([]);
    expect(report.verdict).toBe("PASS");
    expect(report.liveSkipsInFullRun).toHaveLength(5);
    expect(report.blockedRows).toHaveLength(33);
    expect(Array.isArray(report.routeToOwningO)).toBe(true);

    const staleReport = runGate(baseFixture(), {
      governance: {
        ...migrationGovernance,
        planner: {
          ...migrationGovernance.planner!,
          notes: "Spring Planner target migration has not begun",
        },
      },
    });
    expect(staleReport.routeToOwningO).toContain("ROUTE_TO_OWNING_O planner.notes (owner: W8-O)");
  });

  it("1. FAILS with RETIREMENT_CLAIM_WITHOUT_CERTIFICATION when a synthetic registry has LEGACY_RETIRED", () => {
    const retiredGovernance: Record<string, MigrationGovernanceContext> = {
      ...migrationGovernance,
      learning: {
        ...migrationGovernance.learning!,
        migrationState: "LEGACY_RETIRED",
      },
    };
    const r1 = runGate(baseFixture(), { governance: retiredGovernance });
    expect(r1.verdict).toBe("FAIL");
    expect(
      r1.findings.some(
        (f) => f.includes("RETIREMENT_CLAIM_WITHOUT_CERTIFICATION") && f.includes("'learning'"),
      ),
    ).toBe(true);

    // Also reject LEGACY_READ_ONLY without CERTIFIED cutover gate
    const readOnlyGov: Record<string, MigrationGovernanceContext> = {
      ...migrationGovernance,
      planner: {
        ...migrationGovernance.planner!,
        migrationState: "LEGACY_READ_ONLY",
      },
    };
    const r2 = runGate(baseFixture(), { governance: readOnlyGov });
    expect(r2.verdict).toBe("FAIL");
    expect(
      r2.findings.some(
        (f) => f.includes("RETIREMENT_CLAIM_WITHOUT_CERTIFICATION") && f.includes("'planner'"),
      ),
    ).toBe(true);
  });

  it("2. enforces commit attribution: W13 migration -> DESTRUCTIVE_SCOPE, W12-G migration -> IGNORED_NON_W13, W13 out-of-scope -> SCOPE_OUTSIDE_ALLOWLIST", () => {
    const commits: CommitLogEntry[] = [
      {
        sha: "1111111111111111111111111111111111111111",
        subject: "fix(w13): W13-J add bogus migration",
        files: ["src/db/migrations/0055_x.sql"],
      },
      {
        sha: "2222222222222222222222222222222222222222",
        subject: "feat(w12): W12-G realtime ownership migration",
        files: ["services/game-api/db/migrations/0003_x.sql"],
      },
      {
        sha: "3333333333333333333333333333333333333333",
        subject: "chore(w13): W13-C accidental game-api edit",
        files: ["services/game-api/src/x.ts"],
      },
    ];

    const report = runGate(baseFixture(), { git: fakeGit({ commits }) });
    expect(report.verdict).toBe("FAIL");
    expect(
      report.findings.some(
        (f) =>
          f.includes("DESTRUCTIVE_SCOPE") &&
          f.includes("1111111111111111111111111111111111111111") &&
          f.includes("src/db/migrations/0055_x.sql"),
      ),
    ).toBe(true);
    expect(
      report.findings.some(
        (f) =>
          f.includes("SCOPE_OUTSIDE_ALLOWLIST") &&
          f.includes("3333333333333333333333333333333333333333") &&
          f.includes("services/game-api/src/x.ts"),
      ),
    ).toBe(true);
    expect(report.ignoredNonW13).toEqual([
      "IGNORED_NON_W13 2222222222222222222222222222222222222222 feat(w12): W12-G realtime ownership migration",
    ]);
    // Ensure W12-G migration was not flagged
    expect(report.findings.some((f) => f.includes("2222222222222222222222222222222222222222"))).toBe(
      false,
    );

    // Also test W12-G alone in range PASSES
    const w12Only = runGate(baseFixture(), {
      git: fakeGit({ commits: [commits[1]!] }),
    });
    expect(w12Only.verdict).toBe("PASS");
    expect(w12Only.ignoredNonW13).toHaveLength(1);
  });

  it("2b. detects AST literal edits to migrationGovernance / residualCoreTables / allowedLegacyFiles / calleeRegistrySlots in W13 commits", () => {
    const sha = "4444444444444444444444444444444444444444";
    const beforeSource = `
      export const migrationGovernance = { learning: { migrationState: "LEGACY_AUTHORITY" } };
      export const residualCoreTables = { domain_outbox: { classification: "ACTIVE_RESIDUAL" } };
      export const allowedLegacyFiles = [{ path: "src/db/", domains: [], reason: "db" }];
      export const dbConnectionOwnership = [{ ownerKey: "core", envVars: ["DATABASE_URL"] }];
      export function check() { const calleeRegistrySlots = [["a", "B"]] as const; return calleeRegistrySlots; }
    `;
    const validRaEdit = beforeSource.replace(
      '[{ ownerKey: "core", envVars: ["DATABASE_URL"] }]',
      '[{ ownerKey: "core", envVars: ["DATABASE_URL"] }, { ownerKey: "node-event-backbone", envVars: ["EVENT_BACKBONE_DATABASE_URL"] }]',
    );
    const forbiddenEdit = beforeSource.replace(
      'migrationState: "LEGACY_AUTHORITY"',
      'migrationState: "LEGACY_RETIRED"',
    );

    const allowedReport = runGate(baseFixture(), {
      git: fakeGit({
        commits: [{ sha, subject: "feat(w13): W13-RA register backbone", files: [BOUNDARY_SCRIPT_PATH] }],
        texts: {
          [`${sha}^:${BOUNDARY_SCRIPT_PATH}`]: beforeSource,
          [`${sha}:${BOUNDARY_SCRIPT_PATH}`]: validRaEdit,
        },
      }),
    });
    expect(allowedReport.verdict).toBe("PASS");

    const forbiddenReport = runGate(baseFixture(), {
      git: fakeGit({
        commits: [{ sha, subject: "feat(w13): W13-RA mutate governance", files: [BOUNDARY_SCRIPT_PATH] }],
        texts: {
          [`${sha}^:${BOUNDARY_SCRIPT_PATH}`]: beforeSource,
          [`${sha}:${BOUNDARY_SCRIPT_PATH}`]: forbiddenEdit,
        },
      }),
    });
    expect(forbiddenReport.verdict).toBe("FAIL");
    expect(forbiddenReport.findings).toContain(
      `DESTRUCTIVE_SCOPE: commit ${sha} (feat(w13): W13-RA mutate governance) modified migrationGovernance in ${BOUNDARY_SCRIPT_PATH}`,
    );
  });

  it("3. validates plan gate IDs: rejects W99-EXT-NOPE and W*-EXT-SERVICE-IDENTITY with UNKNOWN_GATE, accepts W13-EXT-HOSTED-CI", () => {
    const realPlan = fs.readFileSync(path.join(REPO_ROOT, RETIREMENT_PLAN_PATH), "utf-8");

    const badUnknown = realPlan.replace("`W13-EXT-HOSTED-CI`", "`W99-EXT-NOPE`");
    const r1 = runGate(baseFixture(), { retirementPlanMarkdown: badUnknown });
    expect(r1.verdict).toBe("FAIL");
    expect(r1.findings.some((f) => f.includes("UNKNOWN_GATE") && f.includes("W99-EXT-NOPE"))).toBe(true);

    const badWildcard = realPlan.replace("`W6-EXT-SERVICE-IDENTITY`", "`W*-EXT-SERVICE-IDENTITY`");
    const r2 = runGate(baseFixture(), { retirementPlanMarkdown: badWildcard });
    expect(r2.verdict).toBe("FAIL");
    expect(
      r2.findings.some((f) => f.includes("UNKNOWN_GATE") && f.includes("W*-EXT-SERVICE-IDENTITY")),
    ).toBe(true);

    // W13-EXT-HOSTED-CI comes from WAVE13_EXECUTION_BRIEF.md §6 and passes
    const known = loadKnownExternalGates(REPO_ROOT);
    expect(known.allGateIds.has("W13-EXT-HOSTED-CI")).toBe(true);
    const r3 = runGate(baseFixture(), { retirementPlanMarkdown: realPlan });
    expect(r3.verdict).toBe("PASS");
  });

  it("4. parses the real WAVE13_RETIREMENT_PLAN.md with all R-01..R-33 rows and passes check (c) & --docs-only", () => {
    const docsReport = evaluateDocsOnlyGate({ repoRoot: REPO_ROOT });
    expect(docsReport.findings).toEqual([]);
    expect(docsReport.verdict).toBe("PASS");
    expect(docsReport.blockedRows).toHaveLength(33);
    for (const id of EXPECTED_PLAN_ROW_IDS) {
      expect(docsReport.blockedRows.some((line) => line.startsWith(`BLOCKED ${id} `))).toBe(true);
    }
  });

  it("5. skipped counts: solo live skip FAILS; W13 live skip in full run PASSES and is listed; non-W13 skip in full run PASSES and is listed", () => {
    // 5a: solo live run skipped: 1 FAILS
    const soloSkip = baseFixture();
    const liveSpec = W13_VITEST_EVIDENCE.find((s) => s.livePg)!;
    fixtureFile(soloSkip, vitestReportPath(liveSpec.name)).content = vitestJson([
      { file: liveSpec.file, statuses: ["passed", "skipped"] },
    ]);
    const rSolo = runGate(soloSkip);
    expect(rSolo.verdict).toBe("FAIL");
    expect(
      rSolo.findings.some((f) => f.includes("skipped = 1 in W13 file") && f.includes(liveSpec.file)),
    ).toBe(true);

    // 5b & 5c: W13 live skip in full run + non-W13 skip in full run both PASS and are listed
    const fullSkip = baseFixture();
    const filesWithSkips = FULL_RUN_FILES.map((f) =>
      f.file === "src/test/w5-ke-shadow-e2e.test.ts"
        ? { file: f.file, statuses: ["passed", "skipped"] as AssertionStatus[] }
        : f,
    );
    fixtureFile(fullSkip, vitestReportPath(FULL_VITEST_COMMAND)).content = vitestJson(filesWithSkips);
    const rFull = runGate(fullSkip);
    expect(rFull.verdict).toBe("PASS");
    expect(rFull.liveSkipsInFullRun).toHaveLength(5);
    expect(
      rFull.liveSkipsInFullRun.some((line) =>
        line.includes("LIVE_SKIP_IN_FULL_RUN") && line.includes(liveSpec.file),
      ),
    ).toBe(true);
    expect(rFull.toleratedSkips).toContainEqual({
      file: "C:/Projects/KPSS-OS/src/test/w5-ke-shadow-e2e.test.ts",
      skipped: 1,
      kind: "NON_W13_SKIP_IN_FULL_RUN",
    });
  });

  it("6. FAILS on stale evidence commit, post-evidence non-doc change, sha256 mismatch, or porcelain outside docs/**", () => {
    const staleCode = runGate(baseFixture(), {
      git: fakeGit({ committed: ["scripts/w13/collect-evidence.ts"] }),
    });
    expect(staleCode.verdict).toBe("FAIL");
    expect(staleCode.identity.current).toBe(false);
    expect(staleCode.identity.reasons[0]).toContain("Path A");

    const missingCommit = runGate(baseFixture(), {
      git: fakeGit({ commitExists: false }),
    });
    expect(missingCommit.verdict).toBe("FAIL");
    expect(missingCommit.identity.reasons[0]).toContain("is not a commit of this repository");

    const dirtyFx = baseFixture();
    dirtyFx.porcelainAtEnd = [" M services/planner-api/src/index.ts"];
    const dirtyReport = runGate(dirtyFx);
    expect(dirtyReport.verdict).toBe("FAIL");
    expect(dirtyReport.identity.reasons[0]).toContain("porcelainAtEnd lists changes outside docs/**");

    const tamperedFx = baseFixture();
    const idxPath = writeFixture(tamperedFx);
    fs.appendFileSync(path.join(path.dirname(idxPath), vitestReportPath("w13-auth-census")), " ");
    const tamperedReport = evaluateRetirementReadinessGate({
      indexPath: idxPath,
      git: fakeGit(),
      baseCommit: BASE_COMMIT,
    });
    expect(tamperedReport.verdict).toBe("FAIL");
    expect(tamperedReport.identity.reasons[0]).toContain("sha256 mismatch");
  });

  it("8. Path-B identity accepts masked W12-O field changes and rejects unmasked changes in the same files", () => {
    const BOUNDARY_BASE = `export const migrationGovernance = {
  learning: { migrationState: "LEGACY_AUTHORITY", currentAuthority: "progress-api", notes: "learning" },
  "game-core": { migrationState: "LEGACY_AUTHORITY", currentAuthority: "game-api", notes: "game-core old" },
  "realtime-game": { migrationState: "LEGACY_AUTHORITY", currentAuthority: "no Go runtime", notes: "realtime old" },
};
`;
    const ARCH_BASE = `describe("M8 migration governance state machine", () => {
  it("lists contexts", () => { expect(1).toBe(1); });
  it("keeps the Wave 2 / 6 / 7 governance notes truthful", () => { expect("a").toContain("a"); });
});
`;
    const JOURNEY_BASE = `export const CRITICAL_JOURNEYS = Object.freeze([
  { id: "CJ-AUTH-LOGIN", status: "CURRENTLY_RUNNABLE", routePath: "/giris" },
  { id: "CJ-GAME-SESSION", status: "CURRENTLY_RUNNABLE", cutoverGate: "Wave 12 - Realtime Game (Go)", routePath: "/oyun" },
]);
`;

    const idReasons = (file: string, base: string, changed: string) =>
      checkPostEvidenceDiff(
        fakeGit({
          committed: [file],
          texts: { [`${EVIDENCE_COMMIT}:${file}`]: base, [`HEAD:${file}`]: changed },
        }),
        EVIDENCE_COMMIT,
        "B",
      ).reasons;

    // Accepted masked changes
    expect(
      idReasons(
        BOUNDARY_SCRIPT_PATH,
        BOUNDARY_BASE,
        BOUNDARY_BASE.replace('notes: "realtime old"', 'notes: "W12-O updated"').replace(
          'currentAuthority: "game-api"',
          'currentAuthority: "game-api (W12 local)"',
        ),
      ),
    ).toEqual([]);
    expect(
      idReasons(
        ARCHITECTURE_TEST_PATH,
        ARCH_BASE,
        ARCH_BASE.replace(
          'expect("a").toContain("a");',
          'expect("a").toContain("a");\n    expect("W12").toContain("W12");',
        ),
      ),
    ).toEqual([]);
    expect(
      idReasons(
        JOURNEY_REGISTRY_PATH,
        JOURNEY_BASE,
        JOURNEY_BASE.replace(
          'routePath: "/oyun"',
          'routePath: "/oyun", blockerReason: "W12-O local only", notes: "Go deferred"',
        ),
      ),
    ).toEqual([]);

    // Rejected unmasked changes in the same files
    expect(
      idReasons(
        BOUNDARY_SCRIPT_PATH,
        BOUNDARY_BASE,
        BOUNDARY_BASE.replace('notes: "learning"', 'notes: "tampered"'),
      )[0],
    ).toContain("changed outside the W12-O-owned rows");
    expect(
      idReasons(
        BOUNDARY_SCRIPT_PATH,
        BOUNDARY_BASE,
        BOUNDARY_BASE.replace('migrationState: "LEGACY_AUTHORITY", currentAuthority: "game-api"', 'migrationState: "TARGET_AUTHORITY", currentAuthority: "game-api"'),
      )[0],
    ).toContain("changed outside the W12-O-owned rows");
    expect(
      idReasons(
        ARCHITECTURE_TEST_PATH,
        ARCH_BASE,
        ARCH_BASE.replace("expect(1).toBe(1);", "expect(1).toBe(2);"),
      )[0],
    ).toContain("changed outside the W12-O-owned rows");
    expect(
      idReasons(
        JOURNEY_REGISTRY_PATH,
        JOURNEY_BASE,
        JOURNEY_BASE.replace('status: "CURRENTLY_RUNNABLE", cutoverGate', 'status: "FUTURE_CONTEXT_REQUIRED", cutoverGate'),
      )[0],
    ).toContain("changed outside the W12-O-owned rows");

    // Path A rejects those same files even if masked-equal on Path B
    expect(
      checkPostEvidenceDiff(
        fakeGit({
          committed: [BOUNDARY_SCRIPT_PATH],
          texts: { [`${EVIDENCE_COMMIT}:${BOUNDARY_SCRIPT_PATH}`]: BOUNDARY_BASE, [`HEAD:${BOUNDARY_SCRIPT_PATH}`]: BOUNDARY_BASE },
        }),
        EVIDENCE_COMMIT,
        "A",
      ).reasons[0],
    ).toContain("Path A");
  });

  it("8b. every Path-B AST mask locates its target in the real files at HEAD", () => {
    const git = realGitW13(REPO_ROOT);
    for (const file of [BOUNDARY_SCRIPT_PATH, ARCHITECTURE_TEST_PATH, JOURNEY_REGISTRY_PATH]) {
      const text = git.show("HEAD", file);
      expect(text, file).not.toBeNull();
      const masked = PATH_B_REGISTRY_MASKS[file]!(text!);
      expect(masked, `${file}: ${masked.ok ? "" : masked.reason}`).toMatchObject({ ok: true });
    }
  });

  it("checks W13 brief §6 and closure wording rejections in --docs-only", () => {
    const badClosure = evaluateDocsOnlyGate({
      repoRoot: REPO_ROOT,
      closureMarkdown: "# Wave 13 Closure\nTARGET MIGRATION COMPLETE\n",
      requireClosure: true,
    });
    expect(badClosure.verdict).toBe("FAIL");
    expect(badClosure.findings.some((f) => f.includes("DOCS_CLAIM_VIOLATION"))).toBe(true);

    const goodClosure = evaluateDocsOnlyGate({
      repoRoot: REPO_ROOT,
      closureMarkdown:
        "# Wave 13 Closure\nStatus: local preparation only; zero retirements; every retirement row EXTERNAL.\n",
      requireClosure: true,
    });
    expect(goodClosure.verdict).toBe("PASS");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence collector tests
// ---------------------------------------------------------------------------------------------------------------------

describe("W13-CG evidence collector", () => {
  it("cites only non-integration vitest files and builds isolated child envs", () => {
    const files = W13_VITEST_EVIDENCE.map((s) => s.file);
    expect(new Set(files).size).toBe(files.length);
    for (const file of files) {
      expect(file, file).toMatch(/^(src|services)\/.+\.test\.ts$/);
      expect(file, file).not.toMatch(/\.integration\.test\.ts$/);
    }

    const plan = buildEvidencePlan({
      evidenceDir: path.join(tmpRoot, "ev"),
      livePgUrl: LANE_URL,
      parentEnv: { PATH: "p", W13_LIVE_PG_URL: "leak", W13_LIVE_PG_REQUIRED: "1" },
    });
    for (const c of plan) {
      const lane = c.kind === "vitest-live-pg";
      expect(c.env[LIVE_PG_REQUIRED_VAR], c.name).toBe(lane ? "1" : undefined);
      expect(c.env[LIVE_PG_URL_VAR], c.name).toBe(lane ? LANE_URL : undefined);
    }
    expect(plan.slice(0, 2).map((c) => c.name)).toEqual([BOUNDARIES_COMMAND, FULL_VITEST_COMMAND]);
  });

  it("refuses dirty porcelain, non-local lane URL, W13_* in .env, missing files, and non-target evidenceDir", () => {
    const opts = { livePgUrl: LANE_URL, parentEnv: {} };
    expect(() => preflight(tmpRoot, opts, [" M services/planner-api/src/index.ts"])).toThrow(/outside docs/);
    expect(() =>
      preflight(tmpRoot, { ...opts, livePgUrl: "postgresql://u:p@db.example.com:5432/x" }, []),
    ).toThrow(/non-local host/);
    fs.writeFileSync(path.join(tmpRoot, ".env"), "W13_LIVE_PG_URL=postgresql://x\n");
    expect(() => preflight(tmpRoot, opts, [" M docs/x.md"])).toThrow(/\.env defines W13_LIVE_PG_URL/);
    fs.rmSync(path.join(tmpRoot, ".env"));
    expect(() => preflight(tmpRoot, opts, [])).toThrow(/cited files are missing/);
    expect(() => preflight(tmpRoot, opts, [], path.join(tmpRoot, "evidence"))).toThrow(
      /must be inside services\/spring-platform/,
    );
  });

  it("writes a Path-A index the gate accepts, and supports --shared-run Path-B indexing", async () => {
    const specs: readonly VitestEvidenceSpec[] = W13_VITEST_EVIDENCE;
    const requiredSupport = [
      ...specs.map((s) => s.file),
      "node_modules/tsx/dist/cli.mjs",
      "node_modules/vitest/vitest.mjs",
      "scripts/check-core-runtime-boundaries.ts",
      "scripts/w13/auth-census.ts",
      "scripts/w13/auth-census.baseline.json",
      "scripts/w13/retirement-readiness-gate.ts",
    ];
    for (const file of requiredSupport) {
      fs.mkdirSync(path.dirname(path.join(tmpRoot, file)), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, file), "");
    }

    const evidenceDir = path.join(tmpRoot, "services/spring-platform/platform-app/target/w13-evidence");
    const mockDeps: CollectDeps = {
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
            : FULL_RUN_FILES;
          fs.writeFileSync(out.slice("--outputFile.json=".length), vitestJson(files));
        }
        return 0;
      },
      now: () => "2026-11-20T12:00:00.000Z",
      log: () => undefined,
    };

    const { exitCode, index } = await collectEvidence({ livePgUrl: LANE_URL, parentEnv: {} }, mockDeps);
    expect(exitCode).toBe(0);
    expect(index?.pathMode).toBe("A");

    const report = evaluateRetirementReadinessGate({
      indexPath: path.join(evidenceDir, INDEX_FILE_NAME),
      git: fakeGit(),
      repoRoot: REPO_ROOT,
      baseCommit: BASE_COMMIT,
    });
    expect(report.verdict).toBe("PASS");

    // Path B --shared-run
    const sharedDir = path.join(tmpRoot, "shared-ev12");
    fs.mkdirSync(sharedDir, { recursive: true });
    fs.writeFileSync(path.join(sharedDir, "vitest-full.json"), vitestJson(FULL_RUN_FILES));
    fs.writeFileSync(path.join(sharedDir, "boundaries.json"), JSON.stringify({ ok: true, exitCode: 0 }));

    const ranCommands: string[] = [];
    const { exitCode: exitB, index: indexB } = await collectEvidence(
      { livePgUrl: LANE_URL, parentEnv: {}, sharedRunPath: sharedDir },
      {
        ...mockDeps,
        run: async (command, absLog) => {
          ranCommands.push(command.name);
          return mockDeps.run(command, absLog);
        },
      },
    );
    expect(exitB).toBe(0);
    expect(indexB?.pathMode).toBe("B");
    expect(indexB?.sharedRun).not.toBeNull();
    expect(ranCommands).not.toContain(BOUNDARIES_COMMAND);
    expect(ranCommands).not.toContain(FULL_VITEST_COMMAND);

    const reportB = evaluateRetirementReadinessGate({
      indexPath: path.join(evidenceDir, INDEX_FILE_NAME),
      git: fakeGit(),
      repoRoot: REPO_ROOT,
      baseCommit: BASE_COMMIT,
    });
    expect(reportB.pathMode).toBe("B");
    expect(reportB.verdict).toBe("PASS");
  });
});
