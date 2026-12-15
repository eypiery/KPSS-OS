/**
 * @fileoverview FP-EV — Final Phase Evidence Collector & Verifier
 * (`docs/architecture/FINAL_PHASE_BRIEF.md` §4 FP-EV, §5, §5.1, §5.2).
 *
 * Indexes all Final Phase artifacts (`evidenceCommit`, porcelain clean outside `docs/**`,
 * SHA-256 per log/JSON report/screenshot), evaluates §M37 (15 layers), §M38 (24 journeys),
 * §O36 (SLO + vitals rows), `DEV_READY(F)` (E1–E12), and §M44 status matrices, and
 * enforces D-FP-1 Rule 3 (stub-mode runs carry `authEnvironment: "LOCAL_IDENTITY_STUB"`,
 * count at most `PARTIAL_LOCAL`, never turn E3 into `PASS_LOCAL`, and keep GoTrue/OAuth/OTP/
 * GoTrue-deletion `BLOCKED` until OA-1).
 *
 * D-FP-17 compliance:
 * - Zero identifiers, property names, or string literals ending in a DB connection env var suffix.
 * - Zero auth-census hits (no service-auth header/symbol/role tokens).
 * - Zero `src/db` or `services/<service>/src/db` imports.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { CRITICAL_JOURNEYS, getRunnableJourneys } from "../../src/test/migration/e2e/journey-registry";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "../..");

export const EVIDENCE_INDEX_VERSION = 1;
export const DEFAULT_EVIDENCE_DIR_REL = "test-results/final/evidence";
export const DEFAULT_INDEX_JSON_REL = "test-results/final/evidence-index.json";
export const DEFAULT_INDEX_MD_REL = "docs/architecture/FINAL_PHASE_EVIDENCE_INDEX.md";

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;

export type EvidenceVerdict =
  | "PASS_LOCAL"
  | "PARTIAL_LOCAL"
  | "BLOCKED"
  | "DEFERRED_EXTERNAL"
  | "NOT_EXECUTED"
  | "NOT_APPLICABLE";

export type MatrixStatus =
  | "PASS_LOCAL"
  | "PARTIAL_LOCAL"
  | "BLOCKED"
  | "DEFERRED"
  | "EXTERNAL_ONLY";

export type AuthEnvironment =
  | "LOCAL_IDENTITY_STUB"
  | "REAL_SUPABASE_TEST"
  | "NO_AUTH_REQUIRED"
  | "N/A";

export type EvidenceRowCategory =
  | "m37_layer"
  | "m38_journey"
  | "o36_row"
  | "exit_item";

export type ArtifactKind = "vitest-json" | "playwright-json" | "log" | "screenshot" | "report-json";

export interface IndexedArtifact {
  readonly path: string;
  readonly kind: ArtifactKind;
  readonly sha256: string | null;
  readonly bytes: number | null;
  readonly exists: boolean;
}

export interface EvidenceRow {
  readonly id: string;
  readonly category: EvidenceRowCategory;
  readonly refId: string;
  readonly label: string;
  readonly command: string;
  readonly rowCommit: string;
  readonly inputPaths: readonly string[];
  readonly reportPath: string | null;
  readonly sha256: string | null;
  readonly authEnvironment: AuthEnvironment;
  readonly verdict: EvidenceVerdict;
  readonly reason: string;
  readonly skippedCount?: number;
  readonly failureCount?: number;
}

export interface MatrixStatusRow {
  readonly id: string;
  readonly label: string;
  readonly status: MatrixStatus;
  readonly evidenceRef: string;
  readonly reason: string;
}

export interface FinalEvidenceIndex {
  readonly indexVersion: number;
  readonly evidenceCommit: string;
  readonly mirrorHead: string;
  readonly generatedAt: string;
  readonly preRetirementTopology: true;
  readonly oa1Open: boolean;
  readonly porcelainAtStart: readonly string[];
  readonly porcelainAtEnd: readonly string[];
  readonly devReadyStatus: MatrixStatus;
  readonly devReadySummary: string;
  readonly rows: readonly EvidenceRow[];
  readonly artifacts: readonly IndexedArtifact[];
  readonly m37Matrix: readonly MatrixStatusRow[];
  readonly m44Matrix: readonly MatrixStatusRow[];
}

export class FinalCollectEvidenceRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FinalCollectEvidenceRefusedError";
  }
}

// ===========================================================================
// Canonical Catalogs (§M37 15 layers, §M38 24 journeys, §O36 rows, §M44, E1-E12)
// ===========================================================================

export interface M37LayerSpec {
  readonly rowNumber: number;
  readonly id: string;
  readonly name: string;
  readonly evidenceSource: string;
  readonly bestLocalVerdict: EvidenceVerdict;
  readonly defaultCommand: string;
  readonly defaultReportPath: string | null;
  readonly inputPaths: readonly string[];
  readonly externalOnly?: boolean;
}

export const M37_CANONICAL_LAYERS: readonly M37LayerSpec[] = Object.freeze([
  {
    rowNumber: 1,
    id: "M37-01",
    name: "Unit domain parity",
    evidenceSource: "npm test + spring:test parity suites",
    bestLocalVerdict: "PASS_LOCAL",
    defaultCommand: "npm test && node scripts/spring.mjs test",
    defaultReportPath: "test-results/final/vitest-full.json",
    inputPaths: ["src/domain/**", "packages/**", "services/**"],
  },
  {
    rowNumber: 2,
    id: "M37-02",
    name: "Contract tests",
    evidenceSource: "contracts:check + packages/contracts neutral/answer-key tests",
    bestLocalVerdict: "PASS_LOCAL",
    defaultCommand: "npm run contracts:check",
    defaultReportPath: "test-results/final/contracts-check.json",
    inputPaths: ["contracts/**", "packages/contracts/**"],
  },
  {
    rowNumber: 3,
    id: "M37-03",
    name: "Schema / event compatibility",
    evidenceSource: "tolerant-reader and envelope tests from W7–W11 closures",
    bestLocalVerdict: "PASS_LOCAL",
    defaultCommand: "npm test",
    defaultReportPath: "test-results/final/vitest-full.json",
    inputPaths: ["contracts/schema/**", "packages/contracts/**", "services/**"],
  },
  {
    rowNumber: 4,
    id: "M37-04",
    name: "Shadow comparison",
    evidenceSource: "per-wave shadow e2e suites run by FP-X (trend over time is EXTERNAL)",
    bestLocalVerdict: "PARTIAL_LOCAL",
    defaultCommand: "npx vitest run src/test/final/composed-stack-e2e.test.ts",
    defaultReportPath: "test-results/final/fp-x-composed.json",
    inputPaths: ["src/test/final/composed-stack-e2e.test.ts", "services/**"],
  },
  {
    rowNumber: 5,
    id: "M37-05",
    name: "Backfill reconciliation",
    evidenceSource: "per-wave reconciliation suites (full TEST dataset is EXTERNAL)",
    bestLocalVerdict: "PARTIAL_LOCAL",
    defaultCommand: "npm test",
    defaultReportPath: "test-results/final/vitest-full.json",
    inputPaths: ["src/lib/migration/reconciliation/**", "services/**"],
  },
  {
    rowNumber: 6,
    id: "M37-06",
    name: "Authorization / isolation",
    evidenceSource: "FP-SEC cross-user (services); Core C3 gate BLOCKED (OA-1); cross-Preparation not executable",
    bestLocalVerdict: "PARTIAL_LOCAL",
    defaultCommand: "npx vitest run src/test/final/cross-user-service-isolation.test.ts",
    defaultReportPath: "test-results/final/fp-sec-isolation.json",
    inputPaths: ["src/test/final/cross-user-service-isolation.test.ts", "services/**", "packages/service-core/**"],
  },
  {
    rowNumber: 7,
    id: "M37-07",
    name: "Deterministic replay",
    evidenceSource: "per-wave replay/projection-rebuild tests",
    bestLocalVerdict: "PARTIAL_LOCAL",
    defaultCommand: "npm test",
    defaultReportPath: "test-results/final/vitest-full.json",
    inputPaths: ["services/read-api/**", "services/progress-api/**"],
  },
  {
    rowNumber: 8,
    id: "M37-08",
    name: "Failure injection",
    evidenceSource: "FP-X (relay, backbone, read-api, notifications worker, Spring account); DB failover DEFERRED_EXTERNAL",
    bestLocalVerdict: "PARTIAL_LOCAL",
    defaultCommand: "npx vitest run src/test/final/fp-jx-cross-runtime.test.ts",
    defaultReportPath: "test-results/final/fp-x-failure-injection.json",
    inputPaths: ["src/test/final/fp-jx-cross-runtime.test.ts", "scripts/final/stack.mjs"],
  },
  {
    rowNumber: 9,
    id: "M37-09",
    name: "Duplicate delivery",
    evidenceSource: "FP-X duplicate delivery + FinalizeGameSession idempotency",
    bestLocalVerdict: "PASS_LOCAL",
    defaultCommand: "npx vitest run src/test/final/composed-stack-e2e.test.ts",
    defaultReportPath: "test-results/final/fp-x-composed.json",
    inputPaths: ["src/test/final/composed-stack-e2e.test.ts", "services/**"],
  },
  {
    rowNumber: 10,
    id: "M37-10",
    name: "Queue retry / poison",
    evidenceSource: "FP-X poison -> DLQ and idempotent redrive",
    bestLocalVerdict: "PASS_LOCAL",
    defaultCommand: "npx vitest run src/test/final/composed-stack-e2e.test.ts",
    defaultReportPath: "test-results/final/fp-x-composed.json",
    inputPaths: ["src/test/final/composed-stack-e2e.test.ts", "services/notifications-api/**"],
  },
  {
    rowNumber: 11,
    id: "M37-11",
    name: "Cutover tests",
    evidenceSource: "dry-run rehearsal only (C7; pre-retirement topology)",
    bestLocalVerdict: "PARTIAL_LOCAL",
    defaultCommand: "npx tsx scripts/w13/retirement-readiness-gate.ts --report",
    defaultReportPath: "test-results/final/w13-cutover-dry-run.json",
    inputPaths: ["scripts/w13/**", "src/lib/migration/**"],
  },
  {
    rowNumber: 12,
    id: "M37-12",
    name: "Rollback / fencing",
    evidenceSource: "W13 dry-run tooling report (C7; production fencing EXTERNAL)",
    bestLocalVerdict: "PARTIAL_LOCAL",
    defaultCommand: "npx tsx scripts/w13/retirement-readiness-gate.ts --report",
    defaultReportPath: "test-results/final/w13-fencing-dry-run.json",
    inputPaths: ["scripts/w13/**", "scripts/check-core-runtime-boundaries.ts"],
  },
  {
    rowNumber: 13,
    id: "M37-13",
    name: "Restore",
    evidenceSource: "FP-DR pg_dump + scratch PG17 restore parity across all topology DBs",
    bestLocalVerdict: "PASS_LOCAL",
    defaultCommand: "npx tsx scripts/final/dr-drill.ts",
    defaultReportPath: "test-results/final/dr-drill.json",
    inputPaths: ["scripts/final/dr-drill.ts", "scripts/final/stack-topology.mjs", "src/test/migration/restore/**"],
  },
  {
    rowNumber: 14,
    id: "M37-14",
    name: "Load / performance",
    evidenceSource: "FP-PERF local load + web vitals (INDICATIVE_LOCAL; §O36 windows are EXTERNAL)",
    bestLocalVerdict: "PARTIAL_LOCAL",
    defaultCommand: "npx tsx scripts/final/perf-budget.ts",
    defaultReportPath: "test-results/final/perf-budget.json",
    inputPaths: ["scripts/final/perf-budget.ts", "scripts/final/budgets.ts", "e2e/final/vitals/vitals.spec.ts"],
  },
  {
    rowNumber: 15,
    id: "M37-15",
    name: "E2E product tests",
    evidenceSource: "frozen specs (OA-1) / FP-J3 stub copies / FP-J probes",
    bestLocalVerdict: "BLOCKED",
    defaultCommand: "npx playwright test -c playwright.final.config.ts --project=journeys",
    defaultReportPath: "playwright-report/final/results.json",
    inputPaths: ["e2e/final/journeys/**", "e2e/*.spec.ts", "src/app/**"],
  },
]);

export interface O36RowSpec {
  readonly id: string;
  readonly sli: string;
  readonly disposition: "EXTERNAL" | "PROXY" | "MEASURED" | "CORRECTNESS_INVARIANT" | "NOT_EXECUTED" | "NOT_APPLICABLE" | "CONDITIONAL_MEASURED";
  readonly defaultVerdict: EvidenceVerdict;
  readonly defaultReportPath: string | null;
  readonly reason: string;
}

export const O36_CANONICAL_ROWS: readonly O36RowSpec[] = Object.freeze([
  { id: "#1", sli: "Core interactive availability (28d)", disposition: "EXTERNAL", defaultVerdict: "DEFERRED_EXTERNAL", defaultReportPath: null, reason: "Rolling 28d availability ratio requires hosted telemetry (local up/down covered by E1)." },
  { id: "#2", sli: "Core interactive latency", disposition: "PROXY", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "PROXY: measured via Core page TTFB across 32 routes under next start (INDICATIVE_LOCAL)." },
  { id: "#3", sli: "Learning mutation latency / availability", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "Latency measured locally (INDICATIVE_LOCAL); rolling 28d availability is EXTERNAL." },
  { id: "3-inv", sli: "Learning mutation correctness invariant", disposition: "CORRECTNESS_INVARIANT", defaultVerdict: "PASS_LOCAL", defaultReportPath: "test-results/final/fp-x-failure-injection.json", reason: "Covered by FP-X relay-stopped failure injection (no lost committed state)." },
  { id: "#4", sli: "Assessment submit latency / availability", disposition: "CONDITIONAL_MEASURED", defaultVerdict: "NOT_EXECUTED", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured locally only when W9 transport runs locally (G0-5); otherwise NOT_EXECUTED." },
  { id: "4-inv", sli: "Assessment correctness invariants", disposition: "CORRECTNESS_INVARIANT", defaultVerdict: "PASS_LOCAL", defaultReportPath: "test-results/final/journeys-j.json", reason: "Covered by FP-J duplicate submit idempotency check." },
  { id: "#5", sli: "Class-A authoritative result read latency", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured locally (INDICATIVE_LOCAL); rolling 28d SLO is EXTERNAL." },
  { id: "5-inv", sli: "Class-A authoritative read invariant", disposition: "NOT_EXECUTED", defaultVerdict: "NOT_EXECUTED", defaultReportPath: null, reason: "No stale-result injection harness exists locally; recorded NOT_EXECUTED." },
  { id: "#6", sli: "Dashboard / Class-B freshness", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured from read-api watermarks locally (INDICATIVE_LOCAL)." },
  { id: "#7", sli: "Projection lag", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured from read-api projection lag locally (INDICATIVE_LOCAL)." },
  { id: "#8", sli: "Interactive-adjacent queue age", disposition: "CONDITIONAL_MEASURED", defaultVerdict: "NOT_EXECUTED", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured for notifications delivery queue only if oldest-work age is exposed; otherwise NOT_EXECUTED." },
  { id: "#8-bulk", sli: "Bulk / background queue age", disposition: "EXTERNAL", defaultVerdict: "DEFERRED_EXTERNAL", defaultReportPath: null, reason: "Bulk workload queue age rolling 7d window is EXTERNAL." },
  { id: "#9", sli: "Notification delivery timeliness (mock channel)", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured against local mock delivery channel (INDICATIVE_LOCAL)." },
  { id: "#10", sli: "General Realtime recovery", disposition: "NOT_APPLICABLE", defaultVerdict: "NOT_APPLICABLE", defaultReportPath: null, reason: "General Realtime Delivery not built (W11-OWN-5)." },
  { id: "#11", sli: "Game finalization availability / latency", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured on Node game-api path (Go per D-FP-11)." },
  { id: "11-inv", sli: "Game finalization correctness invariant", disposition: "CORRECTNESS_INVARIANT", defaultVerdict: "PASS_LOCAL", defaultReportPath: "test-results/final/fp-x-composed.json", reason: "Covered by FP-X duplicate FinalizeGameSession invariant check." },
  { id: "#12-A", sli: "AI API contract reliability", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured locally with FAKE_AI_PROVIDER typed degradations (INDICATIVE_LOCAL)." },
  { id: "#12-B", sli: "AI feature availability", disposition: "EXTERNAL", defaultVerdict: "DEFERRED_EXTERNAL", defaultReportPath: null, reason: "Requires real upstream AI provider availability over rolling 7d window." },
  { id: "#12-lat", sli: "AI interactive latency (TTFT / completion)", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/perf-budget.json", reason: "Measured with FAKE_AI_PROVIDER (harness latency only)." },
  { id: "#12-Q", sli: "AI answer quality", disposition: "NOT_APPLICABLE", defaultVerdict: "NOT_APPLICABLE", defaultReportPath: null, reason: "No SLO percentage; Phase 8 evaluation system." },
  { id: "design-rule:LCP", sli: "Web Vitals LCP <= 2.5s (w375, w1440)", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/vitals-w1440.json", reason: "Measured under next start at w375 & w1440 (INDICATIVE_LOCAL)." },
  { id: "design-rule:INP", sli: "Web Vitals INP <= 200ms (w375, w1440)", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/vitals-w1440.json", reason: "Approximated from Event Timing under next start (INDICATIVE_LOCAL)." },
  { id: "design-rule:CLS", sli: "Web Vitals CLS <= 0.1 (w375, w1440)", disposition: "MEASURED", defaultVerdict: "PARTIAL_LOCAL", defaultReportPath: "test-results/final/vitals-w1440.json", reason: "Measured via PerformanceObserver under next start (INDICATIVE_LOCAL)." },
]);

export const DEV_READY_EXIT_IDS = [
  "E1",
  "E2",
  "E3",
  "E4",
  "E5",
  "E6",
  "E7",
  "E8",
  "E9",
  "E10",
  "E11",
  "E12",
] as const;

export type DevReadyExitId = (typeof DEV_READY_EXIT_IDS)[number];

export interface DevReadyExitSpec {
  readonly id: DevReadyExitId;
  readonly label: string;
  readonly defaultCommand: string;
  readonly defaultReportPath: string | null;
  readonly inputPaths: readonly string[];
  readonly allowPartialForPass: boolean;
}

export const DEV_READY_EXIT_SPECS: readonly DevReadyExitSpec[] = Object.freeze([
  { id: "E1", label: "Full stack composes locally", defaultCommand: "node scripts/final/stack.mjs up && node scripts/final/stack.mjs status", defaultReportPath: "test-results/final/stack-l0.json", inputPaths: ["scripts/final/stack.mjs", "scripts/final/stack-topology.mjs", "docker-compose.final.yml"], allowPartialForPass: false },
  { id: "E2", label: "§M37 15 test layers", defaultCommand: "npx tsx scripts/final/collect-evidence.ts", defaultReportPath: "test-results/final/evidence-index.json", inputPaths: ["scripts/final/**"], allowPartialForPass: true },
  { id: "E3", label: "§M38 24 critical journeys (frozen specs require OA-1)", defaultCommand: "npx playwright test", defaultReportPath: "playwright-report/results.json", inputPaths: ["e2e/*.spec.ts", "src/test/migration/e2e/**"], allowPartialForPass: false },
  { id: "E4", label: "Cross-runtime + duplicates + failure injection (FP-X)", defaultCommand: "npx vitest run src/test/final/composed-stack-e2e.test.ts src/test/final/fp-jx-cross-runtime.test.ts", defaultReportPath: "test-results/final/fp-x-composed.json", inputPaths: ["src/test/final/composed-stack-e2e.test.ts", "src/test/final/fp-jx-cross-runtime.test.ts"], allowPartialForPass: false },
  { id: "E5", label: "Restore drill across all topology DBs (FP-DR)", defaultCommand: "npx tsx scripts/final/dr-drill.ts", defaultReportPath: "test-results/final/dr-drill.json", inputPaths: ["scripts/final/dr-drill.ts", "scripts/final/stack-topology.mjs"], allowPartialForPass: false },
  { id: "E6", label: "Security sweep (boundaries, census, isolation, hygiene)", defaultCommand: "npm run test:boundaries && npx vitest run src/test/final/cross-user-service-isolation.test.ts src/test/final/secret-hygiene.test.ts", defaultReportPath: "test-results/final/fp-sec-isolation.json", inputPaths: ["src/test/final/cross-user-service-isolation.test.ts", "src/test/final/secret-hygiene.test.ts", "scripts/w13/**"], allowPartialForPass: false },
  { id: "E7", label: "Performance §O36 + web vitals (FP-PERF)", defaultCommand: "npx tsx scripts/final/perf-budget.ts", defaultReportPath: "test-results/final/perf-budget.json", inputPaths: ["scripts/final/perf-budget.ts", "scripts/final/budgets.ts", "e2e/final/vitals/vitals.spec.ts"], allowPartialForPass: true },
  { id: "E8", label: "Design (DESIGN.md, 32 routes x 5 widths, impeccable + Emil)", defaultCommand: "npx playwright test -c playwright.final.config.ts --project=w375 --project=w430 --project=w768 --project=w1440 --project=w1920", defaultReportPath: "test-results/final/visual-w1440.json", inputPaths: ["docs/design/DESIGN.md", "src/app/**", "e2e/final/visual/**"], allowPartialForPass: false },
  { id: "E9", label: "Accessibility (D-FP-9 subset across 32 routes)", defaultCommand: "npx playwright test -c playwright.final.config.ts --project=w375 --project=w1440 e2e/final/a11y/a11y.spec.ts", defaultReportPath: "test-results/final/a11y-w1440.json", inputPaths: ["e2e/final/a11y/**", "src/app/**"], allowPartialForPass: false },
  { id: "E10", label: "Publish readiness docs (ENV_MANIFEST, README, .env.example, no globe-test)", defaultCommand: "npx vitest run src/test/final/env-manifest.test.ts", defaultReportPath: "test-results/final/env-manifest.json", inputPaths: ["docs/release/**", "README.md", ".env.example"], allowPartialForPass: false },
  { id: "E11", label: "Evidence index verified at evidenceCommit", defaultCommand: "npx vitest run src/test/final/scripts/collect-evidence.test.ts", defaultReportPath: "test-results/final/collect-evidence.json", inputPaths: ["scripts/final/collect-evidence.ts", "src/test/final/scripts/collect-evidence.test.ts"], allowPartialForPass: false },
  { id: "E12", label: "Full regression gate (gate.sh + next build)", defaultCommand: "npm test && npm run typecheck && npm run lint && npm run contracts:check && npm run spring:test && npm run build", defaultReportPath: "test-results/final/regression-gate.json", inputPaths: ["src/**", "services/**", "packages/**", "contracts/**"], allowPartialForPass: false },
]);

export const FP_J3_SPEC_FILES: Readonly<Record<string, string>> = Object.freeze({
  "CJ-AUTH-LOGIN": "e2e/final/journeys/runnable-auth-login.spec.ts",
  "CJ-LEARN-STUDY-SESSION": "e2e/final/journeys/runnable-learn-study-session.spec.ts",
  "CJ-LEARN-QUESTION-ANSWER": "e2e/final/journeys/runnable-learn-question-answer.spec.ts",
  "CJ-LEARN-SR-REVIEW": "e2e/final/journeys/runnable-learn-sr-review.spec.ts",
  "CJ-LEARN-WRONG-ANSWER": "e2e/final/journeys/runnable-learn-wrong-answer.spec.ts",
  "CJ-PLAN-DAILY-PROGRAM": "e2e/final/journeys/runnable-plan-daily-program.spec.ts",
  "CJ-LEARN-DASHBOARD": "e2e/final/journeys/runnable-learn-dashboard.spec.ts",
  "CJ-CONTENT-LESSON-READ": "e2e/final/journeys/runnable-content-lesson-read.spec.ts",
  "CJ-CONTENT-PRACTICE-QUESTION": "e2e/final/journeys/runnable-content-practice-question.spec.ts",
  "CJ-AI-TUTOR": "e2e/final/journeys/runnable-ai-tutor.spec.ts",
  "CJ-SOCIAL-FEED": "e2e/final/journeys/runnable-social-feed.spec.ts",
  "CJ-GAME-SESSION": "e2e/final/journeys/runnable-game-session.spec.ts",
  "CJ-ACCOUNT-DELETION": "e2e/final/journeys/runnable-account-deletion.spec.ts",
  "CJ-ACCOUNT-DATA-EXPORT": "e2e/final/journeys/runnable-account-data-export.spec.ts",
});

export const J3_STUB_BLOCKED_JOURNEY_IDS = new Set<string>([
  "CJ-AUTH-LOGIN",
  "CJ-ACCOUNT-DELETION",
]);

export const SHARED_REGISTRY_FILES: readonly string[] = Object.freeze([
  "package.json",
  "package-lock.json",
  "playwright.final.config.ts",
  "src/test/migration/e2e/journey-registry.ts",
  "src/test/migration/e2e/migration-e2e-runner.ts",
  "src/test/migration/e2e/types.ts",
  "scripts/assert-critical-journey-coverage.ts",
  "scripts/w13/auth-census.baseline.json",
  "src/app/globals.css",
  "src/app/layout.tsx",
  "src/app/(app)/layout.tsx",
]);

export interface M44ItemSpec {
  readonly id: string;
  readonly label: string;
  readonly defaultStatus: MatrixStatus;
  readonly reason: string;
}

export const M44_CANONICAL_ITEMS: readonly M44ItemSpec[] = Object.freeze([
  { id: "M44-01", label: "Bounded contexts in TARGET_AUTHORITY / LEGACY_RETIRED", defaultStatus: "EXTERNAL_ONLY", reason: "Pre-retirement topology (§M27): all 17 contexts remain LEGACY_AUTHORITY until external certification + cutover." },
  { id: "M44-02", label: "Spring-owned authorities moved", defaultStatus: "EXTERNAL_ONLY", reason: "Spring contexts verified locally; production authority cutover is EXTERNAL_ONLY." },
  { id: "M44-03", label: "Realtime Game (Go) enabled or deferred with contract", defaultStatus: "DEFERRED", reason: "Go runtime deferred with documented W11 FinalizeGameSession contract (D-FP-11); Node game-api active." },
  { id: "M44-04", label: "Account Lifecycle authoritative for global account standing", defaultStatus: "PARTIAL_LOCAL", reason: "Standing state machine verified in platform-account; Core/Node enforcement & production cutover pending." },
  { id: "M44-05", label: "Supabase Auth remains identity authority", defaultStatus: "BLOCKED", reason: "OA-1 open: hosted Supabase TEST project absent; local verification uses LOCAL_IDENTITY_STUB only." },
  { id: "M44-06", label: "Learning §C5 boundary intact (one context, one transaction)", defaultStatus: "PASS_LOCAL", reason: "Verified in Spring platform-learning + Wave 7 parity/boundary tests." },
  { id: "M44-07", label: "GlobalLearnerKnowledge / GlobalSRState / PreparationProgress active", defaultStatus: "PARTIAL_LOCAL", reason: "Spring models verified locally; production backfill & cutover are EXTERNAL_ONLY." },
  { id: "M44-08", label: "Multi-Preparation / ExamVersion / CurriculumVersion model active", defaultStatus: "PARTIAL_LOCAL", reason: "Read model present; create/switch Preparation routes remain unbuilt in legacy." },
  { id: "M44-09", label: "Content Delivery separated from authoring", defaultStatus: "PASS_LOCAL", reason: "content-api delivery-ready serving and authoring outage resilience verified locally." },
  { id: "M44-10", label: "Assessment secure-artifact model active (no answer-key leakage)", defaultStatus: "PASS_LOCAL", reason: "Contract leak scans and server-side grading verified locally." },
  { id: "M44-11", label: "Operational Read API and projections derived & rebuildable", defaultStatus: "PASS_LOCAL", reason: "read-api + worker projections verified locally against event backbone." },
  { id: "M44-12", label: "AI has no foreign-domain DB access; retrieval from published planes", defaultStatus: "PASS_LOCAL", reason: "Boundary tests and ai-api context-source checks green locally." },
  { id: "M44-13", label: "No cross-domain DB access (connection audit + boundary tests green)", defaultStatus: "PASS_LOCAL", reason: "test:boundaries and architecture-boundaries.test.ts green." },
  { id: "M44-14", label: "Workload identity required (no universal internal secret / plain delegation)", defaultStatus: "PARTIAL_LOCAL", reason: "Pre-retirement topology retains legacy internal seams until §M27 cutover (W13 census tracks debt)." },
  { id: "M44-15", label: "Privileged admin token restricted to authorized server capabilities", defaultStatus: "PARTIAL_LOCAL", reason: "W13 auth census baseline ratcheted; production revocation checklist is EXTERNAL_ONLY." },
  { id: "M44-16", label: "Owner workers run in target runtime; single-logical dispatcher", defaultStatus: "PARTIAL_LOCAL", reason: "Local workers/relays verified; vercel.json nightly cron stays active under legacy topology." },
  { id: "M44-17", label: "Outbox relay operational per DB; backbone running; consumers idempotent", defaultStatus: "PASS_LOCAL", reason: "All 6 relays + event-backbone-db + idempotency verified in FP-X." },
  { id: "M44-18", label: "Durable workflow capability operational (deletion, export, rebuild)", defaultStatus: "PARTIAL_LOCAL", reason: "Export/rebuild verified locally; GoTrue account deletion BLOCKED pending OA-1." },
  { id: "M44-19", label: "Legacy authority write paths fenced & removed; one-writer invariant", defaultStatus: "EXTERNAL_ONLY", reason: "Pre-retirement topology: dry-run rehearsal only; writer fencing requires production cutover." },
  { id: "M44-20", label: "Compatibility adapters, dual-read paths, shadow tables retired", defaultStatus: "EXTERNAL_ONLY", reason: "Pre-retirement topology: adapters retained until every context reaches EXTERNAL_CERTIFIED." },
  { id: "M44-21", label: "Temporary migration credentials revoked; tooling archived", defaultStatus: "EXTERNAL_ONLY", reason: "Requires production cutover completion (§M27)." },
  { id: "M44-22", label: "Reconciliation clean across every context", defaultStatus: "PARTIAL_LOCAL", reason: "Local reconciliation suites pass; full TEST/prod dataset reconciliation is EXTERNAL_ONLY." },
  { id: "M44-23", label: "Migration-specific alerts retired or converted to steady-state", defaultStatus: "EXTERNAL_ONLY", reason: "Requires hosted observability backend (OA-7) and completed cutover." },
  { id: "M44-24", label: "Docs and boundary checker reflect final state", defaultStatus: "PARTIAL_LOCAL", reason: "Final Phase docs & boundary checks reflect pre-retirement local posture." },
]);

// ===========================================================================
// Pure Git / Hashing / Parsing Helpers
// ===========================================================================

export function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

export function isDocsPath(p: string): boolean {
  const norm = toPosix(p).replace(/^\.\//, "");
  return norm.startsWith("docs/");
}

function unquoteGitPath(p: string): string {
  const t = p.trim();
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
}

export function porcelainLinePaths(line: string): string[] {
  const body = line.length > 3 ? line.slice(3) : "";
  if (body === "") return [line];
  return body.split(" -> ").map(unquoteGitPath);
}

export function porcelainOutsideDocs(lines: readonly string[]): string[] {
  return lines.filter(
    (line) => line.trim() !== "" && porcelainLinePaths(line).some((p) => !isDocsPath(p)),
  );
}

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export function toMatrixStatus(verdict: EvidenceVerdict, externalOnly = false): MatrixStatus {
  if (externalOnly) return "EXTERNAL_ONLY";
  switch (verdict) {
    case "PASS_LOCAL":
      return "PASS_LOCAL";
    case "PARTIAL_LOCAL":
      return "PARTIAL_LOCAL";
    case "BLOCKED":
    case "NOT_EXECUTED":
      return "BLOCKED";
    case "DEFERRED_EXTERNAL":
    case "NOT_APPLICABLE":
      return "DEFERRED";
  }
}

export interface ParsedVitestCounts {
  readonly total: number;
  readonly passed: number;
  readonly skipped: number;
  readonly failed: number;
  readonly success: boolean;
}

const VITEST_SKIP_STATUSES = new Set(["skipped", "pending", "todo", "disabled"]);

export function parseVitestReportCounts(rawJson: string): ParsedVitestCounts {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.testResults)) {
    throw new Error("Invalid Vitest JSON report: missing testResults");
  }
  let total = 0;
  let passed = 0;
  let skipped = 0;
  let failed = 0;

  if (typeof parsed.numTotalTests === "number") {
    total = parsed.numTotalTests;
    passed = typeof parsed.numPassedTests === "number" ? parsed.numPassedTests : 0;
    skipped =
      (typeof parsed.numPendingTests === "number" ? parsed.numPendingTests : 0) +
      (typeof parsed.numTodoTests === "number" ? parsed.numTodoTests : 0);
    failed =
      (typeof parsed.numFailedTests === "number" ? parsed.numFailedTests : 0) +
      (typeof parsed.numFailedTestSuites === "number" ? parsed.numFailedTestSuites : 0);
  } else {
    for (const suite of parsed.testResults as Array<Record<string, unknown>>) {
      const assertions = Array.isArray(suite.assertionResults)
        ? (suite.assertionResults as Array<Record<string, unknown>>)
        : [];
      for (const a of assertions) {
        total += 1;
        const status = String(a.status ?? "");
        if (status === "passed") passed += 1;
        else if (VITEST_SKIP_STATUSES.has(status)) skipped += 1;
        else failed += 1;
      }
    }
  }

  return {
    total,
    passed,
    skipped,
    failed,
    success: parsed.success === true && failed === 0 && skipped === 0 && total > 0,
  };
}

export interface ParsedPlaywrightJourneyEntry {
  readonly journeyId: string;
  readonly outcome: "passed" | "failed" | "skipped";
  readonly authEnvironment: AuthEnvironment;
  readonly stubDisposition: "PARTIAL_LOCAL" | "BLOCKED" | null;
  readonly titles: readonly string[];
  readonly skippedCount: number;
  readonly failureCount: number;
}

const CJ_TITLE_RE = /\b(CJ-[A-Z]+-[A-Z0-9-]+)\b/;

interface PwAnnotation {
  type?: string;
  description?: string;
}

interface PwTest {
  status?: string;
  annotations?: PwAnnotation[];
  results?: Array<{ status?: string }>;
}

interface PwSpec {
  title?: string;
  ok?: boolean;
  tests?: PwTest[];
}

interface PwSuite {
  specs?: PwSpec[];
  suites?: PwSuite[];
}

function walkPwSpecs(suite: PwSuite, out: PwSpec[]): void {
  for (const spec of suite.specs ?? []) out.push(spec);
  for (const child of suite.suites ?? []) walkPwSpecs(child, out);
}

function classifyPwSpec(spec: PwSpec): {
  outcome: "passed" | "failed" | "skipped";
  authEnvironment: AuthEnvironment | null;
  stubDisposition: "PARTIAL_LOCAL" | "BLOCKED" | null;
} {
  const tests = spec.tests ?? [];
  const annotations = tests.flatMap((t) => t.annotations ?? []);
  const authAnn = annotations.find((a) => a.type === "authEnvironment")?.description;
  const dispAnn = annotations.find((a) => a.type === "stubDisposition")?.description;

  const authEnvironment: AuthEnvironment | null =
    authAnn === "LOCAL_IDENTITY_STUB" || authAnn === "REAL_SUPABASE_TEST"
      ? authAnn
      : null;
  const stubDisposition =
    dispAnn === "BLOCKED" || dispAnn === "PARTIAL_LOCAL" ? dispAnn : null;

  const statuses = tests.map((t) => t.status ?? "");
  if (statuses.includes("unexpected") || spec.ok === false) {
    return { outcome: "failed", authEnvironment, stubDisposition };
  }
  if (statuses.length > 0 && statuses.every((s) => s === "skipped")) {
    return { outcome: "skipped", authEnvironment, stubDisposition };
  }
  if (statuses.some((s) => s === "expected" || s === "flaky") || spec.ok === true) {
    return { outcome: "passed", authEnvironment, stubDisposition };
  }
  const resultStatuses = tests.flatMap((t) => (t.results ?? []).map((r) => r.status ?? ""));
  if (resultStatuses.some((s) => s === "failed" || s === "timedOut" || s === "interrupted")) {
    return { outcome: "failed", authEnvironment, stubDisposition };
  }
  if (resultStatuses.length > 0 && resultStatuses.every((s) => s === "skipped")) {
    return { outcome: "skipped", authEnvironment, stubDisposition };
  }
  if (resultStatuses.some((s) => s === "passed")) {
    return { outcome: "passed", authEnvironment, stubDisposition };
  }
  return { outcome: "skipped", authEnvironment, stubDisposition };
}

export function parsePlaywrightJourneyResults(
  rawJson: string,
  defaultAuthEnvironment: AuthEnvironment = "LOCAL_IDENTITY_STUB",
): Readonly<Record<string, ParsedPlaywrightJourneyEntry>> {
  const parsed = JSON.parse(rawJson) as { suites?: PwSuite[] };
  const specs: PwSpec[] = [];
  for (const s of parsed?.suites ?? []) walkPwSpecs(s, specs);

  const grouped = new Map<
    string,
    {
      outcomes: Array<"passed" | "failed" | "skipped">;
      authEnvironment: AuthEnvironment;
      stubDispositions: Array<"PARTIAL_LOCAL" | "BLOCKED">;
      titles: string[];
      skippedCount: number;
      failureCount: number;
    }
  >();

  for (const spec of specs) {
    const title = spec.title ?? "";
    const match = CJ_TITLE_RE.exec(title);
    if (!match) continue;
    const journeyId = match[1]!;
    const classified = classifyPwSpec(spec);

    const entry = grouped.get(journeyId) ?? {
      outcomes: [],
      authEnvironment: classified.authEnvironment ?? defaultAuthEnvironment,
      stubDispositions: [],
      titles: [],
      skippedCount: 0,
      failureCount: 0,
    };
    entry.outcomes.push(classified.outcome);
    if (classified.authEnvironment) entry.authEnvironment = classified.authEnvironment;
    if (classified.stubDisposition) entry.stubDispositions.push(classified.stubDisposition);
    entry.titles.push(title);
    if (classified.outcome === "skipped") entry.skippedCount += 1;
    if (classified.outcome === "failed") entry.failureCount += 1;
    grouped.set(journeyId, entry);
  }

  const out: Record<string, ParsedPlaywrightJourneyEntry> = {};
  for (const [journeyId, entry] of grouped.entries()) {
    const outcome = entry.outcomes.includes("failed")
      ? "failed"
      : entry.outcomes.includes("skipped")
        ? "skipped"
        : "passed";
    const stubDisposition = entry.stubDispositions.includes("BLOCKED")
      ? "BLOCKED"
      : entry.stubDispositions.includes("PARTIAL_LOCAL")
        ? "PARTIAL_LOCAL"
        : null;
    out[journeyId] = {
      journeyId,
      outcome,
      authEnvironment: entry.authEnvironment,
      stubDisposition,
      titles: entry.titles,
      skippedCount: entry.skippedCount,
      failureCount: entry.failureCount,
    };
  }
  return out;
}

// ===========================================================================
// FP-J api_integration Evidence Resolver (Vitest JSON + journeys-j.json)
// ===========================================================================

export interface ApiIntegrationJourneyRecord {
  readonly journeyId: string;
  readonly outcome: "passed" | "failed" | "skipped";
  readonly authEnvironment: AuthEnvironment;
  readonly reportPath: string;
  readonly reportKind: "vitest-json" | "report-json";
  readonly skippedCount: number;
  readonly failureCount: number;
  readonly reasonDetail: string;
}

function readTextFromFilesByPath(
  filesByPath: Readonly<Record<string, string | Uint8Array>>,
  relPath: string,
): string | null {
  const norm = toPosix(relPath);
  const content = filesByPath[norm];
  if (content === undefined) return null;
  return typeof content === "string" ? content : Buffer.from(content).toString("utf8");
}

function parseValidAuthEnv(value: unknown): AuthEnvironment | null {
  if (
    value === "LOCAL_IDENTITY_STUB" ||
    value === "REAL_SUPABASE_TEST" ||
    value === "NO_AUTH_REQUIRED"
  ) {
    return value;
  }
  return null;
}

function classifyVitestAssertionOutcome(status: unknown): "passed" | "skipped" | "failed" {
  const s = String(status ?? "");
  if (s === "passed") return "passed";
  if (VITEST_SKIP_STATUSES.has(s)) return "skipped";
  return "failed";
}

export function resolveApiIntegrationJourneyEvidence(options: {
  journeyId: string;
  executableTestEntry: string | null;
  filesByPath: Readonly<Record<string, string | Uint8Array>>;
  oa1Open: boolean;
  overrideReportPath?: string | null;
}): ApiIntegrationJourneyRecord | null {
  const { journeyId, executableTestEntry, filesByPath, oa1Open, overrideReportPath } = options;
  if (overrideReportPath === null) return null;

  const candidatePaths =
    overrideReportPath !== undefined
      ? [toPosix(overrideReportPath)]
      : Object.keys(filesByPath)
          .map(toPosix)
          .filter(
            (p) =>
              p.endsWith(".json") &&
              !p.startsWith("playwright-report/") &&
              p !== DEFAULT_INDEX_JSON_REL,
          )
          .sort();

  const entryNorm = executableTestEntry ? toPosix(executableTestEntry) : null;
  const rank = { passed: 0, skipped: 1, failed: 2 } as const;
  const matches: ApiIntegrationJourneyRecord[] = [];

  for (const relPath of candidatePaths) {
    const raw = readTextFromFilesByPath(filesByPath, relPath);
    if (!raw) continue;

    let parsed: Record<string, unknown>;
    try {
      const val = JSON.parse(raw);
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      parsed = val as Record<string, unknown>;
    } catch {
      continue;
    }

    if (Array.isArray(parsed.testResults)) {
      const suites = parsed.testResults as Array<{
        name?: string;
        status?: string;
        assertionResults?: Array<{ title?: string; fullName?: string; status?: string }>;
      }>;

      const matchedAssertions: Array<{ status?: string }> = [];
      let suiteFailed = false;
      let matchedAnySuite = false;

      for (const suite of suites) {
        const suiteNorm = toPosix(suite.name ?? "");
        const suitePathMatch =
          entryNorm !== null && (suiteNorm === entryNorm || suiteNorm.endsWith(`/${entryNorm}`));
        const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : [];
        const tagAssertions = assertions.filter((a) => {
          const full = `${a.fullName ?? ""} ${a.title ?? ""}`;
          return full.includes(`[${journeyId}]`);
        });

        if (suitePathMatch) {
          matchedAnySuite = true;
          if (suite.status === "failed") suiteFailed = true;
          matchedAssertions.push(...assertions);
        } else if (tagAssertions.length > 0) {
          matchedAnySuite = true;
          if (suite.status === "failed") suiteFailed = true;
          matchedAssertions.push(...tagAssertions);
        }
      }

      if (!matchedAnySuite) continue;

      let skippedCount = 0;
      let failureCount = suiteFailed ? 1 : 0;
      let outcome: "passed" | "failed" | "skipped" = suiteFailed ? "failed" : "passed";

      for (const a of matchedAssertions) {
        const ao = classifyVitestAssertionOutcome(a.status);
        if (ao === "failed") {
          failureCount += 1;
          outcome = "failed";
        } else if (ao === "skipped") {
          skippedCount += 1;
          if (rank[ao] > rank[outcome]) outcome = ao;
        }
      }

      if (matchedAssertions.length === 0 && outcome === "passed") {
        outcome = "skipped";
        skippedCount = 1;
      }

      const reportAuth = parseValidAuthEnv(parsed.authEnvironment);
      const authEnvironment: AuthEnvironment =
        reportAuth === "LOCAL_IDENTITY_STUB" || oa1Open
          ? "LOCAL_IDENTITY_STUB"
          : (reportAuth ?? "REAL_SUPABASE_TEST");

      matches.push({
        journeyId,
        outcome,
        authEnvironment,
        reportPath: relPath,
        reportKind: "vitest-json",
        skippedCount,
        failureCount,
        reasonDetail: `vitest assertions=${matchedAssertions.length} skipped=${skippedCount} failed=${failureCount}`,
      });
    } else if (
      parsed.journeys &&
      typeof parsed.journeys === "object" &&
      !Array.isArray(parsed.journeys)
    ) {
      const journeysMap = parsed.journeys as Record<string, unknown>;
      const entry = journeysMap[journeyId];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const rec = entry as Record<string, unknown>;

      const rawOutcome = String(rec.outcome ?? "");
      const outcome: "passed" | "failed" | "skipped" =
        rawOutcome === "PASS" ? "passed" : rawOutcome === "FAIL" ? "failed" : "skipped";
      const skippedCount = outcome === "skipped" ? 1 : 0;
      const failureCount = outcome === "failed" ? 1 : 0;

      const entryAuth = parseValidAuthEnv(rec.authEnvironment);
      const reportAuth = parseValidAuthEnv(parsed.authEnvironment);
      const authEnvironment: AuthEnvironment =
        entryAuth === "LOCAL_IDENTITY_STUB" || reportAuth === "LOCAL_IDENTITY_STUB" || oa1Open
          ? "LOCAL_IDENTITY_STUB"
          : (entryAuth ?? reportAuth ?? "REAL_SUPABASE_TEST");

      matches.push({
        journeyId,
        outcome,
        authEnvironment,
        reportPath: relPath,
        reportKind: "report-json",
        skippedCount,
        failureCount,
        reasonDetail: `probe outcome=${rawOutcome || "UNKNOWN"}`,
      });
    }
  }

  if (matches.length === 0) return null;

  let best = matches[0]!;
  let mergedAuth: AuthEnvironment = best.authEnvironment;
  let totalSkipped = best.skippedCount;
  let totalFailed = best.failureCount;

  for (let i = 1; i < matches.length; i += 1) {
    const m = matches[i]!;
    if (m.authEnvironment === "LOCAL_IDENTITY_STUB") {
      mergedAuth = "LOCAL_IDENTITY_STUB";
    }
    totalSkipped += m.skippedCount;
    totalFailed += m.failureCount;
    if (rank[m.outcome] > rank[best.outcome]) {
      best = m;
    } else if (
      rank[m.outcome] === rank[best.outcome] &&
      best.reportKind !== "vitest-json" &&
      m.reportKind === "vitest-json"
    ) {
      best = m;
    }
  }

  return {
    ...best,
    authEnvironment: mergedAuth,
    skippedCount: totalSkipped,
    failureCount: totalFailed,
  };
}

// ===========================================================================
// FP-J3 Coverage Self-Check
// ===========================================================================

export interface J3CoverageCheckResult {
  readonly ok: boolean;
  readonly runnableCount: number;
  readonly apiIntegrationCount?: number;
  readonly coveredIds: readonly string[];
  readonly missingSpecFiles: readonly string[];
  readonly missingMarkers: readonly string[];
}

export function verifyJ3SpecCoverage(repoRoot: string = REPO_ROOT): J3CoverageCheckResult {
  const allRunnable = getRunnableJourneys();
  const runnable = allRunnable.filter((j) => j.verificationMode === "e2e_browser");
  const apiIntegrationCount = allRunnable.filter(
    (j) => j.verificationMode === "api_integration",
  ).length;
  const coveredIds: string[] = [];
  const missingSpecFiles: string[] = [];
  const missingMarkers: string[] = [];

  for (const journey of runnable) {
    const specRel = FP_J3_SPEC_FILES[journey.id];
    if (!specRel) {
      missingSpecFiles.push(journey.id);
      continue;
    }
    const absPath = path.join(repoRoot, specRel);
    if (!fs.existsSync(absPath)) {
      missingSpecFiles.push(specRel);
      continue;
    }
    const src = fs.readFileSync(absPath, "utf8");
    const hasTag = src.includes(`[${journey.id}]`);
    const hasStubEnv = src.includes("LOCAL_IDENTITY_STUB");
    const hasMirrorCitation = src.includes("mirrors ");
    const requiresBlockedFixme = J3_STUB_BLOCKED_JOURNEY_IDS.has(journey.id);
    const hasBlockedFixme =
      !requiresBlockedFixme || (src.includes("test.fixme") && src.includes("BLOCKED"));

    if (!hasTag || !hasStubEnv || !hasMirrorCitation || !hasBlockedFixme) {
      missingMarkers.push(
        `${journey.id} (${specRel}): tag=${hasTag} stub=${hasStubEnv} mirror=${hasMirrorCitation} blockedFixme=${hasBlockedFixme}`,
      );
    } else {
      coveredIds.push(journey.id);
    }
  }

  return {
    ok: missingSpecFiles.length === 0 && missingMarkers.length === 0 && coveredIds.length === runnable.length,
    runnableCount: runnable.length,
    apiIntegrationCount,
    coveredIds,
    missingSpecFiles,
    missingMarkers,
  };
}

// ===========================================================================
// Re-run Planner (§4 FP-EV Re-run Rule)
// ===========================================================================

export function pathMatchesInputPattern(filePath: string, pattern: string): boolean {
  const normFile = toPosix(filePath).replace(/^\.\//, "");
  const normPattern = toPosix(pattern).replace(/^\.\//, "");

  if (normFile === normPattern) return true;
  if (normPattern.endsWith("/**")) {
    const prefix = normPattern.slice(0, -3);
    return normFile === prefix || normFile.startsWith(`${prefix}/`);
  }
  return false;
}

export interface RerunPlan {
  readonly evidenceCommit: string;
  readonly fixCommit: string;
  readonly changedFiles: readonly string[];
  readonly fullRerunRequired: boolean;
  readonly triggeredByRegistryFiles: readonly string[];
  readonly rowsToRerun: readonly string[];
  readonly updatedRows: readonly EvidenceRow[];
}

export function computeRerunPlan(options: {
  evidenceCommit: string;
  fixCommit: string;
  changedFiles: readonly string[];
  rows: readonly EvidenceRow[];
}): RerunPlan {
  const normalizedChanged = options.changedFiles.map((f) => toPosix(f).replace(/^\.\//, "")).filter(Boolean);
  const triggeredByRegistryFiles = normalizedChanged.filter((f) =>
    SHARED_REGISTRY_FILES.includes(f),
  );
  const fullRerunRequired = triggeredByRegistryFiles.length > 0;

  const rowsToRerun: string[] = [];
  const updatedRows = options.rows.map((row) => {
    const intersects =
      fullRerunRequired ||
      normalizedChanged.some((file) =>
        row.inputPaths.some((pattern) => pathMatchesInputPattern(file, pattern)),
      );
    if (intersects) {
      rowsToRerun.push(row.id);
      return {
        ...row,
        rowCommit: options.fixCommit,
      };
    }
    return row;
  });

  return {
    evidenceCommit: options.evidenceCommit,
    fixCommit: options.fixCommit,
    changedFiles: normalizedChanged,
    fullRerunRequired,
    triggeredByRegistryFiles,
    rowsToRerun,
    updatedRows,
  };
}

// ===========================================================================
// Evidence Index Assembly & Verification
// ===========================================================================

export interface BuildIndexInput {
  readonly evidenceCommit: string;
  readonly mirrorHead: string;
  readonly porcelainAtStart: readonly string[];
  readonly porcelainAtEnd: readonly string[];
  readonly oa1Open: boolean;
  readonly generatedAt?: string;
  readonly requireCleanPorcelain?: boolean;
  /** Map from repo-relative artifact path to raw UTF-8 content or binary bytes. */
  readonly filesByPath: Readonly<Record<string, string | Uint8Array>>;
  /** Optional per-row commit overrides (e.g. after partial re-run at C'). */
  readonly rowCommitById?: Readonly<Record<string, string>>;
  /** Optional list of screenshot paths (repo-relative) to digest into `artifacts`. */
  readonly screenshotPaths?: readonly string[];
  /** Optional list of log paths (repo-relative) to digest into `artifacts`. */
  readonly logPaths?: readonly string[];
  /** Optional explicit overrides for O36 / E1..E12 / M37 rows when custom harnesses emit custom reports. */
  readonly reportOverrides?: Readonly<
    Record<
      string,
      {
        reportPath?: string | null;
        verdict?: EvidenceVerdict;
        reason?: string;
        authEnvironment?: AuthEnvironment;
      }
    >
  >;
}

const REPORT_PATH_FALLBACKS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  "test-results/final/fp-x-composed.json": ["test-results/final/fp-x-composed-e2e.json"],
  "test-results/final/fp-x-failure-injection.json": ["test-results/final/fp-jx-cross-runtime.json"],
  "test-results/final/vitals-w1440.json": ["test-results/final/vitals.json"],
  "test-results/final/stack-l0.json": [".final-stack/state.json"],
});

function resolveReportPath(
  defaultPath: string | null,
  filesByPath: Readonly<Record<string, string | Uint8Array>>,
): string | null {
  if (!defaultPath) return null;
  const norm = toPosix(defaultPath);
  if (filesByPath[norm] !== undefined) return norm;
  for (const alt of REPORT_PATH_FALLBACKS[norm] ?? []) {
    if (filesByPath[alt] !== undefined) return alt;
  }
  return norm;
}

function readArtifact(
  filesByPath: Readonly<Record<string, string | Uint8Array>>,
  relPath: string | null,
  kind: ArtifactKind,
): IndexedArtifact | null {
  if (!relPath) return null;
  const norm = toPosix(relPath);
  const content = filesByPath[norm];
  if (content === undefined) {
    return { path: norm, kind, sha256: null, bytes: null, exists: false };
  }
  const buf = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
  return {
    path: norm,
    kind,
    sha256: sha256Hex(buf),
    bytes: buf.byteLength,
    exists: true,
  };
}

function normalizeO36BudgetLookupId(refId: string): string {
  if (refId.startsWith("design-rule:")) return refId.slice("design-rule:".length);
  return refId.startsWith("#") ? refId.slice(1) : refId;
}

function evaluateVitestOrReportRow(options: {
  id: string;
  category: EvidenceRowCategory;
  refId: string;
  label: string;
  command: string;
  rowCommit: string;
  inputPaths: readonly string[];
  reportPath: string | null;
  targetVerdict: EvidenceVerdict;
  authEnvironment: AuthEnvironment;
  reason: string;
  filesByPath: Readonly<Record<string, string | Uint8Array>>;
  artifactMap: Map<string, IndexedArtifact>;
}): EvidenceRow {
  const { filesByPath, artifactMap } = options;
  const reportPath = resolveReportPath(options.reportPath, filesByPath);

  if (!reportPath) {
    return {
      id: options.id,
      category: options.category,
      refId: options.refId,
      label: options.label,
      command: options.command,
      rowCommit: options.rowCommit,
      inputPaths: options.inputPaths,
      reportPath: null,
      sha256: null,
      authEnvironment: options.authEnvironment,
      verdict: options.targetVerdict,
      reason: options.reason,
    };
  }

  const kind: ArtifactKind = reportPath.endsWith(".json") ? "report-json" : "log";
  const artifact = readArtifact(filesByPath, reportPath, kind)!;
  artifactMap.set(artifact.path, artifact);

  if (!artifact.exists) {
    return {
      id: options.id,
      category: options.category,
      refId: options.refId,
      label: options.label,
      command: options.command,
      rowCommit: options.rowCommit,
      inputPaths: options.inputPaths,
      reportPath: artifact.path,
      sha256: null,
      authEnvironment: options.authEnvironment,
      verdict: "NOT_EXECUTED",
      reason: `Missing report artifact at ${artifact.path} -> NOT_EXECUTED (never PASS).`,
    };
  }

  const rawText =
    typeof filesByPath[artifact.path] === "string"
      ? (filesByPath[artifact.path] as string)
      : Buffer.from(filesByPath[artifact.path] as Uint8Array).toString("utf8");

  // Inspect Vitest JSON or structured Final Phase lane JSON reports
  let skippedCount = 0;
  let failureCount = 0;
  let effectiveVerdict = options.targetVerdict;
  let effectiveReason = options.reason;

  try {
    const parsedJson = JSON.parse(rawText) as Record<string, unknown>;
    if (Array.isArray(parsedJson.testResults)) {
      const counts = parseVitestReportCounts(rawText);
      skippedCount = counts.skipped;
      failureCount = counts.failed;
      if (counts.failed > 0) {
        effectiveVerdict = "BLOCKED";
        effectiveReason = `Report ${artifact.path} has ${counts.failed} failing test(s).`;
      } else if (counts.skipped > 0 || counts.total === 0) {
        effectiveVerdict = "NOT_EXECUTED";
        effectiveReason = `Report ${artifact.path} has ${counts.skipped} skipped test(s) / total=${counts.total} -> NOT_EXECUTED.`;
      }
    } else if (typeof parsedJson.ok === "boolean" && parsedJson.ok === false) {
      failureCount = 1;
      effectiveVerdict = "BLOCKED";
      effectiveReason = `Report ${artifact.path} reported ok=false.`;
    } else if (typeof parsedJson.totalDatabases === "number" && parsedJson.status === "FAIL") {
      // FP-DR report (`dr-drill.json`)
      failureCount = typeof parsedJson.failedDatabases === "number" ? parsedJson.failedDatabases : 1;
      effectiveVerdict = "BLOCKED";
      effectiveReason = `DR drill failed (${failureCount} database(s)) in ${artifact.path}.`;
    } else if (Array.isArray(parsedJson.captures)) {
      // FP-A3 visual report (`visual-*.json`)
      const captures = parsedJson.captures as Array<{ hasHorizontalOverflow?: boolean; routeId?: string }>;
      if (captures.length === 0) {
        effectiveVerdict = "NOT_EXECUTED";
        effectiveReason = `Visual report ${artifact.path} contains 0 route captures.`;
      } else {
        const overflow = captures.filter((c) => c.hasHorizontalOverflow === true);
        if (overflow.length > 0) {
          failureCount = overflow.length;
          effectiveVerdict = "BLOCKED";
          effectiveReason = `Visual report ${artifact.path} detected horizontal overflow on ${overflow.length} route(s).`;
        }
      }
    } else if (Array.isArray(parsedJson.results) && typeof parsedJson.undeterminedContrastTotal === "number") {
      // FP-A3 in-house a11y report (`a11y-*.json`)
      const a11yResults = parsedJson.results as Array<{
        headings?: { ok?: boolean };
        accessibleNames?: { ok?: boolean };
        focus?: { ok?: boolean };
        touchTargets?: { ok?: boolean };
        reducedMotion?: { ok?: boolean };
        contrast?: { ok?: boolean };
        axe?: { status?: string };
      }>;
      if (a11yResults.length === 0) {
        effectiveVerdict = "NOT_EXECUTED";
        effectiveReason = `Accessibility report ${artifact.path} contains 0 audited routes.`;
      } else {
        const failingRoutes = a11yResults.filter(
          (r) =>
            r.headings?.ok === false ||
            r.accessibleNames?.ok === false ||
            r.focus?.ok === false ||
            r.touchTargets?.ok === false ||
            r.reducedMotion?.ok === false ||
            r.contrast?.ok === false ||
            r.axe?.status === "failed",
        );
        if (failingRoutes.length > 0) {
          failureCount = failingRoutes.length;
          effectiveVerdict = "BLOCKED";
          effectiveReason = `Accessibility report ${artifact.path} has ${failingRoutes.length} failing route(s).`;
        } else if (parsedJson.undeterminedContrastTotal > 0) {
          effectiveReason = `${effectiveReason} (UNDETERMINED contrast count=${parsedJson.undeterminedContrastTotal})`;
        }
      }
    } else if (Array.isArray(parsedJson.o36Rows) && options.category === "o36_row") {
      // FP-PERF report (`perf-budget.json`)
      const lookupId = normalizeO36BudgetLookupId(options.refId);
      const o36List = parsedJson.o36Rows as Array<{
        rowId?: string;
        evaluations?: Array<{ status?: string; budgetId?: string }>;
      }>;
      const matched = o36List.find((row) => row.rowId === lookupId);
      if (matched && Array.isArray(matched.evaluations) && matched.evaluations.length > 0) {
        const statuses = matched.evaluations.map((e) => e.status ?? "");
        if (statuses.some((s) => s === "MISS")) {
          effectiveVerdict = "PARTIAL_LOCAL";
          effectiveReason = `${effectiveReason} [local budget MISS -> PARTIAL_LOCAL per D-FP-10]`;
        } else if (statuses.some((s) => s === "INSUFFICIENT_SAMPLE")) {
          effectiveVerdict = "PARTIAL_LOCAL";
          effectiveReason = `${effectiveReason} [INSUFFICIENT_SAMPLE (<200) -> never PASS]`;
        } else if (statuses.every((s) => s === "NOT_EXECUTED")) {
          effectiveVerdict = "NOT_EXECUTED";
          effectiveReason = `§O36 row ${options.refId} marked NOT_EXECUTED in ${artifact.path}.`;
        }
      }
    } else if (Array.isArray(parsedJson.samples) && parsedJson.samples.length === 0) {
      effectiveVerdict = "NOT_EXECUTED";
      effectiveReason = `Vitals report ${artifact.path} has 0 samples.`;
    } else if (parsedJson.journeys && typeof parsedJson.journeys === "object" && options.id === "O36:4-inv") {
      const journeysMap = parsedJson.journeys as Record<string, { outcome?: string }>;
      const assessSubmit = journeysMap["CJ-ASSESS-SUBMIT"];
      if (!assessSubmit) {
        effectiveVerdict = "NOT_EXECUTED";
        effectiveReason = `Missing CJ-ASSESS-SUBMIT probe entry in ${artifact.path}.`;
      } else if (assessSubmit.outcome === "FAIL") {
        failureCount = 1;
        effectiveVerdict = "BLOCKED";
        effectiveReason = `CJ-ASSESS-SUBMIT failed in ${artifact.path}.`;
      }
    }
  } catch {
    // Non-JSON or plain summary file; sha256 verified above
  }

  return {
    id: options.id,
    category: options.category,
    refId: options.refId,
    label: options.label,
    command: options.command,
    rowCommit: options.rowCommit,
    inputPaths: options.inputPaths,
    reportPath: artifact.path,
    sha256: artifact.sha256,
    authEnvironment: options.authEnvironment,
    verdict: effectiveVerdict,
    reason: effectiveReason,
    skippedCount,
    failureCount,
  };
}

export function buildFinalEvidenceIndex(input: BuildIndexInput): FinalEvidenceIndex {
  const requireClean = input.requireCleanPorcelain ?? true;
  if (requireClean) {
    const dirtyStart = porcelainOutsideDocs(input.porcelainAtStart);
    if (dirtyStart.length > 0) {
      throw new FinalCollectEvidenceRefusedError(
        `Refusing evidence collection: working tree dirty outside docs/** at start: ${dirtyStart.join(", ")}`,
      );
    }
    const dirtyEnd = porcelainOutsideDocs(input.porcelainAtEnd);
    if (dirtyEnd.length > 0) {
      throw new FinalCollectEvidenceRefusedError(
        `Refusing evidence collection: working tree dirty outside docs/** at end: ${dirtyEnd.join(", ")}`,
      );
    }
  }

  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const artifactMap = new Map<string, IndexedArtifact>();
  const rows: EvidenceRow[] = [];

  const rowCommitFor = (id: string) => input.rowCommitById?.[id] ?? input.evidenceCommit;

  // Parse Playwright reports (frozen real-auth E3 and FP-J3 stub-mode) if supplied
  const frozenPwPath = "playwright-report/results.json";
  const frozenPwArtifact = readArtifact(input.filesByPath, frozenPwPath, "playwright-json");
  if (frozenPwArtifact) artifactMap.set(frozenPwArtifact.path, frozenPwArtifact);
  const frozenPwMap =
    frozenPwArtifact?.exists && typeof input.filesByPath[frozenPwPath] === "string"
      ? parsePlaywrightJourneyResults(input.filesByPath[frozenPwPath] as string, "REAL_SUPABASE_TEST")
      : {};

  const j3PwPath = "playwright-report/final/results.json";
  const j3PwArtifact = readArtifact(input.filesByPath, j3PwPath, "playwright-json");
  if (j3PwArtifact) artifactMap.set(j3PwArtifact.path, j3PwArtifact);
  const j3PwMap =
    j3PwArtifact?.exists && typeof input.filesByPath[j3PwPath] === "string"
      ? parsePlaywrightJourneyResults(input.filesByPath[j3PwPath] as string, "LOCAL_IDENTITY_STUB")
      : {};

  // Index logs and screenshots
  for (const logPath of input.logPaths ?? []) {
    const art = readArtifact(input.filesByPath, logPath, "log");
    if (art) artifactMap.set(art.path, art);
  }
  for (const screenPath of input.screenshotPaths ?? []) {
    const art = readArtifact(input.filesByPath, screenPath, "screenshot");
    if (art) artifactMap.set(art.path, art);
  }

  // 1. 15 §M37 rows
  for (const layer of M37_CANONICAL_LAYERS) {
    const ov = input.reportOverrides?.[layer.id];
    const reportPath = ov?.reportPath !== undefined ? ov.reportPath : layer.defaultReportPath;
    let targetVerdict = ov?.verdict ?? layer.bestLocalVerdict;
    let authEnv: AuthEnvironment = ov?.authEnvironment ?? "NO_AUTH_REQUIRED";
    let reason = ov?.reason ?? layer.evidenceSource;

    if (layer.rowNumber === 15) {
      const browserRunnables = getRunnableJourneys().filter(
        (j) => j.verificationMode === "e2e_browser",
      );
      if (input.oa1Open) {
        targetVerdict = "BLOCKED";
        authEnv = "LOCAL_IDENTITY_STUB";
        reason = "E3 frozen browser specs BLOCKED pending OA-1 hosted Supabase TEST project; FP-J3 stub results recorded beside it as PARTIAL_LOCAL.";
      } else if (frozenPwArtifact?.exists) {
        const allFrozenPass = browserRunnables.every(
          (j) => frozenPwMap[j.id]?.outcome === "passed",
        );
        targetVerdict = allFrozenPass ? "PASS_LOCAL" : "BLOCKED";
        authEnv = "REAL_SUPABASE_TEST";
        reason = allFrozenPass
          ? `All ${browserRunnables.length} browser-runnable journeys passed against real hosted Supabase TEST project.`
          : "One or more browser-runnable journeys failed or skipped under real hosted Supabase TEST project.";
      } else {
        targetVerdict = "NOT_EXECUTED";
        authEnv = "REAL_SUPABASE_TEST";
      }
    }

    rows.push(
      evaluateVitestOrReportRow({
        id: layer.id,
        category: "m37_layer",
        refId: String(layer.rowNumber),
        label: layer.name,
        command: layer.defaultCommand,
        rowCommit: rowCommitFor(layer.id),
        inputPaths: layer.inputPaths,
        reportPath,
        targetVerdict,
        authEnvironment: authEnv,
        reason,
        filesByPath: input.filesByPath,
        artifactMap,
      }),
    );
  }

  // 2. 24 §M38 Journey rows
  for (const journey of CRITICAL_JOURNEYS) {
    const ov = input.reportOverrides?.[journey.id];
    const rowCommit = rowCommitFor(journey.id);

    if (journey.status === "FUTURE_CONTEXT_REQUIRED") {
      rows.push({
        id: journey.id,
        category: "m38_journey",
        refId: journey.id,
        label: journey.name,
        command: "future_gate",
        rowCommit,
        inputPaths: ["src/test/migration/e2e/journey-registry.ts"],
        reportPath: null,
        sha256: null,
        authEnvironment: "N/A",
        verdict: ov?.verdict ?? "DEFERRED_EXTERNAL",
        reason: ov?.reason ?? journey.blockerReason ?? "FUTURE_CONTEXT_REQUIRED",
      });
      continue;
    }

    // CURRENTLY_RUNNABLE journey
    if (journey.verificationMode === "api_integration") {
      const testEntry = journey.executableTestEntry ?? "src/test/final/journeys/assess.test.ts";
      const apiRec = resolveApiIntegrationJourneyEvidence({
        journeyId: journey.id,
        executableTestEntry: journey.executableTestEntry,
        filesByPath: input.filesByPath,
        oa1Open: input.oa1Open,
        overrideReportPath: ov?.reportPath,
      });

      const resolvedReportPath =
        ov?.reportPath !== undefined ? ov.reportPath : (apiRec?.reportPath ?? null);
      const art = resolvedReportPath
        ? readArtifact(
            input.filesByPath,
            resolvedReportPath,
            apiRec?.reportKind ?? "report-json",
          )
        : null;
      if (art) artifactMap.set(art.path, art);

      const authEnvironment: AuthEnvironment =
        ov?.authEnvironment ??
        apiRec?.authEnvironment ??
        (input.oa1Open ? "LOCAL_IDENTITY_STUB" : "REAL_SUPABASE_TEST");

      let verdict: EvidenceVerdict;
      let reason: string;
      if (!apiRec || !art?.exists) {
        verdict = "NOT_EXECUTED";
        reason = `No api_integration execution record for ${journey.id} (${testEntry} / test-results/final/journeys-j.json) -> NOT_EXECUTED.`;
      } else if (apiRec.outcome === "failed") {
        verdict = "BLOCKED";
        reason = `api_integration probe failed for ${journey.id} in ${apiRec.reportPath} (${apiRec.reasonDetail}).`;
      } else if (apiRec.outcome === "skipped") {
        verdict = "NOT_EXECUTED";
        reason = `api_integration suite skipped ${journey.id} in ${apiRec.reportPath} (${apiRec.reasonDetail}) -> NOT_EXECUTED.`;
      } else if (authEnvironment === "LOCAL_IDENTITY_STUB") {
        // D-FP-1 Rule 3: under LOCAL_IDENTITY_STUB, NEVER counts above PARTIAL_LOCAL
        verdict = "PARTIAL_LOCAL";
        reason = `Executed api_integration probe under LOCAL_IDENTITY_STUB via ${apiRec.reportPath} (${apiRec.reasonDetail}); capped at PARTIAL_LOCAL.`;
      } else {
        verdict = "PASS_LOCAL";
        reason = `Executed api_integration probe under ${authEnvironment} via ${apiRec.reportPath} (${apiRec.reasonDetail}).`;
      }

      rows.push({
        id: journey.id,
        category: "m38_journey",
        refId: journey.id,
        label: journey.name,
        command: `npx vitest run ${testEntry}`,
        rowCommit,
        inputPaths: [testEntry, "services/spring-platform/**", "packages/contracts/**"],
        reportPath: art?.path ?? null,
        sha256: art?.sha256 ?? null,
        authEnvironment,
        verdict: ov?.verdict ?? verdict,
        reason: ov?.reason ?? reason,
        skippedCount: apiRec?.skippedCount ?? 0,
        failureCount: apiRec?.failureCount ?? 0,
      });
      continue;
    }

    if (!input.oa1Open) {
      // Real hosted Supabase TEST project (OA-1 completed)
      const frozenRec = frozenPwMap[journey.id];
      const reportPath = ov?.reportPath !== undefined ? ov.reportPath : frozenPwPath;
      const art = reportPath ? readArtifact(input.filesByPath, reportPath, "playwright-json") : null;
      if (art) artifactMap.set(art.path, art);

      let verdict: EvidenceVerdict;
      let reason: string;
      if (!art?.exists || !frozenRec) {
        verdict = "NOT_EXECUTED";
        reason = `No real-auth Playwright execution record for ${journey.id} in ${reportPath ?? "none"}.`;
      } else if (frozenRec.outcome === "passed") {
        verdict = "PASS_LOCAL";
        reason = `Executed against REAL_SUPABASE_TEST (${journey.executableTestEntry ?? "playwright"}).`;
      } else if (frozenRec.outcome === "skipped") {
        verdict = "NOT_EXECUTED";
        reason = `Frozen spec skipped ${journey.id} under REAL_SUPABASE_TEST.`;
      } else {
        verdict = "BLOCKED";
        reason = `Frozen spec failed ${journey.id} under REAL_SUPABASE_TEST.`;
      }

      rows.push({
        id: journey.id,
        category: "m38_journey",
        refId: journey.id,
        label: journey.name,
        command: `npx playwright test ${journey.executableTestEntry ?? ""}`.trim(),
        rowCommit,
        inputPaths: [
          journey.executableTestEntry ?? "e2e/migration-critical-journeys.spec.ts",
          "src/app/**",
        ],
        reportPath: art?.path ?? null,
        sha256: art?.sha256 ?? null,
        authEnvironment: "REAL_SUPABASE_TEST",
        verdict: ov?.verdict ?? verdict,
        reason: ov?.reason ?? reason,
        skippedCount: frozenRec?.skippedCount ?? 0,
        failureCount: frozenRec?.failureCount ?? 0,
      });
    } else {
      // OA-1 open -> LOCAL_IDENTITY_STUB (FP-J3) at most PARTIAL_LOCAL; GoTrue-dependent journeys BLOCKED
      const j3Spec = FP_J3_SPEC_FILES[journey.id] ?? "e2e/final/journeys/runnable-*.spec.ts";
      const j3Rec = j3PwMap[journey.id];
      const reportPath = ov?.reportPath !== undefined ? ov.reportPath : j3PwPath;
      const art = reportPath ? readArtifact(input.filesByPath, reportPath, "playwright-json") : null;
      if (art) artifactMap.set(art.path, art);

      let verdict: EvidenceVerdict;
      let reason: string;
      if (!art?.exists) {
        verdict = J3_STUB_BLOCKED_JOURNEY_IDS.has(journey.id) ? "BLOCKED" : "NOT_EXECUTED";
        reason = J3_STUB_BLOCKED_JOURNEY_IDS.has(journey.id)
          ? `BLOCKED pending OA-1 (GoTrue/OAuth/OTP/deletion unsupported under LOCAL_IDENTITY_STUB); J3 report missing.`
          : `Missing FP-J3 report ${j3PwPath} -> NOT_EXECUTED.`;
      } else if (!j3Rec) {
        verdict = "NOT_EXECUTED";
        reason = `No FP-J3 record for ${journey.id} in ${j3PwPath}.`;
      } else if (j3Rec.outcome === "failed") {
        verdict = "BLOCKED";
        reason = `FP-J3 stub execution failed for ${journey.id}.`;
      } else if (
        J3_STUB_BLOCKED_JOURNEY_IDS.has(journey.id) ||
        j3Rec.stubDisposition === "BLOCKED" ||
        j3Rec.outcome === "skipped"
      ) {
        verdict = "BLOCKED";
        reason = `BLOCKED under LOCAL_IDENTITY_STUB (D-FP-1 Rule 3: real GoTrue/OAuth/OTP/deletion requires OA-1).`;
      } else {
        // D-FP-1 Rule 3: under LOCAL_IDENTITY_STUB, NEVER counts above PARTIAL_LOCAL
        verdict = "PARTIAL_LOCAL";
        reason = `Executed under LOCAL_IDENTITY_STUB via ${j3Spec}; capped at PARTIAL_LOCAL beside E3=BLOCKED (OA-1).`;
      }

      rows.push({
        id: journey.id,
        category: "m38_journey",
        refId: journey.id,
        label: journey.name,
        command: `npx playwright test -c playwright.final.config.ts --project=journeys ${j3Spec}`,
        rowCommit,
        inputPaths: [j3Spec, "src/app/**", "scripts/final/identity-stub.ts"],
        reportPath: art?.path ?? null,
        sha256: art?.sha256 ?? null,
        authEnvironment: "LOCAL_IDENTITY_STUB",
        verdict: ov?.verdict ?? verdict,
        reason: ov?.reason ?? reason,
        skippedCount: j3Rec?.skippedCount ?? 0,
        failureCount: j3Rec?.failureCount ?? 0,
      });
    }
  }

  // 3. §O36 + design-rule vitals rows
  for (const o36 of O36_CANONICAL_ROWS) {
    const rowId = `O36:${o36.id}`;
    const ov = input.reportOverrides?.[rowId];
    const reportPath = ov?.reportPath !== undefined ? ov.reportPath : o36.defaultReportPath;
    const targetVerdict = ov?.verdict ?? o36.defaultVerdict;
    const reason = ov?.reason ?? o36.reason;

    rows.push(
      evaluateVitestOrReportRow({
        id: rowId,
        category: "o36_row",
        refId: o36.id,
        label: o36.sli,
        command: o36.id.startsWith("design-rule:")
          ? "npx playwright test -c playwright.final.config.ts e2e/final/vitals/vitals.spec.ts"
          : "npx tsx scripts/final/perf-budget.ts",
        rowCommit: rowCommitFor(rowId),
        inputPaths: o36.id.startsWith("design-rule:")
          ? ["e2e/final/vitals/vitals.spec.ts", "src/app/**"]
          : ["scripts/final/perf-budget.ts", "scripts/final/budgets.ts"],
        reportPath,
        targetVerdict,
        authEnvironment: o36.id.startsWith("design-rule:")
          ? (input.oa1Open ? "LOCAL_IDENTITY_STUB" : "REAL_SUPABASE_TEST")
          : "NO_AUTH_REQUIRED",
        reason,
        filesByPath: input.filesByPath,
        artifactMap,
      }),
    );
  }

  // 4. E1..E12 DEV_READY(F) Exit Items
  for (const spec of DEV_READY_EXIT_SPECS) {
    const ov = input.reportOverrides?.[spec.id];
    const reportPath = ov?.reportPath !== undefined ? ov.reportPath : spec.defaultReportPath;
    let targetVerdict: EvidenceVerdict = ov?.verdict ?? "PASS_LOCAL";
    let authEnv: AuthEnvironment = ov?.authEnvironment ?? "NO_AUTH_REQUIRED";
    let reason = ov?.reason ?? spec.label;

    if (spec.id === "E2") {
      const m37Rows = rows.filter((r) => r.category === "m37_layer");
      const anyBlockedOrMissing = m37Rows.some(
        (r) => r.verdict === "NOT_EXECUTED" || (r.verdict === "BLOCKED" && r.refId !== "15"),
      );
      targetVerdict = anyBlockedOrMissing ? "BLOCKED" : "PARTIAL_LOCAL";
      reason = anyBlockedOrMissing
        ? "One or more §M37 layers failed or were NOT_EXECUTED."
        : "All 15 §M37 layers indexed with local verdicts or ledger-listed DEFERRED/BLOCKED reasons.";
      rows.push({
        id: spec.id,
        category: "exit_item",
        refId: spec.id,
        label: spec.label,
        command: spec.defaultCommand,
        rowCommit: rowCommitFor(spec.id),
        inputPaths: spec.inputPaths,
        reportPath: null,
        sha256: null,
        authEnvironment: "NO_AUTH_REQUIRED",
        verdict: ov?.verdict ?? targetVerdict,
        reason: ov?.reason ?? reason,
      });
      continue;
    }

    if (spec.id === "E3") {
      if (input.oa1Open) {
        const j3Runnables = rows.filter(
          (r) =>
            r.category === "m38_journey" &&
            getRunnableJourneys().some((j) => j.id === r.refId),
        );
        const j3AnyMissing = j3Runnables.some((r) => r.verdict === "NOT_EXECUTED");
        const art = readArtifact(input.filesByPath, j3PwPath, "playwright-json");
        if (art) artifactMap.set(art.path, art);
        rows.push({
          id: spec.id,
          category: "exit_item",
          refId: spec.id,
          label: spec.label,
          command: "npx playwright test (frozen specs require OA-1)",
          rowCommit: rowCommitFor(spec.id),
          inputPaths: spec.inputPaths,
          reportPath: art?.path ?? null,
          sha256: art?.sha256 ?? null,
          authEnvironment: "LOCAL_IDENTITY_STUB",
          verdict: "BLOCKED",
          reason: j3AnyMissing
            ? "E3 BLOCKED (OA-1 open: hosted Supabase TEST project absent); FP-J3 also has NOT_EXECUTED items."
            : "E3 BLOCKED (OA-1 open: frozen browser specs require hosted Supabase TEST project). FP-J3 stub-mode copies reported beside it as PARTIAL_LOCAL/BLOCKED.",
        });
        continue;
      } else {
        const frozenRunnables = rows.filter(
          (r) =>
            r.category === "m38_journey" &&
            getRunnableJourneys().some((j) => j.id === r.refId),
        );
        const allPass = frozenRunnables.every((r) => r.verdict === "PASS_LOCAL");
        const anyNotExec = frozenRunnables.some((r) => r.verdict === "NOT_EXECUTED");
        const art = readArtifact(input.filesByPath, frozenPwPath, "playwright-json");
        if (art) artifactMap.set(art.path, art);
        rows.push({
          id: spec.id,
          category: "exit_item",
          refId: spec.id,
          label: spec.label,
          command: spec.defaultCommand,
          rowCommit: rowCommitFor(spec.id),
          inputPaths: spec.inputPaths,
          reportPath: art?.path ?? null,
          sha256: art?.sha256 ?? null,
          authEnvironment: "REAL_SUPABASE_TEST",
          verdict: ov?.verdict ?? (allPass ? "PASS_LOCAL" : anyNotExec ? "NOT_EXECUTED" : "BLOCKED"),
          reason:
            ov?.reason ??
            (allPass
              ? `All ${frozenRunnables.length} CURRENTLY_RUNNABLE journeys passed against REAL_SUPABASE_TEST.`
              : "Not all CURRENTLY_RUNNABLE journeys passed against REAL_SUPABASE_TEST."),
        });
        continue;
      }
    }

    if (spec.id === "E7") {
      const o36Rows = rows.filter((r) => r.category === "o36_row");
      const anyBlocked = o36Rows.some((r) => r.verdict === "BLOCKED");
      targetVerdict = ov?.verdict ?? (anyBlocked ? "BLOCKED" : "PARTIAL_LOCAL");
      reason = ov?.reason ?? "All §O36 rows and web vitals indexed with INDICATIVE_LOCAL measurements or §5.2 dispositions.";
    }

    if (spec.id === "E8" || spec.id === "E9") {
      authEnv = "NO_AUTH_REQUIRED";
    }

    if (spec.id === "E11") {
      // E11 validates the evidence index itself (digest of collect-evidence test report if provided, else self-checked)
      if (!reportPath || !input.filesByPath[reportPath]) {
        rows.push({
          id: spec.id,
          category: "exit_item",
          refId: spec.id,
          label: spec.label,
          command: spec.defaultCommand,
          rowCommit: rowCommitFor(spec.id),
          inputPaths: spec.inputPaths,
          reportPath: reportPath ?? null,
          sha256: null,
          authEnvironment: "NO_AUTH_REQUIRED",
          verdict: reportPath && !input.filesByPath[reportPath] ? "NOT_EXECUTED" : (ov?.verdict ?? "PASS_LOCAL"),
          reason:
            reportPath && !input.filesByPath[reportPath]
              ? `Missing report artifact at ${reportPath} -> NOT_EXECUTED.`
              : (ov?.reason ?? "Evidence index structural and digest verification complete."),
        });
        continue;
      }
    }

    rows.push(
      evaluateVitestOrReportRow({
        id: spec.id,
        category: "exit_item",
        refId: spec.id,
        label: spec.label,
        command: spec.defaultCommand,
        rowCommit: rowCommitFor(spec.id),
        inputPaths: spec.inputPaths,
        reportPath,
        targetVerdict,
        authEnvironment: authEnv,
        reason,
        filesByPath: input.filesByPath,
        artifactMap,
      }),
    );
  }

  // Compute DEV_READY(F) status per §5
  const exitById = Object.fromEntries(
    rows.filter((r) => r.category === "exit_item").map((r) => [r.refId, r]),
  ) as Record<DevReadyExitId, EvidenceRow>;

  const requiredStrictExits: readonly DevReadyExitId[] = [
    "E1",
    "E3",
    "E4",
    "E5",
    "E6",
    "E8",
    "E9",
    "E10",
    "E11",
    "E12",
  ];
  const strictGreen = requiredStrictExits.every((id) => exitById[id]?.verdict === "PASS_LOCAL");
  const e2Ok = exitById.E2?.verdict === "PASS_LOCAL" || exitById.E2?.verdict === "PARTIAL_LOCAL";
  const e7Ok = exitById.E7?.verdict === "PASS_LOCAL" || exitById.E7?.verdict === "PARTIAL_LOCAL";

  let devReadyStatus: MatrixStatus;
  let devReadySummary: string;
  if (!input.oa1Open && strictGreen && e2Ok && e7Ok) {
    devReadyStatus = "PASS_LOCAL";
    devReadySummary = "DEV_READY(F) — PASS (all E1, E3–E6, E8–E12 PASS_LOCAL; E2/E7 within §5 rule).";
  } else if (input.oa1Open || exitById.E3?.verdict === "BLOCKED") {
    devReadyStatus = "PARTIAL_LOCAL";
    devReadySummary =
      "DEV_READY(F) — PARTIAL_LOCAL (E3 BLOCKED: OA-1 hosted Supabase TEST project open; FP-J3 stub results recorded beside E3).";
  } else {
    const failing = DEV_READY_EXIT_IDS.filter(
      (id) =>
        exitById[id]?.verdict === "BLOCKED" ||
        exitById[id]?.verdict === "NOT_EXECUTED",
    ).map((id) => `${id}=${exitById[id]?.verdict}`);
    devReadyStatus = failing.length > 0 ? "BLOCKED" : "PARTIAL_LOCAL";
    devReadySummary = `DEV_READY(F) — ${devReadyStatus} (${failing.join(", ") || "partial exit items"}).`;
  }

  const m37Matrix: MatrixStatusRow[] = rows
    .filter((r) => r.category === "m37_layer")
    .map((r) => ({
      id: r.id,
      label: r.label,
      status: toMatrixStatus(r.verdict),
      evidenceRef: r.reportPath ?? r.command,
      reason: r.reason,
    }));

  const m44Matrix: MatrixStatusRow[] = M44_CANONICAL_ITEMS.map((item) => ({
    id: item.id,
    label: item.label,
    status: item.defaultStatus,
    evidenceRef: "FINAL_PHASE_BRIEF.md §0 / §5",
    reason: item.reason,
  }));

  const artifacts = [...artifactMap.values()].sort((a, b) => a.path.localeCompare(b.path));

  return {
    indexVersion: EVIDENCE_INDEX_VERSION,
    evidenceCommit: input.evidenceCommit,
    mirrorHead: input.mirrorHead,
    generatedAt,
    preRetirementTopology: true,
    oa1Open: input.oa1Open,
    porcelainAtStart: [...input.porcelainAtStart],
    porcelainAtEnd: [...input.porcelainAtEnd],
    devReadyStatus,
    devReadySummary,
    rows,
    artifacts,
    m37Matrix,
    m44Matrix,
  };
}

// ===========================================================================
// Verification (§4 FP-EV Tests & Gate Assertions)
// ===========================================================================

export interface IndexVerificationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export function verifyEvidenceIndex(
  index: FinalEvidenceIndex,
  options: {
    filesByPath: Readonly<Record<string, string | Uint8Array>>;
    changedFilesBetweenRowAndFinalHead?: (rowCommit: string, finalHead: string) => readonly string[];
  },
): IndexVerificationResult {
  const errors: string[] = [];

  // 1. evidenceCommit === mirrorHead
  if (!index.evidenceCommit || index.evidenceCommit !== index.mirrorHead) {
    errors.push(
      `evidenceCommit (${index.evidenceCommit}) does not match mirrorHead (${index.mirrorHead})`,
    );
  }

  // 2. Porcelain clean outside docs/**
  const dirtyStart = porcelainOutsideDocs(index.porcelainAtStart);
  if (dirtyStart.length > 0) {
    errors.push(`porcelainAtStart dirty outside docs/**: ${dirtyStart.join(", ")}`);
  }
  const dirtyEnd = porcelainOutsideDocs(index.porcelainAtEnd);
  if (dirtyEnd.length > 0) {
    errors.push(`porcelainAtEnd dirty outside docs/**: ${dirtyEnd.join(", ")}`);
  }

  // 3. Set equality: 15 M37 layers, 24 M38 journeys, all O36 rows, 12 exit items
  const actualM37 = new Set(
    index.rows.filter((r) => r.category === "m37_layer").map((r) => r.id),
  );
  const expectedM37 = new Set(M37_CANONICAL_LAYERS.map((l) => l.id));
  if (actualM37.size !== expectedM37.size || [...expectedM37].some((id) => !actualM37.has(id))) {
    errors.push(`M37 layer set mismatch: expected ${expectedM37.size}, got ${actualM37.size}`);
  }

  const actualM38 = new Set(
    index.rows.filter((r) => r.category === "m38_journey").map((r) => r.refId),
  );
  const expectedM38 = new Set(CRITICAL_JOURNEYS.map((j) => j.id));
  if (actualM38.size !== expectedM38.size || [...expectedM38].some((id) => !actualM38.has(id))) {
    errors.push(`M38 journey set mismatch: expected ${expectedM38.size}, got ${actualM38.size}`);
  }

  const actualO36 = new Set(
    index.rows.filter((r) => r.category === "o36_row").map((r) => r.refId),
  );
  const expectedO36 = new Set(O36_CANONICAL_ROWS.map((o) => o.id));
  if (actualO36.size !== expectedO36.size || [...expectedO36].some((id) => !actualO36.has(id))) {
    errors.push(`O36 row set mismatch: expected ${expectedO36.size}, got ${actualO36.size}`);
  }

  const actualExits = new Set(
    index.rows.filter((r) => r.category === "exit_item").map((r) => r.refId),
  );
  const expectedExits = new Set(DEV_READY_EXIT_IDS);
  if (actualExits.size !== expectedExits.size || [...expectedExits].some((id) => !actualExits.has(id))) {
    errors.push(`DEV_READY exit item set mismatch: expected ${expectedExits.size}, got ${actualExits.size}`);
  }

  // 4. Every PASS_LOCAL row's report exists with matching sha256 & no skipped/failed counts;
  //    stub-mode journeys never exceed PARTIAL_LOCAL; E3 BLOCKED -> devReadyStatus !== PASS_LOCAL
  for (const row of index.rows) {
    if (row.authEnvironment === "LOCAL_IDENTITY_STUB" && row.verdict === "PASS_LOCAL") {
      errors.push(`D-FP-1 Rule 3 violation: row ${row.id} has authEnvironment=LOCAL_IDENTITY_STUB with verdict=PASS_LOCAL`);
    }

    if (row.verdict === "PASS_LOCAL" && row.reportPath) {
      const content = options.filesByPath[toPosix(row.reportPath)];
      if (content === undefined) {
        errors.push(`PASS_LOCAL row ${row.id} references missing report ${row.reportPath}`);
      } else {
        const buf = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
        const actualSha = sha256Hex(buf);
        if (row.sha256 !== actualSha) {
          errors.push(
            `PASS_LOCAL row ${row.id} sha256 mismatch for ${row.reportPath}: expected ${actualSha}, got ${row.sha256}`,
          );
        }
      }
      if ((row.skippedCount ?? 0) > 0 || (row.failureCount ?? 0) > 0) {
        errors.push(
          `PASS_LOCAL row ${row.id} cannot have skipped (${row.skippedCount}) or failure (${row.failureCount}) counts`,
        );
      }
    }

    if (row.reportPath && row.verdict !== "NOT_EXECUTED" && row.verdict !== "BLOCKED") {
      const content = options.filesByPath[toPosix(row.reportPath)];
      if (content === undefined) {
        errors.push(`Row ${row.id} (${row.verdict}) references missing report ${row.reportPath}`);
      }
    }

    // 5. Stale commit check: git diff --name-only <rowCommit> <finalHead> intersects none of row.inputPaths
    if (options.changedFilesBetweenRowAndFinalHead) {
      const changed = options.changedFilesBetweenRowAndFinalHead(row.rowCommit, index.mirrorHead);
      const staleHits = changed.filter((file) =>
        row.inputPaths.some((pattern) => pathMatchesInputPattern(file, pattern)),
      );
      if (staleHits.length > 0) {
        errors.push(
          `Row ${row.id} is stale (rowCommit=${row.rowCommit} vs mirrorHead=${index.mirrorHead}): touched input paths ${staleHits.join(", ")}`,
        );
      }
    }
  }

  // 6. Verify all indexed artifacts have matching sha256 when present
  for (const art of index.artifacts) {
    if (art.exists) {
      const content = options.filesByPath[toPosix(art.path)];
      if (content === undefined) {
        errors.push(`Artifact ${art.path} marked exists=true but missing from filesByPath`);
      } else {
        const buf = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
        const actualSha = sha256Hex(buf);
        if (art.sha256 !== actualSha) {
          errors.push(`Artifact ${art.path} sha256 mismatch: expected ${actualSha}, got ${art.sha256}`);
        }
      }
    }
  }

  // 7. E3 / OA-1 invariant
  const e3Row = index.rows.find((r) => r.category === "exit_item" && r.refId === "E3");
  if (index.oa1Open && e3Row?.verdict !== "BLOCKED") {
    errors.push(`OA-1 is open so E3 must be BLOCKED, got ${e3Row?.verdict}`);
  }
  if ((index.oa1Open || e3Row?.verdict === "BLOCKED") && index.devReadyStatus === "PASS_LOCAL") {
    errors.push("DEV_READY(F) cannot be PASS_LOCAL while OA-1 is open or E3 is BLOCKED");
  }

  return { ok: errors.length === 0, errors };
}

// ===========================================================================
// Markdown Renderer (`docs/architecture/FINAL_PHASE_EVIDENCE_INDEX.md`)
// ===========================================================================

export function renderEvidenceIndexMarkdown(index: FinalEvidenceIndex): string {
  const lines: string[] = [
    "# Final Phase Evidence Index",
    "",
    `> Pre-retirement topology: **${String(index.preRetirementTopology)}** (all 17 contexts remain \`LEGACY_AUTHORITY\`; §M27).`,
    "",
    "| Field | Value |",
    "|---|---|",
    `| \`indexVersion\` | \`${index.indexVersion}\` |`,
    `| \`evidenceCommit\` | \`${index.evidenceCommit}\` |`,
    `| \`mirrorHead\` | \`${index.mirrorHead}\` |`,
    `| \`generatedAt\` | \`${index.generatedAt}\` |`,
    `| \`oa1Open\` | \`${String(index.oa1Open)}\` |`,
    `| \`devReadyStatus\` | **\`${index.devReadyStatus}\`** |`,
    `| \`devReadySummary\` | ${index.devReadySummary} |`,
    `| \`porcelainOutsideDocs\` | \`start=${porcelainOutsideDocs(index.porcelainAtStart).length}, end=${porcelainOutsideDocs(index.porcelainAtEnd).length}\` |`,
    "",
    "## DEV_READY(F) Exit Matrix (E1–E12)",
    "",
    "| Exit | Requirement | Auth Environment | Row Commit | Verdict | Report SHA-256 | Reason |",
    "|---|---|---|---|---|---|---|",
  ];

  for (const row of index.rows.filter((r) => r.category === "exit_item")) {
    lines.push(
      `| \`${row.refId}\` | ${row.label} | \`${row.authEnvironment}\` | \`${row.rowCommit.slice(0, 10)}\` | \`${row.verdict}\` | \`${row.sha256 ? row.sha256.slice(0, 12) : "—"}\` | ${row.reason} |`,
    );
  }

  lines.push(
    "",
    "## §M37 15-Layer Status Matrix",
    "",
    "| Row | Layer | Matrix Status | Evidence Ref | Reason |",
    "|---|---|---|---|---|",
  );
  for (const row of index.m37Matrix) {
    lines.push(
      `| \`${row.id}\` | ${row.label} | \`${row.status}\` | \`${row.evidenceRef}\` | ${row.reason} |`,
    );
  }

  lines.push(
    "",
    "## §M38 24-Journey Matrix",
    "",
    "| Journey ID | Name | Auth Environment | Verdict | Report | SHA-256 | Reason |",
    "|---|---|---|---|---|---|---|",
  );
  for (const row of index.rows.filter((r) => r.category === "m38_journey")) {
    lines.push(
      `| \`${row.refId}\` | ${row.label} | \`${row.authEnvironment}\` | \`${row.verdict}\` | \`${row.reportPath ?? "—"}\` | \`${row.sha256 ? row.sha256.slice(0, 12) : "—"}\` | ${row.reason} |`,
    );
  }

  lines.push(
    "",
    "## §O36 & Web Vitals Matrix",
    "",
    "| §O36 ID | SLI | Verdict | Report | SHA-256 | Reason |",
    "|---|---|---|---|---|---|",
  );
  for (const row of index.rows.filter((r) => r.category === "o36_row")) {
    lines.push(
      `| \`${row.refId}\` | ${row.label} | \`${row.verdict}\` | \`${row.reportPath ?? "—"}\` | \`${row.sha256 ? row.sha256.slice(0, 12) : "—"}\` | ${row.reason} |`,
    );
  }

  lines.push(
    "",
    "## §M44 Completion Status Matrix",
    "",
    "| ID | Item | Status | Reason |",
    "|---|---|---|---|",
  );
  for (const row of index.m44Matrix) {
    lines.push(`| \`${row.id}\` | ${row.label} | \`${row.status}\` | ${row.reason} |`);
  }

  lines.push(
    "",
    "## Indexed Artifacts (Reports, Logs, Screenshots)",
    "",
    "| Path | Kind | Exists | Bytes | SHA-256 |",
    "|---|---|---|---|---|",
  );
  for (const art of index.artifacts) {
    lines.push(
      `| \`${art.path}\` | \`${art.kind}\` | \`${String(art.exists)}\` | ${art.bytes ?? "—"} | \`${art.sha256 ?? "—"}\` |`,
    );
  }

  return `${lines.join("\n")}\n`;
}

// ===========================================================================
// Disk / Git Discovery & CLI Entrypoint
// ===========================================================================

function runGit(repoRoot: string, args: readonly string[]): string {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trimEnd();
}

function collectDiskFiles(
  repoRoot: string,
  relDirs: readonly string[],
  knownFiles: readonly string[],
): Record<string, Buffer> {
  const result: Record<string, Buffer> = {};
  const addIfExists = (relPath: string) => {
    const norm = toPosix(relPath);
    const abs = path.join(repoRoot, norm);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      result[norm] = fs.readFileSync(abs);
    }
  };

  for (const rel of knownFiles) addIfExists(rel);

  for (const dirRel of relDirs) {
    const absDir = path.join(repoRoot, dirRel);
    if (!fs.existsSync(absDir)) continue;
    const walk = (cur: string) => {
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        const full = path.join(cur, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile()) {
          const rel = toPosix(path.relative(repoRoot, full));
          result[rel] = fs.readFileSync(full);
        }
      }
    };
    walk(absDir);
  }
  return result;
}

export function collectEvidenceFromDisk(options?: {
  repoRoot?: string;
  oa1Open?: boolean;
  requireCleanPorcelain?: boolean;
}): {
  index: FinalEvidenceIndex;
  verification: IndexVerificationResult;
} {
  const repoRoot = options?.repoRoot ?? REPO_ROOT;
  const oa1Open = options?.oa1Open ?? process.env.KPSS_OA1_REAL_AUTH !== "1";

  const head = runGit(repoRoot, ["rev-parse", "HEAD"]);
  const porcelainStart = runGit(repoRoot, ["status", "--porcelain=v1"])
    .split(/\r?\n/)
    .filter((l) => l.length > 0);

  const knownReportPaths = [
    ...M37_CANONICAL_LAYERS.map((l) => l.defaultReportPath).filter((p): p is string => Boolean(p)),
    ...O36_CANONICAL_ROWS.map((o) => o.defaultReportPath).filter((p): p is string => Boolean(p)),
    ...DEV_READY_EXIT_SPECS.map((e) => e.defaultReportPath).filter((p): p is string => Boolean(p)),
    "test-results/final/vitals.json",
    "test-results/final/fp-x-composed-e2e.json",
    "test-results/final/fp-jx-cross-runtime.json",
    "test-results/final/fp-j3-stub-journeys.json",
    "test-results/final/journeys-j.json",
    ".final-stack/state.json",
    "playwright-report/results.json",
    "playwright-report/final/results.json",
  ];

  const rawBuffers = collectDiskFiles(
    repoRoot,
    ["test-results/final", "playwright-report/final/screens", ".final-stack/logs"],
    knownReportPaths,
  );

  const filesByPath: Record<string, string | Uint8Array> = {};
  const screenshotPaths: string[] = [];
  const logPaths: string[] = [];

  for (const [rel, buf] of Object.entries(rawBuffers)) {
    if (rel.endsWith(".png")) {
      filesByPath[rel] = buf;
      screenshotPaths.push(rel);
    } else {
      filesByPath[rel] = buf.toString("utf8");
      if (rel.endsWith(".log")) logPaths.push(rel);
    }
  }

  const porcelainEnd = runGit(repoRoot, ["status", "--porcelain=v1"])
    .split(/\r?\n/)
    .filter((l) => l.length > 0);

  const index = buildFinalEvidenceIndex({
    evidenceCommit: head,
    mirrorHead: head,
    porcelainAtStart: porcelainStart,
    porcelainAtEnd: porcelainEnd,
    oa1Open,
    requireCleanPorcelain: options?.requireCleanPorcelain ?? true,
    filesByPath,
    screenshotPaths,
    logPaths,
  });

  const verification = verifyEvidenceIndex(index, {
    filesByPath,
    changedFilesBetweenRowAndFinalHead: (rowCommit, finalHead) => {
      if (rowCommit === finalHead) return [];
      const diffOut = runGit(repoRoot, ["diff", "--name-only", rowCommit, finalHead]);
      return diffOut.split(/\r?\n/).filter((l) => l.trim().length > 0);
    },
  });

  return { index, verification };
}

function runCli(argv: readonly string[]): number {
  const args = new Set(argv);
  if (args.has("--plan")) {
    const plan = {
      m37Layers: M37_CANONICAL_LAYERS.length,
      m38Journeys: CRITICAL_JOURNEYS.length,
      o36Rows: O36_CANONICAL_ROWS.length,
      exitItems: DEV_READY_EXIT_SPECS.length,
      m44Items: M44_CANONICAL_ITEMS.length,
      j3Specs: Object.keys(FP_J3_SPEC_FILES).length,
      j3Coverage: verifyJ3SpecCoverage(REPO_ROOT),
    };
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return plan.j3Coverage.ok ? EXIT_OK : EXIT_FAILED;
  }

  const allowDirty = args.has("--allow-dirty");
  const jsonOnly = args.has("--json");
  const writeOutputs = args.has("--write");

  try {
    const { index, verification } = collectEvidenceFromDisk({
      requireCleanPorcelain: !allowDirty,
    });

    if (writeOutputs) {
      const jsonOut = path.join(REPO_ROOT, DEFAULT_INDEX_JSON_REL);
      const mdOut = path.join(REPO_ROOT, DEFAULT_INDEX_MD_REL);
      fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
      fs.mkdirSync(path.dirname(mdOut), { recursive: true });
      fs.writeFileSync(jsonOut, `${JSON.stringify(index, null, 2)}\n`, "utf8");
      fs.writeFileSync(mdOut, renderEvidenceIndexMarkdown(index), "utf8");
    }

    if (jsonOnly) {
      process.stdout.write(`${JSON.stringify({ index, verification }, null, 2)}\n`);
    } else {
      process.stdout.write(
        `[collect-evidence] commit=${index.evidenceCommit} status=${index.devReadyStatus} ` +
          `rows=${index.rows.length} artifacts=${index.artifacts.length} verified=${verification.ok}\n`,
      );
      if (!verification.ok) {
        for (const err of verification.errors) {
          process.stderr.write(`  - ${err}\n`);
        }
      }
    }

    return verification.ok ? EXIT_OK : EXIT_FAILED;
  } catch (err) {
    if (err instanceof FinalCollectEvidenceRefusedError) {
      process.stderr.write(`[collect-evidence] REFUSED: ${err.message}\n`);
      return EXIT_REFUSED;
    }
    process.stderr.write(
      `[collect-evidence] ERROR: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return EXIT_FAILED;
  }
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  process.exitCode = runCli(process.argv.slice(2));
}
