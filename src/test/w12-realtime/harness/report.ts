/**
 * @fileoverview W12-H — Structured JSON report writer consumed by `scripts/w12/collect-evidence.ts` and
 * `scripts/w12/realtime-readiness-gate.ts` (`w12h/w12-harness-report.json`, schema `kpss.w12h-harness-report.v1`).
 */

import fs from "node:fs";
import path from "node:path";

export const H_EVIDENCE_DIR_ENV = "W12_H_EVIDENCE_DIR" as const;
export const W12H_REPORT_FILE = "w12-harness-report.json" as const;
export const W12H_REPORT_SCHEMA = "kpss.w12h-harness-report.v1" as const;

export const W12H_REQUIRED_TESTS = [
  "finalize-50-retries",
  "finalize-16-concurrent",
  "two-owners-rebind-conflict",
  "pending-confirmation",
  "late-finalize-committed",
  "server-score-parity",
  "safe-terminated-no-finalize",
  "lost-reserve-response-idempotent",
] as const;

export type W12HTestId = (typeof W12H_REQUIRED_TESTS)[number];

export interface W12HTestResult {
  status: "PASS" | "FAIL" | "NOT_RUN";
  counts?: Record<string, number>;
  failure?: string;
}

export interface W12HReport {
  schema: typeof W12H_REPORT_SCHEMA;
  generatedAt: string;
  postgresServerVersion?: string;
  tests: Record<string, W12HTestResult>;
  notRunTests: string[];
}

function emptyReport(): W12HReport {
  const tests: Record<string, W12HTestResult> = {};
  for (const id of W12H_REQUIRED_TESTS) {
    tests[id] = { status: "NOT_RUN" };
  }
  return {
    schema: W12H_REPORT_SCHEMA,
    generatedAt: new Date().toISOString(),
    tests,
    notRunTests: [...W12H_REQUIRED_TESTS],
  };
}

function computeNotRun(tests: Record<string, W12HTestResult>): string[] {
  return W12H_REQUIRED_TESTS.filter((id) => {
    const st = tests[id]?.status;
    return st !== "PASS" && st !== "FAIL";
  });
}

/**
 * Merges a W12-H test outcome into `$W12_H_EVIDENCE_DIR/w12-harness-report.json` when `W12_H_EVIDENCE_DIR` is set.
 * Safe across sequential live-PG test files in `collect-evidence.ts`.
 */
export function recordHarnessTestResult(
  testId: W12HTestId,
  result: W12HTestResult,
  postgresServerVersion?: string
): void {
  const dir = process.env[H_EVIDENCE_DIR_ENV];
  if (!dir || dir.trim().length === 0) return;

  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, W12H_REPORT_FILE);

  let current = emptyReport();
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<W12HReport>;
      if (parsed && parsed.schema === W12H_REPORT_SCHEMA && parsed.tests && typeof parsed.tests === "object") {
        current = {
          schema: W12H_REPORT_SCHEMA,
          generatedAt: new Date().toISOString(),
          postgresServerVersion: parsed.postgresServerVersion,
          tests: { ...current.tests, ...parsed.tests },
          notRunTests: [],
        };
      }
    } catch {
      current = emptyReport();
    }
  }

  current.tests[testId] = result;
  if (postgresServerVersion) {
    current.postgresServerVersion = postgresServerVersion;
  }
  current.generatedAt = new Date().toISOString();
  current.notRunTests = computeNotRun(current.tests);

  fs.writeFileSync(filePath, `${JSON.stringify(current, null, 2)}\n`, "utf8");
}
