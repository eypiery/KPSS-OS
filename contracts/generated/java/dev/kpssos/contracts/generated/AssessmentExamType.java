/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The practice exam type (`exams.type`) — exactly the Exams domain `ExamTypeDto` set. Live states only.
public enum AssessmentExamType {
    GenelDeneme("genel_deneme"),
    GyBrans("gy_brans"),
    GkBrans("gk_brans"),
    KonuDenemesi("konu_denemesi");

    private final String wireValue;

    AssessmentExamType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AssessmentExamType fromWire(String value) {
        for (AssessmentExamType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AssessmentExamType wire value: " + value);
    }
}
