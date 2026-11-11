/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The ordered projection sources a LearnerHome tile is composed from — exactly the read-api source names (`services/read-api/src/projection/*-source.ts`).
public enum LearnerHomeSourceName {
    ProgressStudySessions("progress.study_sessions"),
    PlannerDays("planner.days"),
    AssessmentExams("assessment.exams"),
    ProgressReviewItems("progress.review_items"),
    AnalyticsInsights("analytics.insights");

    private final String wireValue;

    LearnerHomeSourceName(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static LearnerHomeSourceName fromWire(String value) {
        for (LearnerHomeSourceName v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown LearnerHomeSourceName wire value: " + value);
    }
}
