/**
 * @fileoverview Pre-cutover / CI critical-journey harness (§M10 / §M38).
 *
 * W0-X3 HIGH-1 — this module keeps MANIFEST validation and EXECUTION evaluation
 * strictly apart. It cannot fabricate a PASS:
 *
 *   - {@link validateJourneyManifest} proves the registry SHAPE (24 gates,
 *     runnable + future matching PINNED_JOURNEY_STATUS_COUNTS, every runnable
 *     maps to an execution definition, every future has a blocker). It never
 *     emits a per-journey PASS.
 *
 *   - {@link evaluateCriticalJourneyExecution} consumes real
 *     {@link JourneyExecutionEvidence} (from {@link parsePlaywrightJsonReport}).
 *     A CURRENTLY_RUNNABLE journey is `PASS` only when the evidence says it
 *     actually executed and passed; with no evidence it is `NOT_EXECUTED`.
 *     `LOCAL_IDENTITY_STUB` results never map above `PARTIAL_LOCAL`.
 *     `FUTURE_CONTEXT_REQUIRED` journeys are always `GATE_PENDING`.
 */

import {
  CRITICAL_JOURNEYS,
  CANONICAL_M38_JOURNEY_NAMES,
  getFutureContextJourneys,
  getRunnableJourneys,
  PINNED_JOURNEY_STATUS_COUNTS,
} from "./journey-registry";
import type {
  CriticalJourneyDescriptor,
  CriticalJourneyRunSummary,
  JourneyAuthEnvironment,
  JourneyExecutionEvidence,
  JourneyExecutionRecord,
  JourneyExecutionResult,
  JourneyManifestValidation,
  MigrationWave,
} from "./types";

// ===========================================================================
// A. MANIFEST VALIDATION — structural only, no execution verdicts
// ===========================================================================

/**
 * Validates the REGISTRY structure. Proves the 24-gate manifest is well-formed
 * and that every runnable gate maps to an execution definition — but proves
 * nothing about whether any journey passed. Use this for the fast headless CI
 * "manifest gate"; use {@link evaluateCriticalJourneyExecution} with real
 * evidence for the pre-cutover pass/fail signal.
 */
export function validateJourneyManifest(): JourneyManifestValidation {
  const issues: string[] = [];

  const runnable = getRunnableJourneys();
  const future = getFutureContextJourneys();

  if (CRITICAL_JOURNEYS.length !== PINNED_JOURNEY_STATUS_COUNTS.total) {
    issues.push(
      `registry has ${CRITICAL_JOURNEYS.length} journeys, expected exactly ${PINNED_JOURNEY_STATUS_COUNTS.total}`,
    );
  }
  if (runnable.length !== PINNED_JOURNEY_STATUS_COUNTS.runnable) {
    issues.push(
      `registry has ${runnable.length} CURRENTLY_RUNNABLE journeys, expected ${PINNED_JOURNEY_STATUS_COUNTS.runnable}`,
    );
  }
  if (future.length !== PINNED_JOURNEY_STATUS_COUNTS.future) {
    issues.push(
      `registry has ${future.length} FUTURE_CONTEXT_REQUIRED journeys, expected ${PINNED_JOURNEY_STATUS_COUNTS.future}`,
    );
  }

  // Duplicate ids
  const idCounts = new Map<string, number>();
  for (const j of CRITICAL_JOURNEYS) idCounts.set(j.id, (idCounts.get(j.id) ?? 0) + 1);
  const duplicateIds = [...idCounts.entries()].filter(([, n]) => n > 1).map(([id]) => id);
  if (duplicateIds.length > 0) issues.push(`duplicate journey ids: ${duplicateIds.join(", ")}`);

  // Canonical M38 name coverage — each canonical name represented exactly once
  const registryNames = CRITICAL_JOURNEYS.map((j) => j.canonicalM38Name);
  const canonicalNameCoverageGaps: string[] = [];
  for (const canonical of CANONICAL_M38_JOURNEY_NAMES) {
    const n = registryNames.filter((name) => name === canonical).length;
    if (n !== 1) canonicalNameCoverageGaps.push(`${canonical} (x${n})`);
  }
  if (canonicalNameCoverageGaps.length > 0) {
    issues.push(`canonical M38 name coverage gaps: ${canonicalNameCoverageGaps.join(", ")}`);
  }

  // Every runnable gate must map to a real execution definition
  const runnableMissingEntry = runnable.filter((j) => !j.executableTestEntry).map((j) => j.id);
  const runnableMissingRoute = runnable.filter((j) => !j.routePath).map((j) => j.id);
  if (runnableMissingEntry.length > 0) {
    issues.push(`runnable journeys with no executableTestEntry: ${runnableMissingEntry.join(", ")}`);
  }
  if (runnableMissingRoute.length > 0) {
    issues.push(`runnable journeys with no routePath: ${runnableMissingRoute.join(", ")}`);
  }
  const runnableBadMode = runnable
    .filter((j) => j.verificationMode !== "e2e_browser" && j.verificationMode !== "api_integration")
    .map((j) => j.id);
  if (runnableBadMode.length > 0) {
    issues.push(
      `runnable journeys must use e2e_browser or api_integration verificationMode: ${runnableBadMode.join(", ")}`,
    );
  }

  // Every future gate must carry a substantive blocker reason
  const futureMissingBlocker = future
    .filter((j) => !j.blockerReason || j.blockerReason.length <= 20)
    .map((j) => j.id);
  if (futureMissingBlocker.length > 0) {
    issues.push(`future journeys without a substantive blockerReason: ${futureMissingBlocker.join(", ")}`);
  }
  // A future gate must never carry an executable entry (that would imply it can run)
  const futureWithEntry = future.filter((j) => j.executableTestEntry || j.routePath).map((j) => j.id);
  if (futureWithEntry.length > 0) {
    issues.push(`future journeys must not name an executable entry / route: ${futureWithEntry.join(", ")}`);
  }
  const futureBadMode = future
    .filter((j) => j.verificationMode !== "future_gate")
    .map((j) => j.id);
  if (futureBadMode.length > 0) {
    issues.push(`future journeys must use future_gate verificationMode: ${futureBadMode.join(", ")}`);
  }

  return {
    totalJourneys: CRITICAL_JOURNEYS.length,
    runnableJourneys: runnable.length,
    futureContextJourneys: future.length,
    canonicalNameCount: CANONICAL_M38_JOURNEY_NAMES.length,
    everyRunnableHasExecutableEntry: runnableMissingEntry.length === 0,
    everyRunnableHasRoutePath: runnableMissingRoute.length === 0,
    everyFutureHasBlockerReason: futureMissingBlocker.length === 0,
    duplicateIds,
    canonicalNameCoverageGaps,
    issues,
    valid: issues.length === 0,
  };
}

// ===========================================================================
// B. EXECUTION EVALUATION — real evidence -> per-journey verdicts
// ===========================================================================

export interface EvaluateOptions {
  /** Fixed timestamp for deterministic tests. */
  readonly now?: () => string;
}

/**
 * Evaluates the critical-journey set against REAL execution evidence.
 *
 *   - FUTURE_CONTEXT_REQUIRED            -> GATE_PENDING (always; evidence ignored)
 *   - CURRENTLY_RUNNABLE + evidence pass -> PASS (or PARTIAL_LOCAL under LOCAL_IDENTITY_STUB)
 *   - CURRENTLY_RUNNABLE + evidence fail -> FAIL
 *   - CURRENTLY_RUNNABLE + evidence skip -> NOT_EXECUTED (api_integration) / SKIPPED_CREDENTIALS_ABSENT (e2e_browser)
 *   - CURRENTLY_RUNNABLE + NO evidence   -> NOT_EXECUTED   (NEVER PASS)
 *
 * `evidence` is a map keyed by canonical gate id (`CJ-*`). Pass `null` (or an
 * empty map) to model "the manifest gate ran but no browser execution happened":
 * the result then has 0 PASS and all runnable journeys marked NOT_EXECUTED.
 */
export function evaluateCriticalJourneyExecution(
  evidence: JourneyExecutionEvidence | null | undefined,
  options: EvaluateOptions = {},
): CriticalJourneyRunSummary {
  const startedAt = Date.now();
  const now = options.now ?? (() => new Date().toISOString());
  const ev = evidence ?? {};
  const evidenceProvided = evidence != null && Object.keys(ev).length > 0;

  const results: JourneyExecutionResult[] = [];

  for (const journey of getRunnableJourneys()) {
    const record: JourneyExecutionRecord | undefined = ev[journey.id];
    const defaultAuthEnv: JourneyAuthEnvironment =
      journey.verificationMode === "api_integration" ? "NO_AUTH_REQUIRED" : "REAL_SUPABASE_TEST";
    const authEnvironment: JourneyAuthEnvironment = record
      ? (record.authEnvironment ?? defaultAuthEnv)
      : "N/A";

    let status: JourneyExecutionResult["status"];
    let error: string | undefined;
    let executed = Boolean(record);

    if (!record) {
      status = "NOT_EXECUTED";
      executed = false;
      error = `No execution evidence for runnable journey ${journey.id} — not marked PASS.`;
    } else if (record.outcome === "passed") {
      if (authEnvironment === "LOCAL_IDENTITY_STUB") {
        status = "PARTIAL_LOCAL";
        error = `Executed ${journey.id} under LOCAL_IDENTITY_STUB — capped at PARTIAL_LOCAL (never PASS).`;
      } else {
        status = "PASS";
      }
    } else if (record.outcome === "skipped") {
      if (journey.verificationMode === "api_integration") {
        status = "NOT_EXECUTED";
        executed = false;
        error = `Vitest skipped api_integration suite for ${journey.id} (${record.sourceTitle ?? "no title"}) — mapped to NOT_EXECUTED, never PASS.`;
      } else {
        status = "SKIPPED_CREDENTIALS_ABSENT";
        error = `Executor skipped ${journey.id} (${record.sourceTitle ?? "no title"}).`;
      }
    } else {
      status = "FAIL";
      error = `Executor reported ${journey.id} as ${record.outcome}.`;
    }

    results.push({
      journeyId: journey.id,
      canonicalM38Name: journey.canonicalM38Name,
      name: journey.name,
      status,
      verificationMode: journey.verificationMode,
      authEnvironment,
      durationMs: record?.durationMs ?? 0,
      evaluatedAt: now(),
      executed,
      error,
      sourceTitle: record?.sourceTitle,
    });
  }

  // FUTURE_CONTEXT_REQUIRED: always GATE_PENDING. Evidence is deliberately not
  // consulted — a future capability cannot be "executed" and must never PASS.
  for (const journey of getFutureContextJourneys()) {
    results.push({
      journeyId: journey.id,
      canonicalM38Name: journey.canonicalM38Name,
      name: journey.name,
      status: "GATE_PENDING",
      verificationMode: journey.verificationMode,
      authEnvironment: "N/A",
      durationMs: 0,
      evaluatedAt: now(),
      executed: false,
      blockerReason: journey.blockerReason,
    });
  }

  const count = (s: JourneyExecutionResult["status"]) =>
    results.filter((r) => r.status === s).length;

  const passed = count("PASS");
  const runnableTotal = getRunnableJourneys().length;
  const futureTotal = getFutureContextJourneys().length;

  return {
    totalJourneys: CRITICAL_JOURNEYS.length,
    runnableJourneys: runnableTotal,
    futureContextJourneys: futureTotal,
    executionEvidenceProvided: evidenceProvided,
    passed,
    partialLocal: count("PARTIAL_LOCAL"),
    failed: count("FAIL"),
    notExecuted: count("NOT_EXECUTED"),
    gatesPending: count("GATE_PENDING"),
    skippedCredentialsAbsent: count("SKIPPED_CREDENTIALS_ABSENT"),
    allRunnableJourneysProven:
      passed === runnableTotal && count("GATE_PENDING") === futureTotal,
    durationMs: Date.now() - startedAt,
    evaluatedAt: now(),
    results,
  };
}

// ===========================================================================
// Playwright JSON report -> execution evidence
// ===========================================================================

const GATE_ID_IN_TITLE = /\b(CJ-[A-Z]+-[A-Z0-9-]+)\b/;

interface PwAnnotation {
  type?: string;
  description?: string;
}
interface PwTestResult {
  status?: string; // "passed" | "failed" | "timedOut" | "skipped" | "interrupted"
  duration?: number;
}
interface PwTest {
  results?: PwTestResult[];
  status?: string; // outcome: "expected" | "unexpected" | "flaky" | "skipped"
  annotations?: PwAnnotation[];
}
interface PwSpec {
  title?: string;
  ok?: boolean;
  tests?: PwTest[];
}
interface PwSuite {
  title?: string;
  suites?: PwSuite[];
  specs?: PwSpec[];
}
interface PwJsonReport {
  suites?: PwSuite[];
}

export interface ParsePlaywrightOptions {
  readonly defaultAuthEnvironment?: JourneyAuthEnvironment;
}

function collectSpecs(suite: PwSuite, out: PwSpec[]): void {
  for (const spec of suite.specs ?? []) out.push(spec);
  for (const child of suite.suites ?? []) collectSpecs(child, out);
}

function specOutcome(spec: PwSpec): "passed" | "failed" | "skipped" {
  const tests = spec.tests ?? [];
  const testStatuses = tests.map((t) => t.status ?? "");

  // Playwright's own per-test verdict is the authority when present.
  if (testStatuses.includes("unexpected") || spec.ok === false) return "failed";
  if (testStatuses.length > 0 && testStatuses.every((s) => s === "skipped")) return "skipped";
  // "flaky" = failed then passed on retry — Playwright counts it green.
  if (testStatuses.some((s) => s === "expected" || s === "flaky") || spec.ok === true) {
    return "passed";
  }

  // Fallback: infer from raw result statuses when test-level status is absent.
  const resultStatuses = tests.flatMap((t) => (t.results ?? []).map((r) => r.status ?? ""));
  if (resultStatuses.some((s) => s === "failed" || s === "timedOut" || s === "interrupted")) {
    return "failed";
  }
  if (resultStatuses.length > 0 && resultStatuses.every((s) => s === "skipped")) return "skipped";
  if (resultStatuses.some((s) => s === "passed")) return "passed";
  return "skipped";
}

function specAuthEnvironment(
  spec: PwSpec,
  fallback?: JourneyAuthEnvironment,
): JourneyAuthEnvironment | undefined {
  const annotations = (spec.tests ?? []).flatMap((t) => t.annotations ?? []);
  const authAnn = annotations.find((a) => a.type === "authEnvironment")?.description;
  if (
    authAnn === "REAL_SUPABASE_TEST" ||
    authAnn === "LOCAL_IDENTITY_STUB" ||
    authAnn === "NO_AUTH_REQUIRED"
  ) {
    return authAnn;
  }
  return fallback;
}

function specDurationMs(spec: PwSpec): number | undefined {
  const durations = (spec.tests ?? [])
    .flatMap((t) => t.results ?? [])
    .map((r) => r.duration)
    .filter((d): d is number => typeof d === "number");
  return durations.length > 0 ? durations.reduce((sum, d) => sum + d, 0) : undefined;
}

/**
 * Parses the output of `playwright test --reporter=json` into
 * {@link JourneyExecutionEvidence}, keyed by the canonical gate id embedded in
 * each spec title (e.g. `"[CJ-AUTH-LOGIN] real credential login ..."`).
 *
 * Specs whose title carries no `CJ-*` token are ignored (they are not journey
 * gates). If several specs map to the same gate, the WORST outcome wins
 * (failed > skipped > passed) — a gate is only PASS when every spec proving it
 * passed.
 */
export function parsePlaywrightJsonReport(
  report: unknown,
  options: ParsePlaywrightOptions = {},
): JourneyExecutionEvidence {
  const parsed = report as PwJsonReport | null;
  const specs: PwSpec[] = [];
  for (const suite of parsed?.suites ?? []) collectSpecs(suite, specs);

  const rank = { passed: 0, skipped: 1, failed: 2 } as const;
  const evidence: Record<string, JourneyExecutionRecord> = {};

  for (const spec of specs) {
    const title = spec.title ?? "";
    const match = GATE_ID_IN_TITLE.exec(title);
    if (!match) continue;
    const gateId = match[1];
    const outcome = specOutcome(spec);
    const authEnv = specAuthEnvironment(spec, options.defaultAuthEnvironment);
    const durationMs = specDurationMs(spec);

    const existing = evidence[gateId];
    const mergedAuthEnv =
      existing?.authEnvironment === "LOCAL_IDENTITY_STUB" || authEnv === "LOCAL_IDENTITY_STUB"
        ? "LOCAL_IDENTITY_STUB"
        : (authEnv ?? existing?.authEnvironment);

    if (!existing || rank[outcome] > rank[existing.outcome]) {
      evidence[gateId] = {
        gateId,
        outcome,
        sourceTitle: title,
        verificationMode: "e2e_browser",
        ...(mergedAuthEnv ? { authEnvironment: mergedAuthEnv } : {}),
        ...(durationMs !== undefined ? { durationMs } : {}),
      };
    } else if (mergedAuthEnv && existing.authEnvironment !== mergedAuthEnv) {
      evidence[gateId] = { ...existing, authEnvironment: mergedAuthEnv };
    }
  }

  return evidence;
}

// ===========================================================================
// Vitest JSON report -> api_integration execution evidence (FP-JR)
// ===========================================================================

interface VitestAssertionResult {
  title?: string;
  fullName?: string;
  status?: string;
  duration?: number;
}
interface VitestSuiteResult {
  name?: string;
  status?: string;
  assertionResults?: VitestAssertionResult[];
}
interface VitestJsonReport {
  success?: boolean;
  authEnvironment?: JourneyAuthEnvironment;
  testResults?: VitestSuiteResult[];
}

export interface ParseVitestOptions {
  readonly authEnvironment?: JourneyAuthEnvironment;
}

const VITEST_SKIPPED_STATUSES = new Set(["skipped", "pending", "todo", "disabled"]);

function normalizePosixPath(p: string): string {
  return p.replace(/\\/g, "/");
}

function classifyVitestAssertionStatus(status: string | undefined): "passed" | "skipped" | "failed" {
  if (status === "passed") return "passed";
  if (status && VITEST_SKIPPED_STATUSES.has(status)) return "skipped";
  return "failed";
}

function resolveVitestAuthEnv(
  report: VitestJsonReport,
  suiteName: string,
  options: ParseVitestOptions,
): JourneyAuthEnvironment {
  if (options.authEnvironment) return options.authEnvironment;
  if (report.authEnvironment) return report.authEnvironment;
  const norm = normalizePosixPath(suiteName);
  if (norm.includes("src/test/final/")) return "LOCAL_IDENTITY_STUB";
  return "NO_AUTH_REQUIRED";
}

/**
 * Parses the output of `vitest run --reporter=json` into
 * {@link JourneyExecutionEvidence} for `api_integration` journeys.
 *
 * - Explicit `[CJ-*]` tokens in assertion titles map directly per gate.
 * - Otherwise, each `api_integration` journey matches Vitest suite files ending
 *   with its `executableTestEntry` path.
 * - Any skipped/pending/todo assertion or empty suite yields `skipped` (which
 *   {@link evaluateCriticalJourneyExecution} maps to `NOT_EXECUTED`, never PASS).
 */
export function parseVitestJsonReport(
  report: unknown,
  options: ParseVitestOptions = {},
): JourneyExecutionEvidence {
  const parsed = report as VitestJsonReport | null;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.testResults)) {
    return {};
  }

  const rank = { passed: 0, skipped: 1, failed: 2 } as const;
  const evidence: Record<string, JourneyExecutionRecord> = {};

  // Pass 1: explicit [CJ-*] tokens in assertion titles
  for (const suite of parsed.testResults) {
    const suiteName = suite.name ?? "";
    const authEnv = resolveVitestAuthEnv(parsed, suiteName, options);
    for (const assertion of suite.assertionResults ?? []) {
      const title = assertion.fullName ?? assertion.title ?? "";
      const match = GATE_ID_IN_TITLE.exec(title) ?? GATE_ID_IN_TITLE.exec(assertion.title ?? "");
      if (!match) continue;
      const gateId = match[1];
      const outcome = classifyVitestAssertionStatus(assertion.status);
      const existing = evidence[gateId];
      const mergedAuthEnv =
        existing?.authEnvironment === "LOCAL_IDENTITY_STUB" || authEnv === "LOCAL_IDENTITY_STUB"
          ? "LOCAL_IDENTITY_STUB"
          : authEnv;
      if (!existing || rank[outcome] > rank[existing.outcome]) {
        evidence[gateId] = {
          gateId,
          outcome,
          sourceTitle: title,
          verificationMode: "api_integration",
          authEnvironment: mergedAuthEnv,
          ...(typeof assertion.duration === "number" ? { durationMs: assertion.duration } : {}),
        };
      }
    }
  }

  // Pass 2: file-path match for api_integration journeys using their executableTestEntry
  const apiJourneys = getRunnableJourneys().filter((j) => j.verificationMode === "api_integration");
  for (const journey of apiJourneys) {
    if (evidence[journey.id] || !journey.executableTestEntry) continue;
    const entryNorm = normalizePosixPath(journey.executableTestEntry);
    const matchingSuites = parsed.testResults.filter((suite) => {
      const suiteNorm = normalizePosixPath(suite.name ?? "");
      return suiteNorm === entryNorm || suiteNorm.endsWith(`/${entryNorm}`);
    });
    if (matchingSuites.length === 0) continue;

    let aggregateOutcome: "passed" | "skipped" | "failed" = "passed";
    let totalAssertions = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let totalDurationMs = 0;
    let authEnv: JourneyAuthEnvironment = resolveVitestAuthEnv(
      parsed,
      matchingSuites[0]?.name ?? "",
      options,
    );

    for (const suite of matchingSuites) {
      const suiteAuth = resolveVitestAuthEnv(parsed, suite.name ?? "", options);
      if (suiteAuth === "LOCAL_IDENTITY_STUB") authEnv = "LOCAL_IDENTITY_STUB";
      const assertions = suite.assertionResults ?? [];
      totalAssertions += assertions.length;
      if (suite.status === "failed") {
        failedCount += 1;
        aggregateOutcome = "failed";
      }
      for (const assertion of assertions) {
        if (typeof assertion.duration === "number") totalDurationMs += assertion.duration;
        const outcome = classifyVitestAssertionStatus(assertion.status);
        if (outcome === "failed") {
          failedCount += 1;
          aggregateOutcome = "failed";
        } else if (outcome === "skipped") {
          skippedCount += 1;
          if (rank[outcome] > rank[aggregateOutcome]) aggregateOutcome = outcome;
        }
      }
    }

    if (totalAssertions === 0 && aggregateOutcome === "passed") {
      aggregateOutcome = "skipped";
      skippedCount = 1;
    }

    evidence[journey.id] = {
      gateId: journey.id,
      outcome: aggregateOutcome,
      sourceTitle: `${entryNorm} (${totalAssertions} assertions, skipped=${skippedCount}, failed=${failedCount})`,
      verificationMode: "api_integration",
      authEnvironment: authEnv,
      skippedCount,
      failedCount,
      ...(totalDurationMs > 0 ? { durationMs: totalDurationMs } : {}),
    };
  }

  return evidence;
}

/**
 * Merges multiple {@link JourneyExecutionEvidence} maps using worst-outcome wins
 * (`failed > skipped > passed`) and preserving `LOCAL_IDENTITY_STUB` tagging.
 */
export function mergeJourneyExecutionEvidence(
  ...sources: readonly (JourneyExecutionEvidence | null | undefined)[]
): JourneyExecutionEvidence {
  const rank = { passed: 0, skipped: 1, failed: 2 } as const;
  const merged: Record<string, JourneyExecutionRecord> = {};

  for (const source of sources) {
    if (!source) continue;
    for (const [gateId, rec] of Object.entries(source)) {
      const existing = merged[gateId];
      if (!existing) {
        merged[gateId] = rec;
        continue;
      }
      const mergedAuth =
        existing.authEnvironment === "LOCAL_IDENTITY_STUB" ||
        rec.authEnvironment === "LOCAL_IDENTITY_STUB"
          ? "LOCAL_IDENTITY_STUB"
          : (rec.authEnvironment ?? existing.authEnvironment);
      if (rank[rec.outcome] > rank[existing.outcome]) {
        merged[gateId] = { ...rec, ...(mergedAuth ? { authEnvironment: mergedAuth } : {}) };
      } else if (mergedAuth && existing.authEnvironment !== mergedAuth) {
        merged[gateId] = { ...existing, authEnvironment: mergedAuth };
      }
    }
  }

  return merged;
}

// ===========================================================================
// Wave cutover capability readiness  (manifest-level — NOT an execution pass)
// ===========================================================================

/**
 * Reports whether every canonical journey a wave's cutover depends on is a BUILT
 * capability (i.e. CURRENTLY_RUNNABLE, not FUTURE_CONTEXT_REQUIRED).
 *
 * This is a MANIFEST-level check: `capabilitiesBuilt: true` means "nothing this
 * wave needs is still an unbuilt future gate". It does NOT mean those journeys
 * passed — that requires {@link evaluateCriticalJourneyExecution} with real
 * evidence.
 */
export function assertWaveCutoverReadiness(wave: MigrationWave): {
  capabilitiesBuilt: boolean;
  unbuiltJourneys: CriticalJourneyDescriptor[];
} {
  const relevantJourneys = CRITICAL_JOURNEYS.filter((j) => j.cutoverGate === wave);
  const unbuiltJourneys = relevantJourneys.filter(
    (j) => j.status === "FUTURE_CONTEXT_REQUIRED",
  );

  return {
    capabilitiesBuilt: unbuiltJourneys.length === 0,
    unbuiltJourneys,
  };
}
