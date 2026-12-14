/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The attempt state (= the V021 `attempt.status` CHECK). `STARTED`: selections may still be recorded or replaced; `SUBMITTED`: graded, immutable.
public enum AssessmentAttemptStatus {
    STARTED("STARTED"),
    SUBMITTED("SUBMITTED");

    private final String wireValue;

    AssessmentAttemptStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AssessmentAttemptStatus fromWire(String value) {
        for (AssessmentAttemptStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AssessmentAttemptStatus wire value: " + value);
    }
}
