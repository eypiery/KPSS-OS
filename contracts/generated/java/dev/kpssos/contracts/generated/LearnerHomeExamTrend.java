/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The total net of the latest exam and of the one before it (dashboard `ExamTrend`; newest first by exam date, then creation instant).
public final class LearnerHomeExamTrend {
    // required — Total net of the latest exam (the sum of its subject nets, rounded to two decimals).
    private double latestNet;
    // required, nullable — Total net of the previous exam, or `null` when there is only one exam.
    private Double previousNet;

    public double getLatestNet() {
        return latestNet;
    }

    public void setLatestNet(double latestNet) {
        this.latestNet = latestNet;
    }

    public Double getPreviousNet() {
        return previousNet;
    }

    public void setPreviousNet(Double previousNet) {
        this.previousNet = previousNet;
    }
}
