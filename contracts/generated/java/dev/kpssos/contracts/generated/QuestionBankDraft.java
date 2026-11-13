/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One complete authoring draft (stored verbatim-normalized as one append-only `question_draft_revision.body`). AUTHORING PLANE ONLY: it holds the answer key, the rubric and the rationale. Rules JSON Schema cannot express (checked by the runtime predicate and the Spring domain): `correctOptionPosition` < the number of options; option texts pairwise distinct; and, checked by the Spring application at SUBMIT and again at PUBLISH (a draft in progress may still lack them): `conceptIds` non-empty (decision T9 — only a MIGRATION_BASELINE version may carry none) with every id USABLE per `knowledgeEngine.getConceptUsability`, and every exam mapping naming an ExamVersion (`examCatalog.getExamVersion`) one of whose `sections[].curriculumSubjectId` is the mapped subject (brief C14).
public final class QuestionBankDraft {
    // required — The question stem (non-blank).
    private String stem;
    // required — The ordered answer options (2–11, V017 `is_learner_option_list`). The stored order is the published order; option ids are minted at publish from the version id and the 0-based position, never from correctness.
    private java.util.List<QuestionBankDraftOption> options;
    // required — The 0-based position of the single correct option. ANSWER KEY — published only into `question_version_secret`.
    private long correctOptionPosition;
    // required — An optional grading rubric object (secret plane), or `null`.
    private Object rubric;
    // required, nullable — The explanation, or `null`. Released with the question only when `rationaleReleasePolicy` is ALWAYS (decision T7); otherwise it is published only into `question_version_secret.unreleased_rationale`.
    private String rationale;
    // required
    private QuestionBankRationaleReleasePolicy rationaleReleasePolicy;
    // required, nullable — The authored difficulty (the V017 vocabulary, see QuestionBankDifficulty), or `null`.
    private String difficulty;
    // required — The Knowledge Engine concepts the question measures (plain ids, validated through the concept usability query; any order — stored ascending).
    private java.util.List<String> conceptIds;
    // required — The (exam version, curriculum subject) pairs the published version is mapped to (any order — stored ascending).
    private java.util.List<QuestionBankExamMapping> examMappings;

    public String getStem() {
        return stem;
    }

    public void setStem(String stem) {
        this.stem = stem;
    }

    public java.util.List<QuestionBankDraftOption> getOptions() {
        return options;
    }

    public void setOptions(java.util.List<QuestionBankDraftOption> options) {
        this.options = options;
    }

    public long getCorrectOptionPosition() {
        return correctOptionPosition;
    }

    public void setCorrectOptionPosition(long correctOptionPosition) {
        this.correctOptionPosition = correctOptionPosition;
    }

    public Object getRubric() {
        return rubric;
    }

    public void setRubric(Object rubric) {
        this.rubric = rubric;
    }

    public String getRationale() {
        return rationale;
    }

    public void setRationale(String rationale) {
        this.rationale = rationale;
    }

    public QuestionBankRationaleReleasePolicy getRationaleReleasePolicy() {
        return rationaleReleasePolicy;
    }

    public void setRationaleReleasePolicy(QuestionBankRationaleReleasePolicy rationaleReleasePolicy) {
        this.rationaleReleasePolicy = rationaleReleasePolicy;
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

    public java.util.List<QuestionBankExamMapping> getExamMappings() {
        return examMappings;
    }

    public void setExamMappings(java.util.List<QuestionBankExamMapping> examMappings) {
        this.examMappings = examMappings;
    }
}
