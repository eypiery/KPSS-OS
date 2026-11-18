/**
 * @fileoverview W7-C — the `sr.review.recorded` v1 Learning fact contract (WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T19, T22).
 * Contract-level proofs through the shared harness (`learning-fact-contract-harness.ts`): registration, golden vectors
 * with Ajv / predicate parity, the T22 sweep over every legacy field, TS mirror parity (with a bite), the factory round
 * trip, the max-size golden (<= 6 144 bytes) and the typed generated Java classes. The producer is W7-P (R2).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { describe } from "vitest";

import { SR_REVIEW_RECORDED_PAYLOAD_FIELDS, SR_REVIEW_FACT_REVIEW_FIELDS, validateSrReviewRecordedEvent } from "../sr-review-recorded-events.js";
import { describeLearningFactContract } from "./learning-fact-contract-harness.js";

describe("W7-C sr.review.recorded v1", () => {
  describeLearningFactContract({
    module: "events/sr-review-recorded.v1.json",
    eventType: "sr.review.recorded",
    prefix: "SrReviewRecorded",
    stateDef: "SrReviewFactReview",
    stateKey: "review",
    golden: "progress.sr-review-recorded.v1",
    payloadFields: SR_REVIEW_RECORDED_PAYLOAD_FIELDS,
    stateFields: SR_REVIEW_FACT_REVIEW_FIELDS,
    validate: validateSrReviewRecordedEvent,
    mustAccept: ["recorded-unknown-and-empty-result-off-ladder-steps", "recorded-unknown-result", "removed-by-cascade"],
    mustReject: ["removed-with-review", "recorded-without-review", "unknown-change", "result-25-code-points", "step-after-32768", "reviewed-at-milliseconds-only"],
  });
});
