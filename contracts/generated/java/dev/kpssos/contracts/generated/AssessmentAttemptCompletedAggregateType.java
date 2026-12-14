/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The aggregate kind: one Assessment attempt.
public enum AssessmentAttemptCompletedAggregateType {
    AssessmentAttempt("assessment_attempt");

    private final String wireValue;

    AssessmentAttemptCompletedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AssessmentAttemptCompletedAggregateType fromWire(String value) {
        for (AssessmentAttemptCompletedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AssessmentAttemptCompletedAggregateType wire value: " + value);
    }
}
