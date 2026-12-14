/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// SERVER-ONLY reserved session item returned to `realtime-game`. Answer keys appear ONLY under `serverAnswerKey` (`x-visibility: server-only`); exempt from the learner key ban.
public final class GameCoreReserveRealtimeSessionItem {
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
    // required
    private RealtimeGameAnswerShape shape;
    // required
    private long timeLimitMs;
    // required
    private String href;
    // required — SERVER-ONLY answer key (target `$defs/GameCoreReserveRealtimeSessionAnswerKey` carries `x-visibility: server-only`); stripped before projecting to `RealtimeGameQuestionItem`.
    private GameCoreReserveRealtimeSessionAnswerKey serverAnswerKey;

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

    public GameCoreReserveRealtimeSessionAnswerKey getServerAnswerKey() {
        return serverAnswerKey;
    }

    public void setServerAnswerKey(GameCoreReserveRealtimeSessionAnswerKey serverAnswerKey) {
        this.serverAnswerKey = serverAnswerKey;
    }
}
