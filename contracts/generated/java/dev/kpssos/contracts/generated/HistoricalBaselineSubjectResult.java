/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `exam_subject_results` row: the legacy subject id verbatim, the counts and the RECORDED net. Row id, owner ids and timestamps are not carried.
public final class HistoricalBaselineSubjectResult {
    // required — `subject_id` (VARCHAR(128) NOT NULL), verbatim (a Core subject UUID as text; mapped by the consumer through Curriculum v1 `legacy_subject_id`, D-W9-4).
    private String subjectId;
    // required — `correct` (SMALLINT, >= 0).
    private long correct;
    // required — `wrong` (SMALLINT, >= 0).
    private long wrong;
    // required — `blank` (SMALLINT, >= 0).
    private long blank;
    // required — `net` (NUMERIC(5,2)) as recorded, a JSON number with at most two decimals (the nearest double of the decimal, e.g. `Number("12.25")`). Never recomputed.
    private double net;

    public String getSubjectId() {
        return subjectId;
    }

    public void setSubjectId(String subjectId) {
        this.subjectId = subjectId;
    }

    public long getCorrect() {
        return correct;
    }

    public void setCorrect(long correct) {
        this.correct = correct;
    }

    public long getWrong() {
        return wrong;
    }

    public void setWrong(long wrong) {
        this.wrong = wrong;
    }

    public long getBlank() {
        return blank;
    }

    public void setBlank(long blank) {
        this.blank = blank;
    }

    public double getNet() {
        return net;
    }

    public void setNet(double net) {
        this.net = net;
    }
}
