/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Review outcome (Core `REVIEW_OUTCOME_VALUES`, Review §17).
public enum KeReviewOutcome {
    Approve("approve"),
    Rework("rework"),
    Reject("reject");

    private final String wireValue;

    KeReviewOutcome(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeReviewOutcome fromWire(String value) {
        for (KeReviewOutcome v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeReviewOutcome wire value: " + value);
    }
}
