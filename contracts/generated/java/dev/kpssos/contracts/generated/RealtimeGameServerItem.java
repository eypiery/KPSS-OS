/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// SERVER-ONLY session item stored inside `RealtimeGameCheckpoint`. Exempt from the client learner key ban: carries `correctIndex` so a rebound node can compute advisory live feedback.
public final class RealtimeGameServerItem {
    // required
    private String itemId;
    // optional
    private String questionId;
    // required
    private String subjectSlug;
    // required
    private String subjectLabel;
    // required
    private String topicSlug;
    // required
    private String topicTitle;
    // required
    private String sectionTitle;
    // required
    private String prompt;
    // required
    private java.util.List<String> options;
    // required — SERVER-ONLY zero-based correct option index.
    private long correctIndex;
    // required
    private RealtimeGameAnswerShape shape;
    // required
    private long timeLimitMs;
    // required
    private String href;

    public String getItemId() {
        return itemId;
    }

    public void setItemId(String itemId) {
        this.itemId = itemId;
    }

    public String getQuestionId() {
        return questionId;
    }

    public void setQuestionId(String questionId) {
        this.questionId = questionId;
    }

    public String getSubjectSlug() {
        return subjectSlug;
    }

    public void setSubjectSlug(String subjectSlug) {
        this.subjectSlug = subjectSlug;
    }

    public String getSubjectLabel() {
        return subjectLabel;
    }

    public void setSubjectLabel(String subjectLabel) {
        this.subjectLabel = subjectLabel;
    }

    public String getTopicSlug() {
        return topicSlug;
    }

    public void setTopicSlug(String topicSlug) {
        this.topicSlug = topicSlug;
    }

    public String getTopicTitle() {
        return topicTitle;
    }

    public void setTopicTitle(String topicTitle) {
        this.topicTitle = topicTitle;
    }

    public String getSectionTitle() {
        return sectionTitle;
    }

    public void setSectionTitle(String sectionTitle) {
        this.sectionTitle = sectionTitle;
    }

    public String getPrompt() {
        return prompt;
    }

    public void setPrompt(String prompt) {
        this.prompt = prompt;
    }

    public java.util.List<String> getOptions() {
        return options;
    }

    public void setOptions(java.util.List<String> options) {
        this.options = options;
    }

    public long getCorrectIndex() {
        return correctIndex;
    }

    public void setCorrectIndex(long correctIndex) {
        this.correctIndex = correctIndex;
    }

    public RealtimeGameAnswerShape getShape() {
        return shape;
    }

    public void setShape(RealtimeGameAnswerShape shape) {
        this.shape = shape;
    }

    public long getTimeLimitMs() {
        return timeLimitMs;
    }

    public void setTimeLimitMs(long timeLimitMs) {
        this.timeLimitMs = timeLimitMs;
    }

    public String getHref() {
        return href;
    }

    public void setHref(String href) {
        this.href = href;
    }
}
