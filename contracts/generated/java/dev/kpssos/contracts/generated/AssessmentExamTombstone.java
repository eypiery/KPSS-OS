/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `assessment.exam.changed` payload after the exam was DELETED: only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
public final class AssessmentExamTombstone {
    // required — Owning learner of the deleted exam.
    private String userId;
    // required — The deleted `exams` row id.
    private String examId;
    // required — Always `true` for a tombstone.
    private boolean deleted;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getExamId() {
        return examId;
    }

    public void setExamId(String examId) {
        this.examId = examId;
    }

    public boolean getDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }
}
