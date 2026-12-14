/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `exam_topic_results` row: the legacy topic id verbatim and the counts (the legacy table has no net).
public final class HistoricalBaselineTopicResult {
    // required — `topic_id` (VARCHAR(128) NOT NULL), verbatim.
    private String topicId;
    // required — `correct_count` (SMALLINT, >= 0).
    private long correctCount;
    // required — `wrong_count` (SMALLINT, >= 0).
    private long wrongCount;
    // required — `blank_count` (SMALLINT, >= 0).
    private long blankCount;

    public String getTopicId() {
        return topicId;
    }

    public void setTopicId(String topicId) {
        this.topicId = topicId;
    }

    public long getCorrectCount() {
        return correctCount;
    }

    public void setCorrectCount(long correctCount) {
        this.correctCount = correctCount;
    }

    public long getWrongCount() {
        return wrongCount;
    }

    public void setWrongCount(long wrongCount) {
        this.wrongCount = wrongCount;
    }

    public long getBlankCount() {
        return blankCount;
    }

    public void setBlankCount(long blankCount) {
        this.blankCount = blankCount;
    }
}
