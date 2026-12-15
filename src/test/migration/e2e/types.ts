/**
 * @fileoverview Types and schemas for Wave 0 critical journey E2E harness (W0-G3).
 *
 * Roadmap §M10 / §M38:
 * Pre-cutover and CI journey harness that tracks all 24 canonical M38 journey gates,
 * distinguishes currently runnable flows from future-context gates, and prevents
 * nonexistent target capabilities (e.g. Preparation aggregate, live Assessment engine,
 * account suspension/reactivation) from being fabricated or falsely marked as passing.
 *
 * W0-X3 HIGH-1 — TWO concepts are kept strictly separate here:
 *
 *   A. MANIFEST validation ({@link JourneyManifestValidation}): a structural check
 *      that the registry has exactly 24 gates matching the pinned runnable + future
 *      counts, that every runnable gate maps to an execution definition, and every
 *      future gate carries a blocker. It proves NOTHING about whether a journey
 *      actually passed.
 *
 *   B. EXECUTION evaluation ({@link CriticalJourneyRunSummary}): consumes
 *      {@link JourneyExecutionEvidence} from a real executor (Playwright / API).
 *      A CURRENTLY_RUNNABLE journey is `PASS` ONLY when the evidence says it
 *      actually executed and passed. With no evidence it is `NOT_EXECUTED` —
 *      never `PASS`.
 */

export type JourneyImplementationStatus =
  | "CURRENTLY_RUNNABLE" // Fully realizable against current legacy application endpoints/flows
  | "FUTURE_CONTEXT_REQUIRED"; // Capability does not yet exist in legacy; blocked until owning context exists

export type TargetRuntime =
  | "Spring Boot"
  | "Node.js"
  | "Go"
  | "External (Supabase Auth)";

export type VerificationMode =
  | "e2e_browser" // Full browser flow using Playwright
  | "api_integration" // Headless API / server-action integration verification
  | "future_gate"; // Structural gate validation (asserts prerequisites not yet satisfied)

export type MigrationWave =
  | "Wave 0 - Safety baseline"
  | "Wave 1 - Cross-runtime foundations"
  | "Wave 2 - Account Lifecycle"
  | "Wave 3 - Preparation & Catalog"
  | "Wave 4 - Read / projection decoupling"
  | "Wave 5 - Knowledge Engine + QB"
  | "Wave 6 - Publication & Content Delivery"
  | "Wave 7 - Learning"
  | "Wave 8 - Planner"
  | "Wave 9 - Assessment"
  | "Wave 10 - AI boundary hardening"
  | "Wave 11 - Node domain cleanup (Social / Notifications)"
  | "Wave 12 - Realtime Game (Go)"
  | "Wave 13 - Legacy retirement";

export interface CriticalJourneyDescriptor {
  readonly id: string; // e.g. "CJ-AUTH-LOGIN"
  readonly canonicalM38Name: string; // Exact canonical M38 name, e.g. "login", "create Preparation"
  readonly name: string; // Descriptive title
  readonly owningContext: string; // e.g. "Account Lifecycle", "Learning", "Preparation"
  readonly targetRuntime: TargetRuntime;
  readonly status: JourneyImplementationStatus;
  readonly cutoverGate: MigrationWave;
  readonly executableTestEntry: string | null; // e.g. "e2e/login.spec.ts" or null
  readonly routePath: string | null; // e.g. "/giris" or null
  readonly verificationMode: VerificationMode;
  readonly blockerReason?: string; // Explicit reason why a future journey cannot run yet
}

// ---------------------------------------------------------------------------
// A. MANIFEST VALIDATION  (structural only — cannot yield a per-journey PASS)
// ---------------------------------------------------------------------------

/**
 * Result of validating the journey REGISTRY structure. This is the only thing the
 * fast headless CI "manifest gate" can prove. It deliberately carries no
 * per-journey PASS/FAIL — proving a current journey passed requires real
 * execution ({@link JourneyExecutionEvidence}).
 */
export interface JourneyManifestValidation {
  readonly totalJourneys: number;
  readonly runnableJourneys: number;
  readonly futureContextJourneys: number;
  readonly canonicalNameCount: number;
  /** Every CURRENTLY_RUNNABLE journey names an executable test entry. */
  readonly everyRunnableHasExecutableEntry: boolean;
  /** Every CURRENTLY_RUNNABLE journey names a concrete route path. */
  readonly everyRunnableHasRoutePath: boolean;
  /** Every FUTURE_CONTEXT_REQUIRED journey carries a substantive blocker reason. */
  readonly everyFutureHasBlockerReason: boolean;
  /** Journey ids that appear more than once (must be empty). */
  readonly duplicateIds: readonly string[];
  /** Canonical M38 names not represented exactly once (must be empty). */
  readonly canonicalNameCoverageGaps: readonly string[];
  /** Human-readable description of every structural problem found. */
  readonly issues: readonly string[];
  /** True only when the registry is structurally sound. */
  readonly valid: boolean;
}

// ---------------------------------------------------------------------------
// B. EXECUTION EVIDENCE + EVALUATION  (real executor output -> verdicts)
// ---------------------------------------------------------------------------

/** Auth environment under which a critical journey execution was recorded. */
export type JourneyAuthEnvironment =
  | "REAL_SUPABASE_TEST"
  | "LOCAL_IDENTITY_STUB"
  | "NO_AUTH_REQUIRED"
  | "N/A";

/** One canonical gate's ACTUAL outcome, as reported by a real executor. */
export type JourneyExecutionOutcome = "passed" | "failed" | "skipped";

/** A single real execution record for one canonical gate. */
export interface JourneyExecutionRecord {
  readonly gateId: string; // canonical CJ-* id
  readonly outcome: JourneyExecutionOutcome;
  readonly durationMs?: number;
  readonly sourceTitle?: string; // originating executor test title
  readonly verificationMode?: VerificationMode;
  readonly authEnvironment?: JourneyAuthEnvironment;
  readonly skippedCount?: number;
  readonly failedCount?: number;
}

/**
 * Machine-readable proof that real journeys executed, keyed by canonical gate id
 * (`CJ-*`). Produced by {@link parsePlaywrightJsonReport} from a real Playwright
 * run. This is the ONLY input that can turn a runnable journey into `PASS`.
 */
export type JourneyExecutionEvidence = Readonly<Record<string, JourneyExecutionRecord>>;

export type JourneyExecutionResultStatus =
  | "PASS" // actually executed by a real executor AND passed
  | "PARTIAL_LOCAL" // passed under LOCAL_IDENTITY_STUB (never promoted to PASS per D-FP-1 Rule 3)
  | "FAIL" // actually executed by a real executor AND failed
  | "NOT_EXECUTED" // CURRENTLY_RUNNABLE but no execution evidence this run — NEVER treated as PASS
  | "GATE_PENDING" // expected state for FUTURE_CONTEXT_REQUIRED journeys
  | "SKIPPED_CREDENTIALS_ABSENT"; // executor ran the spec but skipped it (e.g. missing E2E creds)

export interface JourneyExecutionResult {
  readonly journeyId: string;
  readonly canonicalM38Name: string;
  readonly name: string;
  readonly status: JourneyExecutionResultStatus;
  readonly verificationMode: VerificationMode;
  readonly authEnvironment: JourneyAuthEnvironment;
  readonly durationMs: number;
  readonly evaluatedAt: string; // ISO 8601 timestamp
  /** Present when a real executor produced this verdict (PASS / FAIL / SKIPPED). */
  readonly executed: boolean;
  readonly error?: string;
  readonly blockerReason?: string;
  readonly sourceTitle?: string;
}

export interface CriticalJourneyRunSummary {
  readonly totalJourneys: number;
  readonly runnableJourneys: number;
  readonly futureContextJourneys: number;
  /** True only when {@link JourneyExecutionEvidence} was supplied to the evaluator. */
  readonly executionEvidenceProvided: boolean;
  readonly passed: number;
  readonly partialLocal: number;
  readonly failed: number;
  readonly notExecuted: number;
  readonly gatesPending: number;
  readonly skippedCredentialsAbsent: number;
  /**
   * True only when every CURRENTLY_RUNNABLE journey has a real PASS verdict AND
   * every FUTURE_CONTEXT_REQUIRED journey is GATE_PENDING. This is the pre-cutover
   * signal — it is impossible to reach without real execution evidence.
   */
  readonly allRunnableJourneysProven: boolean;
  readonly durationMs: number;
  readonly evaluatedAt: string;
  readonly results: readonly JourneyExecutionResult[];
}
