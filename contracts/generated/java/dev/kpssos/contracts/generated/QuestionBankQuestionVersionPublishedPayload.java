/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The identity and learner-safe facts of ONE immutable QuestionVersion. CLOSED (`additionalProperties: false`, and every nested object closed): no answer key, rubric, rationale text, correctness marker, stem or option text can ever ride along.
public final class QuestionBankQuestionVersionPublishedPayload {
    // required — The deterministic version id: `UUID.nameUUIDFromBytes(UTF-8("kpss-os:question-bank:v1:question-version:" + questionId + ":" + publishSequence))` (RFC 4122 name-based, MD5 / version 3; `questionId` lowercase, `publishSequence` in decimal without leading zeros).
    private String questionVersionId;
    // required
    private String questionId;
    // required — The gapless per-question publish sequence (1 for a baseline import).
    private long publishSequence;
    // required
    private QuestionBankQuestionOrigin origin;
    // required
    private QuestionBankSubject subject;
    // required, nullable — The version difficulty (QuestionBankDifficulty), or `null`.
    private String difficulty;
    // required — The measured concept ids, strictly ascending (lowercase UUID text). Empty only for MIGRATION_BASELINE (decision T9).
    private java.util.List<String> conceptIds;
    // required — The option ids in the stored (published) order: element i = `UUID.nameUUIDFromBytes(UTF-8("kpss-os:question-bank:v1:question-option:" + questionVersionId + ":" + i))` (0-based). They depend only on the version and the position — never on correctness.
    private java.util.List<String> optionIds;
    // required — The version's exam mappings, strictly ascending by (`examVersionId`, `curriculumSubjectId`).
    private java.util.List<QuestionBankExamMapping> examMappings;
    // required
    private QuestionBankRationaleReleasePolicy rationaleReleasePolicy;
    // required — sha256 (lowercase hex) of the UTF-8 bytes of the RFC 8785 canonical JSON of the version's QuestionBankPublishedQuestionBody.
    private String contentHash;
    // required — The version `published_at` as an RFC 3339 UTC timestamp (`Z`, up to microseconds).
    private String publishedAt;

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

    public QuestionBankQuestionOrigin getOrigin() {
        return origin;
    }

    public void setOrigin(QuestionBankQuestionOrigin origin) {
        this.origin = origin;
    }

    public QuestionBankSubject getSubject() {
        return subject;
    }

    public void setSubject(QuestionBankSubject subject) {
        this.subject = subject;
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

    public java.util.List<String> getOptionIds() {
        return optionIds;
    }

    public void setOptionIds(java.util.List<String> optionIds) {
        this.optionIds = optionIds;
    }

    public java.util.List<QuestionBankExamMapping> getExamMappings() {
        return examMappings;
    }

    public void setExamMappings(java.util.List<QuestionBankExamMapping> examMappings) {
        this.examMappings = examMappings;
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

    public String getPublishedAt() {
        return publishedAt;
    }

    public void setPublishedAt(String publishedAt) {
        this.publishedAt = publishedAt;
    }
}
