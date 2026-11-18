/**
 * @fileoverview W7-C — the `topic.progress.changed` v1 Learning fact contract (WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T19, T22).
 * Contract-level proofs through the shared harness (`learning-fact-contract-harness.ts`): registration, golden vectors
 * with Ajv / predicate parity, the T22 sweep over every legacy field, TS mirror parity (with a bite), the factory round
 * trip, the max-size golden (<= 6 144 bytes) and the typed generated Java classes. The producer is W7-P (R2).
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { describe } from "vitest";

import { TOPIC_PROGRESS_CHANGED_PAYLOAD_FIELDS, TOPIC_PROGRESS_FACT_STATE_FIELDS, validateTopicProgressChangedEvent } from "../topic-progress-changed-events.js";
import { describeLearningFactContract } from "./learning-fact-contract-harness.js";

describe("W7-C topic.progress.changed v1", () => {
  describeLearningFactContract({
    module: "events/topic-progress-changed.v1.json",
    eventType: "topic.progress.changed",
    prefix: "TopicProgressChanged",
    stateDef: "TopicProgressFactState",
    stateKey: "state",
    golden: "progress.topic-progress-changed.v1",
    payloadFields: TOPIC_PROGRESS_CHANGED_PAYLOAD_FIELDS,
    stateFields: TOPIC_PROGRESS_FACT_STATE_FIELDS,
    validate: validateTopicProgressChangedEvent,
    mustAccept: ["mastery-updated-score-101-pre-check-table", "import-backup-negative-score-unrepresentable-timestamps", "import-backup-removed"],
    mustReject: ["deleted-with-state", "live-without-state", "raw-mastery-components-object", "raw-mastery-components-text", "timestamp-milliseconds-only", "timestamp-five-digit-year", "mastery-score-32768", "payload-extra-property"],
  });
});
