/**
 * @fileoverview W7-C — the `wrong.answer.changed` v1 Learning fact contract (WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T19, T22).
 * Contract-level proofs through the shared harness (`learning-fact-contract-harness.ts`): registration, golden vectors
 * with Ajv / predicate parity, the T22 sweep over every legacy field, TS mirror parity (with a bite), the factory round
 * trip, the max-size golden (<= 6 144 bytes) and the typed generated Java classes. The producer is W7-P (R2).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { describe } from "vitest";

import { WRONG_ANSWER_CHANGED_PAYLOAD_FIELDS, WRONG_ANSWER_FACT_STATE_FIELDS, validateWrongAnswerChangedEvent } from "../wrong-answer-changed-events.js";
import { describeLearningFactContract } from "./learning-fact-contract-harness.js";

describe("W7-C wrong.answer.changed v1", () => {
  describeLearningFactContract({
    module: "events/wrong-answer-changed.v1.json",
    eventType: "wrong.answer.changed",
    prefix: "WrongAnswerChanged",
    stateDef: "WrongAnswerFactState",
    stateKey: "state",
    golden: "progress.wrong-answer-changed.v1",
    payloadFields: WRONG_ANSWER_CHANGED_PAYLOAD_FIELDS,
    stateFields: WRONG_ANSWER_FACT_STATE_FIELDS,
    validate: validateWrongAnswerChangedEvent,
    mustAccept: ["null-source-empty-tags-empty-and-unknown-codes", "tags-with-null-element-and-negative-counter", "deleted"],
    mustReject: ["raw-correct-reasoning-text", "null-correct-reasoning", "null-difficulty", "null-mistake-reason", "raw-source-text", "raw-tags-array", "photo-path-smuggled", "status-25-code-points", "deleted-with-state", "live-without-state"],
  });
});
