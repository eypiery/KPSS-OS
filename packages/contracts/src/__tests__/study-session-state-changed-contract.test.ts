/**
 * @fileoverview W7-C — the `study.session.state.changed` v1 Learning fact contract (WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T19, T22).
 * Contract-level proofs through the shared harness (`learning-fact-contract-harness.ts`): registration, golden vectors
 * with Ajv / predicate parity, the T22 sweep over every legacy field, TS mirror parity (with a bite), the factory round
 * trip, the max-size golden (<= 6 144 bytes) and the typed generated Java classes. The producer is W7-P (R2).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { describe } from "vitest";

import { STUDY_SESSION_STATE_CHANGED_PAYLOAD_FIELDS, STUDY_SESSION_FACT_STATE_FIELDS, validateStudySessionStateChangedEvent } from "../study-session-state-changed-events.js";
import { describeLearningFactContract } from "./learning-fact-contract-harness.js";

describe("W7-C study.session.state.changed v1", () => {
  describeLearningFactContract({
    module: "events/study-session-state-changed.v1.json",
    eventType: "study.session.state.changed",
    prefix: "StudySessionStateChanged",
    stateDef: "StudySessionFactState",
    stateKey: "state",
    golden: "progress.study-session-state-changed.v1",
    payloadFields: STUDY_SESSION_STATE_CHANGED_PAYLOAD_FIELDS,
    stateFields: STUDY_SESSION_FACT_STATE_FIELDS,
    validate: validateStudySessionStateChangedEvent,
    mustAccept: ["no-task-no-duration-no-source", "unrepresentable-date-and-timestamp-empty-keys", "deleted"],
    mustReject: ["deleted-with-state", "live-without-state", "date-five-digit-year", "raw-source-text", "question-count-32768", "updated-at-smuggled"],
  });
});
