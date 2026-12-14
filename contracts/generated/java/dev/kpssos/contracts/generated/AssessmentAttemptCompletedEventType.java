/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract — the semantic fact 'one attempt was submitted and graded'.
public enum AssessmentAttemptCompletedEventType {
    AssessmentAttemptCompleted("assessment.attempt.completed");

    private final String wireValue;

    AssessmentAttemptCompletedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AssessmentAttemptCompletedEventType fromWire(String value) {
        for (AssessmentAttemptCompletedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AssessmentAttemptCompletedEventType wire value: " + value);
    }
}
