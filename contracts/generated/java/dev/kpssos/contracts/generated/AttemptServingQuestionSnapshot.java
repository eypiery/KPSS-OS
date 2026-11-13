/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The question as Assessment (Spring) serves it inside an attempt: the learner-safe content pinned by its content hash plus the attempt metadata (question id, publish sequence, release policy — whether post-answer feedback may later be released from the secure plane). CLOSED at every level; no answer-key, rubric or correctness field.
public final class AttemptServingQuestionSnapshot {
    // required
    private String questionVersionId;
    // required
    private String questionId;
    // required — The gapless per-question publish sequence.
    private long publishSequence;
    // required — The version content hash (sha256 of the RFC 8785 canonical JSON of its QuestionBankPublishedQuestionBody); an attempt pins exactly this content.
    private String contentHash;
    // required
    private QuestionBankSubject subject;
    // required
    private String stem;
    // required — The stored option order {id, text} (see LearnerQuestionArtifact.options).
    private java.util.List<QuestionBankPublishedOption> options;
    // required, nullable
    private String difficulty;
    // required
    private java.util.List<String> conceptIds;
    // required
    private QuestionBankRationaleReleasePolicy rationaleReleasePolicy;

    public String getQuestionVersionId() {
        return questionVersionId;
    }

    public void setQuestionVersionId(String questionVersionId) {
        this.questionVersionId = questionVersionId;
    }

    public String getQuestionId() {
        return questionId;
    }

    public void setQuestionId(String questionId) {
        this.questionId = questionId;
    }

    public long getPublishSequence() {
        return publishSequence;
    }

    public void setPublishSequence(long publishSequence) {
        this.publishSequence = publishSequence;
    }

    public String getContentHash() {
        return contentHash;
    }

    public void setContentHash(String contentHash) {
        this.contentHash = contentHash;
    }

    public QuestionBankSubject getSubject() {
        return subject;
    }

    public void setSubject(QuestionBankSubject subject) {
        this.subject = subject;
    }

    public String getStem() {
        return stem;
    }

    public void setStem(String stem) {
        this.stem = stem;
    }

    public java.util.List<QuestionBankPublishedOption> getOptions() {
        return options;
    }

    public void setOptions(java.util.List<QuestionBankPublishedOption> options) {
        this.options = options;
    }

    public String getDifficulty() {
        return difficulty;
    }

    public void setDifficulty(String difficulty) {
        this.difficulty = difficulty;
    }

    public java.util.List<String> getConceptIds() {
        return conceptIds;
    }

    public void setConceptIds(java.util.List<String> conceptIds) {
        this.conceptIds = conceptIds;
    }

    public QuestionBankRationaleReleasePolicy getRationaleReleasePolicy() {
        return rationaleReleasePolicy;
    }

    public void setRationaleReleasePolicy(QuestionBankRationaleReleasePolicy rationaleReleasePolicy) {
        this.rationaleReleasePolicy = rationaleReleasePolicy;
    }
}
