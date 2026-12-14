/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The deterministic per-question grade (T6): `CORRECT` iff the selected option is the keyed option, `BLANK` iff nothing was selected, else `WRONG`.
public enum AssessmentAttemptOutcome {
    CORRECT("CORRECT"),
    WRONG("WRONG"),
    BLANK("BLANK");

    private final String wireValue;

    AssessmentAttemptOutcome(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AssessmentAttemptOutcome fromWire(String value) {
        for (AssessmentAttemptOutcome v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AssessmentAttemptOutcome wire value: " + value);
    }
}
