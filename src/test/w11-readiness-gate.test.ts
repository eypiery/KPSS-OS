/**
 * W11-V (WAVE11_EXECUTION_BRIEF §4 "W11-V") — the readiness gate and the evidence collector, on synthetic evidence.
 *
 * The real run happens once in the Wave 11 tail; these tests prove that the gate FAILs / PASSes for the reasons the brief
 * names (skips scoped to W11 files, the full run gated on failures only, stale commits, W11-X journeys and counts,
 * porcelain), that the four AST masks accept a change confined to their masked field and reject anything else, and that
 * the collector isolates the live-PG / W11-X / scratch-DB variables per command and writes an index the gate accepts.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BOUNDARIES_COMMAND,
  CONTRACTS_COMMAND,
  FULL_VITEST_COMMAND,
  INDEX_FILE_NAME,
  LIVE_PG_REQUIRED_VAR,
  LIVE_PG_URL_VAR,
  MIGRATE_CONTEXTS,
  MIGRATE_DB_VARIABLE,
  MIGRATE_STRIPPED_VARIABLES,
  REPO_ROOT,
  W11_VITEST_EVIDENCE,
  W11X_EXPECTED_COUNTS,
  W11X_JOURNEYS,
  W11X_REPORT_SCHEMA,
  X_EVIDENCE_DIR_VAR,
  X_REPORT_PATH,
  buildEvidencePlan,
  collectEvidence,
  countsFor,
  migrateCommandName,
  preflight,
  sha256Hex,
  vitestLogPath,
  vitestReportPath,
  w11FileRecords,
  type CollectDeps,
  type EvidenceCommandRecord,
  type EvidenceEntry,
  type EvidenceKind,
  type PlannedCommand,
  type VitestEvidenceSpec,
} from "../../scripts/w11/collect-evidence";
import {
  ARCHITECTURE_TEST_PATH,
  BOUNDARY_SCRIPT_PATH,
  CONTEXTS_PATH,
  JOURNEY_REGISTRY_PATH,
  REGISTRY_MASKS,
  checkPostEvidenceDiff,
  evaluateNodeDomainReadinessGate,
  realGit,
  type GitPort,
} from "../../scripts/w11/node-domain-readiness-gate";

const EVIDENCE_COMMIT = "a".repeat(40);
const HEAD_COMMIT = "b".repeat(40);
const LANE_URL = "postgresql://postgres:postgres@127.0.0.1:54371/postgres";
const LANE = "127.0.0.1:54371";

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic evidence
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

interface XJourney {
  status: string;
  counts: Record<string, unknown>;
  failure?: string;
}

/** A W11-X report in W11-X's own format (`src/test/w11-node-domains-e2e/report.ts` `W11XReport`). */
function xReport(mutate?: (journeys: Record<string, XJourney>) => void, notRunJourneys: string[] = []): string {
  const journeys: Record<string, XJourney> = {};
  for (const j of W11X_JOURNEYS) journeys[j] = { status: "PASS", counts: { ...W11X_EXPECTED_COUNTS[j] } };
  mutate?.(journeys);
  return `${JSON.stringify({ schema: W11X_REPORT_SCHEMA, generatedAt: "2026-11-20T10:30:00.000Z", postgresServerVersion: "17.6", journeys, notRunJourneys })}\n`;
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
  w11Files: unknown[];
  /** Applied to the computed entries before the index is written. */
  patchEntries?: (entries: EvidenceEntry[]) => void;
}

const FULL_RUN_FILES = [
  ...W11_VITEST_EVIDENCE.map((s) => ({ file: s.file, statuses: ["passed"] as AssertionStatus[] })),
  { file: "src/test/w5-ke-shadow-e2e.test.ts", statuses: ["passed"] as AssertionStatus[] },
];

function baseFixture(): Fixture {
  const files: FixtureFile[] = [];
  const commands: EvidenceCommandRecord[] = [];
  const addLog = (name: string, log: string, producerSlice: string, kind: EvidenceCommandRecord["kind"], extra: Partial<EvidenceCommandRecord> = {}, lane?: string): void => {
    files.push({ rel: log, content: `${name} ok\n`, kind: "log", producerSlice, command: name, exitCode: 0, ...(lane ? { livePgHostPort: lane } : {}) });
    commands.push({ name, kind, producerSlice, exitCode: 0, log, ...extra });
  };
  addLog(BOUNDARIES_COMMAND, `commands/${BOUNDARIES_COMMAND}.log`, "W11 (test:boundaries)", "boundaries");
  addLog(CONTRACTS_COMMAND, `commands/${CONTRACTS_COMMAND}.log`, "W11 (contracts:check)", "contracts-check");
  addLog(FULL_VITEST_COMMAND, vitestLogPath(FULL_VITEST_COMMAND), "W11 (full vitest)", "vitest-full", { report: vitestReportPath(FULL_VITEST_COMMAND) });
  files.push({ rel: vitestReportPath(FULL_VITEST_COMMAND), content: vitestJson(FULL_RUN_FILES), kind: "vitest-json", producerSlice: "W11 (full vitest)", command: FULL_VITEST_COMMAND, exitCode: 0 });
  for (const spec of W11_VITEST_EVIDENCE) {
    const lane = spec.livePg || spec.xEvidence ? LANE : undefined;
    const kind = spec.xEvidence ? "vitest-x" : spec.livePg ? "vitest-live-pg" : "vitest-targeted";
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
  for (const ctx of MIGRATE_CONTEXTS) addLog(migrateCommandName(ctx), `commands/${migrateCommandName(ctx)}.log`, "W11 (migrate-service-db)", "migrate", {}, LANE);
  files.push({ rel: X_REPORT_PATH, content: xReport(), kind: "x-report", producerSlice: "W11-X" });
  return { files, commands, porcelainAtStart: [], porcelainAtEnd: [" M docs/architecture/WAVE11_EXECUTION_BRIEF.md"], w11Files: w11FileRecords() };
}

function fixtureFile(fx: Fixture, rel: string): FixtureFile {
  const f = fx.files.find((x) => x.rel === rel);
  if (!f) throw new Error(`fixture has no ${rel}`);
  return f;
}

let tmpRoot: string;

beforeEach(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "w11v-"));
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
    finishedAt: "2026-11-20T10:45:00.000Z",
    w11Files: fx.w11Files,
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

function gate(fx: Fixture, git: GitPort = fakeGit()) {
  return evaluateNodeDomainReadinessGate({ indexPath: writeFixture(fx), git });
}

// ---------------------------------------------------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------------------------------------------------

describe("W11-V node-domain readiness gate (synthetic evidence index)", () => {
  it("PASSes a complete, current index (baseline for every rejection below)", () => {
    const report = gate(baseFixture());
    expect(report.findings).toEqual([]);
    expect(report.identity).toEqual({ current: true, reasons: [] });
    expect(report.verdict).toBe("PASS");
    expect(report.journeys.map((j) => [j.journey, j.match])).toEqual(W11X_JOURNEYS.map((j) => [j, true]));
    expect(report.slices.find((s) => s.producerSlice === "W11-X")).toEqual({ producerSlice: "W11-X", files: 1, tests: 2 });
  });

  it("rejects skipped: 1 in a W11 targeted file", () => {
    const fx = baseFixture();
    const spec = W11_VITEST_EVIDENCE.find((s) => s.name === "game-finalize-domain")!;
    fixtureFile(fx, vitestReportPath(spec.name)).content = vitestJson([{ file: spec.file, statuses: ["passed", "skipped"] }]);
    const report = gate(fx);
    expect(report.verdict).toBe("FAIL");
    expect(report.findings.some((f) => f.includes("skipped = 1 in W11 file services/game-api/src/__tests__/finalize-domain.test.ts"))).toBe(true);
  });

  it("rejects skipped: 1 in a W11 live-PG file even when the index entry hides it", () => {
    const fx = baseFixture();
    const spec = W11_VITEST_EVIDENCE.find((s) => s.name === "social-tx.live-pg")!;
    fixtureFile(fx, vitestReportPath(spec.name)).content = vitestJson([{ file: spec.file, statuses: ["skipped", "skipped"] }]);
    fx.patchEntries = (entries) => {
      const e = entries.find((x) => x.path === vitestReportPath(spec.name))!;
      e.skipped = 0;
    };
    const report = gate(fx);
    expect(report.verdict).toBe("FAIL");
    expect(report.findings.some((f) => f.includes("skipped = 2 in W11 file") && f.includes("social-tx.live-pg"))).toBe(true);
    expect(report.findings.some((f) => f.includes("the index counts differ"))).toBe(true);
  });

  it("accepts skipped: 1 in a non-W11 file of the full run and lists it as tolerated", () => {
    const fx = baseFixture();
    const files = FULL_RUN_FILES.map((f) => (f.file === "src/test/w5-ke-shadow-e2e.test.ts" ? { file: f.file, statuses: ["passed", "skipped"] as AssertionStatus[] } : f));
    fixtureFile(fx, vitestReportPath(FULL_VITEST_COMMAND)).content = vitestJson(files);
    const report = gate(fx);
    expect(report.findings).toEqual([]);
    expect(report.verdict).toBe("PASS");
    expect(report.toleratedSkips).toEqual([{ file: "C:/Projects/KPSS-OS/src/test/w5-ke-shadow-e2e.test.ts", skipped: 1, w11File: false }]);
  });

  it("tolerates a W11 file's skips inside the full run (its targeted run binds) but marks it", () => {
    const fx = baseFixture();
    const liveFile = W11_VITEST_EVIDENCE.find((s) => s.name === "game-finalize.live-pg")!.file;
    const files = FULL_RUN_FILES.map((f) => (f.file === liveFile ? { file: f.file, statuses: ["skipped"] as AssertionStatus[] } : f));
    fixtureFile(fx, vitestReportPath(FULL_VITEST_COMMAND)).content = vitestJson(files);
    const report = gate(fx);
    expect(report.verdict).toBe("PASS");
    expect(report.toleratedSkips).toEqual([{ file: `C:/Projects/KPSS-OS/${liveFile}`, skipped: 1, w11File: true }]);
  });

  it("rejects numFailedTests: 1 in the full run, and a failed suite in the full run", () => {
    const failing = baseFixture();
    fixtureFile(failing, vitestReportPath(FULL_VITEST_COMMAND)).content = vitestJson([...FULL_RUN_FILES, { file: "src/test/other.test.ts", statuses: ["failed"] }]);
    const r1 = gate(failing);
    expect(r1.verdict).toBe("FAIL");
    expect(r1.findings).toContain("vitest/vitest-full.json: numFailedTests = 1 in the full run");

    const suite = baseFixture();
    fixtureFile(suite, vitestReportPath(FULL_VITEST_COMMAND)).content = vitestJson(FULL_RUN_FILES, { failedSuites: 1 });
    const r2 = gate(suite);
    expect(r2.verdict).toBe("FAIL");
    expect(r2.findings).toContain("vitest/vitest-full.json: numFailedTestSuites = 1 in the full run");
  });

  it("rejects a stale commit: a code change after evidenceCommit, or an evidenceCommit that is not a commit", () => {
    const stale = gate(baseFixture(), fakeGit({ committed: ["services/game-api/src/app.ts", "docs/architecture/WAVE11_CLOSURE.md"] }));
    expect(stale.verdict).toBe("FAIL");
    expect(stale.identity.current).toBe(false);
    expect(stale.identity.reasons).toEqual(["stale: post-evidence change outside docs/**, *.md and the W11-O registry rows: services/game-api/src/app.ts"]);

    const untracked = gate(baseFixture(), fakeGit({ untracked: ["scripts/new-tool.ts"] }));
    expect(untracked.verdict).toBe("FAIL");

    const missing = gate(baseFixture(), fakeGit({ commitExists: false }));
    expect(missing.verdict).toBe("FAIL");
    expect(missing.identity.reasons[0]).toContain("is not a commit of this repository");
  });

  it("accepts a post-evidence diff confined to docs/** and *.md", () => {
    const report = gate(baseFixture(), fakeGit({ committed: ["docs/architecture/WAVE11_CLOSURE.md", "README.md"] }));
    expect(report.verdict).toBe("PASS");
    expect(report.postEvidenceDiff).toEqual(["README.md", "docs/architecture/WAVE11_CLOSURE.md"]);
  });

  it("rejects J2 records: 2", () => {
    const fx = baseFixture();
    fixtureFile(fx, X_REPORT_PATH).content = xReport((j) => {
      j.J2!.counts.records = 2;
    });
    const report = gate(fx);
    expect(report.verdict).toBe("FAIL");
    expect(report.findings).toContain(`${X_REPORT_PATH}: J2.records = 2, expected 1`);
    expect(report.journeys.find((j) => j.journey === "J2")!.match).toBe(false);
  });

  it("rejects a missing journey, a FAIL / NOT_RUN journey, an unknown or missing count key and a missing W11-X report", () => {
    const fx = baseFixture();
    fixtureFile(fx, X_REPORT_PATH).content = xReport((j) => {
      delete j.J5;
      j.J1!.counts.extraCount = 3;
      delete j.J4!.counts.scheduleRows;
      j.J2!.status = "FAIL";
      j.J2!.failure = "expected 5 attempts";
      j.J3!.status = "NOT_RUN";
    }, ["J3"]);
    const report = gate(fx);
    expect(report.verdict).toBe("FAIL");
    expect(report.findings).toEqual(
      expect.arrayContaining([
        `${X_REPORT_PATH}: journey J5 is missing`,
        `${X_REPORT_PATH}: J1.extraCount is not a count of the W11-X report contract`,
        `${X_REPORT_PATH}: J4.scheduleRows is missing (expected 1)`,
        `${X_REPORT_PATH}: J2 status is "FAIL", expected "PASS" (expected 5 attempts)`,
        `${X_REPORT_PATH}: J3 status is "NOT_RUN", expected "PASS"`,
        `${X_REPORT_PATH}: notRunJourneys is not empty (J3)`,
      ]),
    );

    const none = baseFixture();
    none.files = none.files.filter((f) => f.rel !== X_REPORT_PATH);
    const r2 = gate(none);
    expect(r2.verdict).toBe("FAIL");
    expect(r2.findings).toContain(`${X_REPORT_PATH}: not in evidence-index.json (W11-X wrote no report)`);
  });

  it("rejects porcelain outside docs/** at the start or the end of the run", () => {
    const fx = baseFixture();
    fx.porcelainAtEnd = [" M services/game-api/src/app.ts"];
    const report = gate(fx);
    expect(report.verdict).toBe("FAIL");
    expect(report.identity.reasons).toContain("porcelainAtEnd lists changes outside docs/**:  M services/game-api/src/app.ts");
  });

  it("rejects evidence changed after the run (sha256 mismatch)", () => {
    const fx = baseFixture();
    const indexPath = writeFixture(fx);
    fs.appendFileSync(path.join(path.dirname(indexPath), "vitest", "w11-node-domains-e2e.json"), " ");
    const report = evaluateNodeDomainReadinessGate({ indexPath, git: fakeGit() });
    expect(report.verdict).toBe("FAIL");
    expect(report.identity.reasons).toContain("sha256 mismatch (evidence changed after the evidence run): vitest/w11-node-domains-e2e.json");
  });

  it("rejects a W11 file dropped from w11Files or from the run, a failed migrate command and a zero-test W11 report", () => {
    const dropped = baseFixture();
    dropped.w11Files = (dropped.w11Files as Array<{ name: string }>).filter((r) => r.name !== "ei-ssrf-safe-fetch");
    expect(gate(dropped).findings.some((f) => f.startsWith("w11Files lacks") && f.includes("ei-ssrf-safe-fetch"))).toBe(true);

    const noRun = baseFixture();
    noRun.commands = noRun.commands.filter((c) => c.name !== "w11-node-domains-e2e");
    expect(gate(noRun).findings).toContain("evidence command w11-node-domains-e2e is missing from the index");

    const migrate = baseFixture();
    migrate.commands.find((c) => c.name === migrateCommandName("notifications"))!.exitCode = 1;
    expect(gate(migrate).findings).toContain("evidence command migrate-notifications exited 1");

    const empty = baseFixture();
    const spec = W11_VITEST_EVIDENCE.find((s) => s.name === "ei-oauth-state")!;
    fixtureFile(empty, vitestReportPath(spec.name)).content = vitestJson([{ file: spec.file, statuses: [] }]);
    expect(gate(empty).findings).toContain(`vitest/ei-oauth-state.json: zero tests ran for W11 file ${spec.file}`);
  });

  it("rejects a W11 report that covers another file and a SKIPPED marker in a W11 log", () => {
    const other = baseFixture();
    fixtureFile(other, vitestReportPath("social-outbox-tx")).content = vitestJson([{ file: "services/social-api/src/__tests__/social-service.test.ts", statuses: ["passed"] }]);
    expect(gate(other).findings).toContain("vitest/social-outbox-tx.json: the report does not cover exactly services/social-api/src/__tests__/social-outbox-tx.test.ts");

    const marker = baseFixture();
    fixtureFile(marker, vitestLogPath("w11-node-domains-e2e")).content = "[w11-node-domains-e2e] SKIPPED: no lane\n";
    expect(gate(marker).findings.some((f) => f.includes("has a SKIPPED line"))).toBe(true);
  });

  it("pins W11-X's report contract (schema, file, journeys, exact counts) that the gate checks against", () => {
    // A change to W11-X's contract must be a visible edit here as well (the gate imports X's table; this pin is V's own copy).
    expect(W11X_REPORT_SCHEMA).toBe("kpss.w11x-node-domains-e2e-report.v1");
    expect(X_REPORT_PATH).toBe("w11x/w11-e2e-report.json");
    expect(W11X_JOURNEYS).toEqual(["J1", "J2", "J3", "J4", "J5"]);
    expect(W11X_EXPECTED_COUNTS).toEqual({
      J1: { userFinishCalls: 2, internalFinalizeReplays: 1, finalizations: 1, results: 1, outboxRows: 1, duplicateReplays: 2, duplicateConflicts: 0, backboneEvents: 1 },
      J2: { comments: 1, outboxRows: 1, backboneEvents: 1, records: 1, deliveries: 2, pushSent: 1, emailAttempts: 5, emailDead: 1, deadLetters: 1 },
      J3: { comments: 1, unpublishedWhileDown: 1, backboneEventsWhileDown: 0, recordsWhileDown: 0, backboneEvents: 1, records: 1 },
      J4: { scheduleRows: 1, markersRoundTripped: 1, internalMarkersMatch: 1, legacyMarkerColumnsWritten: 0 },
      J5: { reports: 1, feedHitsBefore: 1, hiddenPosts: 1, moderationActions: 1, feedHitsAfter: 0 },
    });
  });

  it("FAILs when the index is missing", () => {
    const report = evaluateNodeDomainReadinessGate({ indexPath: path.join(tmpRoot, "nope", INDEX_FILE_NAME), git: fakeGit() });
    expect(report.verdict).toBe("FAIL");
    expect(report.identity.reasons[0]).toContain("is missing");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Evidence identity: the four AST masks
// ---------------------------------------------------------------------------------------------------------------------

const BOUNDARY_BASE = `export const migrationGovernance: Record<string, Ctx> = {
  learning: { migrationState: "LEGACY_AUTHORITY", currentAuthority: "legacy learning", notes: "learning notes" },
  social: { migrationState: "LEGACY_AUTHORITY", currentAuthority: "social-api", notes: "social notes" },
  notifications: { migrationState: "LEGACY_AUTHORITY", currentAuthority: "notifications-api", notes: "n notes" },
  "game-core": { migrationState: "LEGACY_AUTHORITY", currentAuthority: "game-api", notes: "game notes" },
  preferences: { migrationState: "LEGACY_AUTHORITY", currentAuthority: "settings-api", notes: "prefs notes" },
  "external-integrations": { migrationState: "LEGACY_AUTHORITY", currentAuthority: "none", notes: "ei notes" },
  "content-delivery": { migrationState: "LEGACY_AUTHORITY", currentAuthority: "content-api", notes: "cd notes" },
};
export function check(): number {
  return 1;
}
`;

const ARCH_BASE = `describe("M8 migration governance state machine", () => {
  it("lists the contexts", () => {
    expect(1).toBe(1);
  });
  it("keeps the Wave 2 / 6 / 7 governance notes truthful: authority has not moved", () => {
    expect("a").toContain("a");
  });
});
`;

const CONTEXTS_BASE = `// Migration contexts (comment)
export const MIGRATION_CONTEXTS = {
  social: { targetProvisioned: false }, // trailing comment
};
`;

const JOURNEY_BASE = `export const CRITICAL_JOURNEYS: readonly Journey[] = Object.freeze([
  { id: "CJ-SOCIAL-FEED", status: "CURRENTLY_RUNNABLE", blockerReason: null },
  {
    id: "CJ-NOTIFICATION-DELIVERY",
    status: "FUTURE_CONTEXT_REQUIRED",
    blockerReason: "Notifications context is not yet extracted; " + "no outbox consumer is active.",
  },
]);
`;

function identityReasons(file: string, base: string, changed: string): string[] {
  const git = fakeGit({ committed: [file], texts: { [`${EVIDENCE_COMMIT}:${file}`]: base, [`HEAD:${file}`]: changed } });
  return checkPostEvidenceDiff(git, EVIDENCE_COMMIT).reasons;
}

describe("W11-V evidence identity masks (W11-O's four registry files)", () => {
  it("scripts/check-core-runtime-boundaries.ts: accepts currentAuthority/notes of the six W11 entries, rejects anything else", () => {
    for (const [from, to] of [
      ['notes: "social notes"', 'notes: "Wave 11: local, off by default, no production deployment"'],
      ['currentAuthority: "game-api"', 'currentAuthority: "game-api (finalize local)"'],
      ['notes: "cd notes"', 'notes: "published plane formalized"'],
    ] as const) {
      expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace(from, to))).toEqual([]);
    }
    // a migrationState edit inside a W11 entry
    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace('social: { migrationState: "LEGACY_AUTHORITY"', 'social: { migrationState: "TARGET_AUTHORITY"'))).toEqual([
      `${BOUNDARY_SCRIPT_PATH} changed outside the W11-O-owned rows (HEAD vs evidenceCommit)`,
    ]);
    // notes of a non-W11 entry, and a code line
    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace('notes: "learning notes"', 'notes: "changed"'))).toHaveLength(1);
    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace("return 1;", "return 2;"))).toHaveLength(1);
    // a seventh entry duplicating a W11 key makes the mask fail closed
    expect(identityReasons(BOUNDARY_SCRIPT_PATH, BOUNDARY_BASE, BOUNDARY_BASE.replace("};\nexport", '  social: { migrationState: "LEGACY_AUTHORITY" },\n};\nexport'))[0]).toContain('expected exactly one "social" migrationGovernance entry');
  });

  it("src/test/architecture-boundaries.test.ts: accepts an edit inside the closure-coupling it, rejects a sibling it", () => {
    const extended = ARCH_BASE.replace('expect("a").toContain("a");', 'expect("a").toContain("a");\n    expect("Wave 11 local").toContain("local");').replace("Wave 2 / 6 / 7", "Wave 2 / 6 / 7 / 11");
    expect(identityReasons(ARCHITECTURE_TEST_PATH, ARCH_BASE, extended)).toEqual([]);
    const sibling = ARCH_BASE.replace("});\n", '});\n  it("checks one more thing", () => {\n    expect(2).toBe(2);\n  });\n');
    expect(identityReasons(ARCHITECTURE_TEST_PATH, ARCH_BASE, sibling)).toEqual([`${ARCHITECTURE_TEST_PATH} changed outside the W11-O-owned rows (HEAD vs evidenceCommit)`]);
    const second = ARCH_BASE.replace("});\n", '});\n  it("keeps the Wave 11 governance notes truthful too", () => {});\n');
    expect(identityReasons(ARCHITECTURE_TEST_PATH, ARCH_BASE, second)[0]).toContain("expected exactly one closure-coupling it(...)");
  });

  it("src/lib/migration/contexts.ts: accepts a comment-only change, rejects a code line", () => {
    expect(identityReasons(CONTEXTS_PATH, CONTEXTS_BASE, CONTEXTS_BASE.replace("(comment)", "(Wave 11: no context provisioned)").replace("trailing comment", "W11-O"))).toEqual([]);
    expect(identityReasons(CONTEXTS_PATH, CONTEXTS_BASE, CONTEXTS_BASE.replace("targetProvisioned: false", "targetProvisioned: true"))).toHaveLength(1);
  });

  it("src/test/migration/e2e/journey-registry.ts: accepts the CJ-NOTIFICATION-DELIVERY blockerReason, rejects another journey row or field", () => {
    const truthful = JOURNEY_BASE.replace('"Notifications context is not yet extracted; " + "no outbox consumer is active."', '"Consumer and worker exist locally, off by default; no production delivery."');
    expect(identityReasons(JOURNEY_REGISTRY_PATH, JOURNEY_BASE, truthful)).toEqual([]);
    expect(identityReasons(JOURNEY_REGISTRY_PATH, JOURNEY_BASE, JOURNEY_BASE.replace('blockerReason: null', 'blockerReason: "feed blocked"'))).toHaveLength(1);
    expect(identityReasons(JOURNEY_REGISTRY_PATH, JOURNEY_BASE, JOURNEY_BASE.replace('status: "FUTURE_CONTEXT_REQUIRED"', 'status: "CURRENTLY_RUNNABLE"'))).toHaveLength(1);
  });

  it("checks the working-tree copy as well as HEAD", () => {
    const git = fakeGit({
      worktree: [CONTEXTS_PATH],
      texts: { [`${EVIDENCE_COMMIT}:${CONTEXTS_PATH}`]: CONTEXTS_BASE, [`worktree:${CONTEXTS_PATH}`]: CONTEXTS_BASE.replace("false", "true") },
    });
    expect(checkPostEvidenceDiff(git, EVIDENCE_COMMIT).reasons).toEqual([`${CONTEXTS_PATH} changed outside the W11-O-owned rows (working tree vs evidenceCommit)`]);
  });

  it("every mask locates its target in the real file at HEAD", () => {
    const git = realGit(REPO_ROOT);
    for (const file of [BOUNDARY_SCRIPT_PATH, ARCHITECTURE_TEST_PATH, CONTEXTS_PATH, JOURNEY_REGISTRY_PATH]) {
      const text = git.show("HEAD", file);
      expect(text, file).not.toBeNull();
      const masked = REGISTRY_MASKS[file]!(text!);
      expect(masked, `${file}: ${masked.ok ? "" : masked.reason}`).toMatchObject({ ok: true });
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The collector
// ---------------------------------------------------------------------------------------------------------------------

describe("W11-V evidence collector", () => {
  it("cites only collected, non-integration test files under the vitest include roots, each once", () => {
    const files = W11_VITEST_EVIDENCE.map((s) => s.file);
    expect(new Set(files).size).toBe(files.length);
    expect(new Set(W11_VITEST_EVIDENCE.map((s) => s.name)).size).toBe(files.length);
    for (const file of files) {
      expect(file, file).toMatch(/^(src|packages|services)\/.+\.test\.ts$/);
      expect(file, file).not.toMatch(/\.integration\.test\.ts$/);
    }
    expect(W11_VITEST_EVIDENCE.filter((s) => s.xEvidence).map((s) => s.producerSlice)).toEqual(["W11-X"]);
    // Sibling files are deliberately NOT required on disk here: that would couple W11-V's gate/commit to every
    // sibling slice (and turn red if one is spilled under D-W11-17). The collector's preflight() refuses at run
    // time when any cited file is missing (covered by the preflight test below).
  });

  it("sets the lane variables only for live-PG / W11-X commands, the X directory only for W11-X, one scratch DB variable per migrate command", () => {
    const parentEnv = { PATH: "p", W11_LIVE_PG_URL: "leak", W11_X_EVIDENCE_DIR: "leak", GAME_DATABASE_URL: "postgres://prod/game", TEST_SOCIAL_DATABASE_URL: "postgres://x/s" };
    const plan = buildEvidencePlan({ evidenceDir: path.join(tmpRoot, "ev"), livePgUrl: LANE_URL, parentEnv });
    const byName = new Map(plan.map((c) => [c.name, c]));
    for (const c of plan) {
      const lane = c.kind === "vitest-live-pg" || c.kind === "vitest-x";
      expect(c.env[LIVE_PG_REQUIRED_VAR], c.name).toBe(lane ? "1" : undefined);
      expect(c.env[LIVE_PG_URL_VAR], c.name).toBe(lane ? LANE_URL : undefined);
      expect(c.env[X_EVIDENCE_DIR_VAR], c.name).toBe(c.kind === "vitest-x" ? path.join(tmpRoot, "ev", "w11x") : undefined);
      expect(c.args.some((a) => a.includes("postgres:postgres")), c.name).toBe(false);
    }
    for (const ctx of MIGRATE_CONTEXTS) {
      const c = byName.get(migrateCommandName(ctx))!;
      expect(c.migrateContext).toBe(ctx);
      for (const v of MIGRATE_STRIPPED_VARIABLES) expect(c.env[v], `${c.name} ${v}`).toBeUndefined();
    }
    expect(byName.get(FULL_VITEST_COMMAND)!.env.GAME_DATABASE_URL).toBe("postgres://prod/game");
    const live = plan.filter((c) => c.kind === "vitest-live-pg").map((c) => c.file);
    expect(live).toEqual(W11_VITEST_EVIDENCE.filter((s) => s.livePg && !s.xEvidence).map((s) => s.file));
    expect(plan.map((c) => c.name).slice(0, 3)).toEqual([BOUNDARIES_COMMAND, CONTRACTS_COMMAND, FULL_VITEST_COMMAND]);
  });

  it("refuses a dirty tree, a non-local lane URL and a W11_* variable in .env before running anything", () => {
    const opts = { livePgUrl: LANE_URL, parentEnv: {} };
    expect(() => preflight(tmpRoot, opts, [" M services/game-api/src/app.ts"])).toThrow(/outside docs/);
    expect(() => preflight(tmpRoot, { ...opts, livePgUrl: "postgresql://u:p@db.example.com:5432/x" }, [])).toThrow(/non-local host/);
    fs.writeFileSync(path.join(tmpRoot, ".env"), "W11_LIVE_PG_URL=postgresql://x\n");
    expect(() => preflight(tmpRoot, opts, [" M docs/x.md"])).toThrow(/\.env defines W11_LIVE_PG_URL/);
    fs.rmSync(path.join(tmpRoot, ".env"));
    expect(() => preflight(tmpRoot, opts, [])).toThrow(/cited files are missing/);
    expect(() => preflight(tmpRoot, opts, [], path.join(tmpRoot, "evidence"))).toThrow(/must be inside services\/spring-platform/);
  });

  it("writes an index the gate accepts, with a scratch database per migrate command dropped afterwards and no credential indexed", async () => {
    const specs: VitestEvidenceSpec[] = W11_VITEST_EVIDENCE.filter((s) => ["game-finalize-domain", "social-tx.live-pg", "w11-node-domains-e2e"].includes(s.name));
    for (const file of [...specs.map((s) => s.file), "node_modules/tsx/dist/cli.mjs", "node_modules/vitest/vitest.mjs", "scripts/check-core-runtime-boundaries.ts", "contracts/codegen/generate.mjs", "scripts/migrate-service-db.ts"]) {
      fs.mkdirSync(path.dirname(path.join(tmpRoot, file)), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, file), "");
    }
    const evidenceDir = path.join(tmpRoot, "services/spring-platform/platform-app/target/w11-evidence");
    const scratch: Array<{ ctx: string; dropped: boolean }> = [];
    const migrateEnvs: Record<string, Record<string, string>> = {};
    const deps: CollectDeps = {
      repoRoot: tmpRoot,
      evidenceDir,
      gitHead: () => EVIDENCE_COMMIT,
      gitPorcelain: () => [],
      createScratchDatabase: async (ctx) => {
        const rec = { ctx, dropped: false };
        scratch.push(rec);
        return {
          url: `postgresql://postgres:postgres@127.0.0.1:54371/w11ev_${ctx}_0001`,
          drop: async () => {
            rec.dropped = true;
          },
        };
      },
      run: async (command: PlannedCommand, absLog: string) => {
        fs.writeFileSync(absLog, `${command.name} ran\n`);
        if (command.migrateContext) migrateEnvs[command.migrateContext] = command.env;
        const out = command.args.find((a) => a.startsWith("--outputFile.json="));
        if (out) {
          const files = command.file ? [{ file: command.file, statuses: ["passed"] as AssertionStatus[] }] : [{ file: "src/test/a.test.ts", statuses: ["passed", "skipped"] as AssertionStatus[] }];
          fs.writeFileSync(out.slice("--outputFile.json=".length), vitestJson(files));
        }
        if (command.env[X_EVIDENCE_DIR_VAR]) fs.writeFileSync(path.join(command.env[X_EVIDENCE_DIR_VAR], "w11-e2e-report.json"), xReport());
        return 0;
      },
      now: () => "2026-11-20T12:00:00.000Z",
      log: () => undefined,
    };
    const { exitCode, index } = await collectEvidence({ livePgUrl: LANE_URL, parentEnv: { PATH: "p", W11_LIVE_PG_REQUIRED: "1" }, vitest: specs }, deps);
    expect(exitCode).toBe(0);
    expect(index).not.toBeNull();
    expect(index!.w11Files.map((f) => f.name)).toEqual(specs.map((s) => s.name));
    expect(index!.entries.find((e) => e.path === X_REPORT_PATH)?.kind).toBe("x-report");
    expect(scratch.map((s) => [s.ctx, s.dropped])).toEqual(MIGRATE_CONTEXTS.map((ctx) => [ctx, true]));
    for (const ctx of MIGRATE_CONTEXTS) {
      const dbVars = Object.keys(migrateEnvs[ctx]!).filter((k) => MIGRATE_STRIPPED_VARIABLES.includes(k));
      expect(dbVars).toEqual([MIGRATE_DB_VARIABLE[ctx]]);
    }
    const indexText = fs.readFileSync(path.join(evidenceDir, INDEX_FILE_NAME), "utf8");
    expect(indexText).not.toContain("postgres:postgres");
    expect(indexText).toContain(LANE);

    const report = evaluateNodeDomainReadinessGate({ indexPath: path.join(evidenceDir, INDEX_FILE_NAME), git: fakeGit(), vitest: specs });
    expect(report.findings).toEqual([]);
    expect(report.verdict).toBe("PASS");
    expect(report.toleratedSkips).toEqual([{ file: "C:/Projects/KPSS-OS/src/test/a.test.ts", skipped: 1, w11File: false }]);
  });

  it("exits 1 and still writes the index when a command fails or W11-X writes no report", async () => {
    const specs = W11_VITEST_EVIDENCE.filter((s) => s.name === "w11-node-domains-e2e");
    for (const file of [...specs.map((s) => s.file), "node_modules/tsx/dist/cli.mjs", "node_modules/vitest/vitest.mjs", "scripts/check-core-runtime-boundaries.ts", "contracts/codegen/generate.mjs", "scripts/migrate-service-db.ts"]) {
      fs.mkdirSync(path.dirname(path.join(tmpRoot, file)), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, file), "");
    }
    const evidenceDir = path.join(tmpRoot, "services/spring-platform/platform-app/target/w11-evidence");
    const { exitCode, index } = await collectEvidence(
      { livePgUrl: LANE_URL, parentEnv: {}, vitest: specs },
      {
        repoRoot: tmpRoot,
        evidenceDir,
        gitHead: () => EVIDENCE_COMMIT,
        gitPorcelain: () => [],
        createScratchDatabase: async () => {
          throw new Error("lane down");
        },
        run: async (command, absLog) => {
          fs.writeFileSync(absLog, "ran\n");
          const out = command.args.find((a) => a.startsWith("--outputFile.json="));
          if (out) fs.writeFileSync(out.slice("--outputFile.json=".length), vitestJson([{ file: command.file ?? "src/test/a.test.ts", statuses: ["passed"] }]));
          return 0;
        },
        now: () => "t",
        log: () => undefined,
      },
    );
    expect(exitCode).toBe(1);
    expect(index!.commands.filter((c) => c.kind === "migrate").map((c) => c.exitCode)).toEqual([1, 1, 1, 1]);
    expect(fs.readFileSync(path.join(evidenceDir, "commands", "migrate-game.log"), "utf8")).toContain("lane down");
    const report = evaluateNodeDomainReadinessGate({ indexPath: path.join(evidenceDir, INDEX_FILE_NAME), git: fakeGit(), vitest: specs });
    expect(report.verdict).toBe("FAIL");
    expect(report.findings).toEqual(expect.arrayContaining(["evidence command migrate-game exited 1", `${X_REPORT_PATH}: not in evidence-index.json (W11-X wrote no report)`]));
  });
});
