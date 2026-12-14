/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Where a stored result comes from (= the V021 `assessment_result.origin` CHECK): a graded Spring attempt, or one legacy exams-api deneme migrated as a baseline (never a fabricated attempt).
public enum AssessmentResultOrigin {
    SPRINGATTEMPT("SPRING_ATTEMPT"),
    MIGRATIONBASELINE("MIGRATION_BASELINE");

    private final String wireValue;

    AssessmentResultOrigin(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AssessmentResultOrigin fromWire(String value) {
        for (AssessmentResultOrigin v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AssessmentResultOrigin wire value: " + value);
    }
}
