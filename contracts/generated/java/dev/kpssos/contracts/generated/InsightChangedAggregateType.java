/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for the ordered aggregate: the learner's set of insights.
public enum InsightChangedAggregateType {
    LearnerInsights("learner_insights");

    private final String wireValue;

    InsightChangedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static InsightChangedAggregateType fromWire(String value) {
        for (InsightChangedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown InsightChangedAggregateType wire value: " + value);
    }
}
