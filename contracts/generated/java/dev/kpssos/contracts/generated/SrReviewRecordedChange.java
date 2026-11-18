/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The producer-defined change (CLOSED): `recorded` = a review row was inserted (recordReview, importBackup); `removed` = it disappeared (cascade, importBackup).
public enum SrReviewRecordedChange {
    Recorded("recorded"),
    Removed("removed");

    private final String wireValue;

    SrReviewRecordedChange(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static SrReviewRecordedChange fromWire(String value) {
        for (SrReviewRecordedChange v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown SrReviewRecordedChange wire value: " + value);
    }
}
