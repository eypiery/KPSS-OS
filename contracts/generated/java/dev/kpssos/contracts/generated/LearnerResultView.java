/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The graded result of one SUBMITTED attempt: per-subject tallies only. No per-question outcome, no key, no scoring-policy field (D-W9-8, T10).
public final class LearnerResultView {
    // required — The submitted attempt.
    private String attemptId;
    // required — When the attempt was submitted (`attempt.submitted_at`), RFC 3339 UTC.
    private String submittedAt;
    // required — One section per Question Bank subject present in the attempt (at most the 5 subject wire values), unique, in ascending ordinal order of `subject` (`hasLearnerResultViewIntegrity`).
    private java.util.List<LearnerResultSection> sections;

    public String getAttemptId() {
        return attemptId;
    }

    public void setAttemptId(String attemptId) {
        this.attemptId = attemptId;
    }

    public String getSubmittedAt() {
        return submittedAt;
    }

    public void setSubmittedAt(String submittedAt) {
        this.submittedAt = submittedAt;
    }

    public java.util.List<LearnerResultSection> getSections() {
        return sections;
    }

    public void setSections(java.util.List<LearnerResultSection> sections) {
        this.sections = sections;
    }
}
