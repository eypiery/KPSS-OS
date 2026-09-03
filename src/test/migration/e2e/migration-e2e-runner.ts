/**
 * @fileoverview Pre-cutover / CI critical-journey harness (§M10 / §M38).
 *
 * W0-X3 HIGH-1 — this module keeps MANIFEST validation and EXECUTION evaluation
 * strictly apart. It cannot fabricate a PASS:
 *
 *   - {@link validateJourneyManifest} proves the registry SHAPE (24 gates,
 *     14 runnable + 10 future, every runnable maps to an execution definition,
 *     every future has a blocker). It never emits a per-journey PASS.
 *
 *   - {@link evaluateCriticalJourneyExecution} consumes real
 *     {@link JourneyExecutionEvidence} (from {@link parsePlaywrightJsonReport}).
 *     A CURRENTLY_RUNNABLE journey is `PASS` only when the evidence says it
 *     actually executed and passed; with no evidence it is `NOT_EXECUTED`.
 *     FUTURE_CONTEXT_REQUIRED journeys are always `GATE_PENDING`.
 */

import {
  CRITICAL_JOURNEYS,
  CANONICAL_M38_JOURNEY_NAMES,
  getFutureContextJourneys,
  getRunnableJourneys,
} from "./journey-registry";
import type {
  CriticalJourneyDescriptor,
  CriticalJourneyRunSummary,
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

  if (CRITICAL_JOURNEYS.length !== 24) {
    issues.push(`registry has ${CRITICAL_JOURNEYS.length} journeys, expected exactly 24`);
  }
  if (runnable.length !== 14) {
    issues.push(`registry has ${runnable.length} CURRENTLY_RUNNABLE journeys, expected 14`);
  }
  if (future.length !== 10) {
    issues.push(`registry has ${future.length} FUTURE_CONTEXT_REQUIRED journeys, expected 10`);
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
 *   - CURRENTLY_RUNNABLE + evidence pass -> PASS
 *   - CURRENTLY_RUNNABLE + evidence fail -> FAIL
 *   - CURRENTLY_RUNNABLE + evidence skip -> SKIPPED_CREDENTIALS_ABSENT
 *   - CURRENTLY_RUNNABLE + NO evidence   -> NOT_EXECUTED   (NEVER PASS)
 *
 * `evidence` is a map keyed by canonical gate id (`CJ-*`). Pass `null` (or an
 * empty map) to model "the manifest gate ran but no browser execution happened":
 * the result then has 0 PASS and 14 NOT_EXECUTED.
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

    let status: JourneyExecutionResult["status"];
    let error: string | undefined;
    if (!record) {
      status = "NOT_EXECUTED";
      error = `No execution evidence for runnable journey ${journey.id} — not marked PASS.`;
    } else if (record.outcome === "passed") {
      status = "PASS";
    } else if (record.outcome === "skipped") {
      status = "SKIPPED_CREDENTIALS_ABSENT";
      error = `Executor skipped ${journey.id} (${record.sourceTitle ?? "no title"}).`;
    } else {
      status = "FAIL";
      error = `Executor reported ${journey.id} as ${record.outcome}.`;
    }

    results.push({
      journeyId: journey.id,
      canonicalM38Name: journey.canonicalM38Name,
      name: journey.name,
      status,
      durationMs: record?.durationMs ?? 0,
      evaluatedAt: now(),
      executed: Boolean(record),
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

interface PwTestResult {
  status?: string; // "passed" | "failed" | "timedOut" | "skipped" | "interrupted"
}
interface PwTest {
  results?: PwTestResult[];
  status?: string; // outcome: "expected" | "unexpected" | "flaky" | "skipped"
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
export function parsePlaywrightJsonReport(report: unknown): JourneyExecutionEvidence {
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

    const existing = evidence[gateId];
    if (!existing || rank[outcome] > rank[existing.outcome]) {
      evidence[gateId] = { gateId, outcome, sourceTitle: title };
    }
  }

  return evidence;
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
