/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// How a result section maps onto the Curriculum (= the V021 `result_section.mapping_status` CHECK, D-W9-4): `MAPPED` (a legacy subject id resolved through Curriculum v1 `legacy_subject_id`), `UNMAPPED` (kept verbatim, no invented mapping), `NOT_APPLICABLE` (a Spring attempt section, keyed by its Question Bank subject).
public enum AssessmentSectionMappingStatus {
    MAPPED("MAPPED"),
    UNMAPPED("UNMAPPED"),
    NOTAPPLICABLE("NOT_APPLICABLE");

    private final String wireValue;

    AssessmentSectionMappingStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AssessmentSectionMappingStatus fromWire(String value) {
        for (AssessmentSectionMappingStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AssessmentSectionMappingStatus wire value: " + value);
    }
}
