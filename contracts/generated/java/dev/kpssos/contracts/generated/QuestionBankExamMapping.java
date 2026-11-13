/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One ID-only exam mapping (V017 `question_exam_mapping`, brief C14: there is no section key). CLOSED: it is also a field of the published event payload, so nothing else may ride along.
public final class QuestionBankExamMapping {
    // required — A published ExamVersion id (`examCatalog.getExamVersion` request field `id`).
    private String examVersionId;
    // required — One of that ExamVersion's `sections[].curriculumSubjectId`.
    private String curriculumSubjectId;

    public String getExamVersionId() {
        return examVersionId;
    }

    public void setExamVersionId(String examVersionId) {
        this.examVersionId = examVersionId;
    }

    public String getCurriculumSubjectId() {
        return curriculumSubjectId;
    }

    public void setCurriculumSubjectId(String curriculumSubjectId) {
        this.curriculumSubjectId = curriculumSubjectId;
    }
}
