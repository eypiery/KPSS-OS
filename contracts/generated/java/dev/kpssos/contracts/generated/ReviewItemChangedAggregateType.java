/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for the ordered aggregate: the learner's set of spaced-repetition review items.
public enum ReviewItemChangedAggregateType {
    LearnerReviewItems("learner_review_items");

    private final String wireValue;

    ReviewItemChangedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static ReviewItemChangedAggregateType fromWire(String value) {
        for (ReviewItemChangedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown ReviewItemChangedAggregateType wire value: " + value);
    }
}
