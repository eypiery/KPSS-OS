/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's exams stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
public enum GetAssessmentExamSnapshotFailureCode {
    SNAPSHOTSTALE("SNAPSHOT_STALE"),
    INVALIDCURSOR("INVALID_CURSOR");

    private final String wireValue;

    GetAssessmentExamSnapshotFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GetAssessmentExamSnapshotFailureCode fromWire(String value) {
        for (GetAssessmentExamSnapshotFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GetAssessmentExamSnapshotFailureCode wire value: " + value);
    }
}
