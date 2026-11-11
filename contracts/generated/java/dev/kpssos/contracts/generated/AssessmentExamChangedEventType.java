/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one practice exam of a learner changed (or the exam was deleted)'.
public enum AssessmentExamChangedEventType {
    AssessmentExamChanged("assessment.exam.changed");

    private final String wireValue;

    AssessmentExamChangedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AssessmentExamChangedEventType fromWire(String value) {
        for (AssessmentExamChangedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AssessmentExamChangedEventType wire value: " + value);
    }
}
