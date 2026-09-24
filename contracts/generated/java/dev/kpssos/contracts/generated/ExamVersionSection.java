/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One section of an ExamVersion's layout — the exam-version-owned data legacy `subjects` rows currently carry (§M13.1: `exam_question_count`, `category`, `sortOrder` all relocate here, never to Curriculum Registry).
public final class ExamVersionSection {
    // required — Cross-context reference to a `CurriculumSubject.id` (see curriculum.v1.json). ID-only — never a database foreign key; Exam Catalog and Curriculum Registry never share a schema or a direct DB relationship (§M13 datastore ownership).
    private String curriculumSubjectId;
    // required — Relocated from legacy `subjects.exam_question_count` (§M13.1). Exam-version-scoped, not a Curriculum Registry fact.
    private long questionCount;
    // required — Relocated from legacy `subjects.category` (§M13.1: 'category is exam-version data'). A free-form label (e.g. the current KPSS values "gy"/"gk" are exam-version data for the KPSS ExamVersion specifically, not a platform-wide enum a different exam family must also use).
    private String categoryGroup;
    // required — Relocated from legacy `subjects.sortOrder` (§M13.1), scoped to this ExamVersion's section layout.
    private long order;

    public String getCurriculumSubjectId() {
        return curriculumSubjectId;
    }

    public void setCurriculumSubjectId(String curriculumSubjectId) {
        this.curriculumSubjectId = curriculumSubjectId;
    }

    public long getQuestionCount() {
        return questionCount;
    }

    public void setQuestionCount(long questionCount) {
        this.questionCount = questionCount;
    }

    public String getCategoryGroup() {
        return categoryGroup;
    }

    public void setCategoryGroup(String categoryGroup) {
        this.categoryGroup = categoryGroup;
    }

    public long getOrder() {
        return order;
    }

    public void setOrder(long order) {
        this.order = order;
    }
}
