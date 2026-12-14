/**
 * @fileoverview Main entry point for @kpss/contracts package.
 * Exports cross-service types, error schemas, event envelopes, and trace contracts.
 *
 * Migration note (roadmap §M9.1): the hand-written types below remain the
 * authoritative Node-facing contract surface during Wave 1. The language-neutral
 * pipeline (canonical JSON Schema in `contracts/schema/`) generates a parallel
 * set of types exposed here as the `generated` namespace and via the
 * `@kpss/contracts/generated` subpath. They coexist; a parity harness
 * (`src/__tests__/neutral-contracts.test.ts`) asserts structural equivalence.
 * Node consumers migrate to the generated types lazily — no big-bang cutover.
 */

export * as generated from "./generated/index.js";

export * from "./errors.js";
export * from "./trace.js";
export * from "./events.js";
export * from "./study-session-events.js";
export * from "./study-session-changed-events.js";
export * from "./planner-day-changed-events.js";
export * from "./assessment-exam-changed-events.js";
export * from "./review-item-changed-events.js";
export * from "./insight-changed-events.js";
export * from "./migrated-baseline-preparation.js";
export * from "./legacy-learner-state-evidence.js";
export * from "./knowledge-engine-canonical-json.js";
export * from "./knowledge-engine-contracts.js";
export * from "./question-bank-contracts.js";
export * from "./question-delivery.js";
export * from "./content-delivery-contracts.js";
export * from "./publication-read-contracts.js";
export * from "./game-finalize-session.js";
export * from "./realtime-game-protocol.js";
export * from "./game-reserve-realtime-session.js";
export * from "./game-session-completed-events.js";
export * from "./notification-created-events.js";
export * from "./learning-text-digest.js";
export * from "./topic-progress-changed-events.js";
export * from "./wrong-answer-changed-events.js";
export * from "./sr-review-recorded-events.js";
export * from "./study-session-state-changed-events.js";
export * from "./sr-item-state-changed-events.js";
export * from "./learning-baseline-snapshot.js";
export * from "./planner-row-digest.js";
export * from "./planner-program-day-state-changed-events.js";
export * from "./planner-task-state-changed-events.js";
export * from "./planner-baseline-snapshot.js";
export * from "./ai-learner-context.js";
export * from "./ai-tool-invocation.js";
export * from "./ai-coach-orchestration.js";
export * from "./exam-scoring-policy.js";
export * from "./assessment-attempt.js";
export * from "./assessment-attempt-completed-events.js";
export * from "./assessment-historical-baseline.js";
export * from "./selected-preparation.js";
export * from "./account-materialization-eligibility.js";
export * from "./learner-home-metrics.js";
export * from "./learner-home-read-model.js";
export * from "./learner-home-causal.js";
export * from "./auth.js";
export * from "./game.js";
export * from "./resilience.js";
export * from "./ai.js";
export * from "./social.js";
export * from "./content.js";
export * from "./progress.js";
export * from "./analytics.js";
export * from "./exams.js";
export * from "./settings.js";
export * from "./planner.js";
