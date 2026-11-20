/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One recent practice exam: type, date and net only (L4 holds no exam name or duration, D-W10-15).
public final class AiLearnerContextExam {
    // required — The exam date.
    private String examDate;
    // required — The practice exam type — exactly the `AssessmentExamType` set (`assessment.exam.changed` v1).
    private String examType;
    // required — The exam's total net: Σ of its subject nets (each NUMERIC(5,2)); producers round the sum to two decimals.
    private double totalNet;

    public String getExamDate() {
        return examDate;
    }

    public void setExamDate(String examDate) {
        this.examDate = examDate;
    }

    public String getExamType() {
        return examType;
    }

    public void setExamType(String examType) {
        this.examType = examType;
    }

    public double getTotalNet() {
        return totalNet;
    }

    public void setTotalNet(double totalNet) {
        this.totalNet = totalNet;
    }
}
