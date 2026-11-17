/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One study-content pool item (`@kpss/study-content` `ItemCandidate`), verbatim. SERVER-ONLY. CLOSED.
public final class DeliveryGamePoolItem {
    // required
    private String id;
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
    private String correct;
    // required
    private java.util.List<String> distractors;
    // required
    private DeliveryGamePoolAnswerShape shape;
    // required
    private DeliveryGamePoolExplanation explanation;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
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

    public String getCorrect() {
        return correct;
    }

    public void setCorrect(String correct) {
        this.correct = correct;
    }

    public java.util.List<String> getDistractors() {
        return distractors;
    }

    public void setDistractors(java.util.List<String> distractors) {
        this.distractors = distractors;
    }

    public DeliveryGamePoolAnswerShape getShape() {
        return shape;
    }

    public void setShape(DeliveryGamePoolAnswerShape shape) {
        this.shape = shape;
    }

    public DeliveryGamePoolExplanation getExplanation() {
        return explanation;
    }

    public void setExplanation(DeliveryGamePoolExplanation explanation) {
        this.explanation = explanation;
    }
}
