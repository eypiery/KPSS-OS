/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One learner's legacy Learning state: the five progress-api datasets RAW (free text included) and the three per-stream positions read in the same snapshot. No Preparation key anywhere (T8).
public final class LearningBaselineLearner {
    // required — The learner (`user_id`).
    private String userId;
    // required
    private LearningBaselineWatermark watermark;
    // required — Every `study_sessions` row of the learner.
    private java.util.List<LearningBaselineStudySession> studySessions;
    // required — Every `wrong_answers` row of the learner.
    private java.util.List<LearningBaselineWrongAnswer> wrongAnswers;
    // required — Every `sr_items` row of the learner.
    private java.util.List<LearningBaselineSrItem> srItems;
    // required — Every `sr_reviews` row of the learner.
    private java.util.List<LearningBaselineSrReview> srReviews;
    // required — Every `user_topic_progress` row of the learner.
    private java.util.List<LearningBaselineTopicProgress> topicProgress;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public LearningBaselineWatermark getWatermark() {
        return watermark;
    }

    public void setWatermark(LearningBaselineWatermark watermark) {
        this.watermark = watermark;
    }

    public java.util.List<LearningBaselineStudySession> getStudySessions() {
        return studySessions;
    }

    public void setStudySessions(java.util.List<LearningBaselineStudySession> studySessions) {
        this.studySessions = studySessions;
    }

    public java.util.List<LearningBaselineWrongAnswer> getWrongAnswers() {
        return wrongAnswers;
    }

    public void setWrongAnswers(java.util.List<LearningBaselineWrongAnswer> wrongAnswers) {
        this.wrongAnswers = wrongAnswers;
    }

    public java.util.List<LearningBaselineSrItem> getSrItems() {
        return srItems;
    }

    public void setSrItems(java.util.List<LearningBaselineSrItem> srItems) {
        this.srItems = srItems;
    }

    public java.util.List<LearningBaselineSrReview> getSrReviews() {
        return srReviews;
    }

    public void setSrReviews(java.util.List<LearningBaselineSrReview> srReviews) {
        this.srReviews = srReviews;
    }

    public java.util.List<LearningBaselineTopicProgress> getTopicProgress() {
        return topicProgress;
    }

    public void setTopicProgress(java.util.List<LearningBaselineTopicProgress> topicProgress) {
        this.topicProgress = topicProgress;
    }
}
