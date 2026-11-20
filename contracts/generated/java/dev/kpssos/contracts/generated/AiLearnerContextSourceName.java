/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The ordered L4 sources the AI learner context is composed from — exactly the read-api source names (`services/read-api/src/projection/*-source.ts`) of the tables it reads (the insight source is not read).
public enum AiLearnerContextSourceName {
    ProgressStudySessions("progress.study_sessions"),
    PlannerDays("planner.days"),
    AssessmentExams("assessment.exams"),
    ProgressReviewItems("progress.review_items");

    private final String wireValue;

    AiLearnerContextSourceName(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AiLearnerContextSourceName fromWire(String value) {
        for (AiLearnerContextSourceName v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AiLearnerContextSourceName wire value: " + value);
    }
}
