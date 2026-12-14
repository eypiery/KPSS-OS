/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One section of a stored result (`result_section`): a Spring attempt section (keyed by its Question Bank subject, `NOT_APPLICABLE`) or a migrated legacy subject result (keyed by the legacy `subject_id` verbatim, `MAPPED` / `UNMAPPED`).
public final class HistoricalResultSection {
    // required — The section key: the Question Bank subject wire value (Spring attempt) or the legacy `exam_subject_results.subject_id` verbatim (baseline; VARCHAR(128)).
    private String sectionKey;
    // required, nullable — The Curriculum v1 subject the legacy id resolved to (lowercase canonical UUID) when `MAPPED`, else `null`.
    private String curriculumSubjectId;
    // required
    private AssessmentSectionMappingStatus mappingStatus;
    // required — Right answers (legacy `correct`, SMALLINT).
    private long rightCount;
    // required — Wrong answers (legacy `wrong`, SMALLINT).
    private long wrongCount;
    // required — Blank answers (legacy `blank`, SMALLINT).
    private long blankCount;
    // required — The net (NUMERIC(5,2)) as a JSON number with at most two decimals: the legacy recorded value for a baseline result (never recomputed), the graded value for a Spring attempt.
    private double net;

    public String getSectionKey() {
        return sectionKey;
    }

    public void setSectionKey(String sectionKey) {
        this.sectionKey = sectionKey;
    }

    public String getCurriculumSubjectId() {
        return curriculumSubjectId;
    }

    public void setCurriculumSubjectId(String curriculumSubjectId) {
        this.curriculumSubjectId = curriculumSubjectId;
    }

    public AssessmentSectionMappingStatus getMappingStatus() {
        return mappingStatus;
    }

    public void setMappingStatus(AssessmentSectionMappingStatus mappingStatus) {
        this.mappingStatus = mappingStatus;
    }

    public long getRightCount() {
        return rightCount;
    }

    public void setRightCount(long rightCount) {
        this.rightCount = rightCount;
    }

    public long getWrongCount() {
        return wrongCount;
    }

    public void setWrongCount(long wrongCount) {
        this.wrongCount = wrongCount;
    }

    public long getBlankCount() {
        return blankCount;
    }

    public void setBlankCount(long blankCount) {
        this.blankCount = blankCount;
    }

    public double getNet() {
        return net;
    }

    public void setNet(double net) {
        this.net = net;
    }
}
