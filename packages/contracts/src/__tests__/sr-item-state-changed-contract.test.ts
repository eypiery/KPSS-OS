/**
 * @fileoverview W7-C — the `sr.item.state.changed` v1 Learning fact contract (WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T19, T22).
 * Contract-level proofs through the shared harness (`learning-fact-contract-harness.ts`): registration, golden vectors
 * with Ajv / predicate parity, the T22 sweep over every legacy field, TS mirror parity (with a bite), the factory round
 * trip, the max-size golden (<= 6 144 bytes) and the typed generated Java classes. The producer is W7-P (R2).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { describe } from "vitest";

import { SR_ITEM_STATE_CHANGED_PAYLOAD_FIELDS, SR_ITEM_FACT_STATE_FIELDS, validateSrItemStateChangedEvent } from "../sr-item-state-changed-events.js";
import { describeLearningFactContract } from "./learning-fact-contract-harness.js";

describe("W7-C sr.item.state.changed v1", () => {
  describeLearningFactContract({
    module: "events/sr-item-state-changed.v1.json",
    eventType: "sr.item.state.changed",
    prefix: "SrItemStateChanged",
    stateDef: "SrItemFactState",
    stateKey: "state",
    golden: "progress.sr-item-state-changed.v1",
    payloadFields: SR_ITEM_STATE_CHANGED_PAYLOAD_FIELDS,
    stateFields: SR_ITEM_FACT_STATE_FIELDS,
    validate: validateSrItemStateChangedEvent,
    mustAccept: ["degraded-empty-codes-negative-lapse-off-ladder-unrepresentable-date", "unknown-status-max-lapse", "cross-learner-tombstone"],
    mustReject: ["deleted-with-state", "live-without-state", "ref-type-25-code-points", "lapse-count-32768", "next-review-date-five-digit-year", "next-review-date-infinity-literal", "updated-at-milliseconds-only", "null-ref-type"],
  });
});
