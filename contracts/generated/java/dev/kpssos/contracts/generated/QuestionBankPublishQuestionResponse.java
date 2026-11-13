/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The minted QuestionVersion identity (learner-safe: no answer key) and the question's status after it (`published`).
public final class QuestionBankPublishQuestionResponse {
    // required
    private String questionVersionId;
    // required
    private String questionId;
    // required — The version's gapless per-question publish sequence.
    private long publishSequence;
    // required — The version's content hash (sha256 of the RFC 8785 canonical JSON of its QuestionBankPublishedQuestionBody).
    private String contentHash;
    // required
    private QuestionBankStatus status;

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

    public QuestionBankStatus getStatus() {
        return status;
    }

    public void setStatus(QuestionBankStatus status) {
        this.status = status;
    }
}
