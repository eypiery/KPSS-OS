/**
 * @fileoverview W0-X3 HIGH-1 — the pre-cutover / CI reporting layer for the
 * 24 canonical M38 critical-journey gates.
 *
 * It reads a REAL Playwright JSON report (`playwright test --reporter=json`,
 * written to `playwright-report/results.json`), maps each `[CJ-*]`-tagged spec
 * result onto its canonical gate, and asserts:
 *
 *   - every one of the 14 CURRENTLY_RUNNABLE gates has a real PASS verdict;
 *   - the 10 FUTURE_CONTEXT_REQUIRED gates remain GATE_PENDING (never PASS).
 *
 * A gate that was never executed is `NOT_EXECUTED`, NOT `PASS` — so this exits
 * non-zero when the browser run did not actually prove a runnable journey. It
 * never infers PASS from a spec merely existing.
 *
 * Usage:  node --import tsx scripts/assert-critical-journey-coverage.ts [reportPath]
 */

import { readFile } from "node:fs/promises";
import {
  evaluateCriticalJourneyExecution,
  parsePlaywrightJsonReport,
  validateJourneyManifest,
} from "../src/test/migration/e2e/index.js";

const reportPath = process.argv[2] ?? "playwright-report/results.json";

async function main(): Promise<void> {
  // 1. Manifest must be structurally sound first (24 = 14 + 10, all mapped).
  const manifest = validateJourneyManifest();
  if (!manifest.valid) {
    console.error("[journey-coverage] registry manifest is INVALID:");
    for (const issue of manifest.issues) console.error(`  - ${issue}`);
    process.exit(1);
  }

  // 2. Load the real Playwright report.
  let raw: string;
  try {
    raw = await readFile(reportPath, "utf8");
  } catch {
    console.error(
      `[journey-coverage] no Playwright report at ${reportPath} — the browser gate did not run. ` +
        "A critical journey cannot be PASS without execution.",
    );
    process.exit(1);
    return;
  }

  const evidence = parsePlaywrightJsonReport(JSON.parse(raw));
  const summary = evaluateCriticalJourneyExecution(evidence);

  // 3. Report every gate's ACTUAL verdict.
  console.log("[journey-coverage] canonical M38 gate verdicts (from real Playwright execution):");
  for (const r of summary.results) {
    const tag =
      r.status === "PASS"
        ? "PASS  "
        : r.status === "GATE_PENDING"
          ? "GATE  "
          : r.status === "NOT_EXECUTED"
            ? "NOEXEC"
            : r.status === "SKIPPED_CREDENTIALS_ABSENT"
              ? "SKIP  "
              : "FAIL  ";
    console.log(`  ${tag} ${r.journeyId.padEnd(28)} ${r.canonicalM38Name}`);
  }
  console.log(
    `[journey-coverage] passed=${summary.passed} failed=${summary.failed} ` +
      `notExecuted=${summary.notExecuted} skipped=${summary.skippedCredentialsAbsent} ` +
      `gatesPending=${summary.gatesPending} evidenceProvided=${summary.executionEvidenceProvided}`,
  );

  // 4. Fail unless every runnable gate was actually proven and every future gate
  //    is still pending.
  if (!summary.allRunnableJourneysProven) {
    const unproven = summary.results
      .filter((r) => r.status === "NOT_EXECUTED" || r.status === "FAIL" || r.status === "SKIPPED_CREDENTIALS_ABSENT")
      .map((r) => `${r.journeyId} (${r.status})`);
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
