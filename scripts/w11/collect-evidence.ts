/**
 * W11-V (WAVE11_EXECUTION_BRIEF §4 "W11-V") — the ONE Wave 11 evidence run.
 *
 * Runs once on the Wave 11 `evidenceCommit` (taken in the Wave 11 tail, CROSS_WAVE_SCHEDULE SW5: after the W7-G real
 * run) and writes `evidence-index.json`, the only evidence input of `scripts/w11/node-domain-readiness-gate.ts`. vitest
 * JSON and the W11-X report carry no commit, so the index is what binds every cited artifact to `evidenceCommit` and to
 * a tree that was clean (nothing outside `docs/**`) before AND after the run.
 *
 * Steps:
 *  1. refuses to start (exit 2) unless `git status --porcelain` lists nothing outside `docs/**`, `--live-pg-url` names a
 *     LOCAL PostgreSQL (the PG17 lane), neither `.env` nor `.env.local` defines ANY `W11_*` variable (vitest-setup loads
 *     both files, so a value there would leak into every vitest command), and every cited test file / tool exists;
 *  2. records `evidenceCommit = git rev-parse HEAD`;
 *  3. removes the evidence directory of a previous run (git-ignored build output) so nothing stale is indexed;
 *  4. runs, sequentially, one command at a time (the live-PG lane runs one file at a time):
 *       - `test:boundaries` (`tsx scripts/check-core-runtime-boundaries.ts`) and `contracts:check`
 *         (`node contracts/codegen/generate.mjs --check`);
 *       - the FULL vitest suite (`vitest run --reporter=json`; recorded, gated on failures only);
 *       - every targeted W11 vitest file on its own (`--reporter=verbose --reporter=json`), the W11 live-PG files with
 *         `W11_LIVE_PG_REQUIRED=1` + `W11_LIVE_PG_URL` in THEIR child env only, and W11-X with the lane variables plus
 *         `W11_X_EVIDENCE_DIR` (= `<evidence>/w11x`, where X writes `w11-e2e-report.json`; format owned by W11-X,
 *         `src/test/w11-node-domains-e2e/report.ts`);
 *       - `tsx scripts/migrate-service-db.ts <game|social|settings|notifications>`, each against its OWN scratch database
 *         created on the live-PG lane for that one command (its `<CTX>_DATABASE_URL` is set only in that child env and
 *         every other copy of the four contexts' DB variables is removed from it) and dropped afterwards;
 *     every command's combined stdout + stderr goes to its own log, indexed as a `kind: "log"` entry; every `W11_*`
 *     variable is removed from every child env unless this run sets it for that command; the index records the lane's
 *     host:port, never credentials;
 *  5. indexes every file W11-X wrote under `w11x/` (its report by name, anything else as an artifact);
 *  6. re-checks `git status --porcelain` (still nothing outside `docs/**`) and writes `evidence-index.json =
 *     {evidenceCommit, porcelainAtStart, porcelainAtEnd, w11Files, commands, entries: [{path, sha256, producerSlice, kind,
 *     tests, skipped, failures}]}` — `w11Files` is the targeted / live-PG W11 file list the gate scopes its skip check to.
 *
 * Exit: 0 = every command passed and the tree stayed clean; 1 = a command failed, a report is missing or the end porcelain
 * is dirty (the index is still written, so the gate FAILs on it); 2 = refused before anything ran.
 *
 * Usage (lead only, Wave 11 tail, after every Wave 11 code commit):
 *   npx tsx scripts/w11/collect-evidence.ts --live-pg-url postgresql://<user>:<pw>@127.0.0.1:54371/postgres [--evidence-dir <dir>]
 *   npx tsx scripts/w11/collect-evidence.ts --live-pg-url <url> --plan    # prints the command plan, runs nothing
 */

import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { W11X_EXPECTED_COUNTS, W11X_JOURNEYS, W11X_REPORT_FILE, W11X_REPORT_SCHEMA, type W11XJourneyId, type W11XJourneyReport, type W11XReport } from "../../src/test/w11-node-domains-e2e/report";
import { CollectEvidenceRefusedError, isDocsPath, livePgHostPort, porcelainLinePaths, porcelainOutsideDocs, sha256Hex, toPosix } from "../w6/collect-evidence";

export { CollectEvidenceRefusedError, isDocsPath, livePgHostPort, porcelainLinePaths, porcelainOutsideDocs, sha256Hex, toPosix };

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** Git-ignored (`services/spring-platform/.gitignore` `**\/target/`), the W6-G / W7-G precedent; a repo-root `evidence/` is NOT ignored. */
export const EVIDENCE_DIR_REL = "services/spring-platform/platform-app/target/w11-evidence";
export const INDEX_FILE_NAME = "evidence-index.json";
export const INDEX_VERSION = 1;
export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

/** The W11 live-PG lane variables (brief §3.1 item 7); set only in the live-PG commands' child env. */
export const LIVE_PG_REQUIRED_VAR = "W11_LIVE_PG_REQUIRED";
export const LIVE_PG_URL_VAR = "W11_LIVE_PG_URL";
/** The W11-X evidence directory variable; set only in the W11-X child env. */
export const X_EVIDENCE_DIR_VAR = "W11_X_EVIDENCE_DIR";
/** Every `W11_*` variable is removed from every child env unless this run sets it for that command. */
export const W11_VARIABLE_PATTERN = /^W11_/;

// ---------------------------------------------------------------------------------------------------------------------
// The W11-X report contract (W11-X writes it; W11-V reads it from the index)
// ---------------------------------------------------------------------------------------------------------------------

// W11-X owns the report format (`src/test/w11-node-domains-e2e/report.ts`: schema id, file name, journey ids, the exact
// counts per journey); W11-V codes against it (brief §3.3 intra-window seam "V codes against X's working-tree report
// format") instead of re-declaring it. W11-V's own test pins that contract, so a change to it is a visible two-slice edit.
export { W11X_EXPECTED_COUNTS, W11X_JOURNEYS, W11X_REPORT_FILE, W11X_REPORT_SCHEMA, type W11XJourneyId as W11XJourney, type W11XJourneyReport, type W11XReport };

/** Evidence-relative directory W11-X writes into (`W11_X_EVIDENCE_DIR` points here). */
export const X_EVIDENCE_SUBDIR = "w11x";
/** W11-X's report, evidence-relative. */
export const X_REPORT_PATH = `${X_EVIDENCE_SUBDIR}/${W11X_REPORT_FILE}`;

// ---------------------------------------------------------------------------------------------------------------------
// The cited evidence
// ---------------------------------------------------------------------------------------------------------------------

export interface VitestEvidenceSpec {
  /** Unique entry name; report `vitest/<name>.json`, log `vitest/<name>.log`. */
  readonly name: string;
  /** Repo-relative test file (one file per command, so each entry's counts belong to exactly one file). */
  readonly file: string;
  readonly producerSlice: string;
  /** A W11 live-PG17 file (`describe.skipIf(!W11_LIVE_PG_REQUIRED)`): gets the two lane variables in its child env, and only it. */
  readonly livePg?: boolean;
  /** The W11-X e2e: gets the lane variables and `W11_X_EVIDENCE_DIR` in its child env, and only it. */
  readonly xEvidence?: boolean;
}

const GA = "services/game-api/src/__tests__";
const SA = "services/social-api/src/__tests__";
const STA = "services/settings-api/src/__tests__";
const NA = "services/notifications-api/src/__tests__";
const EI = "packages/external-integrations/src/__tests__";
const CON = "packages/contracts/src/__tests__";

/** The targeted vitest files of every W11 slice (brief §3.5 ownership rows, §4 slice tests); the gate's skip scope. */
export const W11_VITEST_EVIDENCE: readonly VitestEvidenceSpec[] = [
  // W11-C contracts (+ the answer-key leak test it extended)
  { name: "game-finalize-session-contract", file: `${CON}/game-finalize-session-contract.test.ts`, producerSlice: "W11-C" },
  { name: "game-session-completed-contract", file: `${CON}/game-session-completed-contract.test.ts`, producerSlice: "W11-C" },
  { name: "notification-created-contract", file: `${CON}/notification-created-contract.test.ts`, producerSlice: "W11-C" },
  { name: "answer-key-leak", file: `${CON}/answer-key-leak.test.ts`, producerSlice: "W11-C" },
  // W11-G FinalizeGameSession + game outbox + finishSessionOutcome
  { name: "game-finalize-domain", file: `${GA}/finalize-domain.test.ts`, producerSlice: "W11-G" },
  { name: "game-finalize-route", file: `${GA}/finalize-route.test.ts`, producerSlice: "W11-G" },
  { name: "game-finalize-internal-route", file: `${GA}/finalize-internal-route.test.ts`, producerSlice: "W11-G" },
  { name: "game-fail-closed-startup", file: `${GA}/fail-closed-startup.test.ts`, producerSlice: "W11-G" },
  { name: "game-finalize-ddl-parity", file: `${GA}/finalize-ddl-parity.test.ts`, producerSlice: "W11-G" },
  { name: "game-finalize.live-pg", file: `${GA}/finalize.live-pg.test.ts`, producerSlice: "W11-G", livePg: true },
  { name: "game-client-finish-outcome", file: "src/lib/api-edge/__tests__/game-client-finish-outcome.test.ts", producerSlice: "W11-G" },
  // W11-N notifications context
  { name: "notifications-app", file: `${NA}/app.test.ts`, producerSlice: "W11-N" },
  { name: "notifications-config", file: `${NA}/config.test.ts`, producerSlice: "W11-N" },
  { name: "notifications-delivery-worker", file: `${NA}/delivery-worker.test.ts`, producerSlice: "W11-N" },
  { name: "notifications-governance-registration", file: `${NA}/governance-registration.test.ts`, producerSlice: "W11-N" },
  { name: "notifications-record", file: `${NA}/notification-record.test.ts`, producerSlice: "W11-N" },
  { name: "notifications.live-pg", file: `${NA}/notifications.live-pg.test.ts`, producerSlice: "W11-N", livePg: true },
  { name: "notifications-migrate-service-db.live-pg", file: `${NA}/migrate-service-db.live-pg.test.ts`, producerSlice: "W11-N", livePg: true },
  // W11-S social moderation + social outbox
  { name: "social-moderation-cli", file: `${SA}/moderation-cli.test.ts`, producerSlice: "W11-S" },
  { name: "social-moderation-hidden-content", file: `${SA}/moderation-hidden-content.test.ts`, producerSlice: "W11-S" },
  { name: "social-moderation-routes", file: `${SA}/moderation-routes.test.ts`, producerSlice: "W11-S" },
  { name: "social-report-persistence", file: `${SA}/report-persistence.test.ts`, producerSlice: "W11-S" },
  { name: "social-outbox-tx", file: `${SA}/social-outbox-tx.test.ts`, producerSlice: "W11-S" },
  { name: "social-fail-closed-startup", file: `${SA}/fail-closed-startup.test.ts`, producerSlice: "W11-S" },
  { name: "social-tx.live-pg", file: `${SA}/social-tx.live-pg.test.ts`, producerSlice: "W11-S", livePg: true },
  // W11-P preferences schedule split
  { name: "settings-refresh-schedule-split", file: `${STA}/refresh-schedule-split.test.ts`, producerSlice: "W11-P" },
  { name: "settings-backup-markers-compat", file: `${STA}/backup-markers-compat.test.ts`, producerSlice: "W11-P" },
  { name: "settings-refresh-schedule-backfill.live-pg", file: `${STA}/refresh-schedule-backfill.live-pg.test.ts`, producerSlice: "W11-P", livePg: true },
  // W11-R relays + notifications consumer
  { name: "game-platform-outbox-relay", file: `${GA}/platform-outbox-relay.test.ts`, producerSlice: "W11-R" },
  { name: "game-platform-outbox-relay.live-pg", file: `${GA}/platform-outbox-relay.live-pg.test.ts`, producerSlice: "W11-R", livePg: true },
  { name: "social-platform-outbox-relay", file: `${SA}/platform-outbox-relay.test.ts`, producerSlice: "W11-R" },
  { name: "social-platform-outbox-relay.live-pg", file: `${SA}/platform-outbox-relay.live-pg.test.ts`, producerSlice: "W11-R", livePg: true },
  { name: "notifications-consumer", file: `${NA}/notification-consumer.test.ts`, producerSlice: "W11-R" },
  { name: "notifications-consumer.live-pg", file: `${NA}/notification-consumer.live-pg.test.ts`, producerSlice: "W11-R", livePg: true },
  // W11-I external integrations boundary library
  { name: "ei-boundary-scan", file: `${EI}/boundary-scan.test.ts`, producerSlice: "W11-I" },
  { name: "ei-credential-envelope", file: `${EI}/credential-envelope.test.ts`, producerSlice: "W11-I" },
  { name: "ei-mock-provider", file: `${EI}/mock-provider.test.ts`, producerSlice: "W11-I" },
  { name: "ei-oauth-state", file: `${EI}/oauth-state.test.ts`, producerSlice: "W11-I" },
  { name: "ei-ssrf-safe-fetch", file: `${EI}/ssrf-safe-fetch.test.ts`, producerSlice: "W11-I" },
  { name: "ei-webhook-verifier", file: `${EI}/webhook-verifier.test.ts`, producerSlice: "W11-I" },
  // W11-CD published-plane contract + filesystem fence
  { name: "w11-published-plane-contract", file: "services/content-api/src/__tests__/w11-published-plane-contract.test.ts", producerSlice: "W11-CD" },
  { name: "w11-content-filesystem-fence", file: "src/test/w11-content-filesystem-fence.test.ts", producerSlice: "W11-CD" },
  // W11-V itself
  { name: "w11-readiness-gate", file: "src/test/w11-readiness-gate.test.ts", producerSlice: "W11-V" },
  // W11-X local end-to-end (writes w11-e2e-report.json into W11_X_EVIDENCE_DIR)
  { name: "w11-node-domains-e2e", file: "src/test/w11-node-domains-e2e.test.ts", producerSlice: "W11-X", livePg: true, xEvidence: true },
];

/** The four schema runners the evidence run applies (brief §4 W11-V). */
export const MIGRATE_CONTEXTS = ["game", "social", "settings", "notifications"] as const;
export type MigrateContext = (typeof MIGRATE_CONTEXTS)[number];
/** The variable `migrate<Svc>Db()` reads first (`<SVC>_DATABASE_URL ?? TEST_<SVC>_DATABASE_URL`). */
export const MIGRATE_DB_VARIABLE: Readonly<Record<MigrateContext, string>> = {
  game: "GAME_DATABASE_URL",
  social: "SOCIAL_DATABASE_URL",
  settings: "SETTINGS_DATABASE_URL",
  notifications: "NOTIFICATIONS_DATABASE_URL",
};
/** Removed from every migrate child env (then exactly one `<CTX>_DATABASE_URL` is set), so no command can reach another DB. */
export const MIGRATE_STRIPPED_VARIABLES: readonly string[] = MIGRATE_CONTEXTS.flatMap((ctx) => [MIGRATE_DB_VARIABLE[ctx], `TEST_${MIGRATE_DB_VARIABLE[ctx]}`]);

export const TSX_CLI = "node_modules/tsx/dist/cli.mjs";
export const VITEST_CLI = "node_modules/vitest/vitest.mjs";
export const BOUNDARY_SCRIPT = "scripts/check-core-runtime-boundaries.ts";
export const CONTRACTS_GENERATOR = "contracts/codegen/generate.mjs";
export const MIGRATE_SCRIPT = "scripts/migrate-service-db.ts";

export const BOUNDARIES_COMMAND = "test-boundaries";
export const CONTRACTS_COMMAND = "contracts-check";
export const FULL_VITEST_COMMAND = "vitest-full";

export function vitestReportPath(name: string): string {
  return `vitest/${name}.json`;
}

export function vitestLogPath(name: string): string {
  return `vitest/${name}.log`;
}

export function migrateCommandName(ctx: MigrateContext): string {
  return `migrate-${ctx}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Index shape
// ---------------------------------------------------------------------------------------------------------------------

export type EvidenceKind = "vitest-json" | "log" | "x-report" | "artifact";
export const EVIDENCE_KINDS: readonly EvidenceKind[] = ["vitest-json", "log", "x-report", "artifact"];

export type CommandKind = "boundaries" | "contracts-check" | "vitest-full" | "vitest-targeted" | "vitest-live-pg" | "vitest-x" | "migrate";
export const COMMAND_KINDS: readonly CommandKind[] = ["boundaries", "contracts-check", "vitest-full", "vitest-targeted", "vitest-live-pg", "vitest-x", "migrate"];

export interface EvidenceEntry {
  /** Relative to the index's directory, `/`-separated, never absolute, never `..`. */
  path: string;
  sha256: string;
  producerSlice: string;
  kind: EvidenceKind;
  tests: number | null;
  skipped: number | null;
  failures: number | null;
  /** The command that produced the entry (vitest-json / log entries). */
  command?: string;
  /** Exit code of that command (vitest-json / log entries). */
  exitCode?: number;
  /** The live-PG lane commands only: host:port of the URL, never credentials. */
  livePgHostPort?: string;
}

export interface EvidenceCommandRecord {
  name: string;
  kind: CommandKind;
  producerSlice: string;
  exitCode: number;
  log: string;
  /** vitest commands: evidence-relative JSON report path. */
  report?: string;
  /** targeted / live-PG / X commands: the repo-relative test file. */
  file?: string;
}

export interface W11FileRecord {
  name: string;
  file: string;
  producerSlice: string;
  livePg: boolean;
  xEvidence: boolean;
}

export interface EvidenceIndex {
  indexVersion: number;
  evidenceCommit: string;
  porcelainAtStart: string[];
  porcelainAtEnd: string[];
  startedAt: string;
  finishedAt: string;
  /** The targeted / live-PG W11 file list (the gate's skip scope). */
  w11Files: W11FileRecord[];
  commands: EvidenceCommandRecord[];
  entries: EvidenceEntry[];
}

export function w11FileRecords(specs: readonly VitestEvidenceSpec[] = W11_VITEST_EVIDENCE): W11FileRecord[] {
  return specs.map((s) => ({ name: s.name, file: s.file, producerSlice: s.producerSlice, livePg: s.livePg === true, xEvidence: s.xEvidence === true }));
}

// ---------------------------------------------------------------------------------------------------------------------
// vitest JSON (per-file view; the shared W6 parser has no per-file skip count)
// ---------------------------------------------------------------------------------------------------------------------

export interface VitestFileSummary {
  /** `testResults[].name` as `/`-separated text (vitest writes absolute paths). */
  file: string;
  tests: number;
  passed: number;
  skipped: number;
  failed: number;
  /** The file's own status (`failed` for an import / collect error). */
  status: string;
}

export interface VitestRunSummary {
  numTotalTests: number;
  numPassedTests: number;
  numFailedTests: number;
  numPendingTests: number;
  numTodoTests: number;
  numFailedTestSuites: number;
  success: boolean;
  files: VitestFileSummary[];
}

const SKIP_STATUSES = new Set(["skipped", "pending", "todo", "disabled"]);

function count(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Error(`vitest JSON report: ${field} is not a non-negative integer`);
  return value;
}

/** Parses a vitest `--reporter=json` report; throws on anything that is not one. */
export function parseVitestRun(text: string): VitestRunSummary {
  const json = JSON.parse(text) as Record<string, unknown>;
  if (json === null || typeof json !== "object" || !Array.isArray(json.testResults)) throw new Error("not a vitest JSON report (no testResults)");
  const files: VitestFileSummary[] = [];
  for (const raw of json.testResults as unknown[]) {
    const r = (raw !== null && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const assertions = Array.isArray(r.assertionResults) ? (r.assertionResults as Array<Record<string, unknown>>) : [];
    let passed = 0;
    let skipped = 0;
    let failed = 0;
    for (const a of assertions) {
      const status = String(a?.status ?? "");
      if (status === "passed") passed += 1;
      else if (SKIP_STATUSES.has(status)) skipped += 1;
      else failed += 1;
    }
    files.push({ file: toPosix(String(r.name ?? "")), tests: assertions.length, passed, skipped, failed, status: String(r.status ?? "") });
  }
  return {
    numTotalTests: count(json.numTotalTests, "numTotalTests"),
    numPassedTests: count(json.numPassedTests ?? 0, "numPassedTests"),
    numFailedTests: count(json.numFailedTests, "numFailedTests"),
    numPendingTests: count(json.numPendingTests ?? 0, "numPendingTests"),
    numTodoTests: count(json.numTodoTests ?? 0, "numTodoTests"),
    numFailedTestSuites: count(json.numFailedTestSuites ?? 0, "numFailedTestSuites"),
    success: json.success === true,
    files,
  };
}

/** `{tests, skipped, failures}` of an evidence file from its own bytes (null for non-test kinds). Failed suites count as failures. */
export function countsFor(kind: EvidenceKind, text: string): { tests: number | null; skipped: number | null; failures: number | null } {
  if (kind !== "vitest-json") return { tests: null, skipped: null, failures: null };
  const s = parseVitestRun(text);
  return { tests: s.numTotalTests, skipped: s.numPendingTests + s.numTodoTests, failures: s.numFailedTests + s.numFailedTestSuites };
}

/** True iff a vitest `testResults[].name` (absolute) denotes the repo-relative `file`. */
export function reportNamesFile(reportFile: string, repoRelative: string): boolean {
  const a = toPosix(reportFile).toLowerCase();
  const b = toPosix(repoRelative).toLowerCase();
  return a === b || a.endsWith(`/${b}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------------------------------

/** Names (never values) of the `W11_*` variables an env file defines. */
export function w11VariablesDefinedIn(envFileText: string): string[] {
  const found = new Set<string>();
  for (const raw of envFileText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(raw);
    if (m && W11_VARIABLE_PATTERN.test(m[1]!)) found.add(m[1]!);
  }
  return [...found].sort();
}

/** `url` with its database path replaced (scratch databases on the lane). */
export function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

// ---------------------------------------------------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------------------------------------------------

export interface PlannedCommand {
  name: string;
  kind: CommandKind;
  producerSlice: string;
  /** Arguments to `node` (process.execPath), repo-relative script first; no shell. */
  args: string[];
  /** Full child env (a migrate command gets its `<CTX>_DATABASE_URL` added at run time, after its scratch DB exists). */
  env: Record<string, string>;
  /** Evidence-relative log path. */
  log: string;
  /** Evidence-relative vitest JSON report path (vitest commands). */
  report?: string;
  /** Repo-relative test file (targeted / live-PG / X commands). */
  file?: string;
  livePgHostPort?: string;
  /** migrate commands: the context whose scratch database is created for this one command. */
  migrateContext?: MigrateContext;
}

/** The base child env: the parent's env with every `W11_*` variable removed. */
export function baseChildEnv(parentEnv: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && !W11_VARIABLE_PATTERN.test(key)) env[key] = value;
  }
  return env;
}

export function buildEvidencePlan(options: {
  evidenceDir: string;
  livePgUrl: string;
  parentEnv: Readonly<Record<string, string | undefined>>;
  vitest?: readonly VitestEvidenceSpec[];
}): PlannedCommand[] {
  const hostPort = livePgHostPort(options.livePgUrl);
  const base = baseChildEnv(options.parentEnv);
  const plan: PlannedCommand[] = [
    { name: BOUNDARIES_COMMAND, kind: "boundaries", producerSlice: "W11 (test:boundaries)", args: [TSX_CLI, BOUNDARY_SCRIPT], env: { ...base }, log: `commands/${BOUNDARIES_COMMAND}.log` },
    { name: CONTRACTS_COMMAND, kind: "contracts-check", producerSlice: "W11 (contracts:check)", args: [CONTRACTS_GENERATOR, "--check"], env: { ...base }, log: `commands/${CONTRACTS_COMMAND}.log` },
    {
      name: FULL_VITEST_COMMAND,
      kind: "vitest-full",
      producerSlice: "W11 (full vitest)",
      args: [VITEST_CLI, "run", "--reporter=default", "--reporter=json", `--outputFile.json=${path.join(options.evidenceDir, vitestReportPath(FULL_VITEST_COMMAND))}`],
      env: { ...base },
      log: vitestLogPath(FULL_VITEST_COMMAND),
      report: vitestReportPath(FULL_VITEST_COMMAND),
    },
  ];
  for (const spec of options.vitest ?? W11_VITEST_EVIDENCE) {
    const report = vitestReportPath(spec.name);
    const env = { ...base };
    const lane = spec.livePg === true || spec.xEvidence === true;
    if (lane) {
      env[LIVE_PG_REQUIRED_VAR] = "1";
      env[LIVE_PG_URL_VAR] = options.livePgUrl;
    }
    if (spec.xEvidence) env[X_EVIDENCE_DIR_VAR] = path.join(options.evidenceDir, X_EVIDENCE_SUBDIR);
    plan.push({
      name: spec.name,
      kind: spec.xEvidence ? "vitest-x" : spec.livePg ? "vitest-live-pg" : "vitest-targeted",
      producerSlice: spec.producerSlice,
      args: [VITEST_CLI, "run", spec.file, "--reporter=verbose", "--reporter=json", `--outputFile.json=${path.join(options.evidenceDir, report)}`],
      env,
      log: vitestLogPath(spec.name),
      report,
      file: spec.file,
      ...(lane ? { livePgHostPort: hostPort } : {}),
    });
  }
  for (const ctx of MIGRATE_CONTEXTS) {
    const env = { ...base };
    for (const variable of MIGRATE_STRIPPED_VARIABLES) delete env[variable];
    plan.push({
      name: migrateCommandName(ctx),
      kind: "migrate",
      producerSlice: "W11 (migrate-service-db)",
      args: [TSX_CLI, MIGRATE_SCRIPT, ctx],
      env,
      log: `commands/${migrateCommandName(ctx)}.log`,
      livePgHostPort: hostPort,
      migrateContext: ctx,
    });
  }
  return plan;
}

// ---------------------------------------------------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------------------------------------------------

export interface ScratchDatabase {
  /** URL of the scratch database (carries the lane's credentials; never logged, never indexed). */
  url: string;
  drop(): Promise<void>;
}

export interface CollectDeps {
  repoRoot: string;
  /** Absolute evidence directory. */
  evidenceDir: string;
  gitHead(): string;
  gitPorcelain(): string[];
  /** Runs one command; its combined stdout + stderr goes to `absLogPath`; resolves its exit code. */
  run(command: PlannedCommand, absLogPath: string): Promise<number>;
  /** Creates one scratch database on the live-PG lane for a migrate command. */
  createScratchDatabase(ctx: MigrateContext): Promise<ScratchDatabase>;
  now(): string;
  log(message: string): void;
}

export interface CollectOptions {
  livePgUrl: string | undefined;
  parentEnv: Readonly<Record<string, string | undefined>>;
  vitest?: readonly VitestEvidenceSpec[];
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(abs));
    else if (ent.isFile()) out.push(abs);
  }
  return out;
}

function makeEntry(evidenceDir: string, rel: string, producerSlice: string, kind: EvidenceKind, extra: Partial<EvidenceEntry> = {}): EvidenceEntry {
  const bytes = fs.readFileSync(path.join(evidenceDir, rel));
  let counts: { tests: number | null; skipped: number | null; failures: number | null };
  try {
    counts = countsFor(kind, bytes.toString("utf8"));
  } catch {
    // an unparsable report is still indexed (the gate re-parses and FAILs it); its counts are unknown
    counts = { tests: null, skipped: null, failures: null };
  }
  return { path: rel, sha256: sha256Hex(bytes), producerSlice, kind, ...counts, ...extra };
}

/** The evidence directory is deleted and recreated by the run, so it must sit inside a Spring module's git-ignored `target/`. */
export function assertEvidenceDirIsBuildOutput(repoRoot: string, evidenceDir: string): void {
  const rel = toPosix(path.relative(repoRoot, evidenceDir));
  if (!/^services\/spring-platform\/platform-[a-z-]+\/target\/[^/.][^/]*(\/[^/.][^/]*)*$/.test(rel)) {
    throw new CollectEvidenceRefusedError(`the evidence directory must be inside services/spring-platform/<module>/target/ (got ${rel || "."})`);
  }
}

/** Preflight refusals (nothing has run yet). */
export function preflight(repoRoot: string, options: CollectOptions, porcelain: readonly string[], evidenceDir?: string): void {
  if (evidenceDir !== undefined) assertEvidenceDirIsBuildOutput(repoRoot, evidenceDir);
  const dirty = porcelainOutsideDocs(porcelain);
  if (dirty.length > 0) throw new CollectEvidenceRefusedError(`git status --porcelain lists changes outside docs/**: ${dirty.join(" | ")}`);
  livePgHostPort(options.livePgUrl);
  for (const envFile of [".env", ".env.local"]) {
    const abs = path.join(repoRoot, envFile);
    if (!fs.existsSync(abs)) continue;
    const defined = w11VariablesDefinedIn(fs.readFileSync(abs, "utf8"));
    if (defined.length > 0) throw new CollectEvidenceRefusedError(`${envFile} defines ${defined.join(", ")} (vitest-setup loads it); remove it before the evidence run`);
  }
  const specs = options.vitest ?? W11_VITEST_EVIDENCE;
  const names = specs.map((s) => s.name);
  if (new Set(names).size !== names.length) throw new CollectEvidenceRefusedError("duplicate vitest evidence names");
  const files = specs.map((s) => s.file);
  if (new Set(files).size !== files.length) throw new CollectEvidenceRefusedError("a vitest evidence file is cited twice");
  if (specs.filter((s) => s.xEvidence).length !== 1) throw new CollectEvidenceRefusedError("exactly one vitest evidence entry must be the W11-X e2e");
  const missing = [...files, TSX_CLI, VITEST_CLI, BOUNDARY_SCRIPT, CONTRACTS_GENERATOR, MIGRATE_SCRIPT].filter((file) => !fs.existsSync(path.join(repoRoot, file)));
  if (missing.length > 0) throw new CollectEvidenceRefusedError(`cited files are missing: ${missing.join(", ")}`);
}

async function runOne(command: PlannedCommand, deps: CollectDeps): Promise<number> {
  const absLog = path.join(deps.evidenceDir, command.log);
  fs.mkdirSync(path.dirname(absLog), { recursive: true });
  if (!command.migrateContext) return deps.run(command, absLog);
  let scratch: ScratchDatabase;
  try {
    scratch = await deps.createScratchDatabase(command.migrateContext);
  } catch (err) {
    // the failure reason is logged without the URL (it carries the lane's password)
    fs.writeFileSync(absLog, `collect-evidence: could not create the ${command.migrateContext} scratch database: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }
  try {
    return await deps.run({ ...command, env: { ...command.env, [MIGRATE_DB_VARIABLE[command.migrateContext]]: scratch.url } }, absLog);
  } finally {
    try {
      await scratch.drop();
    } catch (err) {
      deps.log(`collect-evidence: dropping the ${command.migrateContext} scratch database failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

export async function collectEvidence(options: CollectOptions, deps: CollectDeps): Promise<{ exitCode: number; index: EvidenceIndex | null }> {
  const specs = options.vitest ?? W11_VITEST_EVIDENCE;
  const porcelainAtStart = deps.gitPorcelain();
  try {
    preflight(deps.repoRoot, options, porcelainAtStart, deps.evidenceDir);
  } catch (err) {
    if (err instanceof CollectEvidenceRefusedError) {
      deps.log(`collect-evidence: REFUSED: ${err.message}`);
      return { exitCode: EXIT_REFUSED, index: null };
    }
    throw err;
  }
  const evidenceCommit = deps.gitHead();
  if (!/^[0-9a-f]{40}$/.test(evidenceCommit)) {
    deps.log("collect-evidence: REFUSED: git rev-parse HEAD did not return a commit id");
    return { exitCode: EXIT_REFUSED, index: null };
  }
  const startedAt = deps.now();

  fs.rmSync(deps.evidenceDir, { recursive: true, force: true });
  for (const sub of ["vitest", "commands", X_EVIDENCE_SUBDIR]) fs.mkdirSync(path.join(deps.evidenceDir, sub), { recursive: true });

  const commands: EvidenceCommandRecord[] = [];
  const entries: EvidenceEntry[] = [];
  let failed = false;

  const plan = buildEvidencePlan({ evidenceDir: deps.evidenceDir, livePgUrl: options.livePgUrl!, parentEnv: options.parentEnv, vitest: specs });
  for (const command of plan) {
    deps.log(`collect-evidence: running ${command.name}`);
    const exitCode = await runOne(command, deps);
    commands.push({
      name: command.name,
      kind: command.kind,
      producerSlice: command.producerSlice,
      exitCode,
      log: command.log,
      ...(command.report ? { report: command.report } : {}),
      ...(command.file ? { file: command.file } : {}),
    });
    if (exitCode !== 0) {
      failed = true;
      deps.log(`collect-evidence: ${command.name} exited ${exitCode}`);
    }
    const extra: Partial<EvidenceEntry> = { command: command.name, exitCode, ...(command.livePgHostPort ? { livePgHostPort: command.livePgHostPort } : {}) };
    if (fs.existsSync(path.join(deps.evidenceDir, command.log))) entries.push(makeEntry(deps.evidenceDir, command.log, command.producerSlice, "log", extra));
    else {
      failed = true;
      deps.log(`collect-evidence: ${command.name} wrote no log`);
    }
    if (command.report) {
      if (fs.existsSync(path.join(deps.evidenceDir, command.report))) entries.push(makeEntry(deps.evidenceDir, command.report, command.producerSlice, "vitest-json", extra));
      else {
        failed = true;
        deps.log(`collect-evidence: ${command.name} wrote no report`);
      }
    }
  }

  // Files W11-X wrote into W11_X_EVIDENCE_DIR; anything else stray is indexed as an artifact.
  const known = new Set(entries.map((e) => e.path));
  for (const abs of walkFiles(deps.evidenceDir)) {
    const rel = toPosix(path.relative(deps.evidenceDir, abs));
    if (known.has(rel) || rel === INDEX_FILE_NAME) continue;
    if (rel.startsWith("vitest/") || rel.startsWith("commands/")) continue;
    entries.push(makeEntry(deps.evidenceDir, rel, rel.startsWith(`${X_EVIDENCE_SUBDIR}/`) ? "W11-X" : "unknown", rel === X_REPORT_PATH ? "x-report" : "artifact"));
  }
  if (!entries.some((e) => e.path === X_REPORT_PATH)) {
    failed = true;
    deps.log(`collect-evidence: W11-X wrote no ${X_REPORT_PATH}`);
  }

  const porcelainAtEnd = deps.gitPorcelain();
  if (porcelainOutsideDocs(porcelainAtEnd).length > 0) {
    failed = true;
    deps.log(`collect-evidence: the tree is dirty outside docs/** after the run: ${porcelainOutsideDocs(porcelainAtEnd).join(" | ")}`);
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const index: EvidenceIndex = {
    indexVersion: INDEX_VERSION,
    evidenceCommit,
    porcelainAtStart: [...porcelainAtStart],
    porcelainAtEnd,
    startedAt,
    finishedAt: deps.now(),
    w11Files: w11FileRecords(specs),
    commands,
    entries,
  };
  fs.writeFileSync(path.join(deps.evidenceDir, INDEX_FILE_NAME), `${JSON.stringify(index, null, 2)}\n`);
  deps.log(`collect-evidence: wrote ${path.join(deps.evidenceDir, INDEX_FILE_NAME)} (${entries.length} entries, evidenceCommit ${evidenceCommit})`);
  return { exitCode: failed ? EXIT_FAILED : EXIT_OK, index };
}

// ---------------------------------------------------------------------------------------------------------------------
// Real dependencies + CLI
// ---------------------------------------------------------------------------------------------------------------------

export function gitPorcelainLines(repoRoot: string): string[] {
  const out = execFileSync("git", ["-c", "core.quotepath=off", "status", "--porcelain=v1", "--untracked-files=all"], { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.split(/\r?\n/).filter((line) => line.trim() !== "");
}

export function gitHeadCommit(repoRoot: string): string {
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim();
}

/** A scratch database on the LOCAL PG17 lane (`CREATE DATABASE` with the admin URL), dropped `WITH (FORCE)` afterwards. */
export async function createLaneScratchDatabase(adminUrl: string, ctx: MigrateContext): Promise<ScratchDatabase> {
  livePgHostPort(adminUrl);
  const name = `w11ev_${ctx}_${randomBytes(4).toString("hex")}`;
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  try {
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    if (!(Number(version.split(".")[0]) >= 17)) throw new Error(`the W11 live-PG lane needs PostgreSQL >= 17, got ${version}`);
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } catch (err) {
    await admin.end({ timeout: 2 });
    throw err;
  }
  return {
    url: withDatabase(adminUrl, name),
    async drop() {
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    },
  };
}

function runNode(repoRoot: string, command: PlannedCommand, absLogPath: string): Promise<number> {
  return new Promise((resolve) => {
    const out = fs.createWriteStream(absLogPath);
    const child = spawn(process.execPath, command.args, { cwd: repoRoot, env: command.env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    child.on("error", (err) => {
      out.end(`\ncollect-evidence: failed to start: ${err.message}\n`, () => resolve(127));
    });
    child.on("close", (code, signal) => {
      out.end(() => resolve(code ?? (signal ? 128 : 1)));
    });
  });
}

function arg(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

async function main(argv: readonly string[]): Promise<number> {
  const livePgUrl = arg(argv, "--live-pg-url");
  const evidenceDir = path.resolve(REPO_ROOT, arg(argv, "--evidence-dir") ?? EVIDENCE_DIR_REL);
  if (argv.includes("--plan")) {
    const plan = buildEvidencePlan({ evidenceDir, livePgUrl: livePgUrl ?? "", parentEnv: process.env });
    // env values are never printed (the live-PG URL carries a password); only the W11 / DB variable names per command
    const printable = plan.map((c) => ({
      name: c.name,
      kind: c.kind,
      producerSlice: c.producerSlice,
      argv: ["node", ...c.args],
      log: c.log,
      report: c.report ?? null,
      w11Vars: Object.keys(c.env).filter((v) => W11_VARIABLE_PATTERN.test(v)).sort(),
      scratchDbVar: c.migrateContext ? MIGRATE_DB_VARIABLE[c.migrateContext] : null,
      livePgHostPort: c.livePgHostPort ?? null,
    }));
    process.stdout.write(`${JSON.stringify({ evidenceDir: toPosix(evidenceDir), commands: printable }, null, 2)}\n`);
    return EXIT_OK;
  }
  const { exitCode } = await collectEvidence(
    { livePgUrl, parentEnv: process.env },
    {
      repoRoot: REPO_ROOT,
      evidenceDir,
      gitHead: () => gitHeadCommit(REPO_ROOT),
      gitPorcelain: () => gitPorcelainLines(REPO_ROOT),
      run: (command, absLog) => runNode(REPO_ROOT, command, absLog),
      createScratchDatabase: (ctx) => createLaneScratchDatabase(livePgUrl!, ctx),
      now: () => new Date().toISOString(),
      log: (message) => process.stderr.write(`${message}\n`),
    },
  );
  return exitCode;
}

if (toPosix(process.argv[1] ?? "").endsWith("scripts/w11/collect-evidence.ts")) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      process.stderr.write(`collect-evidence: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = err instanceof CollectEvidenceRefusedError ? EXIT_REFUSED : EXIT_FAILED;
    },
  );
}
