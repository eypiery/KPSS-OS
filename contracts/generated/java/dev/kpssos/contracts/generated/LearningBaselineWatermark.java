/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner's three per-stream positions read in the SAME snapshot as the rows (C5): 0 when the learner has no row on that stream yet. The Spring shadow's cursor base is `learningFactStream` (T4); the other two are provenance.
public final class LearningBaselineWatermark {
    // required — `study_session_stream.last_sequence` (0 when absent).
    private long studySessionStream;
    // required — `review_item_stream.last_sequence` (0 when absent).
    private long reviewItemStream;
    // required — `learning_fact_stream.last_sequence` (0 when absent).
    private long learningFactStream;

    public long getStudySessionStream() {
        return studySessionStream;
    }

    public void setStudySessionStream(long studySessionStream) {
        this.studySessionStream = studySessionStream;
    }

    public long getReviewItemStream() {
        return reviewItemStream;
    }

    public void setReviewItemStream(long reviewItemStream) {
        this.reviewItemStream = reviewItemStream;
    }

    public long getLearningFactStream() {
        return learningFactStream;
    }

    public void setLearningFactStream(long learningFactStream) {
        this.learningFactStream = learningFactStream;
    }
}
