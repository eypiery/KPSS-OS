/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal of the ONE Wave 7 per-learner stream (T4): the learner's Learning facts across all five datasets. `aggregateId` = the learner's user id; `aggregateVersion` = `learning_fact_stream.last_sequence`, gapless per learner, allocated in the same local transaction as the legacy write.
public enum LearnerLearningFactsAggregateType {
    LearnerLearningFacts("learner_learning_facts");

    private final String wireValue;

    LearnerLearningFactsAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static LearnerLearningFactsAggregateType fromWire(String value) {
        for (LearnerLearningFactsAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown LearnerLearningFactsAggregateType wire value: " + value);
    }
}
