/**
 * @fileoverview W0-X3 HIGH-1 — the pre-cutover / CI reporting layer for the
 * 24 canonical M38 critical-journey gates.
 *
 * It reads REAL execution reports:
 *   - Playwright JSON (`playwright test --reporter=json`, e.g. `playwright-report/results.json`)
 *     for `e2e_browser` gates;
 *   - Vitest JSON (`vitest run --reporter=json`, e.g. `test-results/final/*.json`)
 *     for `api_integration` gates;
 *
 * and asserts:
 *   - every CURRENTLY_RUNNABLE gate has a real PASS verdict (LOCAL_IDENTITY_STUB
 *     results cap at PARTIAL_LOCAL and never count as PASS);
 *   - every FUTURE_CONTEXT_REQUIRED gate remains GATE_PENDING (never PASS).
 *
 * A gate that was never executed is `NOT_EXECUTED`, NOT `PASS` — so this exits
 * non-zero when execution did not actually prove a runnable journey. It never
 * infers PASS from a spec or test file merely existing.
 *
 * Usage:  node --import tsx scripts/assert-critical-journey-coverage.ts [reportPath...] [--vitest-dir <dir>] [--auth-env <REAL_SUPABASE_TEST|LOCAL_IDENTITY_STUB|NO_AUTH_REQUIRED>]
 */

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import {
  evaluateCriticalJourneyExecution,
  mergeJourneyExecutionEvidence,
  parsePlaywrightJsonReport,
  parseVitestJsonReport,
  validateJourneyManifest,
  type JourneyAuthEnvironment,
  type JourneyExecutionEvidence,
} from "../src/test/migration/e2e/index.js";

interface CliArgs {
  reportPaths: string[];
  vitestDirs: string[];
  authEnvironment?: JourneyAuthEnvironment;
}

function parseCliArgs(argv: readonly string[]): CliArgs {
  const reportPaths: string[] = [];
  const vitestDirs: string[] = [];
  let authEnvironment: JourneyAuthEnvironment | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--vitest-dir" && i + 1 < argv.length) {
      vitestDirs.push(argv[++i]!);
    } else if (arg.startsWith("--vitest-dir=")) {
      vitestDirs.push(arg.slice("--vitest-dir=".length));
    } else if (arg === "--auth-env" && i + 1 < argv.length) {
      authEnvironment = argv[++i] as JourneyAuthEnvironment;
    } else if (arg.startsWith("--auth-env=")) {
      authEnvironment = arg.slice("--auth-env=".length) as JourneyAuthEnvironment;
    } else if ((arg === "--playwright" || arg === "--vitest") && i + 1 < argv.length) {
      reportPaths.push(argv[++i]!);
    } else if (!arg.startsWith("--")) {
      reportPaths.push(arg);
    }
  }

  if (reportPaths.length === 0 && vitestDirs.length === 0) {
    reportPaths.push("playwright-report/results.json");
  }
  return { reportPaths, vitestDirs, authEnvironment };
}

async function parseReportFile(
  filePath: string,
  authEnvironment?: JourneyAuthEnvironment,
): Promise<JourneyExecutionEvidence> {
  const raw = await readFile(filePath, "utf8");
  const parsed = JSON.parse(raw) as Record<string, unknown> | null;
  if (parsed && typeof parsed === "object" && Array.isArray(parsed.suites)) {
    return parsePlaywrightJsonReport(parsed, { defaultAuthEnvironment: authEnvironment });
  }
  if (parsed && typeof parsed === "object" && Array.isArray(parsed.testResults)) {
    return parseVitestJsonReport(parsed, { authEnvironment });
  }
  throw new Error(`Unrecognized report format at ${filePath} (expected Playwright suites or Vitest testResults).`);
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));

  // 1. Manifest must be structurally sound first (24 gates, runnable + future pinned).
  const manifest = validateJourneyManifest();
  if (!manifest.valid) {
    console.error("[journey-coverage] registry manifest is INVALID:");
    for (const issue of manifest.issues) console.error(`  - ${issue}`);
    process.exit(1);
  }

  // 2. Load real Playwright / Vitest JSON reports.
  const evidenceChunks: JourneyExecutionEvidence[] = [];

  for (const dirPath of args.vitestDirs) {
    const entries = await readdir(dirPath, { withFileTypes: true }).catch(() => {
      throw new Error(`Unable to read Vitest report directory ${dirPath}`);
    });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
      const fullPath = path.join(dirPath, entry.name);
      const parsed = JSON.parse(await readFile(fullPath, "utf8")) as Record<string, unknown> | null;
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.testResults)) {
        evidenceChunks.push(parseVitestJsonReport(parsed, { authEnvironment: args.authEnvironment }));
      }
    }
  }

  for (const reportPath of args.reportPaths) {
    const info = await stat(reportPath).catch(() => null);
    if (!info) {
      console.error(
        `[journey-coverage] no execution report at ${reportPath} — the gate did not run. ` +
          "A critical journey cannot be PASS without execution.",
      );
      process.exit(1);
      return;
    }
    if (info.isDirectory()) {
      const entries = await readdir(reportPath, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
        const fullPath = path.join(reportPath, entry.name);
        const parsed = JSON.parse(await readFile(fullPath, "utf8")) as Record<string, unknown> | null;
        if (parsed && typeof parsed === "object" && Array.isArray(parsed.testResults)) {
          evidenceChunks.push(parseVitestJsonReport(parsed, { authEnvironment: args.authEnvironment }));
        }
      }
    } else {
      evidenceChunks.push(await parseReportFile(reportPath, args.authEnvironment));
    }
  }

  const evidence = mergeJourneyExecutionEvidence(...evidenceChunks);
  const summary = evaluateCriticalJourneyExecution(evidence);

  // 3. Report every gate's ACTUAL verdict.
  console.log("[journey-coverage] canonical M38 gate verdicts (from real Playwright / Vitest execution):");
  for (const r of summary.results) {
    const tag =
      r.status === "PASS"
        ? "PASS  "
        : r.status === "PARTIAL_LOCAL"
          ? "PARTL "
          : r.status === "GATE_PENDING"
            ? "GATE  "
            : r.status === "NOT_EXECUTED"
              ? "NOEXEC"
              : r.status === "SKIPPED_CREDENTIALS_ABSENT"
                ? "SKIP  "
                : "FAIL  ";
    console.log(
      `  ${tag} ${r.journeyId.padEnd(28)} ${r.verificationMode.padEnd(16)} ${r.authEnvironment.padEnd(20)} ${r.canonicalM38Name}`,
    );
  }
  console.log(
    `[journey-coverage] passed=${summary.passed} partialLocal=${summary.partialLocal} failed=${summary.failed} ` +
      `notExecuted=${summary.notExecuted} skipped=${summary.skippedCredentialsAbsent} ` +
      `gatesPending=${summary.gatesPending} evidenceProvided=${summary.executionEvidenceProvided}`,
  );

  // 4. Fail unless every runnable gate was actually proven and every future gate
  //    is still pending.
  if (!summary.allRunnableJourneysProven) {
    const unproven = summary.results
      .filter(
        (r) =>
          r.status === "NOT_EXECUTED" ||
          r.status === "FAIL" ||
          r.status === "SKIPPED_CREDENTIALS_ABSENT" ||
          r.status === "PARTIAL_LOCAL",
      )
      .map((r) => `${r.journeyId} (${r.status}, auth=${r.authEnvironment})`);
    console.error(
      `[journey-coverage] FAIL — ${unproven.length} runnable gate(s) not proven by real execution: ${unproven.join(", ")}`,
    );
    process.exit(1);
  }
  if (summary.gatesPending !== summary.futureContextJourneys) {
    console.error(
      `[journey-coverage] FAIL — ${summary.futureContextJourneys - summary.gatesPending} future gate(s) left GATE_PENDING semantics.`,
    );
    process.exit(1);
  }

  console.log(
    `[journey-coverage] OK — all ${summary.passed} runnable M38 journeys proven by real execution; ` +
      `${summary.gatesPending} future gates remain GATE_PENDING.`,
  );
}

main().catch((err) => {
  console.error("[journey-coverage] error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
