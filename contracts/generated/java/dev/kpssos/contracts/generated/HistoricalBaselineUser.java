/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One user of the baseline user set with the FULL exam set (possibly empty) and the source watermark, read in the same snapshot. No Preparation key.
public final class HistoricalBaselineUser {
    // required — The user (`exams.user_id` / `exams_stream.user_id`).
    private String userId;
    // required — `exams_stream.last_sequence` of the user, read in the SAME snapshot as the exams (0 when absent): the set-replace watermark of the consumer (re-running at an unchanged watermark writes nothing).
    private long watermark;
    // required — Every live `exams` row of the user (unique by `id`; producer order `date`, `createdAt`, `id`; a consumer keys exams by `id`). `[]` for a user whose exams were all deleted. Unbounded per user (the maximum exams per page is a TBD runbook value, D-W9-13).
    private java.util.List<HistoricalBaselineExam> exams;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public long getWatermark() {
        return watermark;
    }

    public void setWatermark(long watermark) {
        this.watermark = watermark;
    }

    public java.util.List<HistoricalBaselineExam> getExams() {
        return exams;
    }

    public void setExams(java.util.List<HistoricalBaselineExam> exams) {
        this.exams = exams;
    }
}
