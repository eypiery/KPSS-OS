/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// SECURE PLANE ONLY (Assessment grading; server-only, never public, never sent to a browser): the answer key, the rubric and both rationales of one QuestionVersion, pinned by its content hash. Derived only by the Question Bank deriver from the secure DataSource (decision T6).
public final class SecureGradingArtifact {
    // required
    private String questionVersionId;
    // required
    private String contentHash;
    // required
    private QuestionBankRationaleReleasePolicy rationaleReleasePolicy;
    // required
    private SecureGradingAnswerKey answerKey;
    // required — `question_version_secret.rubric` (a JSON object), or `null`.
    private Object rubric;
    // required, nullable — `question_version.released_rationale` (ALWAYS policy only), or `null`.
    private String releasedRationale;
    // required, nullable — `question_version_secret.unreleased_rationale`: the post-answer (AFTER_ANSWER) or never-released (NEVER) rationale, or `null`.
    private String unreleasedRationale;

    public String getQuestionVersionId() {
        return questionVersionId;
    }

    public void setQuestionVersionId(String questionVersionId) {
        this.questionVersionId = questionVersionId;
    }

    public String getContentHash() {
        return contentHash;
    }

    public void setContentHash(String contentHash) {
        this.contentHash = contentHash;
    }

    public QuestionBankRationaleReleasePolicy getRationaleReleasePolicy() {
        return rationaleReleasePolicy;
    }

    public void setRationaleReleasePolicy(QuestionBankRationaleReleasePolicy rationaleReleasePolicy) {
        this.rationaleReleasePolicy = rationaleReleasePolicy;
    }

    public SecureGradingAnswerKey getAnswerKey() {
        return answerKey;
    }

    public void setAnswerKey(SecureGradingAnswerKey answerKey) {
        this.answerKey = answerKey;
    }

    public Object getRubric() {
        return rubric;
    }

    public void setRubric(Object rubric) {
        this.rubric = rubric;
    }

    public String getReleasedRationale() {
        return releasedRationale;
    }

    public void setReleasedRationale(String releasedRationale) {
        this.releasedRationale = releasedRationale;
    }

    public String getUnreleasedRationale() {
        return unreleasedRationale;
    }

    public void setUnreleasedRationale(String unreleasedRationale) {
        this.unreleasedRationale = unreleasedRationale;
    }
}
