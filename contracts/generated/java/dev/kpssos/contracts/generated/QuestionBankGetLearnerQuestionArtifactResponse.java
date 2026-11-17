/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner artifact of ONE published QuestionVersion plus the metadata that lets a consumer verify it. CLOSED at every level; no answer key, correctness marker, rubric or unreleased rationale can exist here. This exact object is also the content-api `learner_question` artifact body (`LearnerQuestionDeliveryArtifact`, content-delivery.v1; server-only in Wave 6, D-W6-13).
public final class QuestionBankGetLearnerQuestionArtifactResponse {
    // required — Echo of the request; equals `artifact.questionVersionId`.
    private String questionVersionId;
    // required — `question_version.question_id`.
    private String questionId;
    // required — The gapless per-question publish sequence (= the event payload `publishSequence`).
    private long publishSequence;
    // required
    private QuestionBankRationaleReleasePolicy rationaleReleasePolicy;
    // required — `question_version.content_hash` = sha256(JCS(QuestionBankPublishedQuestionBody)); the rebuilt body (see the module description) must hash to it.
    private String contentHash;
    // required
    private LearnerQuestionArtifact artifact;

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

    public QuestionBankRationaleReleasePolicy getRationaleReleasePolicy() {
        return rationaleReleasePolicy;
    }

    public void setRationaleReleasePolicy(QuestionBankRationaleReleasePolicy rationaleReleasePolicy) {
        this.rationaleReleasePolicy = rationaleReleasePolicy;
    }

    public String getContentHash() {
        return contentHash;
    }

    public void setContentHash(String contentHash) {
        this.contentHash = contentHash;
    }

    public LearnerQuestionArtifact getArtifact() {
        return artifact;
    }

    public void setArtifact(LearnerQuestionArtifact artifact) {
        this.artifact = artifact;
    }
}
