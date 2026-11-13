/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The LEARNER-FACING view of one QuestionVersion (Content Delivery, Node). CLOSED at every level. Carries the question exactly as a learner may see it BEFORE answering: the stem, the options {id, text} in the stored order, the difficulty, the measured concept ids and the rationale only when its release policy is ALWAYS (decision T7). Never the answer key, rubric, unreleased rationale or any correctness marker.
public final class LearnerQuestionArtifact {
    // required — The immutable QuestionVersion id.
    private String questionVersionId;
    // required
    private QuestionBankSubject subject;
    // required — `question_version.stem`.
    private String stem;
    // required — `question_version.options` in the stored order. Option i's id is the RFC 4122 name-based UUID of (version id, i): it depends only on the version and the position, never on correctness, and the order is never rearranged around the correct option.
    private java.util.List<QuestionBankPublishedOption> options;
    // required, nullable — The version difficulty (QuestionBankDifficulty), or `null`.
    private String difficulty;
    // required — The measured concept ids, strictly ascending (lowercase UUID text). Empty only for a MIGRATION_BASELINE version (decision T9).
    private java.util.List<String> conceptIds;
    // required, nullable — `question_version.released_rationale`: set only under the ALWAYS release policy (decision T7), otherwise `null`. Post-answer feedback is never here.
    private String releasedRationale;

    public String getQuestionVersionId() {
        return questionVersionId;
    }

    public void setQuestionVersionId(String questionVersionId) {
        this.questionVersionId = questionVersionId;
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

    public String getReleasedRationale() {
        return releasedRationale;
    }

    public void setReleasedRationale(String releasedRationale) {
        this.releasedRationale = releasedRationale;
    }
}
