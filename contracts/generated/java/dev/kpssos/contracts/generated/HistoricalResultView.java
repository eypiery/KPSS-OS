/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One stored result of the learner (`assessment_result` + its sections). Topic rows, `note`, timestamps, provenance columns and the scoring-policy pin stay server-side.
public final class HistoricalResultView {
    // required — The result id (= the legacy `exams.id` for a baseline result, D-W9-5).
    private String id;
    // required
    private AssessmentResultOrigin origin;
    // required — The result date (`assessment_result.result_date`; the legacy `exams.date` for a baseline result).
    private String resultDate;
    // required — The result name, verbatim (legacy `exams.name` for a baseline result).
    private String name;
    // required, nullable — The legacy publisher verbatim, or `null` (SQL NULL, or a Spring attempt).
    private String publisher;
    // required, nullable — The legacy exam type verbatim (`exams.type`, VARCHAR(32)) for a baseline result, `null` for a Spring attempt.
    private String type;
    // required — Total question count (SMALLINT, > 0).
    private long totalQuestions;
    // required — The result's sections (possibly empty), unique by `sectionKey`, in ascending ordinal order of `sectionKey` (`hasHistoricalResultViewIntegrity`).
    private java.util.List<HistoricalResultSection> sections;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public AssessmentResultOrigin getOrigin() {
        return origin;
    }

    public void setOrigin(AssessmentResultOrigin origin) {
        this.origin = origin;
    }

    public String getResultDate() {
        return resultDate;
    }

    public void setResultDate(String resultDate) {
        this.resultDate = resultDate;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getPublisher() {
        return publisher;
    }

    public void setPublisher(String publisher) {
        this.publisher = publisher;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public long getTotalQuestions() {
        return totalQuestions;
    }

    public void setTotalQuestions(long totalQuestions) {
        this.totalQuestions = totalQuestions;
    }

    public java.util.List<HistoricalResultSection> getSections() {
        return sections;
    }

    public void setSections(java.util.List<HistoricalResultSection> sections) {
        this.sections = sections;
    }
}
