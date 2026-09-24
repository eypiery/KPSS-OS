/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The published ExamVersion, echoed in full for read-your-writes (§R6).
public final class PublishExamVersionResponse {
    // required
    private ExamVersion examVersion;

    public ExamVersion getExamVersion() {
        return examVersion;
    }

    public void setExamVersion(ExamVersion examVersion) {
        this.examVersion = examVersion;
    }
}
