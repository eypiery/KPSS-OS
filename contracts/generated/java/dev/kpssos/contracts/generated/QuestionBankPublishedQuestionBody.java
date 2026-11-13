/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The CONTENT-HASH INPUT of one QuestionVersion: exactly its learner-safe stored content. NEVER carried in the event. `contentHash` = lowercase hex sha256 of the UTF-8 bytes of the RFC 8785 (JCS) canonical JSON of this object (member names sorted by UTF-16 code units; JSON.stringify string escaping). The answer key, rubric and unreleased rationale are deliberately EXCLUDED: with at most 11 options, a hash over the key would let anyone holding the learner content recover the key by trying each option. CLOSED: an extra member would silently change the hash.
public final class QuestionBankPublishedQuestionBody {
    // required
    private String questionId;
    // required
    private QuestionBankSubject subject;
    // required — `question_version.stem`.
    private String stem;
    // required — `question_version.options`: the stored order of {id, text}.
    private java.util.List<QuestionBankPublishedOption> options;
    // required, nullable — `question_version.difficulty`, or `null`.
    private String difficulty;
    // required — `question_version.concept_ids`, strictly ascending.
    private java.util.List<String> conceptIds;
    // required
    private QuestionBankRationaleReleasePolicy rationaleReleasePolicy;
    // required, nullable — `question_version.released_rationale`: the rationale when the policy is ALWAYS, otherwise `null` (decision T7).
    private String releasedRationale;

    public String getQuestionId() {
        return questionId;
    }

    public void setQuestionId(String questionId) {
        this.questionId = questionId;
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

    public String getReleasedRationale() {
        return releasedRationale;
    }

    public void setReleasedRationale(String releasedRationale) {
        this.releasedRationale = releasedRationale;
    }
}
